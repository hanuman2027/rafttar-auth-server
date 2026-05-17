import {
  pgTable, uuid, varchar, text, integer, timestamp, pgEnum, index, uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import { organizations } from '../auth/organizations';
import { users } from '../auth/users';
import { permissions } from './permissions';
import { userRoles } from './userRoles';

export const roleTypeEnum = pgEnum('role_type', ['system', 'custom']);
export const roleStatusEnum = pgEnum('role_status', ['active', 'archived']);

export const roles = pgTable(
  'roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // NULL = system-wide template role (applies across orgs)
    // Set  = org-specific role
    organizationId: uuid('organization_id').references(() => organizations.id, { onDelete: 'cascade' }),
    // NULL = org-wide role; Set = scoped to one dept
    // No declared FK to departments (circular import); enforced at migration level
    departmentId: uuid('department_id'),
    // Unique per org via composite index
    key: varchar('key', { length: 64 }).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    type: roleTypeEnum('type').notNull().default('custom'),
    // Hierarchy: lower = more powerful
    // 0=super_admin, 10=admin, 20=dept_lead, 30=custom, 40=analyst/read-only
    level: integer('level').notNull().default(30),
    // Inheritance: child inherits parent permissions unless overridden with granted=false
    parentRoleId: uuid('parent_role_id'), // self-FK — no .references() to avoid circular
    status: roleStatusEnum('status').notNull().default('active'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // Postgres treats NULLs as distinct in unique constraints —
    // app code must guard against duplicate GLOBAL role keys
    orgKeyIdx: uniqueIndex('roles_org_key_idx').on(t.organizationId, t.key),
    orgIdx: index('roles_org_idx').on(t.organizationId),
    typeIdx: index('roles_type_idx').on(t.type),
    statusIdx: index('roles_status_idx').on(t.status),
    levelIdx: index('roles_level_idx').on(t.level),
  }),
);

export const rolesRelations = relations(roles, ({ one, many }) => ({
  organization: one(organizations, { fields: [roles.organizationId], references: [organizations.id] }),
  createdBy: one(users, { fields: [roles.createdByUserId], references: [users.id] }),
  permissions: many(permissions),
  userRoles: many(userRoles),
}));

export type Role = typeof roles.$inferSelect;
export type NewRole = typeof roles.$inferInsert;

// ── System role levels ───────────────────────────────────────────────────────
export const ROLE_LEVELS = {
  SUPER_ADMIN: 0,
  ADMIN: 10,
  DEPT_LEAD: 20,
  CUSTOM: 30,
  READ_ONLY: 40,
  WAREHOUSE_MANAGER: 20,
  WAREHOUSE_OPERATOR: 30,
  WAREHOUSE_VIEWER: 40,
} as const;

// ── System role keys ─────────────────────────────────────────────────────────
export const SYSTEM_ROLE_KEYS = {
  SUPER_ADMIN: 'super_admin',
  ORG_OWNER: 'org_owner',
  ORG_ADMIN: 'org_admin',
  DEPT_MANAGER: 'dept_manager',
  STAFF: 'staff',
  READ_ONLY: 'read_only',
  WAREHOUSE_MANAGER: 'warehouse_manager',
  WAREHOUSE_OPERATOR: 'warehouse_operator',
  WAREHOUSE_VIEWER: 'warehouse_viewer',
} as const;
