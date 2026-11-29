-- ACC 556: Family Health Tracker. 10: undo 09_demo_backfill.sql.
-- Author: Nate Hansen
-- Environment: Supabase project "ACC556 Final Project" ONLY.
--
-- Removes the made-up demo goals and check-ins and puts back the family's real ones from the
-- backup tables that 09 made. Run it after the presentations, when the family goes back to
-- real tracking.
--
-- WARNING: this deletes every goal the family has when you run it, including real check-ins
-- people tapped on the demo goals after 09 ran. Those taps are not kept.
-- If the backup tables don't exist (09 was never run), the script stops with an error and
-- changes nothing.

BEGIN;

-- 1. Remove the demo goals. CASCADE removes their check-ins.
DELETE FROM public.goals g
USING public.profiles p
WHERE p.id = g.user_id
  AND p.family_id = 'f0000000-0000-4000-8000-000000000001';

-- 2. Put the real rows back, parents first (goals, then pauses and check-ins).
INSERT INTO public.goals       SELECT * FROM public.demo_backup_goals;
INSERT INTO public.goal_pauses SELECT * FROM public.demo_backup_goal_pauses;
INSERT INTO public.checkins    SELECT * FROM public.demo_backup_checkins;

-- 3. The backup has done its job.
DROP TABLE public.demo_backup_checkins;
DROP TABLE public.demo_backup_goal_pauses;
DROP TABLE public.demo_backup_goals;

COMMIT;

-- Check: goals and check-ins per person.
SELECT p.full_name,
       COUNT(DISTINCT g.id) AS goals,
       COUNT(c.id)          AS checkins
FROM public.profiles p
LEFT JOIN public.goals g    ON g.user_id = p.id
LEFT JOIN public.checkins c ON c.goal_id = g.id
WHERE p.family_id = 'f0000000-0000-4000-8000-000000000001'
GROUP BY p.full_name
ORDER BY p.full_name;
