import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Delete, Middleware } from '@overnightjs/core';
import { organizationModuleService } from '@services/rbac/organizationModule.service';
import { requireAuth, requirePlatformAdmin } from '@middleware/auth.middleware';
import { requirePermission } from '@middleware/rbac.middleware';
import { validate } from '@middleware/validate.middleware';
import { enableModuleSchema, listOrgModulesSchema } from '@validators/rbac.validators';
import { ok, created, noContent } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: OrgModules
 *   description: |
 *     Per-org module enablement — Gate 3 of requirePermission().
 *     Two kill switches: modules.is_active (global) AND organization_modules.disabled_at IS NULL (per-org).
 */
@Controller('api/v1/organizations/:orgId/modules')
export class OrganizationModuleController {

  /**
   * @swagger
   * /organizations/{orgId}/modules:
   *   post:
   *     summary: Enable a module for an organization (Gate 3 enablement)
   *     tags: [OrgModules]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       Enables a module for an org. Both conditions required for Gate 3 to pass:
   *       1. modules.is_active = true (global switch)
   *       2. organization_modules.disabled_at IS NULL (per-org switch)
   *       If previously soft-disabled, this re-enables it.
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
   *             required: [moduleId]
   *             properties:
   *               moduleId:
   *                 type: string
   *                 format: uuid
   *     responses:
   *       201:
   *         description: Module enabled
   *       409:
   *         description: Already enabled
   */
  @Post('')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(enableModuleSchema)])
  async enable(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const row = await organizationModuleService.enable(req.params.orgId, req.body, authReq.user.sub);
    created(res, 'Module enabled for organization', row);
  }

  /**
   * @swagger
   * /organizations/{orgId}/modules:
   *   get:
   *     summary: List modules for an organization
   *     tags: [OrgModules]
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
   *         name: includeDisabled
   *         schema:
   *           type: boolean
   *     responses:
   *       200:
   *         description: List of org-module assignments with module details
   */
  @Get('')
  @Middleware([requireAuth('buyer'), validate(listOrgModulesSchema, 'query')])
  async list(req: Request, res: Response): Promise<void> {
    const data = await organizationModuleService.listForOrg(req.params.orgId, req.query as any);
    ok(res, 'Organization modules retrieved', data);
  }

  /**
   * @swagger
   * /organizations/{orgId}/modules/{moduleId}:
   *   delete:
   *     summary: Disable a module for an organization (soft-disable)
   *     tags: [OrgModules]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       Soft-disables the module (sets disabled_at). Preserves enabledByUserId for audit.
   *       Users with role-level permission for this module (Gate 2 passes)
   *       will still be blocked by Gate 3 after disabling.
   *     parameters:
   *       - in: path
   *         name: orgId
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *       - in: path
   *         name: moduleId
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *     responses:
   *       204:
   *         description: Module disabled
   */
  @Delete(':moduleId')
  @Middleware([requireAuth('admin'), requirePlatformAdmin])
  async disable(req: Request, res: Response): Promise<void> {
    await organizationModuleService.disable(req.params.orgId, req.params.moduleId);
    noContent(res);
  }

  /**
   * @swagger
   * /organizations/{orgId}/modules/{moduleId}/check:
   *   get:
   *     summary: Check if a specific module is enabled for an org
   *     tags: [OrgModules]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: orgId
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *       - in: path
   *         name: moduleId
   *         description: Module key (e.g. "orders")
   *         required: true
   *         schema:
   *           type: string
   *     responses:
   *       200:
   *         description: Enablement status
   */
  @Get(':moduleKey/check')
  @Middleware([requireAuth('buyer')])
  async check(req: Request, res: Response): Promise<void> {
    const enabled = await organizationModuleService.isEnabled(req.params.orgId, req.params.moduleKey);
    ok(res, 'Module status checked', { enabled });
  }
}
