import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Put, Patch, Middleware } from '@overnightjs/core';
import { moduleService } from '@services/rbac/module.service';
import { requireAuth, requirePlatformAdmin } from '@middleware/auth.middleware';
import { validate } from '@middleware/validate.middleware';
import { createModuleSchema, updateModuleSchema, moduleIdParamSchema } from '@validators/rbac.validators';
import { ok, created } from '@utils/response';

/**
 * @swagger
 * tags:
 *   name: Modules
 *   description: Platform feature module catalog (admin only)
 */
@Controller('api/v1/modules')
export class ModuleController {

  /**
   * @swagger
   * /modules:
   *   post:
   *     summary: Create a new platform module
   *     tags: [Modules]
   *     security:
   *       - bearerAuth: []
   *     description: Module keys are immutable after creation — never rename (code references them as strings).
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [key, name, group]
   *             properties:
   *               key:
   *                 type: string
   *                 example: rfq
   *               name:
   *                 type: string
   *                 example: RFQ Management
   *               group:
   *                 type: string
   *                 example: operations
   *               description:
   *                 type: string
   *               sortOrder:
   *                 type: integer
   *     responses:
   *       201:
   *         description: Module created
   *       409:
   *         description: Key already exists
   */
  @Post('')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(createModuleSchema)])
  async create(req: Request, res: Response): Promise<void> {
    const mod = await moduleService.create(req.body);
    created(res, 'Module created', mod);
  }

  /**
   * @swagger
   * /modules:
   *   get:
   *     summary: List all platform modules
   *     tags: [Modules]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: includeInactive
   *         schema:
   *           type: boolean
   *     responses:
   *       200:
   *         description: Module list sorted by sort_order
   */
  @Get('')
  @Middleware([requireAuth('buyer')])
  async list(req: Request, res: Response): Promise<void> {
    const includeInactive = req.query.includeInactive === 'true';
    const data = await moduleService.list(includeInactive);
    ok(res, 'Modules retrieved', data);
  }

  /**
   * @swagger
   * /modules/{id}:
   *   get:
   *     summary: Get module by ID
   *     tags: [Modules]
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
   *         description: Module details
   */
  @Get(':id')
  @Middleware([requireAuth('buyer'), validate(moduleIdParamSchema, 'params')])
  async getById(req: Request, res: Response): Promise<void> {
    const mod = await moduleService.getById(req.params.id);
    ok(res, 'Module retrieved', mod);
  }

  /**
   * @swagger
   * /modules/{id}:
   *   put:
   *     summary: Update module metadata
   *     tags: [Modules]
   *     security:
   *       - bearerAuth: []
   *     description: Key is immutable — only name, group, description, sortOrder can change.
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *     responses:
   *       200:
   *         description: Module updated
   */
  @Put(':id')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(updateModuleSchema)])
  async update(req: Request, res: Response): Promise<void> {
    const mod = await moduleService.update(req.params.id, req.body);
    ok(res, 'Module updated', mod);
  }

  /**
   * @swagger
   * /modules/{id}/toggle:
   *   patch:
   *     summary: Toggle module active/inactive globally
   *     tags: [Modules]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       is_active=false is the GLOBAL kill switch — no org may use this module regardless of
   *       organization_modules grants or role permissions. Use with caution.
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
   *             required: [isActive]
   *             properties:
   *               isActive:
   *                 type: boolean
   *     responses:
   *       200:
   *         description: Module toggled
   */
  @Patch(':id/toggle')
  @Middleware([requireAuth('admin'), requirePlatformAdmin])
  async toggle(req: Request, res: Response): Promise<void> {
    const { isActive } = req.body as { isActive: boolean };
    const mod = await moduleService.toggleActive(req.params.id, isActive);
    ok(res, `Module ${isActive ? 'activated' : 'deactivated'}`, mod);
  }
}
