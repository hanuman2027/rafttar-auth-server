import { z } from 'zod';

// ── Module validators ─────────────────────────────────────────────────────────
export const createModuleSchema = z.object({
  key: z.string().min(1).max(64).regex(/^[a-z_]+$/, 'Key must be lowercase letters and underscores only').trim(),
  name: z.string().min(2).max(255).trim(),
  group: z.string().min(1).max(64).trim(),
  description: z.string().max(1000).optional(),
  sortOrder: z.number().int().min(0).default(0),
});
export type CreateModuleDto = z.infer<typeof createModuleSchema>;

export const updateModuleSchema = z.object({
  name: z.string().min(2).max(255).trim().optional(),
  group: z.string().min(1).max(64).trim().optional(),
  description: z.string().max(1000).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});
export type UpdateModuleDto = z.infer<typeof updateModuleSchema>;

// ── Action validators ─────────────────────────────────────────────────────────
export const createActionSchema = z.object({
  key: z.string().min(1).max(32).regex(/^[a-z_]+$/, 'Key must be lowercase letters and underscores only').trim(),
  name: z.string().min(2).max(64).trim(),
});
export type CreateActionDto = z.infer<typeof createActionSchema>;

// ── Role validators ───────────────────────────────────────────────────────────
export const createRoleSchema = z.object({
  key: z.string().min(1).max(64).regex(/^[a-z_]+$/).trim(),
  name: z.string().min(2).max(255).trim(),
  description: z.string().max(1000).optional(),
  organizationId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  level: z.number().int().min(0).max(100).default(30),
  parentRoleId: z.string().uuid().optional(),
});
export type CreateRoleDto = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z.object({
  name: z.string().min(2).max(255).trim().optional(),
  description: z.string().max(1000).optional(),
  level: z.number().int().min(0).max(100).optional(),
  parentRoleId: z.string().uuid().nullable().optional(),
  status: z.enum(['active', 'archived']).optional(),
});
export type UpdateRoleDto = z.infer<typeof updateRoleSchema>;

export const listRolesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  organizationId: z.string().uuid().optional(),
  type: z.enum(['system', 'custom']).optional(),
  status: z.enum(['active', 'archived']).optional(),
});
export type ListRolesDto = z.infer<typeof listRolesSchema>;

// ── Permission validators ─────────────────────────────────────────────────────
export const upsertPermissionSchema = z.object({
  moduleId: z.string().uuid('Invalid module ID'),
  actionId: z.string().uuid('Invalid action ID'),
  granted: z.boolean(),
  accessLevel: z.enum(['full', 'read_only', 'hidden', 'locked', 'partial']).default('full'),
});
export type UpsertPermissionDto = z.infer<typeof upsertPermissionSchema>;

export const bulkUpsertPermissionsSchema = z.object({
  permissions: z.array(upsertPermissionSchema).min(1).max(100),
});
export type BulkUpsertPermissionsDto = z.infer<typeof bulkUpsertPermissionsSchema>;

// ── UserRole validators ───────────────────────────────────────────────────────
export const assignRoleSchema = z.object({
  roleId: z.string().uuid('Invalid role ID'),
  departmentId: z.string().uuid().optional(),
  expiresAt: z.string().datetime().optional(),
});
export type AssignRoleDto = z.infer<typeof assignRoleSchema>;

export const listUserRolesSchema = z.object({
  includeExpired: z.coerce.boolean().default(false),
  includeRevoked: z.coerce.boolean().default(false),
});
export type ListUserRolesDto = z.infer<typeof listUserRolesSchema>;

// ── OrganizationModule validators ─────────────────────────────────────────────
export const enableModuleSchema = z.object({
  moduleId: z.string().uuid('Invalid module ID'),
});
export type EnableModuleDto = z.infer<typeof enableModuleSchema>;

export const listOrgModulesSchema = z.object({
  includeDisabled: z.coerce.boolean().default(false),
});
export type ListOrgModulesDto = z.infer<typeof listOrgModulesSchema>;

// ── Permission check (5-gate) ─────────────────────────────────────────────────
export const checkPermissionSchema = z.object({
  moduleKey: z.string().min(1).max(64),
  actionKey: z.string().min(1).max(32),
  resourceOrgId: z.string().uuid().optional(),
  targetUserId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
});
export type CheckPermissionDto = z.infer<typeof checkPermissionSchema>;

// ── Param schemas ─────────────────────────────────────────────────────────────
export const roleIdParamSchema = z.object({ id: z.string().uuid('Invalid role ID') });
export const moduleIdParamSchema = z.object({ id: z.string().uuid('Invalid module ID') });
export const userRoleIdParamSchema = z.object({ id: z.string().uuid('Invalid assignment ID') });
