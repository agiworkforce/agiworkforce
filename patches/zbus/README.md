# zbus 5.19.0, repaired for RUSTSEC-2026-0724

This is the published crate `zbus` 5.19.0 (SHA-256
`5db4be7c075cb421e4b7ee645541604239bd243ba7c357511f4ff3a74b555907`, commit
`7518d73db4dbf830ec1c9c43865bf8aeae9a8ffd`), copied and changed on 2026-12-27. The root `Cargo.toml` puts
it in the place of every zbus 5 through `[patch.crates-io]`. Why it exists, how it is tested and when it
goes: `docs/security/dependency-patches.md`, "zbus and unknown header fields".

## What differs from the published crate

- `src/message/encoded_fields.rs` is new. It skips header fields with an unknown code, as zbus 6.9.0 does.
- `src/message/field_code.rs`, `src/message/fields.rs`: code 0 is an error, any other unknown code is not.
- `src/message/header.rs`: unknown header flags are dropped instead of being an error.
- `src/message/mod.rs`, `src/connection/socket/mod.rs`: read the fields through the new file.
- `Cargo.toml`: the version is `5.19.0+agi.1`. Tests, benchmarks, examples, their dependencies and the
  docs.rs settings are gone, and so are their files. `CHANGELOG.md`, `Cargo.lock`, `Cargo.toml.orig` and
  `.cargo_vcs_info.json` are left out too.
- `README.md` is this note, because the crate includes that file.
- Five long dashes in comments are commas or colons, and two comments in `src/connection/socket/mod.rs`
  give a reason for `unimplemented!`, because guards in this repository ask for that.

To see all of it, compare this folder with the crate:

```bash
curl -sSLO https://static.crates.io/crates/zbus/zbus-5.19.0.crate
sha256sum zbus-5.19.0.crate && tar -xzf zbus-5.19.0.crate
diff -r zbus-5.19.0 patches/zbus
```
