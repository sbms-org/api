import app, { appReady } from './app';
import logger from './configurations/logger';
import { config } from './configurations/env.config';
import { dataSource } from './configurations/db.config';
import { Server } from 'http';

const port = Number(process.env.PORT) || 4242;

let server: Server;

const start = async (): Promise<void> => {
  // Wait for the initial database connection attempt before accepting traffic.
  await appReady;

  server = app.listen(port, '0.0.0.0', () => {
    logger.info(`Server (PID ${process.pid}) is running on port ${port}`);

    // The payment scheduler belongs to the frozen legacy property-management
    // surface. SBMS revision 2 has no in-app payments (ADR-009).
    if (config.legacy.pmEnabled) {
      import('./jobs/payment.scheduler')
        .then(({ PaymentScheduler }) => {
          const scheduler = new PaymentScheduler();
          scheduler.start();
          logger.info('Payment Scheduler started');
        })
        .catch((error) => {
          logger.error('Payment Scheduler failed to start', error);
        });
    }
  });
};

start().catch((error) => {
  logger.error('Failed to start server', error);
  process.exit(1);
});

const gracefulShutdown = async (signal: string) => {
  logger.info(`${signal} signal received. Shutting down gracefully...`);

  if (!server) {
    logger.error('Server was not listening; exiting.');
    process.exit(1);
  }

  server.close(async () => {
    logger.info('Server closed.');
    try {
      if (dataSource.isInitialized) {
        await dataSource.destroy();
        logger.info('Database connection closed.');
      }
    } catch (err) {
      logger.error('Error during database teardown', err);
    }
    process.exit(0);
  });

  // If server hasn't closed in 10s, force shutdown
  setTimeout(() => {
    logger.error('Could not close connections in time, forcefully shutting down');
    process.exit(1);
  }, 10000);
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', { promise, reason });
  // In production, we might want to shut down gracefully
  // gracefulShutdown('unhandledRejection');
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  gracefulShutdown('uncaughtException');
});
