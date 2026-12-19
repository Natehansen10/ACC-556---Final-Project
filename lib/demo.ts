// The public demo: anyone can open /demo and look around The Demo Family (sql/15) as Emma, one of
// its fictional people, with no password. The login itself is made by sql/28_demo_visitor.sql.
//
// The visitor is read-only. Every Server Action checks isDemoVisitor() before it writes, and
// proxy.ts keeps the visitor off the pages that change the account (Strava connect, setup, join,
// password reset). Nothing the visitor sees belongs to a real person: every query filters on the
// viewer's family_id, and this family is made-up.
//
// No "server-only" here: proxy.ts imports it too.

export const DEMO_VISITOR_ID = "d0000000-0000-4000-8000-000000000003"; // Emma, The Demo Family
export const DEMO_VISITOR_EMAIL = "emma@demo-family.invalid";

export const READ_ONLY_MESSAGE = "This is a demo family, so changes are turned off.";

export function isDemoVisitor(id: string | null | undefined): boolean {
  return id === DEMO_VISITOR_ID;
}

// Pages that change the login or the family, closed to the visitor (proxy.ts sends them to Today).
export const DEMO_CLOSED_PAGES = ["/strava/", "/setup", "/join/", "/reset", "/forgot"];
