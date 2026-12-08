/**
 * Bootstrap OpenAPI document for the SBMS surface.
 *
 * The full contract of record is `docs/API-CONTRACT.md`. This document is the
 * machine-readable bootstrap served by GET /openapi.json; it covers the
 * liveness/readiness endpoints and the top-level SBMS resources so generated
 * clients and health tooling have a stable entry point while the complete
 * operation catalogue is generated.
 */
export const sbmsOpenApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'ServiceBook Management System API',
    version: '2.0.0',
    description:
      'Revision 2 API boundary. Roles: client, provider, support_agent, administrator. ' +
      'Payment settlement, invoicing, fees and payouts are out of scope.',
  },
  servers: [{ url: '/api/v1', description: 'Current deployment' }],
  tags: [
    { name: 'Meta', description: 'Liveness, readiness and API description' },
    { name: 'Config', description: 'Public client configuration (maps)' },
    { name: 'Auth', description: 'Registration, OTP, login and sessions' },
    { name: 'Discovery', description: 'Search, work feed and saved places' },
    { name: 'Providers', description: 'Profiles, services and availability' },
    { name: 'Bookings', description: 'Booking, meeting logistics and check-in' },
    { name: 'Showcase', description: 'Work posts, consent and engagement' },
    { name: 'Support', description: 'Issues, knowledge base and moderation' },
    { name: 'Hiring', description: 'Job posts, applications and agreements' },
    { name: 'Reporting', description: 'Insight reports, exports and schedules' },
    { name: 'Administration', description: 'Verification, moderation and settings' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['Meta'],
        operationId: 'getHealth',
        summary: 'Liveness probe',
        responses: { '200': { description: 'Process is alive' } },
      },
    },
    '/ready': {
      get: {
        tags: ['Meta'],
        operationId: 'getReady',
        summary: 'Readiness probe (database and migrations)',
        responses: {
          '200': { description: 'Ready to serve traffic' },
          '503': { description: 'Database unavailable or migrations pending' },
        },
      },
    },
    '/openapi.json': {
      get: {
        tags: ['Meta'],
        operationId: 'getOpenApi',
        summary: 'This document',
        responses: { '200': { description: 'OpenAPI document' } },
      },
    },
    '/config/maps': {
      get: {
        tags: ['Config'],
        operationId: 'getMapConfig',
        summary: 'Public MapTiler key, style URL and raster tile URL',
        description:
          'Unauthenticated. The returned key is intended for client use and ' +
          'must be restricted by HTTP referrer/domain in the MapTiler console. ' +
          'Secrets are never returned.',
        responses: {
          '200': { description: 'Map provider configuration' },
        },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        operationId: 'register',
        summary: 'Register a client or provider account',
        responses: { '201': { description: 'OTP challenge created' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        operationId: 'login',
        summary: 'Log in with a device-bound session',
        responses: { '200': { description: 'Access and refresh tokens' } },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        operationId: 'getMe',
        summary: 'Current user, roles and permissions',
        responses: { '200': { description: 'Current user' } },
      },
    },
    '/providers': {
      get: {
        tags: ['Discovery'],
        operationId: 'searchProviders',
        summary: 'Search providers near a location',
        responses: { '200': { description: 'Ranked provider list' } },
      },
    },
    '/work-posts': {
      get: {
        tags: ['Discovery'],
        operationId: 'listWorkFeed',
        summary: 'Nearby work feed',
        responses: { '200': { description: 'Ranked post list' } },
      },
    },
    '/bookings': {
      get: {
        tags: ['Bookings'],
        operationId: 'listBookings',
        summary: 'Bookings visible to the caller',
        responses: { '200': { description: 'Booking list' } },
      },
      post: {
        tags: ['Bookings'],
        operationId: 'createBooking',
        summary: 'Create a booking request',
        responses: { '201': { description: 'Booking created' } },
      },
    },
    '/work-posts/{postId}/request-consent': {
      post: {
        tags: ['Showcase'],
        operationId: 'requestConsent',
        summary: 'Request client consent for a frozen media version',
        parameters: [
          { name: 'postId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { '201': { description: 'Consent request created' } },
      },
    },
    '/issues': {
      post: {
        tags: ['Support'],
        operationId: 'createIssue',
        summary: 'Open an issue ticket',
        responses: { '201': { description: 'Issue created' } },
      },
    },
    '/job-posts': {
      get: {
        tags: ['Hiring'],
        operationId: 'listJobPosts',
        summary: 'List open job posts',
        responses: { '200': { description: 'Job post list' } },
      },
    },
    '/reports/summary': {
      get: {
        tags: ['Reporting'],
        operationId: 'getReportSummary',
        summary: 'Role-scoped insight summary',
        responses: { '200': { description: 'Report summary' } },
      },
    },
    '/admin/verifications': {
      get: {
        tags: ['Administration'],
        operationId: 'listVerifications',
        summary: 'Verification queue',
        responses: { '200': { description: 'Verification queue' } },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ bearerAuth: [] }],
} as const;
