import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabase } from "@/lib/supabase";

// Step 2 of a password reset: the link in the email lands here. Supabase sends one of two shapes:
//   ?token_hash=...&type=recovery  when the email template links here directly (works on any
//                                  device, even if the email is opened somewhere else)
//   ?code=...                      with Supabase's default template (works in the same browser
//                                  that asked for the email)
// Either way the person is signed in and sent on to `next` (/reset). A bad or old link goes back
// to /forgot with a note.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const code = url.searchParams.get("code");
  // Only paths on this site, never "//evil.com" or a full URL.
  const nextParam = url.searchParams.get("next") ?? "/reset";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/reset";

  const supabase = await createSupabase();
  let ok = false;
  if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  } else if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  }
  return NextResponse.redirect(new URL(ok ? next : "/forgot?link=expired", url.origin));
}
