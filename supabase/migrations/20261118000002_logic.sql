-- IMG cylinder QMS - piece 1: business logic (verdicts, computed fill checks, triggers, views, RPCs)

-- ---------- pure helpers (mirrored in src/lib/validation and tested against shared vectors) ----------
create function due_status(p_last date, p_months int, p_today date, p_warn int) returns text
language sql immutable as $$
  select case
    when p_last is null or p_months is null then 'No date'
    when (p_last + make_interval(months => p_months))::date < p_today then 'Overdue'
    when (p_last + make_interval(months => p_months))::date - p_today <= p_warn then 'Due soon'
    else 'OK' end
$$;

create function test_status(p_next date, p_today date, p_warn int) returns text
language sql immutable as $$
  select case
    when p_next is null then 'No test date'
    when p_next < p_today then 'Overdue'
    when p_next - p_today <= p_warn then 'Due soon'
    else 'OK' end
$$;

create function prefill_verdict(p_status cylinder_status, p_next_due date, p_on date, p_warn int) returns text
language sql immutable as $$
  select case
    when p_status in ('quarantine','out_for_test','condemned') then 'STOP - status: ' || replace(p_status::text, '_', ' ')
    when p_next_due is not null and p_next_due < p_on then 'STOP - pressure test overdue'
    when p_next_due is null then 'CHECK - no test or manufacture date'
    when p_next_due - p_on <= p_warn then 'OK - test due within ' || p_warn || ' days'
    else 'OK' end
$$;

-- ---------- views ----------
create view staff_v with (security_invoker = true) as
select s.*,
       (s.last_training_on + make_interval(months => s.retrain_months))::date as training_due,
       due_status(s.last_training_on, s.retrain_months, local_today(), (select warn_days from app_settings)) as training_status
from staff s;

create view equipment_v with (security_invoker = true) as
select e.*,
       (e.last_calibrated_on + make_interval(months => e.interval_months))::date as calibration_due,
       due_status(e.last_calibrated_on, e.interval_months, local_today(), (select warn_days from app_settings)) as calibration_status
from equipment e;

create view cylinder_status_v with (security_invoker = true) as
select c.id, c.tag_id, c.type_id, t.name as type_name, t.gas, t.fill_basis,
       t.min_working_pressure_bar, t.max_working_pressure_bar, t.test_period_years,
       c.water_volume_l, c.status, c.tare_weight_kg, c.max_net_fill_kg, c.owner, c.serial_no, c.manufacture_date,
       lt.last_test_on,
       (coalesce(lt.last_test_on, c.manufacture_date) + make_interval(years => t.test_period_years))::date as next_test_due,
       test_status((coalesce(lt.last_test_on, c.manufacture_date) + make_interval(years => t.test_period_years))::date,
                   local_today(), s.warn_days) as test_status,
       case when loc.kind is null then 'In plant'
            when loc.kind = 'delivered' then 'At ' || loc.party || ' since ' || loc.moved_on
            else 'Received from ' || loc.party || ' on ' || loc.moved_on end as location
from cylinders c
join cylinder_types t on t.id = c.type_id
cross join app_settings s
left join lateral (
  select max(e.event_date) as last_test_on from cylinder_events e
  where e.cylinder_id = c.id and e.event_type in ('initial_test','pressure_test') and e.result = 'pass') lt on true
left join lateral (
  select m.kind, m.party, m.moved_on from movements m
  where m.cylinder_id = c.id order by m.moved_on desc, m.created_at desc limit 1) loc on true;

create view tag_pool_v with (security_invoker = true) as
select p.*, (c.id is not null) as assigned from tag_pool p left join cylinders c on c.tag_id = p.tag_id;

-- ---------- fills: computed checks ----------
create function fills_compute() returns trigger language plpgsql security definer set search_path = public as $$
declare
  c record; t cylinder_types; s app_settings; f record; k record; e record;
  d date; ref numeric; tk numeric; maxc numeric;
