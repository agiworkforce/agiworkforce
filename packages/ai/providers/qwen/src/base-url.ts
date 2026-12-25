/**
 * A Model Studio key is issued against exactly ONE of Alibaba's two
 * deployments, and the other answers `401 Incorrect API key provided`, the
 * same response as a genuinely bad key, with nothing naming the region. Getting
 * this constant wrong therefore looks like a credential problem and is not
 * discoverable from the error.
 *
 * International is the default because that is the deployment this product's
 * accounts are issued against; the mainland endpoint requires a separate
 * mainland Model Studio account. A mainland operator sets QWEN_BASE_URL, which
 * is allowlisted to both hosts.
 *
 * Verified 2026-08-30 against the live API with one key:
 *   dashscope-intl.aliyuncs.com -> 200
 *   dashscope.aliyuncs.com      -> 401 Incorrect API key provided
 *
 * Both compatible-mode URLs are registered in the model registry's
 * provider-hosts.json, so the `modelstudio-native` endpoint class and its streaming-usage compat hold for
 * either region.
 */
export const QWEN_DEFAULT_BASE_URL = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1';

/**
 * Qwen Cloud's US (Virginia) region, the one managed traffic uses. A key works only in the region
 * and workspace it was made in, and the workspace's deployment scope decides where inference runs:
 * the region's default workspace is Global, which can run in mainland China, so the key must come
 * from a workspace created with the US scope. The address is the same for both, so nothing here can
 * check it (https://docs.qwencloud.com/developer-guides/getting-started/regions, read 2026-12-22).
 */
export const QWEN_US_BASE_URL = 'https://us-east-1.maas.qwencloudapi.com/compatible-mode/v1';
