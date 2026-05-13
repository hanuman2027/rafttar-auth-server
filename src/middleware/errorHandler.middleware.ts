import { Request, Response, NextFunction } from 'express';
import { JsonWebTokenError, TokenExpiredError } from 'jsonwebtoken';
import { AppError } from '@apptypes/index';
import { logger } from '@utils/logger';
import { config } from '@config/index';

const PG_UNIQUE_VIOLATION = '23505';

// ── Central error handler (must have 4 params for Express to recognize it) ──
export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  // Log everything
  logger.error('Unhandled error', {
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
    ip: req.ip,
  });

  // Operational errors (thrown by us intentionally)
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
    return;
  }

  // JWT errors
  if (err instanceof TokenExpiredError) {
    res.status(401).json({ success: false, message: 'Token expired' });
    return;
  }

  if (err instanceof JsonWebTokenError) {
    res.status(401).json({ success: false, message: 'Invalid token' });
    return;
  }

  // Postgres unique violation
  if ((err as NodeJS.ErrnoException).code === PG_UNIQUE_VIOLATION) {
    res.status(409).json({ success: false, message: 'Resource already exists' });
    return;
  }

  // Default 500 — in dev, surface Drizzle's wrapped cause so the real DB error is visible
  let message: string;
  if (config.isDev) {
    const cause = (err as NodeJS.ErrnoException & { cause?: Error }).cause;
    message = cause ? `${cause.message} — [query] ${err.message}` : err.message;
  } else {
    message = 'Internal server error';
  }
  res.status(500).json({ success: false, message });
}

// ── 404 handler ──────────────────────────────────────────────────────────────
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found`,
  });
}
