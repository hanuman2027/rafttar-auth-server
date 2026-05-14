import { Response } from 'express';
import { config } from '@config/index';
import ms from 'ms';

export class CookieHelper {
  /**
   * Sets authentication cookies (accessToken and refreshToken)
   */
  static setAuthCookies(
    res: Response,
    tokens: { accessToken: string; refreshToken: string; expiresIn: number }
  ): void {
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

  /**
   * Clears authentication cookies
   */
  static clearAuthCookies(res: Response): void {
    res.clearCookie('accessToken', {
      httpOnly: true,
      secure: config.isProd,
      sameSite: 'lax',
      path: '/',
    });
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: config.isProd,
      sameSite: 'lax',
      path: '/api/v1/auth/refresh',
    });
  }
}
