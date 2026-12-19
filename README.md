# Sortbox

**Save anything from anywhere. It sorts itself.**

A MERN app (MongoDB, Express, React, Node) written in plain **JavaScript**. Paste a link, text,
screenshot or PDF and Sortbox reads it, sorts it into the right category (or makes a new one),
and reminds you before deadlines pass.

**For everyone, not only engineers.** At sign-up you pick who you are (school or inter
student, degree or engineering student, working professional, construction & trades,
homemaker, business owner, farmer...) and what you like (movies, cooking, fitness, travel...).
You start with categories that fit your life, spread over life areas: Work & Career, Learning,
Home & Family, Health & Fitness, Money, Fun & Entertainment, Resources, Research and Other.
Save something that fits none of them and the AI makes a new category for it (a guitar lesson
creates "Hobbies"), told who you are so the name is in your everyday words.

## Run it (no setup needed)

```powershell
npm install
npm run dev
```

Open http://localhost:5173 and sign up.

Out of the box, with no `.env` at all:

- **Database**: a local MongoDB starts automatically and keeps data in `.data/db`
  (the first run downloads it, ~1 minute).
- **Queue**: runs inside the API process, so no Redis is needed.
- **AI**: a simple offline keyword sorter. It works, but it is much less smart than a real model.

To use the real AI, copy `.env.example` to `.env` and set `OPENROUTER_API_KEY`
(get one at https://openrouter.ai/keys). Restart `npm run dev`.

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | API (port 4000) + web app (port 5173) |
| `npm test` | Unit + API tests (Vitest + Supertest) |
| `npm run build` | Build the React app into `web/dist` |
| `npm run dev:redis` | API + separate BullMQ worker + web (needs `REDIS_URL` and `MONGO_URI`) |

## How it learns from you (no training)

Sortbox uses a ready-made language model, so nothing is trained. When you move an item to
another category, that move is saved as a *correction*. When a new item is sorted, the
corrections **most similar in meaning** to it (compared by embeddings), plus the two newest,
are put into the AI's prompt as examples, and the model follows them. See `server/src/ai/corrections.js`.

## Measuring accuracy

```
cd server
npm run accuracy -- export --email you@example.com   # writes eval/labels.csv
# open eval/labels.csv and fix the "correct" column for every row
npm run accuracy -- --email you@example.com          # writes eval/accuracy-report.md
```

Each labelled item is sorted again (nothing is saved) three ways: with no corrections, with the
newest corrections, and with the most similar ones. An item's own correction is never used for
itself. `server/eval/` holds your item titles, so it is not committed.

## Project layout

```
server/src/
  index.js              starts the API (and the in-process worker when there is no Redis)
  app.js                Express app and routes
  config.js             all settings from .env
  api/routes/           auth, me, items, categories, search, misc (upcoming, stats, export, share-target), inbound email
  api/middleware/       auth (JWT cookie), errors
  workers/processItem.js  the pipeline: extract -> classify -> resolve category -> embed -> save
  workers/reminders.js  daily deadline digest (8:00 AM IST)
  extractors/           one per source: youtube, instagram, github, web, pdf, image (OCR)
  ai/                   prompt, classify (OpenRouter + zod check + retries), offline sorter,
                        embeddings, resolveCategory (the 0.85 / 0.72 rules)
  lib/                  normalizeUrl, detectSource, safeFetch (SSRF guard), queue, events (SSE), mail
  models/               User, Category, Item, Correction, ExtractCache, ReminderSent
  starterPacks.js       "Who are you?" profiles and starter categories for each
server/tests/           unit.test.js, api.test.js

web/src/
  App.jsx, main.jsx     routes and providers
  pages/                Landing, Onboarding, Home, ListPage, SearchPage, Review, Upcoming,
                        ManageCategories, Settings, Browse (mobile), Shared (share target)
  components/           Layout, Sidebar, ItemCard, ItemList, ItemDetail, SaveDialog,
                        CategoryPickerDialog, CommandMenu, Toasts, UiContext (shortcuts, paste, offline queue)
  features/             data hooks (TanStack Query), cache helpers, useSSE (live updates)
  lib/                  api client, constants, formatting
  styles/tokens.css     every color as a CSS variable (light + dark)
```

## Forwarding emails (free, with CloudMailin)

1. Sign up at https://www.cloudmailin.com (free plan: 10,000 emails/month, no credit card, no domain).
2. Create an address. You get something like `abc123@cloudmailin.net`.
3. Set its **Target** to `https://YOUR-SITE/api/v1/inbound/cloudmailin?key=YOUR_SECRET` and the
   **POST format** to **JSON (Normalized)**.
4. Add `CLOUDMAILIN_ADDRESS` and `INBOUND_EMAIL_SECRET` (the same secret) to your server's environment.
5. Each user then sees their private address in Settings, e.g. `abc123+u-8f3k2@cloudmailin.net`.
   Emails sent from a user's own login address to the plain `abc123@cloudmailin.net` are saved too.

## Keyboard shortcuts

`/` search · `N` new save · `Ctrl+V` paste a link anywhere to save it · `J`/`K` next/previous ·
`E` mark done · `M` move · `Shift+click` select many · `Ctrl+K` command menu · `1`/`2`/`3` in Needs review · `?` help

## How this differs from the design doc

- **JavaScript instead of TypeScript** everywhere. `zod` still checks API input and the AI's answers.
- **Plain CSS with design tokens** (`web/src/styles/tokens.css`) instead of Tailwind + shadcn/ui.
  The colors, type sizes, radii and spacing are the ones from Section 12.
- **Redis is optional.** Without `REDIS_URL` the queue runs in the API process (same retry rules:
  10 s, 60 s, 5 min, and unfinished items are re-queued on restart). With it, BullMQ + a separate worker.
- **Search by meaning** compares vectors inside the app, so it works on any MongoDB.
  Set `USE_ATLAS_VECTOR=true` to use Atlas `$vectorSearch` (create a vector index named `item_embedding`).
- **Offline saves** are kept in `localStorage` and sent when you are back online (not IndexedDB + service worker).
- **Not built yet** (from the doc): Playwright fallback for JavaScript-heavy pages, Web Push notifications
  (email digests work), Bull Board, rate limiting stored in Redis, object storage for uploads
  (files are stored in `.data/uploads` and only served to their owner).

## Deploying

- Build the web app (`npm run build`) and run the API with `NODE_ENV=production`; the API also serves `web/dist`,
  so the share target and cookies work on one domain.
- In production set `JWT_SECRET`, `MONGO_URI` (e.g. MongoDB Atlas) and `OPENROUTER_API_KEY`.
  Set `REDIS_URL` and run `npm run start:worker -w server` as a second service if you want a separate worker.
