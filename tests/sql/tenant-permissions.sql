begin;
-- Run inside a transaction after applying the migration; ALWAYS ROLLBACK.
-- All identities below are temporary fixtures, never real student accounts.
create function pg_temp.assert_true(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Permission test failed: %', label; end if; end $$;
create function pg_temp.must_reject(command text) returns void language plpgsql as $$
declare denied boolean:=false;
begin
 begin execute command; exception when insufficient_privilege or raise_exception then denied:=true; end;
 if not denied then raise exception 'Expected rejection: %', command; end if;
end $$;
insert into public.users(id, student_no, name, role, password_hash) values
 ('00000000-0000-4000-8000-000000000001','__permission_admin','Permission Admin','super',extensions.crypt('fixture-password',extensions.gen_salt('bf'))),
 ('00000000-0000-4000-8000-000000000002','__permission_a','Teacher A','teacher',extensions.crypt('fixture-password',extensions.gen_salt('bf'))),
 ('00000000-0000-4000-8000-000000000003','__permission_b','Teacher B','teacher',extensions.crypt('fixture-password',extensions.gen_salt('bf')));
insert into keypath_private.sessions values
 (encode(extensions.digest('test-admin','sha256'),'hex'),'00000000-0000-4000-8000-000000000001',now()+interval '1 hour'),
 (encode(extensions.digest('test-a','sha256'),'hex'),'00000000-0000-4000-8000-000000000002',now()+interval '1 hour'),
 (encode(extensions.digest('test-b','sha256'),'hex'),'00000000-0000-4000-8000-000000000003',now()+interval '1 hour');
select set_config('request.headers','{"x-keypath-session":"test-admin"}',true);
insert into public.classes(id,name,teacher_id) values
 ('00000000-0000-4000-8000-000000000011','__permission_class_a','00000000-0000-4000-8000-000000000002'),
 ('00000000-0000-4000-8000-000000000012','__permission_class_b','00000000-0000-4000-8000-000000000003');
insert into public.users(id,student_no,name,role,class_id,password_hash) values
 ('00000000-0000-4000-8000-000000000021','__permission_student_a','Student A','student','00000000-0000-4000-8000-000000000011',extensions.crypt('fixture-password',extensions.gen_salt('bf'))),
 ('00000000-0000-4000-8000-000000000022','__permission_student_b','Student B','student','00000000-0000-4000-8000-000000000012',extensions.crypt('fixture-password',extensions.gen_salt('bf')));
insert into keypath_private.sessions values
 (encode(extensions.digest('test-student','sha256'),'hex'),'00000000-0000-4000-8000-000000000021',now()+interval '1 hour');
insert into public.texts(id,title,content,owner_id,is_global,shared_teacher_ids) values
 ('00000000-0000-4000-8000-000000000031','__permission_private_a','A','00000000-0000-4000-8000-000000000002',false,'{}'),
 ('00000000-0000-4000-8000-000000000032','__permission_private_b','B','00000000-0000-4000-8000-000000000003',false,'{}'),
 ('00000000-0000-4000-8000-000000000033','__permission_global','Global','00000000-0000-4000-8000-000000000001',true,'{}'),
 ('00000000-0000-4000-8000-000000000034','__permission_selected_a','Shared A','00000000-0000-4000-8000-000000000001',false,'{00000000-0000-4000-8000-000000000002}');
insert into public.tasks(id,title,text_id,teacher_id,deadline) values
 ('00000000-0000-4000-8000-000000000041','__permission_task_a','00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000002',now()+interval '1 day'),
 ('00000000-0000-4000-8000-000000000042','__permission_task_b','00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000003',now()+interval '1 day');
insert into public.task_students values
 ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000021'),
 ('00000000-0000-4000-8000-000000000042','00000000-0000-4000-8000-000000000022');
insert into public.task_records(task_id,student_id,cpm) values
 ('00000000-0000-4000-8000-000000000042','00000000-0000-4000-8000-000000000022',50);

-- Exercise real anon role, exactly like the browser's publishable key.
set local role anon;
select set_config('request.headers','{"x-keypath-session":"forged"}',true);
select pg_temp.assert_true((select count(*) from public.users)=0,'forged token cannot read users');
select pg_temp.assert_true((select count(*) from public.classes)=0,'anonymous cannot read classes');
select pg_temp.assert_true((select count(*) from public.tasks)=0,'anonymous cannot read tasks');
select pg_temp.must_reject($cmd$select public.fn_reset_password('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000022')$cmd$);
select pg_temp.must_reject($cmd$select public.fn_login('__permission_a','','fixture-password')$cmd$);
select pg_temp.must_reject($cmd$select public.fn_get_totp_secret('__permission_a','fixture-password')$cmd$);
select pg_temp.must_reject($cmd$select * from keypath_private.sessions$cmd$);
select pg_temp.assert_true((public.fn_login_session('__permission_a','','wrong','')->>'ok')::boolean=false,'wrong password denied');
select pg_temp.assert_true(public.fn_login_session('__permission_a','','fixture-password','')->>'token' is not null,'password login issues token');
select pg_temp.assert_true((public.fn_login_session('__permission_student_a','wrong name','fixture-password','')->>'ok')::boolean=false,'student name verified');

select set_config('request.headers','{"x-keypath-session":"test-a"}',true);
select pg_temp.assert_true((select count(*) from public.classes)=1,'teacher only own class');
select pg_temp.assert_true((select count(*) from public.users)=2,'teacher only self and own student');
select pg_temp.assert_true((select count(*) from public.tasks)=1,'teacher only own task');
select pg_temp.assert_true((select count(*) from public.task_students)=1,'teacher only own assignment');
select pg_temp.assert_true((select count(*) from public.task_records)=0,'teacher cannot read foreign grades');
select pg_temp.assert_true((select count(*) from public.texts where title like '__permission_%')=3,'own + global + selected documents');
with changed as (update public.texts set content='forbidden' where id='00000000-0000-4000-8000-000000000034' returning id)
select pg_temp.assert_true((select count(*) from changed)=0,'shared document read only');
with changed as (delete from public.tasks where id='00000000-0000-4000-8000-000000000042' returning id)
select pg_temp.assert_true((select count(*) from changed)=0,'foreign task cannot delete');
select pg_temp.must_reject($cmd$update public.texts set is_global=true where id='00000000-0000-4000-8000-000000000031'$cmd$);
select pg_temp.must_reject($cmd$update public.texts set shared_teacher_ids='{00000000-0000-4000-8000-000000000003}' where id='00000000-0000-4000-8000-000000000031'$cmd$);
select pg_temp.must_reject($cmd$update public.users set class_id='00000000-0000-4000-8000-000000000012' where id='00000000-0000-4000-8000-000000000021'$cmd$);
select pg_temp.must_reject($cmd$select public.fn_reset_password('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000022')$cmd$);
select pg_temp.must_reject($cmd$select public.fn_reset_password('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000022')$cmd$);
select pg_temp.assert_true((public.fn_delete_students('00000000-0000-4000-8000-000000000002','{00000000-0000-4000-8000-000000000022}')->>'ok')::boolean=false,'batch deletion refuses foreign student');
select pg_temp.must_reject($cmd$select public.fn_create_teacher('00000000-0000-4000-8000-000000000002','forbidden','forbidden','123')$cmd$);
select pg_temp.assert_true((public.fn_import_students('00000000-0000-4000-8000-000000000002','[{"student_no":"__permission_new","name":"New","class_name":"__permission_class_b"}]')->>'ok')::boolean,'same class name allowed in own scope');
select pg_temp.assert_true((select class_id<>'00000000-0000-4000-8000-000000000012' from public.users where student_no='__permission_new'),'same name import never enters other teacher class');
select pg_temp.must_reject($cmd$select public.fn_import_students('00000000-0000-4000-8000-000000000002','[{"student_no":"__permission_student_b","name":"New","class_name":"__permission_class_a"}]')$cmd$);
select pg_temp.must_reject($cmd$insert into public.task_students values ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000022')$cmd$);
-- Own imports and edits still work.
select pg_temp.assert_true((public.fn_import_students('00000000-0000-4000-8000-000000000002','[{"student_no":"__permission_new","name":"New","class_name":"__permission_class_a"}]')->>'ok')::boolean,'own student import');
update public.texts set content='updated' where id='00000000-0000-4000-8000-000000000031';
select pg_temp.assert_true((select content='updated' from public.texts where id='00000000-0000-4000-8000-000000000031'),'own document edit');

select set_config('request.headers','{"x-keypath-session":"test-b"}',true);
select pg_temp.assert_true((select count(*) from public.texts where title like '__permission_%')=2,'unselected teacher cannot see shared document');
select pg_temp.assert_true((select count(*) from public.task_records)=1,'teacher sees own student grades');

select set_config('request.headers','{"x-keypath-session":"test-student"}',true);
-- Student's local clock cannot open a future task, including its global passage.
reset role;
update public.tasks set start_at=now()+interval '1 hour', text_id='00000000-0000-4000-8000-000000000033' where id='00000000-0000-4000-8000-000000000041';
set local role anon;
select pg_temp.assert_true((public.fn_task_window('00000000-0000-4000-8000-000000000041',gen_random_uuid())->>'available')::boolean=false,'future task locked');
select pg_temp.assert_true(not exists(select 1 from public.texts where id='00000000-0000-4000-8000-000000000033'),'future shared passage hidden');
select pg_temp.must_reject($cmd$insert into public.task_records(task_id,student_id) values ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000021')$cmd$);
select pg_temp.must_reject($cmd$insert into public.task_live_progress(task_id,student_id,payload) values ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000021','{}')$cmd$);
reset role;
update public.tasks set start_at=now()-interval '1 hour',deadline=now()-interval '1 minute' where id='00000000-0000-4000-8000-000000000041';
set local role anon;
select pg_temp.assert_true((public.fn_task_window('00000000-0000-4000-8000-000000000041')->>'available')::boolean=false,'deadline enforced');
select pg_temp.must_reject($cmd$insert into public.task_records(task_id,student_id) values ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000021')$cmd$);
reset role;
update public.tasks set deadline=now()+interval '1 hour' where id='00000000-0000-4000-8000-000000000041';
set local role anon;
select pg_temp.assert_true((public.fn_task_window('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000081')->>'available')::boolean,'active task can start');

select pg_temp.assert_true((select count(*) from public.users)=1,'student only own profile');
select pg_temp.assert_true((select count(*) from public.tasks)=1,'student assigned task');
select pg_temp.assert_true((select count(*) from public.texts where title like '__permission_%')=3,'student can use teacher shared texts');
insert into public.task_records(task_id,student_id,cpm) values ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000021',40);
select pg_temp.assert_true((select count(*) from public.task_records)=1,'student grade saved and readable');
select pg_temp.must_reject($cmd$insert into public.task_records(task_id,student_id) values ('00000000-0000-4000-8000-000000000042','00000000-0000-4000-8000-000000000021')$cmd$);
insert into public.task_live_progress(task_id,student_id,payload) values ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000021','{"cpm":40}');
select pg_temp.must_reject($cmd$insert into public.task_live_progress(task_id,student_id,payload) values ('00000000-0000-4000-8000-000000000042','00000000-0000-4000-8000-000000000022','{}')$cmd$);
select pg_temp.must_reject($cmd$update public.users set class_id='00000000-0000-4000-8000-000000000012' where id='00000000-0000-4000-8000-000000000021'$cmd$);
insert into public.texts(title,content,source,owner_id) values ('__permission_personal','Personal','user','00000000-0000-4000-8000-000000000021');
select pg_temp.assert_true((select count(*) from public.texts where title='__permission_personal')=1,'personal practice text usable');

select set_config('request.headers','{"x-keypath-session":"test-b"}',true);
select pg_temp.assert_true((select count(*) from public.task_live_progress)=0,'other teacher cannot see live progress');
select set_config('request.headers','{"x-keypath-session":"test-a"}',true);
select pg_temp.assert_true((select count(*) from public.task_records)=1,'own student grade visible to teacher');
select pg_temp.assert_true((select count(*) from public.task_live_progress)=1,'own task live progress visible');
reset role;
update public.tasks set status='closed' where id='00000000-0000-4000-8000-000000000041';
set local role anon;
select set_config('request.headers','{"x-keypath-session":"test-student"}',true);
select pg_temp.must_reject($cmd$insert into public.task_records(task_id,student_id) values ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000021')$cmd$);
insert into public.task_records(id,task_id,student_id) values ('00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000021');
select pg_temp.assert_true((select (payload->>'incomplete')::boolean from public.task_live_progress where task_id='00000000-0000-4000-8000-000000000041'),'partial auto-submit is incomplete on board');
select set_config('request.headers','{"x-keypath-session":"test-a"}',true);
select pg_temp.assert_true((public.fn_reset_password('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000021')->>'ok')::boolean,'teacher can reset own student password');
select set_config('request.headers','{"x-keypath-session":"test-student"}',true);
select pg_temp.assert_true((select count(*) from public.users)=0,'reset password revoked old session');

select set_config('request.headers','{"x-keypath-session":"test-admin"}',true);
select pg_temp.assert_true((select count(*) from public.classes where name like '__permission_%')=3,'admin sees all classes');
update public.texts set is_global=true,shared_teacher_ids='{}' where id='00000000-0000-4000-8000-000000000034';
select pg_temp.assert_true((select is_global from public.texts where id='00000000-0000-4000-8000-000000000034'),'admin changes sharing');
select pg_temp.assert_true((public.fn_delete_teacher('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001')->>'ok')::boolean=false,'cannot delete admin');
reset role;
select 'All tenant permission checks passed' as result;

select set_config('request.headers','{"x-keypath-session":"test-a"}',true);
set local role anon;
insert into public.tasks(id,title,teacher_id,text_id,deadline,status) values ('00000000-0000-4000-8000-000000000051','__permission_publish','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000033',now()+interval '1 day','open') returning id;
insert into public.task_students values ('00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000021');
insert into public.tasks(title,teacher_id,text_id,deadline,status) values ('__permission_draft','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000031',now()+interval '1 day','draft') returning id;
update public.tasks set allow_pause=true where id='00000000-0000-4000-8000-000000000051';
select pg_temp.assert_true((select allow_pause from public.tasks where id='00000000-0000-4000-8000-000000000051'),'task owner enables pause');
select pg_temp.assert_true((select not allow_pause from public.tasks where title='__permission_draft'),'default pause disabled');
reset role;
-- Simulate registered attempts whose wall time includes a long pause.
update public.tasks set target_cpm=60, duration_sec=60, start_at=now()-interval '1 hour' where id='00000000-0000-4000-8000-000000000051';
do $$
declare v record; attempt uuid; saved public.task_records%rowtype;
begin
 for v in select * from (values
  (60,0,60,false,100),(75,0,60,false,100),(45,5,60,false,67.5),
  (90,10,60,false,90),(30,0,5,true,null),(60,0,60,true,null),(50,0,50,false,null)
 ) as samples(chars,errors,seconds,paused,expected) loop
  attempt:=gen_random_uuid();
  insert into keypath_private.task_attempts(id,task_id,student_id,started_at)
   values(attempt,'00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000021',now()-interval '5 minutes');
  insert into public.task_records(id,task_id,student_id,correct_chars,errors,total_sec,ended_paused,score)
   values(attempt,'00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000021',v.chars,v.errors,v.seconds,v.paused,100)
   returning * into saved;
  perform pg_temp.assert_true(saved.score is not distinct from v.expected and saved.completed=(v.expected is not null),'grade sample '||v.chars);
 end loop;
end $$;
reset role;
select 'teacher publish, draft and assignment passed' result;
rollback;
