# IMG Cylinder QMS

A mobile-first progressive web app (Next.js + Supabase) for scanning, checking and recording gas cylinders.
It turns the Excel QMS workbook (v1.5) and the HTML prototype into a real database-backed app.

## Status: built piece by piece

| # | Piece | Status |
|---|-------|--------|
| 1 | Database: tables, validation rules, triggers, row level security, seed data, tests | Done and tested |
| 2 | App shell, sign-in, PWA, scan and check screen (scanner, keyboard and camera) | Done (builds, typechecks) |
| 3 | Fill record with personnel, equipment and weight checks | Next |
| 4 | Register cylinder, receive / deliver, events, nonconformances | Planned |
| 5 | Needs-action list, dashboard, CSV export, sticker label printing | Planned |
| 6 | Offline queue, Excel import, hardening, deployment guide | Planned |

## What is tested and what is not

Tested (run `npm test`, 49 tests):
- All three SQL migrations and the seed apply cleanly on a real Postgres engine (PGlite, in memory).
- Tag ID check digit: all 500 seeded tags valid; no single-digit typo of any tag is accepted.
- Shared test vectors prove the TypeScript rules and the SQL rules give the same answers (verdicts, due dates, month arithmetic).
- Registration rules, scan check, events changing status, computed fill checks (personnel, equipment, pressure, weight, purity, inspection), automatic nonconformances, append-only records, audit trail, movements, needs-action view, and row level security by role.
- I also broke two rules on purpose to confirm the tests fail when they should.

Not tested (needs your Supabase project, a phone and real hardware):
- A live Supabase connection, Supabase Auth, and the generated API.
- Camera scanning, a real barcode scanner, and installing the PWA on a phone.
- Anything about performance under real use.

The reference data (pressures, test intervals, ISO standards) came from the original workbook. It is **unverified**:
each cylinder type shows `reference_status = 'Unverified'` until `source`, `verified_by` and `verified_on` are filled in.
This system has not been validated for production use.

## Quick start

1. Create a free project at supabase.com. Choose the nearest available region.
2. In the Supabase dashboard open **SQL Editor** and run, in order:
   `supabase/migrations/20261118000001_schema.sql`, `..._logic.sql`, `..._rls.sql`, then `supabase/seed.sql`.
   (Or use the Supabase CLI: `supabase link` then `supabase db push`, and run the seed.)
3. In **Authentication > Users**, add your first user (email and password).
4. Make that user the first administrator (SQL Editor):
   ```sql
   insert into staff (user_id, staff_code, full_name, role, authorised_gases, last_training_on, retrain_months)
   select id, 'ADM1', 'Your Name', 'admin', array['Nitrogen','Oxygen','Acetylene'], current_date, 12
   from auth.users where email = 'you@example.com';
   ```
5. Copy `.env.example` to `.env.local` and fill in the project URL and anon key (Project Settings > API).
   Never put the `service_role` key in the app or in a public repository.
6. `npm install` then `npm run dev`, open http://localhost:3000, sign in, scan `IMG-415450-3` (it will say not registered until piece 4).

Every other person: add them in Authentication, then add a `staff` row linking `user_id`.
Roles: `admin` (everything), `supervisor` (records plus closing nonconformances), `staff` (records), `viewer` (read only).

## Barcode scanners

Use a USB or Bluetooth 2D scanner in **keyboard mode** (the default), set to send Enter after each scan.
The scan field is always focused, and the app also catches scans typed while no field is focused.
A phone camera also works over HTTPS (BarcodeDetector where available, ZXing elsewhere).
Stickers: the printable label sheets contain exactly the 500 tag IDs seeded into `tag_pool`.

## Where the rules live

- **The database is the authority.** Fill checks (`fills_compute`), status changes (`events_apply`), automatic nonconformances,
  append-only records, the audit trail and permissions are enforced in Postgres, so they apply to every client, not just this app.
  The client cannot set a fill verdict.
- `src/lib/validation` mirrors the pure rules (tag ID, dates, scan verdict) for instant on-device feedback and offline use.
  `tests/vectors.json` is run against both implementations, so they cannot drift apart unnoticed.
- All dates use Seychelles time (`local_today()`), not the server's UTC date.

## Supabase free tier: what to know (check supabase.com/pricing for current limits)

At the time of writing the free plan gives about 500 MB of database, 50,000 monthly active users and 1 GB of file storage, and
**pauses a project after about a week without activity**. It does not include automatic backups.
For a pilot that is workable, but for a quality system:
- Take your own backups (for example `supabase db dump` weekly) and keep them somewhere safe.
- Use the app at least weekly, or expect a paused project that needs restarting.
- Plan a paid plan before IMG depends on it. Check the hosting provider's free-plan terms for commercial use too.

## Scripts

`npm run dev` · `npm run build` · `npm run typecheck` · `npm test`
