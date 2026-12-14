-- INSERT ... RETURNING checks SELECT visibility before a STABLE table lookup can see the new row.
-- Read the new row's owner directly; retain assignment checks for students.
alter policy tasks_read on public.tasks using (
 keypath_private.is_admin()
 or (teacher_id=keypath_private.actor() and keypath_private.role()='teacher')
 or (status<>'draft' and keypath_private.assigned(id))
);
