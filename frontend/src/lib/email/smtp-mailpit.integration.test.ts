import { createHash, randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const { findUser, createToken } = vi.hoisted(() => ({
  findUser: vi.fn(),
  createToken: vi.fn(),
}));
vi.mock('@/lib/db/repositories/userRepository', () => ({ findUserByEmailForAuth: findUser }));
vi.mock('@/lib/db/repositories/passwordResetRepository', () => ({
  createPasswordResetToken: createToken,
}));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true, limit: 3, remaining: 2, resetAt: 1 }),
}));
import { POST } from '@/app/api/auth/password-reset/request/route';

afterEach(() => vi.unstubAllEnvs());

describe.skipIf(process.env.COCINACORE_MAILPIT_TEST !== '1')(
  'real SMTP capture on disposable Mailpit',
  () => {
    it('delivers the reset link and only persists its hash; unknown user sends nothing', async () => {
      const email = `reset-${randomUUID()}@example.test`;
      for (const [key, value] of Object.entries({
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: '1026',
        SMTP_SECURITY: 'mailpit',
        SMTP_USER: '',
        SMTP_PASSWORD: '',
        EMAIL_FROM: 'CocinaCore <no-reply@example.test>',
        APP_PUBLIC_URL: 'http://127.0.0.1:3000',
        PASSWORD_RESET_TTL_MINUTES: '15',
      }))
        vi.stubEnv(key, value);
      const list = async () => {
        const response = await fetch('http://127.0.0.1:8026/api/v1/messages', {
          signal: AbortSignal.timeout(3000),
        });
        expect(response.ok).toBe(true);
        return (await response.json()) as { messages: { ID: string; To: { Address: string }[] }[] };
      };
      const initial = await list();
      expect(initial.messages).toHaveLength(0); // dedicated empty test instance
      const req = (address: string) =>
        new Request('http://127.0.0.1:3000/api/auth/password-reset/request', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: address }),
        }) as NextRequest;
      findUser.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'synthetic-user', email });
      const unknown = await POST(req('unknown@example.test'));
      expect(unknown.status).toBe(200);
      expect((await list()).messages).toHaveLength(0);
      const existing = await POST(req(email));
      expect(existing.status).toBe(200);
      expect(await existing.json()).toEqual(await unknown.json());
      const captured = (await list()).messages;
      expect(captured).toHaveLength(1);
      expect(captured[0].To.map((x) => x.Address)).toEqual([email]);
      const response = await fetch(
        `http://127.0.0.1:8026/api/v1/message/${encodeURIComponent(captured[0].ID)}`
      );
      expect(response.ok).toBe(true);
      const message = (await response.json()) as { Subject: string; Text: string; HTML: string };
      expect(message.Subject).toBe('Restablecé tu contraseña de CocinaCore');
      const link = message.Text.match(
        /http:\/\/127\.0\.0\.1:3000\/reset-password\?token=[A-Za-z0-9_-]+/
      )?.[0];
      // Do not print a recovery link or token, including on failed assertions.
      if (!link || !message.HTML.includes(link))
        throw new Error('Captured link missing or inconsistent');
      const token = new URL(link).searchParams.get('token')!;
      const hash = createHash('sha256').update(token).digest('hex');
      expect(createToken).toHaveBeenCalledOnce();
      const saved = createToken.mock.calls[0][0] as {
        tokenHash: string;
        userId: string;
        expiresAt: Date;
      };
      if (saved.tokenHash !== hash || JSON.stringify(saved).includes(token))
        throw new Error('Token storage contract failed');
      expect(saved.userId).toBe('synthetic-user');
      expect(saved.expiresAt.getTime() - Date.now()).toBeGreaterThan(14 * 60 * 1000);
    });
  }
);
