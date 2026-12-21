# Essence Cleaning Services BMS

Single-admin business management system for Google Form responses, clients, services, jobs, expenses, staff salaries, and profit tracking. Supabase stores manual clients, services, jobs, expenses, and staff records; one Google Form spreadsheet supplies form responses.

## Features

- Password-protected single-admin login for `udehjudith714@gmail.com`, with optional prefilled password
- Obscured password field with show/hide toggle and reset-password flow
- Split laptop login screen with a floating brand logo over the welcome heading
- Centered mobile login layout
- Dashboard with cashflow area chart, job pipeline donut, top-service bars, sparklines, and recent activity
- Clients and services derived from one Google Form sheet, plus manual entry
- Manual fields for full name, address, phone number, cleaning type, and residential/business category
- Jobs with pending, completed, rejected, and paid statuses
- Expenses such as transport, supplies, fuel, and equipment
- Staff records with weekly, monthly, or per-job salary structures and dated payment history
- `essicon.png` used as the default logo and favicon; Settings can upload a replacement

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Move your real credentials into `.env`. Keep `.env.example` as placeholders only.

   Required:

   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_GOOGLE_SHEET_URL`

   Optional:

   - `VITE_ADMIN_PASSWORD` to prefill the login password for quick sign-in
   - `VITE_GOOGLE_API_KEY` for reliable spreadsheet reads
   - `VITE_GOOGLE_RESPONSES_RANGE`, default `Form Responses 1!A:Z`
   - `VITE_GOOGLE_RESPONSES_GID` when using CSV export without an API key
   - `VITE_CURRENCY`, default `NGN`

   Note: anything prefixed with `VITE_` is visible in the browser bundle. Use a dedicated admin password and rotate it in Supabase Auth if needed.

3. Run both SQL migrations in your Supabase SQL editor:

   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_form_responses_and_statuses.sql`

   If the first migration was already run, only the second is needed.

4. In Supabase Authentication, create exactly one user:

   - Email: `udehjudith714@gmail.com`
   - Password: your chosen password

   The app has no sign-up page. The database trigger rejects any other email and any second auth account.

5. Add Supabase redirect URLs for password recovery:

   - `http://localhost:5173/reset-password`
   - your production URL, for example `https://your-domain.com/reset-password`

6. Start the app:

   ```bash
   npm run dev
   ```

## Google Form sheet format

The app reads one response sheet and derives clients, services, and job requests from each row. Google Forms usually names this tab `Form Responses 1`; set `VITE_GOOGLE_RESPONSES_RANGE` if yours is different.

Recommended columns:

| Timestamp | Full Name | Email Address | Phone Number | Address | Cleaning Type | Property Type | Service | Amount | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

Recognised aliases include:

- Name: `Name`, `Client Name`, `Customer Name`
- Phone: `Phone`, `Mobile`, `WhatsApp`
- Cleaning type: `Service Type`, `Type of Cleaning`, `Package`, `Standard or Residential Cleaning`
- Property type: `Business or Residential`, `Residential or Business`, `Home or Office`, `Property`
- Service: `Service Rendered`, `Requested Service`, `Cleaning Service`
- Amount: `Quote`, `Price`, `Cost`, `Fee`, `Total`
- Status: `Job Status`, `Request Status`
- Notes: `Message`, `Details`, `Additional Information`, `Instructions`

For a private sheet, create a Google service account, share the response spreadsheet with its `client_email` as a Viewer, and save the full service account JSON in GitHub Actions as `GOOGLE_SERVICE_ACCOUNT_JSON`. The sync uses this credential before `GOOGLE_API_KEY`.

Without a service account or API key, the sheet must be published/shared for CSV export. An API key does not grant access to a private spreadsheet; use a service account for private customer responses.

Settings shows the detected column headers so you can confirm the mapping.

## Branding

`public/essicon.png` is the default logo and favicon. Open **Settings** to upload a replacement; it updates the sidebar, sign-in page, and favicon in that browser.

## Scripts

```bash
npm run dev
npm run build
npm run typecheck
```
