import { redirect } from "next/navigation";
import { updatePassword } from "@/app/actions";
import { ResetForm } from "@/components/forms";
import { Card, titleClass } from "@/components/ui";
import { getSessionUser } from "@/lib/auth";

// Step 3 of a password reset. The email link (via /auth/confirm) has signed the person in, so
// this page only needs the new password. Signed-in people can also open it to change theirs.
export default async function ResetPage() {
  const user = await getSessionUser();
  if (!user) redirect("/forgot?link=expired");
  return (
    <div className="mx-auto max-w-md py-8">
      <Card>
        <h1 className={titleClass}>Pick a new password</h1>
        <p className="mt-1 mb-4 text-sm text-muted text-pretty">
          For <span className="font-medium text-foreground">{user.email}</span>.
        </p>
        <ResetForm action={updatePassword} />
      </Card>
    </div>
  );
}
