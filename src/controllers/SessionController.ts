import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Get, Delete, Middleware } from '@overnightjs/core';
import { sessionService } from '@services/session.service';
import { requireAnyAuth } from '@middleware/auth.middleware';
import { validate } from '@middleware/validate.middleware';
import { sessionIdParamSchema } from '@validators/user.validators';
import { ok, noContent } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';

/**
 * @swagger
 * tags:
 *   name: Sessions
 *   description: Session management (active devices, revocation)
 */
@Controller('api/v1/sessions')
export class SessionController {

  /**
   * @swagger
   * /sessions:
   *   get:
   *     summary: List all active sessions for current user
   *     tags: [Sessions]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: List of active sessions
   */
  @Get('')
  @Middleware([requireAnyAuth()])
  async listSessions(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const data = await sessionService.listUserSessions(authReq.user.sub);
    ok(res, 'Sessions retrieved', data);
  }

  /**
   * @swagger
   * /sessions/{id}:
   *   delete:
   *     summary: Revoke a specific session (log out device)
   *     tags: [Sessions]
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
   *         description: Session revoked
   *       404:
   *         description: Session not found
   */
  @Delete(':id')
  @Middleware([requireAnyAuth(), validate(sessionIdParamSchema, 'params')])
  async revokeSession(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    await sessionService.revokeSession(req.params.id, authReq.user.sub);
    noContent(res);
  }

  /**
   * @swagger
   * /sessions:
   *   delete:
   *     summary: Revoke all sessions (log out everywhere)
   *     tags: [Sessions]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: platform
   *         schema:
   *           type: string
   *           enum: [buyer, seller, admin]
   *         description: Scope revocation to a specific platform
   *     responses:
   *       204:
   *         description: All sessions revoked
   */
  @Delete('')
  @Middleware([requireAnyAuth()])
  async revokeAllSessions(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const platform = req.query.platform as 'buyer' | 'supplier' | 'factory' | 'admin' | 'warehouse' | 'onboarding' | undefined;
    await sessionService.revokeAllSessions(authReq.user.sub, platform);
    noContent(res);
  }
}
