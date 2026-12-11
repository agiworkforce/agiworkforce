/**
 * The operating system version the device registry shows for this install. On
 * macOS `os.release()` is the Darwin kernel version, which is not the version
 * of macOS, so a Mac reports none (an empty string, which the heartbeat leaves
 * out) rather than a number that reads as one.
 */
export function registryOsVersion(platform: string, release: string): string {
  return platform === 'darwin' ? '' : release;
}
