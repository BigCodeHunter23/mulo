# Handover notes

Notes written on Alex's side — the work that happens in dashboards rather than
in the codebase: domain and email, Supabase and Vercel accounts, key rotation,
migrations run by hand, and the two outages. Newest last.

| File | Covers |
|---|---|
| `2026-10-30-alex-side-state.md` | Domain and email move to getmulo.com, full key rotation, migrations 0016–0025, signed-out privacy changes, app numbers |
| `2026-11-14-outage-options.md` | The November outage: what tripped Vercel, verified state, options A/B/C |
| `2026-12-15-back-up-deploy-needed.md` | Back online, data intact after the Supabase pause, and the deploy still outstanding |

Figures in these were verified from outside the dashboards — HTTP requests
against getmulo.com and read-only queries through the Supabase REST API.
