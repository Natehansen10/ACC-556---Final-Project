// Checks that every Server Action refuses the read-only demo visitor (lib/demo.ts).
// Run: node scripts/check-demo-guard.mjs   (exits 1 and names any action without the check)
import { readFileSync, readdirSync } from "node:fs";

// Actions the visitor may call: signing in or out, the signed-out password and sign-up forms,
// and pinning a person on Today (a cookie in their own browser, no database write).
const ALLOWED = new Set(["signIn", "signOut", "requestPasswordReset", "signUp", "toggleFavorite"]);

const files = readdirSync("app").filter((f) => f.endsWith(".ts")).map((f) => `app/${f}`);
let missing = [];
for (const file of files) {
  const src = readFileSync(file, "utf8");
  if (!/^["']use server["'];/m.test(src)) continue;
  const parts = src.split(/\nexport async function /).slice(1);
  for (const part of parts) {
    const name = part.match(/^\w+/)[0];
    const body = part.split(/\n}\n/)[0];
    if (ALLOWED.has(name)) continue;
    if (!body.includes("isDemoVisitor(")) missing.push(`${file}: ${name}`);
  }
}
if (missing.length) {
  console.error("Server Actions without the demo visitor check:\n  " + missing.join("\n  "));
  process.exit(1);
}
console.log("Every Server Action checks for the demo visitor.");
