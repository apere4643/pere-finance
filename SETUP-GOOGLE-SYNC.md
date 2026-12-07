# Pere Finance: set up Google sync (one time, about 10 minutes)

This lets your phone and your wife's phone share the same data. Everything is saved in your own Google account:
- a Google Sheet called **Pere Finance Data**, with one tab per section, which you can open and read
- a Drive folder called **Pere Finance Receipts**, which holds the receipt photos

Do steps 1 to 5 once, on a computer, signed in to your Google account.

## 1. Create the script
1. Go to **https://script.google.com** and click **New project**.
2. Click "Untitled project" at the top and rename it to **Pere Finance Sync**.

## 2. Paste the code
1. Open **https://apere4643.github.io/pere-finance/google-apps-script/Code.gs**. Select all of the text and copy it.
2. In the script editor, delete everything in `Code.gs`, then paste.
3. Click the **Save** icon (the floppy disk).

## 3. Run setup
1. In the toolbar, pick **setup** from the function list, then click **Run**.
2. Google asks for permission. Click **Review permissions** and choose your account.
3. If you see "Google hasn't verified this app", click **Advanced**, then **Go to Pere Finance Sync**, then **Allow**. (You wrote this script yourself, so this warning is expected.)
4. At the bottom, the **Execution log** shows a line like `SYNC KEY (enter this in the app on both phones): 3f9c...`. Copy the key and keep it private. Anyone with the key and the web link can read and change your finance data.

## 4. Publish it as a web app
1. Click **Deploy**, then **New deployment**.
2. Click the gear icon next to "Select type" and choose **Web app**.
3. Set **Execute as: Me** and **Who has access: Anyone**.
4. Click **Deploy**, then copy the **Web app URL**. It ends in `/exec`.

## 5. Connect both phones
If you have a setup link or QR code, open it (or scan the QR) on each phone in Chrome or Samsung Internet. The app connects and starts syncing by itself. You do not need to type the URL or key.

To connect by hand instead, on each phone (do yours first):
1. Open **Pere Finance**, then tap **More**, then **Sync & settings**.
2. Paste the **Web app URL** and the **Sync key**, then tap **Connect and sync**.
3. The badge at the top right shows **Synced ✓** when it's done.

Once a phone is connected, it keeps those settings and syncs automatically when the app opens, after each save, about every 45 seconds while it is open, and when you come back to the app. The home-screen icon opens the app with those saved settings — it does not need the setup link again.

That's it. The app syncs when it opens, a moment after each save, and about every 45 seconds while it's open. Changes you make offline sync automatically when the phone is back online.

## Good to know
- **Make changes in the app, not in the Sheet.** The Sheet is for reading. Edits typed into it don't flow back to the phones. Rows marked `(deleted)` are entries that were deleted in the app. Leave the grey columns (`id`, `updatedAt`, `rev`, `_json`) alone.
- **If you both change the same entry,** the most recent change wins.
- **Lost the key?** Open the script, pick **showKey**, click **Run**, and read the Execution log.
- **If you ever replace the code,** use **Deploy**, then **Manage deployments**, then the pencil icon, then **Version: New version**, then **Deploy**. The URL stays the same.
- **To stop syncing on a phone,** go to More, then Sync & settings, then **Stop syncing on this phone**. Its data stays on the phone.
