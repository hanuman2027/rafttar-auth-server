import { z } from 'zod';

// ── Department validators ─────────────────────────────────────────────────────

export const createDepartmentSchema = z.object({
  name: z.string().min(2).max(255).trim(),
  // null/omitted = create as root dept
  parentDepartmentId: z.string().uuid('Invalid parent department ID').optional(),
  // NOTE: being headUserId grants ZERO permissions — informational only
  headUserId: z.string().uuid('Invalid head user ID').optional(),
});
export type CreateDepartmentDto = z.infer<typeof createDepartmentSchema>;

export const updateDepartmentSchema = z
  .object({
    name: z.string().min(2).max(255).trim().optional(),
    // null = remove head assignment
    headUserId: z.string().uuid('Invalid head user ID').nullable().optional(),
    status: z.enum(['active', 'archived']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });
export type UpdateDepartmentDto = z.infer<typeof updateDepartmentSchema>;

export const reparentDepartmentSchema = z.object({
  // null = make this department a root (no parent)
  newParentId: z.string().uuid('Invalid parent department ID').nullable(),
});
export type ReparentDepartmentDto = z.infer<typeof reparentDepartmentSchema>;

export const listDepartmentsSchema = z.object({
  includeArchived: z.coerce.boolean().default(false),
});
export type ListDepartmentsDto = z.infer<typeof listDepartmentsSchema>;

// ── Param schemas ─────────────────────────────────────────────────────────────
export const departmentIdParamSchema = z.object({
  id: z.string().uuid('Invalid department ID'),
  orgId: z.string().uuid('Invalid organization ID'),
});
