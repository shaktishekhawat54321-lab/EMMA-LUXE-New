# The workflows that ship with Bhumi Track

Fifteen work types, 143 stages, modelled on the Assam land-revenue process.
Every one of them is a starting point, not a rule — **Settings → Workflows**
lets you rename steps, change which office holds the file, change the allowed
days, reorder, add and remove.

Files already open keep the steps they started with, so editing a workflow
never rewrites history.

---

## How a workflow is put together

Each step carries four things:

| Field | What it means |
|-------|----------------|
| **Office** | Who physically holds the file at this point. This is what the *Where are my files* board groups by. |
| **Allowed days** | How long this step should take. Past that, the file goes amber, then red. |
| **REQUIRED** | The file cannot be marked complete while this step is open. |
| **GATE** | The *next* step cannot be started until this one closes. |
| **ACK** | Staff must enter the office receipt / diary / case number. |

**GATE is the important one.** It is what makes it impossible to record
"Affidavit done" and quietly skip the Notary and the Co-Pattadar signature.
When someone tries, they are told which step is holding things up and offered
a button to jump straight to it.

---

## Where a file can be

| Code | Place | Kind | Expected |
|------|-------|------|----------|
| `OFFICE` | Our Office | in-house | 1 day |
| `CLIENT` | With Client / Party | party | 2 days |
| `COPATTADAR` | With Co-Pattadar | party | 3 days |
| `ADVOCATE` | Advocate / Legal Counsel | external | 3 days |
| `NOTARY` | Notary / Oath Commissioner | external | 2 days |
| `LAT_MANDAL` | Lat Mandal / Village Revenue Officer | government | 7 days |
| `CIRCLE` | Circle Office (Circle Officer) | government | 10 days |
| `SDO` | Sub-Divisional Officer (Civil) | government | 10 days |
| `DC` | Deputy Commissioner Office | government | 15 days |
| `SRO` | Sub-Registrar Office (e-Panjeeyan) | government | 7 days |
| `SETTLEMENT` | Settlement / Survey Office (Dharitree) | government | 10 days |
| `MUNICIPAL` | Municipal Board / Town Committee / GMC | government | 7 days |
| `DEPT_NOC` | Other Govt. Dept (PWD / Forest / Irrigation) | government | 10 days |
| `BANK` | Bank / Treasury (challan, fee) | external | 3 days |
| `COURT` | Court / Judicial | external | 20 days |
| `ARCHIVE` | Completed / Archived | internal | — |

Government offices get their own, separate no-update threshold
(**Settings → Escalation**), because they move at a different pace from a
notary down the road.

Add your own in **Settings → Offices** — for example a specific Circle Office
you deal with often, with its contact person and phone number, which then
appears as a *Call* button on the board.

---

## The fifteen workflows

### 1. Buyer–Seller Affidavit · 12 steps · ~12 days
Our Office → Client → **Co-Pattadar** → Notary → handover

1. Collect party documents & land papers — *Office, 1d, REQ, GATE*
2. Verify Patta / Dag / Chitha particulars — *Office, 1d, REQ, GATE*
3. Draft Buyer–Seller affidavit — *Office, 1d, REQ, GATE*
4. Purchase stamp paper / e-stamp — *Office, 1d, REQ*
5. Seller signature obtained — *Client, 2d, REQ*
6. Buyer signature obtained — *Client, 2d, REQ*
7. **Co-Pattadar consent & signature** — *Co-Pattadar, 3d, REQ, GATE*
8. Witness signatures — *Office, 1d, REQ, GATE*
9. Identification before Notary — *Notary, 1d, REQ, GATE*
10. Notary attestation & seal — *Notary, 2d, REQ, GATE, ACK*
11. Scan, index & file office copy — *Office, 1d*
12. Handover to client — *Archive, 1d, REQ*

Step 7 is the gate that catches the exact failure this system was built for.

### 2. Notary + Identification · 6 steps · ~7 days
Intake → arrange identifier → appearance → attestation → **register number
recorded (ACK)** → handover.

### 3. Sale Application / Sale Permission · 14 steps · ~60 days
Belt & Block eligibility (Chapter X, Assam Land & Revenue Regulation) →
documents → revenue clearance → affidavit + notary → Co-Pattadar NOC →
**submit at Circle Office (ACK)** → Lat Mandal field enquiry → CO report to DC
→ **DC scrutiny (ACK)** → notice/hearing → DC order → collect certified copy →
handover.

