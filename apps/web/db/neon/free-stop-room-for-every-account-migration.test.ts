import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FILE = '0515_free_stop_keeps_room_for_every_account';
const sql = readFileSync(join(__dirname, `${FILE}.sql`), 'utf8');
const down = readFileSync(join(__dirname, 'down', `${FILE}.down.sql`), 'utf8');
const before = readFileSync(join(__dirname, '0462_free_plan_open_to_every_account.sql'), 'utf8');

function body(source: string, name: string): string {
  return (
    new RegExp(`create (?:or replace )?function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`).exec(
      source,
    )?.[0] ?? ''
  );
}

describe('0515 the Free stop keeps room for every account', () => {
  it('keeps half of the public Free day and changes no limit, share or window', () => {
    expect(sql).toMatch(/set shared_reserve_pct = 50,[\s\S]*?where id = 'public_free_all_day';/);
    expect(sql).not.toMatch(
      /set (?:limit|floor|per_active_account|provisional_(?!ip_daily)\w+)_microusd/,
    );
  });

  it("sets the network cap to a quarter of the day, keeps an owner's value, and hides it from older code", () => {
    const ceiling = Number(/set limit_microusd = (\d+)/.exec(before)?.[1]);
    expect(ceiling).toBeGreaterThan(0);
    const [update, ...others] = sql.match(/update public\.free_usage_controls[^;]*;/g) ?? [];
    expect(others).toEqual([]);
    expect(update).toContain(`set provisional_ip_daily_microusd = ${ceiling / 4}`);
    expect(update).toContain('provisional_ip_daily_microusd is null');
    expect(body(sql, 'free_usage_admit')).toContain('disabled_features, null::bigint');
    expect(down).toMatch(
      /update public\.free_usage_controls set provisional_ip_daily_microusd = null/,
    );
  });

  it('locks the counters only when asked to, and only for a line that has room', () => {
    const decide = body(sql, 'free_usage_admission_decide');
    const locks = decide.match(/perform public\.free_usage_lock_counters/g) ?? [];
    const guarded =
      decide.match(
        /if p_lock and v_room\.room_microusd > 0 then\s+perform public\.free_usage_lock_counters/g,
      ) ?? [];
    expect(locks).toHaveLength(2);
    expect(guarded).toHaveLength(2);
  });

  it('decides as free_usage_admit did, and keeps that function for the code in production', () => {
    const plain = (text: string) =>
      text
        .replace(/free_usage_admission_decide|free_usage_admit/g, 'admit')
        .replace(/create (?:or replace )?function/, 'create function')
        .replace(/,\s+p_lock boolean/, '')
        .replace(/\s+if p_lock and[\s\S]*?end if;/g, '')
        .replace(/\s+perform public\.free_usage_lock_counters\([^;]*;/g, '')
        .replace(/\s+/g, ' ');
    expect(plain(body(sql, 'free_usage_admission_decide'))).toBe(
      plain(body(before, 'free_usage_admit')),
    );
    expect(body(sql, 'free_usage_admit')).toContain('p_outside_default, true)');
  });

  it('trips the line on spending alone, and changes nothing else in how use is counted', () => {
    const apply = body(sql, 'free_usage_apply_to_lines');
    expect(apply).toContain('if v_counter.spent_microusd >= v_limit then');
    expect(
      apply.replace(
        'if v_counter.spent_microusd >= v_limit',
        'if v_counter.held_microusd + v_counter.spent_microusd >= v_limit',
      ),
    ).toBe(body(before, 'free_usage_apply_to_lines'));
  });

  it('puts back what it replaced', () => {
    const plain = (text: string) => text.replace('create or replace function', 'create function');
    for (const name of [
      'free_usage_admit',
      'free_usage_class_room',
      'free_usage_apply_to_lines',
      'free_usage_record_stop',
    ]) {
      expect(plain(body(down, name)), name).toBe(plain(body(before, name)));
    }
    expect(down).toMatch(/drop column shared_reserve_pct/);
  });
});
