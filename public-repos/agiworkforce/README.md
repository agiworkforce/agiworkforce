# AGI

AGI is an AI workspace from AGI Workforce. Chat, write and run code, research,
work with files and projects, and connect the tools you already use, with the
AI model you choose. You decide where your data goes: on your own device
(Local), through your own provider account (BYOK, bring your own key), or on
our cloud (Cloud).

This repository is where you report bugs, ask for features and follow
releases. The source code is not here.

## Get AGI

AGI comes as six apps that share one account.

| App     | Status      | How to get it                                                                                                                               |
| ------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Web     | Available   | Open [agiworkforce.com](https://agiworkforce.com) in any browser and sign in.                                                               |
| Chrome  | Available   | Add it from the [Chrome Web Store](https://chromewebstore.google.com/detail/cmjndabmlffdjbjpkhdkofcaigjcegaa).                              |
| VS Code | Available   | Install it from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=agiworkforce.agi-workforce).            |
| Desktop | Coming soon | macOS. Download from the [download page](https://agiworkforce.com/download#desktop-downloads) once it is released.                          |
| CLI     | Coming soon | macOS, Linux and Windows. Once released, run the command below or use the [download page](https://agiworkforce.com/download#cli-downloads). |
| Mobile  | Coming soon | iPhone and Android. See the [mobile page](https://agiworkforce.com/mobile) for the App Store and Google Play links once they are live.      |

When the CLI is released, this command installs it on macOS and Linux, and on
Windows inside Git Bash or WSL:

```sh
curl -fsSL https://agiworkforce.com/install.sh | bash
```

The same script is in this repository as [`install.sh`](install.sh). It checks
the signature of every download before it installs anything.

## Learn more

- [Docs](https://agiworkforce.com/docs): how to use each app and the API.
- [Help center](https://agiworkforce.com/help): answers to common questions.
- [Status](https://agiworkforce.com/status): whether the service is up right now.
- [Trust center](https://agiworkforce.com/trust): security, privacy and compliance.
- [Release notes](https://agiworkforce.com/release-notes): what changed and when. The same notes are in [CHANGELOG.md](CHANGELOG.md).
- [Security](https://agiworkforce.com/security): how we protect your data.

## Report a bug or ask for a feature

Open an [issue](https://github.com/agiworkforce/agiworkforce/issues/new/choose) and pick a form. Tell us which app and
version you used, what you did, and what happened. Please search the existing
issues first.

For help with your account or billing, use [support](https://agiworkforce.com/support)
instead. Issues here are public, so never paste a password, an API key or
private data into one.

## Report a security problem

Do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Terms

Use of AGI is subject to the [terms of service](https://agiworkforce.com/terms).
See [LICENSE.md](LICENSE.md).
