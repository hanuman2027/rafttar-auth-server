import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Delete, Middleware } from '@overnightjs/core';
import { userRoleService } from '@services/rbac/userRole.service';
import { requireAuth } from '@middleware/auth.middleware';
import { requirePermission } from '@middleware/rbac.middleware';
import { validate } from '@middleware/validate.middleware';
import {
  assignRoleSchema,
  listUserRolesSchema,
  userRoleIdParamSchema,
} from '@validators/rbac.validators';
import { userIdParamSchema } from '@validators/user.validators';
import { ok, created, noContent } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: UserRoles
 *   description: Assign and revoke roles on users. Supports dept-scoping and expiry.
 */
@Controller('api/v1/users/:userId/roles')
export class UserRoleController {

  /**
   * @swagger
   * /users/{userId}/roles:
   *   post:
   *     summary: Assign a role to a user
   *     tags: [UserRoles]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       Gate 5 applies: actor cannot assign a role with lower level number than their own
   *       (i.e. cannot grant more power than they have).
   *       departmentId scopes role to one dept (Gate 4 in permission checks).
   *       expiresAt supports temporary grants (contractors, acting roles).
   *     parameters:
   *       - in: path
   *         name: userId
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [roleId]
   *             properties:
   *               roleId:
   *                 type: string
   *                 format: uuid
   *               departmentId:
   *                 type: string
   *                 format: uuid
   *               expiresAt:
   *                 type: string
   *                 format: date-time
   *                 description: ISO 8601. NULL = permanent.
   *     responses:
   *       201:
   *         description: Role assigned
   *       409:
   *         description: Duplicate org-wide assignment
   */
  @Post('')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write'), validate(assignRoleSchema)])
  async assign(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const assignment = await userRoleService.assign(req.params.userId, req.body, authReq.user.sub);
    created(res, 'Role assigned', assignment);
  }

  /**
   * @swagger
   * /users/{userId}/roles:
   *   get:
   *     summary: List all role assignments for a user
   *     tags: [UserRoles]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: userId
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *       - in: query
   *         name: includeExpired
   *         schema:
   *           type: boolean
   *       - in: query
   *         name: includeRevoked
   *         schema:
   *           type: boolean
   *     responses:
   *       200:
   *         description: Role assignment list with role details
   */
  @Get('')
  @Middleware([requireAuth('buyer'), validate(listUserRolesSchema, 'query')])
  async list(req: Request, res: Response): Promise<void> {
    const assignments = await userRoleService.listForUser(req.params.userId, req.query as any);
    ok(res, 'User roles retrieved', assignments);
  }

  /**
   * @swagger
   * /users/{userId}/roles/{id}:
   *   delete:
   *     summary: Revoke a role assignment (soft-delete)
   *     tags: [UserRoles]
   *     security:
   *       - bearerAuth: []
   *     description: Soft-revoke only — preserves "user X had role Y from D1 to D2" audit history.
   *     parameters:
   *       - in: path
   *         name: userId
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *         description: Assignment ID
   *     responses:
   *       204:
   *         description: Role revoked
   */
  @Delete(':id')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write'), validate(userRoleIdParamSchema, 'params')])
  async revoke(req: Request, res: Response): Promise<void> {
    await userRoleService.revoke(req.params.id, req.params.userId);
    noContent(res);
  }
}
