# Security dependency patches

Status: Current
Owner: Platform + security
Last updated: 2026-12-27

GitHub withdrew the http-cache-semantics advisory on 2026-10-28 and the braces
advisory on 2026-10-23. Their audit ignores and policy exceptions are removed.
The source patches below remain as tested defensive behavior; this cleanup does
not remove those protections or change package versions.

`node-forge` is held at `>=1.4.4` by the root override. That release carries the
fix for [GHSA-w73w-hhm4-q25p](https://github.com/advisories/GHSA-w73w-hhm4-q25p)
(RSA multi-prime private keys read as two-prime keys, which leaks a factor of the
modulus in signatures; affects `<= 1.4.3`) on top of the fixes the earlier floor
`1.4.3` already carried: the four advisories published against `<= 1.4.2` (TLS client
crashes on a record without a session and on an unsupported compression method, a
regular-expression denial of service in header and cookie trimming, Ed25519
verification that accepted small-order keys) and
[GHSA-86w9-cpqp-85rv](https://github.com/advisories/GHSA-86w9-cpqp-85rv) (`<= 1.4.0`).
`1.4.4` was installed after its seventh day, so it needs no release-age exclusion. No
audit ignore or exception exists for the package.

`terser` is held at `5.51.3` or newer for a lockfile alert, not a `pnpm audit`
finding: [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44)
(an input source map's `sourcesContent` leaks input source into the output; affects
`>= 5.0.0, < 5.51.3`). The root override `terser@>=5.0.0 <5.51.3` selects `5.51.3`
and leaves the other majors alone. It is a minor-version bump inside the range
every consumer already declares, so it needs no patch. `5.51.3` was installed after
its seventh day.

`semver` is held at the fixed release of each major for a lockfile alert:
[GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) (a
regular-expression denial of service in range parsing; affects `< 5.7.3`,
`>= 6.0.0, < 6.3.2` and `>= 7.0.0, < 7.8.6`). The root overrides `semver@<5.7.3`,
`semver@>=6.0.0 <6.3.2` and `semver@>=7.0.0 <7.8.6` select `5.7.3`, `6.3.2` and
`7.8.6`. Each stays inside its own major, and with default options the old and new
releases give the same answers for every version range in the lockfile, so it needs
no patch. The third also moves the consumers that pin `7.7.4` exactly
(`@workflow/core`, `@workflow/next`) or declare `~7.7.3` (`app-builder-lib`), and for
them the `7.8` line rejects some malformed wildcard ranges that `7.7.4` accepted,
such as `=0.x.3`. With `includePrerelease` it also reads a caret range on a zero
major differently, and a tilde range on a partial version: `^0.2.3` was
`>=0.2.3-0 <0.3.0-0` and is `>=0.2.3 <0.3.0-0`, and `~1.2` was `>=1.2.0 <1.3.0-0` and
is `>=1.2.0-0 <1.3.0-0`. Of those three only `@workflow/core` sets that option, on
the one range `>=4.6.0 <5.0.0-0 || >=5.0.0-beta.15`, which both releases read the
same. All three
releases were installed after their seventh day.

`css-what` is held at `8.1.0` for three lockfile alerts that affect the releases from
`2.0.0` or `3.0.0` up to it:
[GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) and
[GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff) (deeply
nested selectors exhaust the call stack in the parser and in the serializer) and
[GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4) (raw CSS
structural delimiters are accepted and emitted again). The root override
`css-what@<8.1.0` selects `8.1.0` under `css-select@5.2.2` and
`cheerio-select@2.1.0`, which declare `^6.1.0`. It crosses two majors because the
dependents cannot move: `css-select@7` does use the fixed line, but it removes
`_compileToken`, which `cheerio-select@2.1.0` calls, and `cheerio@1.2.0` and
`cheerio-select@2.1.0` are the newest of their packages. `8.1.0` ships ES modules
only. The CommonJS builds of both dependents load it with `require()`, which the Node
engine this repository requires supports, and their ES module builds import it. The
names they import (`parse`, `SelectorType`, `AttributeAction`, `isTraversal`) are
unchanged. `parse()` now refuses an unescaped `{`, `}`, `@` or `(` at the start of a
name, and accepts an attribute name with an unescaped colon, such as `[xlink:href]`,
which `6.2.2` refused. The consumers are `@vscode/vsce`, `webdriverio` and the
`react-native-svg/css` entry, which the mobile app does not import, so Metro does not
bundle it and only the test named below loads it under Jest. Jest's module loader
does not run ES module syntax, so the mobile Jest configuration transforms
`css-what`; without that, `react-native-svg/css` fails on `8.1.0` with `Unexpected
token 'export'`. `apps/mobile/__tests__/SvgStylesheetInlining.test.ts` loads that
entry and matches a stylesheet through it, with the same result as on `6.2.2`. The
Metro bundle path was not run. After the install, `cheerio` under `@vscode/vsce` and
under `webdriverio` returns the same nodes for 24 selectors as it did on `6.2.2`,
through its CommonJS and its ES module entry. Two selectors that cheerio cannot match
differ: `@media` is now refused where it matched nothing, and `p:before` is refused
with another message, because `8.1.0` reads the one-colon form as a pseudo-element.
`8.1.0` was installed after its seventh day.

| Advisory                                                                 | Package                      | Repair and compatibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------ | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GHSA-ch52-4w7c-c8xp](https://github.com/advisories/GHSA-ch52-4w7c-c8xp) | `http-cache-semantics@4.3.0` | Storage restrictions, shared-cookie restrictions, `Vary: *`, `no-cache`, and shared `proxy-revalidate` cannot be overridden by client stale allowances or stale extensions. Successful origin validation remains supported. Newly supplied eligible 304 headers update the stored policy. Prohibited cached entries expire immediately; callers must obtain a full response when an old forbidden body cannot be reused. Public zero-freshness responses may still use permitted stale caching. |
| [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) | `braces@3.0.3`               | Parser nesting, recursive AST walkers, array flattening, and parent-chain traversal have a fixed 128-level limit. Extremely deep patterns and supplied ASTs throw a controlled `SyntaxError`. Ordinary globs, ranges, escapes, quotes, and documented options retain their tested behavior.                                                                                                                                                                                                     |

Neither advisory has an active exception in the canonical registry,
`.github/security-gate-policy.json`. The guard's patched-waiver tests still
require exact patch bytes, manifest/lock bindings, dependent scopes and expiry.
The blocking script-test chain exercises the installed packages and reconstructs
upstream source offline by reversing the patch for failing controls.

The regression evidence establishes the retained behavior. An attacker-accessible
product path and product impact have not been established. This is dependency
hardening, not a claim that the withdrawn advisories established application
exploitability or a complete application security review. Existing upstream
`must-revalidate` and `stale-if-error` semantics are outside this patch's scope.

Remove a retained patch only after its maintained dependency preserves the same
required behavior and compatibility controls. Keep other high-severity
advisories blocking. CLI filesystem fixtures use an unexpired test policy, while
an explicit expired-policy control still verifies the real UTC-date check.

`http-cache-semantics` moved from `4.2.0` to `4.3.0` on 2026-12-21 for
[GHSA-f27v-pv5m-c5g6](https://github.com/advisories/GHSA-f27v-pv5m-c5g6): a
`Vary` list that holds `*`, such as `Accept, *`, matched like any other header
name. That release fixes the request match and nothing else the patch covers, so
the patch was carried over unchanged except that its own storage check reads the
wildcard inside a list too.

## Glob matcher repeated extglobs

[GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) was
filed against `picomatch` through 4.0.7, the newest release. GitHub withdrew it
on 2026-11-18 as not a security issue, and the npm audit registry no longer
reports it. The matcher behavior it described is unchanged upstream: a repeated
extglob such as `+(*a)` compiles to a group with an unbounded quantifier inside
another one, and a string of about forty characters that does not match keeps
the matcher backtracking for longer than any request or build would wait.

`patches/picomatch@4.0.7.patch` extends the check upstream already runs on
repeated extglobs. A `+(...)` or `*(...)` whose body holds a wildcard, a
negation extglob or another repeat, at any depth, is matched as literal text,
which is what upstream already does with the repeats it recognises as unsafe.
Upstream's own safe rewrites are kept, and so are its options:
`maxExtglobRecursion: false` turns the analysis off and a number allows that many
nested repeats. Every other glob compiles to the same expression as before.

No audit exception is active. The advisory's audit ignore and its entry in
`.github/security-gate-policy.json` (`picomatch-redos-no-upstream-fix`, which
expired on 2026-12-17) were removed on 2026-12-19 rather than extended, because
the audit passes without them. The patch and its test remain as tested defensive
behavior, like the patches above. Remove them together only after a `picomatch`
release answers these patterns at once by itself.

`scripts/picomatch-extglob-redos.test.cjs` runs in the blocking script-test
chain against the installed package. It reverses the patch offline to show the
upstream source does not finish on the advisory's patterns, then shows the
patched source answers them and their variants at once.

What this does not establish or cover:

- No product source imports a glob matcher. `picomatch` is reached through
  build, lint, test and bundling tools, whose patterns come from this
  repository's own configuration. An attacker-accessible path to it has not
  been established.
- A repeat whose branches overlap without an unbounded quantifier, such as
  `+(a?(a))`, still backtracks more than linearly, as it does upstream. That is
  outside this advisory and this patch.
- A copy of `picomatch` that another package ships inside its own bundle is
  not installed through the lockfile, so neither the audit nor this patch
  reaches it. Next.js ships one under `next/dist/compiled`.

## SQLCipher engine source

Retained Tauri uses `rusqlite` 0.42.0 with bundled SQLCipher and vendored
OpenSSL. Its `libsqlite3-sys` 0.40.0 build dependency requires crates.io
`sqlcipher-src` `=420.0.0`, and `Cargo.lock` resolves
`sqlcipher-src@420.0.0+sqlcipher-4.20.0-sqlite-3.54.1-libtomcrypt-1.18.2`
with checksum
`fd6b5280ed2593d07b2816ec531821c15c306903bcca224716f1fbcc2bbfedfe`. That
crate carries the unmodified SQLCipher 4.20.0 amalgamation and header from the
[upstream release](https://github.com/sqlcipher/sqlcipher/releases/tag/v4.20.0),
which uses SQLite 3.54.1, above RUSTSEC-2026-0459's 3.54.0 fixed floor. The
fix therefore comes from the registry crate; no Cargo patch or in-repository
copy of the SQLCipher source remains. Provenance and licenses live in
`THIRD_PARTY_LICENSES.md`. Retained Tauri's resource map ships Zetetic's
license from `apps/desktop/src-tauri/licenses/sqlcipher-LICENSE.txt` to
`licenses/sqlcipher-LICENSE.txt` in the bundle.

Keyed connections require the fixed SQLite floor and a nonempty SQLCipher
version before reading a schema, because plain SQLite silently accepts an
unknown key PRAGMA. Encryption tests assert the actual linked versions, reject
unkeyed and wrong-key reads, and read/update/checkpoint a database generated
with the previous SQLCipher 4.5.7 engine. Existing plaintext migration and
machine-key rekey tests also remain required. Keep the engine-level and
old-format compatibility tests when the binding moves to a newer SQLCipher
source. No advisory ignore or plaintext fallback is added; the only license
allowance is the `sqlcipher-src` exception in `deny.toml`.

Calamine is at 0.39.0 in the CLI (exact pin) and retained Tauri; the pin was first
raised to 0.38.0 for RUSTSEC-2026-0436. CLI reader tests cover a short OLE directory, a cyclic
DIFAT chain and valid spreadsheet values/formula caches. The same short-directory
fixture was independently run against 0.37.0 and reproduced its bounds panic.
The full maintenance scan remains tracked separately under
`RUST-DEPENDENCY-ADVISORIES-01`.

`lettre` is held at `0.11.24` or newer by the retained Tauri manifest. That
release fixes the six advisories RustSec published against `0.11.23` on
2026-11-17, RUSTSEC-2026-0560 to RUSTSEC-2026-0565: forged SMTP replies during
STARTTLS, command injection through a bare line ending, a message sent to a
different address than the quoted one, two panics and unbounded buffering of a
server reply. No audit ignore exists for the package.

## zbus and unknown header fields

[RUSTSEC-2026-0724](https://rustsec.org/advisories/RUSTSEC-2026-0724) (GHSA-pw6x-mf6v-82h4, CVSS 5.5)
covers every `zbus` before 6.9.0. One D-Bus message with a header field that the crate does not know ends
the reading of the connection. Where the bus passes such fields on, as dbus-broker and dbus-daemon before
1.13 do, another program on the same computer can so cut the desktop app off from notifications, file
dialogs, accessibility and the keyring. Versions before 6.0 stop at an unknown header flag too, and current
versions of dbus-daemon still pass those on, so an unrepaired zbus 5 is open to this on either bus. The D-Bus
specification asks for both to be ignored. Only the Linux builds use D-Bus.

**zbus 6 takes the release that has the fix.** `ashpd` 0.14 and `notify-rust` resolve `zbus` and
`zbus_macros` 6.9.0. Both were published on 2026-12-26 and locked on 2026-12-27. As security updates they
skip the seven days of waiting, which end on 2027-01-02.

**zbus 5 has no fixed release,** and upstream's `zbus-5` branch had no fix on 2026-12-27. The newest
`accesskit_unix`, `atspi`, `tauri-plugin-notification` and `tauri-plugin-single-instance` still require `^5`.
`ashpd` 0.14 and `oo7` 0.7 have moved to zbus 6, but the newest `gpui-pre-linux` asks for `ashpd` 0.13 and
`oo7` 0.6. The root `[patch.crates-io]` therefore selects `patches/zbus`, the published 5.19.0 with the fix
of 6.9.0 carried over; `patches/zbus/README.md` has the checksum and every difference. An unknown field is
skipped by its bytes, as 6.9.0 does it, and its value is never decoded. Decoding it and dropping the value was
tried and is not enough: a field that names a file descriptor still ended the connection, and an array of 16 MB
took 1.6 GB of memory.

It is safe because nothing else about reading changes. Code 0, a broken known field and a field that runs
past its end still end the connection. Generated and damaged headers were read by all three: the copy read
each one that published 5.19.0 reads and gave the same values, read each one that 6.9.0 reads, and read headers
with unknown fields as 5.19.0 reads them without. `apps/desktop/gpui/tests/dbus_unknown_fields.rs` sends such
messages over a real socket. It fails against the published 5.19.0 and runs in the native desktop job of
`ci.yml`.

What this does not cover:

- `cargo deny` and `cargo audit` compare advisories only with crates from the registry. They report neither
  this advisory nor a later one for the copy, so read each new `zbus` advisory against it by hand.
- `Cargo.lock` still lists `zbus` 4.4.0, below `secret-service` 4.0.0, because of a cargo rule about optional
  features of `keyring` 3. No target and no feature set builds it, and `cargo deny` does not count it, but
  `cargo audit` reads the whole file and reports it. Do not drop keyring's `crypto-rust` feature to get rid
  of it: with that feature keyring encrypts what it sends to the keyring service, without it, it does not.
- A message of an unknown type still ends the connection, as it does in 6.9.0.
- zbus 5 does not check the interface, member and error names of a message as it reads it, and panics on an
  invalid one later. A bus refuses such messages, so only a peer that is connected directly could send one, and
  the desktop app has none.

Remove the copy when `cargo tree -i zbus@5 --target all` names only the test's own dependency, or when a
fixed 5.x is released: delete `patches/zbus`, its lines in the root `Cargo.toml` and its entries in
`scripts/config/derived-sources.json` and `THIRD_PARTY_LICENSES.md`, and keep the test on the version that
remains.

## Query parser interoperability

The root override installs `decode-uri-component` 0.5.1 or newer for
[GHSA-qr28-fpjm-wq7f](https://github.com/advisories/GHSA-qr28-fpjm-wq7f).
That release is ESM-only. Expo Router's `query-string@7.1.3` still requires a
CommonJS callable, so `patches/query-string@7.1.3.patch` selects the decoder's
default export. The patch keeps the upstream patched decoder and does not add
an audit exception. The project's Node 24 toolchain supports the synchronous
require of this ESM module; Metro bundles the same default export.

`scripts/query-string-compatibility.test.cjs` exercises the actual Expo dependency
path, Unicode and single-pass query parsing, and a bounded malformed-input
case. Reversing the patch against the installed parser reproduces its
`decodeComponent is not a function` failure. Remove this interoperability patch
when the Expo dependency graph consumes a parser that supports the ESM decoder
directly, retaining the installed-package compatibility checks.

## Glob and minimatch interoperability

The root override selects `minimatch@11.0.10` for
[GHSA-g3hv-75wg-m249](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249)
and [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w),
and `glob@14.0.6` for modern glob consumers affected by
[GHSA-3g3m-2fjr-6pw4](https://github.com/isaacs/node-glob/security/advisories/GHSA-3g3m-2fjr-6pw4)
and [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c).
The first patch bounds optimization-level-2 pattern amplification and skips
quadratic deduplication for large sets. The second stops Promise and stream
directory traversal after cancellation, and the third applies the brace-expansion
limit to `ignore` patterns as it already applies to `pattern`. These upgrades add
no audit exception. The VS Code extension, the one direct consumer, declares
`^14.0.6`.

Minimatch 11 replaces parsed regular expressions with `Matcher` objects and
removes `makeRe`. The following pnpm patches preserve installed consumer
contracts while retaining the patched matcher:

- `glob@6.0.4` and `glob@7.2.3` use `Matcher.pattern` and `Matcher.test` at their
  existing directory-matching sites. Glob 6 also uses glob 7's established
  non-string mapping before checking whether a pattern is absolute.
- `glob@8.1.0` also preserves raw-pattern leading-dot eligibility when a
  character class becomes a literal string. Its baseline used minimatch 5,
  which kept `[.]hidden` as a regular expression. Glob 6 and 7 already resolved
  minimatch 10, which optimized that pattern to a literal. Only glob 8 needs
  the additional eligibility flags. Original pattern rows remain available
  for `nonull`, and blocked asynchronous rows complete on the next tick.
- `eslint-plugin-import@2.32.0` uses public `Minimatch` instances and `match` in
  `no-internal-modules`, replacing its removed `makeRe` calls. Its six other
  wildcard rule paths select the public named function.
- React and JSX accessibility lint rules and `dir-compare` select the public
  named function at their existing wildcard call sites.
- The ESM entries of `@eslint/config-array@0.21.2` and `@eslint/eslintrc@3.3.7`
  import the public `Minimatch` class directly. Their CommonJS entries retain
  their existing class imports.
- `@electron/asar@3.4.1` selects the public named `minimatch` function for
  unpack patterns. Its exports and callback-based glob bridge remain intact.

WDIO's Mocha dependency selects the already-supported `mocha@11.8.0`; the
coverage discovery dependency selects maintained `test-exclude@8.0.0`.
`filelist@1.0.6` retains its public namespace `match` calls without a patch.
Generate replacement/deletion patches through `pnpm patch-commit` with Git's
`diff.context=0` scoped to that subprocess. For glob 8's insertion-only hunks,
retain normal context and set `diff.suppressBlankEmpty=true` instead; pnpm
10.34.7 shifts those insertions when context is zero. Both representations
keep the standard staged whitespace check intact. Retain the package-hash
and installed behavior checks after regeneration. Do not edit generated
patch grammar or change global Git settings.

The exact early-release exceptions for path-scurry and the nonrecursive matcher
follow the existing seven-day installation policy; `minimumReleaseAge` remains
unchanged. `glob@14.0.6` was installed after its seventh day, so its exclusion is
removed.

`scripts/glob-minimatch-compatibility.test.cjs` resolves these packages through
their actual desktop, mobile and web dependency parents. Fixed independently
captured fixtures cover legacy matching, hidden files, ignores, callbacks,
match events and cancellation. Additional checks exercise the preprocessing
limits, modern glob cancellation, ASAR unpacking, ESLint restrictions, WDIO's
real Mocha adapter and Jest coverage. The tests do not install alias
dependencies or retain vulnerable matcher versions for differential controls.

Remove each interoperability patch when its maintained parent consumes the
patched matching APIs directly, preserving the corresponding installed-package
regressions. Application exploitability and execution on a Windows filesystem
remain separate validation questions.

## plist 5 for packages written against plist 3

[GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp) covers
`plist < 5.0.1`: a binary property list of a few hundred bytes whose objects name
each other repeatedly is read once per reference, which exhausts memory. The root
override holds `plist` at `5.2.1`. `5.1.x` wrote dates with fractional seconds
that Apple's tools reject, and `5.2.2` had not reached its seventh day.

No consumer declares `plist@^5`. `app-builder-lib`, `@electron/osx-sign`,
`@electron/universal` and `simple-plist` (through Expo's `xcode`) declare `3.x`.
They call `parse` and `build` on strings, which both majors export. The package
is now an ES module, which Node loads through `require` from 22.12; this
repository runs Node 24, on EAS as well. Jest does not, so the mobile Jest
configuration transforms it. It needs `@xmldom/xmldom@^0.9.10`, so the root
override for `0.8.15`, which `@expo/plist` uses, does not apply to it.

`scripts/plist-compatibility.test.cjs` runs in the blocking script-test chain. It
runs each consumer through the copy it loads, has `plutil` check the files they
write on a Mac, and reads the advisory's chained binary list. Drop the override
when those packages declare `plist@^5`.

## parse5 8 for packages written against parse5 7

[GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) covers
`parse5 >=7.0.0 <8.1.1`: two unpaired low surrogates in a row decode to a code
point that does not exist, and the parser throws. The shared chat renderer parses
HTML in a message with it, so such a message broke the whole view. The root
override gives `8.1.1` to every consumer.

`hast-util-raw`, `hast-util-from-html`, `cheerio` and `jsdom` before 30 declare
`parse5@^7`, which has no fixed release. Version 8 is an ES module, which Node 24
loads through `require`. `MarkdownContent.render.test.tsx` renders the input
through the real pipeline. Drop the override when `hast-util-raw`,
`hast-util-from-html`, `cheerio` and `jsdom` all declare a fixed version.

## Tar 8 and the node-gyp header download

`tar` is held at `8.0.2` by the root override. Seventeen high advisories sit at
`apps/desktop > electron-builder > app-builder-lib > tar` and every one of them is
fixed only in `8.x` (most in `8.0.0`, GHSA-7c32-79xj-j3jp in `8.0.2`; `7.5.24` fixes
a single one, GHSA-ph3c-p786-j4rp). The override is an exact version because the
major changes the API: there are no callbacks and no Node streams, and `extract()`
reads `file` or `input`. Every consumer in the lockfile resolves this one copy.

Three packages declare `tar@^7`. Each was read against the 8.0 API, not assumed:

- `app-builder-lib@26.18.1` calls `create({file, portable, cwd, prefix}, [dir])` for
  archive targets and `extract({file, cwd, strip})` for downloaded toolsets. Every
  option still exists, both calls are awaited and read a file, so it is unpatched.
- `e2b@2.63.0` (web, through `@e2b/code-interpreter` and `@e2b/desktop`) calls
  `create({gzip, cwd, follow, noDirRecurse, file}, paths)` through a dynamic import
  and awaits it. Every option still exists, so it is unpatched.
- `node-gyp@12.4.0` (through `@electron/rebuild`, so through electron-builder's
  native rebuild) downloads the header tarball and pipes it through a SHA-256
  transform into `tar.extract()` as a stream. Under tar 8 that call throws
  `extract needs input or file`. `patches/node-gyp@12.4.0.patch` reads the response
  body, hashes the same bytes with `crypto`, records the digest where the transform
  did, and passes the bytes as `input`. The `--tarball` branch already passes a
  `file`, which tar 8 accepts, and the options `strip`, `cwd`, `filter` and `onwarn`
  keep their meaning.

The same patch fixes a second fault that patching creates. pnpm installs a patched
package in a directory named `node-gyp@12.4.0_patch_hash=<hash>`. gyp writes its input
files as prerequisites of the generated Makefile's regeneration rule, and `make`
reads a prerequisite containing `=` as an assignment, so every from-source build
stops with `Makefile: *** commands commence before first target`. When the node-gyp
directory contains `=`, the patch passes `-Gauto_regeneration=0` so that rule is not
written; a build reconfigures before it compiles, so nothing relies on it.

`scripts/tar-compatibility.test.cjs` runs the real patched node-gyp CLI against a
local header server (extraction, the checksum comparison with a tampered digest,
the `--tarball` branch and a configure plus `make` of an empty target from the
patched directory) and runs the `create` and `extract` options the other two
consumers pass.

`tar@8.0.2` was published on 2026-11-28, so the seven-day policy holds it until
2026-12-05. The security fix is installed under an exact `minimumReleaseAgeExclude`
entry; remove that entry, and the comment above it, after 2026-12-05. `8.0.3` to
`8.0.5` exist; move the override when they have aged.

pnpm applies a patch only while it builds a package, and an incremental install builds only
the packages reachable from a new or changed direct dependency. node-gyp is reached through
`electron-builder > app-builder-lib > @electron/rebuild`, none of which changes, so an install that
only adds the patched directory left it unpatched against tar 8 (header downloads then fail with
`extract needs input or file`). The root `devDependencies` therefore pin `node-gyp` at the exact
patched version: a direct dependency is always built. Keep the pin equal to the version in
`pnpm.patchedDependencies`. A checkout installed before the pin needs one `pnpm install --force`; the
test `every installed node-gyp copy carries the tar 8 patch` names that repair when it finds an
unpatched copy.

Remove the node-gyp patch when a node-gyp release depends on `tar@^8`; `13.1.0`
(the latest on 2026-12-02) still declares `^7.5.7`. Upgrading node-gyp without the
patch brings the header download back to a failure, which the test catches.
