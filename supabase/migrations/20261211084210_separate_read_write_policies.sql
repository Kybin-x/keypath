-- Avoid evaluating duplicate read policies from FOR ALL write rules.
-- Read rules already include every permitted writer; retain write predicates verbatim.
do $$
declare policy_row record;
begin
 for policy_row in select * from pg_policies where schemaname='public' and cmd='ALL'
  and tablename in ('classes','texts','tasks','task_students','words','checkins','achievements','app_config','task_live_progress') loop
  execute format('drop policy %I on public.%I',policy_row.policyname,policy_row.tablename);
  execute format('create policy %I on public.%I for insert to anon,authenticated with check (%s)',
   policy_row.policyname||'_insert',policy_row.tablename,coalesce(policy_row.with_check,policy_row.qual));
  execute format('create policy %I on public.%I for update to anon,authenticated using (%s) with check (%s)',
   policy_row.policyname||'_update',policy_row.tablename,policy_row.qual,coalesce(policy_row.with_check,policy_row.qual));
  execute format('create policy %I on public.%I for delete to anon,authenticated using (%s)',
   policy_row.policyname||'_delete',policy_row.tablename,policy_row.qual);
 end loop;
end $$;
