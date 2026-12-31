/**
 * What a master password protects and what it leaves alone. Every screen that
 * says so uses this sentence, so it changes in one place when the native rule
 * in `sys/security/vault_credentials.rs` does.
 */
export const MASTER_PASSWORD_SCOPE =
  'A master password protects only your saved provider API keys. Connectors, MCP servers and tool permissions keep working while locked.';
