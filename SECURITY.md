# Security

Found a way in? Please tell it in private, with [Report a vulnerability](https://github.com/xAryes/prism/security/advisories/new), and not in an issue. Only the latest version of `main` is looked after.

## What Prism never does

It never asks for a wallet, a key, a seed phrase or a signature, and it cannot trade. A page that calls itself Prism and asks for one of these is somebody else's.

It sends nothing about you anywhere. It asks the public addresses listed in [docs/data.md](docs/data.md) for their figures. It writes to Telegram if you connect a bot, and to Claude if you open the chat with a key. Your settings stay in your browser.

If your Prism uses the bot of another Prism (`PRISM_TELEGRAM_HOME`), the alerts you connect to Telegram are kept by that one, so that it can watch them. Nothing goes there before you press Connect.

## If you run one

- It listens on your own machine only, unless you set `HOST`.
- A page open on that machine belongs to its owner: it can change the referral codes and the Telegram bot. Behind a proxy or a tunnel, set `TRUST_PROXY`, or every visitor looks like the owner. [Hosting](docs/hosting.md#behind-a-proxy) says how.
- `telegram.json` and `links.json`, in the data folder, hold your bot's token and your codes. The token is never sent to a page, nor written in a log. A token given in `PRISM_TELEGRAM_TOKEN` stays in the environment: it is not copied to that file.
