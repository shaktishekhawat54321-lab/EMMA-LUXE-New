# Using Bhumi Track

For the owner and for staff. Short on purpose.

---

## For staff

### Signing in
Open the app from your home screen. Enter your **Staff ID**, then your
**PIN** on the keypad. The first time, you will be asked to choose your own
PIN — pick something nobody else knows. You stay signed in for 30 days.

### Your day
**Today** shows the files that need you, worst first. If it says
*"Everything is on track"*, you have nothing overdue.

### Updating a file — the only thing that really matters
Open the file → **Update this stage** → choose what the position is:

| Choose | When |
|--------|------|
| **Working on it** | You are doing it now, in our office or with a party |
| **Lodged at the office** | You have handed it in. Enter the receipt number. |
| **Done** | Finished and verified |
| **Stuck** | It cannot move. Say why — this goes straight to the Admin. |
| **Not applicable** | This step does not apply to this file |

**Enter the acknowledgement number whenever the office gives you one.** It is
your proof that the file was really submitted, and it is what you quote when
you ring up to chase it.

**Write a remark.** "Spoke to the dealing assistant, report due Friday" is
worth more than any status. The next person — including you in three weeks —
will need it.

### Why it sometimes refuses
If you try to close a step while an earlier required step is still open, it
will stop you and tell you which one. That is deliberate. Close that one
first, or ask your Admin.

### No signal
Keep working. Updates are saved on the phone and sync by themselves the
moment you are back online. The yellow bar at the top tells you how many are
waiting.

---

## For the owner

### The three screens you will actually use

**Today** — one sentence about the state of the business, then the ranked
list of what needs chasing. If something is wrong, it is at the top.

**Where are my files** — every live file grouped by the office holding it,
with a day counter on each. This is the screen that answers *"where has that
file got to?"* without ringing anyone. Tap **Only what is stuck** to strip it
down to the problems.

**Alerts** — everything the system has flagged, newest and most serious
first. These are the same things that arrive on your phone.

### What you get told about, and when

| Alert | Fires when |
|-------|------------|
| **No update** | A file is lodged at an office and nothing has been recorded for 2 days (3 for government offices by default) |
| **Overdue** | A step has run past its allowed days |
| **Critical** | A step is more than twice its allowed days |
| **Blocked** | A staff member marked a step stuck |
| **Gone quiet** | No activity of any kind on a file for 5 days |
| **Step skipped** | A required step was left open while the file moved on |
| **Past promise** | The file is past the date you promised the client |
| **Morning brief** | 9am: how many are live, overdue and quiet |
| **End of day** | 6pm: which staff recorded nothing all day |

Every threshold is yours to change in **Settings → Escalation**. If you are
getting too many alerts, raise the numbers. If things are still slipping
through, lower them.

### Nudging someone
On any file, or from the attention queue, press the megaphone. Pick a stock
message or write your own. It lands on their phone immediately and is
recorded against the file, so there is no "nobody told me".

### Holding a file
If a file is genuinely waiting on the client — money, a missing document —
put it **On hold** with a reason. Alerts stop. Nothing nags you about
something you already know. Resume it when the client comes back.

### Reports worth your time

- **Slowest steps** — allowed days against real days, worst overrun first.
  This is how you find out that Circle Office mutation orders really take 18
  days, not the 10 you assumed, and fix the estimate.
- **Aging** — how long live files have been sitting where they are.
- **By staff** — live load, overdue count, on-time percentage, and whether
  they recorded anything today.
- **Throughput** — opened against completed, month by month. If the blue bar
  keeps beating the green one, work is piling up.

### Adding staff
**Team → Add staff.** You get a Staff ID and a starting PIN to hand over,
shown once with a Copy button. They must change the PIN on first sign-in.

If someone leaves: **Team → Edit → turn off "Account is active"**. Every
device they are signed in on is logged out at once, and their history is
kept.

### Making it yours
**Settings** is not decoration:

- **Appearance** — light or dark, eight accent colours, spacing, text size,
  high contrast for working in sunlight. Each person sets their own; you set
  the default for new devices.
- **Escalation** — every threshold above.
- **Notifications** — quiet hours, the morning brief, the end-of-day check,
  and whether staff are alerted before you are.
- **Workflow rules** — the guard-rails. Leave *Enforce stage order* on.
- **Features** — switch whole sections of the app off if you do not use them.
  They disappear from the menu for everyone.
- **Workflows** — rename, reorder, re-time and add steps. See
  [WORKFLOWS.md](WORKFLOWS.md).
- **Offices** — add the specific Circle Office or SRO you deal with, with a
  contact name and number, which becomes a *Call* button on the board.
- **Holidays** — Bihu, bandhs, local holidays. Deadlines skip them, so a file
  does not go red because of a public holiday.

---

## Questions people ask

**Can staff see each other's files?**
No. Staff see only what is assigned to them. Managers and Admins see
everything.

**Can someone fake a completed step?**
They can mark a step done, but they cannot skip a gated step, cannot record a
submission at an office that demands a receipt without entering one, and
cannot alter history — every change is logged with their name and the time.
The point is not to catch a liar; it is to stop honest work being forgotten.

**What if the Admin forgets their PIN?**
Open the Google Sheet → **⚙ Bhumi Track → Reset a staff PIN**. The Sheet is
always the master key.

**Where is the data?**
Your Google Sheet. Nobody else's server. You can open it, sort it, export it
and back it up like any spreadsheet.

**Can we add photos of documents?**
Each stage takes a link, so you can paste a Google Drive link to a scan. Full
in-app uploads are not built — the data layer is ready for it if you want it
later.

**Does it work in Assamese?**
The interface is English today. Every label comes from data, not hard-coded
strings, so translation is a change in one place rather than a rewrite.
