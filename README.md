# Essence Cleaning Services BMS

Single-admin business management system for Google Form responses, clients, services, jobs, expenses, staff salaries, and profit tracking. Supabase stores manual clients, services, jobs, expenses, and staff records; one Google Form spreadsheet supplies form responses.

## Features

- Password-protected single-admin login for with a blank email field on sign-in
- Obscured password field with show/hide toggle and reset-password flow
- Split laptop login screen with a floating brand logo over the welcome heading
- Centered mobile login layout
- Dashboard with cashflow area chart, job pipeline donut, top-service bars, sparklines, and recent activity
- Google Form response inspection and manual sync from Settings into Clients, Services, and Jobs
- Residential jobs and services use the fixed price list in Settings; office work remains custom quoted
- Jobs support percentage or fixed-amount discounts with automatic final-price calculation
- A client-navigation badge shows the client count from the latest sync until Clients is opened
- Manual fields for full name, address, phone number, cleaning type, and residential/business category
- Jobs with pending, completed, rejected, and paid statuses
- Expenses such as transport, supplies, fuel, and equipment
- Staff records with weekly, monthly, or per-job salary structures and dated payment history
- White standalone Essence mark in the workspace navigation, with no logo upload controls
- Manual client, service, job, and expense records linked to clients where appropriate and arranged by their record dates
- Dark mode can be selected from Settings and is remembered in the browser
- GitHub Actions syncs the form sheet daily at 12:00 PM Africa/Lagos time

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Add your credentials to `.env` for local development and to the Vercel project for deployment. Keep `.env.example` as placeholders only.

   Browser app settings:

   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_CURRENCY`, default `NGN`
   - `VITE_ADMIN_EMAIL`, optional; defaults to the configured administrator account

   The in-app **Check sheet and tabs** and **Sync now** buttons use a Vercel serverless endpoint. Add these server-only environment variables to the Vercel project (do not prefix the service key with `VITE_`):

   - `SUPABASE_URL` (or use the existing `VITE_SUPABASE_URL`)
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GOOGLE_SHEET_URL`
   - `GOOGLE_SERVICE_ACCOUNT_JSON` or `GOOGLE_API_KEY`, depending on sheet access (`GOOGLE_ACCOUNT_SERVICE_JSON` and `GOOGLE_SERVICE_ACCOUNT_JSON_BASE64` are also accepted)
   - `GOOGLE_RESPONSES_RANGE`, default `Form Responses 1!A:Z`
   - `GOOGLE_RESPONSES_GID` for public CSV access without Google API credentials

   Note: anything prefixed with `VITE_` is visible in the browser bundle. Use a dedicated admin password and rotate it in Supabase Auth if needed.

3. Run all SQL migrations in order in your Supabase SQL editor:

   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_form_responses_and_statuses.sql`
   - `supabase/migrations/003_sync_runs_and_job_sheet_id.sql`
   - `supabase/migrations/004_property_sizes.sql`
   - `supabase/migrations/005_job_discounts_and_sync_client_count.sql`
   - `supabase/migrations/006_client_service_expense_links_and_dates.sql`
   - `supabase/migrations/20261226113819_business_settings_pricing.sql`

4. In Supabase Authentication, create exactly one user:

   - Email: your chosen password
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

The app reads the configured response tab and derives clients, services, and job requests from each row. Google Forms usually names this tab `Form Responses 1`; set `GOOGLE_RESPONSES_RANGE` if yours is different.

Recommended columns:

| Timestamp | Full Name | Email Address | Phone Number | Address | Service Required | Property Type | Property Size | Amount | Discount | Status | Additional Services |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

Recognised aliases include:

- Name: `Name`, `Client Name`, `Customer Name`
- Phone: `Phone`, `Mobile`, `WhatsApp`
- Cleaning type and service rendered: `Service Required`, `Service Type`, `Type of Cleaning`, `Package`
- Property type: `Is this booking for a residence or a business`, `Business or Residential`, `Home or Office`, `Property`
- Property size: `Property Size`, `Type of Apartment`, `Number of Bedrooms`, `Business Size`
- Amount: `Quote`, `Price`, `Cost`, `Fee`, `Total`
- Discount: `Discount`, `Discount Amount`, `Discount Percent`
- Status: `Job Status`, `Request Status`
- Job notes and additional work: `Any Additional Services`, `Message`, `Details`, `Instructions`

For a private sheet, create a Google service account, share the response spreadsheet with its `client_email` as a Viewer, and save the full service account JSON in Vercel and GitHub Actions as `GOOGLE_SERVICE_ACCOUNT_JSON`. If multiline JSON does not save cleanly in an environment, use its base64 encoded value as `GOOGLE_SERVICE_ACCOUNT_JSON_BASE64`. The sync uses this credential before `GOOGLE_API_KEY`.

Without a service account or API key, the sheet must be published/shared for CSV export. An API key does not grant access to a private spreadsheet; use a service account for private customer responses.

Settings can inspect the spreadsheet tabs and detected column headers before importing. It reports how many distinct clients and services and how many jobs it will process. GitHub Actions and the website use separate environments: add `GOOGLE_SERVICE_ACCOUNT_JSON` to Vercel Production and share the response spreadsheet with the account as a Viewer. The website reports when it only has public CSV access and cannot list tab names.

## Branding

`public/essence-mark.svg` is the white transparent mark used in the workspace navigation. `public/essicon.png` is the sign-in logo, and `public/favicon.png` is the browser icon supplied for the site.

## Scripts

```bash
npm run dev
npm run build
npm run typecheck
```
