import { pgTable, uuid, varchar, text, timestamp, pgEnum, index } from 'drizzle-orm/pg-core';

export const orgTypeEnum = pgEnum('org_type', ['supplier', 'factory', 'buyer', 'internal', 'warehouse']);
export const orgStatusEnum = pgEnum('org_status', ['active', 'suspended', 'closed']);
export const orgSourceEnum = pgEnum('org_source', ['self_registered', 'admin_created']);

export const organizations = pgTable(
  'organizations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    orgType: orgTypeEnum('org_type').notNull(),
    // No .references() — circular FK with users; enforced at migration level
    ownerUserId: uuid('owner_user_id'),
    status: orgStatusEnum('status').notNull().default('active'),
    source: orgSourceEnum('source').notNull().default('self_registered'),
    createdByUserId: uuid('created_by_user_id'),
    notes: text('notes'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    nameIdx: index('org_name_idx').on(t.name),
    statusIdx: index('org_status_idx').on(t.status),
    orgTypeIdx: index('org_org_type_idx').on(t.orgType),
    ownerIdx: index('org_owner_idx').on(t.ownerUserId),
    sourceIdx: index('org_source_idx').on(t.source),
    deletedAtIdx: index('org_deleted_at_idx').on(t.deletedAt),
  }),
);

export type Organization = typeof organizations.$inferSelect;
export type NewOrganization = typeof organizations.$inferInsert;
