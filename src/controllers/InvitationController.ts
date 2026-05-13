import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Middleware } from '@overnightjs/core';
import { invitationService } from '@services/invitation.service';
import { requireAuth, requirePlatformAdmin } from '@middleware/auth.middleware';
import { validate } from '@middleware/validate.middleware';
import { inviteAcceptLimiter } from '@middleware/rateLimiter.middleware';
import {
  createInvitationSchema,
  acceptInvitationSchema,
  listInvitationsSchema,
} from '@validators/invitation.validators';
import { tokenParamSchema } from '@validators/user.validators';
import { ok, created, noContent } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: Invitations
 *   description: Invitation creation, acceptance, and lifecycle management
 */
@Controller('api/v1/invitations')
export class InvitationController {

  /**
   * @swagger
   * /invitations:
   *   post:
   *     summary: Create a new invitation
   *     tags: [Invitations]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [invitedEmail, inviteType, intendedRole, organizationId]
   *             properties:
   *               invitedEmail:
   *                 type: string
   *                 format: email
   *               inviteType:
   *                 type: string
   *                 enum: [admin_invite, team_invite]
   *               intendedRole:
   *                 type: string
   *               organizationId:
   *                 type: string
   *                 format: uuid
   *               platformAccess:
   *                 type: string
   *                 enum: [seller, buyer, both]
   *               forBusinessId:
   *                 type: string
   *                 format: uuid
   *     responses:
   *       201:
   *         description: Invitation created and email sent
   */
  @Post('')
  @Middleware([requireAuth('seller'), validate(createInvitationSchema)])
  async create(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const invitation = await invitationService.createInvitation(req.body, authReq.user.sub);
    created(res, 'Invitation sent', invitation);
  }

  /**
   * @swagger
   * /invitations:
   *   get:
   *     summary: List invitations for an organization
   *     tags: [Invitations]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: page
   *         schema:
   *           type: integer
   *       - in: query
   *         name: limit
   *         schema:
   *           type: integer
   *       - in: query
   *         name: status
   *         schema:
   *           type: string
   *           enum: [pending, accepted, expired, revoked]
   *       - in: query
   *         name: inviteType
   *         schema:
   *           type: string
   *           enum: [admin_invite, team_invite]
   *     responses:
   *       200:
   *         description: Paginated list of invitations
   */
  @Get('')
  @Middleware([requireAuth('seller'), validate(listInvitationsSchema, 'query')])
  async list(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const result = await invitationService.listInvitations(authReq.user.orgId!, req.query as any);
    ok(res, 'Invitations retrieved', result.data, {
      total: result.total,
      page: result.page,
      limit: result.limit,
    });
  }

  /**
   * @swagger
   * /invitations/{token}:
   *   get:
   *     summary: Get invitation details by token (public — for accept page)
   *     tags: [Invitations]
   *     parameters:
   *       - in: path
   *         name: token
   *         required: true
   *         schema:
   *           type: string
   *     responses:
   *       200:
   *         description: Invitation details
   *       404:
   *         description: Invitation not found
   *       400:
   *         description: Invitation expired or already used
   */
  @Get(':token')
  async getByToken(req: Request, res: Response): Promise<void> {
    const invitation = await invitationService.getByToken(req.params.token);
    ok(res, 'Invitation retrieved', invitation);
  }

  /**
   * @swagger
   * /invitations/{token}/accept:
   *   post:
   *     summary: Accept an invitation and create/activate user account
   *     tags: [Invitations]
   *     description: |
   *       8-step accept sequence:
   *       1. Find by token → 404
   *       2. Check expiry → 400
   *       3. Check status=pending → 400
   *       4. Verify email matches → 403
   *       5. Set password_hash, status=active, is_email_verified=true
   *       6. Update invitation to accepted
   *       7. team_invite → create supplier_team_members row
   *       8. Issue JWT + session
   *     parameters:
   *       - in: path
   *         name: token
   *         required: true
   *         schema:
   *           type: string
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email, password, fullName]
   *             properties:
   *               email:
   *                 type: string
   *                 format: email
   *               password:
   *                 type: string
   *               fullName:
   *                 type: string
   *     responses:
   *       200:
   *         description: Invitation accepted, tokens issued
   *       403:
   *         description: Email mismatch
   */
  @Post(':token/accept')
  @Middleware([inviteAcceptLimiter, validate(acceptInvitationSchema)])
  async accept(req: Request, res: Response): Promise<void> {
    const result = await invitationService.acceptInvitation(
      req.params.token,
      req.body,
      { ip: req.ip, userAgent: req.headers['user-agent'] },
    );
    ok(res, 'Invitation accepted', result);
  }

  /**
   * @swagger
   * /invitations/{id}/revoke:
   *   post:
   *     summary: Revoke a pending invitation
   *     tags: [Invitations]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *     responses:
   *       204:
   *         description: Invitation revoked
   */
  @Post(':id/revoke')
  @Middleware([requireAuth('seller')])
  async revoke(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    await invitationService.revokeInvitation(req.params.id, authReq.user.sub);
    noContent(res);
  }
}
