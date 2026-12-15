"""Builds MULO's Supabase auth email templates, and a preview page with sample values.

Run: python -I build.py <out_dir>
Writes <out_dir>/<key>.html (the template to paste into Supabase, Go variables intact),
<out_dir>/subjects.txt and <out_dir>/preview.html (every email, sample values filled in).
"""

import html
import pathlib
import sys

SITE = "https://getmulo.com"
FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
BG = "#0b0b0e"
SURFACE = "#131318"
RAISED = "#1a1a21"
BORDER = "#26262f"
TEXT = "#f4f4f6"
SECONDARY = "#a8a8b3"
MUTED = "#8a8a96"
ACCENT = "#f2803f"


def paragraph(text: str) -> str:
    return f'<p style="margin:0 0 16px;font-family:{FONT};font-size:16px;line-height:1.6;color:{SECONDARY};">{text}</p>'


def strong(text: str) -> str:
    return f'<strong style="color:{TEXT};font-weight:600;">{text}</strong>'


def button(label: str, href: str) -> str:
    return f"""<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px;">
  <tr>
    <td align="center" bgcolor="{ACCENT}" style="border-radius:12px;background-color:{ACCENT};">
      <a href="{href}" target="_blank" style="display:inline-block;padding:15px 30px;font-family:{FONT};font-size:16px;font-weight:700;line-height:1;color:{BG};text-decoration:none;border-radius:12px;">{label}</a>
    </td>
  </tr>
</table>"""


def fallback(href: str) -> str:
    return f"""<p style="margin:20px 0 0;font-family:{FONT};font-size:13px;line-height:1.6;color:{MUTED};">Button not working? Copy this into your browser:<br>
<a href="{href}" target="_blank" style="color:{SECONDARY};text-decoration:underline;word-break:break-all;">{href}</a></p>"""


def code_block(code: str) -> str:
    return f"""<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px;">
  <tr>
    <td bgcolor="{RAISED}" style="background-color:{RAISED};border:1px solid {BORDER};border-radius:12px;padding:16px 24px;font-family:'SF Mono', Menlo, Consolas, monospace;font-size:28px;font-weight:700;letter-spacing:0.18em;color:{TEXT};">{code}</td>
  </tr>
</table>"""


def note(text: str) -> str:
    return f"""<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
  <tr><td style="border-top:1px solid {BORDER};padding-top:20px;font-family:{FONT};font-size:13px;line-height:1.6;color:{MUTED};">{text}</td></tr>
</table>"""


def page(title: str, preheader: str, heading: str, body: str) -> str:
    # Spacers after the preheader stop mail apps pulling body text into the preview line.
    spacer = "&#8203;&nbsp;" * 40
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>{title}</title>
<style>
  :root {{ color-scheme: dark; supported-color-schemes: dark; }}
  body {{ margin: 0; padding: 0; }}
  @media (max-width: 600px) {{
    .card {{ padding: 32px 24px !important; }}
    .heading {{ font-size: 24px !important; }}
  }}
