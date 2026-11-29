# Setting up Bhumi Track

About 25 minutes, start to finish. You need a Google account and a Netlify
account. Both are free for this.

There are four parts:

| # | What | Where |
|---|------|-------|
| 1 | The Google Sheet that holds your data | Google Drive |
| 2 | The backend that reads and writes it | Google Apps Script |
| 3 | The app your staff open on their phones | Netlify |
| 4 | Phone notifications | Netlify environment variables |

---

## Part 1 — Create the Sheet

1. Go to <https://sheets.new> — a blank spreadsheet opens.
2. Rename it, top-left, to something like **Bhumi Track Data**.
3. Leave it open.

Everything your business records will live in this one file. Back it up the
way you back up any important spreadsheet: `File → Make a copy`, or just
leave it in Drive, which keeps version history automatically.

---

## Part 2 — Install the backend

1. In that Sheet: **Extensions → Apps Script**. A code editor opens.
2. Delete everything in the `Code.gs` file that is already there.
3. Open `apps-script/BUNDLE.gs` from this repository, copy **all** of it, and
   paste it in.
4. Press the save icon (or Ctrl/Cmd + S).
5. In the toolbar, choose the function **`install`** from the dropdown and
   press **Run**.
6. Google will ask for permission the first time:
   - *Review permissions* → choose your account
   - *Google hasn't verified this app* → **Advanced** → **Go to … (unsafe)**
   - **Allow**

   This warning is normal. It appears because the script is yours and has not
   been published to Google's marketplace. It is asking for access to *your
   own* spreadsheet.

7. A box appears with your **Admin Staff ID and PIN**, and your
   **API_SHARED_SECRET**. **Write all three down now.** You need them in a
   moment.

8. Now publish it: **Deploy → New deployment**.
   - Click the gear next to *Select type* → **Web app**
   - *Description*: `Bhumi Track v1`
   - **Execute as: Me**
   - **Who has access: Anyone**  ← this must be "Anyone", not "Anyone with a Google account"
   - **Deploy**
9. Copy the **Web app URL**. It ends in `/exec`. This is your `GAS_URL`.

> **"Anyone" sounds unsafe — is it?**
> No. The URL alone does nothing. Every request must also carry the shared
> secret, which only your Netlify site knows, *and* a valid session token
> from a staff sign-in. A browser visiting the URL directly gets
> `This endpoint accepts POST requests only` and nothing else.

---

## Part 3 — Put the app on Netlify

### Option A — connect this Git repository (recommended)

1. Push this repository to GitHub.
2. In Netlify: **Add new site → Import an existing project** → pick the repo.
3. Netlify reads `netlify.toml`, so the build settings are already correct:
   - Build command: `node tools/build.js`
   - Publish directory: `public`
   - Functions directory: `netlify/functions`
4. **Deploy site.**

### Option B — drag and drop

Not recommended: you lose the Netlify Functions, which means no secure proxy
and no scheduled alerts. Use Option A.

---

## Part 4 — Connect the two, and turn on notifications

### 4a. Generate your push keys

On your own computer, in this repository:

```bash
npm run vapid
```

It prints a `VAPID_PUBLIC_KEY` and a `VAPID_PRIVATE_KEY`. Keep the private
one secret.

*(No Node on your machine? Netlify can do it: after the first deploy, open
the deploy log and the build prints nothing — instead, ask someone with Node
to run it once, or use any online VAPID key generator and paste both values.)*

### 4b. Add the environment variables

In Netlify: **Site configuration → Environment variables → Add a variable**.
Add these five:

| Key | Value |
|-----|-------|
| `GAS_URL` | the `/exec` URL from step 2.9 |
| `API_SHARED_SECRET` | the secret from step 2.7 |
| `VAPID_PUBLIC_KEY` | from `npm run vapid` |
| `VAPID_PRIVATE_KEY` | from `npm run vapid` |
| `VAPID_SUBJECT` | `mailto:your-email@example.com` |

Optionally also `CRON_SECRET` — any long random string. It stops anyone
triggering the alert scan by hand.

### 4c. Redeploy

**Deploys → Trigger deploy → Clear cache and deploy site.** Environment
variables only take effect on a new build.

---

## Part 5 — First sign-in

1. Open your Netlify URL. You should see the Bhumi Track sign-in screen.
   - If you see *"Nearly there"* instead, an environment variable is missing.
     The screen names which one.
