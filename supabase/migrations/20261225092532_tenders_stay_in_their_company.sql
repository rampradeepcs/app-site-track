-- ============================================================================
-- Work tenders stay inside their own company.
--
-- One person can work for a company and run another. With hand-made requests
-- (the app itself never sends them) such a person could file rows under their
-- own company that point at the other company's tender or project. They could
-- read and change nothing there, but the stray rows got in the way: a sheet
-- took that day, a tender took that code, and a bill locked a sheet it named.
--
-- So a sheet and a bill now belong to the same company as their tender, a
-- tender is let on one of the company's own projects, and a sheet is locked
-- only by a bill of its own tender. The app has always worked this way.
-- ============================================================================

alter table public.work_tenders
  add constraint work_tenders_id_org_key unique (id, org_id);

alter table public.tender_day_logs
  drop constraint tender_day_logs_tender_id_fkey,
  add constraint tender_day_logs_tender_fkey
    foreign key (tender_id, org_id)
    references public.work_tenders (id, org_id) on delete cascade;

alter table public.tender_bills
  drop constraint tender_bills_tender_id_fkey,
  add constraint tender_bills_tender_fkey
    foreign key (tender_id, org_id)
    references public.work_tenders (id, org_id) on delete cascade;

-- The lookup runs as the manager, who sees all of his own company's projects
-- and nobody else's (projects_read).
drop policy if exists work_tenders_all on public.work_tenders;
create policy work_tenders_all on public.work_tenders
  for all to authenticated
  using ((select private.is_superadmin())
         or (org_id = (select private.auth_org_id()) and (select private.is_org_admin())))
  with check (org_id = (select private.auth_org_id()) and (select private.is_org_admin())
              and exists (select 1 from public.projects p
                           where p.id = work_tenders.project_id
                             and p.org_id = work_tenders.org_id));

-- As before, but only a bill of the sheet's own tender can lock it. This runs
-- with the owner's rights, so it would otherwise find every company's bills.
create or replace function private.tender_day_log_unlocked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Deleting a person empties their name on the sheets they signed (the
  -- foreign keys do it, inside their own trigger). The day does not change, so
  -- a bill must not stand in the way of removing someone.
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then
    return new;
  end if;
  if exists (
    select 1 from public.tender_bills b
     where b.tender_id = old.tender_id
       and b.status <> 'draft'
       and old.id = any (b.day_log_ids)
  ) then
    raise exception 'This day is on an approved bill and can no longer be changed.'
      using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
