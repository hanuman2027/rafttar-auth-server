import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Post, Get, Put, Middleware } from '@overnightjs/core';
import { authService } from '@services/auth.service';
import { sessionService } from '@services/session.service';
import { validate } from '@middleware/validate.middleware';
import { requireAuth } from '@middleware/auth.middleware';
import {
  loginLimiter,
  registerLimiter,
  passwordResetLimiter,
  refreshLimiter,
} from '@middleware/rateLimiter.middleware';
import {
  registerSchema,
  loginSchema,
  refreshSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '@validators/auth.validators';
import { ok, created } from '@utils/response';
import { AppError, AuthenticatedRequest } from '@apptypes/index';
import { config } from '@config/index';
import ms from 'ms';

// ── Cookie helpers ────────────────────────────────────────────────────────────
function setAuthCookies(res: Response, tokens: { accessToken: string; refreshToken: string; expiresIn: number }): void {
  const secure = config.isProd;
  res.cookie('accessToken', tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    maxAge: tokens.expiresIn * 1000,
  });
  res.cookie('refreshToken', tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    maxAge: ms(config.jwt.refreshExpiresIn as string),
    path: '/api/v1/auth/refresh',
  });
}

function clearAuthCookies(res: Response): void {
  res.clearCookie('accessToken');
  res.clearCookie('refreshToken', { path: '/api/v1/auth/refresh' });
}

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Authentication & identity operations
 */
@Controller('api/v1/auth')
export class AuthController {

  /**
   * @swagger
   * /auth/register:
   *   post:
   *     summary: Register a new user
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email, password, fullName, platform]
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
   *               platform:
   *                 type: string
   *                 enum: [buyer, seller]
   *               orgName:
   *                 type: string
   *                 description: Required for seller registration
   *     responses:
   *       201:
   *         description: Registration successful
   *       409:
   *         description: Email already registered
   */
  @Post('register')
  @Middleware([registerLimiter, validate(registerSchema)])
  async register(req: Request, res: Response): Promise<void> {
    const result = await authService.register(req.body);
    created(res, result.message, { userId: result.userId });
  }

