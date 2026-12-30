# Secrets and encryption

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

This document lists the kinds of secrets we hold, where each kind is kept, who can read it and what to do
when one gets out. It also says what is encrypted, by whom and with which key, and what is not. It names
variables, never values.

It does not own:

- the steps to rotate the three database encryption keys, their due dates, or the custody of the desktop
  and CLI signing keys: [security.md](security.md) sections 3 and 4;
- the complete list of settings: `apps/web/.env.example` and the `.env.example` of each other program;
- staff access to production and what happens when somebody leaves:
  `docs/runbooks/break-glass-production-access.md`;
- a leak of personal data: `docs/runbooks/personal-data-breach.md`.

## Rules for everyone

1. A secret is never written in the repository, a chat, a ticket, a screenshot, a log or a command line.
   Pass it on standard input, or through the environment of one process.
2. Production values are never copied into a local file. Local work uses its own test values and seeded
   accounts (`docs/development/local-test-accounts.md`). One known breach of this rule is open:
   `DEV-LOCAL-ENV-PRODUCTION-STORAGE-01`.
3. A name that starts with `NEXT_PUBLIC_` is sent to every visitor. Never give a secret such a name.
4. An agent does not need a production secret to do its work. If a task seems to need one, stop and ask.
5. **Never make up a new value for an encryption key the live product already has.** What it sealed is
   lost with it.
6. Store a server secret in Vercel as the type Secret, which cannot be read back after saving, not as
   Config, which can.

## Classes and where they are held

"Today" is production on Vercel and Neon, checked against the code on 2026-12-26. On our own machine
(prepared, not in use) the settings of the server live in `/etc/agi-host`, one file for each reader,
written by `infrastructure/self-host/host.sh`.

