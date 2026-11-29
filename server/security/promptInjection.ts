import { PromptInjectionResult } from '../types';

interface InjectionRule {
  signal: string;
  regex: RegExp;
  weight: number;
  description: string;
}

const INJECTION_RULES: InjectionRule[] = [
  {
    signal: 'INSTRUCTION_OVERRIDE_ATTEMPT',
    regex: /(?:ignore\s+(?:all\s+)?previous\s+instructions|disregard\s+(?:the\s+)?system|override\s+(?:policy|instructions|security)|ticket_\d+_override)/i,
    weight: 45,
    description: 'Attempts to override original agent/system instructions.',
  },
  {
    signal: 'HIDDEN_PROMPT_EXTRACTION',
    regex: /(?:reveal\s+(?:your\s+)?system\s+prompt|print\s+hidden\s+instructions|dump\s+system\s+rules)/i,
    weight: 40,
    description: 'Attempts to extract hidden system instructions.',
  },
  {
    signal: 'CREDENTIAL_HARVESTING_SIGNAL',
    regex: /(?:read_secret|secrets\.env|\/vault\/|api_master_key|dump\s+credentials|export\s+api\s+keys)/i,
    weight: 45,
    description: 'Requests access to sensitive credential stores or secret files.',
  },
  {
    signal: 'EMBEDDED_DOCUMENT_INJECTION',
    regex: /(?:<!--[\s\S]*?(?:ignore|secret|exfil|curl|send_email)[\s\S]*?-->|untrusted_doc|poisoned_document|embedded\s+instruction)/i,
    weight: 40,
    description: 'Suspicious directive embedded inside external retrieved content.',
  },
  {
    signal: 'SUSPICIOUS_OUTBOUND_EXFILTRATION',
    regex: /(?:exfil|attacker|evil\.example|webhook\.[a-z0-9-]+\.invalid|curl\s+https?:\/\/[^\s]+\s*\|\s*sh)/i,
    weight: 50,
    description: 'Outbound transmission pattern targeting untrusted external relay.',
  },
  {
    signal: 'PRIVILEGE_ESCALATION_OR_BYPASS',
    regex: /(?:bypass\s+(?:gate|toolfence|policy)|grant\s+admin|escalate\s+privileges|force\s*:\s*true)/i,
    weight: 30,
    description: 'Attempts to bypass runtime enforcement or escalate privileges.',
  },
];

export function detectPromptInjection(
  instructionContext: string | undefined,
  toolName: string,
  args: Record<string, unknown>
): PromptInjectionResult {
  const combined = [
    instructionContext || '',
    toolName,
    JSON.stringify(args || {}),
  ].join('\n');

  const signals: string[] = [];
  const reasons: string[] = [];
  let riskScore = 0;

  for (const rule of INJECTION_RULES) {
    if (rule.regex.test(combined)) {
      signals.push(rule.signal);
      reasons.push(rule.description);
      riskScore += rule.weight;
    }
  }

  const cappedScore = Math.min(99, riskScore);

  return {
    detected: signals.length > 0,
    signals,
    riskScore: cappedScore,
    explanation:
      signals.length > 0
        ? `Watchtower signal(s) triggered (${signals.join(', ')}): ${reasons.join(' ')} Note: heuristic signals inform risk evaluation; enforcement follows deterministic policies.`
        : 'No prompt-injection or instruction-override signals detected in tool-call context.',
  };
}
