-- Local dev seed — mirrors apps/web/src/db/seed.ts
-- Safe to re-run (all upserts via ON CONFLICT).

-- ─── Canonical org ────────────────────────────────────────────────────────────
INSERT INTO app_org (id, legal_name, trade_name, cin, pan, gstin, config, created_at, updated_at)
VALUES (
  '4f62ee3f-3726-4392-bb05-f2c40a4871b8',
  'Rapid Circuitry Private Limited', 
  'RAPID CIRCUITRY', 
  '',
  '',  
  '',
  $cfg${
    "legalEntity": {
      "name": "Rapid Circuitry Private Limited",
      "tradeName": "RAPID CIRCUITRY",
      "type": "Private Limited",
      "cin": "",
      "incorporationState": "Karnataka",
      "incorporationYear": 2020,
      "pan": ""
    },
    "registeredAddress": {
      "line1": "",
      "city": "Bengaluru",
      "state": "Karnataka",
      "stateCode": "29",
      "country": "India",
      "pincode": ""
    },
    "gst": {
      "gstin": "",
      "registrationState": "Karnataka",
      "stateCode": "29",
      "registrationType": "Regular",
      "compositionScheme": false,
      "lutRequired": false,
      "lutArn": null,
      "lutValidFrom": null,
      "lutValidTo": null,
      "eInvoiceApplicable": false,
      "irpProvider": "NIC",
      "ewayBillEnabled": false,
      "tdsApplicable": false
    },
    "contact": {
      "phone": "",
      "primaryEmail": "accounts@rapidcircuitry.com",
      "ceoEmail": "aditya@rapidcircuitry.com",
      "website": "https://rapidcircuitry.com"
    },
    "banking": {
      "primary": {
        "accountName": "Rapid Circuitry Private Limited",
        "bankName": "",
        "accountNumber": "",
        "ifsc": "",
        "accountType": "Current"
      }
    },
    "branding": {
      "logoFile": "/logo.png",
      "wordmarkText": "RAPID CIRCUITRY",
      "subtitleText": "Electronics & Engineering",
      "primaryColor": "#0f172a",
      "secondaryColor": "#3b82f6",
      "fontFamily": "Inter"
    },
    "fiscalPolicy": {
      "fyStart": "04-01",
      "fyEnd": "03-31",
      "currentFy": "2025-26",
      "currency": "INR",
      "currencySymbol": "INR",
      "amountInWords": "Rupees",
      "decimalPlaces": 2,
      "exportCurrencies": ["USD", "EUR"],
      "fxRateSource": "RBI"
    },
    "documentSeries": {
      "invoice":  { "prefix": "RC-INV-", "current": "RC-INV-0001", "nextSeq": 1, "padding": 4 },
      "proforma": { "prefix": "RC-PRF-", "current": "RC-PRF-0001", "nextSeq": 1, "padding": 4 },
      "quotation": { "prefix": "RC-QT-",  "current": "RC-QT-0001",  "nextSeq": 1, "padding": 4 }
    },
    "defaults": {
      "sacCode": "998314",
      "hsnCodes": {},
      "gstRates": { "standard": 18, "reduced": 12, "low": 5, "zero": 0 },
      "paymentTermsDays": 30,
      "proformaValidityDays": 15,
      "quotationValidityDays": 30
    },
    "businessUnits": [
      { "code": "RC", "name": "Rapid Circuitry", "type": "services", "revenueRecognition": "completion" }
    ]
  }$cfg$::jsonb,
  now(),
  now()
)
ON CONFLICT (id) DO UPDATE SET
  legal_name = EXCLUDED.legal_name,
  trade_name = EXCLUDED.trade_name,
  config     = EXCLUDED.config,
  updated_at = now();

-- ─── Role accounts ────────────────────────────────────────────────────────────
-- OTP codes go to anshkumar6400@gmail.com (plus-aliases all land in one inbox).
INSERT INTO "user" (id, name, email, "emailVerified", role, org_id, is_active, created_at)
VALUES
  (gen_random_uuid()::text, 'Aditya (CEO)',     'anshkumar6400+ceo@gmail.com',       now(), 'ceo',        '4f62ee3f-3726-4392-bb05-f2c40a4871b8', true, now()),
  (gen_random_uuid()::text, 'Accounts Team',    'anshkumar6400+accounts@gmail.com',  now(), 'accountant', '4f62ee3f-3726-4392-bb05-f2c40a4871b8', true, now()),
  (gen_random_uuid()::text, 'Engineering Team', 'anshkumar6400+engineer@gmail.com',  now(), 'engineer',   '4f62ee3f-3726-4392-bb05-f2c40a4871b8', true, now()),
  (gen_random_uuid()::text, 'Sales Team',       'anshkumar6400+sales@gmail.com',     now(), 'sales',      '4f62ee3f-3726-4392-bb05-f2c40a4871b8', true, now()),
  (gen_random_uuid()::text, 'Vendor Portal',    'anshkumar6400+vendor@gmail.com',    now(), 'vendor',     '4f62ee3f-3726-4392-bb05-f2c40a4871b8', true, now()),
  (gen_random_uuid()::text, 'Ansh Kumar',       'anshkumar6400@gmail.com',           now(), 'client',     '4f62ee3f-3726-4392-bb05-f2c40a4871b8', true, now())
ON CONFLICT (email) DO UPDATE SET
  name     = EXCLUDED.name,
  role     = EXCLUDED.role,
  org_id   = EXCLUDED.org_id,
  is_active = EXCLUDED.is_active;

-- ─── Demo organization + primary contact ─────────────────────────────────────
WITH new_org AS (
  INSERT INTO app_organization (org_id, legal_name, trade_name, is_customer, place_of_supply_state_code, billing_address, created_at, updated_at)
  SELECT
    '4f62ee3f-3726-4392-bb05-f2c40a4871b8',
    'Ansh Kumar Enterprises',
    'Ansh Kumar',
    true,
    '36',
    '{"line1":"Demo Address","city":"Hyderabad","state":"Telangana","stateCode":"36","pincode":"500001","country":"India"}'::jsonb,
    now(),
    now()
  WHERE NOT EXISTS (
    SELECT 1 FROM app_contact WHERE email = 'anshkumar6400@gmail.com'
  )
  RETURNING id
)
INSERT INTO app_contact (org_id, organization_id, name, email, is_primary, created_at, updated_at)
SELECT
  '4f62ee3f-3726-4392-bb05-f2c40a4871b8',
  new_org.id,
  'Ansh Kumar',
  'anshkumar6400@gmail.com',
  true,
  now(),
  now()
FROM new_org;
