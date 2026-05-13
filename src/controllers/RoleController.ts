import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Put, Delete, Middleware } from '@overnightjs/core';
import { roleService } from '@services/rbac/role.service';
import { requireAuth, requirePlatformAdmin } from '@middleware/auth.middleware';
import { requirePermission } from '@middleware/rbac.middleware';
import { validate } from '@middleware/validate.middleware';
import {
  createRoleSchema,
  updateRoleSchema,
  listRolesSchema,
  roleIdParamSchema,
} from '@validators/rbac.validators';
import { ok, created, noContent } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: Roles
 *   description: Role management — org-scoped and system roles, with inheritance and hierarchy
 */
@Controller('api/v1/roles')
export class RoleController {

  /**
   * @swagger
   * /roles:
   *   post:
   *     summary: Create a new role
   *     tags: [Roles]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       System roles (type=system) are seeded and cannot be modified or deleted.
   *       organizationId=null creates a global template role.
   *       parent_role_id enables permission inheritance — child inherits all parent grants
   *       unless overridden with granted=false.
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [key, name]
   *             properties:
   *               key:
   *                 type: string
   *                 example: finance_manager
   *               name:
   *                 type: string
   *               description:
   *                 type: string
   *               organizationId:
   *                 type: string
   *                 format: uuid
   *               level:
   *                 type: integer
   *                 description: "0=super_admin, 10=admin, 20=dept_lead, 30=custom, 40=read-only"
   *                 default: 30
   *               parentRoleId:
   *                 type: string
   *                 format: uuid
   *     responses:
   *       201:
   *         description: Role created
   */
  @Post('')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write'), validate(createRoleSchema)])
  async create(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const role = await roleService.create(req.body, authReq.user.sub);
    created(res, 'Role created', role);
  }

  /**
   * @swagger
   * /roles:
   *   get:
   *     summary: List roles
   *     tags: [Roles]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: organizationId
   *         schema:
   *           type: string
   *           format: uuid
   *       - in: query
   *         name: type
   *         schema:
   *           type: string
   *           enum: [system, custom]
   *       - in: query
   *         name: status
   *         schema:
   *           type: string
   *           enum: [active, archived]
   *       - in: query
   *         name: page
   *         schema:
   *           type: integer
   *     responses:
   *       200:
   *         description: Paginated roles list sorted by level
   */
  @Get('')
  @Middleware([requireAuth('buyer'), validate(listRolesSchema, 'query')])
  async list(req: Request, res: Response): Promise<void> {
    const result = await roleService.list(req.query as any) as { data: object[]; total: number; page: number; limit: number };
    ok(res, 'Roles retrieved', result.data, { total: result.total, page: result.page, limit: result.limit });
  }

  /**
   * @swagger
   * /roles/{id}:
   *   get:
   *     summary: Get role by ID
   *     tags: [Roles]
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
   *         description: Role details
   */
  @Get(':id')
  @Middleware([requireAuth('buyer'), validate(roleIdParamSchema, 'params')])
  async getById(req: Request, res: Response): Promise<void> {
    const role = await roleService.getById(req.params.id);
    ok(res, 'Role retrieved', role);
  }

  /**
   * @swagger
   * /roles/{id}:
   *   put:
   *     summary: Update a role
   *     tags: [Roles]
   *     security:
   *       - bearerAuth: []
   *     description: System roles (type=system) cannot be updated.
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
   *               name:
   *                 type: string
   *               level:
   *                 type: integer
   *               parentRoleId:
   *                 type: string
   *                 format: uuid
   *                 nullable: true
   *               status:
   *                 type: string
   *                 enum: [active, archived]
   *     responses:
   *       200:
   *         description: Role updated
   *       403:
   *         description: System roles cannot be modified
   */
  @Put(':id')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'write'), validate(updateRoleSchema)])
  async update(req: Request, res: Response): Promise<void> {
    const role = await roleService.update(req.params.id, req.body);
    ok(res, 'Role updated', role);
  }

  /**
   * @swagger
   * /roles/{id}:
   *   delete:
   *     summary: Soft-delete a custom role
   *     tags: [Roles]
   *     security:
   *       - bearerAuth: []
   *     description: System roles cannot be deleted.
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *     responses:
   *       204:
   *         description: Role deleted
   */
  @Delete(':id')
  @Middleware([requireAuth('seller'), requirePermission('rbac', 'delete'), validate(roleIdParamSchema, 'params')])
  async softDelete(req: Request, res: Response): Promise<void> {
    await roleService.softDelete(req.params.id);
    noContent(res);
  }

  /**
   * @swagger
   * /roles/{id}/permissions:
   *   get:
   *     summary: Get all permissions for a role
   *     tags: [Roles]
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
   *         description: Permission list with module and action names
   */
  @Get(':id/permissions')
  @Middleware([requireAuth('buyer'), validate(roleIdParamSchema, 'params')])
  async getPermissions(req: Request, res: Response): Promise<void> {
    const perms = await roleService.getPermissions(req.params.id);
    ok(res, 'Role permissions retrieved', perms);
  }
}
