import {
  pgTable, uuid, varchar, text, boolean, timestamp, pgEnum, index, uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import { organizations } from './organizations';
import { sessions } from './sessions';
import { invitations } from './invitations';

export const userStatusEnum = pgEnum('user_status', ['active', 'invited', 'suspended', 'pending_approval', 'rejected']);
export const accountCreationMethodEnum = pgEnum('account_creation_method', [
  'self_registered',
  'admin_created',
  'team_invite',
]);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').references(() => organizations.id, { onDelete: 'restrict' }),
    email: varchar('email', { length: 255 }).notNull().unique(),
    phone: varchar('phone', { length: 20 }).unique(),
    passwordHash: text('password_hash'),
    fullName: varchar('full_name', { length: 255 }),
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    isEmailVerified: boolean('is_email_verified').notNull().default(false),
    isPhoneVerified: boolean('is_phone_verified').notNull().default(false),
    hasBuyerAccess: boolean('has_buyer_access').notNull().default(false),
    hasSellerAccess: boolean('has_seller_access').notNull().default(false),
    hasWarehouseAccess: boolean('has_warehouse_access').notNull().default(false),
    hasSupplierAccess: boolean('has_supplier_access').notNull().default(false),
    hasFactoryAccess: boolean('has_factory_access').notNull().default(false),
    hasOnboardingAccess: boolean('has_onboarding_access').notNull().default(false),
    status: userStatusEnum('status').notNull().default('invited'),
    twoFaEnabled: boolean('two_fa_enabled').notNull().default(false),
    twoFaSecret: text('two_fa_secret'),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    // Self-FK: safe because nullable + same-table
    createdByUserId: uuid('created_by_user_id'),
    accountCreationMethod: accountCreationMethodEnum('account_creation_method')
      .notNull()
      .default('self_registered'),
    // Legacy invite flow — new code uses invitations table
    inviteToken: varchar('invite_token', { length: 255 }).unique(),
    inviteTokenExpiresAt: timestamp('invite_token_expires_at', { withTimezone: true }),
    inviteForOrgId: uuid('invite_for_org_id').references(() => organizations.id),
    inviteIntendedRole: varchar('invite_intended_role', { length: 50 }),
    // Password reset
    passwordResetTokenHash: text('password_reset_token_hash'),
    passwordResetExpires: timestamp('password_reset_expires', { withTimezone: true }),
    // Email verification token
    emailVerificationToken: varchar('email_verification_token', { length: 255 }),
    emailVerificationExpires: timestamp('email_verification_expires', { withTimezone: true }),
    // Soft delete — never hard-delete (financial/legal)
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    emailIdx: uniqueIndex('users_email_idx').on(t.email),
    phoneIdx: uniqueIndex('users_phone_idx').on(t.phone),
    orgIdx: index('users_org_idx').on(t.organizationId),
    statusIdx: index('users_status_idx').on(t.status),
    isActiveIdx: index('users_is_active_idx').on(t.isActive),
    buyerIdx: index('users_buyer_access_idx').on(t.hasBuyerAccess),
    sellerIdx: index('users_seller_access_idx').on(t.hasSellerAccess),
    warehouseIdx: index('users_warehouse_access_idx').on(t.hasWarehouseAccess),
    supplierIdx: index('users_supplier_access_idx').on(t.hasSupplierAccess),
    factoryIdx: index('users_factory_access_idx').on(t.hasFactoryAccess),
    onboardingIdx: index('users_onboarding_access_idx').on(t.hasOnboardingAccess),
    deletedAtIdx: index('users_deleted_at_idx').on(t.deletedAt),
    inviteTokenIdx: uniqueIndex('users_invite_token_idx').on(t.inviteToken),
    inviteExpIdx: index('users_invite_exp_idx').on(t.inviteTokenExpiresAt),
    emailVerificationTokenIdx: uniqueIndex('users_email_verification_token_idx').on(t.emailVerificationToken),
    passwordResetTokenHashIdx: uniqueIndex('users_password_reset_token_hash_idx').on(t.passwordResetTokenHash),
  }),
);

export const usersRelations = relations(users, ({ one, many }) => ({
  organization: one(organizations, { fields: [users.organizationId], references: [organizations.id] }),
  sessions: many(sessions),
  sentInvitations: many(invitations, { relationName: 'invitedBy' }),
  resultingInvitations: many(invitations, { relationName: 'resultingUser' }),
}));

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
