import {
  pgTable, uuid, varchar, timestamp, pgEnum, index, uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import { organizations } from './organizations';
import { users } from './users';

export const inviteTypeEnum = pgEnum('invite_type', ['admin_invite', 'team_invite']);
export const inviteStatusEnum = pgEnum('invite_status', ['pending', 'accepted', 'expired', 'revoked']);
export const platformAccessEnum = pgEnum('platform_access', ['seller', 'supplier', 'factory', 'buyer', 'both', 'warehouse']);

export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Secure random token in invite URL — hot path on every accept
    token: varchar('token', { length: 255 }).notNull().unique(),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }).notNull(),
    // On acceptance, incoming email MUST match — prevents invite hijacking
    invitedEmail: varchar('invited_email', { length: 255 }).notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    invitedByUserId: uuid('invited_by_user_id')
      .notNull()
      .references(() => users.id),
    inviteType: inviteTypeEnum('invite_type').notNull(),
    intendedRole: varchar('intended_role', { length: 50 }).notNull(),
    // NULL for admin_invite; set for team_invite
    forBusinessId: uuid('for_business_id'),
    platformAccess: platformAccessEnum('platform_access').notNull().default('supplier'),
    status: inviteStatusEnum('status').notNull().default('pending'),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    // NULL until accepted
    resultingUserId: uuid('resulting_user_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    tokenIdx: uniqueIndex('inv_token_idx').on(t.token),
    orgIdx: index('inv_org_idx').on(t.organizationId),
    emailIdx: index('inv_email_idx').on(t.invitedEmail),
    statusIdx: index('inv_status_idx').on(t.status),
    typeIdx: index('inv_type_idx').on(t.inviteType),
    expiresIdx: index('inv_expires_idx').on(t.tokenExpiresAt),
    businessIdx: index('inv_business_idx').on(t.forBusinessId),
  }),
);

export const invitationsRelations = relations(invitations, ({ one }) => ({
  organization: one(organizations, { fields: [invitations.organizationId], references: [organizations.id] }),
  invitedBy: one(users, {
    fields: [invitations.invitedByUserId],
    references: [users.id],
    relationName: 'invitedBy',
  }),
  resultingUser: one(users, {
    fields: [invitations.resultingUserId],
    references: [users.id],
    relationName: 'resultingUser',
  }),
}));

export type Invitation = typeof invitations.$inferSelect;
export type NewInvitation = typeof invitations.$inferInsert;
