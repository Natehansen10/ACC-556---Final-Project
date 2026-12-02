import { redirect } from "next/navigation";
import { createFamily, joinFamily, signOut } from "@/app/actions";
import { SetupForms } from "@/components/account-forms";
import { Card, quietButtonClass } from "@/components/ui";
import { getCurrentMember, getSessionUser } from "@/lib/auth";
import { cleanInviteCode, familyForCode } from "@/lib/family";

// Signed in, but not in a family yet: a new account, or someone who left or was removed.
// Join one (an invite link fills in the code) or start one. Everything after this is scoped to
// the family they pick.
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (await getCurrentMember()) redirect("/");

  const code = cleanInviteCode((await searchParams).code ?? "") ?? undefined;
  const family = code ? await familyForCode(code) : null;

  return (
    <div className="mx-auto max-w-md py-6">
      <Card className="rise">
        <h1 className="font-display text-[1.75rem] leading-[1.15] text-balance">Welcome</h1>
        <p className="mt-2 mb-5 text-sm text-muted text-pretty">
          Signed in as <span className="font-medium text-foreground">{user.email}</span>. One more step:
          join your family or start one.
        </p>
        <SetupForms
          join={joinFamily}
          create={createFamily}
          code={family ? code : undefined}
          familyName={family?.name}
        />
      </Card>
      <form action={signOut} className="mt-3 flex justify-center">
        <button type="submit" className={quietButtonClass}>
          Sign out
        </button>
      </form>
    </div>
  );
}
