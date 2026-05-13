import {
  pgTable, uuid, timestamp, index, uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import { organizations } from '../auth/organizations';
import { modules } from './modules';
import { users } from '../auth/users';

export const organizationModules = pgTable(
  'organization_modules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    // RESTRICT: cannot delete a module while orgs still reference it
    moduleId: uuid('module_id')
      .notNull()
      .references(() => modules.id, { onDelete: 'restrict' }),
    enabledByUserId: uuid('enabled_by_user_id')
      .notNull()
      .references(() => users.id),
    enabledAt: timestamp('enabled_at', { withTimezone: true }).notNull().defaultNow(),
    // NULL = currently enabled; Set = soft-disabled
    // Soft-disable preserves enabledByUserId for clean re-enable audit
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    orgModuleIdx: uniqueIndex('org_modules_org_module_idx').on(t.organizationId, t.moduleId),
    orgIdx: index('org_modules_org_idx').on(t.organizationId),
    moduleIdx: index('org_modules_module_idx').on(t.moduleId),
    disabledAtIdx: index('org_modules_disabled_at_idx').on(t.disabledAt),
  }),
);

export const organizationModulesRelations = relations(organizationModules, ({ one }) => ({
  organization: one(organizations, {
    fields: [organizationModules.organizationId],
    references: [organizations.id],
  }),
  module: one(modules, {
    fields: [organizationModules.moduleId],
    references: [modules.id],
  }),
  enabledBy: one(users, {
    fields: [organizationModules.enabledByUserId],
    references: [users.id],
  }),
}));

export type OrganizationModule = typeof organizationModules.$inferSelect;
export type NewOrganizationModule = typeof organizationModules.$inferInsert;
