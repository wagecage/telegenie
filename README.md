# TeleGenie - AI Telegram Bot with Stars Payments

AI-powered Telegram bot charging via Telegram Stars micropayments.

## Features

- `/ask` — Ask anything (Claude-powered)
- `/translate` — Translate text to any language
- `/summarize` — Summarize long text
- `/image` — Analyze images (reply to a photo)
- Free tier: 5 queries/day
- Paid: 25 queries for 50 Stars (~$0.50)
- Plain text in DMs treated as `/ask`

## Setup

1. Create a bot via [@BotFather](https://t.me/BotFather) on Telegram
2. Enable Payments: `/mybots` → your bot → Payments → enable Stars
3. Copy `.env.example` to `.env` and fill in your tokens
4. Install and run:

```bash
npm install
npm start
```

## Revenue Model

- 50 Stars per query pack → Telegram takes ~30% → ~$0.35-0.50 net per pack
- At scale: 100 users × 2 packs/month = $70-100/month

## Tech Stack

- Node.js + grammY (Telegram bot framework)
- Claude API (Anthropic) for AI
- SQLite (better-sqlite3) for user data
- Telegram Stars for payments

## Deployment

For production, use PM2 or systemd:

```bash
npm install -g pm2
pm2 start src/index.js --name telegenie
pm2 save
```
