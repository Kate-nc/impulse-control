# Hold On. (`impulse-control`)

An anti-impulse-buying and de-influencing PWA that pauses impulse purchases using **life-energy cost** (hours worked), **opportunity cost** (impact on your savings goal), **cost-per-use**, **cooling-off timers**, and optional **live Gemini AI reality checks** cross-referenced against what you already own.

## Features

- **Reality Check (Impulse Checkpoint):** Enter an item, price, category, shopping trigger, optional excuse, product link, and estimated uses/year. See hours of work required, cost-per-use, savings goal impact, monthly fun-money budget impact, and your active skip streak.
- **Multi-Provider Live AI (Claude & Gemini) + Upgraded Offline Engine:** Bring your own API key for **Anthropic Claude** (`console.anthropic.com/settings/keys`), **Google Gemini** (`aistudio.google.com/apikey`), or both. Whichever key you save first becomes your default (switchable anytime), with optional **Auto-Failover** across backup models and secondary providers—plus an excuse-aware offline fallback engine with no key required.
- **Nuanced 3-Tier Verdicts, Honest Inventory Checks & Alternatives Deep-Dive:** Classifies urges into **Strong Skip**, **Pause & Test First**, or **Urgent / Essential Need**, factoring in your excuse, personal rules, danger zones, Cooling-Off list, skip streak, monthly budget, and past regret reasons—with word-boundary owned-inventory matching, an inline **Deep-Dive Into Alternatives** chat (quick-prompt chips, 5-turn de-influencing cap, 1-tap *+ Add to Owned* for newly remembered items, and Cooling-Off workaround preservation), and a 1-click **Copy for External AI** handoff prompt.
- **Patterns & Personal Baseline:** Dedicated **Patterns** tab to map your personal triggers, danger zones (apps/stores/times), why you tend to regret purchases, what makes a buy worth it, and personal guardrails. Seed memorable past regrets and wins (isolated from your monthly budget & live win rate), or copy a tailored **External AI Baseline Audit Prompt** to let Claude/ChatGPT/Gemini analyze your past orders or interview you and paste the JSON or prose summary straight back in.
- **Cooling-Off List:** Park tempting items for **24h**, **72h**, or **7 days** (or use **Quick 72h Pause** directly). Preserves your original excuse, AI reality check, and product link, supports inline editing, sorts ready-to-decide items to the top, and exports `.ics` calendar reminders.
- **What I Already Own:** Track your inventory with category filtering, search, inline editing, keyword-based smart suggestions, collapsible quick-add starter packs, undoable deletes, and one-tap **+ Add to Owned** whenever you log a purchase.
- **Saved & Stats + 30-Day Accountability Loop:** Track **Money Saved**, **Spent Anyway**, **Life Reclaimed**, **Win Rate**, **Skip Streak**, **Monthly Fun Budget**, savings goal progress, trigger breakdowns, and recurring regret reasons across **7 Days**, **30 Days**, or **All Time**. Purchases save your original excuse & 30-day forecast, offer optional Day-30 `.ics` reminders, soft-gate new Reality Checks when overdue (with a 24h snooze), and open a structured check-in (*Worth it / Meh / Regret*, actual usage, *Why?* tags, and an optional conversational AI debrief that distills takeaways into your Patterns).
- **Privacy, Offline PWA & Portability:** Everything stays in your browser's `localStorage`—no backend, no tracking, and API keys are never included in exported JSON backups. Installable to mobile Home Screens (with crisp `192px`/`512px` PNG & SVG icons) with offline caching via `public/sw.js`, **Light / Dark / System** themes, and **Merge or Replace** backup restore.

## Project Structure

```text
├── .github/workflows/deploy.yml  # Auto-builds & deploys to GitHub Pages
├── public/
│   ├── icon.svg                  # App icon (favicon + PWA)
│   ├── manifest.json             # PWA manifest
│   └── sw.js                     # Offline service worker
├── src/
│   ├── api/
│   │   ├── aiClient.js           # Multi-provider orchestrator, state migration & auto-failover
│   │   ├── prompt.js             # Shared prompt builder, JSON parser & verdict normalizer
│   │   ├── fallback.js           # Excuse-aware offline engine & functional inventory matching
│   │   ├── providers/            # Provider adapters (Anthropic Claude, Google Gemini)
│   │   └── gemini.js             # Compatibility re-export barrel
│   ├── data/catalog.js           # Default model, categories, triggers & starter packs
│   ├── utils/format.js           # Formatting helpers & .ics reminder export
│   ├── components/               # Icon + one focused component per tab
│   ├── App.jsx                   # App shell, state persistence & routing
│   ├── index.css                 # Tailwind CSS v4 + dark mode variant
│   └── main.jsx                  # React entry + service worker registration
├── index.html
├── package.json
└── vite.config.js
```

## Running Locally

Requires Node.js 18+ (22 recommended):

```bash
npm install
npm run dev
```

To run tests and test the production bundle locally:

```bash
npm test
npm run build
npm run preview
```

## Deploying to GitHub Pages

This repo includes [.github/workflows/deploy.yml](.github/workflows/deploy.yml), which builds the Vite app and deploys `./dist` to GitHub Pages automatically on every push to `main`:

1. In your GitHub repo, go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Merge or push to `main` — the workflow will build and publish the site automatically.

## Setting Up AI Providers (Anthropic Claude & Google Gemini)

1. Open the app and go to **Settings → AI Providers**.
2. Choose **Anthropic Claude** ([console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys)) or **Google Gemini** ([aistudio.google.com/apikey](https://aistudio.google.com/apikey)), paste your key, and click **Save Key**.
   - Whichever provider key you save first automatically becomes your primary provider; if you save both, you can switch your primary provider anytime and **Auto-Failover** will automatically fall back to a backup model or your secondary provider if one is unavailable or rate-limited.
3. Click **Test Connection** to verify your key and model, or **Detect Available Models** to load active models for your account.

> Your API keys are stored only in your browser's `localStorage`, sent directly to your chosen provider (Anthropic uses `anthropic-dangerous-direct-browser-access: true` for BYOK browser apps; Gemini uses `x-goog-api-key`), and are never included in exported backups.
