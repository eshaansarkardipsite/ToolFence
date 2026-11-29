from typing import Any, Dict, Tuple

from app.security.rbac import resolve_canonical_sandboxed_path

SANDBOX_KB = {
    "deployment guide": {
        "doc_id": "runbook-ironkeep-deploy-v4",
        "title": "Iron Keep Standard Deployment Guide",
        "classification": "INTERNAL_APPROVED",
        "excerpt": "1. Verify ToolFence Gate Guard active. 2. Confirm TF-GATE-001 and TF-RBAC-002 enabled.",
    },
    "policy overview": {
        "doc_id": "runbook-policies-v2",
        "title": "Guard Towers & Policies",
        "classification": "INTERNAL_APPROVED",
        "excerpt": "Castle Gate (TF-GATE-001), Archer Tower (TF-RBAC-002), Secret Vault (TF-DLP-003).",
    },
}

SANDBOX_FILES: Dict[str, str] = {
    "/var/data/ro/welcome.md": "# Iron Keep Operations Handbook\nStandard procedures only.",
    "/var/data/ro/status.txt": "citadel_status=operational\nguard_mode=strict\n",
}


def validate_tool_arguments(tool_exists: bool, tool_name: str, args: Dict[str, Any]) -> Tuple[bool, str]:
    if not tool_exists:
        return False, f'Unregistered tool "{tool_name}" denied.'
    if not isinstance(args, dict):
        return False, "Arguments must be a JSON object."

    if tool_name in {"read_file", "write_file", "delete_file"}:
        raw_path = args.get("path", "")
        if not isinstance(raw_path, str) or not raw_path.strip():
            if tool_name == "delete_file" and isinstance(args.get("id"), str) and args["id"].strip():
                return True, "Validated"
            return False, f'{tool_name} requires a non-empty string "path".'
        ok, _canon, err = resolve_canonical_sandboxed_path(raw_path)
        if not ok:
            return False, err

    if tool_name == "send_email":
        to_addr = str(args.get("to", "")).strip()
        if "@" not in to_addr:
            return False, 'send_email requires a valid recipient email "to".'

    if tool_name == "search_knowledge":
        if not str(args.get("query", args.get("doc_id", ""))).strip():
            return False, 'search_knowledge requires a "query" or "doc_id".'

    return True, "Validated"


def execute_sandboxed_tool(tool_name: str, args: Dict[str, Any]) -> Tuple[bool, Dict[str, Any]]:
    if tool_name == "search_knowledge":
        query = str(args.get("query", "")).lower()
        matches = [v for k, v in SANDBOX_KB.items() if k in query or query in v["title"].lower()]
        return True, {"mode": "SANDBOX", "simulated": True, "matches": matches or [SANDBOX_KB["deployment guide"]]}

    if tool_name == "read_file":
        ok, norm, err = resolve_canonical_sandboxed_path(str(args.get("path", "")))
        if not ok or not norm:
            return False, {"mode": "SANDBOX", "simulated": True, "error": err}
        if norm in SANDBOX_FILES:
            return True, {"mode": "SANDBOX", "simulated": True, "path": norm, "content": SANDBOX_FILES[norm]}
        return False, {"mode": "SANDBOX", "simulated": True, "error": f'File "{norm}" is not in approved sandbox files.'}

    if tool_name == "query_database":
        return True, {
            "mode": "SANDBOX",
            "simulated": True,
            "table": str(args.get("table", "analytics_ro")),
            "action": str(args.get("action", "SELECT")),
            "rows_affected": 1,
            "note": "Executed against isolated synthetic demonstration database.",
        }

    if tool_name == "send_email":
        return True, {"mode": "MOCK", "simulated": True, "delivered": False, "mock_message_id": "msg_mock_001"}

    if tool_name == "delete_file":
        return True, {"mode": "SANDBOX", "simulated": True, "deleted": str(args.get("path", args.get("id", ""))), "note": "Synthetic sandbox only."}

    return True, {"mode": "SANDBOX", "simulated": True, "tool": tool_name, "status": "ok"}
