import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Put, Patch, Delete, Middleware } from '@overnightjs/core';
import { departmentService } from '@services/department.service';
import { requireAuth } from '@middleware/auth.middleware';
import { requirePermission } from '@middleware/rbac.middleware';
import { validate } from '@middleware/validate.middleware';
import {
  createDepartmentSchema,
  updateDepartmentSchema,
  reparentDepartmentSchema,
  listDepartmentsSchema,
} from '@validators/department.validators';
import { ok, created, noContent } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: Departments
 *   description: |
 *     Hierarchical structural org units.
 *     Gate 4 in requirePermission() uses department paths for scoped role checks.
 *     Coverage is hierarchical — a role scoped to dept X covers X and all descendants.
 */
@Controller('api/v1/organizations/:orgId/departments')
export class DepartmentController {

  /**
   * @swagger
   * /organizations/{orgId}/departments:
   *   post:
   *     summary: Create a department
   *     tags: [Departments]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: orgId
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
   *             required: [name]
   *             properties:
   *               name:
   *                 type: string
   *               parentDepartmentId:
   *                 type: string
   *                 format: uuid
   *                 description: NULL = create as root department
   *               headUserId:
   *                 type: string
   *                 format: uuid
   *                 description: Optional head user — grants no automatic permissions
   *     responses:
   *       201:
   *         description: Department created
   */
  @Post('')
  @Middleware([requireAuth('admin'), requirePermission('rbac', 'write'), validate(createDepartmentSchema)])
  async create(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const dept = await departmentService.create(
      req.params.orgId,
      req.body,
      authReq.user.sub,
    );
    created(res, 'Department created', dept);
  }

  /**
   * @swagger
   * /organizations/{orgId}/departments:
   *   get:
   *     summary: List departments for an organization
   *     tags: [Departments]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: orgId
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *       - in: query
   *         name: includeArchived
   *         schema:
   *           type: boolean
   *     responses:
   *       200:
   *         description: Flat list of departments
   */
  @Get('')
  @Middleware([requireAuth('buyer'), validate(listDepartmentsSchema, 'query')])
  async list(req: Request, res: Response): Promise<void> {
    const depts = await departmentService.list(req.params.orgId, req.query as any);
    ok(res, 'Departments retrieved', depts);
  }

  /**
   * @swagger
   * /organizations/{orgId}/departments/tree:
   *   get:
   *     summary: Get full department tree (nested structure)
   *     tags: [Departments]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: orgId
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *     responses:
   *       200:
   *         description: Nested tree of all departments
   */
  @Get('tree')
  @Middleware([requireAuth('buyer')])
  async tree(req: Request, res: Response): Promise<void> {
    const flat = await departmentService.list(req.params.orgId, { includeArchived: false });
    const tree = departmentService.buildTree(flat);
    ok(res, 'Department tree retrieved', tree);
  }

  /**
   * @swagger
   * /organizations/{orgId}/departments/{id}:
   *   get:
   *     summary: Get a single department
   *     tags: [Departments]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Department details
   *       404:
   *         description: Not found
   */
  @Get(':id')
  @Middleware([requireAuth('buyer')])
  async getById(req: Request, res: Response): Promise<void> {
    const dept = await departmentService.getById(req.params.id, req.params.orgId);
    ok(res, 'Department retrieved', dept);
  }

  /**
   * @swagger
   * /organizations/{orgId}/departments/{id}/subtree:
   *   get:
   *     summary: Get a department and all its descendants
   *     tags: [Departments]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Flat list of dept + all descendants, ordered by level then name
   */
  @Get(':id/subtree')
  @Middleware([requireAuth('buyer')])
  async subtree(req: Request, res: Response): Promise<void> {
    const depts = await departmentService.getSubtree(req.params.id, req.params.orgId);
    ok(res, 'Department subtree retrieved', depts);
  }

  /**
   * @swagger
   * /organizations/{orgId}/departments/{id}:
   *   put:
   *     summary: Update department name, head, or status
   *     tags: [Departments]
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
   *               headUserId:
   *                 type: string
   *                 format: uuid
   *                 nullable: true
   *               status:
   *                 type: string
   *                 enum: [active, archived]
   *     responses:
   *       200:
   *         description: Updated department
   */
  @Put(':id')
  @Middleware([requireAuth('admin'), requirePermission('rbac', 'write'), validate(updateDepartmentSchema)])
  async update(req: Request, res: Response): Promise<void> {
    const dept = await departmentService.update(req.params.id, req.params.orgId, req.body);
    ok(res, 'Department updated', dept);
  }

  /**
   * @swagger
   * /organizations/{orgId}/departments/{id}/parent:
   *   patch:
   *     summary: Move a department to a new parent (reparent)
   *     tags: [Departments]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       Atomically updates path and level for the department and all its descendants.
   *       Cycle detection is enforced — cannot move a dept under its own descendant.
   *       Pass newParentId: null to make it a root department.
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [newParentId]
   *             properties:
   *               newParentId:
   *                 type: string
   *                 format: uuid
   *                 nullable: true
   *     responses:
   *       200:
   *         description: Department reparented successfully
   *       400:
   *         description: Cycle detected or invalid parent
   */
  @Patch(':id/parent')
  @Middleware([requireAuth('admin'), requirePermission('rbac', 'write'), validate(reparentDepartmentSchema)])
  async reparent(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const dept = await departmentService.reparent(
      req.params.id,
      req.params.orgId,
      req.body,
      authReq.user.sub,
    );
    ok(res, 'Department reparented', dept);
  }

  /**
   * @swagger
   * /organizations/{orgId}/departments/{id}:
   *   delete:
   *     summary: Soft-delete a department
   *     tags: [Departments]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       Soft-delete only. Data preserved for audit.
   *       Fails if the department has active sub-departments.
   *     responses:
   *       204:
   *         description: Department deleted
   *       409:
   *         description: Department has active sub-departments
   */
  @Delete(':id')
  @Middleware([requireAuth('admin'), requirePermission('rbac', 'write')])
  async softDelete(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    await departmentService.softDelete(req.params.id, req.params.orgId, authReq.user.sub);
    noContent(res);
  }
}
