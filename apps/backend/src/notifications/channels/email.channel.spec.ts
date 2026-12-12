import * as nodemailer from 'nodemailer';
import { ConfigService } from '@nestjs/config';
import { EmailChannel } from './email.channel';

describe('EmailChannel SMTP transport security', () => {
  const db = {} as any;
  let createTransport: jest.SpyInstance;

  beforeEach(() => {
    createTransport = jest
      .spyOn(nodemailer, 'createTransport')
      .mockReturnValue({} as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const makeConfig = (values: Record<string, unknown>) =>
    ({
      get: (key: string) => values[key],
    }) as ConfigService;

  it('requires TLS 1.3 for production SMTP connections', () => {
    new EmailChannel(
      makeConfig({
        SMTP_HOST: 'smtp.example.test',
        SMTP_PORT: 587,
        SMTP_SECURE: false,
        NODE_ENV: 'production',
      }),
      db,
    );

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.example.test',
        port: 587,
        secure: false,
        requireTLS: true,
        tls: { minVersion: 'TLSv1.3' },
      }),
    );
  });

  it('allows TLS 1.2 when SMTP_TLS_MIN_VERSION says so', () => {
    new EmailChannel(
      makeConfig({
        SMTP_HOST: 'smtp.example.test',
        SMTP_PORT: 2525,
        SMTP_TLS_MIN_VERSION: 'TLSv1.2',
        NODE_ENV: 'production',
      }),
      db,
    );
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ tls: { minVersion: 'TLSv1.2' } }),
    );
  });

  it('reports a failed connection check without secrets', async () => {
    createTransport.mockReturnValue({
      verify: jest.fn().mockRejectedValue(new Error('Invalid login')),
    } as any);
    const channel = new EmailChannel(
      makeConfig({
        SMTP_HOST: 'smtp.example.test',
        SMTP_PORT: 2525,
        SMTP_USER: 'u',
        SMTP_PASS: 'secret-pass',
        NODE_ENV: 'production',
      }),
      db,
    );
    const result = await channel.verifyConnection();
    expect(result.ok).toBe(false);
    expect(result.error).toBe('Invalid login');
    expect(JSON.stringify(result)).not.toContain('secret-pass');
  });

  it('keeps local Mailpit usable without TLS in development', () => {
    new EmailChannel(
      makeConfig({
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: 1025,
        SMTP_SECURE: false,
        NODE_ENV: 'development',
      }),
      db,
    );

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: '127.0.0.1',
        port: 1025,
        secure: false,
        requireTLS: false,
      }),
    );
    expect(createTransport.mock.calls[0][0]).not.toHaveProperty('tls');
  });
});
