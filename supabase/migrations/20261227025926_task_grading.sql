alter table public.tasks add column target_cpm integer not null default 60 check(target_cpm between 1 and 600);
-- Keep historical submissions ungraded. Snapshot the target for each new result.
alter table public.task_records
 add column ended_paused boolean not null default false,
 add column completed boolean not null default true,
 add column score numeric(5,2),
 add column target_cpm integer,
 add column correct_chars integer check(correct_chars>=0);

create function keypath_private.grade_task() returns trigger language plpgsql security definer set search_path='' as $$
declare t public.tasks%rowtype; a keypath_private.task_attempts%rowtype; speed numeric; acc numeric;
begin
 select * into strict t from public.tasks where id=new.task_id;
 select * into a from keypath_private.task_attempts where id=new.id and task_id=t.id and student_id=new.student_id;
 new.target_cpm:=t.target_cpm;
 new.submitted_at:=statement_timestamp();
 new.completed:=coalesce(not new.ended_paused and new.total_sec>=t.duration_sec and t.duration_sec>0
   and a.started_at is not null and a.started_at>=t.start_at
   and least(statement_timestamp(),a.stopped_at,t.deadline)-a.started_at>=make_interval(secs=>t.duration_sec)
   and (coalesce(new.correct_chars,new.cpm)>0 or new.errors>0),false);
 new.score:=null;
 if new.completed then
  speed:=new.cpm; acc:=new.accuracy;
  if new.correct_chars is not null then
   speed:=least(600,new.correct_chars::numeric*60/greatest(t.duration_sec, new.total_sec));
   acc:=100::numeric*new.correct_chars/greatest(1,new.correct_chars::bigint+new.errors);
   new.cpm:=round(speed,2); new.wpm:=round(speed/5,2);
   new.accuracy:=round(acc,2);
  end if;
  if new.errors>0 then acc:=least(acc,99.99); new.accuracy:=least(new.accuracy,99.99); end if;
  new.score:=case when speed>=new.target_cpm and acc=100 and new.errors=0 then 100
   else least(99.99,round(least(1,greatest(0,speed)/new.target_cpm)*greatest(0,least(100,acc)),2)) end;
 end if;
 return new;
end $$;
revoke all on function keypath_private.grade_task() from public,anon,authenticated;
create trigger grade_task before insert on public.task_records for each row execute function keypath_private.grade_task();

create or replace function keypath_private.finish_live_task() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not keypath_private.task_accepts(new.task_id) then
  insert into public.task_live_progress(task_id,student_id,payload,updated_at)
  values(new.task_id,new.student_id,jsonb_build_object('done',new.completed,'incomplete',not new.completed,'score',new.score,'cpm',new.cpm,'wpm',new.wpm,'accuracy',new.accuracy,'errors',new.errors),statement_timestamp())
  on conflict(task_id,student_id) do update set payload=excluded.payload, updated_at=excluded.updated_at;
 end if;
 return new;
end $$;
