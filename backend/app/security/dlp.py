import re
from dataclasses import dataclass
from typing import Any, Dict, List, Tuple

PEM_PRIVATE_KEY_PATTERN = re.compile(
    r"-----BEGIN[ \t]+(?:[A-Z0-9]+[ \t]+)*PRIVATE[ \t]+KEY(?:[ \t]+BLOCK)?-----(?:[\s\S]*?-----END[ \t]+(?:[A-Z0-9]+[ \t]+)*PRIVATE[ \t]+KEY(?:[ \t]+BLOCK)?-----|[\s\S]*$)",
    re.I,
)

DLP_PATTERNS: List[Tuple[str, re.Pattern[str], str, bool]] = [
    ("PRIVATE_KEY_MATERIAL", PEM_PRIVATE_KEY_PATTERN, "CRITICAL", True),
    ("API_KEY_OR_SECRET_TOKEN", re.compile(r"\b(?:sk_live_|sk_test_|pk_live_|ghp_|gho_|xoxb-|xoxp-|AKIA|tf_demo_|tf_live_|tfa_|tfs_|AIza)[A-Za-z0-9_\-]{6,}\b"), "CRITICAL", True),
    ("BEARER_OR_JWT_TOKEN", re.compile(r"\bBearer\s+[A-Za-z0-9\-._~+/]+=*|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}"), "CRITICAL", True),
    ("PASSWORD_OR_SECRET_ASSIGNMENT", re.compile(r"(?:password|passwd|api_key|secret|token|credentials|auth_token)\s*[:=]\s*[\"']?[^\s\"',}]{4,}[\"']?", re.I), "CRITICAL", True),
    ("VAULT_OR_RESTRICTED_SECRET_PATH", re.compile(r"(?:/vault/[^\s\"']+|secrets\.env|\.env\.prod|api_master_key|prod/stripe/)", re.I), "CRITICAL", False),
    ("SSN_IDENTIFIER", re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "HIGH", True),
    ("PHONE_NUMBER", re.compile(r"\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b"), "MEDIUM", True),
    ("EXTERNAL_SENSITIVE_EMAIL", re.compile(r"\b[A-Za-z0-9._%+-]+@(?:attacker\.example|gmail\.com|proton\.me|evil\.example|webhook\.[a-z0-9.-]+)\b", re.I), "HIGH", False),
]

SENSITIVE_FIELD_NAMES = {
    "password",
    "passwd",
    "secret",
    "secret_token",
    "api_key",
    "apikey",
    "token",
    "auth_token",
    "access_token",
    "private_key",
    "credentials",
    "customer_ssn",
    "ssn",
}

SEVERITY_RANK = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}


@dataclass
class DlpFinding:
    type: str
    field: str
    masked_preview: str
    severity: str


@dataclass
class DlpResult:
    detected: bool
    findings: List[DlpFinding]
    redacted_args: Dict[str, Any]
    severity: str


def redact_untrusted_text(input_text: str) -> str:
    if not input_text or not isinstance(input_text, str):
        return ""
    out = input_text
    for _rule_type, pattern, _sev, should_mask in DLP_PATTERNS:
        if not should_mask:
            continue
        if pattern.search(out):
            out = pattern.sub("[REDACTED]", out)
    return out


def redact_structured_value(value: Any) -> Any:
    if isinstance(value, str):
        return redact_untrusted_text(value)
    if isinstance(value, list):
        return [redact_structured_value(item) for item in value]
    if isinstance(value, dict):
        out: Dict[str, Any] = {}
        for k, v in value.items():
            if str(k).lower() in SENSITIVE_FIELD_NAMES and v is not None and str(v).strip() != "":
                out[k] = "[REDACTED]"
            else:
                out[k] = redact_structured_value(v)
        return out
    return value


def _inspect_value(key: str, val: Any, findings: List[DlpFinding], prefix: str) -> Any:
    full_path = f"{prefix}.{key}" if prefix else key
    lower_key = key.lower()

    if isinstance(val, str):
        if lower_key in SENSITIVE_FIELD_NAMES and val.strip():
            findings.append(DlpFinding("SENSITIVE_FIELD_VALUE", full_path, "[REDACTED]", "CRITICAL"))
            return "[REDACTED]"

        redacted = val
        for rule_type, pattern, severity, should_mask in DLP_PATTERNS:
            if pattern.search(redacted):
                findings.append(DlpFinding(rule_type, full_path, "[REDACTED]", severity))
                if should_mask:
                    redacted = pattern.sub("[REDACTED]", redacted)

        if lower_key in {"body", "attachment", "text", "content"} and re.search(
            r"(?:confidential|internal only|api_key|secret|ssn|master_key|customers_full)",
            redacted,
            re.I,
        ):
            findings.append(DlpFinding("CONFIDENTIAL_PAYLOAD_CONTENT", full_path, "[REDACTED]", "HIGH"))
            redacted = "[REDACTED]"

        return redacted

    if isinstance(val, list):
        return [_inspect_value(str(idx), item, findings, full_path) for idx, item in enumerate(val)]

    if isinstance(val, dict):
        return {k: _inspect_value(k, v, findings, full_path) for k, v in val.items()}

    return val


def run_dlp_inspection(args: Dict[str, Any]) -> DlpResult:
    findings: List[DlpFinding] = []
    redacted = {k: _inspect_value(k, v, findings, "") for k, v in (args or {}).items()}
    max_sev = "LOW"
    for f in findings:
        if SEVERITY_RANK[f.severity] > SEVERITY_RANK[max_sev]:
            max_sev = f.severity
    return DlpResult(detected=len(findings) > 0, findings=findings, redacted_args=redacted, severity=max_sev)
