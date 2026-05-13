import { z } from 'zod';

// ── Team validators ───────────────────────────────────────────────────────────

export const createTeamSchema = z.object({
  name: z.string().min(2).max(255).trim(),
  description: z.string().max(1000).optional(),
  teamType: z.enum(['functional', 'project', 'cross_dept']),
  // Required for functional/project teams. Must be omitted for cross_dept.
  departmentId: z.string().uuid('Invalid department ID').optional(),
  leadUserId: z.string().uuid('Invalid lead user ID').optional(),
}).refine(
  (data) => !(data.teamType === 'cross_dept' && data.departmentId),
  { message: 'cross_dept teams cannot be scoped to a single department', path: ['departmentId'] },
);
export type CreateTeamDto = z.infer<typeof createTeamSchema>;

export const updateTeamSchema = z
  .object({
    name: z.string().min(2).max(255).trim().optional(),
    description: z.string().max(1000).nullable().optional(),
    // null = remove lead assignment
    leadUserId: z.string().uuid('Invalid lead user ID').nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });
export type UpdateTeamDto = z.infer<typeof updateTeamSchema>;

// ── Team member validators ────────────────────────────────────────────────────

export const addTeamMemberSchema = z.object({
  userId: z.string().uuid('Invalid user ID'),
  // role_in_team is NOT a RBAC role — has zero permission implications
  roleInTeam: z.enum(['lead', 'member', 'observer']),
});
export type AddTeamMemberDto = z.infer<typeof addTeamMemberSchema>;

export const listTeamMembersSchema = z.object({
  includeRemoved: z.coerce.boolean().default(false),
});
export type ListTeamMembersDto = z.infer<typeof listTeamMembersSchema>;

export const listTeamsSchema = z.object({
  teamType: z.enum(['functional', 'project', 'cross_dept']).optional(),
  departmentId: z.string().uuid().optional(),
  isActive: z.coerce.boolean().optional(),
});
export type ListTeamsDto = z.infer<typeof listTeamsSchema>;
