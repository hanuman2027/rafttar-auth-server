import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Delete, Middleware } from '@overnightjs/core';
import { permissionService } from '@services/rbac/permission.service';
import { rbacService } from '@services/rbac/rbac.service';
import { requireAuth } from '@middleware/auth.middleware';
import { requirePermission } from '@middleware/rbac.middleware';
import { validate } from '@middleware/validate.middleware';
import {
  upsertPermissionSchema,
  bulkUpsertPermissionsSchema,
  checkPermissionSchema,
  roleIdParamSchema,
} from '@validators/rbac.validators';
import { ok } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: Permissions
 *   description: Role permission grants/denies and the 5-gate permission check endpoint
 */
@Controller('api/v1/permissions')
export class PermissionController {

  /**
   * @swagger
   * /permissions/roles/{id}:
   *   post:
   *     summary: Upsert a single permission for a role
   *     tags: [Permissions]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       granted=false creates an EXPLICIT DENY row — this overrides any inherited grant
   *       from parent_role_id. Do not delete granted=false rows unless intentional.
   *       access_level is UI metadata only — the API still re-checks granted server-side.
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *         description: Role ID
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [moduleId, actionId, granted]
   *             properties:
   *               moduleId:
   *                 type: string
   *                 format: uuid
   *               actionId:
   *                 type: string
   *                 format: uuid
   *               granted:
   *                 type: boolean
   *               accessLevel:
   *                 type: string
   *                 enum: [full, read_only, hidden, locked, partial]
   *     responses:
   *       200:
   *         description: Permission upserted
   */
  @Post('roles/:id')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write'), validate(upsertPermissionSchema)])
  async upsert(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const perm = await permissionService.upsert(req.params.id, req.body, authReq.user.sub);
    ok(res, 'Permission upserted', perm);
  }

  /**
   * @swagger
   * /permissions/roles/{id}/bulk:
   *   post:
   *     summary: Bulk upsert permissions for a role (permission matrix UI)
   *     tags: [Permissions]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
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
   *             required: [permissions]
   *             properties:
   *               permissions:
   *                 type: array
   *                 items:
   *                   type: object
   *     responses:
   *       200:
   *         description: All permissions upserted
   */
  @Post('roles/:id/bulk')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write'), validate(bulkUpsertPermissionsSchema)])
  async bulkUpsert(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const perms = await permissionService.bulkUpsert(req.params.id, req.body, authReq.user.sub);
    ok(res, 'Permissions bulk upserted', perms);
  }

  /**
   * @swagger
   * /permissions/roles/{id}:
   *   get:
   *     summary: Get all permissions for a role
   *     tags: [Permissions]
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
   *       200:
   *         description: Permission list
   */
  @Get('roles/:id')
  @Middleware([requireAuth('buyer'), validate(roleIdParamSchema, 'params')])
  async getForRole(req: Request, res: Response): Promise<void> {
    const perms = await permissionService.getForRole(req.params.id);
    ok(res, 'Permissions retrieved', perms);
  }

  /**
   * @swagger
   * /permissions/roles/{id}/matrix:
   *   get:
   *     summary: Get permission matrix for a role (grouped by module)
   *     tags: [Permissions]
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
   *       200:
   *         description: Permission matrix keyed by module
   */
  @Get('roles/:id/matrix')
  @Middleware([requireAuth('buyer'), validate(roleIdParamSchema, 'params')])
  async getMatrix(req: Request, res: Response): Promise<void> {
    const matrix = await permissionService.getMatrix(req.params.id);
    ok(res, 'Permission matrix retrieved', matrix);
  }

  /**
   * @swagger
   * /permissions/roles/{id}:
   *   delete:
   *     summary: Remove a specific permission from a role
   *     tags: [Permissions]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       WARNING: Do not remove granted=false rows unless intentional — they exist to
   *       override inherited permissions from parent_role_id.
   *     parameters:
   *       - in: path
   *         name: id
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
   *             required: [moduleId, actionId]
   *             properties:
   *               moduleId:
   *                 type: string
   *                 format: uuid
   *               actionId:
   *                 type: string
   *                 format: uuid
   *     responses:
   *       200:
   *         description: Permission removed
   */
  @Delete('roles/:id')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'delete')])
  async remove(req: Request, res: Response): Promise<void> {
    const { moduleId, actionId } = req.body as { moduleId: string; actionId: string };
    await permissionService.remove(req.params.id, moduleId, actionId);
    ok(res, 'Permission removed');
  }

  /**
   * @swagger
   * /permissions/check:
   *   post:
   *     summary: Run the full 5-gate permission check for the current user
   *     tags: [Permissions]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       Runs all 5 gates and returns allowed/denied with the gate number that failed.
   *       Used by frontend to conditionally render actions.
   *       **Gate 1** — user active + session valid
   *       **Gate 2** — role has (module, action) granted (with inheritance)
   *       **Gate 3** — org has module enabled
   *       **Gate 4** — dept-scoped role matches resource dept
   *       **Gate 5** — actor level <= target level (manage-up prevention)
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [moduleKey, actionKey]
   *             properties:
   *               moduleKey:
   *                 type: string
   *                 example: orders
   *               actionKey:
   *                 type: string
   *                 example: write
   *               resourceOrgId:
   *                 type: string
   *                 format: uuid
   *               targetUserId:
   *                 type: string
   *                 format: uuid
   *               departmentId:
   *                 type: string
   *                 format: uuid
   *     responses:
   *       200:
   *         description: Permission check result
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 allowed:
   *                   type: boolean
   *                 gate:
   *                   type: integer
   *                   description: Which gate denied (only present if allowed=false)
   *                 reason:
   *                   type: string
   */
  @Post('check')
  @Middleware([requireAuth('buyer'), validate(checkPermissionSchema)])
  async check(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const { moduleKey, actionKey, targetUserId, departmentId } = req.body;

    const result = await rbacService.check({
      userId: authReq.user.sub,
      orgId: authReq.user.orgId,
      isPlatformAdmin: authReq.user.isPlatformAdmin,
      moduleKey,
      actionKey,
      targetUserId,
      resourceDepartmentId: departmentId,
    });

    ok(res, 'Permission check complete', result);
  }

  /**
   * @swagger
   * /permissions/me:
   *   get:
   *     summary: Get all effective permissions for the current user
   *     tags: [Permissions]
   *     security:
   *       - bearerAuth: []
   *     description: Returns union of all granted permissions across all active roles (with inheritance). Used for UI rendering.
   *     responses:
   *       200:
   *         description: Effective permission list
   */
  @Get('me')
  @Middleware([requireAuth('buyer')])
  async myPermissions(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const perms = await rbacService.getEffectivePermissions(authReq.user.sub, authReq.user.orgId ?? '');
    ok(res, 'Effective permissions retrieved', perms);
  }
}
