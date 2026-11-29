<div align="center">

# Bhumi Track

**Know where every land file is, and be told the moment one stops moving.**

A file-tracking system for real-estate and land-documentation firms in Assam
and the North-East. Google Sheets for data, Netlify for hosting, and a
phone-installable app your staff sign in to with a Staff ID and a PIN.

</div>

---

## The problem it solves

> *"My staff did the Affidavit but failed to do the Notary and the
> Co-Pattadar signature. Sometimes the file reaches the Co-Pattadar and there
> is no update — the staff is busy with the next job and forgets it. Then I
> have to ask. The work resumes days later."*

> *"The file has reached the DC office but there is no update. I cannot find
> out where the file is."*

Two different failures. Two specific answers:

**A file cannot skip a step.** Each workflow marks certain steps as *gates*.
Mark the Affidavit done and try to jump to the Notary while the Co-Pattadar
signature is open, and the app stops you and names the step that is holding
things up — with a button to go straight to it.

**A file cannot go quiet.** The moment a staff member records *"lodged at the
DC Office"*, a clock starts. Two days with nothing recorded and the alert is
on your phone: which file, which office, how many days, which case number,
whose job it is.

---

## What it looks like

| | |
|---|---|
| **Today** | One honest sentence about the business, then what needs chasing, ranked by what it costs you to leave it another day. |
| **Where are my files** | Every live file grouped by the office physically holding it, with a day counter. The answer to *"where has that file got to?"* without ringing anyone. |
| **File journey** | All twelve-odd steps of a file, who holds each one, how long it took against how long it should have, and the receipt number for each submission. |
| **Alerts** | Overdue, no-update, blocked, gone-quiet, step-skipped, past-promise — on screen and on your phone. |
| **Reports** | Allowed days against *real* days per step, so you can fix your estimates with your own data. |
| **Settings** | Themes, thresholds, feature switches, and a full workflow editor. |

---

## What is in the box

**15 work types, 143 stages**, modelled on the Assam land-revenue process —
Buyer–Seller Affidavit, Notary + Identification, Sale Permission (Chapter X
belt & block), NOC, NEC / Form 50, Land Class, Reclassification, Partition of
Dag, Mutation (Namjari), Sale Deed Registration (e-Panjeeyan), Patta
Correction, Trace Map, Land Measurement, Certified Copies, Power of Attorney.

**16 places a file can be** — Our Office, Client, Co-Pattadar, Advocate,
Notary, Lat Mandal, Circle Office, SDO, **DC Office**, Sub-Registrar,
Settlement / Dharitree, Municipal, other departments, Bank, Court, Archive.

**The land data your work actually uses** — Patta number and type (Myadi /
Eksonia), Dag number, land class (Rupit, Faringati, Basti, Bari, Chapori…),
area in bigha / katha / lecha, village, mouza, circle, district, and every
Co-Pattadar by name.

All of it is seeded as *data*, not code. Rename it, reorder it, re-time it
and add to it from **Settings → Workflows**.

---

## Everything else it does

<table>
<tr><td width="33%" valign="top">

**Tracking**
- Stage gates and required steps
- Acknowledgement numbers
- Holding clock per office
- Working-day deadlines
- Local holidays excluded
- Per-file custom steps
- Hold / resume with a reason
- Full audit trail

</td><td width="33%" valign="top">

**Alerting**
- Phone push (installable PWA)
- Overdue, critical, no-update
- Blocked and gone-quiet
- Skipped-step detection
- Past-promise warnings
- Morning brief
- End-of-day silent-staff check
- Nudge a staff member
- Quiet hours · snooze
- Email & Telegram fallbacks

</td><td width="33%" valign="top">

**Running the business**
- Staff ID + PIN sign-in
- Three roles, real scoping
- Client directory
- Fees quoted vs received
- Staff scorecards
- Five report views
- CSV export
- Global search
- Works offline, syncs later
- Light / dark · 8 accents
- Text size · high contrast

</td></tr>
</table>

---

## Getting it running

**→ [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** — about 25 minutes, step by step.

The short version:

```
1. New Google Sheet → Extensions → Apps Script
2. Paste apps-script/BUNDLE.gs → run install() → Deploy as Web app ("Anyone")
3. Connect this repo to Netlify
4. npm run vapid  → paste 5 environment variables → redeploy
5. Open the site, sign in as ADMIN, add your staff
6. Everyone adds it to their phone's home screen
```

Also worth reading:
- **[docs/USER-GUIDE.md](docs/USER-GUIDE.md)** — for you and for your staff
- **[docs/WORKFLOWS.md](docs/WORKFLOWS.md)** — every stage of every workflow

---

## How it is built

```
Phone / browser
      │  installable PWA · offline outbox · service worker
      ▼
Netlify
      ├── public/                 static app, no build step, no framework
      └── netlify/functions/
            ├── api.js            the only door in — hides the backend URL
            │                     and secret from the browser, rate-limits
            └── alerts-cron.js    every 15 min: re-score, encrypt, push
                  └── lib/webpush.js   RFC 8291 + 8292, zero dependencies
      ▼
Google Apps Script  (apps-script/*.gs)
      │  sessions · stage engine · escalation engine · reports
      ▼
Google Sheet        14 tabs — your data, in your Drive
```

**No dependencies.** Not one npm package in production. The front end is
plain ES modules; Web Push is implemented directly against Node's `crypto`.
Nothing to patch, nothing to break on a version bump.

**The browser never sees your credentials.** The Apps Script URL and shared
secret live in Netlify's environment and are used server-side only. Every
request needs both that secret and a valid session token.

**PINs are never stored.** Salted SHA-256, stretched 1,200 rounds. Five wrong
attempts locks the account.

---

## Verifying it

The Apps Script backend runs in Node under a shim (`tools/gas-shim.js`), so
the real code is tested rather than a re-implementation of it.

```bash
npm run check                              # 169 backend checks
node tools/mockserver.js 8787 --seed       # real backend, in-memory Sheet
node tools/uitest.js http://localhost:8787 # 86 browser checks
```

The suites cover the two scenarios this was built for by name: skipping the
Notary is blocked and the blocking step is named, and a file lodged at the DC
Office raises a no-update alert at the threshold that quotes the case number,
addressed to the Admin, deduplicated, and resolved the moment someone
updates it.

---

## Repository map

```
apps-script/      backend — config & domain, store, auth, workflow engine,
                  escalation engine, analytics, API router, installer
                  BUNDLE.gs is generated; paste that one into Apps Script
netlify/          api proxy, scheduled alert delivery, zero-dep web push
public/           the app: index.html, service worker, manifest, icons,
                  design system, core modules, eleven views
tools/            build, VAPID keys, Apps Script shim, self-check,
                  local preview server, browser test
docs/             deployment, user guide, workflow reference
```

---

<div align="center">
<sub>Built for land work in Assam. Every threshold, stage and label is yours to change.</sub>
</div>
