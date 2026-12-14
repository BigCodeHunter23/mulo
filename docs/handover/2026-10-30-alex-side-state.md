# MULO: what's been done on Alex's side

**For Stephen, and for Stephen's Claude.** Written 30 October 2026, after working
through `for-alex-mulo-access-and-launch.md`. Everything below was done on Alex's
accounts (Supabase, Vercel, Porkbun, the domain) by Alex, with Claude walking him
through each step and verifying afterwards.

---

## 1. The site has moved

**MULO is live at <https://getmulo.com>.** `mulo-plum.vercel.app` still works.

- Bought at Porkbun (auto-renew on, WHOIS privacy on). **DNS stays at Porkbun** —
  an A record for the apex at Vercel's `216.198.79.1`, a CNAME for `www` at
  `cname.vercel-dns.com`, and `www` 308-redirects to the apex.
- DNS was deliberately *not* moved to Vercel's nameservers, because Porkbun's
  free email forwarding lives in its DNS and would have stopped.
- `NEXT_PUBLIC_SITE_URL=https://getmulo.com` is set in Vercel (Production).
- Supabase **Site URL** is `https://getmulo.com`; the redirect list holds
  `https://getmulo.com/**`, the old `mulo-plum.vercel.app` entries and
  `http://localhost:3000/**`. **`mulo://auth/callback` has not been added yet** —
  that's still to do for the app.

## 2. Email actually arrives now

Sign-up confirmations used to come from `onboarding@resend.dev` and land in spam,
which was quietly killing the invite flow.

- `getmulo.com` is verified in **Resend**: DKIM (`resend._domainkey`), SPF via the
  `send` and `rsend` CNAMEs, and DMARC (`_dmarc`, `v=DMARC1; p=none;`).
- Supabase Auth sends through Resend as **`hello@getmulo.com`**.
- `hello@getmulo.com` forwards to Alex's Gmail through Porkbun (free forwarding,
  not a mailbox — it receives, it doesn't send).
- Supabase's **Confirm signup** and **Reset password** templates were changed to
  the `token_hash` form, so links work in any browser rather than only the one
  that asked for the email.

## 3. The keys were all rotated — read this before asking for one

The original `service_role` JWT had been pasted into a chat months ago, so
everything was replaced:

| Key | State |
|---|---|
| Legacy `anon` + `service_role` JWTs | **Disabled** (Supabase → API Keys → legacy tab) |
| `default` secret key | Deleted |
| `server` secret key | Deleted (its value reached a chat window) |
| **`server2`** (`sb_secret_…`) | **In use** — Vercel `SUPABASE_SERVICE_ROLE_KEY` and Alex's `.env.local` |
| **`default`** publishable (`sb_publishable_…`) | **In use** — Vercel `NEXT_PUBLIC_SUPABASE_ANON_KEY` |

**For the iOS app, use the project URL and the publishable key only.** A secret
key must never ship in an app binary. If you need privileged access for scripts
or an Edge Function, ask Alex for **your own** secret key (Supabase → API Keys →
New secret key → name it after you) rather than `server2`, so it can be revoked
on its own. Send it through a shared password-manager vault, not chat or email.

## 4. Migrations

Run against production, in order, through the SQL editor:

| Migration | State |
|---|---|
| 0016 profile and content rules | ✅ run |
| 0017 rate limits | ✅ run |
| 0018 score totals | ✅ run |
| 0019 search indexes | ✅ run |
| 0020 blocks | ✅ run |
| 0021 apple_tokens | ✅ run |
| 0022 artists.bio_url | ✅ run |
| 0023 push notifications | ✅ run |
| 0024 replies | ✅ run |
| 0025 listening diary | ✅ run |

All ten verified from outside on 30 October: every table exists, `artists.bio_url`
is there, and `diary_visible()` answers. **The database is level with master.**

**Gotcha worth knowing: `0016_profile_and_content_rules.sql` cannot be run as
written in Supabase's SQL editor.** It creates a `pg_temp.add_rule()` helper and
calls it in later statements, but the editor runs statements over pooled
connections, so the helper is gone by the next one. It fails *after* adding the
first constraint, so a plain rerun then fails with "constraint already exists".
It was applied instead as a single `do $$ … $$` block looping over a VALUES list
of (table, name, rule) and adding each only `if not exists`. The file in the repo
still has the bug — worth fixing so the next person (or the test project) doesn't
hit it.

**Alex now has you as an Administrator on the Supabase organisation**, so you can
run migrations yourself from here. Please do — every database change going
through Alex pasting SQL by hand is how the project ended up five migrations
behind the code.

## 5. Shipped on the website since the hardening work

All merged to master and live:

- **Account settings** at `/profile/account` — change password, change email,
  download your data as JSON, delete your account. Each re-checks the current
  password. The three actions are covered in `test/actions-auth.test.ts`.
- **Blocking** (migration 0020) — hides both ways across feeds, reviews, people
  lists and profiles, and ends following in both directions.
