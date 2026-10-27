# Pocket for Akshdeep Singh

A personal expense tracker with custom categories, receipt photos, a rolling 12-month overview, dark mode, CSV export and full JSON backup/restore.

## Run locally

Open `index.html` in a modern browser or serve this folder with any static web server. A secure HTTPS address is recommended on phones for camera access.

## Deploy to Vercel

1. Upload this folder to a GitHub repository.
2. In Vercel, choose Add New → Project and import the repository.
3. Select **Other** as the framework preset. Leave the build command empty and deploy the repository root.
4. Open the resulting HTTPS URL on your phone or computer.

No dependencies, build step, API keys or database configuration are needed.

## Your data

Expenses, categories and receipt photos are stored in IndexedDB in the browser on the device where you enter them. Entries are not automatically deleted after a year; the overview shows the latest 12 calendar months. Browser storage has device-dependent limits and can be cleared by the browser or user. It does not sync across devices or deployments. Use **Activity → Backup** regularly to save a JSON file with photos; **Restore** replaces current local data with the selected backup. CSV export contains expense details but not photos. Moving to a new URL, device or browser requires restoring a backup. Photo attachment uses the device camera/file picker; amounts are entered manually.
