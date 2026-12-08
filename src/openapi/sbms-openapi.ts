/**
 * src/openapi/sbms-openapi.ts
 *
 * OpenAPI 3.1 description of the mounted SBMS revision-2 API, plus the small
 * catalogue helpers that keep it in step with the routers.
 *
 * The human-readable contract of record is `docs/API-CONTRACT.md`. This module
 * describes the routes that are actually mounted by `src/app.ts`; retired
 * broker, company and payment routers are deliberately absent because they are
 * gated off by default (ADR-009).
 *
 * Served by:
 *   GET /openapi.json   (when API docs are enabled)
 *   GET /api-docs       (Swagger UI)
 */

import { config } from '../configurations/env.config';

const API = config.app.apiBase || '/api/v1';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Tag = string;

interface RouteSpec {
  method: Method;
  path: string;
  tag: Tag;
  summary: string;
  description?: string;
  /** Public operations override the global bearer requirement. */
  public?: boolean;
  /** Adds the Idempotency-Key header. */
  idempotency?: boolean;
  /** Adds the X-Device-ID header. */
  deviceHeader?: boolean;
  deprecated?: boolean;
  query?: string[];
  /** Component schema name for an application/json request body. */
  body?: string;
  /** Full requestBody object, used for multipart/binary endpoints. */
  requestBody?: Record<string, unknown>;
  /** Success status. Defaults to 200 (201 for POST unless overridden). */
  success?: number;
  /** Component schema name placed inside the success envelope `data`. */
  successSchema?: string;
  noContent?: boolean;
  responses?: Record<string, unknown>;
}

const R = (
  method: Method,
  path: string,
  tag: Tag,
  summary: string,
  extra: Partial<RouteSpec> = {},
): RouteSpec => ({ method, path, tag, summary, ...extra });

// ---------------------------------------------------------------------------
// Reusable pieces
// ---------------------------------------------------------------------------

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const jsonBody = (schema: string): Record<string, unknown> => ({
  required: true,
  content: {
    'application/json': { schema: ref(schema) },
  },
});

const binaryBody: Record<string, unknown> = {
  required: true,
  content: {
    'application/octet-stream': {
      schema: { type: 'string', format: 'binary' },
    },
  },
};

const multipartBody: Record<string, unknown> = {
  required: true,
  content: {
    'multipart/form-data': {
      schema: {
        type: 'object',
        required: ['file', 'purpose'],
        properties: {
          file: { type: 'string', format: 'binary' },
          purpose: {
            type: 'string',
            enum: ['work_post', 'verification', 'service', 'message', 'evidence'],
          },
        },
      },
    },
  },
};

const queryDefinitions: Record<string, Record<string, unknown>> = {
  limit: {
    name: 'limit',
    in: 'query',
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    description: 'Maximum number of items to return.',
  },
  cursor: {
    name: 'cursor',
    in: 'query',
    schema: { type: 'string' },
    description: 'Opaque keyset cursor from a previous response.',
  },
  page: {
    name: 'page',
    in: 'query',
    schema: { type: 'integer', minimum: 1, default: 1 },
  },
  page_size: {
    name: 'page_size',
    in: 'query',
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
  },
  status: {
    name: 'status',
    in: 'query',
    schema: { type: 'string' },
    description: 'Filter by resource status.',
  },
  q: {
    name: 'q',
    in: 'query',
    schema: { type: 'string' },
    description: 'Free-text search query.',
  },
  from: {
    name: 'from',
    in: 'query',
    schema: { type: 'string', format: 'date-time' },
  },
  to: {
    name: 'to',
    in: 'query',
    schema: { type: 'string', format: 'date-time' },
  },
  lat: {
    name: 'lat',
    in: 'query',
    schema: { type: 'number', minimum: -90, maximum: 90 },
  },
  lng: {
    name: 'lng',
    in: 'query',
    schema: { type: 'number', minimum: -180, maximum: 180 },
  },
  radius_km: {
    name: 'radius_km',
    in: 'query',
    schema: { type: 'number', minimum: 0 },
  },
  radius_m: {
    name: 'radius_m',
    in: 'query',
    schema: { type: 'integer', minimum: 0 },
  },
  category_id: {
    name: 'category_id',
    in: 'query',
    schema: { type: 'string', format: 'uuid' },
  },
  provider_id: {
    name: 'provider_id',
    in: 'query',
    schema: { type: 'string', format: 'uuid' },
  },
  provider_user_id: {
    name: 'provider_user_id',
    in: 'query',
    schema: { type: 'string', format: 'uuid' },
  },
  is_available: {
    name: 'is_available',
    in: 'query',
    schema: { type: 'boolean' },
  },
  min_rating: {
    name: 'min_rating',
    in: 'query',
    schema: { type: 'number', minimum: 1, maximum: 5 },
  },
  saved_place_id: {
    name: 'saved_place_id',
    in: 'query',
    schema: { type: 'string', format: 'uuid' },
  },
  type: {
    name: 'type',
    in: 'query',
    schema: { type: 'string' },
  },
  channel: {
    name: 'channel',
    in: 'query',
    schema: { type: 'string' },
  },
  unread: {
    name: 'unread',
    in: 'query',
    schema: { type: 'boolean' },
  },
  locale: {
    name: 'locale',
    in: 'query',
    schema: { type: 'string', enum: ['en', 'am'] },
  },
  namespace: {
    name: 'namespace',
    in: 'query',
    schema: { type: 'string' },
  },
  entity_type: {
    name: 'entity_type',
    in: 'query',
    schema: { type: 'string' },
  },
  actor_id: {
    name: 'actor_id',
    in: 'query',
    schema: { type: 'string', format: 'uuid' },
  },
  date_from: {
    name: 'date_from',
    in: 'query',
    schema: { type: 'string', format: 'date' },
  },
  date_to: {
    name: 'date_to',
    in: 'query',
    schema: { type: 'string', format: 'date' },
  },
  format: {
    name: 'format',
    in: 'query',
    schema: { type: 'string', enum: ['json', 'csv', 'pdf'] },
  },
  sort: {
    name: 'sort',
    in: 'query',
    schema: { type: 'string' },
  },
};

function pathParameter(name: string): Record<string, unknown> {
  if (name === 'partNumber') {
    return {
      name,
      in: 'path',
      required: true,
      schema: { type: 'integer', minimum: 1 },
    };
  }
  if (name === 'locale') {
    return {
      name,
      in: 'path',
      required: true,
      schema: { type: 'string', enum: ['en', 'am'] },
    };
  }
  const uuid = name === 'id' || /Id$/.test(name);
  return {
    name,
    in: 'path',
    required: true,
    schema: uuid ? { type: 'string', format: 'uuid' } : { type: 'string' },
  };
}

function operationId(spec: RouteSpec): string {
  const parts = spec.path
    .split('/')
    .filter(Boolean)
    .map((part) => {
      if (part.startsWith(':')) return part.slice(1);
      return part.charAt(0).toUpperCase() + part.slice(1).replace(/[^A-Za-z0-9]/g, '');
    });
  return `${spec.method}${parts.join('')}`;
}

function successResponse(spec: RouteSpec): Record<string, unknown> {
  const status = spec.success ?? (spec.method === 'post' ? 201 : 200);
  if (spec.noContent) {
    return { [status]: { description: 'No content' } };
  }
  const schema = spec.successSchema
    ? {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: ref(spec.successSchema),
          meta: ref('Meta'),
        },
      }
    : ref('SuccessEnvelope');
  return {
    [status]: {
      description: 'Successful response',
      content: { 'application/json': { schema } },
    },
  };
}

function errorResponses(spec: RouteSpec): Record<string, unknown> {
  const responses: Record<string, unknown> = {
    '400': { $ref: '#/components/responses/BadRequest' },
    '429': { $ref: '#/components/responses/RateLimited' },
    '500': { $ref: '#/components/responses/ServerError' },
  };
  if (!spec.public) {
    responses['401'] = { $ref: '#/components/responses/Unauthorized' };
    responses['403'] = { $ref: '#/components/responses/Forbidden' };
  }
  if (spec.path.includes(':')) {
    responses['404'] = { $ref: '#/components/responses/NotFound' };
  }
  return responses;
}

function buildOperation(spec: RouteSpec): Record<string, unknown> {
  const parameters: Array<Record<string, unknown>> = [];
  for (const match of spec.path.matchAll(/:([A-Za-z0-9_]+)/g)) {
    parameters.push(pathParameter(match[1]));
  }
  for (const name of spec.query ?? []) {
    const definition = queryDefinitions[name];
    if (definition) parameters.push(definition);
  }
  if (spec.idempotency) {
    parameters.push({
      name: 'Idempotency-Key',
      in: 'header',
      required: true,
      schema: { type: 'string', minLength: 1, maxLength: 128 },
      description:
        'Unique client-generated key. Replaying the same key returns the ' +
        'original result instead of creating a duplicate.',
    });
  }
  if (spec.deviceHeader) {
    parameters.push({
      name: 'X-Device-ID',
      in: 'header',
      required: true,
      schema: { type: 'string', minLength: 1, maxLength: 128 },
      description: 'Stable identifier for the device opening the session.',
    });
  }

  const operation: Record<string, unknown> = {
    tags: [spec.tag],
    operationId: operationId(spec),
    summary: spec.summary,
    responses: {
      ...successResponse(spec),
      ...errorResponses(spec),
      ...(spec.responses ?? {}),
    },
  };
  if (spec.description) operation.description = spec.description;
  if (spec.deprecated) operation.deprecated = true;
  if (parameters.length) operation.parameters = parameters;
  if (spec.requestBody) {
    operation.requestBody = spec.requestBody;
  } else if (spec.body) {
    operation.requestBody = jsonBody(spec.body);
  }
  if (spec.public) operation.security = [];
  return operation;
}

// ---------------------------------------------------------------------------
// Route catalogue — keep in sync with src/routers/sbms
// ---------------------------------------------------------------------------