begin
  select * into s from app_settings;
  select * into c from cylinder_status_v where id = new.cylinder_id;
  if not found then raise exception 'Unknown cylinder'; end if;
  select * into t from cylinder_types where id = c.type_id;
  d := coalesce(new.filled_on, local_today());
  new.filled_on := d;
  ref := s.ref_temp_c + 273.15;

  new.prefill_check := prefill_verdict(c.status, c.next_test_due, d, s.warn_days);

  new.inspection_result := case
    when 'no' in (new.insp_valve, new.insp_body, new.insp_labels, new.insp_residual) then 'REJECT'
    when new.insp_valve is null or new.insp_body is null or new.insp_labels is null or new.insp_residual is null then 'Incomplete'
    else 'Pass' end;

  if t.fill_basis = 'pressure' then
    if new.ambient_temp_c is not null then
      tk := t.min_working_pressure_bar * (new.ambient_temp_c + 273.15) / ref;
      new.target_pressure_bar := round(tk, 2);
      new.content_m3 := round(c.water_volume_l * t.min_working_pressure_bar / 1000, 3);
    end if;
    if new.actual_pressure_bar is not null and tk is not null then
      maxc := t.max_working_pressure_bar * (new.ambient_temp_c + 273.15) / ref;
      new.pressure_check := case
        when new.actual_pressure_bar > maxc then 'FAIL - above max'
        when abs(new.actual_pressure_bar - tk) / tk <= s.fill_tolerance then 'Pass'
        else 'FAIL - off target' end;
    end if;
  else
    if new.gross_weight_kg is not null and c.tare_weight_kg is not null then
      new.net_gas_kg := round(new.gross_weight_kg - c.tare_weight_kg, 2);
      if c.max_net_fill_kg is not null then
        new.weight_check := case when new.net_gas_kg <= c.max_net_fill_kg then 'Pass' else 'FAIL - over limit' end;
      end if;
    end if;
  end if;

  if new.purity_pct is not null and t.min_purity_pct is not null then
    new.purity_check := case when new.purity_pct >= t.min_purity_pct then 'Pass' else 'FAIL' end;
  end if;

  if new.equipment_id is not null then
    select * into e from equipment_v where id = new.equipment_id;
    new.equipment_check := case
      when not found then 'ID not found'
      else case due_status(e.last_calibrated_on, e.interval_months, d, s.warn_days)
             when 'Overdue' then 'Overdue' when 'Due soon' then 'Due soon' when 'No date' then 'No calibration date' else 'OK' end
    end;
  end if;

  if new.filler_id is not null then
    select * into f from staff_v where id = new.filler_id;
    if not found or not f.active then new.personnel_check := 'Not in personnel list';
    elsif due_status(f.last_training_on, f.retrain_months, d, s.warn_days) = 'Overdue' then new.personnel_check := 'Training overdue';
    elsif due_status(f.last_training_on, f.retrain_months, d, s.warn_days) = 'No date' then new.personnel_check := 'No training record';
    elsif not exists (select 1 from unnest(f.authorised_gases) g where lower(g) = lower(t.gas)) then new.personnel_check := 'Not authorised for ' || t.gas;
    elsif new.checker_id is not distinct from new.filler_id then new.personnel_check := 'Checker same as filler';
    elsif new.checker_id is not null then
      select * into k from staff_v where id = new.checker_id;
      if not found or not k.active then new.personnel_check := 'Checker not in personnel list';
      elsif due_status(k.last_training_on, k.retrain_months, d, s.warn_days) = 'Overdue' then new.personnel_check := 'Checker training overdue';
      elsif due_status(k.last_training_on, k.retrain_months, d, s.warn_days) = 'No date' then new.personnel_check := 'Checker has no training record';
      else new.personnel_check := 'OK'; end if;
    else new.personnel_check := 'OK'; end if;
  end if;

  new.release_status := case
    when new.prefill_check like 'STOP%' or new.inspection_result = 'REJECT' or coalesce(new.pressure_check,'') like 'FAIL%'
      or coalesce(new.weight_check,'') like 'FAIL%' or new.purity_check = 'FAIL'
      or new.equipment_check in ('Overdue','ID not found')
      or (new.personnel_check is not null and new.personnel_check <> 'OK') then 'HOLD'
    when new.prefill_check like 'CHECK%' or new.inspection_result <> 'Pass'
      or (new.actual_pressure_bar is null and new.gross_weight_kg is null)
      or new.checker_id is null or new.filler_id is null then 'Pending'
    else 'RELEASE OK' end;
  return new;
end $$;

create trigger fills_compute_bi before insert on fills for each row execute function fills_compute();

