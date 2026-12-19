//! Plan keys renamed on 2026-12-12, read only: a server not yet migrated or an
//! on-disk tier cache written before the rename still names Premium `pro` and
//! Ultra `max_15x`. Mirrors
//! `packages/contracts/types/src/renamed-plan-keys.ts`.

pub fn current_plan_key(key: &str) -> &str {
    match key {
        "pro" => "premium",
        "max_15x" => "ultra",
        _ => key,
    }
}
