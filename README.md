# Hold On. (`impulse-control`)

An anti-impulse-buying and de-influencing PWA that pauses impulse purchases using **life-energy cost** (hours worked), **opportunity cost** (impact on your savings goal), **cost-per-use**, **cooling-off timers**, and optional **live Gemini AI reality checks** cross-referenced against what you already own.

## Features

- **Reality Check (Impulse Checkpoint):** Enter an item, price, category, shopping trigger, optional excuse, product link, and estimated uses/year. See hours of work required, cost-per-use, savings goal impact, monthly fun-money budget impact, and your active skip streak.
- **Live Gemini AI + Smart Offline Fallback:** Bring your own free Google AI Studio API key (`aistudio.google.com/apikey`) for nuanced 3-tier reality checks (**Strong Skip**, **Pause & Test First**, or **Urgent / Essential Need**), factoring in your excuse, Cooling-Off list, skip streak, monthly budget, and past category outcomes—with honest owned-inventory matching and an inline prompt to log unlogged items you already own, plus a streamlined offline engine with no key required.
- **Cooling-Off List:** Park tempting items for **24h**, **72h**, or **7 days** (or use **Quick 72h Pause** directly). Preserves your original excuse, AI reality check, and product link, supports inline editing, sorts ready-to-decide items to the top, and exports `.ics` calendar reminders.
- **What I Already Own:** Track your inventory with category filtering, search, inline editing, keyword-based smart suggestions, collapsible quick-add starter packs, undoable deletes, and one-tap **+ Add to Owned** whenever you log a purchase.
- **Saved & Stats + 30-Day Regret Check-In:** Track **Money Saved**, **Spent Anyway**, **Life Reclaimed**, **Win Rate**, **Skip Streak**, **Monthly Fun Budget**, savings goal progress, trigger breakdowns (including regret counts), and rate purchases 30 days later (*Worth it / Meh / Regret*) across **7 Days**, **30 Days**, or **All Time**.
- **Privacy, Offline PWA & Portability:** Everything stays in your browser's `localStorage`—no backend, no tracking, and API keys are never included in exported JSON backups. Installable to mobile Home Screens (with crisp `192px`/`512px` PNG & SVG icons) with offline caching via `public/sw.js`, **Light / Dark / System** themes, and **Merge or Replace** backup restore.

## Project Structure

```text
├── .github/workflows/deploy.yml  # Auto-builds & deploys to GitHub Pages
├── public/
│   ├── icon.svg                  # App icon (favicon + PWA)
│   ├── manifest.json             # PWA manifest
│   └── sw.js                     # Offline service worker
├── src/
│   ├── api/gemini.js             # Gemini API client, model discovery & offline fallback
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

## Setting Up Gemini AI

1. Open the app and go to **Settings**.
2. Create a free API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey), paste it in, and click **Save Key**.
3. Click **Test Connection** to verify your key and model, or **Detect Available Models** to load every Gemini model enabled for your account.

> Your key is stored only in your browser's `localStorage` and sent directly to Google's Gemini API via the `x-goog-api-key` request header.

## Changing the Default Gemini Model

- **In the app (your browser):** Open **Settings → Gemini Model**, pick a model from the dropdown (or click **Enter custom model ID**), and click **Test Connection**.
- **App-wide default (in code):** Edit `DEFAULT_GEMINI_MODEL` in `src/data/catalog.js`:
  ```js
  export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
  ```
  Gemini 4 models automatically use `thinkingConfig: { thinkingLevel: 'low' }` for fast, low-overhead responses.
