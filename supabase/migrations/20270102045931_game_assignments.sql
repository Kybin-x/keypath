-- 游戏任务复用班级、指派、服务器计时和成绩表，题目仅在任务开放时可读。
alter table public.tasks add column game_config jsonb;
alter table public.task_records add column game_score integer, add column game_won boolean;
create table public.task_game_materials (
 task_id uuid primary key references public.tasks(id) on delete cascade,
 material jsonb not null check (jsonb_typeof(material)='object' and octet_length(material::text)<=2000000)
);
alter table public.task_game_materials enable row level security;
revoke all on public.task_game_materials from public, anon, authenticated;
grant select,insert,update on public.task_game_materials to anon,authenticated;
create policy game_read on public.task_game_materials for select using (
 keypath_private.owns_task(task_id) or (keypath_private.assigned(task_id) and keypath_private.task_accepts(task_id)
  and exists(select from public.tasks t where t.id=task_id and t.game_config is not null))
);
create policy game_insert on public.task_game_materials for insert with check (
 keypath_private.owns_task(task_id) and exists(select from public.tasks t where t.id=task_id and t.status='draft')
);
create policy game_edit on public.task_game_materials for update using (
 keypath_private.owns_task(task_id) and exists(select from public.tasks t where t.id=task_id and t.status='draft')
) with check (
 keypath_private.owns_task(task_id) and exists(select from public.tasks t where t.id=task_id and t.status='draft')
);

create function keypath_private.check_game_task() returns trigger language plpgsql security invoker set search_path='' as $$
declare g jsonb:=new.game_config;
begin
 if tg_op='UPDATE' and old.status<>'draft' and
   (old.game_config is distinct from g or (g is not null and new.status='draft')) then
   raise exception '已发布任务的模式和规则不可更改，请新建任务';
 end if;
 if g is null then return new; end if;
 if not coalesce(g->>'id' in ('arcade','tug','flags','blitz','garden','mole','reef','race','quest','orbit','space','crush','bomb')
  and (g->>'minScore')::integer between 1 and 999999
  and (g->>'minAccuracy')::integer between 0 and 100
  and jsonb_typeof(g->'requireWin')='boolean' and g->>'lang' in ('zh','en','letters')
  and new.text_id is null and new.start_at<new.deadline,false) then raise exception '游戏任务配置不完整'; end if;
 if new.status='open' and not exists(select from public.task_game_materials where task_id=new.id) then
   raise exception '请先保存游戏资料';
 end if;
 return new;
end $$;
revoke all on function keypath_private.check_game_task() from public,anon,authenticated;
create trigger check_game_task before insert or update on public.tasks for each row execute function keypath_private.check_game_task();

-- 按触发器名称排在 grade_task 后面。游戏使用原始积分，不换算成百分制和打字速度。
create function keypath_private.grade_task_game() returns trigger language plpgsql security definer set search_path='' as $$
declare t public.tasks%rowtype; g jsonb; uid uuid:=keypath_private.actor();
begin
 select * into strict t from public.tasks where id=new.task_id;
 g:=t.game_config;
 if g is null then
   if new.game_score is not null or new.game_won is not null then raise exception '任务类型不符'; end if;
   return new;
 end if;
 if uid is null or uid is distinct from new.student_id or not keypath_private.assigned(t.id)
    or not exists(select from keypath_private.task_attempts a where a.id=new.id and a.task_id=t.id
     and a.student_id=uid and a.started_at>=t.start_at and a.started_at<t.deadline
     and a.started_at<=statement_timestamp() and (a.stopped_at is null or t.status='closed'))
    or not keypath_private.task_accepts(t.id,new.id) then raise exception '游戏任务未开始或已失效'; end if;
 if not t.allow_retry then
   perform 1 from public.task_students where task_id=t.id and student_id=uid for update;
   if exists(select from public.task_records where task_id=t.id and student_id=uid and id<>new.id) then
     raise exception '该任务不允许重复提交';
   end if;
 end if;
 if new.game_score is null or new.game_score not between 0 and 100000000 or new.accuracy not between 0 and 100
   or new.total_sec<0 or new.duration_sec<0 or new.errors<0 then raise exception '游戏成绩无效'; end if;
 new.cpm:=0; new.wpm:=0; new.lang:=g->>'lang'; new.target_cpm:=null;
 new.score:=null; new.correct_chars:=null; new.ended_paused:=false;
 new.completed:=new.game_score>=(g->>'minScore')::integer and new.accuracy>=(g->>'minAccuracy')::integer
    and (not (g->>'requireWin')::boolean or new.game_won is true);
 return new;
end $$;
revoke all on function keypath_private.grade_task_game() from public,anon,authenticated;
create trigger grade_task_game before insert on public.task_records for each row execute function keypath_private.grade_task_game();
