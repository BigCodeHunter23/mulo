# MULO outage: what the dashboards actually say, and our options

**For Stephen. 14 November 2026.** Alex got into the Vercel usage page. This is
what it shows, what I verified from outside, and the routes back up.

---

## 1. What tripped Vercel

**Paused 3 November.** Two limits went over, both compute:

| Metric | Used | Hobby limit | |
|---|---|---|---|
| Fluid Active CPU | 11h 56m | 4h | **3× over** |
| Function Invocations | 1.4M | 1M | **over** |
| Fast Origin Transfer | 9.31 GB | 10 GB | near |
| CDN Requests | 696K | 1M | under |
| Fluid Provisioned Memory | 71.1 GB-Hrs | 360 GB-Hrs | under |
| Fast Data Transfer | **7.07 GB** | **100 GB** | **barely touched** |
| ISR Reads | **875** | **1M** | **effectively zero** |

**It was not bandwidth.** Fast Data Transfer used 7 GB of 100. The site didn't
serve too much — the server did too much work per request.

**ISR Reads at 875 of 1M is the finding that matters.** Nothing was being
cached. Every one of the ~243,000 signed-out page loads ran a full fresh render
with its ~15 database queries behind it. That is the mechanism, and it's exactly
what your caching work addresses.

The two outages are one event: Vercel paused on 3 November, stopped making
requests, and Supabase egress dropped to zero the same day.

## 2. State as of today

- **getmulo.com → `402 DEPLOYMENT_DISABLED`.** Also `/support`, `/robots.txt`.
- **Supabase is hard-restricted, not just warned.** The REST API returns
  `402 Payment Required` on every table — `profiles`, `ratings`,
  `artist_ratings`, `versus_takes`, `lists`, `follows`, `diary_entries`. It
  won't answer a read with the service key.
- **Last successful deploy: 1 November** (`fix: a take asks to try again when
  the pick can't be read…`). None of the crawler or caching work has ever run in
  production.
- **`master` head is `b7c3dab`, unchanged since 9 November.**

## 3. Our options

The site needs Vercel *and* Supabase. **Fixing one alone brings nothing back** —
Vercel unpaused with Supabase restricted serves pages that can't read data;
Supabase lifted with Vercel paused serves nothing at all.

### Option A — upgrade both to Pro

- Site back the same day.
- Your fixes go live and finally run against real traffic, so the egress and
  CPU numbers become measurable instead of theoretical.
- Unblocks you: you can verify your own work rather than waiting on Alex.
- Vercel Pro also brings **Vercel Firewall with custom rules**, which blocks at
  the edge *before* a function runs — see the open question in section 6.
- Vercel Pro allows team members, so you can be added directly.
- Vercel Pro removes the Hobby rule that a private repo only deploys commits
  authored by the account owner. Relevant if the repo goes private (section 7).

### Option B — upgrade neither, wait it out

- **Supabase** resets on its billing cycle, **30 November**.
- **Vercel** is a rolling 30-day window; the spike ran 30 Oct – 2 Nov, so it
  should clear around **2 December**. Vercel's docs say a pause can last up to
  30 days.
- Realistic return: **early December.**
- Costs nothing, but nothing is verifiable until then — the fixes stay untested,
  and you're blocked for roughly three more weeks.
- No risk of a repeat in the meantime, since nothing is being served.

### Option C — ask Vercel support to lift the pause early

- Free. Explain it was crawler traffic and the fix is built and ready to deploy.
- Uncertain, and it's Hobby, so no support SLA.
- **Doesn't solve Supabase**, which still needs Option A or B for that half.
- Worth doing in parallel with either option rather than instead of them.

## 4. When it deploys: use `b7c3dab`, not `78e260f`

Your handover named `78e260f`. Master has moved — seven commits landed on
9 November, newest `b7c3dab`. Both are confirmed ancestors of master; `b7c3dab`
is the one to ship.

Vercel's **Redeploy** rebuilds the commit that deployment came from, which is
currently the 1 November one. The commit hash on the new deployment must read
`b7c3dab`. If it doesn't, we'll push an empty commit to force a fresh build.

## 5. Safety net if the deploy stalls

Migration 0027 has already run on the live database. If the 1 November code goes
live against it, nobody can save a review, bio, take or list. Only if that
happens:

```sql
grant insert, update on public.profiles, public.ratings, public.artist_ratings,
  public.versus_takes, public.lists, public.list_items to authenticated;
```

Not to be run otherwise — it loosens what 0027 deliberately tightened.

## 6. Open questions for you

**1. Does the proxy still cost an invocation?**
`src/proxy.ts` blocks crawlers first thing, before the session, render or
database — your comment says *"First, so it costs nothing."* That should kill
the CPU overage outright. But the proxy itself runs on every matched request, so
a blocked bot may still count toward **Function Invocations**, which was the
second limit we went over. If so, blocking alone may not hold the invocation
count down at that volume, and Vercel Firewall rules (Pro) would be the lever
that does. Your read?

**2. How confident are you in the headroom?**
Not after a guarantee — just whether you'd expect us to sit comfortably inside
Pro's limits once the caching and crawler blocking are live, or whether it'll be
tight. Your stand-in test showed a repeat signed-out album load going from 12
database requests to 1, which looks decisive, but it hasn't met real traffic.

**3. Anything worth adding before we deploy?**
If we're going to burn a deploy, better to ship everything we want in one go.

## 7. Still open from the last handover

- **The repo is public.** `github.com/BigCodeHunter23/mulo`. Nobody's sure that
  was deliberate. If it stays public, `docs/hardening-audit.md` probably should
  not — it's a ranked list of past weaknesses, the exact rate limits, the admin
  route and every RLS policy.
- **Apple Developer account and Google Cloud OAuth client don't exist yet**, so
  the `APPLE_*` env vars, the Apple/Google providers and `mulo://auth/callback`
  in the redirect list are all still unconfigured.

## 8. Checks once it's Ready

| Check | Expected |
|---|---|
| https://getmulo.com | loads |
| https://getmulo.com/support | support page |
| https://getmulo.com/robots.txt | rules incl. `User-Agent: GPTBot` / `Disallow: /` |
| Album page, signed out | scores and tracklist |
| Signed in: save a review, change a bio | both save |
| Vercel → ISR Reads | climbing well above 875 |
| Vercel → Fluid Active CPU | far below the previous run rate |
| Supabase egress | well under 5 GB/day |

Alex can run these from his end — say the word once it shows Ready.
