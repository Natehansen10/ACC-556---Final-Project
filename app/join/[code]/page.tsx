import Link from "next/link";
import { redirect } from "next/navigation";
import { Avatar, Card, buttonClass, secondaryButtonClass, titleClass } from "@/components/ui";
import { getCurrentMember, getSessionUser } from "@/lib/auth";
import { cleanInviteCode, familyForCode } from "@/lib/family";

// An invite link: /join/ABCD2345. Signed out, it says which family invited you and offers
// "Create an account" or "Sign in" (both carry the code). Signed in without a family, it goes
// straight to setup with the family filled in. Already in a family, it says so.
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const code = cleanInviteCode((await params).code);
  const family = code ? await familyForCode(code) : null;

  if (!family || !code) {
    return (
      <Shell>
        <h1 className={titleClass}>This invite link doesn&apos;t work</h1>
        <p className="mt-2 text-sm text-muted text-pretty">
          It may have been replaced with a new one. Ask whoever sent it for a fresh link.
        </p>
        <Link href="/login" className={`${secondaryButtonClass} mt-5`}>
          Go to sign in
        </Link>
      </Shell>
    );
  }

  const user = await getSessionUser();
  if (user) {
    const me = await getCurrentMember();
    if (!me) redirect(`/setup?code=${code}`);
    if (me.family_id === family.id) redirect("/");
    return (
      <Shell>
        <h1 className={titleClass}>You&apos;re already in a family</h1>
        <p className="mt-2 text-sm text-muted text-pretty">
          You&apos;re in <span className="font-medium text-foreground">{me.family_name}</span>. For now each
          person belongs to one family. To switch to {family.name}, leave yours first on the Family page.
        </p>
        <Link href="/family" className={`${secondaryButtonClass} mt-5`}>
          Open the Family page
        </Link>
      </Shell>
    );
  }

  return (
    <Shell>
      <p className="text-sm font-medium text-muted">You&apos;re invited to</p>
      <h1 className="mt-1 font-display text-[2rem] leading-[1.1] text-balance">{family.name}</h1>
      {family.people > 0 && (
        <div className="mt-4 flex items-center gap-3">
          <span className="flex -space-x-2">
            {family.first_names.map((n, i) => (
              <span key={i} className="rounded-full ring-2 ring-surface">
                <Avatar id={`${family.id}-${i}`} name={n} size={36} />
              </span>
            ))}
          </span>
          <span className="text-sm text-muted text-pretty">
            {family.first_names.slice(0, 3).join(", ")}
            {family.people > 3 ? ` and ${family.people - 3} more` : ""} {family.people === 1 ? "is" : "are"} here.
          </span>
        </div>
      )}
      <p className="mt-4 text-sm text-muted text-pretty">
        Set a goal, check in each day, and cheer each other on.
      </p>
      <div className="mt-5 grid gap-2">
        <Link href={`/login?mode=signup&code=${code}`} className={buttonClass}>
          Create an account
        </Link>
        <Link href={`/login?code=${code}`} className={secondaryButtonClass}>
          I already have an account
        </Link>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-8">
      <Card className="rise">{children}</Card>
    </div>
  );
}