</style>
</head>
<body style="margin:0;padding:0;background-color:{BG};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">{preheader}{spacer}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{BG}" style="background-color:{BG};">
  <tr>
    <td align="center" style="padding:40px 16px 48px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
        <tr>
          <td style="padding:0 4px 24px;">
            <a href="{SITE}" target="_blank" style="text-decoration:none;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align:middle;"><img src="{SITE}/icon/192" width="36" height="36" alt="" style="display:block;border:0;border-radius:9px;"></td>
                  <td style="vertical-align:middle;padding-left:12px;font-family:{FONT};font-size:20px;font-weight:800;letter-spacing:0.08em;color:{TEXT};">MULO</td>
                </tr>
              </table>
            </a>
          </td>
        </tr>
        <tr>
          <td class="card" bgcolor="{SURFACE}" style="background-color:{SURFACE};border:1px solid {BORDER};border-radius:16px;padding:40px 36px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">
              <tr><td bgcolor="{ACCENT}" style="width:40px;height:4px;line-height:4px;font-size:0;background-color:{ACCENT};border-radius:2px;">&nbsp;</td></tr>
            </table>
            <h1 class="heading" style="margin:0 0 16px;font-family:{FONT};font-size:28px;line-height:1.2;font-weight:800;letter-spacing:-0.01em;color:{TEXT};">{heading}</h1>
{body}
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:28px 16px 0;font-family:{FONT};font-size:12px;line-height:1.7;color:{MUTED};">
            MULO &middot; For Music Lovers<br>
            <a href="{SITE}" target="_blank" style="color:{MUTED};text-decoration:underline;">getmulo.com</a>
            &nbsp;&middot;&nbsp;
            <a href="{SITE}/support" target="_blank" style="color:{MUTED};text-decoration:underline;">Help</a>
            &nbsp;&middot;&nbsp;
            <a href="{SITE}/privacy" target="_blank" style="color:{MUTED};text-decoration:underline;">Privacy</a><br>
            Questions? Write to <a href="mailto:hello@getmulo.com" style="color:{MUTED};text-decoration:underline;">hello@getmulo.com</a>.
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
"""


def confirm_link(kind: str, next_path: str) -> str:
    return "{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=" + kind + "&next=" + next_path


EMAILS = []


def email(key, dashboard, subject, preheader, heading, body):
    EMAILS.append((key, dashboard, subject, page(subject, preheader, heading, body)))


# Confirm sign up: the link the live template already uses, kept exactly.
link = confirm_link("email", "/welcome?intro=1")
email(
    "confirm-sign-up", "Confirm sign up",
    "Confirm your email for MULO",
    "One tap and your MULO account is ready.",
    "Confirm your email",
    paragraph("You're one tap away from your MULO account. Confirm this is your address, then pick a username and start rating.")
    + button("Confirm my email", link)
    + fallback(link)
    + note("The link works once and runs out after an hour. If you didn't join MULO, ignore this email and nothing happens."),
)

link = confirm_link("recovery", "/auth/update-password")
email(
    "reset-password", "Reset password",
    "Reset your MULO password",
    "Choose a new password for your MULO account.",
    "Choose a new password",
    paragraph("Someone asked to reset the password for " + strong("{{ .Email }}") + ". If it was you, choose a new one below.")
    + button("Choose a new password", link)
    + fallback(link)
    + note("The link works once and runs out after an hour. If you didn't ask for this, ignore this email: your password stays as it is."),
)

link = confirm_link("email_change", "/profile/account")
email(
    "change-email-address", "Change email address",
    "Confirm the change to your MULO email",
    "Confirm to finish moving your MULO account to a new address.",
    "Confirm your new email",
    paragraph("Your MULO account is moving from " + strong("{{ .Email }}") + " to " + strong("{{ .NewEmail }}") + ".")
    + paragraph("We've sent this to both addresses. Confirm from each one to finish the change; until then you keep logging in with the old address.")
    + button("Confirm the change", link)
    + fallback(link)
    + note("The link works once and runs out after an hour. Didn't ask for this? Don't confirm, and change your password: someone else may have it."),
)

link = confirm_link("invite", "/welcome?intro=1")
email(
    "invite-user", "Invite user",
    "You're invited to MULO",
    "Rate, review and argue about albums with the people you know.",
    "You're invited to MULO",
    paragraph("MULO is where people rate and review albums, build their GOAT and pick a side in the Daily Versus. Someone wants you on it.")
    + button("Accept the invite", link)
    + fallback(link)
    + note("The link works once and runs out after an hour. Not interested? Ignore this email and no account is made."),
)

link = confirm_link("magiclink", "/")
email(
    "magic-link-or-otp", "Magic link or OTP",
    "Your MULO log-in link",
    "Log in to MULO with one tap.",
    "Log in to MULO",
    paragraph("Use the button to log in as " + strong("{{ .Email }}") + ", or enter this code:")
    + code_block("{{ .Token }}")
    + button("Log me in", link)
    + fallback(link)
    + note("The link and code work once and run out after an hour. If you didn't ask to log in, ignore this email: nobody gets in without it."),
)

email(
    "reauthentication", "Reauthentication",
    "Your MULO confirmation code",
    "Your code to confirm it's you.",
    "Confirm it's you",
    paragraph("Enter this code in MULO to carry on:")
    + code_block("{{ .Token }}")
    + note("The code works once and runs out after an hour. If you didn't ask for it, change your password: someone else may have it."),
)

SAMPLE = {
    "{{ .SiteURL }}": SITE,
    "{{ .TokenHash }}": "pkce_8f2c1e0d9b7a6c5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a",
    "{{ .Email }}": "you@example.com",
    "{{ .NewEmail }}": "new@example.com",
    "{{ .Token }}": "48201736",
}


def main() -> None:
    out = pathlib.Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    subjects, frames = [], []
    for key, dashboard, subject, body in EMAILS:
        (out / f"{key}.html").write_text(body, encoding="utf-8")
        subjects.append(f"{dashboard}\t{subject}")
        sample = body
        for var, value in SAMPLE.items():
            sample = sample.replace(var, value)
        frames.append(
            f'<section><h2>{html.escape(dashboard)} <span>Subject: {html.escape(subject)}</span></h2>'
            f'<iframe srcdoc="{html.escape(sample, quote=True)}"></iframe></section>'
        )
    (out / "subjects.txt").write_text("\n".join(subjects) + "\n", encoding="utf-8")
    (out / "preview.html").write_text(
        "<!DOCTYPE html><html><head><meta charset='utf-8'><title>MULO emails</title><style>"
        "body{margin:0;background:#2a2a33;font:14px system-ui;color:#ddd;display:flex;flex-wrap:wrap;gap:24px;padding:24px}"
        "section{width:600px}h2{font-size:14px;margin:0 0 8px}h2 span{font-weight:400;color:#aaa;margin-left:8px}"
        "iframe{width:600px;height:760px;border:0;border-radius:8px;background:#0b0b0e}</style></head><body>"
        + "".join(frames) + "</body></html>",
        encoding="utf-8",
    )
    print(f"wrote {len(EMAILS)} templates to {out}")


if __name__ == "__main__":
    main()
