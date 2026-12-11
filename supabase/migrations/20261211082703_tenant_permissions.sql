-- Custom account sessions: credentials and permission helpers never live in an exposed table.
create schema if not exists keypath_private;
revoke all on schema keypath_private from public;
grant usage on schema keypath_private to anon, authenticated;
create table keypath_private.sessions(token_hash text primary key, user_id uuid not null references public.users(id) on delete cascade, expires_at timestamptz not null);
revoke all on keypath_private.sessions from public,anon,authenticated;
alter table public.texts add column shared_teacher_ids uuid[] not null default '{}';
alter table public.texts alter column is_global set default false;
alter table public.words alter column is_global set default false;

create function keypath_private.actor() returns uuid language sql stable security definer set search_path='' as $$
 select user_id from keypath_private.sessions where token_hash=encode(extensions.digest(coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-keypath-session',''),'sha256'),'hex') and expires_at>now()
$$;
create function keypath_private.role() returns text language sql stable security definer set search_path='' as $$select role from public.users where id=keypath_private.actor()$$;
create function keypath_private.is_admin() returns boolean language sql stable set search_path='' as $$select coalesce(keypath_private.role()='super',false)$$;
create function keypath_private.manages_class(cid uuid) returns boolean language sql stable security definer set search_path='' as $$select keypath_private.is_admin() or exists(select 1 from public.classes where id=cid and teacher_id=keypath_private.actor() and keypath_private.role()='teacher')$$;
create function keypath_private.manages_student(uid uuid) returns boolean language sql stable security definer set search_path='' as $$select keypath_private.is_admin() or exists(select 1 from public.users where id=uid and role='student' and keypath_private.manages_class(class_id))$$;
create function keypath_private.owns_task(tid uuid) returns boolean language sql stable security definer set search_path='' as $$select keypath_private.is_admin() or exists(select 1 from public.tasks where id=tid and teacher_id=keypath_private.actor() and keypath_private.role()='teacher')$$;
create function keypath_private.assigned(tid uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.task_students ts join public.tasks t on t.id=ts.task_id where ts.task_id=tid and ts.student_id=keypath_private.actor() and t.status<>'draft')$$;
create function keypath_private.class_teacher() returns uuid language sql stable security definer set search_path='' as $$select c.teacher_id from public.users u join public.classes c on c.id=u.class_id where u.id=keypath_private.actor()$$;
create function keypath_private.text_visible(tid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.texts t where t.id=tid and (keypath_private.is_admin() or t.owner_id=keypath_private.actor() or (t.source='builtin' and (t.is_global or t.owner_id=keypath_private.class_teacher() or keypath_private.actor()=any(t.shared_teacher_ids) or keypath_private.class_teacher()=any(t.shared_teacher_ids))) or exists(select 1 from public.tasks k where k.text_id=t.id and (keypath_private.assigned(k.id) or (k.teacher_id=keypath_private.actor() and keypath_private.role()='teacher')))))
$$;

-- Verify RFC 6238 on the server. Never return the existing MFA secret to a login client.
create function keypath_private.totp_ok(secret text, code text) returns boolean language plpgsql set search_path='' as $$
declare alphabet text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; bits text := ''; ch text; n int; key bytea := ''::bytea; mac bytea; off int; val bigint; step bigint; i int;
begin
 if code !~ '^[0-9]{6}$' or secret is null then return false; end if;
 for i in 1..length(rtrim(upper(secret),'=')) loop
  ch:=substr(upper(secret),i,1); n:=strpos(alphabet,ch)-1;
  if n<0 then return false; end if;
  bits:=bits || (n::bit(5))::text;
 end loop;
 for i in 0..(length(bits)/8-1) loop key:=key || decode(lpad(to_hex((substr(bits,i*8+1,8)::bit(8))::int),2,'0'),'hex'); end loop;
 step:=floor(extract(epoch from clock_timestamp())/30);
 for i in -1..1 loop
  mac:=extensions.hmac(decode(lpad(to_hex(step+i),16,'0'),'hex'),key,'sha1'); off:=get_byte(mac,19)&15;
  val:=((get_byte(mac,off)&127)::bigint<<24) | (get_byte(mac,off+1)::bigint<<16) | (get_byte(mac,off+2)::bigint<<8) | get_byte(mac,off+3)::bigint;
  if lpad((val%1000000)::text,6,'0')=code then return true; end if;
 end loop;
 return false;
end $$;
create function public.fn_login_session(p_account text,p_name text,p_password text,p_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u public.users%rowtype; token text; expires timestamptz; cname text;
begin
 select * into u from public.users where student_no=p_account;
 if u.id is null or u.password_hash is distinct from extensions.crypt(p_password,u.password_hash) then return jsonb_build_object('ok',false,'msg','账号或密码错误'); end if;
 if u.role='student' and u.name is distinct from trim(p_name) then return jsonb_build_object('ok',false,'msg','姓名与学号不匹配'); end if;
 if u.totp_enabled and u.role in ('teacher','super') then
  if coalesce(p_code,'')='' then return jsonb_build_object('ok',true,'totp_required',true); end if;
  if not keypath_private.totp_ok(u.totp_secret,p_code) then return jsonb_build_object('ok',false,'msg','验证码错误或已过期'); end if;
 end if;
 token:=encode(extensions.gen_random_bytes(32),'hex'); expires:=now()+interval '7 days';
 insert into keypath_private.sessions values(encode(extensions.digest(token,'sha256'),'hex'),u.id,expires);
 select name into cname from public.classes where id=u.class_id;
 return jsonb_build_object('ok',true,'token',token,'expires_at',expires,'user',jsonb_build_object('id',u.id,'student_no',u.student_no,'name',u.name,'role',u.role,'class_id',u.class_id,'class_name',cname,'avatar',u.avatar,'must_complete_profile',u.must_complete_profile));
end $$;
create function public.fn_logout_session() returns void language sql security definer set search_path='' as $$delete from keypath_private.sessions where token_hash=encode(extensions.digest(coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-keypath-session',''),'sha256'),'hex')$$;

-- Close legacy credential/secret endpoints and verify every privileged RPC's caller.
revoke execute on function public.fn_login(text,text,text),public.fn_get_totp_secret(text,text) from public,anon,authenticated;
do $$ declare f record; definition text; guard text;
begin
 for f in select p.oid,p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('fn_create_teacher','fn_reset_password','fn_delete_student','fn_delete_students','fn_delete_teacher','fn_change_password','fn_save_totp') loop
  definition:=pg_get_functiondef(f.oid);
  if f.proname in ('fn_change_password','fn_save_totp') then
   guard:='if keypath_private.actor() is null or p_user_id is distinct from keypath_private.actor() then raise exception ''无权限''; end if;';
  else
   guard:='if keypath_private.actor() is null or p_actor is distinct from keypath_private.actor() or keypath_private.role() not in (''teacher'',''super'') then raise exception ''无权限''; end if;';
  end if;
  if f.proname in ('fn_create_teacher','fn_delete_teacher') then guard:=guard || ' if not keypath_private.is_admin() then raise exception ''仅管理员可操作''; end if;'; end if;
  if f.proname='fn_delete_teacher' then guard:=guard || ' if p_user_id=p_actor or exists(select 1 from public.users where id=p_user_id and role=''super'') then raise exception ''不可删除管理员''; end if;'; end if;
  if f.proname in ('fn_reset_password','fn_delete_student') then guard:=guard || ' if not keypath_private.manages_student(p_user_id) then raise exception ''无权管理此账号''; end if;'; end if;
  if f.proname='fn_delete_student' then guard:=guard || ' if exists(select 1 from public.users where id=p_user_id and role<>''student'') then raise exception ''只能删除学生''; end if;'; end if;
  if f.proname='fn_delete_students' then guard:=guard || ' if exists(select 1 from unnest(p_ids) uid where not keypath_private.manages_student(uid) or exists(select 1 from public.users where id=uid and role<>''student'')) then raise exception ''包含无权管理的学生''; end if;'; end if;
  definition:=regexp_replace(definition,'\mbegin\M','begin '||guard,'i');
  execute definition;
 end loop;
end $$;

-- Class names are unique within a teacher, so different teachers can use the same label.
alter table public.classes drop constraint classes_name_key;
alter table public.classes add constraint classes_teacher_name_key unique(teacher_id,name);
create or replace function public.fn_import_students(p_actor uuid,p_rows jsonb) returns json language plpgsql security definer set search_path='' as $$
declare row_data jsonb; cid uuid; cnt int:=0;
begin
 if keypath_private.actor() is null or p_actor is distinct from keypath_private.actor() or keypath_private.role() not in ('teacher','super') then raise exception '无权限'; end if;
 for row_data in select * from jsonb_array_elements(p_rows) loop
  if nullif(trim(row_data->>'student_no'),'') is null or nullif(trim(row_data->>'name'),'') is null or nullif(trim(row_data->>'class_name'),'') is null then raise exception '学号、姓名和班级不能为空'; end if;
  insert into public.classes(name,teacher_id) values(trim(row_data->>'class_name'),p_actor)
   on conflict(teacher_id,name) do update set name=excluded.name returning id into cid;
  insert into public.users(student_no,name,role,class_id,password_hash)
   values(trim(row_data->>'student_no'),trim(row_data->>'name'),'student',cid,extensions.crypt(coalesce(row_data->>'password','123'),extensions.gen_salt('bf')))
   on conflict(student_no) do update set name=excluded.name,class_id=excluded.class_id
   where users.role='student' and keypath_private.manages_student(users.id);
  if not found then raise exception '学号已被其他账号使用，不能覆盖'; end if;
  cnt:=cnt+1;
 end loop;
 return json_build_object('ok',true,'count',cnt);
end $$;

-- Remove permissive policies, then use the verified session for every tenant table.
do $$ declare r record; begin for r in select tablename,policyname from pg_policies where schemaname='public' and tablename in ('classes','users','texts','words','tasks','task_students','task_records','user_settings','practice_logs','checkins','user_achievements','achievements','app_config') loop execute format('drop policy %I on public.%I',r.policyname,r.tablename); end loop; end $$;
create policy classes_read on public.classes for select using(keypath_private.manages_class(id) or id=(select class_id from public.users where id=keypath_private.actor()));
create policy classes_write on public.classes for all using(keypath_private.manages_class(id)) with check(keypath_private.is_admin() or (teacher_id=keypath_private.actor() and keypath_private.role()='teacher'));
create policy users_read on public.users for select using(id=keypath_private.actor() or keypath_private.manages_student(id));
create policy users_update on public.users for update using(id=keypath_private.actor() or keypath_private.manages_student(id)) with check(id=keypath_private.actor() or keypath_private.manages_student(id));
create policy texts_read on public.texts for select using(keypath_private.text_visible(id));
create policy texts_write on public.texts for all using(keypath_private.is_admin() or owner_id=keypath_private.actor()) with check(keypath_private.is_admin() or owner_id=keypath_private.actor());
create policy tasks_read on public.tasks for select using(keypath_private.owns_task(id) or (status<>'draft' and keypath_private.assigned(id)));
create policy tasks_write on public.tasks for all using(keypath_private.owns_task(id)) with check((keypath_private.is_admin() or (teacher_id=keypath_private.actor() and keypath_private.role()='teacher')) and (text_id is null or keypath_private.text_visible(text_id)));
create policy assignments_read on public.task_students for select using(keypath_private.owns_task(task_id) or (student_id=keypath_private.actor() and keypath_private.assigned(task_id)));
create policy assignments_write on public.task_students for all using(keypath_private.owns_task(task_id)) with check(keypath_private.owns_task(task_id) and keypath_private.manages_student(student_id));
create policy records_read on public.task_records for select using(keypath_private.owns_task(task_id) or student_id=keypath_private.actor());
create policy records_insert on public.task_records for insert with check(student_id=keypath_private.actor() and keypath_private.assigned(task_id));
create policy records_admin on public.task_records for delete using(keypath_private.is_admin());
create policy words_read on public.words for select using(keypath_private.is_admin() or is_global or owner_id=keypath_private.actor() or owner_id=keypath_private.class_teacher());
create policy words_write on public.words for all using(keypath_private.is_admin() or (owner_id=keypath_private.actor() and keypath_private.role()='teacher')) with check(keypath_private.is_admin() or (owner_id=keypath_private.actor() and keypath_private.role()='teacher'));
create policy settings_own on public.user_settings for all using(user_id=keypath_private.actor()) with check(user_id=keypath_private.actor());
create policy logs_read on public.practice_logs for select using(user_id=keypath_private.actor() or keypath_private.manages_student(user_id));
create policy logs_insert on public.practice_logs for insert with check(user_id=keypath_private.actor());
create policy checkins_read on public.checkins for select using(user_id=keypath_private.actor() or keypath_private.manages_student(user_id));
create policy checkins_own on public.checkins for all using(user_id=keypath_private.actor()) with check(user_id=keypath_private.actor());
create policy badges_read on public.user_achievements for select using(user_id=keypath_private.actor() or keypath_private.manages_student(user_id));
create policy badges_own on public.user_achievements for insert with check(user_id=keypath_private.actor());
create policy achievements_read on public.achievements for select using(true);
create policy achievements_admin on public.achievements for all using(keypath_private.is_admin()) with check(keypath_private.is_admin());
create policy config_read on public.app_config for select using(true);
create policy config_admin on public.app_config for all using(keypath_private.is_admin()) with check(keypath_private.is_admin());

-- Prevent ownership changes and teacher-initiated expansion of sharing.
create function keypath_private.guard_fields() returns trigger language plpgsql set search_path='' as $$
begin
 if keypath_private.is_admin() then return new; end if;
 if tg_table_name='users' then
 if new.class_id is distinct from old.class_id and not (keypath_private.manages_class(old.class_id) and keypath_private.manages_class(new.class_id)) then raise exception '不能变更到无权管理的班级'; end if;
 return new;
 end if;
 if tg_table_name in ('texts','words') then
  if tg_op='INSERT' and new.is_global then raise exception '仅管理员可开放全站共享'; end if;
  if tg_op='UPDATE' and (new.owner_id is distinct from old.owner_id or new.is_global is distinct from old.is_global) then raise exception '仅管理员可更改归属或共享范围'; end if;
  if tg_table_name='texts' then
   if tg_op='INSERT' and cardinality(new.shared_teacher_ids)>0 then raise exception '仅管理员可指定共享'; end if;
   if tg_op='UPDATE' and new.shared_teacher_ids is distinct from old.shared_teacher_ids then raise exception '仅管理员可指定共享'; end if;
   if keypath_private.role()='student' and new.source<>'user' then raise exception '学生只能创建个人文稿'; end if;
  end if;
 end if;
 return new;
end $$;
create trigger guard_user_class before update on public.users for each row execute function keypath_private.guard_fields();
create trigger guard_text_sharing before insert or update on public.texts for each row execute function keypath_private.guard_fields();
create trigger guard_word_sharing before insert or update on public.words for each row execute function keypath_private.guard_fields();

-- Live classroom data is read through the same verified API, not an open broadcast topic.
create table public.task_live_progress(task_id uuid references public.tasks(id) on delete cascade,student_id uuid references public.users(id) on delete cascade,payload jsonb not null,updated_at timestamptz not null default now(),primary key(task_id,student_id));
alter table public.task_live_progress enable row level security;
grant select,insert,update on public.task_live_progress to anon,authenticated;
create policy live_read on public.task_live_progress for select using(keypath_private.owns_task(task_id) or student_id=keypath_private.actor());
create policy live_write on public.task_live_progress for all using(student_id=keypath_private.actor() and keypath_private.assigned(task_id)) with check(student_id=keypath_private.actor() and keypath_private.assigned(task_id));
revoke all on all functions in schema keypath_private from public;
grant execute on all functions in schema keypath_private to anon,authenticated;
revoke execute on function keypath_private.totp_ok(text,text),keypath_private.guard_fields() from anon,authenticated;
grant execute on function public.fn_login_session(text,text,text,text),public.fn_logout_session() to anon,authenticated;
create index if not exists idx_classes_teacher on public.classes(teacher_id);
create index if not exists idx_users_class on public.users(class_id);
create index if not exists idx_tasks_teacher on public.tasks(teacher_id);
create index if not exists idx_texts_owner on public.texts(owner_id);

-- Password resets/changes invalidate previous sessions immediately.
create function keypath_private.revoke_password_sessions() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.password_hash is distinct from old.password_hash then delete from keypath_private.sessions where user_id=new.id and token_hash<>encode(extensions.digest(coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-keypath-session',''),'sha256'),'hex'); end if;
 return new;
end $$;
revoke all on function keypath_private.revoke_password_sessions() from public,anon,authenticated;
create trigger revoke_password_sessions after update of password_hash on public.users for each row execute function keypath_private.revoke_password_sessions();
revoke execute on function public.fn_login_session(text,text,text,text),public.fn_logout_session() from public;
grant select(totp_enabled) on public.users to anon,authenticated;
