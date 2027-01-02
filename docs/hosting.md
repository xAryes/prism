# Running Prism for yourself, or for others

`npm start` is enough on your own machine. This page is for the rest: a server that stays on, a public address, the settings.

- [Settings](#settings)
- [Behind a proxy](#behind-a-proxy)
- [One bot for many](#one-bot-for-many)
- [Docker](#docker)
- [A Linux server](#a-linux-server)
- [A Mac that keeps it running](#a-mac-that-keeps-it-running)
- [What it takes](#what-it-takes)
- [What to copy](#what-to-copy)
- [Before you open it to the public](#before-you-open-it-to-the-public)

## Settings

Each one is an environment variable. None is needed.

| Variable | Default | Does |
|---|---|---|
| `PORT` | `3800` | Where it listens |
| `HOST` | `127.0.0.1` | Who can reach it. This machine only by default; `0.0.0.0` for a server, a container or a phone on the same Wi-Fi |
| `PRISM_DATA` | `.cache` in the checkout, `~/.prism` with `npx` | The folder of what it writes down |
| `TRUST_PROXY` | none | `1` behind a proxy, `cloudflare` behind Cloudflare or its tunnel. See below |
| `ADMIN_TOKEN` | none | The key to `/api/clicks?token=…`, the clicks on your links, from another machine |
| `PRISM_CHAT` | none | `1` opens a chat for everybody on the page |
| `ANTHROPIC_API_KEY` | none | Claude reads each chat message before it is shown. It needs `npm install @anthropic-ai/sdk` |
| `PRISM_TELEGRAM_TOKEN` | none | The token of the bot that sends the alerts. At home you can paste it in the page instead: the bell, then Telegram |
| `PRISM_TELEGRAM_HOME` | none | The address of a Prism that runs a bot. This one uses that bot while it has none of its own. See [One bot for many](#one-bot-for-many) |
| `SOLANA_RPC` | a public one | Your own Solana address, for GM Trade and Jupiter |

## Behind a proxy

**Set `TRUST_PROXY`.** A page open on the machine Prism runs on belongs to its owner: it can change the referral codes and the Telegram bot. Behind a proxy every visitor seems to come from that
machine, so Prism has to be told.

- `TRUST_PROXY=1`: nobody is the owner. Codes go in `referrals.json`, the bot's token in `PRISM_TELEGRAM_TOKEN`. A visitor's address is the last one in `X-Forwarded-For`, which your proxy adds.
- `TRUST_PROXY=cloudflare`: the same for whoever comes through Cloudflare, while a page open on the machine itself stays the owner's.

Caddy needs nothing more:

```
prism.example.com {
	reverse_proxy 127.0.0.1:3800
}
```

nginx has to be told to pass the live stream as it comes:

```nginx
server {
    server_name prism.example.com;
    listen 80;

    location / {
        proxy_pass http://127.0.0.1:3800;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
```

Then a certificate, for example `certbot --nginx -d prism.example.com`, and `http2 on;` beside `listen 443 ssl;`: a browser keeps six connections to a site without it, and each tab of Prism holds one.

Each visitor has a purse of questions and may keep 24 pages open. A page is not slowed by it; a script that asks without end gets a 429.

## One bot for many

A bot's token cannot come with open code: whoever reads it can write to every chat of that bot. So a bot runs on one Prism, and the others ask that one.

- **The Prism that runs the bot** has a public address and the token in `PRISM_TELEGRAM_TOKEN`. It keeps each person's alerts and watches them day and night.
- **Every other Prism** gets `PRISM_TELEGRAM_HOME=https://that-address`. Its pages then connect in one step: scan, press Start, then Yes. Nobody creates a bot.

Nothing goes to that address before somebody presses Connect. From then on it holds that browser's alerts and the chat they ring in, and the page says so. The owner of a Prism can still give it a bot of
its own, from the same panel: then only the messages to Telegram leave the machine.

The Prism that runs the bot counts another Prism as one visitor, however many pages are open behind it. That is enough for a household or a small team, a few dozen pages at once. A Prism that many
people visit should run a bot of its own.

While the other Prism cannot be reached, each page keeps its alerts as they are and the panel says that the bot does not answer. A page is disconnected only when that Prism says so.

## Docker

```bash
docker compose up -d
```

Then http://localhost:3800. The data is in the `prism` volume. In a container nobody is the owner, so codes and tokens are given the way they are behind a proxy.

## A Linux server

Node 22 or newer, a checkout in `/opt/prism`, a user of its own (`useradd --system prism`), and this in `/etc/systemd/system/prism.service`:

```ini
[Unit]
Description=Prism
After=network-online.target
Wants=network-online.target

[Service]
User=prism
WorkingDirectory=/opt/prism
Environment=TRUST_PROXY=1 PRISM_DATA=/var/lib/prism
ExecStart=/usr/bin/env node server/index.mjs
StateDirectory=prism
Restart=always
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

```bash
systemctl enable --now prism
```

To update it: `git pull`, then `systemctl restart prism`. A restart loses nothing: it takes a second, and the pages come back by themselves.

## A Mac that keeps it running

```bash
sh ops/mac/install.sh            # starts at login, comes back by itself
sh ops/mac/install.sh --public   # and a free Cloudflare tunnel; its address changes when it restarts
sh ops/mac/install.sh --remove
```

## What it takes

Measured on 28 December 2026 on a Linux machine with two cores:

| | Comes in | Processor | Memory |
|---|---|---|---|
| Nobody looks | 0.15 MB a second, 13 GB a day | 11% of a core | 430 MB |
| A page is open | 0.35 MB a second, 1.3 GB an hour | 17 to 21% of a core | 450 to 500 MB |

It listens when nobody looks, because most DEXs do not give back yesterday's open interest or who was buying. A second page adds almost nothing to what comes in. Over HTTPS each page
receives 400 KB when it opens, then about 33 KB a second.

## What to copy

Before you move to another machine, copy the data folder. `dex-record.json`, `analytics.json` and `whales.json` hold what cannot be asked for again: open interest and funding hour by hour, as Prism saw
them. `links.json` and `telegram.json` hold your codes and your bot: keep them private.

## Before you open it to the public

- **One Prism for each address.** The DEXs count the questions of an address, all programs together. Hyperliquid allows 1,200 points a minute.
- **Share prices.** The prices of shares and indices come from Nasdaq and Yahoo Finance, whose terms are written for personal use. Read them before you show those prices to others.
- **Your links.** With your own codes in place, Prism says beside its links that it may earn a share of the fees. Say it too wherever you share the page.
- **The chat** is off by default. A public chat needs somebody to look after it, with or without Claude.
