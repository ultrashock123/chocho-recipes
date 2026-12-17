-- Rifay Umami: messages to the administrator (Settings → Contact & problems).
-- Run once in Supabase → SQL Editor. The Edge Function "contact" writes here with the service key
-- and also emails each message to the admin (secrets RESEND_API_KEY and ADMIN_EMAIL).
create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete set null,
  user_email  text,
  user_name   text,
  kind        text not null default 'other',
  message     text not null check (char_length(message) between 1 and 5000),
  app_info    text,
  emailed     boolean not null default false,
  status      text not null default 'open' check (status in ('open', 'handled')),
  created_at  timestamptz not null default now()
);
create index if not exists feedback_status_idx on public.feedback (status, created_at desc);
alter table public.feedback enable row level security;
-- no direct access for users: writing goes through the Edge Function, reading through the admin functions below
-- this project does not grant table rights automatically: the Edge Function (service role) needs them explicitly
grant select, insert, update on public.feedback to service_role;

create or replace function public.admin_feedback()
returns table (f_id uuid, f_email text, f_name text, f_kind text, f_message text, f_app text, f_emailed boolean, f_status text, f_created timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid()) then
    raise exception 'not allowed';
  end if;
  return query select id, user_email, user_name, kind, message, app_info, emailed, status, created_at
    from public.feedback order by (status = 'open') desc, created_at desc limit 200;
end $$;

create or replace function public.admin_resolve_feedback(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid()) then
    raise exception 'not allowed';
  end if;
  update public.feedback set status = 'handled' where id = p_id;
end $$;

grant execute on function public.admin_feedback() to authenticated;
grant execute on function public.admin_resolve_feedback(uuid) to authenticated;
notify pgrst, 'reload schema';
