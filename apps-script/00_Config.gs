/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  BHUMI TRACK — Configuration, Schema & Domain Catalogue
 *  Land & Revenue file-tracking for Assam / North-East India
 * ═══════════════════════════════════════════════════════════════════════════
 *  This file holds:
 *    1. Runtime constants
 *    2. The Google Sheet schema (every tab + column)
 *    3. The seeded domain catalogue — offices, work types and their stage
 *       templates, modelled on the Assam Land & Revenue Regulation workflow.
 *
 *  NOTHING here is hard-coded into the app's behaviour. Every work type,
 *  every stage, every SLA day-count seeded below is written into the Sheet
 *  on first run and is then fully editable by the Admin from Settings.
 * ═══════════════════════════════════════════════════════════════════════════
 */

var APP = {
  NAME: 'Bhumi Track',
  VERSION: '1.0.0',
  TZ: 'Asia/Kolkata',

  /** MUST match API_SHARED_SECRET in Netlify environment variables. */
  SHARED_SECRET_PROP: 'API_SHARED_SECRET',
  SHEET_ID_PROP: 'SPREADSHEET_ID',

  SESSION_DAYS: 30,
  PIN_ITERATIONS: 1200,
  PIN_MIN_LEN: 4,
  PIN_MAX_LEN: 8,
  MAX_PIN_ATTEMPTS: 5,
  LOCKOUT_MINUTES: 15,

  CACHE_SECONDS: 25,
  LOCK_WAIT_MS: 20000
};

/* ───────────────────────────── SHEET SCHEMA ───────────────────────────── */

var SCHEMA = {
  Settings: ['key', 'value', 'type', 'group', 'label', 'help', 'options', 'sort', 'updated_at', 'updated_by'],

  Staff: ['staff_id', 'name', 'role', 'designation', 'phone', 'email', 'pin_hash', 'pin_salt',
          'must_change_pin', 'status', 'colour', 'circles', 'daily_target', 'notify_push',
          'failed_attempts', 'locked_until', 'last_login', 'last_seen', 'created_at', 'created_by', 'notes'],

  Sessions: ['token', 'staff_id', 'issued_at', 'expires_at', 'device', 'user_agent', 'revoked', 'last_used'],

  Offices: ['office_id', 'name', 'short', 'kind', 'address', 'contact_person', 'phone',
            'typical_days', 'colour', 'icon', 'active', 'sort', 'notes'],

  WorkTypes: ['type_id', 'name', 'short', 'category', 'description', 'icon', 'colour',
              'default_sla_days', 'default_fee', 'active', 'sort'],

  StageTemplates: ['template_id', 'type_id', 'seq', 'stage_name', 'office_id', 'sla_days',
                   'warn_days', 'mandatory', 'requires_ack', 'requires_remark', 'blocks_next',
                   'hint', 'active'],

  Clients: ['client_id', 'name', 'party_role', 'phone', 'alt_phone', 'email', 'address',
            'village', 'mouza', 'circle', 'district', 'id_type', 'id_number', 'notes',
            'created_at', 'created_by'],

  Files: ['file_id', 'ref_no', 'title', 'type_id', 'client_id', 'client_name', 'counterparty',
          'copattadars', 'patta_no', 'patta_type', 'dag_no', 'land_class', 'area_bigha',
          'area_katha', 'area_lecha', 'village', 'mouza', 'circle', 'district',
          'assigned_to', 'priority', 'status', 'hold_reason',
          'current_seq', 'current_stage', 'current_office', 'stage_entered_at', 'stage_due_at',
          'last_activity_at', 'last_activity_by', 'risk', 'progress_pct',
          'fee_quoted', 'fee_received', 'target_date', 'completed_at',
          'tags', 'notes', 'created_at', 'created_by', 'updated_at', 'updated_by'],

  FileStages: ['stage_uid', 'file_id', 'seq', 'stage_name', 'office_id', 'status',
               'assigned_to', 'sla_days', 'started_at', 'submitted_at', 'completed_at',
               'due_at', 'ack_no', 'doc_url', 'remarks', 'completed_by',
               'mandatory', 'requires_ack', 'blocks_next', 'escalation_level',
               'last_nudge_at', 'nudge_count', 'days_held'],

  Activity: ['activity_id', 'ts', 'file_id', 'stage_uid', 'actor_id', 'actor_name',
             'action', 'field', 'from_val', 'to_val', 'note', 'channel'],

  Comments: ['comment_id', 'file_id', 'stage_uid', 'staff_id', 'staff_name', 'ts', 'body', 'pinned'],

  Alerts: ['alert_id', 'ts', 'kind', 'severity', 'file_id', 'file_ref', 'stage_uid',
           'title', 'body', 'target_role', 'target_staff', 'status', 'fingerprint',
           'age_days', 'snooze_until', 'sent_at', 'read_at', 'resolved_at', 'resolved_by',
           'repeat_count', 'deeplink'],

  PushSubs: ['sub_id', 'staff_id', 'endpoint', 'p256dh', 'auth', 'device', 'user_agent',
             'created_at', 'last_ok', 'fail_count', 'active'],

  Holidays: ['date', 'name', 'kind']
};

