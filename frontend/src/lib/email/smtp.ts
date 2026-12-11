import nodemailer from 'nodemailer';
import { getEmailConfig } from './smtp-config';

interface SendPasswordResetEmailInput {
  to: string;
  resetUrl: string;
}

export async function sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<void> {
  const config = getEmailConfig();
  if (!config) throw new Error('Transactional SMTP is not configured.');
  const url = new URL(input.resetUrl);
  if (
    url.origin !== config.publicUrl ||
    url.pathname !== '/reset-password' ||
    !url.searchParams.get('token') ||
    url.username ||
    url.password
  ) {
    throw new Error('Invalid reset URL.');
  }
  const resetUrl = url.toString();
  const htmlUrl = resetUrl
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.security === 'tls',
    requireTLS: config.security === 'starttls',
    ignoreTLS: config.security === 'mailpit',
    ...(config.auth ? { auth: config.auth } : {}),
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  try {
    const result: unknown = await transporter.sendMail({
      from: config.from,
      to: input.to,
      subject: 'Restablecé tu contraseña de CocinaCore',
      html: `<p>Recibimos una solicitud para restablecer tu contraseña de CocinaCore.</p>
        <p><a href="${htmlUrl}">Restablecer contraseña</a></p>
        <p>Este enlace vence pronto. Si no solicitaste este cambio, podés ignorar este correo.</p>`,
      text: `Recibimos una solicitud para restablecer tu contraseña de CocinaCore. Abrí este enlace: ${resetUrl}`,
    });
    if (
      !result ||
      typeof result !== 'object' ||
      !('accepted' in result) ||
      !Array.isArray(result.accepted) ||
      result.accepted.length !== 1 ||
      !('rejected' in result) ||
      !Array.isArray(result.rejected) ||
      result.rejected.length !== 0
    ) {
      throw new Error('SMTP did not accept the reset email.');
    }
  } finally {
    transporter.close();
  }
}
