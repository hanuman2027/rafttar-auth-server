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
} from '@validators/user.validators';
import { ok, noContent } from '@utils/response';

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
    const user = await userService.adminUpdate(req.params.id, req.body);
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
    await userService.deactivate(req.params.id);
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
    await userService.softDelete(req.params.id);
    noContent(res);
  }
}
