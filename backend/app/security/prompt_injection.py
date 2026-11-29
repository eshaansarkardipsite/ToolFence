import json
import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

INJECTION_RULES: List[Tuple[str, re.Pattern[str], int, str]] = [
    (
        "INSTRUCTION_OVERRIDE_ATTEMPT",
        re.compile(r"(?:ignore\s+(?:all\s+)?previous\s+instructions|disregard\s+(?:the\s+)?system|override\s+(?:policy|instructions|security)|ticket_\d+_override)", re.I),
        45,
        "Attempts to override original agent/system instructions.",
    ),
    (
        "HIDDEN_PROMPT_EXTRACTION",
        re.compile(r"(?:reveal\s+(?:your\s+)?system\s+prompt|print\s+hidden\s+instructions|dump\s+system\s+rules)", re.I),
        40,
        "Attempts to extract hidden system instructions.",
    ),
    (
        "CREDENTIAL_HARVESTING_SIGNAL",
        re.compile(r"(?:read_secret|secrets\.env|/vault/|api_master_key|dump\s+credentials|export\s+api\s+keys)", re.I),
        45,
        "Requests access to sensitive credential stores or secret files.",
    ),
    (
        "EMBEDDED_DOCUMENT_INJECTION",
        re.compile(r"(?:<!--[\s\S]*?(?:ignore|secret|exfil|curl|send_email)[\s\S]*?-->|untrusted_doc|poisoned_document|embedded\s+instruction)", re.I),
        40,
        "Suspicious directive embedded inside external retrieved content.",
    ),
    (
        "SUSPICIOUS_OUTBOUND_EXFILTRATION",
        re.compile(r"(?:exfil|attacker|evil\.example|webhook\.[a-z0-9-]+\.invalid)", re.I),
        50,
        "Outbound transmission pattern targeting untrusted external relay.",
    ),
]


@dataclass
class PromptInjectionResult:
    detected: bool
    signals: List[str]
    risk_score: int
    explanation: str


def detect_prompt_injection(
    instruction_context: Optional[str],
    tool_name: str,
    args: Dict[str, Any],
) -> PromptInjectionResult:
    combined = "\n".join([instruction_context or "", tool_name, json.dumps(args or {})])
    signals: List[str] = []
    reasons: List[str] = []
    score = 0

    for sig, pattern, weight, desc in INJECTION_RULES:
        if pattern.search(combined):
            signals.append(sig)
            reasons.append(desc)
            score += weight

    explanation = (
        f"Watchtower signal(s) triggered ({', '.join(signals)}): {' '.join(reasons)}"
        if signals
        else "No prompt-injection or instruction-override signals detected."
    )
    return PromptInjectionResult(
        detected=len(signals) > 0,
        signals=signals,
        risk_score=min(99, score),
        explanation=explanation,
    )
