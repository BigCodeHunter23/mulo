import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * The app API's social log-ins (`auth/apple`, and `auth/oauth/start` with
 * `auth/oauth/exchange` through the browser): what each hands Supabase and answers.
 */

const caller = vi.hoisted(() => ({ limited: false }));

const auth = vi.hoisted(() => ({ signInWithIdToken: vi.fn() }));
const apple = vi.hoisted(() => ({
  exchangeAppleCode: vi.fn(),
  rememberAppleToken: vi.fn(),
  /** What the browser sign-in kept in `apple_tokens`. */
  upsert: vi.fn(async () => ({ error: null })),
}));

/** The service role: undoing a sign-in to somebody else while confirming it's you. */
const admin = vi.hoisted(() => ({
  signOut: vi.fn(),
  deleteUser: vi.fn(),
  /** What reading the new user's profile answers. */
  profile: { data: null as { id: string } | null, error: null as { message: string } | null },
  /** The profile reads made, as "table.column=value". */
  profileReads: new Array<string>(),
}));

/** Browser sign-ins build their own client over storage the route hands it. */
type OAuthStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};
const oauth = vi.hoisted(() => ({
  storages: new Array<OAuthStorage>(),
  signInWithOAuth: vi.fn(),
  exchangeCodeForSession: vi.fn(),
}));

vi.mock("@/lib/supabase/public", () => ({ createPublicClient: vi.fn(() => ({ auth })) }));
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: vi.fn(
    (_url: string, _key: string, options: { auth: { storage: OAuthStorage } }) => {
      const storage = options.auth.storage;
      oauth.storages.push(storage);
      return {
        auth: {
          signInWithOAuth: (credentials: unknown) => oauth.signInWithOAuth(credentials, storage),
          exchangeCodeForSession: (code: string, more: unknown) =>
            oauth.exchangeCodeForSession(code, more),
        },
      };
    },
  ),
}));
vi.mock("@/lib/rate-limit", async (original) => ({
  ...(await original<typeof import("@/lib/rate-limit")>()),
  allowAddress: vi.fn(async () => !caller.limited),
}));
vi.mock("@/lib/apple", async (original) => ({
  ...(await original<typeof import("@/lib/apple")>()),
  exchangeAppleCode: apple.exchangeAppleCode,
  sealToken: (token: string) => `sealed:${token}`,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      upsert: apple.upsert,
      select: () => ({
        eq: (column: string, value: string) => ({
          maybeSingle: async () => {
            admin.profileReads.push(`${table}.${column}=${value}`);
            return admin.profile;
          },
        }),
      }),
    }),
    auth: { admin: { signOut: admin.signOut, deleteUser: admin.deleteUser } },
  }),
}));
vi.mock("@/lib/apple-tokens", async (original) => ({
  ...(await original<typeof import("@/lib/apple-tokens")>()),
  rememberAppleToken: apple.rememberAppleToken,
}));

import { OTHER_ACCOUNT } from "@/lib/app-api";
import { BAD_REQUEST } from "@/lib/app-route";
import { allowAddress } from "@/lib/rate-limit";
import { TOO_MANY_ATTEMPTS } from "@/lib/auth-input";

const OTHER = "1f9df192-a621-4f54-8850-2c5373b7eac9";
const SESSION = {
  access_token: "access",
  refresh_token: "refresh",
  expires_at: 1_900_000_000,
  user: { id: OTHER, email: "someone@example.com" },
};
const NONCE = "a-raw-nonce-of-enough-length";
/** The account the app is signed in with, confirming it's them. */
const ME = "7d0c1f8e-3b9a-4c2d-9e6f-5a4b3c2d1e0f";
const SECONDS = 1000;
const MINUTES = 60 * SECONDS;
/** `SESSION`, for a user made `ago` milliseconds before now. */
const madeAgo = (ago: number) => ({
  ...SESSION,
  user: { ...SESSION.user, created_at: new Date(Date.now() - ago).toISOString() },
});

