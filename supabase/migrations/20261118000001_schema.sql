-- IMG cylinder QMS - piece 1: schema
-- Tables mirror the Excel QMS workbook (v1.5). All dates use Seychelles local time via local_today().

create type cylinder_status as enum ('in_service','quarantine','out_for_test','condemned');
create type fill_basis      as enum ('pressure','weight');
create type event_type      as enum ('initial_test','pressure_test','visual_inspection','repair','valve_change','re_tag','quarantine','return_to_service','condemned','scrap');
create type event_result    as enum ('pass','fail','na');
create type yes_no_na       as enum ('yes','no','na');
create type movement_kind   as enum ('received','delivered');
create type nc_status       as enum ('open','in_progress','closed');
create type nc_severity     as enum ('minor','major','critical');
create type app_role        as enum ('admin','supervisor','staff','viewer');

-- Tag ID format IMG-NNNNNN-C ; C = (10 - ((3*(d1+d3+d5) + (d2+d4+d6)) mod 10)) mod 10
create function tag_check_digit(six text) returns int language sql immutable as $$
  select (10 - (3*(substr(six,1,1)::int + substr(six,3,1)::int + substr(six,5,1)::int)
                 + (substr(six,2,1)::int + substr(six,4,1)::int + substr(six,6,1)::int)) % 10) % 10
$$;

create function is_valid_tag_id(t text) returns boolean language sql immutable as $$
  select case when t ~ '^IMG-[0-9]{6}-[0-9]$'
              then substr(t,12,1)::int = tag_check_digit(substr(t,5,6))
              else false end
$$;

create function local_today() returns date language sql stable as $$
  select (now() at time zone 'Indian/Mahe')::date
$$;

-- Single-row settings (was the Read Me settings block)
create table app_settings (
  id             boolean primary key default true check (id),
  ref_temp_c     numeric not null default 15,
  warn_days      int     not null default 90 check (warn_days >= 0),
  fill_tolerance numeric not null default 0.02 check (fill_tolerance between 0 and 0.2)
);

-- Reference data (was the Cylinder type sheet). Rows are "Unverified" until source and verifier are filled in.
create table cylinder_types (
  id                        uuid primary key default gen_random_uuid(),
  name                      text not null unique,
  gas                       text not null,
  material                  text,
  iso_standard              text,
  working_pressure_range    text,
  min_working_pressure_bar  numeric not null check (min_working_pressure_bar > 0),
  max_working_pressure_bar  numeric not null,
  min_test_pressure         text,
  test_period_years         int     not null check (test_period_years > 0),
  fill_basis                fill_basis not null,
  min_purity_pct            numeric check (min_purity_pct between 0 and 100),
  source                    text,
  verified_by               text,
  verified_on               date,
  reference_status          text generated always as (
    case when coalesce(source,'') <> '' and coalesce(verified_by,'') <> '' and verified_on is not null
         then 'Verified' else 'Unverified' end) stored,
  created_at                timestamptz not null default now(),
  check (max_working_pressure_bar >= min_working_pressure_bar)
);

-- Personnel (training and gas authorisation)
create table staff (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid unique references auth.users(id) on delete set null,
  staff_code       text not null unique check (staff_code ~ '^[A-Z0-9]{2,8}$'),
  full_name        text not null,
  role             app_role not null default 'staff',
  authorised_gases text[] not null default '{}',
  last_training_on date,
  retrain_months   int check (retrain_months > 0),
  active           boolean not null default true,
  created_at       timestamptz not null default now()
);

create table equipment (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique,
  description        text,
  last_calibrated_on date,
  interval_months    int check (interval_months > 0),
  active             boolean not null default true
);

