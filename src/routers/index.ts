/* src/routers/index.ts */

import { Router } from 'express';

// SBMS domain routers (revision 2). These are always loaded.
export { SbmsAuthRouter } from './sbms/auth.routes';
export { SbmsConfigRouter } from './sbms/config.routes';
export { SbmsBookingsRouter } from './sbms/bookings.routes';
export { SbmsCompaniesRouter } from './sbms/companies.routes';
export { SbmsPaymentsRouter } from './sbms/payments.routes';
export { SbmsPlacesRouter } from './sbms/places.routes';
export { SbmsCatalogRouter } from './sbms/catalog.routes';
export { SbmsProvidersRouter } from './sbms/providers.routes';
export { SbmsUsersRouter } from './sbms/users.routes';
export { SbmsShowcaseRouter } from './sbms/showcase.routes';
export { SbmsSupportRouter } from './sbms/support.routes';
export { SbmsBrokerRouter } from './sbms/broker.routes';
export { SbmsHiringRouter } from './sbms/hiring.routes';
export { SbmsCommunicationRouter } from './sbms/communication.routes';
export { SbmsTrustRouter } from './sbms/trust.routes';
export { SbmsPlatformRouter } from './sbms/platform.routes';
export { SbmsUploadsRouter } from './sbms/uploads.routes';

/**
 * Legacy property-management routers.
 *
 * They are loaded only when `LEGACY_PM_ENABLED=true` (ADR-004). Keeping the
 * `require` calls inside this function means a default SBMS process never
 * imports the legacy controllers, their TypeORM entities or heavy transitive
 * dependencies such as `exceljs`.
 */
export function loadLegacyRouters(): Record<string, Router> {
  return {
    AuthRouter: require('./auth.routes').AuthRouter as Router,
    BuildingRouter: require('./building.routes').default as Router,
    UnitRouter: require('./unit.routes').default as Router,
    TenantRouter: require('./tenant.routes').default as Router,
    OwnerRouter: require('./owner.routes').default as Router,
    OwnerPaymentMethodRouter: require('./owner-payment-method.routes').default as Router,
    TenantAppRouter: require('./tenant_app.routes').default as Router,
    AdminRouter: require('./admin.routes').default as Router,
    PmRouter: require('./pm.routes').default as Router,
    FileRouter: require('./file.routes').default as Router,
    JobsRouter: require('./jobs.routes').default as Router,
    NotificationPreferencesRouter: require('./notification-preferences.routes').default as Router,
    UserProfileRouter: require('./user-profile.routes').default as Router,
    TestNotificationsRouter: require('./test-notifications.routes').default as Router,
  };
}
