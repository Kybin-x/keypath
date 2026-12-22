-- Server clock and server-registered attempts. Only an existing attempt may finish in transit.
create table keypath_private.task_attempts (
 id uuid primary key, student_id uuid not null references public.users on delete cascade,
 task_id uuid not null references public.tasks on delete cascade, started_at timestamptz not null,
 stopped_at timestamptz
);
revoke all on keypath_private.task_attempts from public,anon,authenticated;
create index task_attempts_by_task on keypath_private.task_attempts(task_id,student_id);
create function public.fn_task_now() returns timestamptz language sql stable security invoker set search_path='' as $$select statement_timestamp()$$;

create function keypath_private.task_window(p_task_id uuid,p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t public.tasks%rowtype; uid uuid:=keypath_private.actor(); ts timestamptz:=statement_timestamp(); available boolean;
begin
 if uid is null or keypath_private.role()<>'student' or not keypath_private.assigned(p_task_id) then raise exception '任务未指派或已撤回'; end if;
 select * into strict t from public.tasks where id=p_task_id;
 available:=t.status='open' and t.start_at<=ts and ts<t.deadline;
 if p_attempt_id is not null and available then
  if not t.allow_retry and exists(select 1 from public.task_records where task_id=t.id and student_id=uid) then raise exception '该任务不允许重复提交'; end if;
  insert into keypath_private.task_attempts(id,student_id,task_id,started_at) values(p_attempt_id,uid,t.id,ts);
 end if;
 return jsonb_build_object('task',to_jsonb(t),'now',ts,'available',available);
end $$;
create function public.fn_task_window(p_task_id uuid,p_attempt_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$
 select keypath_private.task_window(p_task_id,p_attempt_id)
$$;
create function keypath_private.stop_attempts() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='open' and new.status<>'open' then
  update keypath_private.task_attempts set stopped_at=statement_timestamp() where task_id=new.id and stopped_at is null;
 end if;
 return new;
end $$;
create trigger stop_attempts after update of status on public.tasks for each row execute function keypath_private.stop_attempts();
create function keypath_private.task_accepts(tid uuid,attempt uuid default null) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.tasks t where t.id=tid and t.start_at<=statement_timestamp() and (
 (t.status='open' and statement_timestamp()<t.deadline)
 or (t.status in ('open','closed') and exists(
 select 1 from keypath_private.task_attempts a where a.id=attempt and a.student_id=keypath_private.actor() and a.task_id=t.id
 and a.started_at>=t.start_at and a.started_at<t.deadline and (t.status='open' or a.stopped_at is not null)
 and statement_timestamp()<least(a.stopped_at,t.deadline)+interval '60 seconds'))))
$$;
revoke all on function keypath_private.task_accepts(uuid,uuid),keypath_private.task_window(uuid,uuid),keypath_private.stop_attempts(),public.fn_task_now(),public.fn_task_window(uuid,uuid) from public;
grant execute on function keypath_private.task_accepts(uuid,uuid),keypath_private.task_window(uuid,uuid),public.fn_task_now(),public.fn_task_window(uuid,uuid) to anon,authenticated;
alter policy records_insert on public.task_records with check(student_id=keypath_private.actor() and keypath_private.assigned(task_id) and keypath_private.task_accepts(task_id,id));
create policy live_window_insert on public.task_live_progress as restrictive for insert with check(keypath_private.task_accepts(task_id));
create policy live_window_update on public.task_live_progress as restrictive for update with check(keypath_private.task_accepts(task_id));
-- Hide scheduled passages even in free practice. An active assignment for the same text takes precedence.
create policy scheduled_passages on public.texts as restrictive for select using (
 (select keypath_private.role()) is distinct from 'student' or
 id not in (select text_id from public.tasks where text_id is not null and status='open' and start_at>statement_timestamp())
 or id in (select text_id from public.tasks where text_id is not null and status='open' and start_at<=statement_timestamp() and deadline>statement_timestamp())
);
-- Reflect a deadline auto-submit on the board even after live typing writes close.
create function keypath_private.finish_live_task() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not keypath_private.task_accepts(new.task_id) then
  insert into public.task_live_progress(task_id,student_id,payload,updated_at)
  values(new.task_id,new.student_id,jsonb_build_object('done',true,'cpm',new.cpm,'wpm',new.wpm,'accuracy',new.accuracy,'errors',new.errors),statement_timestamp())
  on conflict(task_id,student_id) do update set payload=excluded.payload, updated_at=excluded.updated_at;
 end if;
 return new;
end $$;
revoke all on function keypath_private.finish_live_task() from public,anon,authenticated;
create trigger finish_live_task after insert on public.task_records for each row execute function keypath_private.finish_live_task();
