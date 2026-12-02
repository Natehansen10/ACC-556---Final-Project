// Create, view, or delete the app's Strava webhook subscription. Run once after deploying.
// Strava allows one subscription per app.
//
//   STRAVA_CLIENT_ID=... STRAVA_CLIENT_SECRET=... STRAVA_WEBHOOK_VERIFY_TOKEN=... \
//     node scripts/strava-webhook.mjs create https://your-app.vercel.app
//   ... node scripts/strava-webhook.mjs view
//   ... node scripts/strava-webhook.mjs delete <subscription id>
//
// "create" makes Strava call https://your-app.vercel.app/api/strava/webhook right away to check
// the verify token, so deploy (with STRAVA_WEBHOOK_VERIFY_TOKEN set in Vercel) first.

const API = "https://www.strava.com/api/v3/push_subscriptions";
const { STRAVA_CLIENT_ID: id, STRAVA_CLIENT_SECRET: secret, STRAVA_WEBHOOK_VERIFY_TOKEN: verify } = process.env;
const [command, arg] = process.argv.slice(2);

if (!id || !secret) {
  console.error("Set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET first (strava.com/settings/api).");
  process.exit(1);
}

async function main() {
  if (command === "create") {
    if (!arg || !verify) throw new Error("Usage: create <site url>, with STRAVA_WEBHOOK_VERIFY_TOKEN set.");
    const body = new URLSearchParams({
      client_id: id,
      client_secret: secret,
      callback_url: `${arg.replace(/\/$/, "")}/api/strava/webhook`,
      verify_token: verify,
    });
    const res = await fetch(API, { method: "POST", body });
    const json = await res.json();
    console.log(res.status, json);
    if (res.ok) console.log(`\nAdd STRAVA_WEBHOOK_SUBSCRIPTION_ID=${json.id} in Vercel, then redeploy.`);
  } else if (command === "view") {
    const res = await fetch(`${API}?${new URLSearchParams({ client_id: id, client_secret: secret })}`);
    console.log(res.status, await res.json());
  } else if (command === "delete") {
    if (!arg) throw new Error("Usage: delete <subscription id> (see: view).");
    const res = await fetch(`${API}/${arg}?${new URLSearchParams({ client_id: id, client_secret: secret })}`, { method: "DELETE" });
    console.log(res.status, res.status === 204 ? "deleted" : await res.text());
  } else {
    console.log("Commands: create <site url> | view | delete <id>");
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
