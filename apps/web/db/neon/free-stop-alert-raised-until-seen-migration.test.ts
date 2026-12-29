import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FILE = '0516_free_stop_alert_raised_until_seen';
const sql = readFileSync(join(__dirname, `${FILE}.sql`), 'utf8');

describe('0516 a tripped Free stop is raised until someone is reached', () => {
  it('raises a trip for 30 days and the lower thresholds for one, at most hourly after a day', () => {
    expect(sql).toMatch(
      /threshold_pct >= 100 then interval '30 days'\s+else interval '1 day'\s+end/,
    );
    expect(sql).toMatch(/not p_delivered[\s\S]*?then now\(\) \+ interval '1 hour'/);
  });

  it('replaces both functions in place, so their grants and callers stay', () => {
    expect(sql).not.toMatch(/drop function/);
    expect(sql.match(/create or replace function public\.free_usage_/g)).toHaveLength(2);
  });
});
