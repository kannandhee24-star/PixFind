# PixFind Bridge — GitHub Pages UI

This folder is **static only**: upload its three files (`index.html`, `styles.css`, `app.js`) to a GitHub repository and enable GitHub Pages. No server, database, or photo storage runs on GitHub.

## One-time setup
1. Deploy `apps_script/Code.gs` as a Google Apps Script Web App (**Execute as: Me**, **Who has access: Anyone**) and copy the `/exec` URL.
2. In `app.js`, replace `APPS_SCRIPT_URL` with that `/exec` URL.
3. Commit `index.html`, `styles.css`, `app.js` to your GitHub repo (e.g. `main` branch, root or `/docs`).
4. GitHub repo → **Settings → Pages → Build and deployment → Deploy from a branch → main → Save**.
5. Your link is `https://<your-username>.github.io/<repo>/`. Share it with guests.

## How a guest uses it
1. Opens the link over HTTPS, checks the consent box, takes/uploads one selfie (optional name).
2. The browser posts the selfie as a `no-cors` `text/plain` request (with a client-generated request ID) to the Apps Script Web App, and polls results via JSONP — no CORS headers or preflight needed.
3. Apps Script stores the selfie briefly in your private Drive folder `pixfind_bridge/inbox` with consent metadata and returns a request ID.
4. Your PC's `bridge_poller.py` picks it up, deletes the selfie, matches against your indexed Drive albums, and writes `pixfind_bridge/results/<rid>.json` with temporary per-file Drive links.
5. The page polls for `<rid>.json` and shows thumbnails + direct download links from Google Drive. Links expire (default 120 minutes) and permissions are revoked automatically.

## Notes
- HTTPS is guaranteed by GitHub Pages, so the in-page camera works on phones.
- Replace `APPS_SCRIPT_URL` and redeploy if you create a new Apps Script deployment.
- Apps Script Web App with "Anyone" access is publicly reachable; `Code.gs` caps selfie size at 8 MB and requests at 300/day. For sensitive collections, consider restricting access or adding an invitation code.
