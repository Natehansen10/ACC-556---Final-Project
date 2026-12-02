import { headers } from "next/headers";
import {
  leaveFamily,
  removeMember,
  renameFamily,
  resetInviteCode,
  setMemberRole,
} from "@/app/actions";
import { FamilyNameForm, InviteLink } from "@/components/account-forms";
import { ActionButton } from "@/components/forms";
import { Alert, Avatar, Card, PageHeader, titleClass } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { ensureInviteCode, getFamilyPeople } from "@/lib/family";

// The family: the invite link, everyone in it, and (for admins) the family name and who is an
// admin. Anyone can leave. Opened from "Invite" on Today.
export default async function FamilyPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const me = await requireMember();
  const welcome = (await searchParams).welcome === "1";
  const [code, people] = await Promise.all([ensureInviteCode(me.family_id), getFamilyPeople(me.family_id)]);
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}/join/${code}`;
  const isAdmin = me.role === "admin";
  const admins = people.filter((p) => p.role === "admin").length;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <PageHeader title="Family">
        {people.length === 1 ? "Just you so far." : `${people.length} people in ${me.family_name}.`}
      </PageHeader>

      {welcome && <Alert ok>{me.family_name} is ready. Send the invite link to your family.</Alert>}

      <Card className="rise">
        <h2 className={titleClass}>Invite family</h2>
        <p className="mt-1 mb-4 text-sm text-muted text-pretty">
          Anyone with this link can join {me.family_name}. Send it by text or email.
        </p>
        <InviteLink url={url} familyName={me.family_name} />
        <p className="mt-3 text-sm text-muted">
          Or they can tap <span className="font-medium text-foreground">Join a family</span> after signing up and enter{" "}
          <span className="font-mono font-semibold tracking-wider text-foreground">{code}</span>.
        </p>
        {isAdmin && (
          <div className="mt-3 border-t border-divider pt-3">
            <ActionButton
              action={resetInviteCode}
              label="Make a new link"
              pendingLabel="Making…"
              variant="quiet"
              align="start"
              showSuccess
              confirm="Make a new invite link? The old link will stop working for anyone who hasn't joined yet."
            />
          </div>
        )}
      </Card>

      <Card className="rise [animation-delay:80ms]">
        <h2 className={`${titleClass} mb-3`}>Everyone</h2>
        <ul className="flex flex-col divide-y divide-divider">
          {people.map((p) => {
            const isMe = p.id === me.id;
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <Avatar id={p.id} name={p.full_name} size={40} photo={p.avatar_url} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {p.full_name}
                    {isMe && <span className="text-muted"> (you)</span>}
                  </span>
                  <span className="block text-sm text-muted">{p.role === "admin" ? "Admin" : "Member"}</span>
                </span>
                {isAdmin && !isMe && (
                  <span className="-my-1 flex w-full items-center justify-end gap-1 sm:w-auto">
                    {p.role === "member" ? (
                      <ActionButton
                        action={setMemberRole.bind(null, p.id, "admin")}
                        label="Make admin"
                        pendingLabel="Saving…"
                        variant="quiet"
                      />
                    ) : (
                      <ActionButton
                        action={setMemberRole.bind(null, p.id, "member")}
                        label="Remove admin"
                        pendingLabel="Saving…"
                        variant="quiet"
                      />
                    )}
                    <ActionButton
                      action={removeMember.bind(null, p.id)}
                      label="Remove"
                      pendingLabel="Removing…"
                      variant="quiet"
                      confirm={`Remove ${p.full_name} from ${me.family_name}? Their goals and check-ins stay with their account, and they can rejoin with the invite link.`}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-sm text-muted text-pretty">
          Admins can award the monthly prize, add journeys, sync everyone&apos;s Strava, and manage this page.
        </p>
      </Card>

      {isAdmin && (
        <Card className="rise [animation-delay:160ms]">
          <FamilyNameForm action={renameFamily} name={me.family_name} />
        </Card>
      )}

      <div className="flex flex-col items-center gap-1 text-center">
        <ActionButton
          action={leaveFamily}
          label="Leave the family"
          pendingLabel="Leaving…"
          variant="quiet"
          align="start"
          confirm={
            people.length === 1
              ? `Leave ${me.family_name}? You're the only one in it.`
              : `Leave ${me.family_name}? Your goals and check-ins stay with your account. You can rejoin with an invite link.`
          }
        />
        {isAdmin && admins === 1 && people.length > 1 && (
          <p className="text-xs text-muted">You&apos;re the only admin. Make someone else an admin before leaving.</p>
        )}
      </div>
    </div>
  );
}
