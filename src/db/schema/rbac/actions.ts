import {
  pgTable, uuid, varchar, timestamp, uniqueIndex,
} from 'drizzle-orm/pg-core';

export const actions = pgTable(
  'actions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Code-level key — never change after seeding
    key: varchar('key', { length: 32 }).notNull().unique(),
    name: varchar('name', { length: 64 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    keyIdx: uniqueIndex('actions_key_idx').on(t.key),
  }),
);

export type Action = typeof actions.$inferSelect;
export type NewAction = typeof actions.$inferInsert;

// ── Seed data keys ───────────────────────────────────────────────────────────
export const ACTION_KEYS = {
  READ: 'read',
  WRITE: 'write',
  DELETE: 'delete',
  APPROVE: 'approve',
  BID: 'bid',
  AWARD: 'award',
  INVITE: 'invite',
  EXPORT: 'export',
} as const;
