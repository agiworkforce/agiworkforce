const SHORT_NAMES: Readonly<Record<string, string>> = {
  api: 'API',
  byok: 'own key',
  id: 'ID',
  ip: 'IP',
  mcp: 'MCP',
  mfa: 'two-factor',
  oauth: 'OAuth',
  saml: 'SAML',
  scim: 'SCIM',
  siem: 'SIEM',
  sso: 'SSO',
  url: 'URL',
};

/** "scim_user_provisioned" as a person says it: "SCIM user provisioned". */
export function auditWords(code: string): string {
  const words = code
    .split(/[_.\s]+/u)
    .filter(Boolean)
    .map((word) => SHORT_NAMES[word.toLowerCase()] ?? word)
    .join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
