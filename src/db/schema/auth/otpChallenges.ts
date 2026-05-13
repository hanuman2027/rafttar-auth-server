import {
  pgTable, uuid, text, integer, timestamp, index,
} from 'drizzle-orm/pg-core';

// No FK to users — OTP can fire before a user row exists (new buyer registering via phone)
export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phone: text('phone').notNull(),
    // SHA-256 of 6-digit OTP — raw OTP never stored
    otpHash: text('otp_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    // Brute-force protection: reject at >= OTP_MAX_ATTEMPTS
    attempts: integer('attempts').notNull().default(0),
  },
  (t) => ({
    phoneIdx: index('otp_phone_idx').on(t.phone),
    expiresIdx: index('otp_expires_at_idx').on(t.expiresAt),
    // Hot lookup: WHERE phone=? AND consumed_at IS NULL
    phoneConsumedIdx: index('otp_phone_consumed_idx').on(t.phone, t.consumedAt),
  }),
);

export type OtpChallenge = typeof otpChallenges.$inferSelect;
export type NewOtpChallenge = typeof otpChallenges.$inferInsert;
