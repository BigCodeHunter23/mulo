import { NextResponse, type NextRequest } from "next/server";
import { callbackOrigin } from "@/lib/auth";
import { signInPage } from "@/lib/oauth";

/**
 * Where the app's browser sheet starts signing in (`auth/oauth/start` hands it
 * this address): straight on to Supabase, which sends people to Apple or
 * Google. See `signInAddress` for why it starts here.
 */
export function GET(request: NextRequest) {
  const page = signInPage(request.nextUrl.searchParams) ?? `${callbackOrigin()}/login`;
  return NextResponse.redirect(page, { headers: { "Cache-Control": "no-store" } });
}
