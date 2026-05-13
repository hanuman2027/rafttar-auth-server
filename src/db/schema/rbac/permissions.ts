import {
  pgTable, uuid, boolean, timestamp, pgEnum, index, uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import { roles } from './roles';
import { modules } from './modules';
import { actions } from './actions';
import { users } from '../auth/users';

export const accessLevelEnum = pgEnum('access_level', [
  'full',
  'read_only',
  'hidden',
  'locked',
  'partial',
]);

export const permissions = pgTable(
  'permissions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => modules.id, { onDelete: 'restrict' }),
    actionId: uuid('action_id')
      .notNull()
      .references(() => actions.id, { onDelete: 'restrict' }),
    // UI rendering hint — controls visibility BEFORE the API is called
    accessLevel: accessLevelEnum('access_level').notNull().default('full'),
    // true = allowed; false = EXPLICIT DENY (overrides inherited grants from parent_role_id)
    // Do NOT garbage-collect granted=false rows — they exist to break inheritance
    granted: boolean('granted').notNull().default(true),
    grantedByUserId: uuid('granted_by_user_id').references(() => users.id),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // One row per role × module × action
    roleModuleActionIdx: uniqueIndex('permissions_role_module_action_idx').on(
      t.roleId,
      t.moduleId,
      t.actionId,
    ),
    roleIdx: index('permissions_role_idx').on(t.roleId),
    moduleIdx: index('permissions_module_idx').on(t.moduleId),
    grantedIdx: index('permissions_granted_idx').on(t.granted),
  }),
);

export const permissionsRelations = relations(permissions, ({ one }) => ({
  role: one(roles, { fields: [permissions.roleId], references: [roles.id] }),
  module: one(modules, { fields: [permissions.moduleId], references: [modules.id] }),
  action: one(actions, { fields: [permissions.actionId], references: [actions.id] }),
  grantedBy: one(users, { fields: [permissions.grantedByUserId], references: [users.id] }),
}));

export type Permission = typeof permissions.$inferSelect;
export type NewPermission = typeof permissions.$inferInsert;
