import { redirect } from "next/navigation";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { keepAppleTokenFrom } from "@/lib/apple-tokens";
import { consumeInviteCookie } from "@/lib/invites";
import { loginPath, safeRedirectPath } from "@/lib/redirects";

const OTP_TYPES = ["signup", "invite", "magiclink", "recovery", "email_change", "email"] as const;

const params = z.object({
  code: z.string().min(1).max(512).optional(),
  token_hash: z.string().min(1).max(512).optional(),
  type: z.enum(OTP_TYPES).optional(),
});

/** The login page, with one of its notices (`NOTICES` in `src/app/login/page.tsx`). */
function loginWith(next: string, notice: "link-expired" | "sign-in-cancelled"): string {
  const login = loginPath(next);
  return `${login}${login.includes("?") ? "&" : "?"}notice=${notice}`;
}

/**
 * Where the website's sign-ins finish: links in Supabase's emails (sign-up
 * confirmation, password reset, email change) and Continue with Apple or
 * Google in the browser.
 *
 * Supabase hands the session over in one of two shapes: a one-time `code` to
 * exchange (Apple, Google and the default email templates), or a `token_hash`
 * to verify (a customised email template). Accept both, so a template change
 * on the dashboard can't silently break the link. A sign-in that was
 * cancelled or refused at Apple or Google comes back with an `error` and no
 * code.
 */
export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const next = safeRedirectPath(search.get("next")) ?? "/";

  // Supabase's own words (`error_description`) are never shown. An email
  // link that has run out comes back this way too (`otp_expired`), and falls
  // through to the expired-link answer below.
  const emailLinkError = search.get("error_code")?.startsWith("otp_") ?? false;
  if (search.has("error") && !search.has("code") && !emailLinkError) {
    redirect(loginWith(next, "sign-in-cancelled"));
  }
  const parsed = params.safeParse({
    code: search.get("code") ?? undefined,
    token_hash: search.get("token_hash") ?? undefined,
    type: search.get("type") ?? undefined,
  });

  if (parsed.success) {
    const { code, token_hash, type } = parsed.data;
    const supabase = await createClient();

    const result = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : token_hash && type
        ? await supabase.auth.verifyOtp({ type, token_hash })
        : null;

    const user = result && !result.error ? result.data.user : null;
    // Secure email change sends a link to both addresses. The first one
    // followed is accepted without a user or a session: halfway, not expired.
    if (type === "email_change" && result && !result.error && !user) {
      redirect("/auth/email-change");
    }
    if (user) {
      // A confirmed sign-up that arrived through somebody's invite link.
      await consumeInviteCookie(user.id);

      // Signed in with Apple in the browser: keep Apple's token, so deleting
      // the account can cancel the link (Apple requires it).
      const session = code && result ? result.data.session : null;
      if (session) await keepAppleTokenFrom(session);
      redirect(next);
    }
  }

  // Expired, already used, or (for the default template) opened in a
  // different browser from the one that asked for it. Supabase has usually
  // confirmed the address by now even so, so logging in is the way on.
  if (next.startsWith("/auth/update-password")) redirect("/auth/reset?expired=1");
  redirect(loginWith(next, "link-expired"));
}