/* ───────────────────────── OFFICE / LOCATION CATALOGUE ─────────────────── */
/* Where a file can physically be at any moment. This is what answers the
   question "where is my file right now?" on the Office Board screen.        */

var SEED_OFFICES = [
  // id,            name,                                   short,    kind,       typical, colour,    icon
  ['OFFICE',        'Our Office',                           'Office',  'internal',  1,  '#6366f1', 'building'],
  ['CLIENT',        'With Client / Party',                  'Client',  'party',     2,  '#0ea5e9', 'user'],
  ['COPATTADAR',    'With Co-Pattadar',                     'Co-Pat.', 'party',     3,  '#f59e0b', 'users'],
  ['ADVOCATE',      'Advocate / Legal Counsel',             'Advocate','external',  3,  '#8b5cf6', 'scale'],
  ['NOTARY',        'Notary / Oath Commissioner',           'Notary',  'external',  2,  '#ec4899', 'stamp'],
  ['LAT_MANDAL',    'Lat Mandal / Village Revenue Officer', 'Mandal',  'govt',      7,  '#14b8a6', 'map-pin'],
  ['CIRCLE',        'Circle Office (Circle Officer)',       'Circle',  'govt',     10,  '#f97316', 'landmark'],
  ['SDO',           'Sub-Divisional Officer (Civil)',       'SDO',     'govt',     10,  '#ef4444', 'landmark'],
  ['DC',            'Deputy Commissioner Office',           'DC',      'govt',     15,  '#dc2626', 'shield'],
  ['SRO',           'Sub-Registrar Office (e-Panjeeyan)',   'SRO',     'govt',      7,  '#2563eb', 'file-signature'],
  ['SETTLEMENT',    'Settlement / Survey Office (Dharitree)','Settl.', 'govt',     10,  '#059669', 'ruler'],
  ['MUNICIPAL',     'Municipal Board / Town Committee / GMC','Municipal','govt',    7,  '#7c3aed', 'city'],
  ['DEPT_NOC',      'Other Govt. Dept. (PWD / Forest / Irr.)','Dept.', 'govt',     10,  '#64748b', 'network'],
  ['BANK',          'Bank / Treasury (challan, fee)',       'Bank',    'external',  3,  '#0891b2', 'bank'],
  ['COURT',         'Court / Judicial',                     'Court',   'external', 20,  '#991b1b', 'gavel'],
  ['ARCHIVE',       'Completed / Archived',                 'Done',    'internal',  0,  '#22c55e', 'check']
];

/* ───────────────────────── WORK TYPE CATALOGUE ─────────────────────────── */

var SEED_WORKTYPES = [
  // id,                 name,                                              short,          category,        icon,            colour,    sla
  ['BUYER_SELLER_AFF',  'Buyer–Seller Affidavit',                          'Affidavit',    'Documentation', 'file-text',     '#6366f1',  12],
  ['NOTARY_ID',         'Notary + Identification',                         'Notary',       'Documentation', 'stamp',         '#ec4899',   7],
  ['SALE_PERMISSION',   'Sale Application / Sale Permission',              'Sale Permn.',  'Permission',    'key',           '#f97316',  60],
  ['NOC',               'NOC (No Objection Certificate)',                  'NOC',          'Certificate',   'check-circle',  '#14b8a6',  25],
  ['NEC_FORM50',        'NEC / Form 50 (Non-Encumbrance Certificate)',     'NEC',          'Certificate',   'search',        '#2563eb',  22],
  ['LAND_CLASS',        'Land Class Certificate / Verification',           'Land Class',   'Certificate',   'layers',        '#059669',  20],
  ['RECLASSIFICATION',  'Reclassification / Land Use Change (Agri→Non-Agri)','Reclass.',   'Permission',    'repeat',        '#dc2626',  95],
  ['PARTITION',         'Partition of Dag / Khatian (Co-Pattadars)',       'Partition',    'Revenue',       'split',         '#8b5cf6',  90],
  ['MUTATION',          'Mutation / Namjari (transfer of name)',           'Mutation',     'Revenue',       'user-check',    '#0ea5e9',  55],
  ['SALE_DEED_REG',     'Sale Deed Registration (e-Panjeeyan)',            'Registration', 'Registration',  'file-signature','#7c3aed',  26],
  ['PATTA_CORRECTION',  'Patta / Record Correction',                       'Correction',   'Revenue',       'edit',          '#f59e0b',  35],
  ['TRACE_MAP',         'Trace Map / Dag Map (Settlement Office)',          'Trace Map',    'Survey',        'map',           '#0891b2',  18],
  ['LAND_MEASURE',      'Land Measurement / Survey (Amin)',                'Measurement',  'Survey',        'ruler',         '#10b981',  15],
  ['CERTIFIED_COPY',    'Certified Copy — Jamabandi / Chitha / Patta',     'Certified Copy','Records',      'copy',          '#64748b',  10],
  ['POWER_OF_ATTORNEY', 'Power of Attorney (GPA / SPA)',                   'POA',          'Documentation', 'handshake',     '#a855f7',  18]
];

