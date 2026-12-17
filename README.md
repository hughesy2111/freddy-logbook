# Freddy Logbook

A passage log for the phone. Entries are saved on the phone first, then sent to a Google Sheet when there's a connection.

Three entry screens (Departing, Underway, Arrival), a Log list where you tap an entry to correct it, and Settings. Only the date, time and position fill themselves in, and all of them can be edited.

## 1. Publish the app (laptop)

From this folder, with the GitHub CLI signed in:

```
gh repo create freddy-logbook --public --source=. --remote=origin
git push -u origin main feature/logbook-v0.1.0
gh pr create --base main --head feature/logbook-v0.1.0 --title "Logbook v0.1.0" --body "First version"
gh pr merge --merge
```

Then on GitHub: **Settings > Pages > Deploy from a branch > main, / (root)**. After a minute it's at `https://<your account>.github.io/freddy-logbook/`.

The repo holds no keys or log data, so it can be public.

## 2. Make the Sheet (laptop)

1. Create a new Google Sheet, then **Extensions > Apps Script**.
2. Replace `Code.gs` with `apps-script/Code.gs`.
3. **+ > Script**, name it `QrLib`, and paste in `apps-script/QrLib.gs`. Save.
4. Choose `setup` in the function list, press **Run**, and approve access. This makes the Departures, Underway, Arrivals and Summary tabs.
5. **Deploy > New deployment > Web app**. Execute as **Me**, access **Anyone**. Copy the address ending in `/exec`.
6. Reload the Sheet. **Logbook > Phone setup QR**, and paste the address when asked.

"Anyone" lets the phone reach the script without a Google sign-in. The key in the QR code is what protects it, so don't share a picture of the code.

## 3. Set up the phone

1. Open the app's address in **Safari**, then **Share > Add to Home Screen**.
2. Open **Logbook** from the Home Screen. Do this before scanning, because the Home Screen app has its own storage.
3. **Settings > Scan setup code**, and point it at the laptop.
4. Allow location when asked.
5. Open it once in airplane mode before you rely on it offshore.

## Good to know

- **Ship's time** is a fixed offset chosen in Settings, so the phone changing zone doesn't affect the log. The Sheet stores UTC and shows ship's time beside it.
- **Waiting entries** exist only on the phone until sent. Don't delete the app while the top corner says "waiting".
- **Corrections** can be made on the phone or in the Sheet. A later phone edit of the same entry replaces the Sheet's version. Summary updates itself either way.
- **Summary** leaves a total blank if a reading is missing, or if a tank ended fuller than it started.
- **Your own columns** can be added to any entry tab, but don't rename the existing headings.

## Changing it

- Fields live in `js/schema.js` and the matching list in `apps-script/Code.gs`. Run `setup` again after adding one.
- Change `VERSION` in `sw.js` with every release, or phones keep the old files.
- After changing the script: **Deploy > Manage deployments > Edit > New version**. This keeps the same address.
- Tests: `npm test` (Node 22, nothing to install).

Uses jsQR 1.4.0 (Apache 2.0) to read the setup code and qrcode-generator 2.0.4 (MIT) to draw it.
