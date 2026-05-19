import { z } from 'zod';

export const createInvitationSchema = z.object({
  invitedEmail: z.string().email().toLowerCase().trim(),
  inviteType: z.enum(['admin_invite', 'team_invite']),
  intendedRole: z.string().min(1).max(50),
  platformAccess: z.enum(['supplier', 'factory', 'buyer', 'both']).default('supplier'),
  forBusinessId: z.string().uuid().optional(),
  organizationId: z.string().uuid(),
});
export type CreateInvitationDto = z.infer<typeof createInvitationSchema>;

export const acceptInvitationSchema = z.object({
  password: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/)
    .regex(/[^A-Za-z0-9]/),
  fullName: z.string().min(2).max(255).trim(),
  email: z.string().email().toLowerCase().trim(),
});
export type AcceptInvitationDto = z.infer<typeof acceptInvitationSchema>;

export const listInvitationsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['pending', 'accepted', 'expired', 'revoked']).optional(),
  inviteType: z.enum(['admin_invite', 'team_invite']).optional(),
});
export type ListInvitationsDto = z.infer<typeof listInvitationsSchema>;
