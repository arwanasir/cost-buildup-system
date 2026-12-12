import * as joi from 'joi';

export const envValidationSchema = joi.object({
  NODE_ENV: joi
    .string()
    .valid('development', 'test', 'production', 'provision')
    .default('development'),
  PORT: joi.number().port().default(3000),
  FRONTEND_URL: joi
    .string()
    .uri()
    .when('NODE_ENV', {
      is: 'production',
      then: joi.string().required(),
      otherwise: joi.string().default('http://localhost:5173'),
    }),
  // Either DATABASE_URL (managed database) or the POSTGRES_* set (bundled one).
  DATABASE_URL: joi.string().optional(),
  DATABASE_SSL: joi.boolean().optional(),
  DATABASE_SSL_CA: joi.string().optional(),
  // Multi-tenant (SaaS) mode and the first platform operator (the company's own staff).
  MULTI_TENANT: joi.boolean().optional(),
  PRODUCT_NAME: joi.string().max(100).optional(),
  PROVISIONING_API_KEY: joi.string().min(24).optional(),
  PLATFORM_ADMIN_EMAIL: joi.string().email().optional(),
  PLATFORM_ADMIN_PASSWORD: joi.string().min(12).optional(),
  POSTGRES_HOST: joi.string().when('DATABASE_URL', {
    is: joi.exist(),
    then: joi.optional(),
    otherwise: joi.required(),
  }),
  POSTGRES_PORT: joi.number().default(5432),
  POSTGRES_USER: joi.string().when('DATABASE_URL', {
    is: joi.exist(),
    then: joi.optional(),
    otherwise: joi.required(),
  }),
  POSTGRES_PASSWORD: joi.string().allow('').when('DATABASE_URL', {
    is: joi.exist(),
    then: joi.optional(),
    otherwise: joi.required(),
  }),
  POSTGRES_DB: joi.string().when('DATABASE_URL', {
    is: joi.exist(),
    then: joi.optional(),
    otherwise: joi.required(),
  }),

  // In production secrets must be long and random (>= 32 chars).
  JWT_ACCESS_SECRET: joi
    .string()
    .required()
    .when('NODE_ENV', { is: 'production', then: joi.string().min(32) }),
  JWT_ACCESS_EXPIRATION: joi.string().default('15m'),
  JWT_REFRESH_SECRET: joi
    .string()
    .required()
    .when('NODE_ENV', { is: 'production', then: joi.string().min(32) }),
  JWT_REFRESH_EXPIRATION: joi.string().default('30d'),

  MINIO_ENDPOINT: joi.string().when('NODE_ENV', {
    is: 'production',
    then: joi.string().required(),
    otherwise: joi.string().default('localhost'),
  }),
  MINIO_PUBLIC_ENDPOINT: joi.string().uri().optional(),
  MINIO_PORT: joi.number().port().default(9000),
  MINIO_USE_SSL: joi.boolean().default(false),
  MINIO_ROOT_USER: joi.string().required(),
  MINIO_ROOT_PASSWORD: joi.string().required(),
  MINIO_BUCKET: joi.string().default('costbuildup-documents'),
  // Region of an S3-compatible host (Supabase shows it in its S3 settings).
  MINIO_REGION: joi.string().default('us-east-1'),

  SMTP_HOST: joi.string().when('NODE_ENV', {
    is: 'production',
    then: joi.string().required(),
    otherwise: joi.string().default('localhost'),
  }),
  SMTP_PORT: joi.number().port().default(1025),
  SMTP_SECURE: joi.boolean().default(false),
  SMTP_TLS_MIN_VERSION: joi.string().valid('TLSv1.2', 'TLSv1.3').optional(),
  SMTP_USER: joi.string().allow('').optional(),
  SMTP_PASS: joi.string().allow('').optional(),
  SMTP_FROM: joi
    .string()
    .email()
    .when('NODE_ENV', {
      is: 'production',
      then: joi.string().required(),
      otherwise: joi.string().default('noreply@example.com'),
    }),

  // ERP integration is optional: set both values to enable it, neither to run
  // standalone. The placeholder key from .env.example must never reach production.
  ERP_BASE_URL: joi.string().uri().allow('').optional(),
  ERP_API_KEY: joi
    .string()
    .allow('')
    .optional()
    .when('NODE_ENV', {
      is: 'production',
      then: joi.string().allow('').invalid('mock_erp_key'),
    }),
});
