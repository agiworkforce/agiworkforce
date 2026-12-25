//! Plan keys renamed on 2026-12-12, read only: a server not yet migrated or an
//! on-disk tier cache written before the rename still names Premium `pro` and
//! Ultra `max_15x`. The Basic plan was removed on 2026-12-24
//! (D-2026-12-24-05): a stored or received `basic` is read as Free, never as a
//! paid plan. Mirrors `packages/contracts/types/src/renamed-plan-keys.ts`.

pub fn current_plan_key(key: &str) -> &str {
    match key {
        "pro" => "premium",
        "max_15x" => "ultra",
        "basic" => "free",
        _ => key,
    }
}