/* ─────────────────────── STAGE TEMPLATES PER WORK TYPE ─────────────────── */
/*  Row format:
      [ stage name, office_id, sla_days, mandatory, requires_ack, blocks_next, hint ]

    mandatory    = 1 → the file cannot be marked Completed while this is open
    requires_ack = 1 → staff must enter the office receipt / token / diary no.
    blocks_next  = 1 → the NEXT stage cannot be started until this one closes.
                       This is the control that catches "Affidavit done but
                       Notary & Co-Pattadar signature skipped".
*/

var SEED_STAGES = {

  BUYER_SELLER_AFF: [
    ['Collect party documents & land papers',        'OFFICE',     1, 1, 0, 1, 'Patta, Chitha, Jamabandi, ID proof of both parties'],
    ['Verify Patta / Dag / Chitha particulars',      'OFFICE',     1, 1, 0, 1, 'Cross-check Dag no., area and land class against records'],
    ['Draft Buyer–Seller affidavit',                 'OFFICE',     1, 1, 0, 1, ''],
    ['Purchase stamp paper / e-stamp',               'OFFICE',     1, 1, 0, 0, 'Correct denomination as per value'],
    ['Seller signature obtained',                    'CLIENT',     2, 1, 0, 0, ''],
    ['Buyer signature obtained',                     'CLIENT',     2, 1, 0, 0, ''],
    ['Co-Pattadar consent & signature',              'COPATTADAR', 3, 1, 0, 1, 'ALL co-pattadars of the dag must sign — the single most common hold-up'],
    ['Witness signatures',                           'OFFICE',     1, 1, 0, 1, 'Two witnesses with ID'],
    ['Identification before Notary',                 'NOTARY',     1, 1, 0, 1, 'Identifier must appear with ID proof'],
    ['Notary attestation & seal',                    'NOTARY',     2, 1, 1, 1, 'Record the Notary register serial number'],
    ['Scan, index & file office copy',               'OFFICE',     1, 0, 0, 0, ''],
    ['Handover to client',                           'ARCHIVE',    1, 1, 0, 0, '']
  ],

  NOTARY_ID: [
    ['Document intake & checklist',                  'OFFICE',     1, 1, 0, 1, ''],
    ['Arrange identifier (identifying witness)',     'OFFICE',     1, 1, 0, 1, 'Identifier must be known to the executant and carry ID'],
    ['Executant appearance before Notary',           'NOTARY',     2, 1, 0, 1, ''],
    ['Notary attestation & seal affixed',            'NOTARY',     1, 1, 0, 1, ''],
    ['Notary register entry number recorded',        'NOTARY',     1, 1, 1, 1, 'Enter the register serial no. — required proof'],
    ['Handover / archive',                           'ARCHIVE',    1, 1, 0, 0, '']
  ],

  SALE_PERMISSION: [
    ['Belt / Block & land-class eligibility check',  'OFFICE',     1, 1, 0, 1, 'Chapter X, Assam Land & Revenue Regulation — protected belt/block areas'],
    ['Collect Patta, Chitha, Jamabandi, ID proof',   'OFFICE',     2, 1, 0, 1, ''],
    ['Up-to-date land revenue clearance receipt',    'CIRCLE',     3, 1, 0, 1, 'No dues certificate from Circle Office'],
    ['Draft sale permission application',            'OFFICE',     1, 1, 0, 1, ''],
    ['Affidavit + Notary attestation',               'NOTARY',     2, 1, 0, 1, ''],
    ['Co-Pattadar NOC / consent (if joint patta)',   'COPATTADAR', 5, 0, 0, 1, 'Skip only if the patta is single-holder'],
    ['Submit application at Circle Office',          'CIRCLE',     1, 1, 1, 1, 'Record the receipt / diary number on submission'],
    ['Lat Mandal field enquiry & report',            'LAT_MANDAL', 7, 1, 0, 1, 'Follow up weekly — Mandal visits site and files report'],
    ['Circle Officer report forwarded to DC',        'CIRCLE',     7, 1, 0, 1, ''],
    ['DC Office — scrutiny by dealing assistant',    'DC',        10, 1, 1, 1, 'Record the DC Office file / case number'],
    ['DC Office — notice / hearing',                 'DC',         7, 0, 0, 0, ''],
    ['DC Order — permission granted',                'DC',        10, 1, 0, 1, ''],
    ['Collect certified copy of permission order',   'DC',         2, 1, 0, 0, ''],
    ['Handover to client',                           'ARCHIVE',    1, 1, 0, 0, '']
  ],

  NOC: [
    ['Identify the issuing authority',               'OFFICE',     1, 1, 0, 1, 'Circle Office / Co-Pattadar / Bank / Dept. — decides the route'],
    ['Draft NOC application',                        'OFFICE',     1, 1, 0, 1, ''],
    ['Assemble supporting documents',                'OFFICE',     2, 1, 0, 1, ''],
    ['Co-Pattadar / family NOC & signature',         'COPATTADAR', 5, 0, 0, 1, 'Each co-sharer signs separately'],
    ['Affidavit + Notary (if required)',             'NOTARY',     2, 0, 0, 0, ''],
    ['Submit to authority',                          'CIRCLE',     1, 1, 1, 1, 'Record acknowledgement number'],
    ['Authority processing / enquiry',               'CIRCLE',    10, 1, 0, 1, ''],
    ['NOC issued',                                   'CIRCLE',     3, 1, 0, 1, ''],
    ['Collect & handover',                           'ARCHIVE',    1, 1, 0, 0, '']
  ],

  NEC_FORM50: [
    ['Collect Patta, Dag, Mouza & fix search period','OFFICE',     1, 1, 0, 1, 'Standard search is 13 or 30 years — confirm with client'],
    ['Prepare Form 50 application',                  'OFFICE',     1, 1, 0, 1, ''],
    ['Affix court fee / requisite stamp',            'OFFICE',     1, 1, 0, 1, ''],
    ['Submit at Sub-Registrar Office',               'SRO',        1, 1, 1, 1, 'Record the application / receipt number'],
    ['SRO record search in progress',                'SRO',       10, 1, 0, 1, 'Chase the record-room clerk if no movement in 7 days'],
    ['NEC / Form 50 issued',                         'SRO',        5, 1, 0, 1, ''],
    ['Collect & verify all entries',                 'OFFICE',     2, 1, 0, 1, 'Check every encumbrance entry against client expectation'],
    ['Handover to client',                           'ARCHIVE',    1, 1, 0, 0, '']
  ],

  LAND_CLASS: [
    ['Collect Patta & Dag particulars',              'OFFICE',     1, 1, 0, 1, ''],
    ['Obtain Chitha / Jamabandi extract',            'CIRCLE',     3, 1, 0, 1, 'Land class (Rupit / Faringati / Basti / Bari / Chapori) is recorded here'],
    ['Prepare land class certificate application',   'OFFICE',     1, 1, 0, 1, ''],
    ['Submit at Circle Office',                      'CIRCLE',     1, 1, 1, 1, ''],
    ['Lat Mandal verification',                      'LAT_MANDAL', 5, 1, 0, 1, ''],
    ['Circle Office issues certificate',             'CIRCLE',     7, 1, 0, 1, ''],
    ['Collect & handover',                           'ARCHIVE',    2, 1, 0, 0, '']
  ],

  RECLASSIFICATION: [
    ['Site inspection & present land-class assessment','OFFICE',   2, 1, 0, 1, 'Confirm current class and the class applied for'],
    ['Up-to-date Patta, Chitha & Jamabandi',         'CIRCLE',     5, 1, 0, 1, ''],
    ['Land revenue clearance (no dues)',             'CIRCLE',     3, 1, 0, 1, ''],
    ['Trace map / Dag map from Settlement Office',   'SETTLEMENT', 7, 1, 1, 1, 'Dharitree / DLR — record the application number'],
    ['Draft reclassification application + affidavit','OFFICE',    2, 1, 0, 1, ''],
    ['Notary attestation',                           'NOTARY',     1, 1, 0, 1, ''],
    ['Submit at Circle Office',                      'CIRCLE',     1, 1, 1, 1, ''],
    ['Lat Mandal spot enquiry & report',             'LAT_MANDAL',10, 1, 0, 1, ''],
    ['Circle Officer recommendation',                'CIRCLE',    10, 1, 0, 1, ''],
    ['File forwarded to DC Office',                  'DC',         3, 1, 1, 1, 'Record the DC Office case number on receipt'],
    ['DC Office scrutiny & departmental NOCs',       'DC',        15, 1, 0, 1, 'PWD / Forest / Irrigation NOC may be called for'],
    ['Premium / conversion fee challan deposited',   'BANK',       5, 1, 1, 1, 'Record the treasury challan number'],
    ['DC Reclassification Order issued',             'DC',        15, 1, 0, 1, ''],
    ['New land class mutated in Chitha',             'CIRCLE',    10, 1, 0, 1, ''],
    ['Updated Patta copy collected',                 'CIRCLE',     5, 1, 0, 1, ''],
    ['Handover to client',                           'ARCHIVE',    1, 1, 0, 0, '']
  ],

  PARTITION: [
    ['Identify all Co-Pattadars & their shares',     'OFFICE',     3, 1, 0, 1, 'Trace the full succession — a missed co-sharer voids the partition'],
    ['Collect Patta, Chitha & Jamabandi',            'CIRCLE',     5, 1, 0, 1, ''],
    ['Land revenue clearance',                       'CIRCLE',     3, 1, 0, 1, ''],
    ['Draft partition deed / mutual consent',        'OFFICE',     3, 1, 0, 1, ''],
    ['All Co-Pattadar signatures obtained',          'COPATTADAR', 7, 1, 0, 1, 'Track each co-sharer individually in the remarks'],
    ['Affidavit + Notary attestation',               'NOTARY',     2, 1, 0, 1, ''],
    ['Partition application at Circle Office',       'CIRCLE',     1, 1, 1, 1, ''],
    ['Field survey / measurement by Amin',           'LAT_MANDAL',10, 1, 0, 1, ''],
    ['Draft partition map & share allotment',        'SETTLEMENT',10, 1, 0, 1, ''],
    ['Notice to co-sharers / objection period',      'CIRCLE',    15, 1, 0, 1, 'Statutory window — cannot be shortened'],
    ['Circle Officer partition order',               'CIRCLE',    10, 1, 0, 1, ''],
    ['Separate Patta / Dag numbers allotted',        'CIRCLE',    15, 1, 0, 1, ''],
    ['New Patta copies collected',                   'CIRCLE',     5, 1, 0, 1, ''],
    ['Handover to all parties',                      'ARCHIVE',    1, 1, 0, 0, '']
  ],

  MUTATION: [
    ['Collect registered deed / succession documents','OFFICE',    2, 1, 0, 1, 'Sale deed, death certificate, legal heir certificate as applicable'],
    ['Draft mutation (Namjari) application',         'OFFICE',     1, 1, 0, 1, ''],
    ['Land revenue clearance',                       'CIRCLE',     3, 1, 0, 1, ''],
    ['Submit at Circle Office',                      'CIRCLE',     1, 1, 1, 1, 'Record the mutation case number'],
    ['Lat Mandal enquiry & report',                  'LAT_MANDAL', 7, 1, 0, 1, ''],
    ['Notice / objection period',                    'CIRCLE',    15, 1, 0, 1, ''],
    ['Mutation order by Circle Officer',             'CIRCLE',    10, 1, 0, 1, ''],
    ['Chitha / Jamabandi updated',                   'CIRCLE',     7, 1, 0, 1, ''],
    ['Updated Patta issued in new name',             'CIRCLE',     7, 1, 0, 1, ''],
    ['Handover to client',                           'ARCHIVE',    1, 1, 0, 0, '']
  ],

  SALE_DEED_REG: [
    ['Title verification & NEC check',               'OFFICE',     3, 1, 0, 1, 'Confirm clear title before drafting'],
    ['Draft sale deed',                              'OFFICE',     2, 1, 0, 1, ''],
    ['Stamp duty & registration fee computed',       'OFFICE',     1, 1, 0, 1, 'Against circle rate / consideration, whichever higher'],
    ['e-Panjeeyan data entry & slot booking',        'OFFICE',     2, 1, 1, 1, 'Record the e-Panjeeyan application number'],
    ['Stamp duty paid / e-challan generated',        'BANK',       2, 1, 1, 1, 'Record the challan / GRN number'],
    ['Parties & witnesses present at SRO',           'SRO',        1, 1, 0, 1, ''],
    ['Presentation & admission of execution',        'SRO',        1, 1, 0, 1, ''],
    ['Biometric / photo capture completed',          'SRO',        1, 1, 0, 1, ''],
    ['Registration complete — deed number issued',   'SRO',        2, 1, 1, 1, 'Record the registered deed number & volume'],
    ['Collect registered deed from SRO',             'SRO',       10, 1, 0, 1, ''],
    ['Handover & initiate mutation',                 'ARCHIVE',    1, 1, 0, 0, 'Open a Mutation file immediately — do not wait for the client to ask']
  ],

  PATTA_CORRECTION: [
    ['Identify the error & gather proof',            'OFFICE',     2, 1, 0, 1, 'Name spelling, area, dag no., land class, father name'],
    ['Draft correction application + affidavit',     'OFFICE',     2, 1, 0, 1, ''],
    ['Notary attestation',                           'NOTARY',     1, 1, 0, 1, ''],
    ['Submit at Circle Office',                      'CIRCLE',     1, 1, 1, 1, ''],
    ['Lat Mandal verification',                      'LAT_MANDAL', 7, 1, 0, 1, ''],
    ['Circle Officer order',                         'CIRCLE',    10, 1, 0, 1, ''],
    ['Record corrected in Chitha / Jamabandi',       'CIRCLE',     7, 1, 0, 1, ''],
    ['Corrected Patta collected',                    'CIRCLE',     5, 1, 0, 1, ''],
    ['Handover',                                     'ARCHIVE',    1, 1, 0, 0, '']
  ],

  TRACE_MAP: [
    ['Collect Dag, Patta & Mouza particulars',       'OFFICE',     1, 1, 0, 1, ''],
    ['Prepare trace map application',                'OFFICE',     1, 1, 0, 1, ''],
    ['Fee deposited',                                'BANK',       1, 1, 1, 1, ''],
    ['Submit at Settlement / Survey Office',         'SETTLEMENT', 1, 1, 1, 1, ''],
    ['Map traced by draftsman',                      'SETTLEMENT',10, 1, 0, 1, ''],
    ['Attested trace map issued',                    'SETTLEMENT', 3, 1, 0, 1, ''],
    ['Collect & handover',                           'ARCHIVE',    1, 1, 0, 0, '']
  ],

  LAND_MEASURE: [
    ['Client brief & site details',                  'OFFICE',     1, 1, 0, 1, ''],
    ['Application for measurement',                  'CIRCLE',     1, 1, 1, 1, ''],
    ['Fee deposited',                                'BANK',       1, 1, 0, 1, ''],
    ['Amin / survey date fixed',                     'LAT_MANDAL', 5, 1, 0, 1, ''],
    ['Measurement carried out on site',              'LAT_MANDAL', 3, 1, 0, 1, 'Adjoining pattadars should be present'],
    ['Measurement report issued',                    'CIRCLE',     5, 1, 0, 1, ''],
    ['Handover',                                     'ARCHIVE',    1, 1, 0, 0, '']
  ],

  CERTIFIED_COPY: [
    ['Confirm document & period required',           'OFFICE',     1, 1, 0, 1, ''],
    ['Application with court fee',                   'OFFICE',     1, 1, 0, 1, ''],
    ['Submit at Circle / Settlement Office',         'CIRCLE',     1, 1, 1, 1, ''],
    ['Copy prepared & attested',                     'CIRCLE',     5, 1, 0, 1, ''],
    ['Collect & handover',                           'ARCHIVE',    2, 1, 0, 0, '']
  ],

  POWER_OF_ATTORNEY: [
    ['Confirm scope — General or Special',           'OFFICE',     1, 1, 0, 1, ''],
    ['Collect principal & agent ID / photographs',   'OFFICE',     2, 1, 0, 1, ''],
    ['Draft the Power of Attorney',                  'OFFICE',     2, 1, 0, 1, ''],
    ['Stamp paper of correct value',                 'OFFICE',     1, 1, 0, 1, ''],
    ['Principal signature + witnesses',              'CLIENT',     2, 1, 0, 1, ''],
    ['Notary / registration as applicable',          'SRO',        5, 1, 1, 1, 'POA for sale of immovable property must be registered'],
    ['Collect executed POA',                         'SRO',        4, 1, 0, 1, ''],
    ['Handover',                                     'ARCHIVE',    1, 1, 0, 0, '']
  ]
};

