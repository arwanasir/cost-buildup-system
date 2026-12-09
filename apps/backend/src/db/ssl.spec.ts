import { pgSsl } from './ssl';
import { envValidationSchema } from '../config/env.validation';

describe('pgSsl', () => {
  it('is off outside production and when explicitly disabled', () => {
    expect(pgSsl({ NODE_ENV: 'development' })).toBeUndefined();
    expect(
      pgSsl({ NODE_ENV: 'production', DATABASE_SSL: 'false' }),
    ).toBeUndefined();
  });

  it('verifies certificates in production by default', () => {
    expect(pgSsl({ NODE_ENV: 'production' })).toMatchObject({
      rejectUnauthorized: true,
    });
  });

  it('accepts a custom CA with \\n line breaks', () => {
    const ssl = pgSsl({
      NODE_ENV: 'production',
      DATABASE_SSL_CA:
        '-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----',
    });
    expect(ssl?.ca).toBe(
      '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----',
    );
  });
});

describe('env validation with a managed database', () => {
  const base = {
    NODE_ENV: 'development',
    JWT_ACCESS_SECRET: 'a',
    JWT_REFRESH_SECRET: 'b',
    MINIO_ROOT_USER: 'u',
    MINIO_ROOT_PASSWORD: 'p',
  };

  it('does not require POSTGRES_* when DATABASE_URL is set', () => {
    const { error } = envValidationSchema.validate({
      ...base,
      DATABASE_URL: 'postgresql://u:p@host:5432/db',
    });
    expect(error).toBeUndefined();
  });

  it('still requires a database setting', () => {
    const { error } = envValidationSchema.validate(base);
    expect(error).toBeDefined();
  });
});
