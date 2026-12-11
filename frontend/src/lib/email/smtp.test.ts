import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createTransport, sendMail, close } = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
  close: vi.fn(),
}));
vi.mock('nodemailer', () => ({ default: { createTransport } }));
import { sendPasswordResetEmail } from './smtp';

const input = {
  to: 'user@example.test',
  resetUrl: 'https://app.example.test/reset-password?token=synthetic-token',
};
beforeEach(() => {
  vi.clearAllMocks();
  for (const [key, value] of Object.entries({
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_SECURITY: 'starttls',
    EMAIL_FROM: 'CocinaCore <no-reply@example.test>',
    APP_PUBLIC_URL: 'https://app.example.test',
    SMTP_USER: '',
    SMTP_PASSWORD: '',
  }))
    vi.stubEnv(key, value);
  createTransport.mockReturnValue({ sendMail, close });
  sendMail.mockResolvedValue({ accepted: [input.to], rejected: [] });
});
afterEach(() => vi.unstubAllEnvs());

describe('password reset SMTP delivery', () => {
  it('requires validated TLS and sends both formats with canonical link', async () => {
    await sendPasswordResetEmail(input);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        secure: false,
        requireTLS: true,
        ignoreTLS: false,
        tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
        disableFileAccess: true,
        disableUrlAccess: true,
      })
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: input.to,
        subject: 'Restablecé tu contraseña de CocinaCore',
      })
    );
    const sent: unknown = sendMail.mock.calls[0]?.[0];
    if (!sent || typeof sent !== 'object' || !('text' in sent) || !('html' in sent)) {
      throw new Error('Both message formats required');
    }
    expect(sent.text).toContain(input.resetUrl);
    expect(sent.html).toContain(input.resetUrl);
    expect(close).toHaveBeenCalledOnce();
  });
  it('does not send to a foreign reset origin', async () => {
    await expect(
      sendPasswordResetEmail({
        ...input,
        resetUrl: 'https://evil.example.test/reset-password?token=x',
      })
    ).rejects.toThrow('Invalid reset URL');
    expect(createTransport).not.toHaveBeenCalled();
  });
  it('rejects SMTP recipient refusal and closes the transport', async () => {
    sendMail.mockResolvedValue({ accepted: [], rejected: [input.to] });
    await expect(sendPasswordResetEmail(input)).rejects.toThrow('SMTP did not accept');
    expect(close).toHaveBeenCalledOnce();
  });
  it('closes transport on connection errors', async () => {
    sendMail.mockRejectedValue(new Error('SMTP timeout'));
    await expect(sendPasswordResetEmail(input)).rejects.toThrow('SMTP timeout');
    expect(close).toHaveBeenCalledOnce();
  });
});
