import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const checkRateLimitMock = vi.fn();
const findUserByEmailForAuthMock = vi.fn();
const createPasswordResetTokenMock = vi.fn();
const sendPasswordResetEmailMock = vi.fn();
const loggerErrorMock = vi.fn();

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: checkRateLimitMock,
}));

vi.mock('@/lib/db/repositories/userRepository', () => ({
  findUserByEmailForAuth: findUserByEmailForAuthMock,
}));

vi.mock('@/lib/db/repositories/passwordResetRepository', () => ({
  createPasswordResetToken: createPasswordResetTokenMock,
}));

vi.mock('@/lib/email/smtp', () => ({
  sendPasswordResetEmail: sendPasswordResetEmailMock,
}));

vi.mock('@/lib/serverLogger', () => ({
  serverLogger: { error: loggerErrorMock, warn: vi.fn(), info: vi.fn() },
}));

const { POST } = await import('./route');

function request(body: unknown): Request {
  return new Request('https://app.example.test/api/auth/password-reset/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '1.1.1.1' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/password-reset/request', () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.stubEnv('SMTP_HOST', 'smtp.example.test');
    vi.stubEnv('SMTP_PORT', '587');
    vi.stubEnv('SMTP_SECURITY', 'starttls');
    vi.stubEnv('SMTP_USER', '');
    vi.stubEnv('SMTP_PASSWORD', '');
    vi.stubEnv('EMAIL_FROM', 'CocinaCore <no-reply@example.test>');
    vi.stubEnv('APP_PUBLIC_URL', 'https://app.example.test');
    checkRateLimitMock.mockResolvedValue({ success: true, limit: 3, remaining: 2, resetAt: 1 });
    findUserByEmailForAuthMock.mockReset();
    createPasswordResetTokenMock.mockReset();
    sendPasswordResetEmailMock.mockReset();
    loggerErrorMock.mockReset();
  });

  it('returns a generic success for unknown email without sending email', async () => {
    findUserByEmailForAuthMock.mockResolvedValue(null);

    const response = await POST(
      request({ email: 'missing@example.test' }) as unknown as NextRequest
    );

    expect(response.status).toBe(200);
    expect(sendPasswordResetEmailMock).not.toHaveBeenCalled();
  });

  it('creates a reset token and sends email for existing users', async () => {
    findUserByEmailForAuthMock.mockResolvedValue({ id: 'user-1', email: 'user@example.test' });

    const response = await POST(request({ email: 'user@example.test' }) as unknown as NextRequest);

    expect(response.status).toBe(200);
    expect(findUserByEmailForAuthMock).toHaveBeenCalledWith('user@example.test');
    expect(createPasswordResetTokenMock).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' })
    );
    expect(sendPasswordResetEmailMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'user@example.test' })
    );
  });

  it('returns the same generic response for existing and unknown email', async () => {
    findUserByEmailForAuthMock.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@example.test',
    });
    const unknown = await POST(
      request({ email: 'missing@example.test' }) as unknown as NextRequest
    );
    const existing = await POST(request({ email: 'user@example.test' }) as unknown as NextRequest);
    expect(unknown.status).toBe(200);
    expect(existing.status).toBe(200);
    expect(await unknown.json()).toEqual(await existing.json());
    expect(createPasswordResetTokenMock).toHaveBeenCalledOnce();
    expect(sendPasswordResetEmailMock).toHaveBeenCalledOnce();
    expect(createPasswordResetTokenMock.mock.invocationCallOrder[0]).toBeLessThan(
      sendPasswordResetEmailMock.mock.invocationCallOrder[0]
    );
  });

  it.each([
    { label: 'both values absent', host: undefined, sender: undefined },
    { label: 'SMTP host absent', host: undefined, sender: 'CocinaCore <no-reply@example.test>' },
    { label: 'sender absent', host: 'smtp.example.test', sender: undefined },
  ])(
    'returns generic success without lookup when email config is incomplete ($label)',
    async ({ host, sender }) => {
      vi.stubEnv('SMTP_HOST', host);
      if (sender === undefined) delete process.env.EMAIL_FROM;
      else vi.stubEnv('EMAIL_FROM', sender);

      const response = await POST(
        request({ email: 'user@example.test' }) as unknown as NextRequest
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        ok: true,
        message:
          'Si el correo existe en CocinaCore, te enviaremos instrucciones para restablecer la contraseña.',
      });
      expect(findUserByEmailForAuthMock).not.toHaveBeenCalled();
      expect(createPasswordResetTokenMock).not.toHaveBeenCalled();
      expect(sendPasswordResetEmailMock).not.toHaveBeenCalled();
    }
  );

  it('returns a generic success when email sending fails', async () => {
    findUserByEmailForAuthMock.mockResolvedValue({ id: 'user-1', email: 'user@example.test' });
    sendPasswordResetEmailMock.mockRejectedValue(new Error('smtp unavailable'));

    const response = await POST(request({ email: 'user@example.test' }) as unknown as NextRequest);

    expect(response.status).toBe(200);
    expect(createPasswordResetTokenMock).toHaveBeenCalled();
    expect(loggerErrorMock).toHaveBeenCalledWith(
      'auth.password_reset.request_failed',
      expect.objectContaining({ reason: 'unknown_error' })
    );
    const logPayload = loggerErrorMock.mock.calls[0]?.[1] as { requestId?: unknown };
    expect(typeof logPayload.requestId).toBe('string');
    expect(JSON.stringify(loggerErrorMock.mock.calls)).not.toContain('smtp unavailable');
  });

  it('rate limits password reset requests before user lookup', async () => {
    checkRateLimitMock.mockResolvedValue({ success: false, limit: 3, remaining: 0, resetAt: 100 });

    const response = await POST(request({ email: 'user@example.test' }) as unknown as NextRequest);

    expect(response.status).toBe(429);
    expect(findUserByEmailForAuthMock).not.toHaveBeenCalled();
  });

  it('rejects invalid email', async () => {
    const response = await POST(request({ email: 'invalid' }) as unknown as NextRequest);

    expect(response.status).toBe(400);
  });
});
