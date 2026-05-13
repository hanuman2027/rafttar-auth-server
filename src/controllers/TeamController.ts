import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Put, Delete, Middleware } from '@overnightjs/core';
import { teamService } from '@services/team.service';
import { requireAuth } from '@middleware/auth.middleware';
import { requirePermission } from '@middleware/rbac.middleware';
import { validate } from '@middleware/validate.middleware';
import {
  createTeamSchema,
  updateTeamSchema,
  addTeamMemberSchema,
  listTeamsSchema,
  listTeamMembersSchema,
} from '@validators/team.validators';
import { ok, created, noContent } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: Teams
 *   description: |
 *     Operational cross-functional groups within an organization.
 *     Teams have NO effect on RBAC permissions — they are for grouping,
 *     notifications, and assignment routing only.
 *     Three types: functional (dept-scoped), project (temporary), cross_dept.
 */
@Controller('api/v1/organizations/:orgId/teams')
export class TeamController {

  /**
   * @swagger
   * /organizations/{orgId}/teams:
   *   post:
   *     summary: Create a team
   *     tags: [Teams]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [name, teamType]
   *             properties:
   *               name:
   *                 type: string
   *               description:
   *                 type: string
   *               teamType:
   *                 type: string
   *                 enum: [functional, project, cross_dept]
   *               departmentId:
   *                 type: string
   *                 format: uuid
   *                 description: Required for functional teams. Not allowed for cross_dept.
   *               leadUserId:
   *                 type: string
   *                 format: uuid
   *     responses:
   *       201:
   *         description: Team created. If leadUserId is provided, they are auto-added as a lead member.
   *       400:
   *         description: cross_dept team cannot have departmentId
   */
  @Post('')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write'), validate(createTeamSchema)])
  async create(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const team = await teamService.create(req.params.orgId, req.body, authReq.user.sub);
    created(res, 'Team created', team);
  }

  /**
   * @swagger
   * /organizations/{orgId}/teams:
   *   get:
   *     summary: List teams for an organization
   *     tags: [Teams]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: teamType
   *         schema:
   *           type: string
   *           enum: [functional, project, cross_dept]
   *       - in: query
   *         name: departmentId
   *         schema:
   *           type: string
   *           format: uuid
   *       - in: query
   *         name: isActive
   *         schema:
   *           type: boolean
   *     responses:
   *       200:
   *         description: List of teams
   */
  @Get('')
  @Middleware([requireAuth('buyer'), validate(listTeamsSchema, 'query')])
  async list(req: Request, res: Response): Promise<void> {
    const teams = await teamService.list(req.params.orgId, req.query as any);
    ok(res, 'Teams retrieved', teams);
  }

  /**
   * @swagger
   * /organizations/{orgId}/teams/{id}:
   *   get:
   *     summary: Get a single team
   *     tags: [Teams]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Team details
   */
  @Get(':id')
  @Middleware([requireAuth('buyer')])
  async getById(req: Request, res: Response): Promise<void> {
    const team = await teamService.getById(req.params.id, req.params.orgId);
    ok(res, 'Team retrieved', team);
  }

  /**
   * @swagger
   * /organizations/{orgId}/teams/{id}:
   *   put:
   *     summary: Update a team
   *     tags: [Teams]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               name:
   *                 type: string
   *               description:
   *                 type: string
   *               leadUserId:
   *                 type: string
   *                 format: uuid
   *                 nullable: true
   *               isActive:
   *                 type: boolean
   *     responses:
   *       200:
   *         description: Updated team
   */
  @Put(':id')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write'), validate(updateTeamSchema)])
  async update(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const team = await teamService.update(req.params.id, req.params.orgId, req.body, authReq.user.sub);
    ok(res, 'Team updated', team);
  }

  /**
   * @swagger
   * /organizations/{orgId}/teams/{id}:
   *   delete:
   *     summary: Archive a team (soft-deactivate)
   *     tags: [Teams]
   *     security:
   *       - bearerAuth: []
   *     description: Sets is_active=false. Members are NOT removed. History preserved.
   *     responses:
   *       204:
   *         description: Team archived
   */
  @Delete(':id')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write')])
  async archive(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    await teamService.archive(req.params.id, req.params.orgId, authReq.user.sub);
    noContent(res);
  }

  /**
   * @swagger
   * /organizations/{orgId}/teams/{id}/members:
   *   get:
   *     summary: List members of a team
   *     tags: [Teams]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: includeRemoved
   *         schema:
   *           type: boolean
   *     responses:
   *       200:
   *         description: List of team memberships
   */
  @Get(':id/members')
  @Middleware([requireAuth('buyer'), validate(listTeamMembersSchema, 'query')])
  async listMembers(req: Request, res: Response): Promise<void> {
    const members = await teamService.listMembers(req.params.id, req.params.orgId, req.query as any);
    ok(res, 'Team members retrieved', members);
  }

  /**
   * @swagger
   * /organizations/{orgId}/teams/{id}/members:
   *   post:
   *     summary: Add a member to a team
   *     tags: [Teams]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       Adds a user to the team with a role_in_team (lead/member/observer).
   *       role_in_team is NOT a RBAC role — it has no effect on permissions.
   *       If role_in_team is "lead", teams.lead_user_id is also updated.
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [userId, roleInTeam]
   *             properties:
   *               userId:
   *                 type: string
   *                 format: uuid
   *               roleInTeam:
   *                 type: string
   *                 enum: [lead, member, observer]
   *     responses:
   *       201:
   *         description: Member added
   *       409:
   *         description: User is already an active member
   */
  @Post(':id/members')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write'), validate(addTeamMemberSchema)])
  async addMember(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const membership = await teamService.addMember(
      req.params.id,
      req.params.orgId,
      req.body,
      authReq.user.sub,
    );
    created(res, 'Team member added', membership);
  }

  /**
   * @swagger
   * /organizations/{orgId}/teams/{id}/members/{userId}:
   *   delete:
   *     summary: Remove a member from a team (soft-remove)
   *     tags: [Teams]
   *     security:
   *       - bearerAuth: []
   *     description: Sets removed_at timestamp. Membership history is preserved for audit.
   *     responses:
   *       204:
   *         description: Member removed
   */
  @Delete(':id/members/:userId')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write')])
  async removeMember(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    await teamService.removeMember(
      req.params.id,
      req.params.orgId,
      req.params.userId,
      authReq.user.sub,
    );
    noContent(res);
  }
}
