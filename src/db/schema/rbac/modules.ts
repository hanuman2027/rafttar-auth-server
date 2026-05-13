import {
  pgTable, uuid, varchar, text, boolean, integer, timestamp, index, uniqueIndex,
} from 'drizzle-orm/pg-core';

export const modules = pgTable(
  'modules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Code-level key — never change after seeding (string references in code)
    key: varchar('key', { length: 64 }).notNull().unique(),
    name: varchar('name', { length: 255 }).notNull(),
    group: varchar('group', { length: 64 }).notNull(),
    description: text('description'),
    // Global kill switch — FALSE = no org may use this module
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    keyIdx: uniqueIndex('modules_key_idx').on(t.key),
    groupIdx: index('modules_group_idx').on(t.group),
    isActiveIdx: index('modules_is_active_idx').on(t.isActive),
  }),
);

export type Module = typeof modules.$inferSelect;
export type NewModule = typeof modules.$inferInsert;

// ── Seed data keys ───────────────────────────────────────────────────────────
export const MODULE_KEYS = {
  RFQ: 'rfq',
  ORDERS: 'orders',
  KYC: 'kyc',
  CATALOG: 'catalog',
  WAREHOUSE: 'warehouse',
  AUCTION: 'auction',
  RBAC: 'rbac',
  ONBOARDING: 'onboarding',
  FINANCE: 'finance',
  REPORTS: 'reports',
} as const;