const routes: RouteSpec[] = [
  // Meta ---------------------------------------------------------------------
  R('get', '/health', 'Meta', 'Liveness probe', { public: true }),
  R('get', '/ready', 'Meta', 'Readiness probe (database and migrations)', { public: true }),
  R('get', '/openapi.json', 'Meta', 'This OpenAPI document', { public: true }),

  // Auth ---------------------------------------------------------------------
  R('post', '/auth/register', 'Auth', 'Register a client or provider account', {
    public: true,
    body: 'RegisterRequest',
    success: 201,
    description:
      'Creates a pending account and an OTP challenge. `account_type` must be ' +
      '`client` or `provider`; provider registrations also supply a date of birth ' +
      'and must be 18 or older. Terms must be accepted.',
  }),
  R('post', '/auth/otp/send', 'Auth', 'Send a login OTP', {
    public: true,
    body: 'OtpSendRequest',
    description: 'Rate-limited to three sends per destination/channel per 10 minutes.',
  }),
  R('post', '/auth/otp/verify', 'Auth', 'Verify a login OTP and open a session', {
    public: true,
    deviceHeader: true,
    body: 'OtpVerifyRequest',
    successSchema: 'AuthTokens',
  }),
  R('post', '/auth/login', 'Auth', 'Log in with a password', {
    public: true,
    deviceHeader: true,
    body: 'LoginRequest',
    successSchema: 'AuthTokens',
    description:
      'Returns tokens, or `MFA_REQUIRED` with an `mfa_challenge_id` when MFA is enabled.',
  }),
  R('post', '/auth/refresh', 'Auth', 'Rotate the refresh token', {
    public: true,
    deviceHeader: true,
    body: 'RefreshRequest',
    successSchema: 'AuthTokens',
    description:
      'Accepts `refresh_token` in the body or the `sbms_refresh` cookie. Reuse of a rotated token revokes the chain.',
  }),
  R('post', '/auth/password/forgot', 'Auth', 'Request a password-reset OTP', {
    public: true,
    body: 'DestinationRequest',
    description: 'The response is identical for unknown destinations.',
  }),
  R('post', '/auth/password/reset', 'Auth', 'Reset a password with an OTP', {
    public: true,
    body: 'PasswordResetRequest',
    description: 'Revokes every existing session on success.',
  }),
  R('post', '/auth/logout', 'Auth', 'Revoke the current session', {}),
  R('post', '/auth/logout-all', 'Auth', 'Revoke every session', {}),
  R('get', '/auth/sessions', 'Auth', 'List the caller’s sessions', {}),
  R('delete', '/auth/sessions/:sessionId', 'Auth', 'Revoke one owned session', {}),
  R('post', '/auth/role', 'Auth', 'Switch the active role', {
    body: 'RoleSwitchRequest',
    successSchema: 'AuthTokens',
    description: 'Rejects roles the caller does not hold.',
  }),
  R('get', '/auth/me', 'Auth', 'Current user, roles and permissions', {
    successSchema: 'User',
  }),
  R('patch', '/auth/me', 'Auth', 'Update the caller’s profile', {
    body: 'UpdateMeRequest',
    successSchema: 'User',
  }),
  R('post', '/auth/me/email/change', 'Auth', 'Request an email-change code', {
    body: 'EmailChangeRequest',
  }),
  R('post', '/auth/me/email/verify', 'Auth', 'Verify and apply an email change', {
    body: 'EmailVerifyRequest',
  }),
  R('post', '/auth/mfa/enrol', 'Auth', 'Start TOTP enrolment', {
    successSchema: 'MfaEnrolment',
  }),
  R('post', '/auth/mfa/challenge', 'Auth', 'Complete an MFA login challenge', {
    public: true,
    deviceHeader: true,
    body: 'MfaChallengeRequest',
    successSchema: 'AuthTokens',
  }),
  R('post', '/auth/mfa/verify', 'Auth', 'Enable MFA after verifying a code', {
    body: 'MfaCodeRequest',
  }),
  R('post', '/auth/mfa/disable', 'Auth', 'Disable MFA', {
    body: 'MfaDisableRequest',
  }),

  // Config -------------------------------------------------------------------
  R('get', '/config/maps', 'Config', 'Public map provider configuration', {
    public: true,
    successSchema: 'MapConfig',
    description:
      'Returns the MapTiler key, style URL and raster tile URL. The key is public ' +
      'by design and must be restricted by HTTP referrer/domain in the MapTiler console.',
  }),

  // Catalog ------------------------------------------------------------------
  R('get', '/categories', 'Catalog', 'List the category tree', { public: true }),
  R('get', '/categories/:id', 'Catalog', 'Get one category', { public: true }),
  R('get', '/services', 'Catalog', 'List services', {
    query: ['category_id', 'provider_id', 'limit', 'cursor'],
  }),
  R('get', '/services/:id', 'Catalog', 'Get a public service', { public: true }),
  R('post', '/services', 'Catalog', 'Create a service', {
    body: 'CreateServiceRequest',
  }),
  R('patch', '/services/:id', 'Catalog', 'Update a service', {
    body: 'UpdateServiceRequest',
  }),
  R('delete', '/services/:id', 'Catalog', 'Deactivate a service', { noContent: true }),

  // Providers ----------------------------------------------------------------
  R('get', '/providers', 'Providers', 'Search providers near a location', {
    query: [
      'lat',
      'lng',
      'radius_km',
      'category_id',
      'is_available',
      'min_rating',
      'saved_place_id',
      'limit',
    ],
    description:
      'Requires `lat`/`lng` or `saved_place_id`. Public coordinates are rounded ' +
      'to roughly one kilometre (BR-04); exact locations appear only after a booking is confirmed.',
  }),
  R('get', '/providers/:id', 'Providers', 'Get a provider profile', {
    description: 'Public projection, including services and a Work preview.',
  }),
  R('get', '/me/provider-profile', 'Providers', 'Get the caller’s provider profile', {
    successSchema: 'ProviderProfile',
  }),
  R('put', '/me/provider-profile', 'Providers', 'Create or replace the provider profile', {
    body: 'ProviderProfileRequest',
    successSchema: 'ProviderProfile',
  }),
  R('get', '/me/provider-stats', 'Providers', 'Provider performance summary', {}),
  R('get', '/me/service-areas', 'Providers', 'List service areas', {}),
  R('post', '/me/service-areas', 'Providers', 'Add a service area', {
    body: 'ServiceAreaRequest',
    success: 201,
  }),
  R('patch', '/me/service-areas/:id', 'Providers', 'Update a service area', {
    body: 'ServiceAreaRequest',
  }),
  R('delete', '/me/service-areas/:id', 'Providers', 'Delete a service area', { noContent: true }),
  R('get', '/me/working-hours', 'Providers', 'Get weekly working hours', {}),
  R('put', '/me/working-hours', 'Providers', 'Replace weekly working hours', {
    body: 'WorkingHoursRequest',
  }),
  R('post', '/verifications', 'Providers', 'Submit a verification request', {
    body: 'VerificationRequest',
    success: 201,
  }),
  R('get', '/verifications/me', 'Providers', 'List the caller’s verification requests', {}),
  R('get', '/me/badges', 'Providers', 'List the caller’s badges', {}),

  // Discovery ----------------------------------------------------------------
  R('get', '/saved-places', 'Discovery', 'List saved places', {}),
  R('post', '/saved-places', 'Discovery', 'Save a place', {
    body: 'SavedPlaceRequest',
    success: 201,
  }),
  R('patch', '/saved-places/:placeId', 'Discovery', 'Update a saved place', {
    body: 'SavedPlaceRequest',
  }),
  R('delete', '/saved-places/:placeId', 'Discovery', 'Delete a saved place', { noContent: true }),
  R('get', '/meeting-places', 'Discovery', 'List public meeting places', {
    public: true,
    query: ['lat', 'lng', 'radius_m', 'category_id'],
  }),
  R('get', '/meeting-places/:placeId', 'Discovery', 'Get a public meeting place', {
    public: true,
  }),
  R('post', '/providers/:providerId/follow', 'Discovery', 'Follow a provider', {}),
  R('delete', '/providers/:providerId/follow', 'Discovery', 'Unfollow a provider', {}),
  R('patch', '/providers/:providerId/follow', 'Discovery', 'Mark a provider as favourite', {
    body: 'FavouriteRequest',
  }),

  // Bookings -----------------------------------------------------------------
  R('get', '/bookings', 'Bookings', 'List bookings visible to the caller', {
    query: ['status', 'from', 'to', 'limit', 'cursor'],
  }),
  R('post', '/bookings', 'Bookings', 'Create a booking request', {
    idempotency: true,
    body: 'CreateBookingRequest',
    successSchema: 'Booking',
    success: 201,
    description:
      'Requires `Idempotency-Key`. Creates a `requested` booking and holds the ' +
      'slot under the resource mutex.',
  }),
  R('get', '/bookings/:bookingId', 'Bookings', 'Get a booking', { successSchema: 'Booking' }),
  R('get', '/bookings/:bookingId/timeline', 'Bookings', 'Get the booking status timeline', {}),
  R('get', '/bookings/:bookingId/available-actions', 'Bookings', 'Get available actions', {}),
  R('get', '/bookings/:bookingId/offers', 'Bookings', 'List booking offers', {}),
  R('post', '/bookings/:bookingId/offers', 'Bookings', 'Create or counter a booking offer', {
    body: 'CreateOfferRequest',
    successSchema: 'BookingOffer',
    success: 201,
  }),
  R('post', '/bookings/:bookingId/offers/:offerId/accept', 'Bookings', 'Accept an offer', {}),
  R('post', '/bookings/:bookingId/offers/:offerId/reject', 'Bookings', 'Reject an offer', {}),
  R('delete', '/bookings/:bookingId/offers/:offerId', 'Bookings', 'Withdraw an offer', {}),
  R('post', '/bookings/:bookingId/confirm', 'Bookings', 'Confirm a booking', {}),
  R('post', '/bookings/:bookingId/decline', 'Bookings', 'Decline a booking', {}),
  R('post', '/bookings/:bookingId/no-show', 'Bookings', 'Record a no-show', {}),
  R('post', '/bookings/:bookingId/reschedule', 'Bookings', 'Reschedule a booking', {
    body: 'RescheduleRequest',
  }),
  R('post', '/bookings/:bookingId/cancel', 'Bookings', 'Cancel a booking', {
    body: 'CancelRequest',
  }),
  R('get', '/bookings/:bookingId/mode-proposals', 'Bookings', 'List meeting-mode proposals', {}),
  R('post', '/bookings/:bookingId/mode-proposals', 'Bookings', 'Propose a meeting mode', {
    body: 'ModeProposalRequest',
    success: 201,
  }),
  R('post', '/bookings/:bookingId/mode-proposals/:proposalId/accept', 'Bookings', 'Accept a mode proposal', {}),
  R('post', '/bookings/:bookingId/mode-proposals/:proposalId/reject', 'Bookings', 'Reject a mode proposal', {}),
  R('post', '/bookings/:bookingId/on-the-way', 'Bookings', 'Mark the provider as on the way', {}),
  R('post', '/bookings/:bookingId/check-in-codes', 'Bookings', 'Issue an arrival or finish code', {
    body: 'CheckInCodeRequest',
    success: 201,
    description: 'Returns the plaintext code/QR once and rotates any unused code.',
  }),
  R('post', '/bookings/:bookingId/check-ins', 'Bookings', 'Redeem a check-in code', {
    body: 'CheckInRequest',
  }),
  R('post', '/bookings/:bookingId/third-location-proposals', 'Bookings', 'Propose a third location', {
    body: 'ThirdLocationProposalRequest',
    success: 201,
  }),
  R('get', '/bookings/:bookingId/third-location-proposals', 'Bookings', 'List third-location proposals', {}),
  R('get', '/bookings/:bookingId/suggested-meeting-places', 'Bookings', 'Suggest meeting places near the midpoint', {
    description:
      'Returns a coarsened midpoint plus ranked verified public places. Neither ' +
      'party’s exact point is exposed.',
  }),
  R('post', '/bookings/:bookingId/third-location-proposals/:proposalId/accept', 'Bookings', 'Accept a third-location proposal', {}),
  R('post', '/bookings/:bookingId/third-location-proposals/:proposalId/reject', 'Bookings', 'Reject a third-location proposal', {}),
  R('post', '/bookings/:bookingId/location-shares', 'Bookings', 'Start live location sharing', {
    body: 'LocationShareRequest',
    success: 201,
  }),
  R('patch', '/bookings/:bookingId/location-shares/:shareId', 'Bookings', 'Update a live location share', {
    body: 'LocationUpdateRequest',
  }),
  R('delete', '/bookings/:bookingId/location-shares/:shareId', 'Bookings', 'Stop live location sharing', {}),
  R('get', '/bookings/:bookingId/location', 'Bookings', 'Get the latest shared location', {}),
  R('get', '/bookings/:bookingId/eta', 'Bookings', 'Get ETA and distance', {}),
  R('post', '/bookings/:bookingId/issues', 'Bookings', 'Open an issue for a booking', {
    body: 'CreateIssueRequest',
    successSchema: 'Issue',
    success: 201,
  }),
  R('get', '/bookings/:bookingId/reviews', 'Bookings', 'List reviews for a booking', {}),
  R('post', '/bookings/:bookingId/reviews', 'Bookings', 'Review a completed booking', {
    body: 'ReviewRequest',
    success: 201,
  }),
  R('get', '/recurring-bookings', 'Bookings', 'List recurring booking rules', {}),
  R('post', '/recurring-bookings', 'Bookings', 'Create a recurring booking rule', {
    body: 'RecurringBookingRequest',
    success: 201,
  }),
  R('patch', '/recurring-bookings/:recurringId', 'Bookings', 'Update a recurring booking rule', {
    body: 'RecurringBookingUpdateRequest',
  }),
  R('delete', '/recurring-bookings/:recurringId', 'Bookings', 'Cancel future occurrences', {}),
  R('get', '/waiting-list', 'Bookings', 'List waiting-list entries', {}),
  R('post', '/waiting-list', 'Bookings', 'Join a waiting list', {
    body: 'WaitingListRequest',
    success: 201,
  }),
  R('delete', '/waiting-list/:entryId', 'Bookings', 'Leave a waiting list', { noContent: true }),

  // Showcase -----------------------------------------------------------------
  R('post', '/work-posts', 'Showcase', 'Create a work post', {
    body: 'CreateWorkPostRequest',
    successSchema: 'WorkPost',
    success: 201,
  }),
  R('get', '/me/work-posts', 'Showcase', 'List the caller’s work posts', {
    query: ['status', 'limit', 'cursor'],
  }),
  R('get', '/work-posts', 'Showcase', 'List the work feed', {
    query: ['provider_id', 'provider_user_id', 'category_id', 'limit', 'cursor'],
  }),
  R('get', '/work-posts/:postId', 'Showcase', 'Get a work post', {}),
  R('patch', '/work-posts/:postId', 'Showcase', 'Update a work post', {
    body: 'WorkPostUpdateRequest',
  }),
  R('delete', '/work-posts/:postId', 'Showcase', 'Delete a work post', { noContent: true }),
  R('post', '/work-posts/:postId/media', 'Showcase', 'Attach media to a work post', {
    body: 'AttachMediaRequest',
    success: 201,
  }),
  R('delete', '/work-posts/:postId/media/:mediaId', 'Showcase', 'Remove work-post media', { noContent: true }),
  R('post', '/work-posts/:postId/request-consent', 'Showcase', 'Request client consent', {
    body: 'ConsentRequest',
    success: 201,
  }),
  R('post', '/work-posts/:postId/publish', 'Showcase', 'Publish a sample work post', {}),
  R('post', '/work-posts/:postId/hide', 'Showcase', 'Hide a work post', {}),
  R('post', '/work-posts/:postId/unhide', 'Showcase', 'Unhide a work post', {}),
  R('patch', '/work-posts/:postId/comments/:commentId', 'Showcase', 'Hide or restore a comment', {
    body: 'CommentStatusRequest',
  }),
  R('get', '/work-posts/:postId/performance', 'Showcase', 'Get work-post performance', {}),
  R('get', '/me/consents', 'Showcase', 'List the caller’s consent records', {
    query: ['status'],
  }),
  R('get', '/consents/:consentId', 'Showcase', 'Get a consent record', {}),
  R('post', '/consents/:consentId/decide', 'Showcase', 'Decide a consent request', {
    body: 'ConsentDecisionRequest',
  }),
  R('post', '/consents/:consentId/withdraw', 'Showcase', 'Withdraw consent', {}),
  R('post', '/work-posts/:postId/consent-qr', 'Showcase', 'Create a consent QR token', {
    success: 201,
  }),
  R('get', '/consent-qr/:token', 'Showcase', 'Resolve a consent QR token', { public: true }),
  R('post', '/consent-qr/:token/decide', 'Showcase', 'Decide a consent QR request', {
    body: 'ConsentDecisionRequest',
  }),
  R('get', '/company/:companyId/work-posts', 'Showcase', 'Company review queue', {
    deprecated: true,
    description: 'Retired company surface (ADR-009). Retained only for compatibility.',
  }),
  R('post', '/company/work-posts/:postId/approve', 'Showcase', 'Approve a company work post', {
    deprecated: true,
    description: 'Retired company surface (ADR-009). Retained only for compatibility.',
  }),
  R('post', '/company/work-posts/:postId/reject', 'Showcase', 'Reject a company work post', {
    deprecated: true,
    body: 'ReasonRequest',
    description: 'Retired company surface (ADR-009). Retained only for compatibility.',
  }),
  R('get', '/admin/moderation/work-posts', 'Showcase', 'Work-post moderation queue', {
    query: ['status', 'limit', 'cursor'],
  }),
  R('post', '/admin/moderation/work-posts/:postId/approve', 'Showcase', 'Approve a reported work post', {}),
  R('post', '/admin/moderation/work-posts/:postId/reject', 'Showcase', 'Reject a reported work post', {
    body: 'ReasonRequest',
  }),
  R('get', '/admin/moderation/comments', 'Showcase', 'Comment moderation queue', {
    query: ['status', 'limit', 'cursor'],
  }),
  R('post', '/admin/moderation/comments/:commentId/hide', 'Showcase', 'Hide a reported comment', {}),
  R('get', '/admin/moderation/reports', 'Showcase', 'Content report queue', {
    query: ['status', 'limit', 'cursor'],
  }),

  // Support ------------------------------------------------------------------
  R('post', '/issues', 'Support', 'Open an issue', {
    body: 'CreateIssueRequest',
    successSchema: 'Issue',
    success: 201,
  }),
  R('get', '/issues', 'Support', 'List issues', { query: ['status', 'limit', 'cursor'] }),
  R('get', '/issues/:issueId', 'Support', 'Get an issue', { successSchema: 'Issue' }),
  R('patch', '/issues/:issueId', 'Support', 'Update an issue', { body: 'IssueUpdateRequest' }),
  R('get', '/issues/:issueId/messages', 'Support', 'List issue messages', {}),
  R('post', '/issues/:issueId/messages', 'Support', 'Post an issue message', {
    body: 'IssueMessageRequest',
    success: 201,
  }),
  R('post', '/issues/:issueId/resolve', 'Support', 'Resolve an issue', {
    body: 'ResolveIssueRequest',
  }),
  R('post', '/issues/:issueId/close', 'Support', 'Close an issue', {}),
  R('post', '/issues/:issueId/reopen', 'Support', 'Reopen an issue', {}),
  R('get', '/issues/:issueId/sla', 'Support', 'Get issue SLA state', {}),
  R('get', '/kb-articles', 'Support', 'Search knowledge-base articles', {
    public: true,
    query: ['q', 'category_id', 'limit', 'cursor'],
  }),
  R('get', '/kb-articles/:slug', 'Support', 'Get a knowledge-base article', { public: true }),
  R('get', '/reviews/me', 'Support', 'List reviews written by the caller', {}),
  R('post', '/reviews/:reviewId/report', 'Support', 'Report a review', { body: 'ReasonRequest' }),
  R('get', '/surveys', 'Support', 'List active surveys', {}),
  R('get', '/me/surveys', 'Support', 'List the caller’s surveys', {}),
  R('post', '/surveys/:surveyId/responses', 'Support', 'Submit survey answers', {
    body: 'SurveyAnswersRequest',
  }),
  R('post', '/surveys', 'Support', 'Create a survey', {
    body: 'SurveyCreateRequest',
    success: 201,
  }),
  R('get', '/surveys/:surveyId', 'Support', 'Get a survey', {}),
  R('patch', '/surveys/:surveyId', 'Support', 'Update a survey', { body: 'SurveyUpdateRequest' }),
  R('post', '/surveys/:surveyId/questions', 'Support', 'Add a survey question', {
    body: 'SurveyQuestionRequest',
    success: 201,
  }),
  R('patch', '/surveys/:surveyId/questions/:questionId', 'Support', 'Update a survey question', {
    body: 'SurveyQuestionRequest',
  }),
  R('delete', '/surveys/:surveyId/questions/:questionId', 'Support', 'Delete a survey question', {
    noContent: true,
  }),
  R('get', '/surveys/:surveyId/results', 'Support', 'Get aggregated survey results', {}),

  // Hiring -------------------------------------------------------------------
  R('get', '/job-posts', 'Hiring', 'List job posts', {
    query: ['category_id', 'status', 'limit', 'cursor'],
  }),
  R('post', '/job-posts', 'Hiring', 'Create a job post', {
    body: 'CreateJobPostRequest',
    successSchema: 'JobPost',
    success: 201,
  }),
  R('get', '/job-posts/:jobPostId', 'Hiring', 'Get a job post', { successSchema: 'JobPost' }),
  R('patch', '/job-posts/:jobPostId', 'Hiring', 'Update a job post', {
    body: 'UpdateJobPostRequest',
  }),
  R('post', '/job-posts/:jobPostId/applications', 'Hiring', 'Apply to a job post', {
    body: 'JobApplicationRequest',
    success: 201,
  }),
  R('get', '/job-posts/:jobPostId/applications', 'Hiring', 'List applications for a job post', {}),
  R('patch', '/applications/:applicationId', 'Hiring', 'Update an application', {
    body: 'ApplicationUpdateRequest',
  }),
  R('post', '/applications/:applicationId/agreement', 'Hiring', 'Create an agreement draft', {
    body: 'AgreementRequest',
    success: 201,
  }),
  R('get', '/agreements/:agreementId', 'Hiring', 'Get an agreement', {}),
  R('post', '/agreements/:agreementId/sign', 'Hiring', 'Sign an agreement', {}),

  // Communication ------------------------------------------------------------
  R('get', '/conversations', 'Communication', 'List conversations', {}),
  R('post', '/conversations', 'Communication', 'Create a conversation', {
    body: 'ConversationRequest',
    success: 201,
  }),
  R('get', '/conversations/:conversationId', 'Communication', 'Get a conversation', {}),
  R('get', '/conversations/:conversationId/messages', 'Communication', 'List messages', {
    query: ['limit', 'cursor'],
  }),
  R('post', '/conversations/:conversationId/messages', 'Communication', 'Send a message', {
    body: 'MessageRequest',
    success: 201,
  }),
  R('post', '/conversations/:conversationId/read', 'Communication', 'Mark a conversation read', {
    body: 'ReadReceiptRequest',
  }),
  R('patch', '/conversations/:conversationId/participants/me', 'Communication', 'Mute a conversation', {
    body: 'MuteRequest',
  }),
  R('post', '/bookings/:bookingId/contact-share-requests', 'Communication', 'Request contact sharing', {
    body: 'ContactShareRequest',
    success: 201,
  }),
  R('post', '/contact-share-requests/:requestId/grant', 'Communication', 'Grant contact sharing', {}),
  R('post', '/contact-share-requests/:requestId/decline', 'Communication', 'Decline contact sharing', {}),
  R('post', '/contact-share-requests/:requestId/revoke', 'Communication', 'Revoke contact sharing', {}),
  R('get', '/notifications', 'Communication', 'List notifications', {
    query: ['unread', 'channel', 'type', 'limit', 'cursor'],
  }),
  R('patch', '/notifications/:notificationId/read', 'Communication', 'Mark one notification read', {}),
  R('post', '/notifications/read-all', 'Communication', 'Mark all notifications read', {}),
  R('get', '/notification-preferences', 'Communication', 'Get notification preferences', {}),
  R('put', '/notification-preferences', 'Communication', 'Replace notification preferences', {
    body: 'NotificationPreferences',
  }),
  R('post', '/devices', 'Communication', 'Register a push device', { body: 'DeviceRequest' }),
  R('delete', '/devices/:deviceId', 'Communication', 'Revoke a push device', { noContent: true }),
  R('get', '/admin/notification-templates', 'Communication', 'List notification templates', {}),
  R('post', '/admin/notification-templates', 'Communication', 'Create a notification template', {
    body: 'NotificationTemplateRequest',
    success: 201,
  }),
  R('patch', '/admin/notification-templates/:templateId', 'Communication', 'Update a notification template', {
    body: 'NotificationTemplateRequest',
  }),

  // Trust & Safety -----------------------------------------------------------
  R('get', '/trusted-contacts', 'Trust & Safety', 'List trusted contacts', {}),
  R('post', '/trusted-contacts', 'Trust & Safety', 'Add a trusted contact', {
    body: 'TrustedContactRequest',
    success: 201,
  }),
  R('patch', '/trusted-contacts/:contactId', 'Trust & Safety', 'Update a trusted contact', {
    body: 'TrustedContactRequest',
  }),
  R('delete', '/trusted-contacts/:contactId', 'Trust & Safety', 'Remove a trusted contact', {
    noContent: true,
  }),
  R('post', '/sos', 'Trust & Safety', 'Trigger an SOS', {
    body: 'SosRequest',
    success: 201,
    description: 'Not rate-blocked. Alerts trusted contacts and support.',
  }),
  R('get', '/sos/:sosId', 'Trust & Safety', 'Get an SOS event', {}),
  R('patch', '/sos/:sosId', 'Trust & Safety', 'Acknowledge or resolve an SOS', {
    body: 'SosUpdateRequest',
  }),
  R('get', '/user-blocks', 'Trust & Safety', 'List blocked users', {}),
  R('post', '/user-blocks', 'Trust & Safety', 'Block a user', { body: 'BlockRequest' }),
  R('delete', '/user-blocks/:blockedUserId', 'Trust & Safety', 'Unblock a user', { noContent: true }),
  R('post', '/reports', 'Trust & Safety', 'Report a user or content', {
    body: 'ReportRequest',
    success: 201,
  }),
  R('get', '/reports/me', 'Trust & Safety', 'List the caller’s reports', {}),
  R('get', '/admin/reports', 'Trust & Safety', 'List the incident report queue', {
    query: ['status', 'limit', 'cursor'],
  }),
  R('patch', '/admin/reports/:reportId', 'Trust & Safety', 'Update a report', {
    body: 'ReportUpdateRequest',
  }),
  R('get', '/admin/risk-flags', 'Trust & Safety', 'List open risk flags', {}),
  R('post', '/admin/risk-flags/:flagId/review', 'Trust & Safety', 'Review a risk flag', {
    body: 'RiskFlagReviewRequest',
  }),
  R('post', '/admin/users/:userId/suspend', 'Trust & Safety', 'Suspend a user', {
    body: 'SuspendRequest',
  }),
  R('post', '/admin/users/:userId/unsuspend', 'Trust & Safety', 'Unsuspend a user', {}),
  R('get', '/admin/blacklist', 'Trust & Safety', 'List blacklist entries', {}),
  R('post', '/admin/blacklist', 'Trust & Safety', 'Add a blacklist entry', {
    body: 'BlacklistRequest',
    success: 201,
  }),
  R('delete', '/admin/blacklist/:entryId', 'Trust & Safety', 'Remove a blacklist entry', {
    noContent: true,
  }),

  // Reports ------------------------------------------------------------------
  R('get', '/reports/insights', 'Reports', 'Role-scoped insight summary', {
    query: ['from', 'to', 'category_id', 'provider_id', 'format'],
  }),
  R('post', '/reports/insights/export', 'Reports', 'Queue an insight export', {
    idempotency: true,
    body: 'ExportRequest',
    success: 202,
    description: 'Administrator only. Returns a job that is polled via the export endpoint.',
  }),
  R('get', '/reports/exports/:exportId', 'Reports', 'Get an export job', {}),
  R('get', '/reports/schedules', 'Reports', 'List report schedules', {}),
  R('post', '/reports/schedules', 'Reports', 'Create a report schedule', {
    body: 'ReportScheduleRequest',
    success: 201,
  }),
  R('patch', '/reports/schedules/:scheduleId', 'Reports', 'Update a report schedule', {
    body: 'ReportScheduleRequest',
  }),
  R('delete', '/reports/schedules/:scheduleId', 'Reports', 'Delete a report schedule', {
    noContent: true,
  }),
  R('get', '/reports/bookings/:bookingId', 'Reports', 'Get a printable booking report', {}),

  // Administration ------------------------------------------------------------
  R('get', '/admin/dashboard', 'Administration', 'Platform dashboard', {}),
  R('get', '/admin/reports/platform', 'Administration', 'Platform supply/demand report', {
    query: ['from', 'to', 'category_id'],
    description:
      'Aggregated at neighbourhood/grid level. Supports the admin heat map (FREQ-80).',
  }),
  R('get', '/admin/verifications', 'Administration', 'Verification queue', {
    query: ['status', 'limit', 'cursor'],
  }),
  R('get', '/admin/verifications/:verificationId', 'Administration', 'Get a verification request', {}),
  R('post', '/admin/verifications/:verificationId/approve', 'Administration', 'Approve a verification', {
    body: 'VerificationApproveRequest',
  }),
  R('post', '/admin/verifications/:verificationId/reject', 'Administration', 'Reject a verification', {
    body: 'VerificationRejectRequest',
  }),
  R('get', '/admin/categories', 'Administration', 'List every category', {}),
  R('post', '/admin/categories', 'Administration', 'Create a category', {
    body: 'CategoryCreateRequest',
    success: 201,
  }),
  R('patch', '/admin/categories/:id', 'Administration', 'Update a category', {
    body: 'CategoryUpdateRequest',
  }),
  R('post', '/admin/categories/:categoryId/move', 'Administration', 'Move a category', {
    body: 'CategoryMoveRequest',
  }),
  R('delete', '/admin/categories/:categoryId', 'Administration', 'Disable a category', {
    noContent: true,
  }),
  R('get', '/admin/meeting-places', 'Administration', 'List curated meeting places', {}),
  R('post', '/admin/meeting-places', 'Administration', 'Add a curated meeting place', {
    body: 'MeetingPlaceRequest',
    success: 201,
  }),
  R('patch', '/admin/meeting-places/:placeId', 'Administration', 'Update a meeting place', {
    body: 'MeetingPlaceRequest',
  }),
  R('delete', '/admin/meeting-places/:placeId', 'Administration', 'Deactivate a meeting place', {
    noContent: true,
  }),
  R('get', '/admin/settings', 'Administration', 'List platform settings', {}),
  R('put', '/admin/settings/:key', 'Administration', 'Upsert a platform setting', {
    body: 'SettingValueRequest',
  }),
  R('get', '/admin/feature-flags', 'Administration', 'List feature flags', {}),
  R('put', '/admin/feature-flags/:key', 'Administration', 'Upsert a feature flag', {
    body: 'FeatureFlagRequest',
  }),
  R('get', '/admin/localization-strings', 'Administration', 'List localization strings', {
    query: ['locale', 'namespace'],
  }),
  R('put', '/admin/localization-strings/:locale/:key', 'Administration', 'Upsert a localization string', {
    body: 'LocalizationRequest',
  }),
  R('get', '/admin/activity-events', 'Administration', 'List activity events', {
    query: ['entity_type', 'actor_id', 'date_from', 'date_to', 'limit', 'cursor'],
    description:
      'Administrators see every event. Support agents are limited server-side to ' +
      'issue, moderation and report entities.',
  }),
  R('get', '/admin/badges', 'Administration', 'List the badge catalogue', {}),
  R('post', '/admin/providers/:providerId/badges', 'Administration', 'Grant a badge', {
    body: 'BadgeGrantRequest',
    success: 201,
  }),
  R('delete', '/admin/providers/:providerId/badges/:badgeId', 'Administration', 'Revoke a badge', {
    body: 'ReasonRequest',
    noContent: true,
  }),
  R('get', '/admin/users', 'Administration', 'List users', {
    query: ['q', 'status', 'page', 'page_size'],
  }),
  R('get', '/admin/users/roles', 'Administration', 'List roles', {}),
  R('get', '/admin/users/permissions', 'Administration', 'List permissions', {}),
  R('get', '/admin/users/roles/:id/permissions', 'Administration', 'List permissions for a role', {}),
  R('get', '/admin/users/:id', 'Administration', 'Get a user', { successSchema: 'User' }),
  R('patch', '/admin/users/:id', 'Administration', 'Update a user', {
    body: 'AdminUserUpdateRequest',
  }),
  R('put', '/admin/users/:id/roles', 'Administration', 'Replace role grants', {
    body: 'RoleGrantsRequest',
  }),
  R('post', '/admin/users/:id/roles', 'Administration', 'Grant one role', {
    body: 'RoleGrantRequest',
  }),
  R('delete', '/admin/users/:id/roles/:roleId', 'Administration', 'Revoke a role', {
    noContent: true,
  }),

  // Uploads ------------------------------------------------------------------
  R('post', '/uploads/direct', 'Uploads', 'Upload one file directly', {
    requestBody: multipartBody,
    success: 201,
    successSchema: 'FileObject',
  }),
  R('post', '/uploads', 'Uploads', 'Start a resumable upload', {
    body: 'UploadInitRequest',
    success: 201,
    successSchema: 'UploadSession',
  }),
  R('put', '/uploads/:uploadId/parts/:partNumber', 'Uploads', 'Upload one chunk', {
    requestBody: binaryBody,
  }),
  R('post', '/uploads/:uploadId/complete', 'Uploads', 'Complete a resumable upload', {
    idempotency: true,
    successSchema: 'FileObject',
  }),
  R('get', '/uploads/:uploadId', 'Uploads', 'Get resumable upload state', {
    successSchema: 'UploadSession',
  }),
  R('delete', '/uploads/:uploadId', 'Uploads', 'Abort a resumable upload', { noContent: true }),
  R('get', '/files/:fileId', 'Uploads', 'Get file metadata', { successSchema: 'FileObject' }),
  R('post', '/files/:fileId/signed-url', 'Uploads', 'Create a signed download URL', {
    successSchema: 'SignedUrl',
  }),
];

