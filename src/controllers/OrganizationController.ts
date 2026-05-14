import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Put, Patch, Delete, Middleware } from '@overnightjs/core';
import { organizationService } from '@services/organization.service';
import { requireAuth, requirePlatformAdmin } from '@middleware/auth.middleware';
import { validate } from '@middleware/validate.middleware';
import {
  createOrganizationSchema,
  updateOrganizationSchema,
  updateOrgStatusSchema,
  listOrganizationsSchema,
} from '@validators/organization.validators';
import { orgIdParamSchema } from '@validators/user.validators';
import { ok, created, noContent } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: Organizations
 *   description: Organization management (admin-level)
 */
@Controller('api/v1/organizations')
export class OrganizationController {

  /**
   * @swagger
   * /organizations:
   *   post:
   *     summary: Create a new organization (admin only)
   *     tags: [Organizations]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [name, orgType]
   *             properties:
   *               name:
   *                 type: string
   *               orgType:
   *                 type: string
   *                 enum: [seller, buyer, internal]
   *               notes:
   *                 type: string
   *     responses:
   *       201:
   *         description: Organization created
   */
  // @Post('')
  // @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(createOrganizationSchema)])
  // async create(req: Request, res: Response): Promise<void> {
  //   const authReq = req as AuthenticatedRequest;
  //   const org = await organizationService.create(req.body, authReq.user.sub);
  //   created(res, 'Organization created', org);
  // }

  /**
   * @swagger
   * /organizations:
   *   get:
   *     summary: List all organizations (admin only)
   *     tags: [Organizations]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: page
   *         schema:
   *           type: integer
   *       - in: query
   *         name: orgType
   *         schema:
   *           type: string
   *           enum: [seller, buyer, internal]
   *       - in: query
   *         name: status
   *         schema:
   *           type: string
   *           enum: [active, suspended, closed]
   *       - in: query
   *         name: search
   *         schema:
   *           type: string
   *     responses:
   *       200:
   *         description: Paginated organizations list
   */
  @Get('')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(listOrganizationsSchema, 'query')])
  async list(req: Request, res: Response): Promise<void> {
    const result = await organizationService.list(req.query as any);
    ok(res, 'Organizations retrieved', result.data, {
      total: result.total,
      page: result.page,
      limit: result.limit,
    });
  }

  /**
   * @swagger
   * /organizations/{id}:
   *   get:
   *     summary: Get organization by ID
   *     tags: [Organizations]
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
   *         description: Organization details
   *       404:
   *         description: Not found
   */
  @Get(':id')
  @Middleware([requireAuth('buyer'), validate(orgIdParamSchema, 'params')])
  async getById(req: Request, res: Response): Promise<void> {
    const org = await organizationService.getById(req.params.id);
    ok(res, 'Organization retrieved', org);
  }

  /**
   * @swagger
   * /organizations/{id}:
   *   put:
   *     summary: Update organization details
   *     tags: [Organizations]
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
   *               name:
   *                 type: string
   *               notes:
   *                 type: string
   *     responses:
   *       200:
   *         description: Organization updated
   */
  @Put(':id')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(updateOrganizationSchema)])
  async update(req: Request, res: Response): Promise<void> {
    const org = await organizationService.update(req.params.id, req.body);
    ok(res, 'Organization updated', org);
  }

  /**
   * @swagger
   * /organizations/{id}/status:
   *   patch:
   *     summary: Update organization status (admin only)
   *     tags: [Organizations]
   *     security:
   *       - bearerAuth: []
   *     description: Suspending or closing an org revokes all member sessions.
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
   *             required: [status]
   *             properties:
   *               status:
   *                 type: string
   *                 enum: [active, suspended, closed]
   *               reason:
   *                 type: string
   *     responses:
   *       200:
   *         description: Status updated
   */
  @Patch(':id/status')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(updateOrgStatusSchema)])
  async updateStatus(req: Request, res: Response): Promise<void> {
    const org = await organizationService.updateStatus(req.params.id, req.body);
    ok(res, 'Organization status updated', org);
  }

  /**
   * @swagger
   * /organizations/{id}/members:
   *   get:
   *     summary: Get all members of an organization
   *     tags: [Organizations]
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
   *         description: List of org members
   */
  @Get(':id/members')
  @Middleware([requireAuth('buyer'), validate(orgIdParamSchema, 'params')])
  async getMembers(req: Request, res: Response): Promise<void> {
    const members = await organizationService.getMembers(req.params.id);
    ok(res, 'Members retrieved', members);
  }

  /**
   * @swagger
   * /organizations/{id}:
   *   delete:
   *     summary: Soft delete an organization (admin only)
   *     tags: [Organizations]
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
   *         description: Organization soft-deleted
   */
  @Delete(':id')
  @Middleware([requireAuth('admin'), requirePlatformAdmin])
  async softDelete(req: Request, res: Response): Promise<void> {
    await organizationService.softDelete(req.params.id);
    noContent(res);
  }
}