/* ─────────────────────── ASSAM LAND REFERENCE DATA ─────────────────────── */

var LAND_CLASSES = [
  'Rupit (wet paddy)', 'Faringati (dry / high land)', 'Basti (homestead)',
  'Bari (garden)', 'Chapori (riverine)', 'Tea Garden', 'Non-Agricultural',
  'Commercial', 'Industrial', 'Govt. Khas', 'Ceiling Surplus', 'Other'
];

var PATTA_TYPES = [
  'Periodic Patta (Myadi)', 'Annual Patta (Eksonia)', 'Occupancy Tenant',
  'Settlement Patta', 'Allotment Certificate', 'Special Cultivation Patta', 'Other'
];

var PARTY_ROLES = ['Buyer', 'Seller', 'Pattadar', 'Co-Pattadar', 'Legal Heir',
                   'Power of Attorney Holder', 'Witness', 'Other'];

var PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];

var STAGE_STATUS = ['pending', 'in_progress', 'submitted', 'awaiting', 'completed', 'blocked', 'skipped'];

var FILE_STATUS = ['active', 'on_hold', 'completed', 'cancelled'];

/* ───────────────────────── DEFAULT APP SETTINGS ────────────────────────── */
/*  Every one of these is editable by the Admin in Settings → the app reads
    them live. group/label/help/options drive the auto-generated settings UI. */

