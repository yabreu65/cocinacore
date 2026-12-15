import { test, expect } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';

test('mobile password recovery delivers real SMTP and redeems a link exactly once', async ({
  page,
  baseURL,
}) => {
  test.skip(process.env.COCINACORE_E2E_MAILPIT !== '1', 'Requires isolated Mailpit');
  if (baseURL !== 'http://127.0.0.1:4320' || process.env.COCINACORE_E2E_DISPOSABLE !== 'true') {
    throw new Error('Disposable loopback app required');
  }
  const mailpitPort = process.env.COCINACORE_E2E_MAILPIT_HTTP_PORT ?? '8026';
  if (!['8026', '18026'].includes(mailpitPort))
    throw new Error('Unexpected disposable Mailpit port');
  const mailpitOrigin = `http://127.0.0.1:${mailpitPort}`;
  await page.setViewportSize({ width: 390, height: 844 });
  const user = await signupIsolatedE2EUser(page, 'smtp-mobile');
  await page.context().clearCookies();
  await page.goto('/forgot-password');
  await page.locator('input[name="email"]').fill(user.email);
  await page.getByRole('button', { name: 'Solicitar recuperación' }).click();
  await expect(page.getByRole('status')).toContainText('Si el correo existe');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBeLessThanOrEqual(1);
  const mailbox = await fetch(mailpitOrigin + '/api/v1/messages', {
    signal: AbortSignal.timeout(3000),
  });
  expect(mailbox.ok).toBe(true);
  const list = (await mailbox.json()) as { messages: { ID: string; To: { Address: string }[] }[] };
  const messages = list.messages.filter((m) => m.To.some((r) => r.Address === user.email));
  expect(messages).toHaveLength(1);
  const detail = await fetch(
    mailpitOrigin + '/api/v1/message/' + encodeURIComponent(messages[0].ID),
    { signal: AbortSignal.timeout(3000) }
  );
  expect(detail.ok).toBe(true);
  const message = (await detail.json()) as { Text: string; HTML: string };
  const link = message.Text.match(
    /http:\/\/127\.0\.0\.1:4320\/reset-password\?token=[A-Za-z0-9_-]+/
  )?.[0];
  if (!link || !message.HTML.includes(link)) throw new Error('SMTP reset link missing');
  const nextPassword = 'SyntheticChangedPass123!';
  await page.goto(link);
  await page.locator('input[name="password"]').fill(nextPassword);
  await page.locator('input[name="confirmPassword"]').fill(nextPassword);
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByRole('status')).toContainText('Contraseña actualizada');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBeLessThanOrEqual(1);
  const token = new URL(link).searchParams.get('token');
  const reuse = await page.request.post('/api/auth/password-reset/update', {
    data: { token, password: nextPassword, confirmPassword: nextPassword },
  });
  expect(reuse.status()).toBe(401);
  const oldLogin = await page.request.post('/api/auth/login', {
    data: { email: user.email, password: user.password },
  });
  expect(oldLogin.status()).toBe(401);
  const login = await page.request.post('/api/auth/login', {
    data: { email: user.email, password: nextPassword },
  });
  expect(login.status()).toBe(200);
});
