# The launch happens on Vercel, and the checks leave GitHub

Status: Current
Owner: Founder
Last updated: 2027-01-01

- **D-2027-01-01-01 `main` goes live on Vercel and Neon now.** The founder: "first deploy the main to
  vercel immediately, because our ios app is in review then once everything is green you can deploy
  again". This replaces the order of D-2026-12-29-01. The move to our own machine (D-2026-12-25-02)
  stays prepared; it has no date and no longer stands before the launch.
- **D-2027-01-01-02 The repository becomes private as soon as `main` is green, and its checks run on
  laptops and in cloud sessions, not on GitHub.** The founder: "then make the github private from then on
  we will entirely do all the checks in laptops or cloud sessions but not on github". It carries out
  D-2026-12-24-08, without waiting for the Mac Studio.

## What follows

- The legal pages say what is true on Vercel and Neon again (versions of 2027-01-01). The wording about our
  own server was never published. It is in git at `f44d43ee25` and goes back in only with the move.
- `docs/runbooks/public-launch.md` keeps the list of things to prove; its rows about the move, the two calm
  weeks and the nightly copy on our own machine do not hold up this launch.
- Checkout stays closed and every limit stays as it is. This decision opens no sale.
- The steps for the repository are in `docs/runbooks/private-repository.md`.
