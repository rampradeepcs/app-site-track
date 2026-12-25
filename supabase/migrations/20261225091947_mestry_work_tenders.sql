-- ============================================================================
-- Mestry work tenders.
--
-- Work let to a labour contractor (a mestry) on a project, the daily labour
-- and out-turn sheet kept against it, and the bills it is paid through.
--
--   work_tenders     the agreement: rate items (₹/m³, ₹/kg…), NMR day wages,
--                    retention % and TDS %
--   tender_day_logs  one mestry's day: heads by category with timings, and
--                    the quantities of rate work measured
--   tender_bills     a payment period, with its figures stored — an approved
--                    bill is a commercial document and must not move when a
--                    day's entry is corrected later
--
-- These are commercial records, so the people who run the company see all
-- of them: admins and managers of the active company (private.is_org_admin),
-- and the platform owner. Two labour accounts get a narrow window:
--
--   the mestry        (work_tenders.mestry_user_id) reads his own tender and
--                     writes his own day sheets while they are a draft or
--                     sent back, and may submit them
--   the site engineer (work_tenders.site_engineer_id) reads that tender's
--                     submitted sheets and may verify or return them
--
-- Neither reads bills, and neither can approve: only an approved sheet can
-- go on a bill. private.tender_day_log_flow enforces the transitions.
--
-- The price lists and the day's lines are jsonb on purpose. They are always
-- read and written whole with their parent, never queried line by line, and
-- a site that invents a new trade should not need a migration.
-- ============================================================================

create table if not exists public.work_tenders (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  project_id      uuid not null references public.projects(id) on delete cascade,
  code            text not null,
  mestry_name     text not null,
  mestry_phone    text,
  mestry_address  text,
  mestry_user_id  uuid references public.users(id) on delete set null,
  site_engineer_id uuid references public.users(id) on delete set null,
  nature_of_work  text not null default '',
  rate_items      jsonb not null default '[]'::jsonb,
  wage_rates      jsonb not null default '[]'::jsonb,
  retention_pct   numeric(5,2) not null default 5  check (retention_pct between 0 and 100),
  tds_pct         numeric(5,2) not null default 1  check (tds_pct between 0 and 100),
  day_hours       numeric(4,2) not null default 8  check (day_hours > 0 and day_hours <= 24),
  start_date      date,
  end_date        date,
  status          text not null default 'active' check (status in ('active','closed')),
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (project_id, code)
);
create index if not exists work_tenders_org_idx     on public.work_tenders (org_id);
create index if not exists work_tenders_project_idx on public.work_tenders (project_id);
create index if not exists work_tenders_mestry_idx  on public.work_tenders (mestry_user_id) where mestry_user_id is not null;
create index if not exists work_tenders_engineer_idx on public.work_tenders (site_engineer_id) where site_engineer_id is not null;

create table if not exists public.tender_day_logs (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  tender_id    uuid not null references public.work_tenders(id) on delete cascade,
  project_id   uuid not null references public.projects(id) on delete cascade,
  log_date     date not null,
  labour       jsonb not null default '[]'::jsonb,
  work         jsonb not null default '[]'::jsonb,
  remarks      text,
  recorded_by  uuid references public.users(id) on delete set null,
  status       text not null default 'approved'
               check (status in ('draft','submitted','verified','approved','returned')),
  submitted_by uuid references public.users(id) on delete set null,
  submitted_at timestamptz,
  verified_by  uuid references public.users(id) on delete set null,
  verified_at  timestamptz,
  approved_by  uuid references public.users(id) on delete set null,
  approved_at  timestamptz,
  returned_by  uuid references public.users(id) on delete set null,
  returned_at  timestamptz,
  return_note  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- One sheet per mestry per day, as on paper.
  unique (tender_id, log_date)
);
create index if not exists tender_day_logs_org_idx    on public.tender_day_logs (org_id);
create index if not exists tender_day_logs_status_idx on public.tender_day_logs (tender_id, status);