-- Cylinder register (was the Cylinder log sheet)
create table cylinders (
  id               uuid primary key default gen_random_uuid(),
  tag_id           text not null unique check (is_valid_tag_id(tag_id)),
  type_id          uuid not null references cylinder_types(id),
  water_volume_l   numeric not null check (water_volume_l > 0),
  serial_no        text,
  manufacture_date date check (manufacture_date >= date '1950-01-01'),
  owner            text,
  status           cylinder_status not null default 'in_service',
  tare_weight_kg   numeric check (tare_weight_kg > 0),
  max_net_fill_kg  numeric check (max_net_fill_kg > 0),
  legacy_id        text,
  created_at       timestamptz not null default now(),
  created_by       uuid default auth.uid()
);

-- Append-only history (was Cylinder events). Corrections are new events, never edits.
create table cylinder_events (
  id              uuid primary key default gen_random_uuid(),
  cylinder_id     uuid not null references cylinders(id) on delete restrict,
  event_date      date not null default local_today(),
  event_type      event_type not null,
  result          event_result not null default 'na',
  details         text,
  performed_by    uuid references staff(id),
  certificate_ref text,
  new_tag_id      text check (new_tag_id is null or is_valid_tag_id(new_tag_id)),
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid(),
  check (event_type not in ('initial_test','pressure_test') or result in ('pass','fail')),
  check (event_type <> 're_tag' or new_tag_id is not null)
);

-- Fill log. The check columns are computed by a trigger, so the client cannot set them.
create table fills (
  id                 uuid primary key default gen_random_uuid(),
  cylinder_id        uuid not null references cylinders(id) on delete restrict,
  filled_on          date not null default local_today(),
  ambient_temp_c     numeric check (ambient_temp_c between -20 and 60),
  filler_id          uuid references staff(id),
  checker_id         uuid references staff(id),
  batch_lot          text,
  insp_valve         yes_no_na,
  insp_body          yes_no_na,
  insp_labels        yes_no_na,
  insp_residual      yes_no_na,
  actual_pressure_bar numeric check (actual_pressure_bar > 0),
  gross_weight_kg    numeric check (gross_weight_kg > 0),
  purity_pct         numeric check (purity_pct between 0 and 100),
  equipment_id       uuid references equipment(id),
  -- computed:
  target_pressure_bar numeric,
  content_m3         numeric,
  net_gas_kg         numeric,
  prefill_check      text,
  inspection_result  text,
  pressure_check     text,
  weight_check       text,
  purity_check       text,
  equipment_check    text,
  personnel_check    text,
  release_status     text,
  created_at         timestamptz not null default now(),
  created_by         uuid default auth.uid()
);

create sequence nc_seq;
create table nonconformances (
  id                uuid primary key default gen_random_uuid(),
  nc_no             text not null unique default ('NC-' || lpad(nextval('nc_seq')::text, 3, '0')),
  raised_on         date not null default local_today(),
  source            text not null,
  cylinder_id       uuid references cylinders(id),
  fill_id           uuid references fills(id),
  description       text not null,
  severity          nc_severity not null default 'major',
  immediate_action  text,
  root_cause        text,
  corrective_action text,
  owner_id          uuid references staff(id),
  due_on            date,
  status            nc_status not null default 'open',
  closed_on         date,
  created_at        timestamptz not null default now(),
  created_by        uuid default auth.uid()
);

create table movements (
  id          uuid primary key default gen_random_uuid(),
  cylinder_id uuid not null references cylinders(id) on delete restrict,
  kind        movement_kind not null,
  party       text not null check (length(trim(party)) > 0),
  handled_by  uuid not null references staff(id),
  moved_on    date not null default local_today(),
  note        text,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);

-- Pre-generated tag IDs (match the printed QR sticker sheets)
create table tag_pool (
  tag_id     text primary key check (is_valid_tag_id(tag_id)),
  batch      text,
  printed_on date
);

create table audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      uuid,
  table_name text not null,
  row_id     text,
  action     text not null,
  old_row    jsonb,
  new_row    jsonb
);

create index on cylinder_events (cylinder_id, event_date);
create index on fills (cylinder_id, filled_on desc, created_at desc);
create index on movements (cylinder_id, moved_on desc, created_at desc);
create index on nonconformances (status);
create index on audit_log (table_name, row_id);
