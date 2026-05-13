import { Response } from 'express';

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: string;
  errors?: Record<string, string[]>;
  meta?: Record<string, unknown>;
}

// ── Success responses ───────────────────────────────────────────────────────
export function ok<T>(res: Response, message: string, data?: T, meta?: Record<string, unknown>): Response {
  const body: ApiResponse<T> = { success: true, message, ...(data !== undefined ? { data } : {}), ...(meta ? { meta } : {}) };
  return res.status(200).json(body);
}

export function created<T>(res: Response, message: string, data?: T): Response {
  const body: ApiResponse<T> = { success: true, message, ...(data !== undefined ? { data } : {}) };
  return res.status(201).json(body);
}

export function noContent(res: Response): Response {
  return res.status(204).send();
}

// ── Error responses ─────────────────────────────────────────────────────────
export function badRequest(res: Response, message: string, errors?: Record<string, string[]>): Response {
  const body: ApiResponse = { success: false, message, ...(errors ? { errors } : {}) };
  return res.status(400).json(body);
}

export function unauthorized(res: Response, message = 'Unauthorized'): Response {
  return res.status(401).json({ success: false, message });
}

export function forbidden(res: Response, message = 'Forbidden'): Response {
  return res.status(403).json({ success: false, message });
}

export function notFound(res: Response, message = 'Not found'): Response {
  return res.status(404).json({ success: false, message });
}

export function conflict(res: Response, message: string): Response {
  return res.status(409).json({ success: false, message });
}

export function tooManyRequests(res: Response, message = 'Too many requests'): Response {
  return res.status(429).json({ success: false, message });
}

export function internalError(res: Response, message = 'Internal server error'): Response {
  return res.status(500).json({ success: false, message });
}

// ── Pagination meta helper ──────────────────────────────────────────────────
export function paginationMeta(page: number, limit: number, total: number) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    hasNext: page * limit < total,
    hasPrev: page > 1,
  };
}
