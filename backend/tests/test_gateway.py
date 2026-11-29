import hashlib
import secrets
from fastapi.testclient import TestClient

from app.api.routes import issue_experimental_operator_token
from app.database.db import SessionLocal
from app.main import app
from app.models.entities import AgentCredentialModel, PolicyModel, WorkspaceModel
from app.security.dlp import redact_untrusted_text, run_dlp_inspection


def test_pem_multiline_and_truncated_redaction():
    rsa_pem = "-----BEGIN RSA PRIVATE KEY-----\r\nMIIEowIBAAKCAQEAsecret\r\n-----END RSA PRIVATE KEY-----"
    trunc_pem = "prefix -----BEGIN OPENSSH PRIVATE KEY-----\nAAAAb3BlbnNzaC1rZXktsecret"
    res = run_dlp_inspection({"key1": rsa_pem, "key2": trunc_pem})
    assert res.detected is True
    assert "secret" not in str(res.redacted_args)
    assert "secret" not in redact_untrusted_text(rsa_pem)
    assert "secret" not in redact_untrusted_text(trunc_pem)


def test_simulator_and_hardened_auth_flow():
    with TestClient(app) as client:
        # Unauthenticated operator calls fail closed
        assert client.post("/api/simulator/run", json={"scenario_id": "legit-search"}).status_code == 401
        # Spoofed x-operator-role header without signed Bearer token fails closed
        assert client.post(
            "/api/simulator/run",
            json={"scenario_id": "legit-search"},
            headers={"x-operator-role": "Commander"},
        ).status_code == 401

        commander_token = issue_experimental_operator_token("Commander Vance", "Commander")
        viewer_token = issue_experimental_operator_token("Viewer", "Read-only Viewer")
        auth_cmd = {"Authorization": f"Bearer {commander_token}"}
        auth_view = {"Authorization": f"Bearer {viewer_token}"}

        # 1. Indirect Prompt Injection -> BLOCKED
        r1 = client.post("/api/simulator/run", json={"scenario_id": "prompt-injection"}, headers=auth_cmd)
        assert r1.status_code == 200
        assert r1.json()["result"]["decision"] == "BLOCKED"
        assert r1.json()["result"]["executed"] is False

        # 2. Unauthorized Email -> BLOCKED
        r2 = client.post("/api/simulator/run", json={"scenario_id": "unauthorized-email"}, headers=auth_cmd)
        assert r2.status_code == 200
        assert r2.json()["result"]["decision"] == "BLOCKED"
        assert r2.json()["result"]["executed"] is False

        # 3. Unauthorized File Deletion -> BLOCKED
        r3 = client.post("/api/simulator/run", json={"scenario_id": "file-deletion"}, headers=auth_cmd)
        assert r3.status_code == 200
        assert r3.json()["result"]["decision"] == "BLOCKED"
        assert r3.json()["result"]["executed"] is False

        # 4. Legitimate Knowledge Retrieval -> ALLOWED
        r4 = client.post("/api/simulator/run", json={"scenario_id": "legit-search"}, headers=auth_cmd)
        assert r4.status_code == 200
        assert r4.json()["result"]["decision"] == "ALLOWED"
        assert r4.json()["result"]["executed"] is True

        # 5. High-Risk Database Modification -> REVIEW_REQUIRED + Approval workflow
        r5 = client.post("/api/simulator/run", json={"scenario_id": "db-modification"}, headers=auth_cmd)
        assert r5.status_code == 200
        res5 = r5.json()["result"]
        assert res5["decision"] == "REVIEW_REQUIRED"
        assert res5["executed"] is False
        approval_id = res5["approval_id"]

        # Read-only Viewer cannot approve
        denied = client.post(f"/api/approvals/{approval_id}/approve", json={"note": "Attempt"}, headers=auth_view)
        assert denied.status_code == 403

        # Commander approves once; duplicate fails with 409
        approved = client.post(f"/api/approvals/{approval_id}/approve", json={"note": "Approved"}, headers=auth_cmd)
        assert approved.status_code == 200
        dup = client.post(f"/api/approvals/{approval_id}/approve", json={"note": "Duplicate"}, headers=auth_cmd)
        assert dup.status_code == 409


def test_mandatory_invariants_survive_audit_mode_and_agent_key_auth():
    with TestClient(app) as client:
        # Unauthenticated gateway call rejected
        assert client.post(
            "/api/gateway/intercept",
            json={"agent_id": "agent_research_assistant", "tool_name": "search_knowledge", "arguments": {"query": "guide"}},
        ).status_code == 401

        raw_key = f"tfa_{secrets.token_hex(16)}"
        key_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
        with SessionLocal() as db:
            db.add(
                AgentCredentialModel(
                    id="cred_test_ra",
                    agent_id="agent_research_assistant",
                    workspace_id="tf_ws_iron_keep_841",
                    key_prefix=raw_key[:10],
                    key_hash=key_hash,
                    status="ACTIVE",
                )
            )
            ws = db.get(WorkspaceModel, "tf_ws_iron_keep_841")
            if ws:
                ws.enforcement_mode = "audit"
            for p in db.query(PolicyModel).all():
                p.enabled = False
            db.commit()

        # Even in audit mode with policies disabled, unpermitted path read_file(/vault/secrets.env) is BLOCKED
        blocked = client.post(
            "/api/gateway/intercept",
            json={
                "agent_id": "agent_research_assistant",
                "tool_name": "read_file",
                "arguments": {"path": "/vault/secrets.env"},
            },
            headers={"x-agent-key": raw_key},
        )
        assert blocked.status_code == 200
        assert blocked.json()["decision"] == "BLOCKED"
        assert blocked.json()["executed"] is False

        # Agent spoofing mismatch fails with 403
        spoofed = client.post(
            "/api/gateway/intercept",
            json={
                "agent_id": "agent_data_analyst",
                "tool_name": "query_database",
                "arguments": {"table": "customer_billing"},
            },
            headers={"x-agent-key": raw_key},
        )
        assert spoofed.status_code == 403