create table if not exists public.tender_bills (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  tender_id         uuid not null references public.work_tenders(id) on delete cascade,
  project_id        uuid not null references public.projects(id) on delete cascade,
  number            integer not null check (number > 0),
  period_from       date not null,
  period_to         date not null,
  day_log_ids       uuid[] not null default '{}',
  outturn           numeric(14,2) not null default 0,
  nmr               numeric(14,2) not null default 0,
  retention_pct     numeric(5,2)  not null default 0,
  retention         numeric(14,2) not null default 0,
  advance           numeric(14,2) not null default 0,
  other_deductions  numeric(14,2) not null default 0,
  other_note        text,
  tds_pct           numeric(5,2)  not null default 0,
  tds               numeric(14,2) not null default 0,
  payable           numeric(14,2) not null default 0,
  status            text not null default 'draft' check (status in ('draft','approved','paid')),
  approved_by       uuid references public.users(id) on delete set null,
  approved_at       timestamptz,
  paid_at           timestamptz,
  created_by        uuid references public.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (period_to >= period_from),
  unique (tender_id, number)
);
create index if not exists tender_bills_org_idx    on public.tender_bills (org_id);
create index if not exists tender_bills_tender_idx on public.tender_bills (tender_id);

-- ------------------------------------------------------------------ RLS ----

-- The signed-in person's part in one tender: 'mestry', 'engineer' or null.
-- Security definer so a labour account can resolve it without reading the
-- tender table through its own policies.
create or replace function private.tender_crew_role(p_tender uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when t.mestry_user_id = u.id then 'mestry'
           when t.site_engineer_id = u.id then 'engineer'
         end
    from public.work_tenders t
    join public.users u on u.auth_id = auth.uid() and u.org_id = t.org_id
   where t.id = p_tender
   limit 1
$$;
revoke all on function private.tender_crew_role(uuid) from public, anon;
grant execute on function private.tender_crew_role(uuid) to authenticated;

-- Whether a sheet is already there. The app saves with "insert or update", and
-- Postgres holds such a save to the insert rules first, even when it is about
-- to become an update. Without this the engineer, who may change a sheet but
-- not create one, could never verify it. Security definer because a policy
-- cannot read its own table.
create or replace function private.tender_day_log_exists(p_log uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.tender_day_logs where id = p_log)
$$;
revoke all on function private.tender_day_log_exists(uuid) from public, anon;
grant execute on function private.tender_day_log_exists(uuid) to authenticated;

alter table public.work_tenders    enable row level security;
alter table public.tender_day_logs enable row level security;
alter table public.tender_bills    enable row level security;

drop policy if exists work_tenders_all on public.work_tenders;
create policy work_tenders_all on public.work_tenders
  for all to authenticated
  using ((select private.is_superadmin())
         or (org_id = (select private.auth_org_id()) and (select private.is_org_admin())))
  with check (org_id = (select private.auth_org_id()) and (select private.is_org_admin()));

drop policy if exists work_tenders_crew_read on public.work_tenders;
create policy work_tenders_crew_read on public.work_tenders
  for select to authenticated
  using (org_id = (select private.auth_org_id())
         and private.tender_crew_role(id) is not null);

drop policy if exists tender_day_logs_all on public.tender_day_logs;
create policy tender_day_logs_all on public.tender_day_logs
  for all to authenticated
  using ((select private.is_superadmin())
         or (org_id = (select private.auth_org_id()) and (select private.is_org_admin())))
  with check (org_id = (select private.auth_org_id()) and (select private.is_org_admin()));

-- The mestry sees his drafts; the engineer only what has been submitted.
drop policy if exists tender_day_logs_crew_read on public.tender_day_logs;
create policy tender_day_logs_crew_read on public.tender_day_logs
  for select to authenticated
  using (org_id = (select private.auth_org_id())
         and (private.tender_crew_role(tender_id) = 'mestry'
              or (private.tender_crew_role(tender_id) = 'engineer' and status <> 'draft')));

drop policy if exists tender_day_logs_crew_insert on public.tender_day_logs;
create policy tender_day_logs_crew_insert on public.tender_day_logs
  for insert to authenticated
  with check (org_id = (select private.auth_org_id())
              and ((private.tender_crew_role(tender_id) = 'mestry'
                    and status in ('draft','submitted'))
                   -- Already there: the update policy and the flow trigger decide.
                   or (private.tender_crew_role(tender_id) is not null
                       and private.tender_day_log_exists(id))));

drop policy if exists tender_day_logs_crew_update on public.tender_day_logs;
create policy tender_day_logs_crew_update on public.tender_day_logs
  for update to authenticated
  using (org_id = (select private.auth_org_id())
         and private.tender_crew_role(tender_id) is not null)
  with check (org_id = (select private.auth_org_id())
              and private.tender_crew_role(tender_id) is not null);

drop policy if exists tender_day_logs_crew_delete on public.tender_day_logs;
create policy tender_day_logs_crew_delete on public.tender_day_logs
  for delete to authenticated
  using (org_id = (select private.auth_org_id())
         and private.tender_crew_role(tender_id) = 'mestry'
         and status in ('draft','returned'));

drop policy if exists tender_bills_all on public.tender_bills;
create policy tender_bills_all on public.tender_bills
  for all to authenticated
  using ((select private.is_superadmin())
         or (org_id = (select private.auth_org_id()) and (select private.is_org_admin())))
  with check (org_id = (select private.auth_org_id()) and (select private.is_org_admin()));

-- A day already on an approved or paid bill is closed. The screen locks it;
-- this makes the lock true for any client. Security definer because the mestry
-- and the engineer cannot read bills: as themselves they would never find one.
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
     where b.status <> 'draft'
       and old.id = any (b.day_log_ids)
  ) then
    raise exception 'This day is on an approved bill and can no longer be changed.'
      using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;