2. Sign in with Staff ID `ADMIN` and the PIN from step 2.7.
3. It asks you to choose your own PIN. Do that.
4. Go to **Settings → Diagnostics** and check every line is green.
5. Go to **Settings → Profile → Phone notifications → Turn on notifications**.
   Allow it when the browser asks. You should get a test notification within
   a few seconds.

---

## Part 6 — Put it on everyone's phone

The app is a PWA, so it installs from the browser with no app store.

**Android (Chrome):**
Open the site → menu (⋮) → **Add to Home screen** → **Install**.

**iPhone (Safari — it must be Safari):**
Open the site → Share button → **Add to Home Screen** → **Add**.

> On iPhone this step is **required** for notifications. Apple only allows
> web push from an app that has been added to the Home Screen, and only from
> iOS 16.4 onwards. Opening the site in Safari and leaving it there will not
> produce notifications. The app tells the user this if they try.

After installing, each person opens it from the home-screen icon and signs in
once. The session lasts 30 days by default (**Settings → Security**).

---

## Part 7 — Add your staff

**Team → Add staff.** You give each person:

- a **Staff ID** — short, e.g. `RAJU01`
- a **role** — Staff, Manager or Admin
- a **starting PIN** — or let it generate one

The app shows the ID and PIN once, with a **Copy both** button. Send that to
them. They will be made to choose their own PIN the first time they sign in,
so even you will not know it afterwards.

| Role | Can see | Can do |
|------|---------|--------|
| **Staff** | Only files assigned to them | Update their own stages, add notes |
| **Manager** | Everything | Reassign, hold, close, nudge, read reports |
| **Admin** | Everything | All of the above, plus Settings, staff and workflows |

---

## How the alerts actually reach your phone

```
Netlify scheduled function  ─ every 15 minutes
          │
          ├─ 1. asks Apps Script to re-score every live file
          │      → raises alerts for anything overdue, quiet or blocked
          │
          ├─ 2. collects the alerts that still need delivering
          │
          ├─ 3. encrypts each one and posts it to Google / Apple / Mozilla's
          │      push service, which wakes the phone
          │
          └─ 4. tells Apps Script what was delivered
```

The Apps Script side also runs its own hourly timer as a safety net, so the
escalation data stays fresh (and the optional email / Telegram channels work)
even if the Netlify functions are ever unavailable.

**Quiet hours** are respected — nothing but a Critical alert is pushed
between the hours you set in **Settings → Notifications**.

---

## Troubleshooting

**"Nearly there — this site is not connected to its data yet"**
An environment variable is missing. The screen lists them. Add it and
redeploy with *Clear cache*.

**"Google is asking for a sign-in"**
The Apps Script deployment is not public. Go back to **Deploy → Manage
deployments → edit (pencil) → Who has access: Anyone → Deploy.**

**I changed the Apps Script code and nothing happened**
Apps Script serves the *deployed* version, not the saved one.
**Deploy → Manage deployments → edit → Version: New version → Deploy.**

**Notifications work on Android but not iPhone**
The iPhone user has not added it to the Home Screen, or is on iOS below 16.4.
Check **Settings → Diagnostics** on that phone — it says exactly what is wrong.

**No alerts are arriving at all**
1. **Settings → Diagnostics** — is *Push keys configured* green?
2. Netlify → **Functions → alerts-cron** — check it is running every 15
   minutes and read its log.
3. Trigger it by hand:
   ```bash
   curl -X POST https://YOUR-SITE.netlify.app/.netlify/functions/alerts-cron \
     -H 'Content-Type: application/json' \
     -d '{"secret":"YOUR_CRON_SECRET"}'
   ```
   The reply says how many alerts it found and delivered.

**Everything is slow**
Google Sheets slows down past a few thousand rows. **Settings → Diagnostics**
shows your counts. The nightly job already trims the activity log and old
alerts. If you outgrow it, the data layer is isolated in `02_Store.gs` and can
be pointed at a real database without touching the rest of the app.

**A staff member is locked out**
Five wrong PINs locks the account for 15 minutes. **Team → that person →
Edit → Unlock now**, or just **Reset PIN**.

---

## Running it on your own machine

```bash
node tools/mockserver.js 8787 --seed   # real backend, in-memory Sheet
```

Then open <http://localhost:8787> and sign in as `ADMIN` / `1357`.
Nothing touches Google. Useful for trying changes before deploying.

```bash
npm run check    # 169 backend checks
node tools/uitest.js http://localhost:8787   # 86 browser checks
```