### 4. NOC (No Objection Certificate) · 9 steps · ~25 days
Identify the authority → draft → documents → Co-Pattadar / family NOC →
affidavit → **submit (ACK)** → processing → issued → handover.

### 5. NEC / Form 50 · 8 steps · ~22 days
Fix the search period (13 or 30 years) → prepare Form 50 → court fee →
**submit at SRO (ACK)** → record search → NEC issued → verify every entry →
handover.

### 6. Land Class Certificate · 7 steps · ~20 days
Patta & Dag → Chitha / Jamabandi extract → application → **submit at Circle
(ACK)** → Lat Mandal verification → certificate issued → handover.

### 7. Reclassification / Land Use Change · 16 steps · ~95 days
The longest one. Site assessment → up-to-date records → revenue clearance →
**trace map from Settlement (ACK)** → application + affidavit → notary →
**submit at Circle (ACK)** → Lat Mandal spot enquiry → CO recommendation →
**forwarded to DC (ACK)** → DC scrutiny & departmental NOCs → **premium
challan deposited (ACK)** → DC order → new class mutated in Chitha → updated
Patta collected → handover.

### 8. Partition of Dag / Khatian · 14 steps · ~90 days
Identify **all** co-pattadars and shares → records → revenue clearance →
draft partition deed → **all co-pattadar signatures** → affidavit + notary →
**application (ACK)** → Amin field survey → partition map → statutory notice
and objection period → CO partition order → separate Patta / Dag numbers →
collect → handover to all parties.

### 9. Mutation / Namjari · 10 steps · ~55 days
Deed or succession documents → application → revenue clearance → **submit
(ACK)** → Lat Mandal enquiry → notice period → CO order → Chitha updated →
new Patta issued → handover.

### 10. Sale Deed Registration (e-Panjeeyan) · 11 steps · ~26 days
Title verification & NEC → draft deed → compute stamp duty → **e-Panjeeyan
entry & slot (ACK)** → **stamp duty challan (ACK)** → parties at SRO →
admission of execution → biometrics → **deed number issued (ACK)** → collect
registered deed → handover **and open a Mutation file immediately**.

### 11. Patta / Record Correction · 9 steps · ~35 days
### 12. Trace Map / Dag Map · 7 steps · ~18 days
### 13. Land Measurement / Survey (Amin) · 7 steps · ~15 days
### 14. Certified Copy — Jamabandi / Chitha / Patta · 5 steps · ~10 days
### 15. Power of Attorney (GPA / SPA) · 8 steps · ~18 days

---

## Land reference data

**Land classes** — Rupit (wet paddy), Faringati (dry / high land), Basti
(homestead), Bari (garden), Chapori (riverine), Tea Garden, Non-Agricultural,
Commercial, Industrial, Govt. Khas, Ceiling Surplus, Other.

**Patta types** — Periodic (Myadi), Annual (Eksonia), Occupancy Tenant,
Settlement, Allotment Certificate, Special Cultivation, Other.

**Area** is captured in **bigha / katha / lecha**.

**Party roles** — Buyer, Seller, Pattadar, Co-Pattadar, Legal Heir, Power of
Attorney Holder, Witness, Other.

All of these lists live in `apps-script/00_Config.gs` and can be edited there.

---

## Adding a workflow of your own

**Settings → Workflows → New work type.**

Give it a name, a category, a colour and an icon. It is created with six
sensible generic steps:

1. Document intake & verification — Office
2. Application prepared — Office
3. Submitted to office — Circle Office, ACK
4. Office processing — Circle Office
5. Outcome collected — Circle Office
6. Handover to client — Archive

Then **Edit steps** and shape it to how that job really runs: rename each
step, pick the right office, set the days, and decide which ones are REQUIRED
and which are GATEs.

### Getting the allowed days right

Do not guess twice. Run the work for a month, then open
**Reports → Slowest steps**. It compares the days you allowed against the
days each step actually took, worst overrun first, with a sample count. Feed
those real numbers back into the workflow and your alerts stop crying wolf.
