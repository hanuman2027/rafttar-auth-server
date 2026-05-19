import {
  pgTable, uuid, text, boolean, timestamp, pgEnum, jsonb, varchar, index, uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import { users } from './users';

export const platformEnum = pgEnum('platform', ['buyer', 'seller', 'supplier', 'factory', 'admin', 'warehouse', 'onboarding']);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: platformEnum('platform').notNull(),
    // SHA-256 of raw refresh JWT — raw token never stored
    refreshTokenHash: text('refresh_token_hash').notNull().unique(),
    deviceInfo: jsonb('device_info'),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revoked: boolean('revoked').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdIdx: index('sessions_user_id_idx').on(t.userId),
    platformIdx: index('sessions_platform_idx').on(t.platform),
    userPlatformIdx: index('sessions_user_platform_idx').on(t.userId, t.platform),
    refreshHashIdx: uniqueIndex('sessions_refresh_token_hash_idx').on(t.refreshTokenHash),
    revokedIdx: index('sessions_revoked_idx').on(t.revoked),
    expiresIdx: index('sessions_expires_at_idx').on(t.expiresAt),
  }),
);

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
