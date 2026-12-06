import "server-only";
import postgres from "postgres";

// One connection pool for the whole server. The browser never talks to the
// database: every query runs here, on the server, with a connection string
// that lives only in the DATABASE_URL environment variable.
//
// prepare: false is required by Supabase's transaction pooler (port 6543),
// which hands each query to a different backend connection.
//
// EVERY QUERY CARRIES A PARAMETER. With prepare: false, postgres.js sends a query that has at
// least one ${value} in two steps and marks its connection as taken until the answer is back.
// A query with NO ${value} goes out in one step and leaves its connection marked "busy but
// shareable": if all 5 connections are in use, the next query is written onto that same
// connection while the first is still running (pipelining). Supabase's pooler can lose a query
// sent that way, and the page then waits forever (the Dec 4 and Dec 5 blank screens; the one
// such query was gameReady() in lib/tokens.ts, added the day of the first outage). So: never
// write sql`...` without a ${value} outside a transaction. If a query needs none, pass one of
// its constants as a parameter. Pieces of SQL placed inside another query are fine.

function createPool() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and paste the Supabase connection string.",
    );
  }
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]|host=\//.test(url);
  return postgres(url, {
    prepare: false,
    max: 5,
    // Give up on opening a connection after 10 seconds (the default is 30), so a pooler that
    // isn't answering shows up as an error the deadlines below can handle, not a long wait.
    connect_timeout: 10,
    // Close a connection nobody has used for a minute. Vercel pauses the server between visits;
    // a connection left open across a pause can be dead when the server wakes, and a query sent
    // down a dead connection never gets an answer. Reopening one takes a fraction of a second.
    idle_timeout: 60,
    ssl: isLocal ? false : "require",
  });
}

// Reuse the pool across hot reloads in development.
const globalForDb = globalThis as unknown as { sql?: postgres.Sql };
let pool = globalForDb.sql ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.sql = pool;

// `sql` always points at the current pool. Everything imports this one name, so when
// resetPool() swaps the pool underneath, no other file has to know.
export const sql = new Proxy(function () {} as unknown as postgres.Sql, {
  apply: (_target, _self, args) => Reflect.apply(pool as unknown as (...a: unknown[]) => unknown, undefined, args),
  get: (_target, prop) => Reflect.get(pool, prop),
});

// Throw the pool away and start a new one. For when a query has stopped answering: a stuck
// connection would otherwise keep swallowing the queries queued behind it. Queries already
// running on the old pool get 5 seconds to finish, then its connections are closed.
export function resetPool(why: string): void {
  console.error(`Database pool reset: ${why}`);
  const old = pool;
  pool = createPool();
  if (process.env.NODE_ENV !== "production") globalForDb.sql = pool;
  old.end({ timeout: 5 }).catch(() => {});
}

export class DeadlineError extends Error {}

// Give a piece of database work a deadline. If it hasn't answered in `ms`, stop waiting, reset
// the pool, and throw DeadlineError, so one stuck query costs a few seconds instead of leaving
// the page blank until the server gives up (the Dec 4 and Dec 5 outages). Callers decide what a
// miss means: optional work (milestones, tokens, secrets) is skipped; a page's own data throws
// to the "Couldn't load this page" screen, where "Try again" gets the fresh pool.
export async function withDeadline<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      resetPool(`${label} did not answer in ${ms} ms`);
      reject(new DeadlineError(`${label} timed out after ${ms} ms`));
    }, ms);
  });
  // The abandoned work may still fail later (its connection gets closed): that is expected.
  work.catch(() => {});
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

// How long optional work (milestones, tokens, secrets) may take before a page moves on without
// it, and how long a page's own data may take before it shows the error screen. Normal is well
// under a second.
export const OPTIONAL_DB_MS = 4_000;
export const PAGE_DB_MS = 8_000;

// Postgres error codes the app turns into friendly messages.
export const PG_UNIQUE_VIOLATION = "23505";
export const PG_CHECK_VIOLATION = "23514";
export const PG_UNDEFINED_COLUMN = "42703"; // the query names a column the table doesn't have yet

export function pgErrorCode(err: unknown): string | undefined {
  return typeof err === "object" && err !== null && "code" in err
    ? String((err as { code: unknown }).code)
    : undefined;
}
