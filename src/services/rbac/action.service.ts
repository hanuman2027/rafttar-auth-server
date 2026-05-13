import { db } from '@db/index';
import { actions } from '@db/schema';
import { AppError } from '@apptypes/index';
import { eq } from 'drizzle-orm';
import { logger } from '@utils/logger';
import type { CreateActionDto } from '@validators/rbac.validators';

export class ActionService {
  async create(dto: CreateActionDto): Promise<object> {
    const [existing] = await db.select({ id: actions.id }).from(actions).where(eq(actions.key, dto.key)).limit(1);
    if (existing) throw new AppError(`Action key '${dto.key}' already exists`, 409);

    const [action] = await db.insert(actions).values(dto).returning();
    logger.info('Action created', { key: dto.key });
    return action;
  }

  async list(): Promise<object[]> {
    return db.select().from(actions).orderBy(actions.key);
  }

  async getByKey(key: string): Promise<object> {
    const [action] = await db.select().from(actions).where(eq(actions.key, key)).limit(1);
    if (!action) throw new AppError(`Action '${key}' not found`, 404);
    return action;
  }
}

export const actionService = new ActionService();
