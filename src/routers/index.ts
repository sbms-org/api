/* src/routers/index.ts */

export { AuthRouter } from './auth.routes';
export { SbmsBookingsRouter } from './sbms/bookings.routes';
export { SbmsCompaniesRouter } from './sbms/companies.routes';
export { SbmsPaymentsRouter } from './sbms/payments.routes';
export { SbmsPlacesRouter } from './sbms/places.routes';
export { SbmsCatalogRouter } from './sbms/catalog.routes';
export { SbmsProvidersRouter } from './sbms/providers.routes';
export { SbmsUsersRouter } from './sbms/users.routes';
export { default as BuildingRouter } from './building.routes';
export { default as UnitRouter } from './unit.routes';
export { default as TenantRouter } from './tenant.routes';
export { default as OwnerRouter } from './owner.routes';
export { default as OwnerPaymentMethodRouter } from './owner-payment-method.routes';
export { default as TenantAppRouter } from './tenant_app.routes';
export { default as AdminRouter } from './admin.routes';
export { default as PmRouter } from './pm.routes';
export { default as FileRouter } from './file.routes';
export { default as JobsRouter } from './jobs.routes';
export { default as NotificationPreferencesRouter } from './notification-preferences.routes';
export { default as UserProfileRouter } from './user-profile.routes';
export { default as TestNotificationsRouter } from './test-notifications.routes';
