export type SmtpSecurity = 'starttls' | 'tls' | 'mailpit';

interface EmailConfig {
  host: string;
  port: number;
  security: SmtpSecurity;
  from: string;
  publicUrl: string;
  auth?: { user: string; pass: string };
}

function configured(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed !== 'CHANGE_ME' ? trimmed : undefined;
}

// Runtime validation: no implicit plaintext downgrade, no secrets in errors.
export function getEmailConfig(
  env: Readonly<Record<string, string | undefined>> = process.env
): EmailConfig | null {
  const host = configured(env.SMTP_HOST);
  const portText = configured(env.SMTP_PORT);
  const security = configured(env.SMTP_SECURITY);
  const from = configured(env.EMAIL_FROM);
  const publicUrl = configured(env.APP_PUBLIC_URL);
  const user = configured(env.SMTP_USER);
  const pass = configured(env.SMTP_PASSWORD) ? env.SMTP_PASSWORD : undefined;
  if (
    !host ||
    !portText ||
    !from ||
    !publicUrl ||
    !/^[a-z0-9.-]+$/i.test(host) ||
    /[\r\n]/.test(from) ||
    !/^\d+$/.test(portText) ||
    (security !== 'starttls' && security !== 'tls' && security !== 'mailpit') ||
    Boolean(user) !== Boolean(pass)
  )
    return null;
  const port = Number(portText);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) return null;
  let url: URL;
  try {
    url = new URL(publicUrl);
  } catch {
    return null;
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  if (security === 'mailpit') {
    if (
      !['mailpit', '127.0.0.1', 'localhost'].includes(host) ||
      user ||
      pass ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      !['http:', 'https:'].includes(url.protocol)
    )
      return null;
  } else if (url.protocol !== 'https:') return null;
  return {
    host,
    port,
    security,
    from,
    publicUrl: url.origin,
    ...(user && pass ? { auth: { user, pass } } : {}),
  };
}