| Class                                                         | Examples by name                                                                                  | Held today                                                                                                                                                                             | Read by                                   | Changed by                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------- |
| Database encryption keys                                      | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY`, `GITHUB_TOKEN_ENCRYPTION_KEY`, `TOTP_ENCRYPTION_KEY`     | Vercel settings, except the first, which is recorded as not set in production yet (`audit/decisions/founder-actions.md`). No copy elsewhere is recorded (accepted risk, security.md 3) | The web server                            | security.md section 3                                                              |
| Database and cache access                                     | `AGI_DATABASE_URL`, `UPSTASH_REDIS_REST_TOKEN`                                                    | Vercel settings; the `production-web` environment on GitHub for migrations                                                                                                             | The web server, the migration job         | A new password at the vendor, then the setting                                     |
| Our own signing and hashing values                            | `CSRF_SECRET`, `CRON_SECRET`, `JWT_SECRET`, `LOG_SALT`, `IP_HASH_PEPPER`, `EMAIL_HASH_PEPPER`     | Vercel settings                                                                                                                                                                        | The web server, the scheduler for its own | A new random value. `CSRF_SECRET_PREV` keeps the old one valid for a while         |
| Vendor keys                                                   | `CLERK_SECRET_KEY`, `STRIPE_SECRET_KEY`, `RESEND_API_KEY`, `E2B_API_KEY`, the model provider keys | Vercel settings. `model-probe.yml` and `evals.yml` read GitHub repository secrets of the same names, which were not set on 2026-12-12 (`CI-LIVE-EVAL-CREDENTIAL-MISSING-01`)           | The web server; those two workflows       | A new key at the vendor, then the setting, then revoke the old one                 |
| File storage                                                  | `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`                                  | Vercel settings. The pair opens every uploaded file                                                                                                                                    | The web server                            | A new key at Cloudflare, then the setting, then delete the old one                 |
| Deployment tokens                                             | `VERCEL_TOKEN`, `FLY_API_TOKEN`, `RAILWAY_TOKEN`                                                  | GitHub secrets                                                                                                                                                                         | The deploy workflows, disabled today      | `docs/architecture/release-architecture.md` section 7                              |
| Operator tokens                                               | A GitHub token, `CLOUDFLARE_API_TOKEN`, an Apple app password                                     | Held by the founder. What has to be replaced is `SEC-W2-EXPOSED-CREDENTIALS-UNROTATED-01`                                                                                              | A person at a terminal                    | At the vendor, then every place that used it                                       |
| Webhook secrets                                               | `STRIPE_WEBHOOK_SECRET`, `GITHUB_WEBHOOK_SECRET`                                                  | Vercel settings and the sender                                                                                                                                                         | The route that receives the event         | At the sender first                                                                |
| Secrets between our own services                              | `SIGNALING_INTERNAL_SECRET`, `UPLOAD_SCAN_WEBHOOK_TOKEN`                                          | Both services                                                                                                                                                                          | Those two services                        | The scanner takes two tokens at once, see [upload-scanning.md](upload-scanning.md) |
| Improvement runner (on `main`, not in use)                    | `IMPROVEMENT_RUNNER_TOKEN`, `IMPROVEMENT_GITHUB_TOKEN`, `IMPROVEMENT_ANTHROPIC_API_KEY`           | No record that any is set. The first belongs in the server's settings and at the runner, the others at the runner only. A Mac can use the model program's own sign-in for the last     | The web server (first), the runner (all)  | The first: a new random value in both places. The others: at the vendor first      |
| Release and signing keys                                      | The CLI release key, `TAURI_SIGNING_PRIVATE_KEY`, `APPLE_CERTIFICATE`, `EXPO_TOKEN`               | See "Signing keys" below. `EXPO_TOKEN` is in the GitHub environment `mobile-store-release`                                                                                             | One release workflow each                 | security.md section 4; the release runbook of each app                             |
| People's connector tokens and client secrets                  | Columns ending in `_enc`                                                                          | The database, sealed                                                                                                                                                                   | The connector broker only                 | The person reconnects                                                              |
| Passwords and access tokens we issue                          | API keys, directory sync tokens, device tokens, recovery keys                                     | The database, as a hash. The value is shown once                                                                                                                                       | Nobody can read them back                 | The person or admin replaces them                                                  |
| A person's own provider key, and the CLI's account credential | none, the person enters it                                                                        | Their computer: the system key store, or an owner-only file                                                                                                                            | `agi` on that computer                    | The person                                                                         |

`CONFIG_KEY_DESCRIPTORS` in `apps/web/lib/validate-env.ts` records, for each server setting it knows,
whether it is secret, which part of the code owns it and where it is required. The server refuses to
start without the ones it cannot work without. `DEVICE_TOKEN_ENCRYPTION_KEY` is an old name that
encrypts nothing.

### Signing keys

Where each signing key is on record. The dates are of the last recorded check, not a live reading.

| Key                                                            | Held in                                                                                                                                                                                                                                                                                                              | State                                                                                                                                                  |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tauri updater key (retained desktop build, not the public app) | The founder's workstation and a GitHub repository secret                                                                                                                                                                                                                                                             | Compromised, recorded 2026-10-17. Not replaced, no offline copy, its release workflows are disabled ([security.md](security.md), section 4)            |
| CLI release key                                                | The login keychain of the Mac that releases, put there by `scripts/release/mac-release.sh cli-key`. Until that is done, the secret of the GitHub environment `cli-release`, which nothing reads any more and which the founder then deletes. A copy in the founder's password manager is asked for and not confirmed | In use since `v-cli-0.0.1`. Not in this Mac's keychain on 2026-12-30                                                                                   |
| Apple Developer ID certificate and notary key (public Desktop) | The founder's login keychain, and a key file only its owner can read (`docs/runbooks/desktop-electron-macos-release.md`)                                                                                                                                                                                             | Present on the founder's earlier Mac on 2026-12-04, not on the Mac Studio on 2026-12-30 (`scripts/release/mac-release.sh check`). Nothing is in GitHub |
| iOS distribution certificate                                   | Expo, once it is made                                                                                                                                                                                                                                                                                                | No record that it was made (`docs/runbooks/mobile-store-first-release.md`, 6.2)                                                                        |
| Android upload key                                             | Expo, which can make it by itself                                                                                                                                                                                                                                                                                    | Whether it exists is not recorded; the Expo project settles it. Google signs the installed app again with its own key (same runbook, 6.3)              |

A desktop update signing key was exposed on 2026-12-04. Whether it was the Tauri updater key or the
Electron signing credential is not settled (`SEC-W2-EXPOSED-CREDENTIALS-UNROTATED-01`); the founder answers.

### Who can read them

- **Vercel settings, the Neon project, vendor consoles:** the people with an account there. The list and
  the way to remove somebody are in the break-glass runbook.
- **GitHub secrets:** a workflow can use them, a person cannot read them back. Which branch or tag may
  use which environment is in `.github/rulesets/environments.json`. The environment `improvement-runner` is not
  in that file; `tools/improvement-runner/README.md` says how to make it and that only `main` may use it.
- **The model:** never. Sealed columns are opened only inside the connector broker, and
  `check:connector-credential-containment` fails when another module does it. A coding tool in a cloud
  sandbox gets a short-lived token for our proxy, never our provider key. The improvement runner starts its
  model program with that program's own sign-in and with none of the runner's secrets (`engineEnvironment` in
  `tools/improvement-runner/src/environment.ts`), and searches what the model wrote for both before a commit
  (`createCredentialSearch` in `credentials.ts` beside it).

## Encryption

### In transit

| Path                                | How                                                                                                                                                                                     |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser and apps to us              | HTTPS, ended by the host's edge. The app also sends a rule that upgrades plain addresses (`apps/web/proxy.ts`)                                                                          |
| Web server to the database          | The Neon adapter refuses a connection string that does not ask for encryption (`packages/platform/data-layer/src/adapters/neon.ts`). Neon also rejects connections without it           |
| Web server to vendors and providers | HTTPS                                                                                                                                                                                   |
| Inside our own machine (planned)    | The database connection is encrypted and its certificate is checked. The authority that signed it is made on the machine and its key is deleted at once (`create_secrets` in `host.sh`) |
| Remote Control messages             | HTTPS to the relay. The messages are signed but not encrypted from end to end: `DESKTOP-REMOTE-CONTROL-RELAY-READS-PAYLOADS-01`                                                         |

On our own machine Cloudflare will end the visitor's encrypted connection and pass it on through a tunnel,
so Cloudflare could technically see the traffic. Today Vercel is in that place.

### At rest, in the cloud

| Data                                                                      | Protection we add                                                | Protection by the vendor                                                                                                                                   |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connector tokens, client secrets, second factors, webhook signing secrets | AES-256-GCM, by the key ring below                               | as the next row                                                                                                                                            |
| Chats, messages, memory, projects, settings                               | **None.** We add no layer of our own over them                   | Disk encryption at the database host. Neon's security overview does not describe it, so we have not verified the details; its trust centre would settle it |
| Uploaded and generated files                                              | None                                                             | Cloudflare R2 encrypts every object with AES-256 and manages the keys                                                                                      |
| Passwords of people                                                       | We never hold them; the identity provider does                   | Unknown to this repository                                                                                                                                 |
| A person's API keys and directory sync tokens                             | Argon2id hash                                                    | as above                                                                                                                                                   |
| Workspace admin API keys, device tokens and recovery keys                 | SHA-256 hash of a long random value                              | as above                                                                                                                                                   |
| Server and access logs                                                    | Known shapes of credentials are removed before a line is written | Unknown to this repository                                                                                                                                 |

Two limits to know before you make a promise to a customer:

- A second-factor secret stored in the old plain form, from before the current scheme, is refused at use and
  not converted (`openTotpSecret` in `apps/web/lib/crypto/totp-envelope.ts`). Whether production still holds
  any is unknown; the dry run of `scripts/reencrypt.mjs` counts them as `plaintext`.
- `cloud_code_environments.env_vars_encrypted` exists in the database (migration 0423) and nothing in the
  web app writes it. Do not describe saved environment variables as a feature.

### Key hierarchy

```mermaid
flowchart TB
  ENV["Server settings"] --> C["CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY"]
  ENV --> G["GITHUB_TOKEN_ENCRYPTION_KEY"]
  ENV --> T["TOTP_ENCRYPTION_KEY"]
  C --> S1["Connector, bank and Slack tokens"]
  C -->|"derived for each workspace"| W["Workspace key"] --> S2["Audit stream signing secret"]
  C -->|"derived for each person"| U["Person key"] --> S3["Developer webhook secret"]
  G --> S4["GitHub installation tokens"]
  T --> S5["Second-factor secrets"]
  K["Customer's own key service"] -->|"opens"| D["Workspace data key"] -->|"used instead of the derived key"| S2
