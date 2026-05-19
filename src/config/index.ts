import 'dotenv/config';

function required(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env var: ${key}`);
  return val;
}

function optional(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

export const config = {
  env: optional('NODE_ENV', 'development'),
  port: parseInt(optional('PORT', '4000'), 10),
  apiVersion: optional('API_VERSION', 'v1'),
  isDev: optional('NODE_ENV', 'development') === 'development',
  isProd: optional('NODE_ENV', 'development') === 'production',

  db: {
    url: required('DATABASE_URL'),
  },

  redis: {
    url: optional('REDIS_URL', 'redis://localhost:6379'),
  },

  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET'),
    refreshSecret: required('JWT_REFRESH_SECRET'),
    accessExpiresIn: optional('JWT_ACCESS_EXPIRES_IN', '15m'),
    refreshExpiresIn: optional('JWT_REFRESH_EXPIRES_IN', '7d'),
    issuer: optional('JWT_ISSUER', 'rafftar-auth-server'),
    audience: {
      buyer:      optional('JWT_AUDIENCE_BUYER',      'rafftar-buyer'),
      supplier:   optional('JWT_AUDIENCE_SUPPLIER',   'rafftar-supplier'),
      factory:    optional('JWT_AUDIENCE_FACTORY',    'rafftar-factory'),
      onboarding: optional('JWT_AUDIENCE_ONBOARDING', 'rafftar-onboarding'),
      admin:      optional('JWT_AUDIENCE_ADMIN',      'rafftar-admin'),
      warehouse:  optional('JWT_AUDIENCE_WAREHOUSE',  'rafftar-warehouse'),
      platform:   optional('JWT_AUDIENCE_PLATFORM',   'rafftar-platform'),
      refresh:    optional('JWT_AUDIENCE_REFRESH',    'rafftar-auth'),
    },
  },

  azmarq: {
    apiKey: required('AZMARQ_API_KEY'),
    baseUrl: optional('AZMARQ_API_BASE_URL', 'https://api.azmarq.com/v1'),
    senderId: optional('AZMARQ_SENDER_ID', 'RAFFTAR'),
  },

  smtp: {
    host: optional('SMTP_HOST', 'smtp.gmail.com'),
    port: parseInt(optional('SMTP_PORT', '587'), 10),
    secure: optional('SMTP_SECURE', 'false') === 'true',
    user: optional('SMTP_USER', ''),
    pass: optional('SMTP_PASS', ''),
    from: optional('EMAIL_FROM', 'Rafftar <noreply@rafftar.com>'),
  },

  appUrls: {
    buyer:      optional('BUYER_APP_URL',      'http://localhost:3000'),
    supplier:   optional('SUPPLIER_APP_URL',   'http://localhost:3001'),
    factory:    optional('FACTORY_APP_URL',    'http://localhost:3002'),
    onboarding: optional('ONBOARDING_APP_URL', 'http://localhost:3003'),
    admin:      optional('ADMIN_APP_URL',      'http://localhost:3004'),
    warehouse:  optional('WAREHOUSE_APP_URL',  'http://localhost:3005'),
  },

  otp: {
    ttlSeconds: parseInt(optional('OTP_TTL_SECONDS', '120'), 10),
    maxAttempts: parseInt(optional('OTP_MAX_ATTEMPTS', '10'), 10),
  },

  invite: {
    expiresHours: parseInt(optional('INVITE_TOKEN_EXPIRES_HOURS', '72'), 10),
  },

  passwordReset: {
    expiresMinutes: parseInt(optional('PASSWORD_RESET_EXPIRES_MINUTES', '60'), 10),
  },

  cors: {
    allowedOrigins: optional('ALLOWED_ORIGINS', 'http://localhost:3000').split(',').map((o) => o.trim()),
  },

  logging: {
    level: optional('LOG_LEVEL', 'info'),
    dir: optional('LOG_DIR', 'logs'),
  },
} as const;
