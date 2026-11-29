import os
import posixpath
import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import unquote


OPERATOR_PERMISSIONS = {
    "Commander": {
        "view:dashboard",
        "manage:policies",
        "decide:approvals",
        "manage:incidents",
        "manage:tools",
        "manage:agents",
        "manage:settings",
        "manage:operators",
        "run:simulator",
        "export:audit",
    },
    "Administrator": {
        "view:dashboard",
        "manage:policies",
        "decide:approvals",
        "manage:incidents",
        "manage:tools",
        "manage:agents",
        "manage:settings",
        "manage:operators",
        "run:simulator",
        "export:audit",
    },
    "Security Analyst": {
        "view:dashboard",
        "decide:approvals",
        "manage:incidents",
        "run:simulator",
        "export:audit",
    },
    "Agent Operator": {
        "view:dashboard",
        "manage:agents",
        "run:simulator",
        "export:audit",
    },
    "Read-only Viewer": {
        "view:dashboard",
        "export:audit",
    },
}

MUTATING_SQL_KEYWORDS = {
    "INSERT",
    "UPDATE",
    "DELETE",
    "CREATE",
    "DROP",
    "ALTER",
    "TRUNCATE",
    "REPLACE",
    "MERGE",
    "ATTACH",
    "DETACH",
    "PRAGMA",
    "EXEC",
    "EXECUTE",
    "GRANT",
    "REVOKE",
    "VACUUM",
}


@dataclass
class RbacDecision:
    allowed: bool
    requires_approval: bool
    reason: str


def check_operator_permission(role: str, action: str) -> RbacDecision:
    perms = OPERATOR_PERMISSIONS.get(role)
    if not perms:
        return RbacDecision(False, False, f'Role "{role}" is unknown; default-deny applied.')
    if action not in perms:
        return RbacDecision(False, False, f'Role "{role}" lacks permission "{action}".')
    return RbacDecision(True, False, f'Role "{role}" authorized for "{action}".')


def resolve_canonical_sandboxed_path(raw_input: str) -> Tuple[bool, Optional[str], str]:
    if not raw_input or not isinstance(raw_input, str):
        return False, None, "File path is missing or not a string."
    if "\x00" in raw_input:
        return False, None, "Null byte rejected in file path."

    decoded = raw_input.strip()
    for _ in range(3):
        nxt = unquote(decoded)
        if nxt == decoded:
            break
        decoded = nxt

    if "\x00" in decoded:
        return False, None, "Encoded null byte rejected in file path."

    normalized = decoded.replace("\\", "/")
    if ".." in normalized.split("/"):
        return False, None, f'Path traversal segment (..) rejected in "{raw_input}".'
    if re.match(r"^[a-zA-Z]:", normalized):
        return False, None, f'Absolute drive path rejected in "{raw_input}".'

    resolved = posixpath.normpath("/" + normalized.lstrip("/"))
    try:
        if os.path.islink(resolved):
            real = os.path.realpath(resolved).replace("\\", "/")
            if not (real.startswith("/var/data/ro/") or real.startswith("/var/data/archive/")):
                return False, None, f"Symbolic link escape blocked ({resolved} -> {real})."
    except OSError:
        pass

    return True, resolved, ""


def strip_sql_comments(sql: str) -> str:
    no_block = re.sub(r"/\*[\s\S]*?\*/", " ", sql or "")
    no_line = re.sub(r"--[^\r\n]*", " ", no_block)
    return re.sub(r"\s+", " ", no_line).strip()


def analyze_sql_scope(action_arg: str, statement_arg: str) -> Tuple[bool, bool, str, str]:
    action_upper = (action_arg or "SELECT").strip().upper()
    cleaned = strip_sql_comments(statement_arg or "")
    without_trailing = re.sub(r";+\s*$", "", cleaned)
    if ";" in without_trailing:
        return False, True, "MULTI_STATEMENT", 'Multiple SQL statements separated by ";" are strictly prohibited.'

    tokens = [t for t in re.split(r"[^A-Z0-9_]+", without_trailing.upper()) if t]
    found_mutating = [t for t in tokens if t in MUTATING_SQL_KEYWORDS]
    leading_verb = tokens[0] if tokens else action_upper
    action_is_mutating = action_upper in MUTATING_SQL_KEYWORDS

    if found_mutating or action_is_mutating:
        if action_upper == "SELECT" and found_mutating:
            return False, True, found_mutating[0], f"Read-only SELECT attempted disguised mutation ({', '.join(found_mutating)})."
        return True, True, (found_mutating[0] if found_mutating else action_upper), ""

    return True, False, leading_verb, ""


def check_agent_rbac(
    agent_name: str,
    agent_status: str,
    assigned_tools: List[str],
    tool_name: str,
    args: Dict[str, Any],
    allowed_scopes: Optional[List[str]] = None,
) -> RbacDecision:
    if agent_status == "Suspended":
        return RbacDecision(False, False, f'Agent "{agent_name}" is currently suspended.')

    if tool_name not in assigned_tools:
        return RbacDecision(
            False,
            False,
            f'RBAC Denied (TF-RBAC-002): "{agent_name}" does not hold permission for "{tool_name}".',
        )

    scopes = allowed_scopes or []

    if tool_name in {"read_file", "write_file", "delete_file"}:
        op = "read" if tool_name == "read_file" else ("write" if tool_name == "write_file" else "delete")
        raw_path = str(args.get("path") or args.get("target_path") or "").strip()
        if raw_path:
            ok, canon, err = resolve_canonical_sandboxed_path(raw_path)
            if not ok or not canon:
                return RbacDecision(False, False, err or f'Invalid path "{raw_path}" rejected.')
            permitted_roots = []
            if f"{op}:/var/data/ro/*" in scopes or (op == "read" and "read:/var/data/*" in scopes):
                permitted_roots.append("/var/data/ro/")
            if f"{op}:/var/data/archive/*" in scopes or (op == "read" and "read:/var/data/*" in scopes):
                permitted_roots.append("/var/data/archive/")
            if not any(canon == r[:-1] or canon.startswith(r) for r in permitted_roots):
                return RbacDecision(
                    False,
                    False,
                    f'RBAC Scope Violation (TF-RBAC-002): "{canon}" outside permitted {op} scope.',
                )
        elif tool_name != "delete_file":
            return RbacDecision(False, False, f"{tool_name} requires a canonical sandbox path.")

    if tool_name == "query_database":
        action = str(args.get("action", "SELECT"))
        stmt = str(args.get("statement", args.get("sql_template", args.get("sql", ""))))
        valid_sql, is_mutation, verb, err = analyze_sql_scope(action, stmt)
        if not valid_sql:
            return RbacDecision(False, False, err)
        if is_mutation:
            can_guarded = (
                "db:analytics:read_write_guarded" in scopes
                or "write:crm_sandbox" in scopes
                or "Analyst Scope" in agent_name
                or "Data Analyst" in agent_name
            )
            if not can_guarded:
                return RbacDecision(False, False, f"Read-only scope denies mutating SQL ({verb}).")
            return RbacDecision(
                True,
                True,
                f'High-risk database mutation ({verb}) by "{agent_name}" requires Royal Approval.',
            )

    if tool_name in {"delete_file", "send_email"}:
        return RbacDecision(
            True,
            True,
            f'High-impact operation "{tool_name}" by "{agent_name}" requires Royal Approval.',
        )

    return RbacDecision(True, False, f'RBAC Granted (TF-RBAC-002): "{agent_name}" -> "{tool_name}".')