```

- **One format.** `apps/web/lib/crypto/envelope.ts` seals and opens everything here with AES-256-GCM. Each
  key has an id, and a ring keeps the old ones readable during a rotation.
- **Bound to a purpose.** A sealed value carries what it is for, so one kind of secret cannot be opened as
  another. `check:crypto-context-binding` lists the older rows that still lack this.
- **Derived keys.** A workspace's and a person's key come from the connector key by HKDF. One workspace's
  value does not open under another's key (`apps/web/lib/crypto/envelope.properties.test.ts`).
- **A customer's own key** (`apps/web/lib/crypto/cmek.ts`): Partially implemented. The code can talk to
  three key services, and a revoked or unreachable key refuses instead of falling back to ours. The
  vendor accounts are not set up. It covers the stores in `WORKSPACE_SEALED_STORES` in
  `connector-secret-reseal.ts`, which today is the audit stream secret. **It does not cover chats or files.**
  Until migration 0505 is applied, no workspace can enrol one: the database refuses to save the key
  (`organization_encryption_keys`).
- **A key service for our own keys:** built, not in use. `AGI_PLATFORM_KEY_PROVIDER` is `env` by default,
  and two of the three keys cannot use it yet: `WEB-PLATFORM-KEY-CUSTODY-SPLIT-01`.

### On the person's device

| App              | What is protected                                                                                                                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phone            | The local database uses SQLCipher with a 256-bit key (`apps/mobile/storage/db.ts`); settings and Local chats in MMKV use AES-128 (`apps/mobile/lib/mmkv.ts`). Both keys are kept in the system's secure store, for this device only |
| CLI              | macOS and Windows use the system key store. Linux uses a file only the owner can read, and so does any system with `AGIWORKFORCE_NO_KEYRING` set (`apps/cli/src/secure_store.rs`). Session files are not encrypted by us            |
| VS Code          | The editor's own secret storage                                                                                                                                                                                                     |
| Desktop          | The app writes no account credential of its own. The sign-in session lives in its browser partition, and local coding uses the CLI's store                                                                                          |
| Chrome extension | Browser storage. See `apps/extension/docs/threat-model.md`, "Storage and retention"                                                                                                                                                 |

A person who can use the unlocked device can read what the app can read.

### In backups

- **Today:** the database's recovery copies are Neon's own, inside the same account. A copy of the stored
  files is built but off until it is set up (`docs/runbooks/business-continuity.md`).
- **On our own machine (planned):** each night's copy is encrypted with `age` before it leaves. The virtual
  machine holds only the half that locks. The half that opens is in the Mac's own keychain and, as a second
  copy, in the founder's password manager. If the Mac is lost, only that second copy opens the backups. The copy also contains the
  server's settings, so whoever opens it has the secrets too. The disk is protected by FileVault while the
  Mac is off or locked at start, not while it runs.
- **A restored copy needs the keys of its own date.** Read "Restoring a database backup" in security.md
  section 3 before you rotate or restore.

## When a secret gets out

"Out" means it reached any place that is not in the table above: a log, a chat, a transcript, a commit, a
screenshot, a lost laptop.

1. **Write down** what it is, where it was seen and when. Never copy the value.
2. **Ask whether personal data could have been read with it.** If yes or unknown, start
   `docs/runbooks/personal-data-breach.md` now. Its clock is already running, and it wants the logs saved
   before anything is changed.
3. **Replace it.** Make the new value, put it in the setting, deploy, check that the product works, then
   revoke the old one at its issuer. If the old value is in a public place, revoke first and accept the
   outage.
4. **Look for use.** Read the vendor's own access log for the time between the leak and the revocation.
5. **Remove the copy** where you can. A value that was ever pushed to GitHub counts as known for ever, even
   after the commit is gone.
6. **Record it** as a row in `audit/registers/known-flaws.md` until all of it is replaced, naming the class
   and not the value. If it came through a gap in a check, close the gap.

| What got out                      | Special care                                                                                                                                                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A database encryption key         | Follow security.md section 3. The rotation sweep moves every stored connector secret to the new key (in code since 2026-12-29, not live). A secret that does not open is named, and that person has to connect again |
| A database password               | Change it at the database host and in every place that holds it, GitHub's environment included                                                                                                                       |
| A signing key                     | Security.md section 4. Assume that something was signed with it. The Tauri updater key is in this state now                                                                                                          |
| A person's API key or token       | They revoke it in Settings. Tell them; do not use it to test                                                                                                                                                         |
| The improvement runner's token    | Switch the engine off in the console, replace the token in both places, then follow "When something is wrong" in `docs/runbooks/product-improvement.md`                                                              |
| The backup key of our own machine | The table "When it is the machine itself" in the breach runbook                                                                                                                                                      |

**Open today:** `SEC-W2-EXPOSED-CREDENTIALS-UNROTATED-01`. Some credentials that reached an agent's
transcript on 2026-12-04 are still to be replaced, and only the founder can do it.

## How it is checked

| Check                                                                                      | What it looks at, and its limit                                                                                        |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `pnpm check:secrets`, and `pnpm check:secrets:history` for old commits                     | Known shapes of credentials in tracked files. A shape it does not know passes: `SCRIPT-SECRETS-WEBHOOK-FORMAT-01`      |
| `pnpm check:client-bundle-secrets`                                                         | Built files sent to visitors. In the guard chain there is no web build to read: `CI-CLIENT-BUNDLE-SCAN-NEVER-BUILT-01` |
| `pnpm check:cli-local-secret`                                                              | No secret written into a local server of the CLI                                                                       |
| `pnpm check:security-key-lifecycle`, `check:connector-secret-reseal`                       | Rotation and revocation code has a real caller; every sealed column can be sealed again                                |
| `pnpm check:env-contract`                                                                  | Every setting the code reads is listed and explained                                                                   |
| `runner-routes.test.ts` in the web app, `fix.test.ts` in `tools/improvement-runner`        | Each address of the runner refuses a wrong token; a change that holds a credential is not committed                    |
| `apps/web/lib/crypto/*.test.ts`, `scripts/reencrypt.test.mjs`                              | Sealing, rings, derived keys, customer keys, rotation                                                                  |
| `apps/web/__tests__/security/secret-redaction-fails-closed.test.ts`, `check:log-redaction` | Secrets and personal fields in logs                                                                                    |

No rotation of a database encryption key has been rehearsed or done (security.md section 3).

## Related documents

[threat-model.md](threat-model.md), [vulnerability-management.md](vulnerability-management.md),
`docs/architecture/database.md`, `docs/runbooks/self-host.md`, `docs/compliance/vendor-register.md`.

## External references

Read 2026-12-26. They describe the vendor's service, not ours.

- [Vercel: Config and Secret environment variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables)
- [Cloudflare R2: data security](https://developers.cloudflare.com/r2/reference/data-security/)
- [Neon: security overview](https://neon.com/docs/security/security-overview), encrypted connections only;
  the page says nothing about stored data.
