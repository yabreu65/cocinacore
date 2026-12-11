import { describe, expect, it } from 'vitest';
import { getEmailConfig } from './smtp-config';

const production = {
  SMTP_HOST: 'smtp.example.test',
  SMTP_PORT: '587',
  SMTP_SECURITY: 'starttls',
  EMAIL_FROM: 'CocinaCore <no-reply@example.test>',
  APP_PUBLIC_URL: 'https://app.example.test',
};
const mailpit = {
  ...production,
  SMTP_HOST: 'mailpit',
  SMTP_PORT: '1025',
  SMTP_SECURITY: 'mailpit',
  APP_PUBLIC_URL: 'http://127.0.0.1:3000',
};

describe('SMTP configuration', () => {
  it('accepts authenticated STARTTLS without modifying password whitespace', () => {
    expect(
      getEmailConfig({ ...production, SMTP_USER: 'sender', SMTP_PASSWORD: ' pass ' })
    ).toMatchObject({
      security: 'starttls',
      port: 587,
      auth: { user: 'sender', pass: ' pass ' },
    });
  });
  it('accepts private-network TLS submission without credentials', () => {
    expect(getEmailConfig({ ...production, SMTP_SECURITY: 'tls', SMTP_PORT: '465' })).toMatchObject(
      {
        security: 'tls',
        port: 465,
      }
    );
  });
  it('accepts local Mailpit on loopback origin without credentials', () => {
    expect(getEmailConfig(mailpit)).toMatchObject({ host: 'mailpit', security: 'mailpit' });
  });
  it.each([
    { SMTP_HOST: '' },
    { SMTP_HOST: 'CHANGE_ME' },
    { SMTP_PORT: '0' },
    { SMTP_PORT: '65536' },
    { SMTP_PORT: '587oops' },
    { SMTP_SECURITY: '' },
    { SMTP_SECURITY: 'none' },
    { SMTP_USER: 'sender' },
    { SMTP_PASSWORD: 'secret' },
    { SMTP_USER: 'sender', SMTP_PASSWORD: 'CHANGE_ME' },
    { EMAIL_FROM: '' },
    { EMAIL_FROM: 'sender@example.test\r\nBcc: other@example.test' },
    { APP_PUBLIC_URL: 'http://app.example.test' },
    { APP_PUBLIC_URL: 'https://user:pass@app.example.test' },
    { APP_PUBLIC_URL: 'https://app.example.test/path' },
    { APP_PUBLIC_URL: 'https://app.example.test?token=x' },
    { APP_PUBLIC_URL: 'https://app.example.test/#frag' },
    { SMTP_SECURITY: 'mailpit', SMTP_HOST: 'mailpit' },
  ])('rejects invalid/incomplete configuration %j', (patch) => {
    expect(getEmailConfig({ ...production, ...patch })).toBeNull();
  });
  it.each([
    { SMTP_HOST: 'smtp.example.test' },
    { APP_PUBLIC_URL: 'http://app.example.test' },
    { SMTP_USER: 'sender', SMTP_PASSWORD: 'secret' },
  ])('rejects unsafe Mailpit configuration %j', (patch) => {
    expect(getEmailConfig({ ...mailpit, ...patch })).toBeNull();
  });
});
