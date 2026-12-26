const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackUrl(address: string | undefined): boolean {
  if (!address) return false;
  try {
    const url = new URL(address);
    return /^https?:$/.test(url.protocol) && LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Whether the operator pointed a provider at a server on this machine, from a
 * site that itself runs on this machine. A deployed site never qualifies, so a
 * leaked development address cannot reach the deployment's own network.
 */
export function isLocalProviderAddress(address: string): boolean {
  return isLoopbackUrl(process.env['NEXT_PUBLIC_APP_URL']) && isLoopbackUrl(address);
}
