import "server-only";
import { connection } from "next/server";
import { pgErrorCode, sql } from "./db";

// Reads for the named monthly prize (sql/23). The prize RULE is unchanged (finish the month above
// PRIZE_PCT and you win; app/actions.ts awardPrize). This adds what the prize IS, so Today can show
// "December prize: dinner out. 6 more check-ins to lock it in."

const PG_UNDEFINED_TABLE = "42P01"; // sql/23 not run yet: act as if no prize was named

export type PrizePlan = { title: string; details: string | null };

export async function getPrizePlan(familyId: string, month: string): Promise<PrizePlan | null> {
  await connection();
  try {
    const [row] = await sql<PrizePlan[]>`
      SELECT title, details
      FROM public.monthly_prize_plans
      WHERE family_id = ${familyId} AND month = ${month}
    `;
    return row ?? null;
  } catch (err) {
    if (pgErrorCode(err) === PG_UNDEFINED_TABLE) return null;
    throw err;
  }
}

// The Leaderboard's prize shelf: every month that was awarded, newest first, with what the prize
// was (when one was named) and who won it. Months with no winner stay on the shelf, empty.
export type ShelfPrize = {
  month: string;
  title: string | null;
  winners: { id: string; full_name: string; avatar_url: string | null }[];
};

export async function getPrizeShelf(familyId: string): Promise<ShelfPrize[]> {
  await connection();
  const read = (withPlans: boolean) => sql<ShelfPrize[]>`
    SELECT pr.month::text,
           ${withPlans
             ? sql`(SELECT pp.title FROM public.monthly_prize_plans pp
                    WHERE pp.family_id = pr.family_id AND pp.month = pr.month)`
             : sql`NULL::text`} AS title,
           COALESCE((SELECT json_agg(json_build_object('id', p.id, 'full_name', p.full_name, 'avatar_url', p.avatar_url)
                                     ORDER BY p.full_name)
                     FROM public.monthly_prize_winners w
                     JOIN public.profiles p ON p.id = w.user_id
                     WHERE w.prize_id = pr.id), '[]') AS winners
    FROM public.monthly_prizes pr
    WHERE pr.family_id = ${familyId}
    ORDER BY pr.month DESC
    LIMIT 24
  `;
  try {
    return await read(true);
  } catch (err) {
    if (pgErrorCode(err) === PG_UNDEFINED_TABLE) return read(false);
    throw err;
  }
}

// How many check-ins it takes to finish ABOVE pct of the month's target.
// 100 * c / target > pct  <=>  c > target * pct / 100, so the smallest whole c is floor(...) + 1.
export function checkinsToWin(target: number, pct: number): number {
  return Math.floor((target * pct) / 100) + 1;
}
