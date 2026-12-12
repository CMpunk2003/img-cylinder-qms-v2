-- IMG cylinder QMS - piece 1: row level security (Supabase). Staff are identified through staff.user_id = auth.uid().

create function current_staff_role() returns app_role language sql stable security definer set search_path = public as $$
  select role from staff where user_id = auth.uid() and active limit 1
$$;

do $$ declare r text; begin
  foreach r in array array['app_settings','cylinder_types','staff','equipment','cylinders','cylinder_events','fills',
                           'nonconformances','movements','tag_pool','audit_log'] loop
    execute format('alter table %I enable row level security', r);
  end loop;
end $$;

-- everyone with an active staff record can read operational data
do $$ declare r text; begin
  foreach r in array array['app_settings','cylinder_types','staff','equipment','cylinders','cylinder_events','fills',
                           'nonconformances','movements','tag_pool'] loop
    execute format('create policy "%1$s read" on %1$I for select to authenticated using (current_staff_role() is not null)', r);
  end loop;
end $$;

-- staff, supervisors and admins record operations
create policy "cylinders insert"   on cylinders       for insert to authenticated with check (current_staff_role() in ('admin','supervisor','staff'));
create policy "events insert"      on cylinder_events for insert to authenticated with check (current_staff_role() in ('admin','supervisor','staff'));
create policy "fills insert"       on fills           for insert to authenticated with check (current_staff_role() in ('admin','supervisor','staff'));
create policy "movements insert"   on movements       for insert to authenticated with check (current_staff_role() in ('admin','supervisor','staff'));
create policy "nc insert"          on nonconformances for insert to authenticated with check (current_staff_role() in ('admin','supervisor','staff'));

-- supervisors and admins manage nonconformances and cylinder corrections
create policy "nc update"          on nonconformances for update to authenticated
  using (current_staff_role() in ('admin','supervisor')) with check (current_staff_role() in ('admin','supervisor'));
create policy "cylinders update"   on cylinders       for update to authenticated
  using (current_staff_role() in ('admin','supervisor')) with check (current_staff_role() in ('admin','supervisor'));

-- admins manage reference data and people
create policy "types write"        on cylinder_types  for all to authenticated using (current_staff_role() = 'admin') with check (current_staff_role() = 'admin');
create policy "staff write"        on staff           for all to authenticated using (current_staff_role() = 'admin') with check (current_staff_role() = 'admin');
create policy "equipment write"    on equipment       for all to authenticated using (current_staff_role() = 'admin') with check (current_staff_role() = 'admin');
create policy "settings write"     on app_settings    for update to authenticated using (current_staff_role() = 'admin') with check (current_staff_role() = 'admin');
create policy "tag pool write"     on tag_pool        for update to authenticated using (current_staff_role() in ('admin','supervisor')) with check (current_staff_role() in ('admin','supervisor'));

-- the audit log is readable by supervisors and admins only; rows are written by triggers
create policy "audit read"         on audit_log       for select to authenticated using (current_staff_role() in ('admin','supervisor'));

-- no anonymous access at all
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