drop trigger if exists tender_day_log_unlocked on public.tender_day_logs;
create trigger tender_day_log_unlocked
  before update or delete on public.tender_day_logs
  for each row execute function private.tender_day_log_unlocked();

-- Who may move a sheet where. Managers and the platform owner are not
-- limited here; the mestry and the site engineer are held to their steps.
-- Nor is the server itself: a migration, or a person being deleted, which
-- empties their name on the sheets they signed. Signed-out visitors have no
-- auth.uid() either; row level security turns them away.
create or replace function private.tender_day_log_flow()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_role text;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then
    return new;
  end if;
  if (select private.is_org_admin()) or (select private.is_superadmin()) then
    return new;
  end if;
  v_role := private.tender_crew_role(new.tender_id);

  if tg_op = 'INSERT' then
    -- The insert half of an "insert or update" of a sheet that is already
    -- there. It is judged below, as the update it is about to become.
    if private.tender_day_log_exists(new.id) then
      return new;
    end if;
    if v_role = 'mestry' and new.status in ('draft','submitted')
       and new.verified_by is null and new.approved_by is null then
      return new;
    end if;
  elsif new.tender_id = old.tender_id and new.org_id = old.org_id then
    -- The mestry edits and submits his own sheet until someone has checked it.
    -- Saving progress on one that came back leaves it marked as sent back.
    -- Submitting it again starts the checks over, so an earlier signature may
    -- be cleared here, but never written.
    if v_role = 'mestry'
       and old.status in ('draft','returned')
       and (new.status in ('draft','submitted') or new.status = old.status)
       and (new.verified_by is null or new.verified_by = old.verified_by)
       and (new.approved_by is null or new.approved_by = old.approved_by) then
      return new;
    end if;
    -- The engineer checks what was submitted, and changes nothing he checks.
    if v_role = 'engineer'
       and old.status = 'submitted'
       and new.status in ('verified','returned')
       and new.labour = old.labour
       and new.work = old.work
       and new.log_date = old.log_date
       and new.approved_by is not distinct from old.approved_by then
      return new;
    end if;
  end if;

  raise exception 'You cannot make that change to this day sheet.'
    using errcode = 'insufficient_privilege';
end
$$;

drop trigger if exists tender_day_log_flow on public.tender_day_logs;
create trigger tender_day_log_flow
  before insert or update on public.tender_day_logs
  for each row execute function private.tender_day_log_flow();

grant select, insert, update, delete on public.work_tenders    to authenticated;
grant select, insert, update, delete on public.tender_day_logs to authenticated;
grant select, insert, update, delete on public.tender_bills    to authenticated;
