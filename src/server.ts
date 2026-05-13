import 'dotenv/config';
import { App } from './app';
import { config } from '@config/index';
import { logger } from '@utils/logger';
import { checkDbConnection, closeDbConnection } from '@db/index';

async function bootstrap(): Promise<void> {
  // Validate DB connection before binding port
  await checkDbConnection();

  const application = new App();
  const server = application.getApp().listen(config.port, () => {
    logger.info(`🚀 Rafftar Auth Server running`, {
      port: config.port,
      env: config.env,
      docs: `http://localhost:${config.port}/api/${config.apiVersion}/docs`,
    });
  });

  // ── Graceful shutdown ──────────────────────────────────────────────────────
  const shutdown = async (signal: string) => {
    logger.info(`${signal} received. Shutting down gracefully...`);

    server.close(async () => {
      try {
        await closeDbConnection();
        logger.info('Shutdown complete');
        process.exit(0);
      } catch (err) {
        logger.error('Error during shutdown', { error: (err as Error).message });
        process.exit(1);
      }
    });

    // Force kill after 15s
    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 15000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception', { error: err.message, stack: err.stack });
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled rejection', { reason });
    process.exit(1);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