// Build the paths object and refuse to start on duplicate method/path pairs.
const paths: Record<string, Record<string, unknown>> = {};
for (const spec of routes) {
  const openApiPath = `${API}${spec.path}`.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
  const item = paths[openApiPath] ?? {};
  if (item[spec.method]) {
    throw new Error(
      `Duplicate OpenAPI operation: ${spec.method.toUpperCase()} ${openApiPath}`,
    );
  }
  item[spec.method] = buildOperation(spec);
  paths[openApiPath] = item;
}

// ---------------------------------------------------------------------------
// Document
// ---------------------------------------------------------------------------

export const sbmsOpenApiDocument: Record<string, unknown> = {
  openapi: '3.1.0',
  info: {
    title: 'ServiceBook Management System API',
    version: '2.0.0',
    summary: 'Revision 2 service-booking API',
    description: [
      'HTTP API for the ServiceBook Management System, revision 2.',
      '',
      '**Roles:** `client`, `provider`, `support_agent`, `administrator` (18 permissions, 42 grants).',
      '',
      '**Envelopes:** success responses are `{ data, meta: { request_id, ... } }`; errors are',
      '`{ error: { code, message, details?, request_id } }`.',
      '',
      '**Authentication:** send `Authorization: Bearer <access_token>`. Auth endpoints also use',
      '`X-Device-ID`; booking creation, report export and upload completion require an',
      '`Idempotency-Key`.',
      '',
      '**Out of scope:** payment settlement, invoices, fees, payouts, broker and company',
      'surfaces are retired or gated off (ADR-009) and are not listed here.',
      '',
      'The contract of record is `docs/API-CONTRACT.md`.',
    ].join('\n'),
  },
  servers: [
    { url: '/', description: 'Current deployment (paths include the API base)' },
  ],
  tags: [
    { name: 'Meta', description: 'Liveness, readiness and this document' },
    { name: 'Auth', description: 'Registration, OTP, login, MFA and sessions' },
    { name: 'Config', description: 'Public client configuration' },
    { name: 'Catalog', description: 'Categories and services' },
    { name: 'Providers', description: 'Provider profiles, areas, hours and verification' },
    { name: 'Discovery', description: 'Search, saved places, meeting places and follows' },
    { name: 'Bookings', description: 'Booking lifecycle, offers, meeting logistics and check-in' },
    { name: 'Showcase', description: 'Work posts, consent and moderation' },
    { name: 'Support', description: 'Issues, knowledge base, reviews and surveys' },
    { name: 'Hiring', description: 'Job posts, applications and agreements' },
    { name: 'Communication', description: 'Conversations, notifications and devices' },
    { name: 'Trust & Safety', description: 'Contacts, SOS, blocks, reports and risk' },
    { name: 'Reports', description: 'Insights, exports and schedules' },
    { name: 'Administration', description: 'Verification, moderation, users and platform settings' },
    { name: 'Uploads', description: 'Resumable uploads and file delivery' },
  ],
  security: [{ bearerAuth: [] }],
  paths,
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token issued by `/auth/login`, `/auth/otp/verify` or `/auth/refresh`.',
      },
    },
    responses: {
      BadRequest: {
        description: 'Validation failed or the request is malformed.',
        content: { 'application/json': { schema: ref('ErrorEnvelope') } },
      },
      Unauthorized: {
        description: 'Missing, invalid, expired or revoked credentials.',
        content: { 'application/json': { schema: ref('ErrorEnvelope') } },
      },
      Forbidden: {
        description: 'Authenticated but not permitted, or the resource is outside the caller’s scope.',
        content: { 'application/json': { schema: ref('ErrorEnvelope') } },
      },
      NotFound: {
        description: 'The resource does not exist or is not visible to the caller.',
        content: { 'application/json': { schema: ref('ErrorEnvelope') } },
      },
      Conflict: {
        description: 'State or slot conflict, duplicate resource, or idempotency mismatch.',
        content: { 'application/json': { schema: ref('ErrorEnvelope') } },
      },
      RateLimited: {
        description: 'Too many requests. Retry after the window resets.',
        content: { 'application/json': { schema: ref('ErrorEnvelope') } },
      },
      ServerError: {
        description: 'Unexpected server error.',
        content: { 'application/json': { schema: ref('ErrorEnvelope') } },
      },
    },
    schemas: {
      GenericObject: {
        type: 'object',
        additionalProperties: true,
      },
      Meta: {
        type: 'object',
        required: ['request_id'],
        properties: {
          request_id: { type: 'string', format: 'uuid' },
          cursor: { type: ['string', 'null'] },
          next_cursor: { type: ['string', 'null'] },
          has_more: { type: 'boolean' },
          total: { type: 'integer' },
        },
        additionalProperties: true,
      },
      SuccessEnvelope: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: {},
          meta: ref('Meta'),
        },
      },
      Error: {
        type: 'object',
        required: ['code', 'message', 'request_id'],
        properties: {
          code: { type: 'string', example: 'VALIDATION_FAILED' },
          message: { type: 'string' },
          details: {},
          request_id: { type: 'string', format: 'uuid' },
        },
      },
      ErrorEnvelope: {
        type: 'object',
        required: ['error'],
        properties: { error: ref('Error') },
      },
      AuthTokens: {
        type: 'object',
        properties: {
          access_token: { type: 'string' },
          expires_in: { type: 'integer', example: 900 },
          refresh_token: { type: 'string', description: 'Omitted for web/admin clients, which receive a cookie.' },
          session: ref('Session'),
          user: ref('User'),
        },
      },
      Session: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          device_id: { type: 'string' },
          platform: { type: 'string', enum: ['web', 'admin', 'android', 'ios', 'api'] },
          active_role: { type: 'string' },
          created_at: { type: 'string', format: 'date-time' },
          last_seen_at: { type: 'string', format: 'date-time' },
          current: { type: 'boolean' },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          full_name: { type: 'string' },
          phone: { type: ['string', 'null'] },
          email: { type: ['string', 'null'], format: 'email' },
          avatar_url: { type: ['string', 'null'], format: 'uri' },
          bio: { type: ['string', 'null'] },
          gender: { type: ['string', 'null'] },
          date_of_birth: { type: ['string', 'null'], format: 'date' },
          locale: { type: 'string', enum: ['en', 'am'] },
          timezone: { type: 'string' },
          city: { type: ['string', 'null'] },
          roles: { type: 'array', items: { type: 'string' } },
          active_role: { type: 'string' },
          permissions: { type: 'array', items: { type: 'string' } },
          verification: { type: 'object', additionalProperties: true },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['account_type', 'full_name', 'password', 'terms_accepted'],
        properties: {
          account_type: { type: 'string', enum: ['client', 'provider'] },
          full_name: { type: 'string', maxLength: 255 },
          phone: { type: 'string', maxLength: 20 },
          email: { type: 'string', format: 'email', maxLength: 255 },
          password: { type: 'string', minLength: 12, maxLength: 72 },
          date_of_birth: { type: 'string', format: 'date' },
          locale: { type: 'string', enum: ['en', 'am'] },
          terms_accepted: { type: 'boolean', enum: [true] },
        },
        description: 'At least one of `phone` or `email` is required.',
      },
      OtpSendRequest: {
        type: 'object',
        required: ['destination', 'channel', 'purpose'],
        properties: {
          destination: { type: 'string', maxLength: 255 },
          channel: { type: 'string', enum: ['sms', 'email'] },
          purpose: { type: 'string', enum: ['login'] },
        },
      },
      OtpVerifyRequest: {
        type: 'object',
        required: ['challenge_id', 'code'],
        properties: {
          challenge_id: { type: 'string', format: 'uuid' },
          code: { type: 'string', pattern: '^\\d{6}$' },
          device_id: { type: 'string', maxLength: 128 },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['identifier', 'password'],
        properties: {
          identifier: { type: 'string', description: 'Phone or email.' },
          password: { type: 'string', maxLength: 72 },
          device_id: { type: 'string', maxLength: 128 },
        },
      },
      RefreshRequest: {
        type: 'object',
        properties: {
          refresh_token: { type: 'string', maxLength: 128 },
        },
      },
      DestinationRequest: {
        type: 'object',
        required: ['destination'],
        properties: { destination: { type: 'string', maxLength: 255 } },
      },
      PasswordResetRequest: {
        type: 'object',
        required: ['destination', 'otp_challenge_id', 'code', 'new_password'],
        properties: {
          destination: { type: 'string' },
          otp_challenge_id: { type: 'string', format: 'uuid' },
          code: { type: 'string', pattern: '^\\d{6}$' },
          new_password: { type: 'string', minLength: 12, maxLength: 72 },
        },
      },
      RoleSwitchRequest: {
        type: 'object',
        required: ['role'],
        properties: {
          role: {
            type: 'string',
            enum: ['client', 'provider', 'support_agent', 'administrator'],
          },
        },
      },
      UpdateMeRequest: {
        type: 'object',
        properties: {
          gender: { type: 'string', enum: ['male', 'female', 'other', 'prefer_not_to_say'] },
          full_name: { type: 'string', maxLength: 255 },
          bio: { type: 'string', maxLength: 5000 },
          avatar_url: { type: 'string', format: 'uri', maxLength: 500 },
          locale: { type: 'string', enum: ['en', 'am'] },
          timezone: { type: 'string', maxLength: 64 },
          city: { type: 'string', maxLength: 100 },
          dob: { type: 'string', format: 'date' },
        },
      },
      EmailChangeRequest: {
        type: 'object',
        required: ['email'],
        properties: { email: { type: 'string', format: 'email', maxLength: 255 } },
      },
      EmailVerifyRequest: {
        type: 'object',
        required: ['challenge_id', 'code'],
        properties: {
          challenge_id: { type: 'string', format: 'uuid' },
          code: { type: 'string', pattern: '^\\d{6}$' },
        },
      },
      MfaChallengeRequest: {
        type: 'object',
        required: ['mfa_challenge_id', 'code'],
        properties: {
          mfa_challenge_id: { type: 'string', format: 'uuid' },
          code: { type: 'string', minLength: 6, maxLength: 32 },
          device_id: { type: 'string', maxLength: 128 },
        },
      },
      MfaCodeRequest: {
        type: 'object',
        required: ['code'],
        properties: { code: { type: 'string', minLength: 6, maxLength: 32 } },
      },
      MfaDisableRequest: {
        type: 'object',
        required: ['password', 'code'],
        properties: {
          password: { type: 'string' },
          code: { type: 'string', description: 'Current TOTP or a recovery code.' },
        },
      },
      MfaEnrolment: {
        type: 'object',
        properties: {
          secret: { type: 'string' },
          otpauth_uri: { type: 'string' },
          recovery_codes: { type: 'array', items: { type: 'string' } },
        },
      },
      MapConfig: {
        type: 'object',
        properties: {
          provider: { type: 'string', example: 'maptiler' },
          configured: { type: 'boolean' },
          api_key: { type: ['string', 'null'] },
          style_url: { type: ['string', 'null'], format: 'uri' },
          tiles_url: { type: ['string', 'null'] },
          attribution: { type: 'string' },
        },
      },
      Category: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          slug: { type: 'string' },
          name_en: { type: 'string' },
          name_am: { type: ['string', 'null'] },
          parent_id: { type: ['string', 'null'], format: 'uuid' },
          is_active: { type: 'boolean' },
        },
      },
      Service: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          provider_id: { type: 'string', format: 'uuid' },
          category_id: { type: 'string', format: 'uuid' },
          title: { type: 'string' },
          description: { type: ['string', 'null'] },
          base_price_minor: { type: 'integer' },
          currency: { type: 'string', example: 'ETB' },
          duration_min: { type: 'integer' },
          pricing_model: { type: 'string', enum: ['fixed', 'hourly', 'per_item', 'quote'] },
          is_remote: { type: 'boolean' },
          is_active: { type: 'boolean' },
        },
      },
      CreateServiceRequest: {
        type: 'object',
        required: ['category_id', 'title', 'base_price_minor'],
        properties: {
          category_id: { type: 'string', format: 'uuid' },
          title: { type: 'string' },
          description: { type: 'string' },
          base_price_minor: { type: 'integer', minimum: 0 },
          duration_min: { type: 'integer', minimum: 1 },
          pricing_model: { type: 'string', enum: ['fixed', 'hourly', 'per_item', 'quote'] },
          is_remote: { type: 'boolean' },
        },
      },
      UpdateServiceRequest: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          base_price_minor: { type: 'integer', minimum: 0 },
          duration_min: { type: 'integer', minimum: 1 },
          is_remote: { type: 'boolean' },
        },
      },
      ProviderSummary: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          display_name: { type: 'string' },
          bio: { type: ['string', 'null'] },
          avatar_url: { type: ['string', 'null'], format: 'uri' },
          rating_avg: { type: ['number', 'null'] },
          rating_count: { type: 'integer' },
          distance_km: { type: 'number', description: 'Approximate; public coordinates are coarsened.' },
          lat: { type: ['number', 'null'] },
          lng: { type: ['number', 'null'] },
          is_available: { type: 'boolean' },
          verification_level: { type: 'integer' },
          services: { type: 'array', items: ref('Service') },
        },
      },
      ProviderProfile: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          user_id: { type: 'string', format: 'uuid' },
          display_name: { type: 'string' },
          bio: { type: ['string', 'null'] },
          skills: { type: 'array', items: { type: 'string' } },
          languages: { type: 'array', items: { type: 'string' } },
          experience_years: { type: ['integer', 'null'] },
          home_lat: { type: ['number', 'null'] },
          home_lng: { type: ['number', 'null'] },
          radius_km: { type: ['number', 'null'] },
          buffer_before_min: { type: 'integer' },
          buffer_after_min: { type: 'integer' },
          verification_level: { type: 'integer' },
        },
      },
      ProviderProfileRequest: {
        type: 'object',
        required: ['display_name'],
        properties: {
          display_name: { type: 'string', maxLength: 120 },
          bio: { type: 'string' },
          skills: { type: 'array', items: { type: 'string' }, maxItems: 30 },
          languages: { type: 'array', items: { type: 'string' } },
          experience_years: { type: 'integer', minimum: 0 },
          home_lat: { type: 'number', minimum: -90, maximum: 90 },
          home_lng: { type: 'number', minimum: -180, maximum: 180 },
          radius_km: { type: 'number', minimum: 0 },
          buffer_before_min: { type: 'integer', minimum: 0 },
          buffer_after_min: { type: 'integer', minimum: 0 },
        },
      },
      ServiceAreaRequest: {
        type: 'object',
        required: ['kind'],
        properties: {
          kind: { type: 'string', enum: ['radius', 'polygon'] },
          center_lat: { type: 'number' },
          center_lng: { type: 'number' },
          radius_m: { type: 'integer', minimum: 0 },
          radius_km: { type: 'number', minimum: 0 },
          polygon: { type: 'object', additionalProperties: true },
          is_default: { type: 'boolean' },
        },
      },
      WorkingHoursRequest: {
        type: 'object',
        required: ['hours'],
        properties: {
          hours: {
            type: 'array',
            items: {
              type: 'object',
              required: ['weekday', 'start_min', 'end_min'],
              properties: {
                weekday: { type: 'integer', minimum: 0, maximum: 6 },
                start_min: { type: 'integer', minimum: 0, maximum: 1439 },
                end_min: { type: 'integer', minimum: 1, maximum: 1440 },
                slot_min: { type: 'integer', minimum: 1 },
              },
            },
          },
        },
      },
      VerificationRequest: {
        type: 'object',
        required: ['type', 'level_requested'],
        properties: {
          type: { type: 'string' },
          level_requested: { type: 'integer', minimum: 1, maximum: 3 },
          document_url: { type: 'string', format: 'uri' },
        },
      },
      SavedPlaceRequest: {
        type: 'object',
        required: ['lat', 'lng'],
        properties: {
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
          label: { type: 'string', maxLength: 100 },
          address: { type: 'string', maxLength: 500 },
          address_text: { type: 'string', maxLength: 255 },
          landmark: { type: 'string', maxLength: 200 },
          is_default: { type: 'boolean' },
        },
      },
      FavouriteRequest: {
        type: 'object',
        required: ['is_favorite'],
        properties: { is_favorite: { type: 'boolean' } },
      },
      CreateBookingRequest: {
        type: 'object',
        required: ['service_id'],
        properties: {
          service_id: { type: 'string', format: 'uuid' },
          starts_at: { type: 'string', format: 'date-time' },
          ends_at: { type: 'string', format: 'date-time' },
          scheduled_start: { type: 'string', format: 'date-time' },
          scheduled_end: { type: 'string', format: 'date-time' },
          mode: {
            type: 'string',
            enum: ['provider_comes', 'client_goes', 'third_location', 'in_person', 'home_visit'],
          },
          meeting_place_id: { type: 'string', format: 'uuid' },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
          landmark: { type: 'string' },
          address_text: { type: 'string' },
          note: { type: 'string' },
          source_post_id: { type: 'string', format: 'uuid' },
          broker_request_id: { type: 'string', format: 'uuid' },
          client_id: { type: 'string', format: 'uuid' },
          assigned_staff_id: { type: 'string', format: 'uuid' },
          travel_fee_minor: { type: 'integer', minimum: 0 },
        },
        description: '`starts_at` or `scheduled_start` is required.',
      },
      Booking: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          status: { type: 'string' },
          service_id: { type: 'string', format: 'uuid' },
          client_id: { type: 'string', format: 'uuid' },
          provider_id: { type: 'string', format: 'uuid' },
          mode: { type: 'string' },
          starts_at: { type: ['string', 'null'], format: 'date-time' },
          ends_at: { type: ['string', 'null'], format: 'date-time' },
          price_minor: { type: ['integer', 'null'] },
          currency: { type: 'string' },
          created_at: { type: 'string', format: 'date-time' },
        },
        additionalProperties: true,
      },
      CreateOfferRequest: {
        type: 'object',
        required: ['amount_minor'],
        properties: {
          amount_minor: { type: 'integer', minimum: 1 },
          offer_type: { type: 'string', enum: ['provider_quote', 'broker_quote', 'client_counter'] },
          terms: { type: 'string' },
          message: { type: 'string' },
          expires_at: { type: 'string', format: 'date-time' },
          price_visible_to_client: { type: 'boolean' },
        },
      },
      BookingOffer: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          booking_id: { type: 'string', format: 'uuid' },
          offer_type: { type: 'string' },
          amount_minor: { type: 'integer' },
          currency: { type: 'string' },
          status: { type: 'string' },
          expires_at: { type: ['string', 'null'], format: 'date-time' },
        },
        additionalProperties: true,
      },
      RescheduleRequest: {
        type: 'object',
        required: ['starts_at'],
        properties: {
          starts_at: { type: 'string', format: 'date-time' },
          ends_at: { type: 'string', format: 'date-time' },
        },
      },
      CancelRequest: {
        type: 'object',
        properties: { reason: { type: 'string' } },
      },
      ModeProposalRequest: {
        type: 'object',
        required: ['to_mode', 'reason'],
        properties: {
          to_mode: {
            type: 'string',
            enum: ['provider_comes', 'client_goes', 'third_location', 'in_person', 'home_visit'],
          },
          reason: { type: 'string' },
          meeting_place_id: { type: 'string', format: 'uuid' },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
        },
      },
      CheckInCodeRequest: {
        type: 'object',
        required: ['type'],
        properties: { type: { type: 'string', enum: ['arrive', 'finish'] } },
      },
      CheckInRequest: {
        type: 'object',
        required: ['type', 'code'],
        properties: {
          type: { type: 'string', enum: ['arrive', 'finish'] },
          code: { type: 'string' },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
        },
      },
      ThirdLocationProposalRequest: {
        type: 'object',
        properties: {
          meeting_place_id: { type: 'string', format: 'uuid' },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
        },
      },
      LocationShareRequest: {
        type: 'object',
        required: ['lat', 'lng'],
        properties: {
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
          accuracy_m: { type: 'number', minimum: 0 },
        },
      },
      LocationUpdateRequest: {
        type: 'object',
        required: ['lat', 'lng'],
        properties: {
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
        },
      },
      ReviewRequest: {
        type: 'object',
        required: ['rating'],
        properties: {
          rating: { type: 'integer', minimum: 1, maximum: 5 },
          comment: { type: 'string' },
        },
      },
      RecurringBookingRequest: {
        type: 'object',
        required: ['booking_id', 'rrule'],
        properties: {
          booking_id: { type: 'string', format: 'uuid' },
          rrule: { type: 'string', description: 'RFC 5545 recurrence rule.' },
        },
      },
      RecurringBookingUpdateRequest: {
        type: 'object',
        properties: {
          rrule: { type: 'string' },
          status: { type: 'string', enum: ['active', 'paused', 'cancelled'] },
        },
      },
      WaitingListRequest: {
        type: 'object',
        required: ['service_id', 'desired_from', 'desired_to'],
        properties: {
          service_id: { type: 'string', format: 'uuid' },
          desired_from: { type: 'string', format: 'date-time' },
          desired_to: { type: 'string', format: 'date-time' },
        },
      },
      CreateWorkPostRequest: {
        type: 'object',
        properties: {
          booking_id: { type: 'string', format: 'uuid' },
          service_id: { type: 'string', format: 'uuid' },
          category_id: { type: 'string', format: 'uuid' },
          company_id: { type: 'string', format: 'uuid' },
          title_en: { type: 'string' },
          title_am: { type: 'string' },
          caption: { type: 'string', maxLength: 5000 },
          description_en: { type: 'string' },
          description_am: { type: 'string' },
          is_remote: { type: 'boolean' },
          status: { type: 'string', enum: ['draft', 'published'] },
        },
      },
      WorkPostUpdateRequest: {
        type: 'object',
        properties: {
          title_en: { type: 'string' },
          title_am: { type: 'string' },
          caption: { type: 'string', maxLength: 5000 },
          description_en: { type: 'string' },
          description_am: { type: 'string' },
          is_remote: { type: 'boolean' },
        },
      },
      WorkPost: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          provider_id: { type: 'string', format: 'uuid' },
          title_en: { type: ['string', 'null'] },
          caption: { type: ['string', 'null'] },
          status: { type: 'string' },
          media_version: { type: 'integer' },
          created_at: { type: 'string', format: 'date-time' },
        },
        additionalProperties: true,
      },
      AttachMediaRequest: {
        type: 'object',
        required: ['items'],
        properties: {
          items: {
            type: 'array',
            minItems: 1,
            maxItems: 10,
            items: {
              type: 'object',
              required: ['url'],
              properties: {
                url: { type: 'string', format: 'uri' },
                media_type: { type: 'string', enum: ['image', 'video'] },
                duration_seconds: { type: 'integer', minimum: 0, maximum: 60 },
              },
            },
          },
        },
      },
      ConsentRequest: {
        type: 'object',
        properties: { expires_at: { type: 'string', format: 'date-time' } },
      },
      ConsentDecisionRequest: {
        type: 'object',
        required: ['decision'],
        properties: {
          decision: { type: 'string', enum: ['granted', 'limited', 'declined'] },
          limits: { type: 'object', additionalProperties: true },
          expires_at: { type: 'string', format: 'date-time' },
        },
      },
      CommentStatusRequest: {
        type: 'object',
        required: ['status'],
        properties: { status: { type: 'string', enum: ['hidden'] } },
      },
      CreateIssueRequest: {
        type: 'object',
        required: ['title', 'description'],
        properties: {
          booking_id: { type: 'string', format: 'uuid' },
          type: { type: 'string' },
          title: { type: 'string', maxLength: 255 },
          description: { type: 'string' },
          priority: { type: 'string', enum: ['normal', 'high', 'urgent', 'low', 'medium', 'critical'] },
        },
      },
      Issue: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          booking_id: { type: ['string', 'null'], format: 'uuid' },
          type: { type: 'string' },
          title: { type: 'string' },
          status: { type: 'string' },
          priority: { type: 'string' },
          created_at: { type: 'string', format: 'date-time' },
        },
        additionalProperties: true,
      },
      IssueUpdateRequest: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['new', 'in_review', 'waiting_for_user', 'escalated', 'resolved', 'dismissed', 'closed', 'reopened'],
          },
          priority: { type: 'string', enum: ['normal', 'high', 'urgent'] },
          assignee_id: { type: 'string', format: 'uuid' },
          due_at: { type: 'string', format: 'date-time' },
        },
      },
      IssueMessageRequest: {
        type: 'object',
        required: ['content'],
        properties: {
          content: { type: 'string' },
          visibility: { type: 'string', enum: ['public', 'internal'] },
        },
      },
      ResolveIssueRequest: {
        type: 'object',
        required: ['outcome'],
        properties: {
          outcome: { type: 'string', enum: ['resolved', 'refund', 'partial_refund', 'warning', 'suspension'] },
          note: { type: 'string' },
          refund_amount_minor: { type: 'integer', minimum: 1 },
        },
      },
      CreateJobPostRequest: {
        type: 'object',
        required: ['category_id', 'title', 'description'],
        properties: {
          category_id: { type: 'string', format: 'uuid' },
          title: { type: 'string', maxLength: 255 },
          description: { type: 'string' },
          budget_minor: { type: 'integer', minimum: 0 },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
        },
      },
      JobPost: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          category_id: { type: 'string', format: 'uuid' },
          title: { type: 'string' },
          description: { type: 'string' },
          budget_minor: { type: ['integer', 'null'] },
          status: { type: 'string', enum: ['open', 'in_progress', 'completed', 'cancelled'] },
          created_at: { type: 'string', format: 'date-time' },
        },
        additionalProperties: true,
      },
      UpdateJobPostRequest: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          budget_minor: { type: 'integer', minimum: 0 },
          status: { type: 'string', enum: ['open', 'in_progress', 'completed', 'cancelled'] },
        },
      },
      JobApplicationRequest: {
        type: 'object',
        properties: {
          cover_note: { type: 'string' },
          proposed_price_minor: { type: 'integer', minimum: 0 },
        },
      },
      ApplicationUpdateRequest: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['pending', 'accepted', 'rejected', 'withdrawn'] },
        },
      },
      AgreementRequest: {
        type: 'object',
        required: ['agreed_price_minor'],
        properties: { agreed_price_minor: { type: 'integer', minimum: 1 } },
      },
      ConversationRequest: {
        type: 'object',
        required: ['context_type'],
        properties: {
          context_type: { type: 'string', enum: ['booking', 'support', 'broadcast'] },
          context_id: { type: 'string', format: 'uuid' },
        },
      },
      MessageRequest: {
        type: 'object',
        properties: {
          type: { type: 'string' },
          body: { type: 'string' },
          media_url: { type: 'string', format: 'uri' },
        },
      },
      ReadReceiptRequest: {
        type: 'object',
        required: ['last_read_message_id'],
        properties: { last_read_message_id: { type: 'string', format: 'uuid' } },
      },
      MuteRequest: {
        type: 'object',
        properties: { muted_until: { type: ['string', 'null'], format: 'date-time' } },
      },
      ContactShareRequest: {
        type: 'object',
        required: ['recipient_id'],
        properties: { recipient_id: { type: 'string', format: 'uuid' } },
      },
      NotificationPreferences: {
        type: 'object',
        properties: {
          channels: { type: 'object', additionalProperties: { type: 'boolean' } },
          quiet_hours: { type: 'object', additionalProperties: true },
          types: { type: 'object', additionalProperties: { type: 'boolean' } },
          timezone: { type: 'string' },
        },
        additionalProperties: true,
      },
      DeviceRequest: {
        type: 'object',
        required: ['push_token'],
        properties: {
          push_token: { type: 'string' },
          platform: { type: 'string', enum: ['android', 'ios', 'web', 'admin', 'api'] },
        },
      },
      NotificationTemplateRequest: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          type: { type: 'string' },
          title_en: { type: 'string' },
          body_en: { type: 'string' },
          title_am: { type: 'string' },
          body_am: { type: 'string' },
        },
      },
      TrustedContactRequest: {
        type: 'object',
        required: ['name', 'phone'],
        properties: {
          name: { type: 'string', maxLength: 255 },
          phone: { type: 'string', minLength: 5, maxLength: 20 },
          relationship: { type: 'string' },
          notify: { type: 'boolean' },
        },
      },
      SosRequest: {
        type: 'object',
        properties: {
          booking_id: { type: 'string', format: 'uuid' },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
          message: { type: 'string' },
        },
      },
      SosUpdateRequest: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['acknowledged', 'resolved', 'false_alarm'] },
          note: { type: 'string' },
        },
      },
      BlockRequest: {
        type: 'object',
        required: ['blocked_id'],
        properties: {
          blocked_id: { type: 'string', format: 'uuid' },
          reason: { type: 'string' },
        },
      },
      ReportRequest: {
        type: 'object',
        required: ['target_type', 'target_id', 'reason'],
        properties: {
          target_type: { type: 'string', enum: ['user', 'work_post', 'comment', 'listing', 'review'] },
          target_id: { type: 'string', format: 'uuid' },
          reason: { type: 'string' },
          details: { type: 'string' },
        },
      },
      ReportUpdateRequest: {
        type: 'object',
        properties: {
          status: { type: 'string' },
          assignee_id: { type: 'string', format: 'uuid' },
          outcome: { type: 'string' },
          note: { type: 'string' },
        },
      },
      RiskFlagReviewRequest: {
        type: 'object',
        required: ['action'],
        properties: {
          action: { type: 'string', enum: ['dismiss', 'resolve', 'action'] },
          note: { type: 'string' },
        },
      },
      SuspendRequest: {
        type: 'object',
        required: ['reason'],
        properties: {
          reason: { type: 'string' },
          duration_hours: { type: 'integer', minimum: 1 },
          permanent: { type: 'boolean' },
        },
      },
      BlacklistRequest: {
        type: 'object',
        required: ['identifier', 'type'],
        properties: {
          identifier: { type: 'string' },
          type: { type: 'string' },
          reason: { type: 'string' },
        },
      },
      ExportRequest: {
        type: 'object',
        required: ['format'],
        properties: {
          format: { type: 'string', enum: ['pdf', 'csv'] },
          filters: { type: 'object', additionalProperties: true },
        },
      },
      ReportScheduleRequest: {
        type: 'object',
        required: ['type', 'recipients'],
        properties: {
          type: { type: 'string' },
          frequency: { type: 'string', enum: ['daily', 'weekly', 'monthly'] },
          recipients: { type: 'array', items: { type: 'string' } },
          filters: { type: 'object', additionalProperties: true },
          channel: { type: 'string', enum: ['email', 'telegram'] },
        },
      },
      VerificationApproveRequest: {
        type: 'object',
        properties: { level_granted: { type: 'integer', minimum: 1, maximum: 3 } },
      },
      VerificationRejectRequest: {
        type: 'object',
        required: ['rejection_reason'],
        properties: { rejection_reason: { type: 'string' } },
      },
      CategoryCreateRequest: {
        type: 'object',
        required: ['slug', 'name_en'],
        properties: {
          slug: { type: 'string' },
          name_en: { type: 'string' },
          name_am: { type: 'string' },
          parent_id: { type: ['string', 'null'], format: 'uuid' },
          sort_order: { type: 'integer' },
        },
      },
      CategoryUpdateRequest: {
        type: 'object',
        properties: {
          name_en: { type: 'string' },
          name_am: { type: 'string' },
          is_active: { type: 'boolean' },
          sort_order: { type: 'integer' },
        },
      },
      CategoryMoveRequest: {
        type: 'object',
        properties: { parent_id: { type: ['string', 'null'], format: 'uuid' } },
      },
      MeetingPlaceRequest: {
        type: 'object',
        required: ['name', 'category', 'lat', 'lng'],
        properties: {
          name: { type: 'string' },
          category: { type: 'string', enum: ['cafe', 'market', 'mall', 'landmark', 'public_space', 'other'] },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lng: { type: 'number', minimum: -180, maximum: 180 },
          address: { type: 'string' },
          safety_notes: { type: 'string' },
          is_active: { type: 'boolean' },
        },
      },
      SettingValueRequest: {
        type: 'object',
        required: ['value'],
        properties: {
          value: {},
          description: { type: 'string' },
        },
      },
      FeatureFlagRequest: {
        type: 'object',
        required: ['enabled'],
        properties: {
          enabled: { type: 'boolean' },
          rollout: { type: 'object', additionalProperties: true },
          description: { type: 'string' },
        },
      },
      LocalizationRequest: {
        type: 'object',
        required: ['value'],
        properties: {
          value: { type: 'string' },
          namespace: { type: 'string' },
        },
      },
      BadgeGrantRequest: {
        type: 'object',
        required: ['badge_type'],
        properties: {
          badge_type: { type: 'string' },
          expires_at: { type: 'string', format: 'date-time' },
        },
      },
      ReasonRequest: {
        type: 'object',
        required: ['reason'],
        properties: { reason: { type: 'string' } },
      },
      AdminUserUpdateRequest: {
        type: 'object',
        properties: {
          is_active: { type: 'boolean' },
          full_name: { type: 'string', maxLength: 255 },
          email: { type: 'string', format: 'email' },
        },
      },
      RoleGrantsRequest: {
        type: 'object',
        required: ['role_ids'],
        properties: {
          role_ids: { type: 'array', minItems: 1, items: { type: 'string', format: 'uuid' } },
        },
      },
      RoleGrantRequest: {
        type: 'object',
        required: ['role_id'],
        properties: { role_id: { type: 'string', format: 'uuid' } },
      },
      SurveyCreateRequest: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string', maxLength: 150 },
          trigger_type: { type: 'string' },
        },
      },
      SurveyUpdateRequest: {
        type: 'object',
        properties: {
          title: { type: 'string', maxLength: 150 },
          status: { type: 'string', enum: ['draft', 'active', 'closed'] },
        },
      },
      SurveyQuestionRequest: {
        type: 'object',
        required: ['prompt'],
        properties: {
          prompt: { type: 'string' },
          input_type: { type: 'string', enum: ['rating', 'text', 'select'] },
          options: { type: 'array', items: { type: 'string' } },
          sort_order: { type: 'integer' },
        },
      },
      SurveyAnswersRequest: {
        type: 'object',
        required: ['answers'],
        properties: {
          answers: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['question_id'],
              properties: {
                question_id: { type: 'string', format: 'uuid' },
                rating: { type: 'integer', minimum: 1, maximum: 5 },
                text: { type: 'string' },
                option: { type: 'string' },
              },
            },
          },
        },
      },
      UploadInitRequest: {
        type: 'object',
        required: ['filename', 'mime_type', 'size_bytes', 'purpose'],
        properties: {
          filename: { type: 'string', maxLength: 500 },
          mime_type: { type: 'string' },
          size_bytes: { type: 'integer', minimum: 1 },
          purpose: {
            type: 'string',
            enum: ['work_post', 'verification', 'service', 'message', 'evidence'],
          },
        },
      },
      UploadSession: {
        type: 'object',
        properties: {
          upload_id: { type: 'string', format: 'uuid' },
          status: { type: 'string' },
          part_size_bytes: { type: 'integer' },
          uploaded_parts: { type: 'array', items: { type: 'integer' } },
          expires_at: { type: 'string', format: 'date-time' },
        },
        additionalProperties: true,
      },
      FileObject: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          filename: { type: 'string' },
          mime_type: { type: 'string' },
          size_bytes: { type: 'integer' },
          status: { type: 'string' },
          public_url: { type: ['string', 'null'], format: 'uri' },
          created_at: { type: 'string', format: 'date-time' },
        },
        additionalProperties: true,
      },
      SignedUrl: {
        type: 'object',
        properties: {
          url: { type: 'string', format: 'uri' },
          expires_at: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
};
