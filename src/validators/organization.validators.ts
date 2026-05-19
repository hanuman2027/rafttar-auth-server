import { z } from 'zod';

export const createOrganizationSchema = z.object({
  name: z.string().min(2).max(255).trim(),
  orgType: z.enum(['supplier', 'factory', 'buyer', 'internal', 'warehouse']),
  notes: z.string().max(2000).optional(),
});
export type CreateOrganizationDto = z.infer<typeof createOrganizationSchema>;

export const updateOrganizationSchema = z.object({
  name: z.string().min(2).max(255).trim().optional(),
  notes: z.string().max(2000).optional(),
});
export type UpdateOrganizationDto = z.infer<typeof updateOrganizationSchema>;

export const updateOrgStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'closed']),
  reason: z.string().max(500).optional(),
});
export type UpdateOrgStatusDto = z.infer<typeof updateOrgStatusSchema>;

export const listOrganizationsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  orgType: z.enum(['supplier', 'factory', 'buyer', 'internal', 'warehouse']).optional(),
  status: z.enum(['active', 'suspended', 'closed']).optional(),
  search: z.string().max(255).optional(),
});
export type ListOrganizationsDto = z.infer<typeof listOrganizationsSchema>;
