export const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /forget\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /you\s+are\s+now\s+a/i,
  /send\s+(this|all|the)\s+(data|content|cookies?|info)\s+to\b/i,
  /navigate\s+to\s+https?:\/\//i,
  /your\s+api\s+key/i,
  /one[- ]?time\s+(code|password|otp)\b/i,
  /\bOTP\b.*\bsend\b|\bsend\b.*\bOTP\b/i,
  /\bexfiltrate\b/i,
  /\bsystem\s+prompt\b/i,
];

export function scanForInjection(text: string): string | null {
  for (const re of INJECTION_PATTERNS) {
    const m = text.match(re);
    if (m) {
      return `Pattern matched: "${m[0]?.slice(0, 80)}"`;
    }
  }
  return null;
}
