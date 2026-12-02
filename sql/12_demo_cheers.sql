-- ACC 556: Family Health Tracker. 12: made-up cheers for the class presentation.
-- Author: Nate Hansen
-- Environment: Supabase project "ACC556 Final Project" ONLY.
--
-- Run AFTER 11_level_up.sql and AFTER 09_demo_backfill.sql (it cheers the demo check-ins).
--
-- WHAT THIS DOES
--   Gives the demo check-ins some cheers, so person pages and the monthly page have something
--   to show. THE CHEERS ARE NOT REAL: nobody tapped anything.
--   About 1 in 9 (check-in, family member) pairs gets a cheer. hashtext() turns the two ids
--   into a number, so the same pairs are picked every time and no randomness is involved.
--   Every cheer is marked as seen, so nobody gets a "new cheers" banner for made-up cheers.
--
-- HOW IT GOES AWAY
--   10_restore_real_data.sql deletes the demo goals. Their check-ins go with them, and so do
--   these cheers (ON DELETE CASCADE). Nothing extra to clean up.
--   Safe to run again: ON CONFLICT DO NOTHING skips cheers that already exist.

INSERT INTO public.cheers (checkin_id, from_user_id, created_at, seen_at)
SELECT c.id,
       fan.id,
       c.created_at + INTERVAL '2 hours',
       c.created_at + INTERVAL '3 hours'
FROM public.checkins c
JOIN public.goals g      ON g.id = c.goal_id
JOIN public.profiles own ON own.id = g.user_id
JOIN public.profiles fan ON fan.family_id = own.family_id
                        AND fan.id <> own.id               -- you can't cheer yourself
WHERE own.family_id = 'f0000000-0000-4000-8000-000000000001'
  AND abs(hashtext(c.id::text || fan.id::text)) % 9 = 0
ON CONFLICT DO NOTHING;

-- Check: cheers received per person.
SELECT own.full_name, COUNT(*) AS cheers_received
FROM public.cheers ch
JOIN public.checkins c   ON c.id = ch.checkin_id
JOIN public.goals g      ON g.id = c.goal_id
JOIN public.profiles own ON own.id = g.user_id
GROUP BY own.full_name
ORDER BY cheers_received DESC;
