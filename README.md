# BudTracker

A simple income and expense tracker in NZ$ that runs as an installable phone app (PWA). It's built for Samsung Galaxy S24 Ultra and A57 phones in Chrome or Samsung Internet.

- To install it, open https://apere4643.github.io/pere-finance/ in Chrome, then tap the menu and choose **Install app** (or **Add to Home screen**).
- Your data stays on the phone, and the app works offline.
- Optional Google sync between phones: see [SETUP-GOOGLE-SYNC.md](SETUP-GOOGLE-SYNC.md). The backend code is in `google-apps-script/Code.gs`.
- Receipts are read on the phone with Tesseract.js (Apache-2.0), bundled in `vendor/tesseract`. Excel export uses SheetJS Community Edition (Apache-2.0), in `vendor/`.

## Currencies
Each account can have its own currency (Accounts, tap an account, Currency). Accounts without one are NZD. Foreign balances show in their own currency with an NZ$ equivalent; all totals are converted to NZ$ using free live rates (cached on the device), or your own rate set in More, Sync & settings.
