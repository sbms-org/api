/**
 * src/services/sbms/broker.service.ts
 *
 * Broker roster, client requests, commissions and gig hiring
 * (FR 52-55, 60).
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';
import { BookingViewer, createBooking, createOffer } from './bookings.service';

const PLATFORM_ROLES = new Set(['support_agent', 'administrator']);

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => PLATFORM_ROLES.has(role));
}

// -------------------------------------------------------------------------
// Roster
// -------------------------------------------------------------------------

export async function listRoster(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT bl.id, bl.broker_id, bl.provider_id, pp.display_name, pp.avatar_url,
            bl.commission_bps, bl.status, bl.linked_at, bl.terminated_at, bl.created_at
     FROM broker_links bl
     JOIN provider_profiles pp ON pp.id = bl.provider_id
     WHERE bl.broker_id = ?
     ORDER BY bl.created_at DESC`,
    [viewer.id],
  );
}

export async function addRoster(
  viewer: BookingViewer,
  input: { providerId: string; commissionBps?: number },
): Promise<unknown> {
  if (!input.providerId) throw sbmsError('provider_id is required', 400, 'VALIDATION_FAILED');
  const commission = input.commissionBps ?? 0;
  if (!Number.isInteger(commission) || commission < 0 || commission > 10000) {
    throw sbmsError('commission_bps must be between 0 and 10000', 400, 'VALIDATION_FAILED');
  }
  const provider = await dataSource.query(
    'SELECT id FROM provider_profiles WHERE id = ? LIMIT 1',
    [input.providerId],
  );
  if (!provider.length) throw sbmsError('Provider not found', 404, 'PROVIDER_NOT_FOUND');

  const existing = await dataSource.query(
    'SELECT id FROM broker_links WHERE broker_id = ? AND provider_id = ? LIMIT 1',
    [viewer.id, input.providerId],
  );
  if (existing.length) {
    await dataSource.query(
      `UPDATE broker_links SET commission_bps = ?, status = 'pending', terminated_at = NULL
       WHERE id = ?`,
      [commission, existing[0].id],
    );
    return getRosterLink(existing[0].id, viewer);
  }

  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO broker_links (id, broker_id, provider_id, commission_bps, status)
     VALUES (?, ?, ?, ?, 'pending')`,
    [id, viewer.id, input.providerId, commission],
  );
  return getRosterLink(id, viewer);
}

async function getRosterLink(linkId: string, viewer: BookingViewer): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT bl.*, pp.display_name FROM broker_links bl
     JOIN provider_profiles pp ON pp.id = bl.provider_id
     WHERE bl.id = ? AND bl.broker_id = ? LIMIT 1`,
    [linkId, viewer.id],
  );
  if (!rows.length) throw sbmsError('Roster link not found', 404, 'LINK_NOT_FOUND');
  return rows[0];
}

export async function updateRoster(
  linkId: string,
  viewer: BookingViewer,
  input: { commissionBps?: number; status?: string },
): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT id FROM broker_links WHERE id = ? AND broker_id = ? LIMIT 1',
    [linkId, viewer.id],
  );
  if (!rows.length) throw sbmsError('Roster link not found', 404, 'LINK_NOT_FOUND');

  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.commissionBps !== undefined) {
    if (!Number.isInteger(input.commissionBps) || input.commissionBps < 0 || input.commissionBps > 10000) {
      throw sbmsError('commission_bps must be between 0 and 10000', 400, 'VALIDATION_FAILED');
    }
    fields.push('commission_bps = ?');
    values.push(input.commissionBps);
  }
  if (input.status !== undefined) {
    if (!['pending', 'invited', 'active', 'paused', 'terminated', 'ended'].includes(input.status)) {
      throw sbmsError('Invalid roster status', 400, 'VALIDATION_FAILED');
    }
    fields.push('status = ?');
    values.push(input.status);
    if (['active', 'pending'].includes(input.status)) {
      fields.push('linked_at = COALESCE(linked_at, NOW(3))');
    }
    if (['terminated', 'ended'].includes(input.status)) {
      fields.push('terminated_at = NOW(3)');
    }
  }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(linkId);
  await dataSource.query(
    `UPDATE broker_links SET ${fields.join(', ')} WHERE id = ?`,
    values,
  );
  return getRosterLink(linkId, viewer);
}

export async function removeRoster(linkId: string, viewer: BookingViewer): Promise<void> {
  const rows = await dataSource.query(
    'SELECT id FROM broker_links WHERE id = ? AND broker_id = ? LIMIT 1',
    [linkId, viewer.id],
  );
  if (!rows.length) throw sbmsError('Roster link not found', 404, 'LINK_NOT_FOUND');
  await dataSource.query(
    `UPDATE broker_links SET status = 'ended', terminated_at = NOW(3) WHERE id = ?`,
    [linkId],
  );
}

// -------------------------------------------------------------------------
// Broker requests
// -------------------------------------------------------------------------

export async function createBrokerRequest(
  viewer: BookingViewer,
  input: {
    brokerId: string;
    categoryId?: string;
    description?: string;
    expiresAt?: string;
  },
): Promise<unknown> {
  if (!input.brokerId) throw sbmsError('broker_id is required', 400, 'VALIDATION_FAILED');
  const broker = await dataSource.query('SELECT id FROM users WHERE id = ? LIMIT 1', [input.brokerId]);
  if (!broker.length) throw sbmsError('Broker not found', 404, 'BROKER_NOT_FOUND');
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO broker_requests
       (id, broker_id, client_id, service_category_id, description, status, expires_at)
     VALUES (?, ?, ?, ?, ?, 'requested', ?)`,
    [
      id,
      input.brokerId,
      viewer.id,
      input.categoryId ?? null,
      input.description ?? null,
      input.expiresAt ?? null,
    ],
  );
  return getBrokerRequest(id, viewer);
}

export async function listBrokerRequests(
  viewer: BookingViewer,
  filters: { status?: string },
): Promise<unknown[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (isPlatform(viewer)) {
    if (filters.status) { conditions.push('status = ?'); params.push(filters.status); }
  } else {
    conditions.push('(client_id = ? OR broker_id = ?)');
    params.push(viewer.id, viewer.id);
    if (filters.status) { conditions.push('status = ?'); params.push(filters.status); }
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return dataSource.query(
    `SELECT * FROM broker_requests ${where} ORDER BY created_at DESC LIMIT 200`,
    params,
  );
}

export async function getBrokerRequest(
  requestId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT * FROM broker_requests WHERE id = ? LIMIT 1',
    [requestId],
  );
  if (!rows.length) throw sbmsError('Broker request not found', 404, 'REQUEST_NOT_FOUND');
  const request = rows[0];
  if (
    request.client_id !== viewer.id &&
    request.broker_id !== viewer.id &&
    !isPlatform(viewer)
  ) {
    throw sbmsError('Broker request not found', 404, 'REQUEST_NOT_FOUND');
  }
  return request;
}

export async function acceptBrokerRequest(
  requestId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  return dataSource.transaction(async (manager) => {
    const rows = await manager.query(
      'SELECT * FROM broker_requests WHERE id = ? LIMIT 1 FOR UPDATE',
      [requestId],
    );
    if (!rows.length) throw sbmsError('Broker request not found', 404, 'REQUEST_NOT_FOUND');
    const request = rows[0];
    if (request.broker_id && request.broker_id !== viewer.id) {
      throw sbmsError('Another broker already holds this request', 409, 'STATE_CONFLICT');
    }
    if (!['pending', 'requested'].includes(request.status)) {
      throw sbmsError('Request cannot be accepted in its current state', 409, 'STATE_CONFLICT');
    }
    await manager.query(
      `UPDATE broker_requests
       SET broker_id = ?, status = 'accepted', responded_at = NOW(3) WHERE id = ?`,
      [viewer.id, requestId],
    );
    return getBrokerRequest(requestId, viewer);
  });
}

export async function declineBrokerRequest(
  requestId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT * FROM broker_requests WHERE id = ? LIMIT 1',
    [requestId],
  );
  if (!rows.length) throw sbmsError('Broker request not found', 404, 'REQUEST_NOT_FOUND');
  const request = rows[0];
  if (request.broker_id !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Broker request not found', 404, 'REQUEST_NOT_FOUND');
  }
  await dataSource.query(
    `UPDATE broker_requests SET status = 'declined', responded_at = NOW(3) WHERE id = ?`,
    [requestId],
  );
  return getBrokerRequest(requestId, viewer);
}

export async function getBrokerSuggestions(
  requestId: string,
  viewer: BookingViewer,
): Promise<unknown[]> {
  const request = (await getBrokerRequest(requestId, viewer)) as Record<string, any>;
  const categoryId = request.service_category_id;
  const params: unknown[] = [];
  let categoryClause = '';
  if (categoryId) {
    categoryClause = `AND EXISTS (
      SELECT 1 FROM services s WHERE s.provider_id = pp.id AND s.category_id = ? AND s.is_active = 1
    )`;
    params.push(categoryId);
  }
  return dataSource.query(
    `SELECT pp.id, pp.display_name, pp.avatar_url, pp.rating_avg, pp.rating_count,
            pp.verification_level, pp.is_available
     FROM provider_profiles pp
     WHERE pp.is_active = 1 AND pp.deleted_at IS NULL ${categoryClause}
     ORDER BY pp.rating_avg DESC, pp.rating_count DESC
     LIMIT 20`,
    params,
  );
}

export async function createBrokerQuote(
  requestId: string,
  viewer: BookingViewer,
  idempotencyKey: string | undefined,
  input: {
    serviceId: string;
    amountMinor: number;
    startsAt?: string;
    endsAt?: string;
    terms?: string;
    expiresAt?: string;
    priceVisibleToClient?: boolean;
  },
): Promise<unknown> {
  const request = (await getBrokerRequest(requestId, viewer)) as Record<string, any>;
  if (request.broker_id !== viewer.id) {
    throw sbmsError('Only the assigned broker may quote this request', 403, 'FORBIDDEN');
  }
  if (!['accepted', 'suggested'].includes(request.status)) {
    throw sbmsError('Request is not ready for a quote', 409, 'STATE_CONFLICT');
  }

  const existingBooking = await dataSource.query(
    'SELECT id FROM bookings WHERE broker_request_id = ? LIMIT 1',
    [requestId],
  );
  let bookingId: string;
  if (existingBooking.length) {
    bookingId = existingBooking[0].id;
  } else {
    const created = await createBooking(viewer, idempotencyKey, {
      serviceId: input.serviceId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      brokerRequestId: requestId,
      clientId: request.client_id,
    });
    bookingId = (created.booking as Record<string, any>).id;
  }

  const offer = await createOffer(viewer, bookingId, {
    amountMinor: input.amountMinor,
    terms: input.terms,
    expiresAt: input.expiresAt,
    priceVisibleToClient: input.priceVisibleToClient ?? true,
    offerType: 'broker_quote',
  });

  await dataSource.query(
    `UPDATE broker_requests SET status = 'quoted', responded_at = NOW(3) WHERE id = ?`,
    [requestId],
  );
  return offer;
}

export async function listBrokerCommissions(viewer: BookingViewer): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT id, entry_key, type, reference_id, reference_type, amount_minor,
            direction, balance_after_minor, currency, description, occurred_at
     FROM ledger_entries
     WHERE party_id = ? AND type = 'commission'
     ORDER BY occurred_at DESC LIMIT 500`,
    [viewer.id],
  );
  const total = rows.reduce(
    (sum: number, row: Record<string, any>) =>
      sum + (row.direction === 'credit' ? Number(row.amount_minor) : -Number(row.amount_minor)),
    0,
  );
  return {
    entries: rows,
    total_minor: total,
    pending_payout_minor: total,
  };
}

// -------------------------------------------------------------------------
// Gig hiring
// -------------------------------------------------------------------------

export async function listJobPosts(filters: {
  categoryId?: string;
  status?: string;
  limit?: number;
}): Promise<unknown[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filters.categoryId) { conditions.push('jp.category_id = ?'); params.push(filters.categoryId); }
  conditions.push('jp.status = ?');
  params.push(filters.status ?? 'open');
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
  return dataSource.query(
    `SELECT jp.*, c.name_en AS category_name FROM job_posts jp
     JOIN categories c ON c.id = jp.category_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY jp.created_at DESC LIMIT ?`,
    [...params, limit],
  );
}

export async function createJobPost(
  viewer: BookingViewer,
  input: {
    categoryId: string;
    title: string;
    description: string;
    budgetMinor?: number;
    locationDescription?: string;
    lat?: number;
    lng?: number;
  },
): Promise<unknown> {
  if (!input.categoryId || !input.title || !input.description) {
    throw sbmsError('category_id, title and description are required', 400, 'VALIDATION_FAILED');
  }
  const category = await dataSource.query(
    'SELECT id FROM categories WHERE id = ? LIMIT 1',
    [input.categoryId],
  );
  if (!category.length) throw sbmsError('Category not found', 404, 'CATEGORY_NOT_FOUND');

  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO job_posts
       (id, poster_id, category_id, title, description, budget_minor,
        location_description, lat, lng, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
    [
      id,
      viewer.id,
      input.categoryId,
      input.title,
      input.description,
      input.budgetMinor ?? null,
      input.locationDescription ?? null,
      input.lat ?? null,
      input.lng ?? null,
    ],
  );
  return getJobPost(id, viewer);
}

export async function getJobPost(
  jobPostId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT jp.*, c.name_en AS category_name FROM job_posts jp
     JOIN categories c ON c.id = jp.category_id WHERE jp.id = ? LIMIT 1`,
    [jobPostId],
  );
  if (!rows.length) throw sbmsError('Job post not found', 404, 'JOB_NOT_FOUND');
  const job = rows[0];
  if (job.poster_id === viewer.id || isPlatform(viewer)) {
    const applications = await dataSource.query(
      `SELECT a.*, u.full_name, u.avatar_url FROM applications a
       JOIN users u ON u.id = a.applicant_id
       WHERE a.job_post_id = ? ORDER BY a.created_at DESC`,
      [jobPostId],
    );
    return { ...job, applications };
  }
  return { ...job, applications: undefined };
}

export async function updateJobPost(
  jobPostId: string,
  viewer: BookingViewer,
  input: { status?: string; budgetMinor?: number; description?: string },
): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT poster_id FROM job_posts WHERE id = ? LIMIT 1',
    [jobPostId],
  );
  if (!rows.length) throw sbmsError('Job post not found', 404, 'JOB_NOT_FOUND');
  if (rows[0].poster_id !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Job post not found', 404, 'JOB_NOT_FOUND');
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.status !== undefined) {
    if (!['open', 'in_progress', 'completed', 'cancelled'].includes(input.status)) {
      throw sbmsError('Invalid job status', 400, 'VALIDATION_FAILED');
    }
    fields.push('status = ?');
    values.push(input.status);
  }
  if (input.budgetMinor !== undefined) { fields.push('budget_minor = ?'); values.push(input.budgetMinor); }
  if (input.description !== undefined) { fields.push('description = ?'); values.push(input.description); }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(jobPostId);
  await dataSource.query(
    `UPDATE job_posts SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`,
    values,
  );
  return getJobPost(jobPostId, viewer);
}

export async function applyToJob(
  jobPostId: string,
  viewer: BookingViewer,
  input: { coverMessage?: string; proposedPriceMinor?: number },
): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT id, poster_id, status FROM job_posts WHERE id = ? LIMIT 1`,
    [jobPostId],
  );
  if (!rows.length) throw sbmsError('Job post not found', 404, 'JOB_NOT_FOUND');
  if (rows[0].status !== 'open') {
    throw sbmsError('Job is not open for applications', 409, 'STATE_CONFLICT');
  }
  if (rows[0].poster_id === viewer.id) {
    throw sbmsError('You cannot apply to your own job', 400, 'VALIDATION_FAILED');
  }
  const existing = await dataSource.query(
    'SELECT id FROM applications WHERE job_post_id = ? AND applicant_id = ? LIMIT 1',
    [jobPostId, viewer.id],
  );
  if (existing.length) {
    throw sbmsError('You have already applied to this job', 409, 'STATE_CONFLICT');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO applications
       (id, job_post_id, applicant_id, cover_message, proposed_price_minor, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
    [id, jobPostId, viewer.id, input.coverMessage ?? null, input.proposedPriceMinor ?? null],
  );
  const created = await dataSource.query('SELECT * FROM applications WHERE id = ?', [id]);
  return created[0];
}

export async function listApplications(
  jobPostId: string,
  viewer: BookingViewer,
): Promise<unknown[]> {
  const rows = await dataSource.query(
    'SELECT poster_id FROM job_posts WHERE id = ? LIMIT 1',
    [jobPostId],
  );
  if (!rows.length) throw sbmsError('Job post not found', 404, 'JOB_NOT_FOUND');
  if (rows[0].poster_id !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Job post not found', 404, 'JOB_NOT_FOUND');
  }
  return dataSource.query(
    `SELECT a.*, u.full_name, u.avatar_url FROM applications a
     JOIN users u ON u.id = a.applicant_id
     WHERE a.job_post_id = ? ORDER BY a.created_at DESC`,
    [jobPostId],
  );
}

export async function updateApplication(
  applicationId: string,
  viewer: BookingViewer,
  input: { status: string },
): Promise<unknown> {
  if (!['pending', 'accepted', 'rejected', 'withdrawn'].includes(input.status)) {
    throw sbmsError('Invalid application status', 400, 'VALIDATION_FAILED');
  }
  const rows = await dataSource.query(
    `SELECT a.*, jp.poster_id FROM applications a
     JOIN job_posts jp ON jp.id = a.job_post_id WHERE a.id = ? LIMIT 1`,
    [applicationId],
  );
  if (!rows.length) throw sbmsError('Application not found', 404, 'APPLICATION_NOT_FOUND');
  const application = rows[0];
  const isPoster = application.poster_id === viewer.id;
  const isApplicant = application.applicant_id === viewer.id;
  if (input.status === 'withdrawn' && !isApplicant) {
    throw sbmsError('Only the applicant may withdraw', 403, 'FORBIDDEN');
  }
  if (input.status !== 'withdrawn' && !isPoster && !isPlatform(viewer)) {
    throw sbmsError('Only the poster may decide an application', 403, 'FORBIDDEN');
  }
  await dataSource.query(
    'UPDATE applications SET status = ? WHERE id = ?',
    [input.status, applicationId],
  );
  const updated = await dataSource.query('SELECT * FROM applications WHERE id = ?', [applicationId]);
  return updated[0];
}

export async function createAgreement(
  applicationId: string,
  viewer: BookingViewer,
  input: { agreedPriceMinor: number },
): Promise<unknown> {
  if (!Number.isInteger(input.agreedPriceMinor) || input.agreedPriceMinor <= 0) {
    throw sbmsError('agreed_price_minor must be a positive integer', 400, 'VALIDATION_FAILED');
  }
  const rows = await dataSource.query(
    `SELECT a.*, jp.poster_id FROM applications a
     JOIN job_posts jp ON jp.id = a.job_post_id WHERE a.id = ? LIMIT 1`,
    [applicationId],
  );
  if (!rows.length) throw sbmsError('Application not found', 404, 'APPLICATION_NOT_FOUND');
  const application = rows[0];
  if (![application.poster_id, application.applicant_id].includes(viewer.id) && !isPlatform(viewer)) {
    throw sbmsError('Application not found', 404, 'APPLICATION_NOT_FOUND');
  }
  const existing = await dataSource.query(
    'SELECT id FROM agreements WHERE application_id = ? LIMIT 1',
    [applicationId],
  );
  if (existing.length) {
    return getAgreement(existing[0].id, viewer);
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO agreements
       (id, job_post_id, application_id, agreed_price_minor, status)
     VALUES (?, ?, ?, ?, 'pending_signature')`,
    [id, application.job_post_id, applicationId, input.agreedPriceMinor],
  );
  return getAgreement(id, viewer);
}

export async function getAgreement(
  agreementId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT ag.*, a.applicant_id, jp.poster_id
     FROM agreements ag
     JOIN applications a ON a.id = ag.application_id
     JOIN job_posts jp ON jp.id = ag.job_post_id
     WHERE ag.id = ? LIMIT 1`,
    [agreementId],
  );
  if (!rows.length) throw sbmsError('Agreement not found', 404, 'AGREEMENT_NOT_FOUND');
  const agreement = rows[0];
  if (![agreement.poster_id, agreement.applicant_id].includes(viewer.id) && !isPlatform(viewer)) {
    throw sbmsError('Agreement not found', 404, 'AGREEMENT_NOT_FOUND');
  }
  return agreement;
}

export async function signAgreement(
  agreementId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const agreement = (await getAgreement(agreementId, viewer)) as Record<string, any>;
  const isPoster = agreement.poster_id === viewer.id;
  const isApplicant = agreement.applicant_id === viewer.id;
  if (!isPoster && !isApplicant) {
    throw sbmsError('Agreement not found', 404, 'AGREEMENT_NOT_FOUND');
  }
  if (!['pending_signature', 'active'].includes(agreement.status)) {
    throw sbmsError('Agreement is not open for signatures', 409, 'STATE_CONFLICT');
  }

  if (isPoster) {
    await dataSource.query(
      'UPDATE agreements SET poster_signed_at = COALESCE(poster_signed_at, NOW(3)) WHERE id = ?',
      [agreementId],
    );
  } else {
    await dataSource.query(
      'UPDATE agreements SET applicant_signed_at = COALESCE(applicant_signed_at, NOW(3)) WHERE id = ?',
      [agreementId],
    );
  }

  const rows = await dataSource.query(
    `SELECT poster_signed_at, applicant_signed_at FROM agreements WHERE id = ?`,
    [agreementId],
  );
  if (rows[0]?.poster_signed_at && rows[0]?.applicant_signed_at) {
    await dataSource.query(
      `UPDATE agreements
       SET status = 'active', started_at = COALESCE(started_at, NOW(3)) WHERE id = ?`,
      [agreementId],
    );
  }
  return getAgreement(agreementId, viewer);
}