var SEED_SETTINGS = [
  // key, value, type, group, label, help, options
  ['org.name', 'Bhumi Track', 'text', 'Organisation', 'Business name', 'Shown in the header and on every report', ''],
  ['org.tagline', 'Land & Revenue File Tracking', 'text', 'Organisation', 'Tagline', '', ''],
  ['org.district', 'Kamrup (Metro)', 'text', 'Organisation', 'Primary district', '', ''],
  ['org.phone', '', 'text', 'Organisation', 'Office phone', '', ''],
  ['org.ref_prefix', 'BT', 'text', 'Organisation', 'File reference prefix', 'File numbers look like BT-2026-0001', ''],

  ['theme.mode', 'auto', 'select', 'Appearance', 'Default theme', 'Each user can override this on their own phone', 'auto|light|dark'],
  ['theme.accent', 'indigo', 'select', 'Appearance', 'Default accent colour', '', 'indigo|emerald|amber|rose|sky|violet|teal|slate'],
  ['theme.density', 'comfortable', 'select', 'Appearance', 'Default density', '', 'comfortable|compact'],
  ['theme.font_scale', '100', 'number', 'Appearance', 'Default font size (%)', 'Between 85 and 130', ''],
  ['theme.allow_user_override', 'true', 'bool', 'Appearance', 'Let staff choose their own theme', '', ''],

  ['sla.warn_ratio', '0.7', 'number', 'Escalation', 'Warn at this fraction of the SLA', '0.7 = amber warning once 70% of allowed days are used', ''],
  ['sla.stale_days', '2', 'number', 'Escalation', 'No-update alert after (days)', 'EXACTLY your DC-office case: file sitting at an office with no update for this many days raises an alert', ''],
  ['sla.stale_days_govt', '2', 'number', 'Escalation', 'No-update alert for govt. offices (days)', 'A separate threshold for Circle / DC / SRO offices. Raise it if a particular office is always slow and the alerts become noise.', ''],
  ['sla.idle_file_days', '5', 'number', 'Escalation', 'Whole-file idle alert after (days)', 'No activity of any kind on the file', ''],
  ['sla.critical_multiplier', '2', 'number', 'Escalation', 'Critical when overdue by x times SLA', '', ''],
  ['sla.repeat_hours', '24', 'number', 'Escalation', 'Repeat an unresolved alert every (hours)', '', ''],
  ['sla.working_days_only', 'true', 'bool', 'Escalation', 'Count working days only', 'Sundays and holidays listed in the Holidays tab are excluded', ''],
  ['sla.weekend_days', '0', 'text', 'Escalation', 'Weekly off day(s)', '0 = Sunday, 6 = Saturday. Comma separated.', ''],
  ['sla.escalate_to_admin_days', '0', 'number', 'Escalation', 'Delay before the Admin is told (days)', '0 = the Admin is alerted at the same moment as the staff member. Raise it to give staff a day to fix it quietly first.', ''],

  ['alerts.quiet_start', '22', 'number', 'Notifications', 'Quiet hours start (24h)', 'No push between these hours except Critical', ''],
  ['alerts.quiet_end', '7', 'number', 'Notifications', 'Quiet hours end (24h)', '', ''],
  ['alerts.daily_brief_hour', '9', 'number', 'Notifications', 'Daily brief hour (24h)', 'Admin receives a morning summary at this hour', ''],
  ['alerts.daily_brief', 'true', 'bool', 'Notifications', 'Send the daily brief', '', ''],
  ['alerts.eod_check', 'true', 'bool', 'Notifications', 'End-of-day "no update today" check', 'Flags staff who did not touch any file today', ''],
  ['alerts.eod_hour', '18', 'number', 'Notifications', 'End-of-day check hour (24h)', '', ''],
  ['alerts.notify_staff', 'true', 'bool', 'Notifications', 'Also notify the assigned staff', 'Staff gets the first nudge before it reaches you', ''],
  ['alerts.notify_admin_on_complete', 'true', 'bool', 'Notifications', 'Notify Admin when a file completes', '', ''],
  ['alerts.notify_admin_on_new', 'false', 'bool', 'Notifications', 'Notify Admin when a file is created', '', ''],
  ['alerts.push_enabled', 'true', 'bool', 'Notifications', 'Phone push notifications', 'Master switch for all push', ''],
  ['alerts.email_enabled', 'false', 'bool', 'Notifications', 'Email alerts (backup channel)', 'Sent from the Google account that owns this Sheet', ''],
  ['alerts.email_to', '', 'text', 'Notifications', 'Email alerts to', 'Comma separated. Leave blank to use the Admin email.', ''],
  ['alerts.telegram_enabled', 'false', 'bool', 'Notifications', 'Telegram alerts (backup channel)', 'Most reliable fallback if phone push is throttled', ''],
  ['alerts.telegram_token', '', 'secret', 'Notifications', 'Telegram bot token', 'From @BotFather', ''],
  ['alerts.telegram_chat', '', 'text', 'Notifications', 'Telegram chat ID', '', ''],

  ['rules.enforce_sequence', 'true', 'bool', 'Workflow rules', 'Enforce stage order', 'A stage marked "blocks next" must close before the following stage can start — this is what stops Notary being skipped after the Affidavit', ''],
  ['rules.require_ack', 'true', 'bool', 'Workflow rules', 'Require acknowledgement numbers', 'Where the stage template demands it', ''],
  ['rules.require_remark_on_delay', 'true', 'bool', 'Workflow rules', 'Force a remark when a stage goes overdue', 'Staff must say why before they can continue', ''],
  ['rules.allow_skip', 'true', 'bool', 'Workflow rules', 'Allow staff to skip non-mandatory stages', '', ''],
  ['rules.allow_staff_create_file', 'true', 'bool', 'Workflow rules', 'Let staff open new files', '', ''],
  ['rules.allow_staff_reassign', 'false', 'bool', 'Workflow rules', 'Let staff reassign files', '', ''],
  ['rules.auto_advance', 'true', 'bool', 'Workflow rules', 'Auto-move to the next stage on completion', '', ''],

  ['feature.office_board', 'true', 'bool', 'Features', 'Office Board (where is my file)', 'Live board of every file grouped by the office holding it', ''],
  ['feature.attention', 'true', 'bool', 'Features', 'Attention Queue', 'Ranked list of what needs chasing today', ''],
  ['feature.analytics', 'true', 'bool', 'Features', 'Analytics & reports', '', ''],
  ['feature.staff_scorecard', 'true', 'bool', 'Features', 'Staff scorecard', 'On-time %, average days per stage, overdue count', ''],
  ['feature.clients', 'true', 'bool', 'Features', 'Client directory', '', ''],
  ['feature.comments', 'true', 'bool', 'Features', 'Comments on files', '', ''],
  ['feature.fees', 'true', 'bool', 'Features', 'Fees & payments', '', ''],
  ['feature.timeline', 'true', 'bool', 'Features', 'File journey timeline', '', ''],
  ['feature.audit', 'true', 'bool', 'Features', 'Audit log', 'Immutable record of every change', ''],
  ['feature.offline', 'true', 'bool', 'Features', 'Offline mode', 'Queue updates when there is no signal and sync later', ''],
  ['feature.export', 'true', 'bool', 'Features', 'CSV export', '', ''],
  ['feature.search', 'true', 'bool', 'Features', 'Global search', '', ''],
  ['feature.quick_update', 'true', 'bool', 'Features', 'One-tap stage update', '', ''],
  ['feature.nudge', 'true', 'bool', 'Features', 'Nudge staff button', 'Admin can ping a staff member about a specific file', ''],

  ['security.session_days', '30', 'number', 'Security', 'Keep staff signed in for (days)', '', ''],
  ['security.max_pin_attempts', '5', 'number', 'Security', 'Lock account after failed PIN attempts', '', ''],
  ['security.lockout_minutes', '15', 'number', 'Security', 'Lockout duration (minutes)', '', ''],
  ['security.single_device', 'false', 'bool', 'Security', 'One device per staff member', 'Signing in elsewhere ends the earlier session', ''],

  ['_meta.seeded_at', '', 'text', '_hidden', '', '', ''],
  ['_meta.schema_version', '1', 'text', '_hidden', '', '', '']
];
