import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Post, Middleware } from '@overnightjs/core';
import { actionService } from '@services/rbac/action.service';
import { requireAuth, requireAnyAuth, requirePlatformAdmin } from '@middleware/auth.middleware';
import { validate } from '@middleware/validate.middleware';
import { createActionSchema } from '@validators/rbac.validators';
import { ok, created } from '@utils/response';

/**
 * @swagger
 * tags:
 *   name: Actions
 *   description: Permission action verb catalog (admin only). Seed data covers all standard verbs.
 */
@Controller('api/v1/actions')
export class ActionController {

  /**
   * @swagger
   * /actions:
   *   post:
   *     summary: Create a new action verb
   *     tags: [Actions]
   *     security:
   *       - bearerAuth: []
   *     description: |
   *       Action keys are immutable after creation. Standard seed keys:
   *       read, write, delete, approve, bid, award, invite, export.
   *       New verbs require a seed migration — not arbitrary creation.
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
   *                 example: submit
   *               name:
   *                 type: string
   *                 example: Submit
   *     responses:
   *       201:
   *         description: Action created
   *       409:
   *         description: Key already exists
   */
  @Post('')
  @Middleware([requireAuth('admin'), requirePlatformAdmin, validate(createActionSchema)])
  async create(req: Request, res: Response): Promise<void> {
    const action = await actionService.create(req.body);
    created(res, 'Action created', action);
  }

  /**
   * @swagger
   * /actions:
   *   get:
   *     summary: List all action verbs
   *     tags: [Actions]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Action list
   */
  @Get('')
  @Middleware([requireAnyAuth()])
  async list(_req: Request, res: Response): Promise<void> {
    const data = await actionService.list();
    ok(res, 'Actions retrieved', data);
  }
}
