import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { badRequest } from '@utils/response';

type RequestPart = 'body' | 'query' | 'params';

// ── Zod validation middleware factory ───────────────────────────────────────
export function validate(schema: ZodSchema, part: RequestPart = 'body') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[part]);

    if (!result.success) {
      const errors = formatZodErrors(result.error);
      badRequest(res, 'Validation failed', errors);
      return;
    }

    // Replace with parsed + coerced values
    req[part] = result.data;
    next();
  };
}

// ── Format ZodError into field → messages map ────────────────────────────────
function formatZodErrors(error: ZodError): Record<string, string[]> {
  const formatted: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_root';
    if (!formatted[key]) formatted[key] = [];
    formatted[key].push(issue.message);
  }
  return formatted;
}
