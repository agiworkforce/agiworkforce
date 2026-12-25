/**
 * Zhipu's own platform, in mainland China. It stays the adapter's default because a customer's own
 * key may have been made there.
 */
export const ZHIPU_DEFAULT_BASE_URL = 'https://open.bigmodel.cn/api/paas/v4';

/**
 * Z.ai, the international platform, contracted and generally processed in Singapore. Managed
 * traffic uses this address and never the mainland one, which is what the public subprocessor page
 * says (https://docs.z.ai/guides/capabilities/thinking-mode.md, read 2026-12-22).
 */
export const ZHIPU_INTERNATIONAL_BASE_URL = 'https://api.z.ai/api/paas/v4';