  /**
   * @swagger
   * /auth/login:
   *   post:
   *     summary: Login with email and password
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email, password, platform]
   *             properties:
   *               email:
   *                 type: string
   *               password:
   *                 type: string
   *               platform:
   *                 type: string
   *                 enum: [buyer, seller, admin]
   *               deviceInfo:
   *                 type: object
   *     responses:
   *       200:
   *         description: Login successful. Tokens set as httpOnly cookies (accessToken, refreshToken).
   *       401:
   *         description: Invalid credentials
   *       403:
   *         description: Access denied for platform
   */
  @Post('login')
  @Middleware([loginLimiter, validate(loginSchema)])
  async login(req: Request, res: Response): Promise<void> {
    const meta = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      deviceInfo: req.body.deviceInfo,
    };
    const { accessToken, refreshToken, expiresIn, user } = await authService.login(req.body, meta);
    setAuthCookies(res, { accessToken, refreshToken, expiresIn });
    ok(res, 'Login successful', { expiresIn, user });
  }

  /**
   * @swagger
   * /auth/logout:
   *   post:
   *     summary: Logout current session
   *     tags: [Auth]
   *     security:
   *       - cookieAuth: []
   *     responses:
   *       200:
   *         description: Logged out successfully. Auth cookies cleared.
   */
  @Post('logout')
  @Middleware([requireAuth('buyer')])
  async logout(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    await sessionService.revokeSession(authReq.sessionId, authReq.user.sub);
    clearAuthCookies(res);
    ok(res, 'Logged out successfully');
  }

  /**
   * @swagger
   * /auth/refresh:
   *   post:
   *     summary: Rotate access + refresh tokens using the refreshToken cookie
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [platform]
   *             properties:
   *               platform:
   *                 type: string
   *                 enum: [buyer, seller, admin]
   *     responses:
   *       200:
   *         description: New token pair issued as httpOnly cookies
   *       401:
   *         description: Missing, invalid, or expired refresh token cookie
   */
  @Post('refresh')
  @Middleware([refreshLimiter, validate(refreshSchema)])
  async refresh(req: Request, res: Response): Promise<void> {
    const rawRefreshToken = req.cookies?.refreshToken as string | undefined;
    if (!rawRefreshToken) throw new AppError('No refresh token provided', 401);
    const { platform } = req.body;
    const tokens = await sessionService.rotateRefreshToken(rawRefreshToken, platform);
    setAuthCookies(res, tokens);
    ok(res, 'Token refreshed', { expiresIn: tokens.expiresIn });
  }

  /**
   * @swagger
   * /auth/me:
   *   get:
   *     summary: Get current authenticated user
   *     tags: [Auth]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Current user data
   */
  @Get('me')
  @Middleware([requireAuth('seller')])
  async getMe(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const user = await authService.getMe(authReq.user.sub);
    ok(res, 'User retrieved', user);
  }

  /**
   * @swagger
   * /auth/me:
   *   put:
   *     summary: Update current user profile
   *     tags: [Auth]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               fullName:
   *                 type: string
   *               phone:
   *                 type: string
   *     responses:
   *       200:
   *         description: Profile updated
   */
  @Put('me')
  @Middleware([requireAuth('buyer'), validate(updateProfileSchema)])
  async updateMe(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const user = await authService.updateProfile(authReq.user.sub, req.body);
    ok(res, 'Profile updated', user);
  }

  /**
   * @swagger
   * /auth/email/verify:
   *   post:
   *     summary: Verify email address with token
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [token]
   *             properties:
   *               token:
   *                 type: string
   *     responses:
   *       200:
   *         description: Email verified
   *       400:
   *         description: Invalid or expired token
   */
  @Post('email/verify')
  @Middleware([validate(verifyEmailSchema)])
  async verifyEmail(req: Request, res: Response): Promise<void> {
    await authService.verifyEmail(req.body.token);
    ok(res, 'Email verified successfully');
  }

  /**
   * @swagger
   * /auth/email/resend:
   *   post:
   *     summary: Resend email verification
   *     tags: [Auth]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Verification email sent
   */
  @Post('email/resend')
  @Middleware([requireAuth('buyer')])
  async resendVerification(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const platform = authReq.user.platform === 'admin' ? 'seller' : authReq.user.platform;
    await authService.resendEmailVerification(authReq.user.sub, platform as 'buyer' | 'seller');
    ok(res, 'Verification email sent');
  }

  /**
   * @swagger
   * /auth/password/forgot:
   *   post:
   *     summary: Request password reset email
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email]
   *             properties:
   *               email:
   *                 type: string
   *                 format: email
   *     responses:
   *       200:
   *         description: If the email exists, a reset link has been sent
   */
  @Post('password/forgot')
  @Middleware([passwordResetLimiter, validate(forgotPasswordSchema)])
  async forgotPassword(req: Request, res: Response): Promise<void> {
    await authService.forgotPassword(req.body);
    ok(res, 'If that email is registered, a reset link has been sent');
  }

  /**
   * @swagger
   * /auth/password/reset:
   *   post:
   *     summary: Reset password using reset token
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [token, password, confirmPassword]
   *             properties:
   *               token:
   *                 type: string
   *               password:
   *                 type: string
   *               confirmPassword:
   *                 type: string
   *     responses:
   *       200:
   *         description: Password reset successful
   *       400:
   *         description: Invalid or expired token
   */
  @Post('password/reset')
  @Middleware([validate(resetPasswordSchema)])
  async resetPassword(req: Request, res: Response): Promise<void> {
    await authService.resetPassword(req.body);
    ok(res, 'Password reset successful. Please log in with your new password.');
  }

  /**
   * @swagger
   * /auth/password/change:
   *   post:
   *     summary: Change password (authenticated)
   *     tags: [Auth]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [currentPassword, newPassword, confirmPassword]
   *             properties:
   *               currentPassword:
   *                 type: string
   *               newPassword:
   *                 type: string
   *               confirmPassword:
   *                 type: string
   *     responses:
   *       200:
   *         description: Password changed. All other sessions revoked.
   */
  @Post('password/change')
  @Middleware([requireAuth('buyer'), validate(changePasswordSchema)])
  async changePassword(req: Request, res: Response): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    await authService.changePassword(authReq.user.sub, authReq.sessionId, req.body);
    ok(res, 'Password changed. All other sessions have been logged out.');
  }
}
