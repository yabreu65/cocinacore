# Password recovery over SMTP

CocinaCore owns reset token generation, storage, expiry, single-use redemption and session
revocation. Only delivery changes. Missing or invalid email configuration keeps generic
responses and disables sending. Default token lifetime is 15 minutes; explicit existing
environment overrides are respected. No migration is required.

## Local and staging (Mailpit, never relay)
Include `docker-compose.standalone.mailpit.yml` alongside the normal standalone/local files.
Set `CC_MAILPIT_UI_PORT=8026` for local, `8027` for staging; the UI binds loopback only.
SMTP is on the project's edge network (internal container DNS, no published SMTP port); do not publish it to the host or internet.
Configure the private app env with:
```dotenv
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_SECURITY=mailpit
EMAIL_FROM=CocinaCore <no-reply@example.test>
APP_PUBLIC_URL=http://127.0.0.1:3000
PASSWORD_RESET_TTL_MINUTES=15
```
Use port 4300 for staging. No SMTP credentials in Mailpit mode. Never configure relay.
Treat captured reset messages as sensitive, keep the UI private and use synthetic accounts.
The local UI can be viewed on the host, including via a private SSH tunnel if needed.

## Production (Truobox, separate authorization)
Use SMTP_HOST pointing at the TLS certificate's DNS name, SMTP_PORT (587 for STARTTLS,
465 for implicit TLS, or the configured internal submission port), SMTP_SECURITY=starttls
or tls, EMAIL_FROM, and an HTTPS APP_PUBLIC_URL. SMTP_USER and SMTP_PASSWORD must both
be provided if authentication is required; private network-restricted submission may
omit both. Keep secrets outside Git. No Mailpit or plaintext mode in production.
Before installing Postfix, verify outbound port 25 and provider PTR support, domain,
SPF/DKIM/DMARC, validated TLS, relay restrictions, queue and bounce handling, and actual
delivery to Gmail/Outlook/Yahoo. SMTP acceptance is not proof of inbox delivery.
Use separate app configs for local/staging/prod; the new standalone overlay is optional
and must never be included in production. No changes to existing deployments in F03.
