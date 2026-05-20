import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Put, Patch, Post, Delete, Middleware } from '@overnightjs/core';
import { userService } from '@services/user.service';
import { requireAuth, requirePlatformAdmin } from '@middleware/auth.middleware';
import { validate } from '@middleware/validate.middleware';
import {
  listUsersSchema,
  adminUpdateUserSchema,
  userIdParamSchema,
  createWarehouseUserSchema,
  approveOnboardingSchema,
  rejectOnboardingSchema,
} from '@validators/user.validators';
import { ok, noContent, created } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: Users
 *   description: User management (platform admin only)
 */
@Controller('api/v1/users')
export class UserController {

  /**
   * @swagger
   * /users:
   *   get:
   *     summary: List all users (admin only)
   *     tags: [Users]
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
   *           enum: [active, invited, suspended]
   *       - in: query
   *         name: orgId
   *         schema:
   *           type: string
   *           format: uuid
   *       - in: query
   *         name: search
   *         schema:
   *           type: string
   *     responses:
   *       200:
   *         description: Paginated users list
   */
  @Get('')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(listUsersSchema, 'query')])
  async list(req: Request, res: Response): Promise<void> {
    const result = await userService.list(req.query as any);
    ok(res, 'Users retrieved', result.data, {
      total: result.total,
      page: result.page,
      limit: result.limit,
    });
  }

  /**
   * @swagger
   * /users/{id}:
   *   get:
   *     summary: Get user by ID (admin only)
   *     tags: [Users]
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
   *         description: User details
   *       404:
   *         description: User not found
   */
  @Get(':id')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(userIdParamSchema, 'params')])
  async getById(req: Request, res: Response): Promise<void> {
    const user = await userService.getById(req.params.id);
    ok(res, 'User retrieved', user);
  }

  /**
   * @swagger
   * /users/{id}:
   *   put:
   *     summary: Update user (admin only)
   *     tags: [Users]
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
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               fullName:
   *                 type: string
   *               isActive:
   *                 type: boolean
   *               hasBuyerAccess:
   *                 type: boolean
   *               hasSellerAccess:
   *                 type: boolean
   *               status:
   *                 type: string
   *                 enum: [active, invited, suspended]
   *     responses:
   *       200:
   *         description: User updated
   */
  @Put(':id')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(adminUpdateUserSchema)])
  async update(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const user = await userService.adminUpdate(req.params.id, req.body, authReq.user.sub);
    ok(res, 'User updated', user);
  }

  /**
   * @swagger
   * /users/{id}/deactivate:
   *   post:
   *     summary: Deactivate a user and revoke all their sessions
   *     tags: [Users]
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
   *         description: User deactivated
   */
  @Post(':id/deactivate')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(userIdParamSchema, 'params')])
  async deactivate(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    await userService.deactivate(req.params.id, authReq.user.sub);
    noContent(res);
  }

  /**
   * @swagger
   * /users/{id}/activate:
   *   post:
   *     summary: Activate a deactivated user
   *     tags: [Users]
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
   *         description: User activated
   */
  @Post(':id/activate')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(userIdParamSchema, 'params')])
  async activate(req: Request, res: Response): Promise<void> {
    await userService.activate(req.params.id);
    noContent(res);
  }

  /**
   * @swagger
   * /users/{id}:
   *   delete:
   *     summary: Soft-delete a user (admin only — never hard-delete)
   *     tags: [Users]
   *     security:
   *       - bearerAuth: []
   *     description: Soft delete only. User row is retained for financial/legal audit.
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *     responses:
   *       204:
   *         description: User soft-deleted
   */
  @Delete(':id')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(userIdParamSchema, 'params')])
  async softDelete(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    await userService.softDelete(req.params.id, authReq.user.sub);
    noContent(res);
  }

  /**
   * @swagger
   * /users/warehouse:
   *   post:
   *     summary: Admin creates a warehouse user
   *     tags: [Users]
   *     security:
   *       - bearerAuth: []
   *     description: Creates a user with warehouse platform access. Organization must be of type 'warehouse'.
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email, password, fullName, organizationId]
   *             properties:
   *               email:
   *                 type: string
   *                 format: email
   *               password:
   *                 type: string
   *                 minLength: 8
   *               fullName:
   *                 type: string
   *               phone:
   *                 type: string
   *               organizationId:
   *                 type: string
   *                 format: uuid
   *     responses:
   *       201:
   *         description: Warehouse user created
   *       409:
   *         description: Email already registered
   *       422:
   *         description: Organization is not of type warehouse
   */
  @Post('warehouse')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(createWarehouseUserSchema)])
  async createWarehouseUser(req: Request, res: Response): Promise<void> {
    const actor = (req as AuthenticatedRequest).user;
    const user = await userService.createWarehouseUser(req.body, actor.sub);
    created(res, 'Warehouse user created', user);
  }

  @Get('onboarding-applications')
  @Middleware([requireAuth('admin'), requirePlatformAdmin])
  async listPendingOnboarding(_req: Request, res: Response): Promise<void> {
    const result = await userService.listPendingOnboarding();
    ok(res, 'Pending onboarding applications retrieved', (result as any).data, { total: (result as any).total });
  }

  @Post(':id/approve-onboarding')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(userIdParamSchema, 'params'), validate(approveOnboardingSchema)])
  async approveOnboarding(req: Request, res: Response): Promise<void> {
    const user = await userService.approveOnboarding(req.params.id, req.body);
    ok(res, 'Onboarding approved', user);
  }

  @Post(':id/reject-onboarding')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(userIdParamSchema, 'params'), validate(rejectOnboardingSchema)])
  async rejectOnboarding(req: Request, res: Response): Promise<void> {
    await userService.rejectOnboarding(req.params.id, req.body);
    noContent(res);
  }
}
