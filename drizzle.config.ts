import type { Config } from 'drizzle-kit';
import * as dotenv from 'dotenv';
dotenv.config();

export default {
  schema: './src/db/schema/index.ts',
  out: './src/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
  // DB is shared with other services (commerce, KYC, onboarding, …).
  // Scope diffing to tables owned by the auth server so push/generate
  // never proposes dropping foreign tables.
  tablesFilter: [
    'organizations',
    'users',
    'sessions',
    'otp_challenges',
    'invitations',
    'departments',
    'teams',
    'team_members_junction',
    'audit_logs',
    'modules',
    'actions',
    'roles',
    'permissions',
    'user_roles',
    'organization_modules',
  ],
  verbose: true,
  strict: true,
} satisfies Config;
