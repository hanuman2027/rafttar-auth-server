import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { config } from '@config/index';
import { logger } from '@utils/logger';
import * as schema from './schema';

// ── Connection pool ──────────────────────────────────────────────────────────
const pool = new Pool({
  connectionString: config.db.url,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  logger.error('Unexpected PG pool error', { error: err.message });
});

// ── Drizzle client ───────────────────────────────────────────────────────────
// SQL query logging only when LOG_LEVEL=debug. Otherwise too noisy.
export const db = drizzle(pool, { schema, logger: config.logging.level === 'debug' });

// ── Health check ─────────────────────────────────────────────────────────────
export async function checkDbConnection(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    logger.info('Database connection established');
  } finally {
    client.release();
  }
}

// ── Graceful shutdown ────────────────────────────────────────────────────────
export async function closeDbConnection(): Promise<void> {
  await pool.end();
  logger.info('Database pool closed');
}

export { pool };
