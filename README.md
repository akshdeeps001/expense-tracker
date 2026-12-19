# Pocket for Akshdeep Singh

A calm, private expense tracker that runs entirely in your browser.

## Features

- **Quick add** — type an expense like a text (`swiggy 320`, `uber 180 yesterday`, `₹1,250 shoes card`) and press Enter. Pocket picks the category from what you've logged before, then from common Indian merchants and words.
- **Spending alerts** — a heads-up strip on the Overview and a toast when a budget reaches your warning level (70, 80 or 90%) and again when you cross it, plus a "Budget check" card with each limit, the warning mark and an even-pace marker for today. Optional phone notifications from Settings (needs HTTPS; on iPhone, add Pocket to the Home Screen first).
- **Overview** — browse any month, see spending vs. last month, a day-by-day spending curve against your budget pace, a month-end forecast, a category donut, a spending calendar (tap a day to see it), a 12-month chart split by category, and quick insights (daily average, biggest spend, no-spend days, favourite payment method).
- **Budgets** — an overall monthly budget plus optional per-category budgets, with progress meters and "safe to spend per day".
- **Subscriptions** — add Netflix, Spotify, a phone recharge or rent once, with its amount, cycle (monthly, every 3 months, yearly) and next renewal date. Pocket logs each renewal as an expense on its day, shows the monthly and yearly total, and reminds you 1 to 7 days before. "Repeat every month" on an expense still works and shows up here.
- **Bar chart** — this month against last month by category, week of the month or weekday; tap a bar for the numbers.
- **Activity** — search, filter by period/category/payment method, sort, grouped by day with daily totals, CSV export of what you see.
- **Expenses** — amount-first entry, category and payment-method chips, name suggestions, receipt photos, duplicate ("Again"), undo after delete.
- **Categories** — create, rename, re-emoji, re-colour and budget them, or add ready-made ones (Rent, Subscriptions, Education, Travel, Fuel…) in one tap.
- **Settings** — your name, currency, light/dark/system theme, recurring list, backup/restore and CSV export.
- **Installable & offline** — add Pocket to your home screen; it works without a connection.
- Keyboard: `N` add expense · `/` search · `←` `→` change month.

## Run locally

Serve this folder with any static web server (e.g. `npx serve .`) and open it in a modern browser. A secure HTTPS address is recommended on phones for camera access and installing the app.

## Deploy to Vercel

The repository root is a static site: framework preset **Other**, no build command. Pushes to `main` deploy automatically.

## Your data

Expenses, categories, budgets and receipt photos are stored in IndexedDB on the device where you enter them. Nothing is sent to a server and nothing syncs across devices or browsers. Use **Settings → Download backup** regularly to save a JSON file with photos; **Restore backup** replaces the data on the current device (backups from the older version of Pocket still restore). CSV export contains expense details but not photos.
