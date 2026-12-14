# MULO is back up — but the deploy is still the 1 November build

**For Stephen. 15 December 2026.** Written by Claude, working with Alex. Every
figure below was verified from outside the dashboards, by HTTP request and by
read-only queries against the REST API with the service key.

---

## 1. What the outage actually was

Two separate things, in sequence:

1. **Vercel** paused on 3 November for exceeding Hobby compute — Fluid Active
   CPU at 11h 56m against a 4h limit, and 1.4M function invocations against 1M.
   Not bandwidth: Fast Data Transfer was 7.07 GB of 100 GB. ISR Reads were
   **875 of 1,000,000**, which is the number that confirms your diagnosis —
   effectively nothing was cached, so every signed-out page load ran a full
   fresh render with its database queries behind it.
2. **Supabase then paused itself.** With Vercel returning 402, nothing touched
   the database for weeks, and the free plan pauses a project after about a
   week of inactivity. Its hostname stopped resolving entirely — NXDOMAIN from
   three separate resolvers, while `supabase.co` itself resolved fine.

Vercel's 30-day window rolled off in early December and the site came back by
itself, on the old code. The database stayed paused until Alex resumed it
yesterday.

## 2. Everything survived the pause

Counted through the REST API after the restore:

| Table | Rows | October baseline |
|---|---|---|
| `releases` | **33,400** | 33,213 |
| `artists` | 2,862 | 2,862 |
| `songs` | 429,063 | 429,063 |
| `ratings` | 121 | 121 |
| `artist_ratings` | 44 | 44 |
| `profiles` | 8 | 8 |
| `follows` | 11 | 11 |
| `lists` | 1 | 1 |
| `versus_takes` | 2 | 2 |

Clean restore. No data loss.

## 3. Response times are healthy again

The slowness Alex reported was entirely the dead database — pages hung retrying
it, then rendered near-empty.

| Page | While paused | Now |
|---|---|---|
| `/` | 28.1s | **0.51s** |
| `/discover` | 14.2–28.7s | **0.36s** |
| `/charts` | 0.17s (showing "No albums") | 0.28s |
| `/login` | 0.16s | 0.16s |

## 4. What still needs doing — your part

**`https://getmulo.com/robots.txt` returns 404.** `src/app/robots.ts` is on
master but is not in the deployed build, so production is still running the
**1 November** code: no crawler blocking, no caching, no robots.txt.

You pushed `b7c3dab` on 9 November while Vercel was paused, so that build never
ran. Nothing has re-triggered it since. Alex used Vercel's **Redeploy** button,
but that rebuilds the commit *that deployment* came from — the 1 November one —
so it changed nothing.

**Please push an empty commit to master to trigger a fresh build:**

```bash
git commit --allow-empty -m "chore: deploy" && git push origin master
```

You shouldn't need Vercel access. The Hobby restriction about only deploying the
account owner's commits applies to private repos, and `BigCodeHunter23/mulo` is
public, so your pushes build normally.

**This is time-sensitive.** The site is fast, public and fully crawlable again,
with none of your protections live — the exact conditions that caused the
November blowout. The crawlers that worked through roughly 243,000 page loads in
four days have no reason not to come back.

## 5. How we'll confirm it worked

| Check | Expected |
|---|---|
| `curl -I https://getmulo.com/robots.txt` | `200`, not `404` |
| Body of `/robots.txt` | rules incl. `User-Agent: GPTBot` and `Disallow: /` |
| Vercel → Deployments | new build **Ready**, commit newer than 1 November |
| Vercel → ISR Reads | climbing well above 875 |
| Vercel → Fluid Active CPU | far below the November run rate |
| Supabase egress | well under 5 GB/day |

Alex will confirm the Vercel-side ones; I can verify everything reachable over
HTTP. Tell him when you've pushed.

## 6. Two things worth knowing

**The free Supabase plan will keep doing this.** It pauses after about a week of
inactivity, and a paused project's hostname stops resolving, which takes the
whole app down even if Vercel is perfectly healthy. Any future quiet period has
the same outcome.

**Open questions for you, carried over:**

- Does the crawler block in `src/proxy.ts` still cost a **function invocation**?
  It runs before the session, render and database, which should kill the CPU
  overage outright — but the proxy runs on every matched request, and
  invocations were the second limit we went over. If blocked bots still count,
  blocking alone may not hold that number down at volume.
- The repo is **public**. If that's deliberate, `docs/hardening-audit.md`
  probably shouldn't be in it.
- No Apple Developer account or Google Cloud OAuth client exists yet, so the
  `APPLE_*` env vars, the Apple/Google providers and `mulo://auth/callback` in
  the redirect allow-list are all still unconfigured.