/** A JWT shaped like Apple's identity token; Supabase checks it, so the tests don't sign it. */
const jwt = (payload: unknown) =>
  ["{}", JSON.stringify(payload), "sig"]
    .map((part) => Buffer.from(part).toString("base64url"))
    .join(".");
const APPLE_USER = "001234.abcdef0123456789.0123";
const IDENTITY_TOKEN = jwt({ iss: "https://appleid.apple.com", sub: APPLE_USER });

function json(path: string, body: unknown) {
  return new NextRequest(`https://mulo.test/api/app/v1/${path}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  caller.limited = false;
  auth.signInWithIdToken.mockReset();
  apple.exchangeAppleCode.mockReset();
  apple.rememberAppleToken.mockReset();
  apple.upsert.mockClear();
  oauth.storages = [];
  oauth.signInWithOAuth.mockReset();
  oauth.exchangeCodeForSession.mockReset();
  admin.signOut.mockReset().mockResolvedValue({ data: null, error: null });
  admin.deleteUser.mockReset().mockResolvedValue({ data: { user: null }, error: null });
  admin.profile = { data: null, error: null };
  admin.profileReads = [];
  vi.unstubAllEnvs();
  vi.stubEnv("APPLE_BUNDLE_ID", "");
  vi.stubEnv("APPLE_SERVICES_ID", "");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://getmulo.com");
});

describe("POST auth/apple", () => {
  const signIn = async (body: unknown) =>
    (await import("@/app/api/app/v1/auth/apple/route")).POST(json("auth/apple", body));
  const ok = { identityToken: IDENTITY_TOKEN, nonce: NONCE };

  it("hands back the session, asking Supabase to check the token and nonce", async () => {
    auth.signInWithIdToken.mockResolvedValue({ data: { session: SESSION }, error: null });
    const response = await signIn(ok);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, session: SESSION });
    expect(auth.signInWithIdToken).toHaveBeenCalledWith({
      provider: "apple",
      token: IDENTITY_TOKEN,
      nonce: NONCE,
    });
  });

  it("keeps Apple's refresh token when it has the one-time code", async () => {
    vi.stubEnv("APPLE_BUNDLE_ID", "com.mulo.app");
    auth.signInWithIdToken.mockResolvedValue({ data: { session: SESSION }, error: null });
    apple.exchangeAppleCode.mockResolvedValue({ refreshToken: "apple-refresh", sub: APPLE_USER });
    const response = await signIn({ ...ok, authorizationCode: "one-time" });
    expect(response.status).toBe(200);
    expect(apple.exchangeAppleCode).toHaveBeenCalledWith("one-time", "com.mulo.app");
    expect(apple.rememberAppleToken).toHaveBeenCalledWith(OTHER, "apple-refresh", "com.mulo.app");
  });

  it("keeps no token when the code belongs to another Apple user, but still signs in", async () => {
    vi.stubEnv("APPLE_BUNDLE_ID", "com.mulo.app");
    auth.signInWithIdToken.mockResolvedValue({ data: { session: SESSION }, error: null });
    apple.exchangeAppleCode.mockResolvedValue({
      refreshToken: "someone-elses-refresh",
      sub: "009999.fedcba9876543210.9999",
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await signIn({ ...ok, authorizationCode: "someone-elses-code" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, session: SESSION });
    expect(apple.rememberAppleToken).not.toHaveBeenCalled();
    const logged = JSON.stringify(warn.mock.calls);
    expect(warn).toHaveBeenCalled();
    for (const secret of ["someone-elses", APPLE_USER, IDENTITY_TOKEN]) {
      expect(logged).not.toContain(secret);
    }
  });

  it("keeps no token when the identity token's user can't be read", async () => {
    vi.stubEnv("APPLE_BUNDLE_ID", "com.mulo.app");
    auth.signInWithIdToken.mockResolvedValue({ data: { session: SESSION }, error: null });
    apple.exchangeAppleCode.mockResolvedValue({ refreshToken: "apple-refresh", sub: APPLE_USER });
    const response = await signIn({
      ...ok,
      identityToken: jwt({ iss: "x" }),
      authorizationCode: "c",
    });
    expect(await response.json()).toEqual({ ok: true, session: SESSION });
    expect(apple.rememberAppleToken).not.toHaveBeenCalled();
  });

  it("still signs in when Apple won't swap the code", async () => {
    vi.stubEnv("APPLE_BUNDLE_ID", "com.mulo.app");
    auth.signInWithIdToken.mockResolvedValue({ data: { session: SESSION }, error: null });
    apple.exchangeAppleCode.mockResolvedValue(null);
    const response = await signIn({ ...ok, authorizationCode: "one-time" });
    expect(await response.json()).toEqual({ ok: true, session: SESSION });
    expect(apple.rememberAppleToken).not.toHaveBeenCalled();
  });

  it("doesn't try the swap without the bundle id", async () => {
    auth.signInWithIdToken.mockResolvedValue({ data: { session: SESSION }, error: null });
    const response = await signIn({ ...ok, authorizationCode: "one-time" });
    expect(response.status).toBe(200);
    expect(apple.exchangeAppleCode).not.toHaveBeenCalled();
  });

  it("says plainly when Supabase refuses the token", async () => {
    auth.signInWithIdToken.mockResolvedValue({
      data: { session: null },
      error: { message: "Nonces mismatch" },
    });
    const response = await signIn({ ...ok, authorizationCode: "one-time" });
    expect(response.status).toBe(401);
    expect((await response.json()).error).toBe("Apple sign-in didn't work. Try again.");
    expect(apple.exchangeAppleCode).not.toHaveBeenCalled();
  });

  describe("confirming it's them", () => {
    const confirming = { ...ok, authorizationCode: "one-time", expectedUserId: ME };

    beforeEach(() => {
      vi.stubEnv("APPLE_BUNDLE_ID", "com.mulo.app");
      apple.exchangeAppleCode.mockResolvedValue({ refreshToken: "apple-refresh", sub: APPLE_USER });
    });

    it("signs in as before when it's the same account", async () => {
      const mine = { ...SESSION, user: { ...SESSION.user, id: ME } };
      auth.signInWithIdToken.mockResolvedValue({ data: { session: mine }, error: null });
      const response = await signIn(confirming);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, session: mine });
      expect(apple.rememberAppleToken).toHaveBeenCalledWith(ME, "apple-refresh", "com.mulo.app");
      expect(admin.signOut).not.toHaveBeenCalled();
      expect(admin.deleteUser).not.toHaveBeenCalled();
    });

    it("refuses another account, ends its session and keeps no Apple token", async () => {
      auth.signInWithIdToken.mockResolvedValue({
        data: { session: madeAgo(30 * MINUTES) },
        error: null,
      });
      const response = await signIn(confirming);
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ ok: false, error: OTHER_ACCOUNT });
      expect(admin.signOut).toHaveBeenCalledWith("access", "local");
      expect(apple.exchangeAppleCode).not.toHaveBeenCalled();
      expect(apple.rememberAppleToken).not.toHaveBeenCalled();
      // An account that was already there is somebody's, so it stays.
      expect(admin.deleteUser).not.toHaveBeenCalled();
    });

    it("deletes the other account when this sign-in just made it", async () => {
      auth.signInWithIdToken.mockResolvedValue({
        data: { session: madeAgo(5 * SECONDS) },
        error: null,
      });
      const response = await signIn(confirming);
      expect(response.status).toBe(409);
      expect(admin.profileReads).toEqual([`profiles.id=${OTHER}`]);
      expect(admin.deleteUser).toHaveBeenCalledWith(OTHER);
      expect(admin.signOut).toHaveBeenCalledWith("access", "local");
      expect(apple.rememberAppleToken).not.toHaveBeenCalled();
    });

    it("never deletes an account with a profile, however new", async () => {
      admin.profile = { data: { id: OTHER }, error: null };
      auth.signInWithIdToken.mockResolvedValue({
        data: { session: madeAgo(5 * SECONDS) },
        error: null,
      });
      expect((await signIn(confirming)).status).toBe(409);
      expect(admin.deleteUser).not.toHaveBeenCalled();
    });

    it("never deletes an account made more than two minutes ago", async () => {
      auth.signInWithIdToken.mockResolvedValue({
        data: { session: madeAgo(3 * MINUTES) },
        error: null,
      });
      expect((await signIn(confirming)).status).toBe(409);
      expect(admin.profileReads).toEqual([]);
      expect(admin.deleteUser).not.toHaveBeenCalled();
    });

    it("keeps the account when its profile can't be read", async () => {
      admin.profile = { data: null, error: { message: "boom" } };
      vi.spyOn(console, "error").mockImplementation(() => {});
      auth.signInWithIdToken.mockResolvedValue({
        data: { session: madeAgo(5 * SECONDS) },
        error: null,
      });
      expect((await signIn(confirming)).status).toBe(409);
      expect(admin.deleteUser).not.toHaveBeenCalled();
    });

    it("still refuses when the session can't be ended", async () => {
      admin.signOut.mockResolvedValue({ data: null, error: { message: "gone" } });
      vi.spyOn(console, "error").mockImplementation(() => {});
      auth.signInWithIdToken.mockResolvedValue({
        data: { session: madeAgo(30 * MINUTES) },
        error: null,
      });
      const response = await signIn(confirming);
      expect(response.status).toBe(409);
      expect((await response.json()).error).toBe(OTHER_ACCOUNT);
    });

    it("refuses an expected user that isn't an id", async () => {
      const response = await signIn({ ...confirming, expectedUserId: "me" });
      expect(response.status).toBe(400);
      expect(auth.signInWithIdToken).not.toHaveBeenCalled();
    });
  });

  it("refuses a body with no identity token", async () => {
    const response = await signIn({ nonce: NONCE });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(BAD_REQUEST);
    expect(auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it("refuses over the limit before asking Supabase", async () => {
    caller.limited = true;
    const response = await signIn(ok);
    expect(response.status).toBe(429);
    expect((await response.json()).error).toBe(TOO_MANY_ATTEMPTS);
    expect(allowAddress).toHaveBeenCalledWith("social");
    expect(auth.signInWithIdToken).not.toHaveBeenCalled();
  });
});

const KEY = "mulo-app-oauth";
const FLOW = "0123456789abcdef0123456789abcdef";
const SLOT = `${KEY}-flow-${FLOW}-code-verifier`;
const AUTHORIZE = "https://project.supabase.co/auth/v1/authorize?provider=google";
/** The same sign-in, started from MULO's own address (`auth/go`). */
const STARTS_AT = "https://getmulo.com/auth/go?provider=google";

describe("POST auth/oauth/start", () => {
  const start = async (body: unknown) =>
    (await import("@/app/api/app/v1/auth/oauth/start/route")).POST(json("auth/oauth/start", body));
  const google = { provider: "google", redirectTo: "mulo://auth/callback" };

  /** Supabase keeps the verifier in the storage it was given, as auth-js does. */
  function startsSigningIn() {
    oauth.signInWithOAuth.mockImplementation(
      async (_credentials: unknown, storage: OAuthStorage) => {
        storage.setItem(SLOT, JSON.stringify("the-verifier"));
        return { data: { provider: "google", url: AUTHORIZE }, error: null };
      },
    );
  }

  it("hands back the page to open and the state that proves the code is ours", async () => {
    startsSigningIn();
    const response = await start(google);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ ok: true, url: STARTS_AT, state: expect.any(String) });
    expect(JSON.parse(body.state)).toEqual({ [SLOT]: JSON.stringify("the-verifier") });
    expect(oauth.signInWithOAuth).toHaveBeenCalledWith(
      {
        provider: "google",
        options: { redirectTo: "mulo://auth/callback", skipBrowserRedirect: true },
      },
      expect.anything(),
    );
  });

  it("asks Apple for the name and email", async () => {
    startsSigningIn();
    const response = await start({ ...google, provider: "apple" });
    expect(response.status).toBe(200);
    expect(oauth.signInWithOAuth).toHaveBeenCalledWith(
      {
        provider: "apple",
        options: {
          redirectTo: "mulo://auth/callback",
          skipBrowserRedirect: true,
          scopes: "name email",
        },
      },
      expect.anything(),
    );
  });

  it("makes Google ask which account when the app is confirming it's them", async () => {
    startsSigningIn();
    expect((await start({ ...google, confirm: true })).status).toBe(200);
    expect(oauth.signInWithOAuth).toHaveBeenCalledWith(
      {
        provider: "google",
        options: {
          redirectTo: "mulo://auth/callback",
          skipBrowserRedirect: true,
          queryParams: { prompt: "select_account" },
        },
      },
      expect.anything(),
    );
  });

  it("names the signed-in account to Google when confirming", async () => {
    startsSigningIn();
    const loginHint = "someone@example.com";
    expect((await start({ ...google, confirm: true, loginHint })).status).toBe(200);
    expect(oauth.signInWithOAuth).toHaveBeenCalledWith(
      {
        provider: "google",
        options: {
          redirectTo: "mulo://auth/callback",
          skipBrowserRedirect: true,
          queryParams: { prompt: "select_account", login_hint: loginHint },
        },
      },
      expect.anything(),
    );
  });

  it("passes the hint only to Google, and only when confirming", async () => {
    startsSigningIn();
    const loginHint = "someone@example.com";
    await start({ ...google, loginHint });
    await start({ ...google, provider: "apple", confirm: true, loginHint });
    const [plain, appleCall] = oauth.signInWithOAuth.mock.calls.map(
      (call) => (call[0] as { options: Record<string, unknown> }).options,
    );
    expect(plain?.queryParams).toBeUndefined();
    expect(appleCall?.queryParams).toBeUndefined();
    expect(appleCall?.scopes).toBe("name email");
  });

  it("refuses a hint that isn't an email address", async () => {
    startsSigningIn();
    for (const loginHint of ["not an email", `${"a".repeat(250)}@example.com`]) {
      expect((await start({ ...google, confirm: true, loginHint })).status).toBe(400);
    }
    expect(oauth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("refuses a confirm that isn't true or false", async () => {
    startsSigningIn();
    expect((await start({ ...google, confirm: "yes" })).status).toBe(400);
    expect(oauth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("refuses Expo Go's address on a preview too", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    startsSigningIn();
    const redirectTo = "exp://192.168.1.7:8081/--/auth/callback";
    const response = await start({ ...google, redirectTo });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(BAD_REQUEST);
    expect(oauth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("says Facebook isn't available yet", async () => {
    const response = await start({ ...google, provider: "facebook" });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("That sign-in isn't available yet.");
    expect(oauth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("refuses a return address that isn't the app's", async () => {
    for (const redirectTo of [
      "https://evil.example/cb",
      "exp://192.168.1.7:8081/--/auth/callback",
    ]) {
      const response = await start({ ...google, redirectTo });
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe(BAD_REQUEST);
    }
    expect(oauth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("refuses a provider it doesn't know", async () => {
    const response = await start({ ...google, provider: "github" });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(BAD_REQUEST);
  });

  it("refuses over the limit before asking Supabase", async () => {
    caller.limited = true;
    const response = await start(google);
    expect(response.status).toBe(429);
    expect((await response.json()).error).toBe(TOO_MANY_ATTEMPTS);
    expect(allowAddress).toHaveBeenCalledWith("social");
    expect(oauth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("says plainly when Supabase can't start", async () => {
    oauth.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: null },
      error: { message: "Unsupported provider" },
    });
    const response = await start(google);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Couldn't start signing in. Try again.");
  });
});

describe("POST auth/oauth/exchange", () => {
  const exchange = async (body: unknown) =>
    (await import("@/app/api/app/v1/auth/oauth/exchange/route")).POST(
      json("auth/oauth/exchange", body),
    );
  const state = JSON.stringify({
    [SLOT]: JSON.stringify("the-verifier"),
    [`${KEY}-flows-code-verifier`]: JSON.stringify([FLOW]),
    [`${KEY}-code-verifier`]: JSON.stringify("the-verifier"),
  });
  const ok = { code: "the-code", flowId: FLOW, state };
  /** Each token kept, as [user, token, client]. */
  const kept = () =>
    apple.upsert.mock.calls.map((call: unknown[]) => {
      const row = call[0] as { user_id: string; refresh_token: string; client_id: string };
      return [row.user_id, row.refresh_token.replace("sealed:", ""), row.client_id];
    });

  it("swaps the code over the restored state and answers the session", async () => {
    oauth.exchangeCodeForSession.mockResolvedValue({ data: { session: SESSION }, error: null });
    const response = await exchange(ok);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, session: SESSION });
    expect(oauth.exchangeCodeForSession).toHaveBeenCalledWith("the-code", { flowId: FLOW });
    expect(oauth.storages[0]?.getItem(SLOT)).toBe(JSON.stringify("the-verifier"));
  });

  it("finds the flow in the state when the return address didn't carry it", async () => {
    oauth.exchangeCodeForSession.mockResolvedValue({ data: { session: SESSION }, error: null });
    const response = await exchange({ code: "the-code", state });
    expect(response.status).toBe(200);
    expect(oauth.exchangeCodeForSession).toHaveBeenCalledWith("the-code", { flowId: FLOW });
  });

  /** A session whose user first signed up with `first` and has these identities. */
  function signedIn(first: string, token: string | null, ...identities: [string, string][]) {
    return {
      ...SESSION,
      provider_refresh_token: token,
      user: {
        ...SESSION.user,
        app_metadata: { provider: first },
        identities: identities.map(([provider, at]) => ({
          id: `${provider}-id`,
          identity_id: `${provider}-identity`,
          user_id: OTHER,
          provider,
          last_sign_in_at: at,
        })),
      },
    };
  }
  const EARLIER = "2026-10-01T09:00:00.000Z";
  const NOW = "2026-10-27T09:00:00.000Z";

  it("keeps Apple's refresh token, and never hands it to the app", async () => {
    vi.stubEnv("APPLE_SERVICES_ID", "com.mulo.web");
    const session = signedIn("apple", "apple-refresh", ["apple", NOW]);
    oauth.exchangeCodeForSession.mockResolvedValue({ data: { session }, error: null });
    const response = await exchange(ok);
    expect(await response.json()).toEqual({ ok: true, session: SESSION });
    expect(kept()).toEqual([[OTHER, "apple-refresh", "com.mulo.web"]]);
  });

  it("keeps Apple's token for an account first made with email, now signing in with Apple", async () => {
    vi.stubEnv("APPLE_SERVICES_ID", "com.mulo.web");
    const session = signedIn("email", "apple-refresh", ["email", EARLIER], ["apple", NOW]);
    oauth.exchangeCodeForSession.mockResolvedValue({ data: { session }, error: null });
    await exchange(ok);
    expect(kept()).toEqual([[OTHER, "apple-refresh", "com.mulo.web"]]);
  });

  it("never keeps Google's token as Apple's, for an Apple account signing in with Google", async () => {
    vi.stubEnv("APPLE_SERVICES_ID", "com.mulo.web");
    const session = signedIn("apple", "google-refresh", ["apple", EARLIER], ["google", NOW]);
    oauth.exchangeCodeForSession.mockResolvedValue({ data: { session }, error: null });
    const response = await exchange(ok);
    expect(response.status).toBe(200);
    expect(kept()).toEqual([]);
  });

  it("keeps no token for Google, or without the services id", async () => {
    vi.stubEnv("APPLE_SERVICES_ID", "com.mulo.web");
    const google = signedIn("google", "google-refresh", ["google", NOW]);
    oauth.exchangeCodeForSession.mockResolvedValue({ data: { session: google }, error: null });
    await exchange(ok);

    vi.stubEnv("APPLE_SERVICES_ID", "");
    const appleSession = signedIn("apple", "apple-refresh", ["apple", NOW]);
    oauth.exchangeCodeForSession.mockResolvedValue({
      data: { session: appleSession },
      error: null,
    });
    await exchange(ok);

    expect(kept()).toEqual([]);
  });

  describe("confirming it's them", () => {
    /** An Apple sign-in, with Apple's token, for a user made `ago` milliseconds before now. */
    const appleMadeAgo = (ago: number) => {
      const session = signedIn("apple", "apple-refresh", ["apple", NOW]);
      return {
        ...session,
        user: { ...session.user, created_at: new Date(Date.now() - ago).toISOString() },
      };
    };

    beforeEach(() => vi.stubEnv("APPLE_SERVICES_ID", "com.mulo.web"));

    it("signs in as before when it's the same account", async () => {
      const session = appleMadeAgo(30 * MINUTES);
      oauth.exchangeCodeForSession.mockResolvedValue({ data: { session }, error: null });
      const response = await exchange({ ...ok, expectedUserId: OTHER });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, session: SESSION });
      expect(kept()).toEqual([[OTHER, "apple-refresh", "com.mulo.web"]]);
      expect(admin.signOut).not.toHaveBeenCalled();
    });

    it("refuses another account, ends its session and keeps no Apple token", async () => {
      const session = appleMadeAgo(30 * MINUTES);
      oauth.exchangeCodeForSession.mockResolvedValue({ data: { session }, error: null });
      const response = await exchange({ ...ok, expectedUserId: ME });
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ ok: false, error: OTHER_ACCOUNT });
      expect(admin.signOut).toHaveBeenCalledWith("access", "local");
      expect(kept()).toEqual([]);
      expect(admin.deleteUser).not.toHaveBeenCalled();
    });

    it("deletes the other account when this sign-in just made it", async () => {
      const session = appleMadeAgo(10 * SECONDS);
      oauth.exchangeCodeForSession.mockResolvedValue({ data: { session }, error: null });
      const response = await exchange({ ...ok, expectedUserId: ME });
      expect(response.status).toBe(409);
      expect(admin.deleteUser).toHaveBeenCalledWith(OTHER);
      expect(kept()).toEqual([]);
    });

    it("never deletes a new account that already has a profile", async () => {
      admin.profile = { data: { id: OTHER }, error: null };
      const session = appleMadeAgo(10 * SECONDS);
      oauth.exchangeCodeForSession.mockResolvedValue({ data: { session }, error: null });
      expect((await exchange({ ...ok, expectedUserId: ME })).status).toBe(409);
      expect(admin.deleteUser).not.toHaveBeenCalled();
    });

    it("refuses an expected user that isn't an id", async () => {
      const response = await exchange({ ...ok, expectedUserId: "not-a-uuid" });
      expect(response.status).toBe(400);
      expect(oauth.exchangeCodeForSession).not.toHaveBeenCalled();
    });
  });

  it("refuses a state that isn't what start handed out", async () => {
    for (const bad of ["not json", "[]", JSON.stringify({ other: '"x"' })]) {
      const response = await exchange({ ...ok, state: bad });
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe(BAD_REQUEST);
    }
    expect(oauth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("refuses a body with no code", async () => {
    const response = await exchange({ state });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(BAD_REQUEST);
  });

  it("says plainly when Supabase refuses the code", async () => {
    oauth.exchangeCodeForSession.mockResolvedValue({
      data: { session: null },
      error: { message: "invalid flow state" },
    });
    const response = await exchange(ok);
    expect(response.status).toBe(401);
    expect((await response.json()).error).toBe("Couldn't finish signing in. Try again.");
  });

  it("refuses over the limit before asking Supabase", async () => {
    caller.limited = true;
    const response = await exchange(ok);
    expect(response.status).toBe(429);
    expect((await response.json()).error).toBe(TOO_MANY_ATTEMPTS);
    expect(allowAddress).toHaveBeenCalledWith("social");
    expect(oauth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
});