create function fills_raise_nc() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.release_status = 'HOLD' then
    insert into nonconformances (source, cylinder_id, fill_id, description, severity)
    values ('Fill HOLD', new.cylinder_id, new.id,
      case
        when new.prefill_check like 'STOP%' then new.prefill_check
        when new.inspection_result = 'REJECT' then 'Pre-fill inspection failed'
        when coalesce(new.pressure_check,'') like 'FAIL%' then 'Pressure check: ' || new.pressure_check
        when coalesce(new.weight_check,'') like 'FAIL%' then 'Weight check: ' || new.weight_check
        when new.purity_check = 'FAIL' then 'Purity check failed'
        when new.equipment_check in ('Overdue','ID not found') then 'Equipment calibration: ' || new.equipment_check
        else 'Personnel check: ' || new.personnel_check end,
      'major');
  end if;
  return null;
end $$;
create trigger fills_raise_nc_ai after insert on fills for each row execute function fills_raise_nc();

-- ---------- events: guard and apply ----------
create function events_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare st cylinder_status;
begin
  select status into st from cylinders where id = new.cylinder_id;
  if st = 'condemned' then raise exception 'Cylinder is condemned: no further events can be logged'; end if;
  return new;
end $$;
create trigger events_guard_bi before insert on cylinder_events for each row execute function events_guard();

create function events_apply() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.event_type = 'pressure_test' and new.result = 'fail') or new.event_type = 'quarantine' then
    update cylinders set status = 'quarantine' where id = new.cylinder_id;
  elsif new.event_type = 'return_to_service' then
    update cylinders set status = 'in_service' where id = new.cylinder_id;
  elsif new.event_type in ('condemned','scrap') then
    update cylinders set status = 'condemned' where id = new.cylinder_id;
  elsif new.event_type = 're_tag' then
    update cylinders set legacy_id = coalesce(legacy_id, tag_id), tag_id = new.new_tag_id where id = new.cylinder_id;
  end if;
  if new.event_type = 'pressure_test' and new.result = 'fail' then
    insert into nonconformances (source, cylinder_id, description, severity)
    values ('Inspection', new.cylinder_id, 'Pressure test failed' || coalesce(': ' || new.details, ''), 'major');
  end if;
  return null;
end $$;
create trigger events_apply_ai after insert on cylinder_events for each row execute function events_apply();

-- ---------- nonconformance closure date ----------
create function nc_closure() returns trigger language plpgsql as $$
begin
  if new.status = 'closed' and new.closed_on is null then new.closed_on := local_today();
  elsif new.status <> 'closed' then new.closed_on := null; end if;
  return new;
end $$;
create trigger nc_closure_biu before insert or update on nonconformances for each row execute function nc_closure();

-- ---------- append-only records and audit trail ----------
create function forbid_change() returns trigger language plpgsql as $$
begin raise exception '% records cannot be changed or deleted. Log a correcting record instead.', tg_table_name; end $$;
create trigger fills_immutable    before update or delete on fills           for each row execute function forbid_change();
create trigger events_immutable   before update or delete on cylinder_events for each row execute function forbid_change();
create trigger movements_immutable before update or delete on movements      for each row execute function forbid_change();
create trigger audit_immutable    before update or delete on audit_log       for each row execute function forbid_change();

