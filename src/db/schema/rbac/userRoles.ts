import {
  pgTable, uuid, timestamp, index, uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import { users } from '../auth/users';
import { roles } from './roles';

export const userRoles = pgTable(
  'user_roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    // NULL = role applies org-wide; Set = role scoped to this dept (Gate 4)
    // No declared FK to departments — enforced at migration level (circular import)
    departmentId: uuid('department_id'),
    assignedByUserId: uuid('assigned_by_user_id').references(() => users.id),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
    // NULL = permanent; Set = temporary grant (contractors, acting roles)
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    // Soft revoke — never hard-delete (compliance audit)
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // Postgres treats NULLs as distinct — app code guards org-wide duplicates
    userRoleDeptIdx: uniqueIndex('user_roles_user_role_dept_idx').on(
      t.userId,
      t.roleId,
      t.departmentId,
    ),
    userIdx: index('user_roles_user_idx').on(t.userId),
    roleIdx: index('user_roles_role_idx').on(t.roleId),
    deptIdx: index('user_roles_dept_idx').on(t.departmentId),
    deletedAtIdx: index('user_roles_deleted_at_idx').on(t.deletedAt),
  }),
);

export const userRolesRelations = relations(userRoles, ({ one }) => ({
  user: one(users, { fields: [userRoles.userId], references: [users.id] }),
  role: one(roles, { fields: [userRoles.roleId], references: [roles.id] }),
  assignedBy: one(users, {
    fields: [userRoles.assignedByUserId],
    references: [users.id],
    relationName: 'assignedBy',
  }),
}));

export type UserRole = typeof userRoles.$inferSelect;
export type NewUserRole = typeof userRoles.$inferInsert;
