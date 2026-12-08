import 'dotenv/config'; // Import and configure dotenv
import express, { Application } from 'express';
// import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { swaggerDocument } from './swagger';
import { sbmsOpenApiDocument } from './openapi/sbms-openapi';
import { dataSource } from './configurations/db.config';
import { config } from './configurations/env.config';
import logger from './configurations/logger';
import { correlationIdHandler } from './middlewares/correlation-id.handler';
import { devSecretHandler } from './middlewares/dev-secret.handler';
import { typeCleanupHandler } from './middlewares/type-cleanup.handler';
import { errorHandler } from './middlewares/error-handler';
import * as Routes from './routers';

class App {
  public express: Application = express();

  /** Resolves once the initial database connection attempt has finished. */
  public readonly ready: Promise<void>;

  constructor() {
    this.setPreMiddleware();
    this.mountRoutes();
    this.setPostMiddleware();
    this.ready = this.initDatabase();
  }

  private setPreMiddleware(): void {
    this.express.use(correlationIdHandler);
    this.express.use(devSecretHandler);

    // Security Middlewares
    // this.express.use(helmet());
    this.express.use(cors({
      origin: config.app.corsOrigins,
      credentials: true
    }));

    // Rate Limiting (Relaxed if dev secret present)
    const limiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 100,
      skip: (req) => (req as any).isDevTesting,
      message: 'Too many requests from this IP, please try again after 15 minutes',
    });
    this.express.use(limiter);

    this.express.use(express.json());
    this.express.use(express.urlencoded({ extended: false }));
    this.express.use(typeCleanupHandler);
    this.express.use(express.static('uploads'));

    // Logging
    this.express.use(
      morgan(
        ':remote-addr :remote-user :method :url HTTP/:http-version :status :res[content-length] - :response-time ms',
        {
          stream: {
            write: (message: string) => logger.info(message.trim()),
          },
        }
      )
    );

    // Swagger
    this.express.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
  }

  private mountRoutes(): void {
    this.express.get('/', (req, res) => {
      res.status(200).json({ success: true, message: 'API is running' });
    });

    this.express.get('/health', async (req, res) => {
      const isConnected = dataSource.isInitialized;
      res.status(isConnected ? 200 : 503).json({
        success: isConnected,
        message: isConnected ? 'Database Connected' : 'Database Disconnected',
      });
    });

    this.express.get('/ready', async (req, res) => {
      try {
        if (!dataSource.isInitialized) {
          res.status(503).json({ ready: false, reason: 'database_not_initialized' });
          return;
        }
        await dataSource.query('SELECT 1');
        const migrationsPending = await dataSource.showMigrations();
        if (migrationsPending) {
          res.status(503).json({ ready: false, reason: 'migrations_pending' });
          return;
        }
        res.status(200).json({ ready: true });
      } catch (error) {
        logger.error('Readiness check failed', error);
        res.status(503).json({ ready: false, reason: 'dependency_unavailable' });
      }
    });

    this.express.get('/openapi.json', (req, res) => {
      if (config.app.nodeEnv === 'production') {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.status(200).json(sbmsOpenApiDocument);
    });

    this.express.use(`${config.app.apiBase}/auth`, Routes.SbmsAuthRouter);

    // SBMS domain routers (ADR-002: /api/v1 is the only client data boundary)
    this.express.use(config.app.apiBase, Routes.SbmsConfigRouter);
    this.express.use(config.app.apiBase, Routes.SbmsPlacesRouter);
    this.express.use(config.app.apiBase, Routes.SbmsCatalogRouter);
    this.express.use(config.app.apiBase, Routes.SbmsProvidersRouter);
    this.express.use(config.app.apiBase, Routes.SbmsBookingsRouter);
    this.express.use(config.app.apiBase, Routes.SbmsShowcaseRouter);
    this.express.use(config.app.apiBase, Routes.SbmsSupportRouter);
    this.express.use(config.app.apiBase, Routes.SbmsHiringRouter);
    this.express.use(config.app.apiBase, Routes.SbmsCommunicationRouter);
    this.express.use(config.app.apiBase, Routes.SbmsTrustRouter);
    this.express.use(config.app.apiBase, Routes.SbmsPlatformRouter);
    this.express.use(config.app.apiBase, Routes.SbmsUploadsRouter);
    this.express.use(`${config.app.apiBase}/admin/users`, Routes.SbmsUsersRouter);

    // Revision 2 retired surfaces. Code is retained for a later release but
    // is not reachable unless explicitly enabled.
    if (config.sbms.companiesEnabled) {
      this.express.use(config.app.apiBase, Routes.SbmsCompaniesRouter);
    }
    if (config.sbms.brokerEnabled) {
      this.express.use(config.app.apiBase, Routes.SbmsBrokerRouter);
    }
    if (config.sbms.paymentsEnabled) {
      this.express.use(config.app.apiBase, Routes.SbmsPaymentsRouter);
    }

    // Legacy property-management routes are frozen behind LEGACY_PM_ENABLED
    // (ADR-004). They are never mounted on an SBMS deployment by default, and
    // the modules are not even required unless the flag is on.
    if (config.legacy.pmEnabled) {
      const legacy = Routes.loadLegacyRouters();
      this.express.use(`${config.app.apiBase}/auth`, legacy.AuthRouter);
      this.express.use(`${config.app.apiBase}/buildings`, legacy.BuildingRouter);
      this.express.use(`${config.app.apiBase}/units`, legacy.UnitRouter);
      this.express.use(`${config.app.apiBase}/tenants`, legacy.TenantRouter);
      this.express.use(`${config.app.apiBase}/owner`, legacy.OwnerRouter);
      this.express.use(`${config.app.apiBase}/owner-payment-methods`, legacy.OwnerPaymentMethodRouter);
      this.express.use(`${config.app.apiBase}/tenant`, legacy.TenantAppRouter);
      this.express.use(`${config.app.apiBase}/admin`, legacy.AdminRouter);
      this.express.use(`${config.app.apiBase}/pm`, legacy.PmRouter);
      this.express.use(`${config.app.apiBase}/files`, legacy.FileRouter);
      this.express.use(`${config.app.apiBase}/jobs`, legacy.JobsRouter);
      this.express.use(`${config.app.apiBase}/notification-preferences`, legacy.NotificationPreferencesRouter);
      this.express.use(`${config.app.apiBase}/user`, legacy.UserProfileRouter);
      this.express.use(`${config.app.apiBase}/test`, legacy.TestNotificationsRouter);
    }

    // Handle 404
    this.express.use((req, res) => {
      res.status(404).json({
        success: false,
        message: `Route ${req.method} ${req.url} Not Found`,
      });
    });
  }

  private setPostMiddleware(): void {
    this.express.use(errorHandler);
  }

  private async initDatabase(): Promise<void> {
    try {
      if (!dataSource.isInitialized) {
        await dataSource.initialize();
        logger.info('Data Source has been initialized');
      }
    } catch (error) {
      logger.error('Error during Data Source initialization', error);
      // Don't crash here, might retry or let health check handle it
    }
  }
}

const app = new App();

/**
 * Await this before `listen()` so the API does not accept requests while the
 * TypeORM connection is still being established (which previously surfaced as
 * spurious `Connection is not established` 500s during startup).
 */
export const appReady: Promise<void> = app.ready;

export default app.express;
