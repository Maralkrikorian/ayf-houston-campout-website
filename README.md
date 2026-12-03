# AYF Camping Registration — Google Sheets edition

This replaces the old MySQL backend with Google Sheets for **camping registrations**. It includes the provided standalone camping HTML page and its styling. The old MySQL-backed bake sale, membership, events, photo and admin APIs are **not included**. Back up the original project and any existing MySQL records before switching.

## Google Sheets setup (one-time)
1. Create a Google Sheet. Rename the first worksheet exactly `Camp Registrations`.
2. In row 1 paste these headings, one per column (A–U):

   Registration ID | Submitted At | Registration Type | Camper Name | Camper Age | Chaperone Name | Email | Phone | Street Address | City | State | ZIP Code | Emergency Name | Emergency Phone | AYF Member | AYF Chapter | Wants Shirt | Shirt Size | Counselor Interest | Notes | Payment Status
3. In [Google Cloud Console](https://console.cloud.google.com/), create/select a project, enable **Google Sheets API**, and create a **service account**. Create a JSON key for it if your organization's security policy permits service account keys.
4. Share the Google Sheet with the service account's `client_email` as **Editor**. Do not make the Sheet public.
5. Put the downloaded key in this project as `service-account.json` (never upload it or commit it to Git).
6. Copy `.env.example` to `.env`; set `GOOGLE_SHEET_ID` to the ID from your Sheet URL (`/spreadsheets/d/THIS_PART/edit`). Keep the tab name matched. Set `GOOGLE_APPLICATION_CREDENTIALS` to the absolute path of the key if relative paths do not work in your environment.
7. Run `npm install` then `npm start`. Visit `http://localhost:3000` (do not open HTML as a file).
8. Submit one test registration and verify it appears in the sheet before sharing the public registration link.

## Notes
- Google credentials remain **on the Node.js server**, never in browser HTML.
- This project removes the original standalone page's **insecure hard-coded admin password** and disables its admin UI. Manage registrations through private Google Sheets sharing.
- Registrations are only confirmed after the Google Sheets API acknowledges an appended row. A network timeout can have an ambiguous outcome; check the sheet before retrying.
- The spreadsheet contains personal and emergency contact details. Share only with authorized AYF organizers, and set an appropriate retention policy.
- Deploy to a host that supports Node.js and protects environment variables. For production, add rate limiting / bot protection, monitoring, and a durable retry/idempotency strategy.
- If you have existing data in MySQL, this package **does not migrate or delete it**. Export it separately before retiring MySQL.
