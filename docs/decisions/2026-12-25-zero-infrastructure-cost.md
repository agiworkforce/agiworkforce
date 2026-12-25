# Infrastructure runs on our own machines and free plans

Status: Current
Owner: Founder
Last updated: 2026-12-25

- **D-2026-12-25-01 The goal is no monthly infrastructure bill.** The founder: "i would like to make my
  infrastructure costs to 0, so it is fine to run in it my laptop or mac studio or cloud containers
  like you."
  The same day they added "i meant near 0": a few dollars are fine where they buy something real.

- **D-2026-12-25-02 By 2027-01-01 the repository is private and the full stack runs on the Mac
  Studio.** The founder: "By January 1st, we are moving this project to a private GitHub repository and
  running the full stack on a Mac Studio (Apple Silicon / arm64)." It settles the choice of home below:
  the rented server and Vercel with Neon stay as ways out. `docs/MAC_STUDIO_SETUP.md` takes a clean
  machine from zero to production, and `docs/qa/` holds one set of test steps for people and for
  computer-use agents, covering every screen and control.
  The Mac stands in the United States (founder, the same day).

## What follows

- **GitHub stays on the Free plan.** Checks run on the Mac Studio. Releases are built, signed and
  uploaded there too, so signing keys live in that machine's keychain and never in GitHub. This
  replaces the recommendation of GitHub Team in `2026-12-24-private-repository-own-machines.md`.
- **The web app, its database and its cache run in containers that fit two homes:** a small rented
  Arm server, which is the recommendation because it is always on and keeps customer data out of a
  private home, or the Mac Studio, which is free. Both are reached through a Cloudflare Tunnel, with
  no open port. The container path exists and is drilled weekly
  (`docs/runbooks/web-container-portability-drill.md`). It ends the Vercel fee and the database
  allowance that stopped the service twice.
- **Storage, downloads and backups stay on Cloudflare R2** inside the free 10 GB.
- **A cloud container of a coding agent runs checks and builds, never the service:** it is reclaimed
  when it is idle.
- Services billed by use only (sandboxes for code, model providers, payment fees) stay as they are.

## What it costs instead

- One machine is one point of failure. On the Mac, a power cut or a lost home connection stops the
  product for everyone; that is acceptable only while nobody pays.
- That machine holds customer data, so its disk is encrypted, the service runs under its own account
  (inside a virtual machine on the Mac), and an encrypted backup leaves it every night.
- Both homes stay possible: Vercel and Neon remain configured, and moving back is one runbook.

## Whether to change provider

Asked the same day whether the website, app and database should move. The recommendation is no: the app
runs on Vercel and Neon, both carry far more than today's load, and a move before the launch adds risk
to save about $25 a month. The containers for a rented server are prepared as the way out if a price,
an outage or a rule makes one needed, or if the founder prefers near zero until people pay.

## How it grows to 10,000 monthly users

An estimate, not a measurement: a quarter of them active each day with 20 messages each is 50,000
messages a day, about 100 a minute and 35 to 100 answers streaming at once in the busiest hour. At the
128 ms of processor time a request took on Vercel in November, that needs one to two cores.

- Two web servers in place of one, so one can fail; a managed database with backups and failover;
  Redis; files on R2. About $90 to $175 a month at the prices read on 2026-12-25 (Neon Launch $0.106 a
  compute hour, R2 $0.0185 a GB, Clerk free to 50,000 returning users).
- The same load on other hosts, calculated from their price pages on 2026-12-25 (7.5 million requests,
  267 processor hours and 300 GB a month): Vercel $55 to $100, Cloudflare Containers about $80 with our
  own image (untried), Railway about $125 with its database included, Fly.io about $90; each except
  Railway plus a database, Neon Launch $45 to $125 or Supabase Pro $75 to $125. Netlify and AWS Amplify
  end a request after 60 seconds, which our longest answers exceed.
- E2B's free plan stops at 10 sandboxes at once; its next plan is $150 a month.
- Models cost far more than hosting: Free's 400 credits are $2 a person at most, so 9,500 Free users
  can cost up to $19,000 a month, and about $4,750 at a quarter of the allowance. The shared daily stop
  on Free is what limits it.
- No load test has ever run. One must pass before any claim about capacity.

## Not infrastructure, still paid

Apple's developer membership, which signing the Mac and iPhone apps needs, the domain's renewal, model
usage and payment fees.