create function audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (actor, table_name, row_id, action, old_row, new_row)
  values (auth.uid(), tg_table_name,
          coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id'), tg_op,
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return null;
end $$;
create trigger audit_cylinders  after insert or update or delete on cylinders          for each row execute function audit();
create trigger audit_types      after insert or update or delete on cylinder_types     for each row execute function audit();
create trigger audit_staff      after insert or update or delete on staff              for each row execute function audit();
create trigger audit_equipment  after insert or update or delete on equipment          for each row execute function audit();
create trigger audit_settings   after insert or update or delete on app_settings       for each row execute function audit();
create trigger audit_fills      after insert on fills                                  for each row execute function audit();
create trigger audit_events     after insert on cylinder_events                        for each row execute function audit();
create trigger audit_movements  after insert on movements                             for each row execute function audit();
create trigger audit_ncs        after insert or update or delete on nonconformances    for each row execute function audit();

-- ---------- RPCs used by the app ----------
-- Scan check: one call returns everything the scan screen needs.
create function check_cylinder(p_tag text, p_on date default null) returns jsonb
language plpgsql stable as $$
declare t text := upper(trim(p_tag)); v record; d date := coalesce(p_on, local_today()); w int; verdict text;
begin
  if not is_valid_tag_id(t) then
    return jsonb_build_object('tag_id', t, 'found', false, 'valid_format', false, 'level', 'stop',
                              'verdict', 'STOP - not a valid tag ID (format or check digit)');
  end if;
  select * into v from cylinder_status_v where tag_id = t;
  if not found then
    return jsonb_build_object('tag_id', t, 'found', false, 'valid_format', true, 'level', 'stop',
                              'verdict', 'STOP - ID not in register');
  end if;
  select warn_days into w from app_settings;
  verdict := prefill_verdict(v.status, v.next_test_due, d, w);
  return jsonb_build_object('tag_id', t, 'found', true, 'valid_format', true,
    'level', case when verdict like 'STOP%' then 'stop' when verdict like 'CHECK%' then 'check' else 'ok' end,
    'verdict', verdict, 'cylinder', to_jsonb(v));
end $$;

-- Registration: one transaction, all validation in one place.
create function register_cylinder(
  p_tag text, p_type uuid, p_volume numeric, p_serial text, p_mfg date, p_last_test date,
  p_owner text, p_tare numeric default null, p_max_net numeric default null) returns uuid
language plpgsql as $$
declare t text := upper(trim(p_tag)); id uuid;
begin
  if not is_valid_tag_id(t) then raise exception 'Not a valid tag ID: the format or check digit is wrong'; end if;
  if exists (select 1 from cylinders where tag_id = t) then raise exception 'This tag ID is already registered'; end if;
  if not exists (select 1 from cylinder_types where cylinder_types.id = p_type) then raise exception 'Choose a cylinder type'; end if;
  if p_volume is null or p_volume <= 0 then raise exception 'Enter the water volume in litres'; end if;
  if p_mfg is null and p_last_test is null then raise exception 'Enter the manufacture date or the last test date'; end if;
  insert into cylinders (tag_id, type_id, water_volume_l, serial_no, manufacture_date, owner, tare_weight_kg, max_net_fill_kg)
  values (t, p_type, p_volume, nullif(trim(p_serial), ''), p_mfg, nullif(trim(p_owner), ''), p_tare, p_max_net)
  returning cylinders.id into id;
  if p_last_test is not null then
    insert into cylinder_events (cylinder_id, event_date, event_type, result, details)
    values (id, p_last_test, 'pressure_test', 'pass', 'Recorded at registration');
  end if;
  return id;
end $$;

-- ---------- needs-action list ----------
create view actions_v with (security_invoker = true) as
select 'Condemned' as severity, 'cylinder' as kind, v.tag_id, 'Scrap it and keep the certificate' as detail from cylinder_status_v v where v.status = 'condemned'
union all
select 'Not in service', 'cylinder', v.tag_id, replace(v.status::text, '_', ' ') || ': decide test, repair or scrap' from cylinder_status_v v where v.status in ('quarantine','out_for_test')
union all
select 'Overdue', 'cylinder', v.tag_id, 'Pressure test overdue since ' || v.next_test_due from cylinder_status_v v where v.test_status = 'Overdue' and v.status <> 'condemned'
union all
select 'Due soon', 'cylinder', v.tag_id, 'Pressure test due ' || v.next_test_due from cylinder_status_v v where v.test_status = 'Due soon' and v.status <> 'condemned'
union all
select 'Data missing', 'cylinder', v.tag_id, 'No test or manufacture date recorded' from cylinder_status_v v where v.test_status = 'No test date'
union all
select 'Check', 'cylinder', v.tag_id, 'Delivered to ' || substr(split_part(v.location, ' since ', 1), 4) || ' with no released fill on record'
from cylinder_status_v v
left join lateral (select f.release_status from fills f where f.cylinder_id = v.id order by f.filled_on desc, f.created_at desc limit 1) lf on true
where v.location like 'At %' and coalesce(lf.release_status, '') <> 'RELEASE OK'
union all
select 'Open NC', 'nonconformance', cy.tag_id, n.nc_no || ': ' || n.description
from nonconformances n left join cylinders cy on cy.id = n.cylinder_id where n.status <> 'closed'
union all
select 'Calibration', 'equipment', e.code, e.code || ' calibration overdue' from equipment_v e where e.active and e.calibration_status = 'Overdue'
union all
select 'Training', 'staff', s.staff_code, s.staff_code || ' (' || s.full_name || ') training overdue' from staff_v s where s.active and s.training_status = 'Overdue';
