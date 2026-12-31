import { describe, expect, it } from 'vitest';
import { bucketManagedCloudReflectActivity } from '../reflect-activity';

function recap(
  start: string,
  end: string,
  dailyActivity: Array<{ date: string; conversationCount: number }> = [],
  sampled = false,
) {
  return { period: { start, end, label: 'Past' }, dailyActivity, sampled };
}

const active = (buckets: ReturnType<typeof bucketManagedCloudReflectActivity>) =>
  buckets.filter((bucket) => bucket.conversationCount > 0);

describe('bucketManagedCloudReflectActivity', () => {
  it('keeps a single active day as one of many daily buckets', () => {
    const buckets = bucketManagedCloudReflectActivity(
      recap('2026-11-30T16:00:00.000Z', '2026-12-30T16:00:00.000Z', [
        { date: '2026-12-30', conversationCount: 5 },
      ]),
      'UTC',
    );

    expect(buckets).toHaveLength(31);
    expect(buckets[0]).toEqual({
      startDate: '2026-11-30',
      endDate: '2026-11-30',
      conversationCount: 0,
    });
    expect(active(buckets)).toEqual([
      { startDate: '2026-12-30', endDate: '2026-12-30', conversationCount: 5 },
    ]);
  });

  it('reads the period in the given zone and treats the end as exclusive', () => {
    const atMidnight = bucketManagedCloudReflectActivity(
      recap('2026-11-30T18:30:00.000Z', '2026-12-30T18:30:00.000Z'),
      'Asia/Kolkata',
    );
    const afterMidnight = bucketManagedCloudReflectActivity(
      recap('2026-11-30T19:00:00.000Z', '2026-12-30T19:00:00.000Z'),
      'Asia/Kolkata',
    );

    expect([atMidnight[0]?.startDate, atMidnight[atMidnight.length - 1]?.endDate]).toEqual([
      '2026-12-01',
      '2026-12-30',
    ]);
    expect([afterMidnight[0]?.startDate, afterMidnight[afterMidnight.length - 1]?.endDate]).toEqual(
      ['2026-12-01', '2026-12-31'],
    );
  });

  it('gives every calendar day one bucket across a daylight saving change', () => {
    const buckets = bucketManagedCloudReflectActivity(
      recap('2027-02-28T05:00:00.000Z', '2027-03-30T05:00:00.000Z'),
      'America/New_York',
    );
    const dates = buckets.map((bucket) => bucket.startDate);

    expect(new Set(dates).size).toBe(31);
    expect(buckets).toHaveLength(31);
    expect(dates.slice(13, 16)).toEqual(['2027-03-13', '2027-03-14', '2027-03-15']);
    expect(buckets[buckets.length - 1]?.endDate).toBe('2027-03-30');
  });

  it('groups a longer range into weeks that end on the last day', () => {
    const buckets = bucketManagedCloudReflectActivity(
      recap('2026-10-01T12:00:00.000Z', '2026-12-30T12:00:00.000Z', [
        { date: '2026-10-01', conversationCount: 1 },
        { date: '2026-12-24', conversationCount: 2 },
        { date: '2026-12-30', conversationCount: 3 },
      ]),
      'UTC',
    );

    expect(buckets).toHaveLength(13);
    expect(buckets[0]).toEqual({
      startDate: '2026-10-01',
      endDate: '2026-10-07',
      conversationCount: 1,
    });
    expect(buckets[buckets.length - 1]).toEqual({
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      conversationCount: 5,
    });
    expect(active(buckets)).toHaveLength(2);
  });

  it('covers a year, with a shorter first week', () => {
    const buckets = bucketManagedCloudReflectActivity(
      recap('2025-12-30T12:00:00.000Z', '2026-12-30T12:00:00.000Z'),
      'UTC',
    );

    expect(buckets).toHaveLength(53);
    expect(buckets[0]).toMatchObject({ startDate: '2025-12-30', endDate: '2025-12-31' });
  });

  it('does not draw empty days before the oldest chat of a sampled recap', () => {
    const buckets = bucketManagedCloudReflectActivity(
      recap(
        '2026-11-30T12:00:00.000Z',
        '2026-12-30T12:00:00.000Z',
        [{ date: '2026-12-28', conversationCount: 1_000 }],
        true,
      ),
      'UTC',
    );

    expect(buckets.map((bucket) => bucket.startDate)).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
    ]);
  });
});
