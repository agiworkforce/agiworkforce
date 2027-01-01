const FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

export function reviewedLabel(isoDate: string): string {
  return FORMAT.format(new Date(isoDate));
}

export function reviewedYear(isoDate: string): number {
  return new Date(isoDate).getUTCFullYear();
}