- **`/u/<name>/taste`** — how somebody rates against everybody else, falling back
  to the MusicBrainz starting score where MULO hasn't enough overlap of its own.
- **Receipts** — a score untouched for 30 days resurfaces on the home page.
- **Friends' scores on tracklists, album pages and cards**.
- **Privacy policy and terms** at `/privacy` and `/terms`. The facts they turn on
  live in `src/lib/legal.ts`: operator *Alex Bacskos*, contact
  *hello@getmulo.com*, minimum age 13, NSW law. A footer links both, and the
  sign-up form says joining means agreeing to them.

## 6. Signed-out visitors see much less than they did

This was a deliberate change on 23 October, so don't "fix" it back:

- **Lists are signed-in only** — `/lists`, `/lists/[id]` and `/u/<name>/lists`
  redirect to the login with a return path. The Lists row on Discover and home,
  "On these lists" on an album, and the lists section on a profile all render
  nothing for a signed-out visitor.
- **No activity feed when signed out** — the "Just rated" section, and its
  skeleton placeholder, are gone for anybody without an account.
- **Profiles are reduced, not locked** — a signed-out visitor sees name, picture,
  Raised On, the counts and the GOAT, with the ratings timeline replaced by a
  join prompt and the top shelf hidden. Reduced rather than locked on purpose, so
  invite links and milestone share cards still land somewhere real.
- Albums, artists, charts and share cards stay public: that's how people arrive.
- `src/lib/access.test.ts` and `e2e/access.spec.ts` previously asserted lists were
  public. Both were updated — that assertion was the old default, not a decision.

## 7. Still to do, and who it's waiting on

**Waiting on an Apple Developer account and a Google Cloud OAuth client** (neither
exists yet), so none of this is configured:

- Vercel env vars: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`,
  `APPLE_SERVICES_ID`, `APPLE_BUNDLE_ID`, `APPLE_TOKEN_KEY`.
  `ADMIN_EMAILS` already exists (set in September) — worth checking it lists
  whoever will read `/admin/reports` daily, since the terms promise 24 hours.
- Supabase Auth providers: Apple off, Google off, Facebook off.
- `mulo://auth/callback` is **not** in the redirect allow-list yet.

**Vercel access:** the team is on **Hobby**, which doesn't allow members at all.
So either Alex does the Vercel steps, or the team moves to Pro. Worth knowing for
the merge rule in your doc: on Hobby a private repo only deploys commits authored
by the account owner — though the repo is currently public (see below), and
recent merges have deployed fine.

**GitHub:** `stsanoudakis` was already a collaborator with write access.

## 8. Two things Alex would like your view on

1. **The repo is public.** `github.com/BigCodeHunter23/mulo` is visible to anyone.
   Nobody is sure that was deliberate. If it stays public, consider removing
   `docs/hardening-audit.md` — a public, ranked list of where the security was
   weak, plus the exact rate limits, the admin route and every RLS policy, is
   free reconnaissance. If it wasn't deliberate: Settings → Danger Zone → make it
   private. Collaborator access and Vercel deploys are unaffected.

2. **Supabase says the organisation exceeded its quota**, and the dashboard warns
   that **projects will be restricted from 20 November 2026** if it stays over.
   Nobody has diagnosed it yet. The likeliest cause is egress: roughly 25,000 of
   the 33,000 albums still load their covers from the Cover Art Archive rather
   than MULO's own storage. Worth looking at before the app launches, because a
   restricted project is a dead app. Either reduce usage or move to Pro ($25/mo).

## 9. Where the app actually is, as of today

Honest numbers, straight from the database:

- **8 accounts**, of which 5 are real people and 3 are test accounts.
- **718 ratings** — 121 albums, 44 artists, 553 songs. **Alex is 690 of them.**
- 11 follows, 1 list, 14 Versus picks, 2 takes, 8 reactions, 1 invite sent,
  **0 reports**.
- The last album rating was **24 September**. Three of the five real people have
  rated nothing.
- Catalogue: 2,862 artists, 33,213 albums, 429,063 songs.

None of that is a verdict on the product — until this week an invite email landed
in spam from a stranger's address pointing at `mulo-plum.vercel.app`. All of that
is fixed now, and the app has never actually been put in front of anybody.

## 10. How Claude has been working on this repo

- Branch, run `npm run check` and `npm run build`, then merge only when Alex says
  so. `master` deploys to production on push.
- Migrations get run **before** the code that needs them. That ordering slipped
  once and left the charts empty for a week.
- Database changes mean `npm run db:types` and committing the result.
- Verification is done from outside: `curl` against getmulo.com for pages and
  status codes, and small read-only Node scripts using `--env-file=.env.local` to
  probe the schema. Nothing is written to the live database except migrations.
- Alex is not a developer. Anything needing a dashboard gets click-by-click
  instructions and a direct link, and secrets never go into chat — he pastes them
  straight into Vercel or Supabase.
