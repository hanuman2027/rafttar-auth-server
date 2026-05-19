import { z } from 'zod';

export const listUsersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['active', 'invited', 'suspended', 'pending_approval', 'rejected']).optional(),
  orgId: z.string().uuid().optional(),
  search: z.string().max(255).optional(),
  hasBuyerAccess: z.coerce.boolean().optional(),
  hasSellerAccess: z.coerce.boolean().optional(),
  hasSupplierAccess: z.coerce.boolean().optional(),
  hasFactoryAccess: z.coerce.boolean().optional(),
  hasWarehouseAccess: z.coerce.boolean().optional(),
  hasOnboardingAccess: z.coerce.boolean().optional(),
});
export type ListUsersDto = z.infer<typeof listUsersSchema>;

export const adminUpdateUserSchema = z.object({
  fullName: z.string().min(2).max(255).trim().optional(),
  isActive: z.boolean().optional(),
  hasBuyerAccess: z.boolean().optional(),
  hasSellerAccess: z.boolean().optional(),
  hasSupplierAccess: z.boolean().optional(),
  hasFactoryAccess: z.boolean().optional(),
  hasWarehouseAccess: z.boolean().optional(),
  hasOnboardingAccess: z.boolean().optional(),
  status: z.enum(['active', 'invited', 'suspended', 'pending_approval', 'rejected']).optional(),
});
export type AdminUpdateUserDto = z.infer<typeof adminUpdateUserSchema>;

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().max(500).optional(),
});
export type UpdateUserStatusDto = z.infer<typeof updateUserStatusSchema>;

export const userIdParamSchema = z.object({
  id: z.string().uuid('Invalid user ID'),
});

export const orgIdParamSchema = z.object({
  id: z.string().uuid('Invalid organization ID'),
});

export const tokenParamSchema = z.object({
  token: z.string().min(1, 'Token is required'),
});

export const sessionIdParamSchema = z.object({
  id: z.string().uuid('Invalid session ID'),
});

export const createWarehouseUserSchema = z.object({
  email: z.string().email().max(255).trim().toLowerCase(),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(255).trim(),
  phone: z.string().max(20).optional(),
  organizationId: z.string().uuid('Invalid organization ID'),
});
export type CreateWarehouseUserDto = z.infer<typeof createWarehouseUserSchema>;

export const approveOnboardingSchema = z.object({
  type: z.enum(['supplier', 'factory', 'both'], { message: 'Type must be supplier, factory, or both' }),
});
export type ApproveOnboardingDto = z.infer<typeof approveOnboardingSchema>;

export const rejectOnboardingSchema = z.object({
  reason: z.string().max(500).optional(),
});
export type RejectOnboardingDto = z.infer<typeof rejectOnboardingSchema>;
