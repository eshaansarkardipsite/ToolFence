import json
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app.api.routes import router
from app.database.db import Base, SessionLocal, engine
from app.models.entities import AgentModel, PolicyModel, ToolModel, WorkspaceModel


def _enforce_experimental_production_guard() -> None:
    env_mode = (os.getenv("ENV") or os.getenv("TOOLFENCE_ENV") or "").strip().lower()
    if env_mode == "production" and os.getenv("TOOLFENCE_EXPERIMENTAL_FASTAPI_ALLOW", "").lower() != "true":
        raise RuntimeError(
            "FastAPI backend (/backend) is experimental and lacks full SPA auth/UI feature parity. "
            "Use the authoritative Express gateway (server.ts), or explicitly set TOOLFENCE_EXPERIMENTAL_FASTAPI_ALLOW=true."
        )


def seed_initial_state(db: Session) -> None:
    if db.get(WorkspaceModel, "tf_ws_iron_keep_841"):
        return

    db.add(
        WorkspaceModel(
            id="tf_ws_iron_keep_841",
            name="Iron Keep — Demo Village",
            environment="DEMO MODE",
            enforcement_mode="strict",
            inspected_calls=12486,
            blocked_actions=247,
            pending_approvals=18,
            safe_executions=12221,
        )
    )

    agents = [
        (
            "agent_research_assistant",
            "Research Assistant",
            "LangGraph",
            "Read-Only Research Scope",
            ["search_knowledge", "read_file"],
            ["read:knowledge_base", "read:/var/data/ro/*"],
        ),
        (
            "agent_support_assistant",
            "Support Assistant",
            "OpenAI Agents",
            "Support Tier 1",
            ["create_ticket", "send_email"],
            ["write:tickets", "send:internal_email"],
        ),
        (
            "agent_operations_agent",
            "Operations Agent",
            "CrewAI",
            "Ops Restricted",
            ["read_file", "write_file", "delete_file"],
            ["read:/var/data/*", "write:/var/data/archive/*", "delete:/var/data/archive/*"],
        ),
        (
            "agent_data_analyst",
            "Data Analyst",
            "MCP Client",
            "Analyst Scope",
            ["query_database", "update_record"],
            ["read:analytics_db", "write:crm_sandbox"],
        ),
    ]
    for aid, name, fw, role, tools, scopes in agents:
        db.add(
            AgentModel(
                id=aid,
                workspace_id="tf_ws_iron_keep_841",
                name=name,
                framework=fw,
                role_scope=role,
                status="Active",
                assigned_tools_json=json.dumps(tools),
                allowed_scopes_json=json.dumps(scopes),
            )
        )

    tools = [
        ("tool_search_knowledge", "search_knowledge", "Searches local knowledge store.", "MCP", "Research Assistant", "Read-only", "Low", "read:knowledge_base"),
        ("tool_read_file", "read_file", "Reads sandboxed files.", "Local FS", "Research Assistant", "Read-only", "Medium", "read:/var/data/ro/*"),
        ("tool_write_file", "write_file", "Writes sandboxed artifacts.", "Local FS", "Operations Agent", "Write", "High", "write:/var/data/archive/*"),
        ("tool_send_email", "send_email", "Sends sandboxed email.", "SMTP", "Support Assistant", "Approval Required", "Critical", "send:email"),
        ("tool_query_database", "query_database", "Executes database queries.", "SQL", "Data Analyst", "Read-only", "High", "db:analytics:read_write_guarded"),
        ("tool_delete_file", "delete_file", "Deletes sandboxed files.", "Local FS", "Operations Agent", "Approval Required", "Critical", "delete:/var/data/archive/*"),
        ("tool_create_ticket", "create_ticket", "Creates support tickets.", "Jira", "Support Assistant", "Write", "Low", "write:tickets"),
        ("tool_update_record", "update_record", "Updates CRM metadata.", "REST", "Data Analyst", "Write", "Medium", "write:crm"),
    ]
    for tid, name, desc, proto, agent_name, perm, risk, scope in tools:
        db.add(
            ToolModel(
                id=tid,
                name=name,
                description=desc,
                protocol=proto,
                connected_agent=agent_name,
                permission=perm,
                risk=risk,
                permission_scope=scope,
            )
        )

    policies = [
        ("TF-GATE-001", "Castle Gate — Tool Registration & Schema Firewall", "Validates agent identity, tool registration, and argument schema.", "All Agents & Tools", "DENY", "CRITICAL", 1, True),
        ("TF-RBAC-002", "Archer Tower — Permission & RBAC Control", "Enforces least-privilege role scopes per AI agent.", "Agent & User Identities", "ALLOW", "HIGH", 2, True),
        ("TF-DLP-003", "Secret Vault — Data Loss Prevention", "Detects and redacts API keys, vault paths, tokens, and PII.", "Tool Arguments & Payloads", "DENY", "CRITICAL", 3, True),
        ("TF-WATCH-005", "Watchtower — Prompt Injection Detection", "Detects instruction override signals in untrusted context.", "Untrusted Context & Prompts", "REQUIRE_APPROVAL", "MEDIUM", 4, True),
        ("TF-APPROVAL-004", "Royal Approval Hall — Human Authorization", "Holds destructive and outbound actions for human review.", "Write & External Actions", "REQUIRE_APPROVAL", "HIGH", 5, True),
    ]
    for pid, name, desc, scope, enf, sev, prio, enabled in policies:
        db.add(
            PolicyModel(
                id=pid,
                name=name,
                description=desc,
                scope=scope,
                enforcement=enf,
                severity=sev,
                priority=prio,
                enabled=enabled,
                status="active" if enabled else "paused",
            )
        )

    db.commit()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _enforce_experimental_production_guard()
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_initial_state(db)
    yield


app = FastAPI(
    title="ToolFence Experimental Runtime Gateway (FastAPI)",
    version="2.5.0-experimental",
    description="Experimental parity prototype. Authoritative runtime is server.ts (Express + SQLite).",
    lifespan=lifespan,
)

origins = os.getenv("TOOLFENCE_CORS_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in origins if o.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "x-agent-key"],
)

app.include_router(router)
