import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/auth/go/route";
import { signInAddress } from "@/lib/oauth";

/**
 * The page the app's browser sheet opens to sign in. It's on MULO's own
 * address, as the iPhone names the first site opened before anything loads.
 */

const AUTHORIZE =
  "https://project.supabase.co/auth/v1/authorize?provider=google&redirect_to=mulo%3A%2F%2Fauth%2Fcallback&code_challenge=abc-123&code_challenge_method=s256";

const open = (address: string) => GET(new NextRequest(address));
const where = (response: Response) => response.headers.get("location");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_stand_in_for_tests");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://getmulo.com");
  vi.stubEnv("VERCEL_ENV", "production");
});

describe("signInAddress", () => {
  it("starts on MULO's own address and ends at Supabase's page unchanged", () => {
    const address = signInAddress(AUTHORIZE);
    expect(address).toMatch(/^https:\/\/getmulo\.com\/auth\/go\?/);
    expect(address).not.toContain("supabase");
    const response = open(address);
    expect(response.status).toBe(307);
    expect(where(response)).toBe(AUTHORIZE);
  });

  it("keeps what was asked of the provider", () => {
    const apple = `${AUTHORIZE.replace("google", "apple")}&scopes=name+email`;
    expect(where(open(signInAddress(apple)))).toBe(apple);
    const confirming = `${AUTHORIZE}&prompt=select_account&login_hint=a%2Bb%40example.com`;
    expect(where(open(signInAddress(confirming)))).toBe(confirming);
  });

  it("leaves an address it doesn't know alone", () => {
    const other = "https://project.supabase.co/somewhere/else?provider=google";
    expect(signInAddress(other)).toBe(other);
  });
});

describe("GET /auth/go", () => {
  const go = (query: string) => open(`https://getmulo.com/auth/go?${query}`);
  const LOGIN = "https://getmulo.com/login";
  const APP = "redirect_to=mulo%3A%2F%2Fauth%2Fcallback";

  it("is never kept by a browser or a cache", () => {
    expect(open(signInAddress(AUTHORIZE)).headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    ["nothing asked for", ""],
    ["no provider", APP],
    ["a provider that's off", `provider=facebook&${APP}`],
    ["no way back", "provider=google"],
    ["a way back to another site", "provider=google&redirect_to=https%3A%2F%2Fevil.example"],
    ["two ways back", `provider=google&${APP}&redirect_to=https%3A%2F%2Fevil.example`],
  ])("sends %s to the log-in page", (_what, query) => {
    expect(where(go(query))).toBe(LOGIN);
  });

  it("only ever forwards to Supabase's sign-in page", () => {
    const response = go(
      `provider=google&${APP}&url=https%3A%2F%2Fevil.example&next=//evil.example`,
    );
    expect(where(response)).toMatch(/^https:\/\/project\.supabase\.co\/auth\/v1\/authorize\?/);
  });
});
