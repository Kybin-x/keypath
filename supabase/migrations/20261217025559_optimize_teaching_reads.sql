-- Resolve account scope once per statement instead of re-reading sessions for every row.
create function keypath_private.teacher_classes() returns setof uuid language sql stable security definer set search_path='' as $$
 select id from public.classes where teacher_id=(select keypath_private.actor()) and (select keypath_private.role())='teacher'
$$;
create function keypath_private.assigned_tasks() returns setof uuid language sql stable security definer set search_path='' as $$
 select ts.task_id from public.task_students ts join public.tasks t on t.id=ts.task_id
 where ts.student_id=(select keypath_private.actor()) and t.status<>'draft'
$$;
revoke all on function keypath_private.teacher_classes(),keypath_private.assigned_tasks() from public;
grant execute on function keypath_private.teacher_classes(),keypath_private.assigned_tasks() to anon,authenticated;

alter policy users_read on public.users using (
 (select keypath_private.is_admin()) or id=(select keypath_private.actor())
 or (role='student' and class_id in (select keypath_private.teacher_classes()))
);
alter policy classes_read on public.classes using (
 (select keypath_private.is_admin()) or (teacher_id=(select keypath_private.actor()) and (select keypath_private.role())='teacher')
 or id=(select class_id from public.users where id=(select keypath_private.actor()))
);
alter policy tasks_read on public.tasks using (
 (select keypath_private.is_admin()) or (teacher_id=(select keypath_private.actor()) and (select keypath_private.role())='teacher')
 or (status<>'draft' and id in (select keypath_private.assigned_tasks()))
);
alter policy texts_read on public.texts using (
 (select keypath_private.is_admin()) or owner_id=(select keypath_private.actor())
 or (source='builtin' and (is_global or owner_id=(select keypath_private.class_teacher())
 or (select keypath_private.actor())=any(shared_teacher_ids) or (select keypath_private.class_teacher())=any(shared_teacher_ids)))
 or id in (select text_id from public.tasks where text_id is not null)
);
alter policy words_read on public.words using (
 (select keypath_private.is_admin()) or is_global or owner_id=(select keypath_private.actor()) or owner_id=(select keypath_private.class_teacher())
);
alter policy logs_read on public.practice_logs using (
 (select keypath_private.is_admin()) or user_id=(select keypath_private.actor())
 or ((select keypath_private.role())='teacher' and user_id in (select id from public.users where role='student'))
);
alter policy checkins_read on public.checkins using (
 (select keypath_private.is_admin()) or user_id=(select keypath_private.actor())
 or ((select keypath_private.role())='teacher' and user_id in (select id from public.users where role='student'))
);
alter policy badges_read on public.user_achievements using (
 (select keypath_private.is_admin()) or user_id=(select keypath_private.actor())
 or ((select keypath_private.role())='teacher' and user_id in (select id from public.users where role='student'))
);
alter policy assignments_read on public.task_students using (
 (select keypath_private.is_admin()) or (student_id=(select keypath_private.actor()) and task_id in (select keypath_private.assigned_tasks()))
 or ((select keypath_private.role())='teacher' and task_id in (select id from public.tasks where teacher_id=(select keypath_private.actor())))
);
alter policy records_read on public.task_records using (
 (select keypath_private.is_admin()) or (student_id=(select keypath_private.actor()))
 or ((select keypath_private.role())='teacher' and task_id in (select id from public.tasks where teacher_id=(select keypath_private.actor())))
);
alter policy live_read on public.task_live_progress using (
 (select keypath_private.is_admin()) or (student_id=(select keypath_private.actor()))
 or ((select keypath_private.role())='teacher' and task_id in (select id from public.tasks where teacher_id=(select keypath_private.actor())))
);
create index if not exists idx_task_students_by_student on public.task_students(student_id,task_id);
create index if not exists idx_records_submission_order on public.task_records(submitted_at,id);
