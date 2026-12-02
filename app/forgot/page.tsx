import Link from "next/link";
import { requestPasswordReset } from "@/app/actions";
import { ForgotForm } from "@/components/forms";
import { Alert, Card, titleClass } from "@/components/ui";

// Step 1 of a password reset: ask for the email. /auth/confirm sends people back here with
// ?link=expired when a reset link was too old or already used.
export default async function ForgotPage({ searchParams }: { searchParams: Promise<{ link?: string }> }) {
  const expired = (await searchParams).link === "expired";
  return (
    <div className="mx-auto max-w-md py-8">
      <Card>
        <h1 className={titleClass}>Reset your password</h1>
        <p className="mt-1 mb-4 text-sm text-muted text-pretty">
          Enter the email you sign in with. We&apos;ll send a link to pick a new password.
        </p>
        {expired && (
          <div className="mb-4">
            <Alert ok={false}>That reset link expired or was already used. Send a new one.</Alert>
          </div>
        )}
        <ForgotForm action={requestPasswordReset} />
        <p className="mt-4 text-center text-sm">
          <Link href="/login" className="font-medium text-muted underline-offset-4 hover:text-foreground hover:underline">
            Back to sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}
