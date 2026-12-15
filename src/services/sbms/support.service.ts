/**
 * src/services/sbms/support.service.ts
 *
 * Issues, support messaging, reviews, knowledge base and surveys
 * (FR 56-63, 73, 78).
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';
import { recordActivity } from '../../utils/sbms-activity';
import { BookingViewer } from './bookings.service';
import { notifyPlatformStaff, notifyUsers } from './notifications.service';

interface QueryManager {
  query(sql: string, params?: unknown[]): Promise<any>;
}

const PLATFORM_ROLES = new Set(['support_agent', 'administrator']);
const ISSUE_STATUSES = new Set(['new', 'in_review', 'waiting_for_user', 'escalated', 'resolved', 'dismissed', 'closed', 'reopened']);
const ISSUE_PRIORITIES = new Set(['normal', 'high', 'urgent']);

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => PLATFORM_ROLES.has(role));
}

function staffRole(viewer: BookingViewer): string {
  return viewer.roles.includes('administrator') ? 'administrator' : 'support_agent';
}

async function loadIssue(manager: QueryManager, issueId: string): Promise<Record<string, any>> {
  const rows = await manager.query(
    `SELECT i.*, b.client_id, b.provider_user_id, b.assigned_staff_id, b.broker_id,
            b.company_id, u.full_name AS reporter_name
     FROM issues i
     LEFT JOIN bookings b ON b.id = i.booking_id
     LEFT JOIN users u ON u.id = i.reporter_id
     WHERE i.id = ? LIMIT 1`,
    [issueId],
  );
  if (!rows.length) throw sbmsError('Issue not found', 404, 'ISSUE_NOT_FOUND');
  return rows[0];
}

async function canViewIssue(issue: Record<string, any>, viewer: BookingViewer): Promise<boolean> {
  if (issue.reporter_id === viewer.id || isPlatform(viewer)) return true;
  if (
    [issue.client_id, issue.provider_user_id, issue.assigned_staff_id, issue.broker_id].includes(
      viewer.id,
    )
  ) {
    return true;
  }
  if (issue.company_id) {
    const membership = await dataSource.query(
      `SELECT id FROM company_members WHERE company_id = ? AND user_id = ? AND status = 'active'
       AND member_role IN ('owner','manager') LIMIT 1`,
      [issue.company_id, viewer.id],
    );
    if (membership.length) return true;
  }
  return false;
}

export async function createIssue(
  viewer: BookingViewer,
  input: {
    bookingId?: string;
    type?: string;
    title: string;
    description: string;
    priority?: string;
  },
): Promise<unknown> {
  if (!input.title || !input.description) {
    throw sbmsError('title and description are required', 400, 'VALIDATION_FAILED');
  }
  if (input.priority && !ISSUE_PRIORITIES.has(input.priority)) {
    throw sbmsError('Invalid priority', 400, 'VALIDATION_FAILED');
  }
  if (input.bookingId) {
    const booking = await dataSource.query(
      `SELECT id, client_id, provider_user_id, assigned_staff_id, broker_id
       FROM bookings WHERE id = ? LIMIT 1`,
      [input.bookingId],
    );
    if (!booking.length) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    const row = booking[0];
    if (
      ![row.client_id, row.provider_user_id, row.assigned_staff_id, row.broker_id].includes(
        viewer.id,
      ) &&
      !isPlatform(viewer)
    ) {
      throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    }
  }

  const settings = await dataSource.query(
    `SELECT setting_key, value FROM platform_settings WHERE setting_key = 'issue_sla_hours' LIMIT 1`,
  );
  const slaHours = Number(settings[0]?.value ?? 24);
  const dueAt = new Date(Date.now() + slaHours * 3600 * 1000);

  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO issues
       (id, reporter_id, booking_id, type, title, description, status, priority, due_at)
     VALUES (?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
    [
      id,
      viewer.id,
      input.bookingId ?? null,
      input.type ?? 'general',
      input.title,
      input.description,
      input.priority ?? 'normal',
      dueAt,
    ],
  );

  void notifyPlatformStaff({
    type: 'issue',
    titleEn: 'New support issue',
    titleAm: 'አዲስ የድጋፍ ጉዳይ',
    bodyEn: input.title,
    bodyAm: input.title,
    data: { issue_id: id, path: `/issues/${id}` },
  }).catch(() => undefined);

  return getIssue(id, viewer);
}

export async function listIssues(
  viewer: BookingViewer,
  filters: { status?: string; limit?: number; cursor?: string },
): Promise<unknown> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (isPlatform(viewer)) {
    if (filters.status) {
      conditions.push('i.status = ?');
      params.push(filters.status);
    }
  } else {
    conditions.push(
      `(i.reporter_id = ?
        OR EXISTS (SELECT 1 FROM bookings b WHERE b.id = i.booking_id
                   AND (b.client_id = ? OR b.provider_user_id = ? OR b.assigned_staff_id = ? OR b.broker_id = ?))
        OR EXISTS (SELECT 1 FROM bookings b JOIN company_members cm ON cm.company_id = b.company_id
                   WHERE b.id = i.booking_id AND cm.user_id = ? AND cm.status = 'active'
                     AND cm.member_role IN ('owner','manager')))`,
    );
    params.push(viewer.id, viewer.id, viewer.id, viewer.id, viewer.id, viewer.id);
    if (filters.status) {
      conditions.push('i.status = ?');
      params.push(filters.status);
    }
  }

  if (filters.cursor) {
    conditions.push('i.created_at < ?');
    params.push(new Date(filters.cursor));
  }
  const limit = Math.min(Math.max(filters.limit ?? 20, 1), 100);
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await dataSource.query(
    `SELECT i.id, i.reporter_id, i.booking_id, i.type, i.title, i.status, i.priority,
            i.assigned_to, i.due_at, i.created_at, i.updated_at,
            u.full_name AS reporter_name,
            (SELECT m.id FROM issue_messages m
              WHERE m.issue_id = i.id AND m.is_internal = 0
              ORDER BY m.created_at DESC LIMIT 1) AS last_message_id,
            (SELECT m.content FROM issue_messages m
              WHERE m.issue_id = i.id AND m.is_internal = 0
              ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview,
            (SELECT m.created_at FROM issue_messages m
              WHERE m.issue_id = i.id AND m.is_internal = 0
              ORDER BY m.created_at DESC LIMIT 1) AS last_message_at,
            (SELECT COUNT(*) FROM issue_messages m
              WHERE m.issue_id = i.id AND m.is_internal = 0) AS message_count
     FROM issues i
     LEFT JOIN users u ON u.id = i.reporter_id
     ${where}
     ORDER BY COALESCE(
       (SELECT MAX(m.created_at) FROM issue_messages m WHERE m.issue_id = i.id),
       i.created_at
     ) DESC
     LIMIT ?`,
    [...params, limit + 1],
  );
  const page = rows.slice(0, limit);
  return {
    items: page,
    next_cursor: rows.length > limit ? page[page.length - 1].created_at : null,
  };
}

export async function getIssue(issueId: string, viewer: BookingViewer): Promise<unknown> {
  const issue = await loadIssue(dataSource, issueId);
  if (!(await canViewIssue(issue, viewer))) {
    throw sbmsError('Issue not found', 404, 'ISSUE_NOT_FOUND');
  }
  const messages = await dataSource.query(
    `SELECT m.id, m.sender_id, u.full_name AS sender_name, m.content,
            m.is_internal, m.created_at
     FROM issue_messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.issue_id = ?
       AND (m.is_internal = 0 OR ? = 1)
     ORDER BY m.created_at ASC`,
    [issueId, isPlatform(viewer) ? 1 : 0],
  );
  return { ...issue, messages };
}

export async function updateIssue(
  issueId: string,
  viewer: BookingViewer,
  input: { status?: string; priority?: string; assignedTo?: string; dueAt?: string },
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  const issue = await loadIssue(dataSource, issueId);

  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.status !== undefined) {
    if (!ISSUE_STATUSES.has(input.status)) {
      throw sbmsError('Invalid issue status', 400, 'VALIDATION_FAILED');
    }
    fields.push('status = ?');
    values.push(input.status);
  }
  if (input.priority !== undefined) {
    if (!ISSUE_PRIORITIES.has(input.priority)) {
      throw sbmsError('Invalid priority', 400, 'VALIDATION_FAILED');
    }
    fields.push('priority = ?');
    values.push(input.priority);
  }
  if (input.assignedTo !== undefined) { fields.push('assigned_to = ?'); values.push(input.assignedTo); }
  if (input.dueAt !== undefined) { fields.push('due_at = ?'); values.push(new Date(input.dueAt)); }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');

  values.push(issueId);
  await dataSource.query(
    `UPDATE issues SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`,
    values,
  );
  await recordActivity({
    type: 'issue.updated',
    actorId: viewer.id,
    actorRole: staffRole(viewer),
    entityType: 'issue',
    entityId: issueId,
    payload: {
      status: input.status,
      priority: input.priority,
      assigned_to: input.assignedTo,
      due_at: input.dueAt,
    },
  });

  if (issue.reporter_id !== viewer.id) {
    void notifyUsers([issue.reporter_id], {
      type: 'issue',
      titleEn: 'Support issue updated',
      titleAm: 'የድጋፍ ጉዳይ ተዘምኗል',
      bodyEn: `Your issue "${issue.title}" was updated.`,
      bodyAm: `ጉዳይዎ "${issue.title}" ተዘምኗል።`,
      data: { issue_id: issueId, path: `/support/${issueId}` },
    }).catch(() => undefined);
  }

  return getIssue(issueId, viewer);
}

export async function listIssueMessages(
  issueId: string,
  viewer: BookingViewer,
): Promise<unknown[]> {
  const issue = await loadIssue(dataSource, issueId);
  if (!(await canViewIssue(issue, viewer))) {
    throw sbmsError('Issue not found', 404, 'ISSUE_NOT_FOUND');
  }
  return dataSource.query(
    `SELECT m.id, m.sender_id, u.full_name AS sender_name, m.content,
            m.is_internal, m.created_at
     FROM issue_messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.issue_id = ?
       AND (m.is_internal = 0 OR ? = 1)
     ORDER BY m.created_at ASC`,
    [issueId, isPlatform(viewer) ? 1 : 0],
  );
}

export async function postIssueMessage(
  issueId: string,
  viewer: BookingViewer,
  input: { content: string; visibility?: 'public' | 'internal' },
): Promise<unknown> {
  const issue = await loadIssue(dataSource, issueId);
  if (!(await canViewIssue(issue, viewer))) {
    throw sbmsError('Issue not found', 404, 'ISSUE_NOT_FOUND');
  }
  if (input.visibility === 'internal' && !isPlatform(viewer)) {
    throw sbmsError('Only support may post an internal note', 403, 'FORBIDDEN');
  }
  if (!input.content) throw sbmsError('content is required', 400, 'VALIDATION_FAILED');

  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO issue_messages (id, issue_id, sender_id, content, is_internal)
     VALUES (?, ?, ?, ?, ?)`,
    [id, issueId, viewer.id, input.content, input.visibility === 'internal' ? 1 : 0],
  );
  const rows = await dataSource.query(
    'SELECT id, sender_id, content, is_internal, created_at FROM issue_messages WHERE id = ?',
    [id],
  );

  if (input.visibility !== 'internal') {
    const preview = input.content.trim().slice(0, 120);
    if (isPlatform(viewer)) {
      if (issue.reporter_id !== viewer.id) {
        void notifyUsers([issue.reporter_id], {
          type: 'issue',
          titleEn: 'Support replied',
          titleAm: 'ድጋፍ መልስ ሰጥቷል',
          bodyEn: preview,
          bodyAm: preview,
          data: { issue_id: issueId, path: `/support/${issueId}` },
        }).catch(() => undefined);
      }
    } else {
      void notifyPlatformStaff({
        type: 'issue',
        titleEn: 'New support reply',
        titleAm: 'አዲስ የድጋፍ መልስ',
        bodyEn: preview,
        bodyAm: preview,
        data: { issue_id: issueId, path: `/issues/${issueId}` },
      }).catch(() => undefined);
      if (issue.assigned_to && issue.assigned_to !== viewer.id) {
        void notifyUsers([issue.assigned_to], {
          type: 'issue',
          titleEn: 'New support reply',
          titleAm: 'አዲስ የድጋፍ መልስ',
          bodyEn: preview,
          bodyAm: preview,
          data: { issue_id: issueId, path: `/issues/${issueId}` },
        }).catch(() => undefined);
      }
    }
  }

  return rows[0];
}

export async function updateIssueMessage(
  issueId: string,
  messageId: string,
  viewer: BookingViewer,
  content: string,
): Promise<unknown> {
  const issue = await loadIssue(dataSource, issueId);
  if (!(await canViewIssue(issue, viewer))) {
    throw sbmsError('Issue not found', 404, 'ISSUE_NOT_FOUND');
  }
  if (!content?.trim()) throw sbmsError('content is required', 400, 'VALIDATION_FAILED');

  const rows = await dataSource.query(
    'SELECT id, sender_id, is_internal FROM issue_messages WHERE id = ? AND issue_id = ? LIMIT 1',
    [messageId, issueId],
  );
  if (!rows.length) throw sbmsError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  const message = rows[0];
  if (message.sender_id !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  }

  await dataSource.query(
    'UPDATE issue_messages SET content = ? WHERE id = ?',
    [content.trim(), messageId],
  );
  const updated = await dataSource.query(
    `SELECT m.id, m.issue_id, m.sender_id, u.full_name AS sender_name, m.content,
            m.is_internal, m.created_at
     FROM issue_messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.id = ?`,
    [messageId],
  );
  return updated[0];
}

export async function deleteIssueMessage(
  issueId: string,
  messageId: string,
  viewer: BookingViewer,
): Promise<void> {
  const issue = await loadIssue(dataSource, issueId);
  if (!(await canViewIssue(issue, viewer))) {
    throw sbmsError('Issue not found', 404, 'ISSUE_NOT_FOUND');
  }

  const rows = await dataSource.query(
    'SELECT id, sender_id FROM issue_messages WHERE id = ? AND issue_id = ? LIMIT 1',
    [messageId, issueId],
  );
  if (!rows.length) throw sbmsError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  if (rows[0].sender_id !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  }

  await dataSource.query('DELETE FROM issue_messages WHERE id = ?', [messageId]);
}

export async function resolveIssue(
  issueId: string,
  viewer: BookingViewer,
  input: { outcome: string; note?: string; refundAmountMinor?: number },
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  const issue = await loadIssue(dataSource, issueId);
  if (!['resolved', 'refund', 'partial_refund', 'warning', 'suspension'].includes(input.outcome)) {
    throw sbmsError('Invalid outcome', 400, 'VALIDATION_FAILED');
  }
  if (
    ['refund', 'partial_refund'].includes(input.outcome) &&
    (!Number.isInteger(input.refundAmountMinor) || (input.refundAmountMinor ?? 0) <= 0)
  ) {
    throw sbmsError('A refund outcome requires refund_amount_minor', 400, 'VALIDATION_FAILED');
  }

  await dataSource.transaction(async (manager) => {
    await manager.query(
      `UPDATE issues SET status = 'resolved', updated_at = NOW(3) WHERE id = ?`,
      [issueId],
    );
    await manager.query(
      `INSERT INTO issue_messages (id, issue_id, sender_id, content, is_internal)
       VALUES (?, ?, ?, ?, 1)`,
      [
        uuidv4(),
        issueId,
        viewer.id,
        `Outcome: ${input.outcome}${input.note ? ` — ${input.note}` : ''}`,
      ],
    );
    await manager.query(
      `INSERT INTO activity_events
         (id, type, actor_id, actor_role, entity_type, entity_id, payload, occurred_at)
       VALUES (?, 'issue.resolved', ?, ?, 'issue', ?, ?, NOW(3))`,
      [
        uuidv4(),
        viewer.id,
        staffRole(viewer),
        issueId,
        JSON.stringify({
          outcome: input.outcome,
          refund_amount_minor: input.refundAmountMinor ?? null,
        }),
      ],
    );
  });

  void notifyUsers([issue.reporter_id], {
    type: 'issue',
    titleEn: 'Support issue resolved',
    titleAm: 'የድጋፍ ጉዳይ ተፈትቷል',
    bodyEn: `Your issue "${issue.title}" was resolved (${input.outcome}).`,
    bodyAm: `ጉዳይዎ "${issue.title}" ተፈትቷል (${input.outcome})።`,
    data: { issue_id: issueId, path: `/support/${issueId}` },
  }).catch(() => undefined);

  return getIssue(issueId, viewer);
}

export async function closeIssue(
  issueId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const issue = await loadIssue(dataSource, issueId);
  if (!isPlatform(viewer) && issue.reporter_id !== viewer.id) {
    throw sbmsError('Issue not found', 404, 'ISSUE_NOT_FOUND');
  }
  await dataSource.query(
    `UPDATE issues SET status = 'closed', updated_at = NOW(3) WHERE id = ?`,
    [issueId],
  );

  if (issue.reporter_id !== viewer.id) {
    void notifyUsers([issue.reporter_id], {
      type: 'issue',
      titleEn: 'Support issue closed',
      titleAm: 'የድጋፍ ጉዳይ ተዘግቷል',
      bodyEn: `Your issue "${issue.title}" was closed.`,
      bodyAm: `ጉዳይዎ "${issue.title}" ተዘግቷል።`,
      data: { issue_id: issueId, path: `/support/${issueId}` },
    }).catch(() => undefined);
  }

  return getIssue(issueId, viewer);
}

export async function reopenIssue(
  issueId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const issue = await loadIssue(dataSource, issueId);
  if (issue.reporter_id !== viewer.id) {
    throw sbmsError('Issue not found', 404, 'ISSUE_NOT_FOUND');
  }
  if (!['resolved', 'closed'].includes(issue.status)) {
    throw sbmsError('Only a resolved or closed issue can be reopened', 409, 'STATE_CONFLICT');
  }
  await dataSource.query(
    `UPDATE issues SET status = 'reopened', updated_at = NOW(3) WHERE id = ?`,
    [issueId],
  );

  void notifyPlatformStaff({
    type: 'issue',
    titleEn: 'Support issue reopened',
    titleAm: 'የድጋፍ ጉዳይ ተከፍቷል',
    bodyEn: `Issue "${issue.title}" was reopened by the reporter.`,
    bodyAm: `ጉዳይ "${issue.title}" በአቅራቢው ተከፍቷል።`,
    data: { issue_id: issueId, path: `/issues/${issueId}` },
  }).catch(() => undefined);

  return getIssue(issueId, viewer);
}

export async function getIssueSla(
  issueId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  const issue = await loadIssue(dataSource, issueId);
  const settings = await dataSource.query(
    `SELECT setting_key, value FROM platform_settings
     WHERE setting_key IN ('issue_sla_hours','issue_sla_reminder_pct')`,
  );
  const values: Record<string, string> = {};
  for (const row of settings) values[row.setting_key] = row.value;
  const reminderPct = Number(values.issue_sla_reminder_pct ?? 80);
  const dueAt = issue.due_at ? new Date(issue.due_at) : null;
  const createdAt = new Date(issue.created_at);
  const windowMs = dueAt ? dueAt.getTime() - createdAt.getTime() : 0;
  const elapsedMs = Date.now() - createdAt.getTime();
  const elapsedPct = windowMs > 0 ? Math.min(100, Math.round((elapsedMs / windowMs) * 100)) : 0;
  return {
    issue_id: issueId,
    status: issue.status,
    due_at: issue.due_at,
    elapsed_pct: elapsedPct,
    reminder_due: elapsedPct >= reminderPct,
    overdue: dueAt ? dueAt.getTime() < Date.now() && !['resolved', 'closed'].includes(issue.status) : false,
  };
}

export async function listKbArticles(
  query?: string,
  categoryId?: string,
): Promise<unknown[]> {
  const conditions = ['is_published = 1', 'deleted_at IS NULL'];
  const params: unknown[] = [];
  if (query) {
    conditions.push('(title_en LIKE ? OR content_en LIKE ?)');
    params.push(`%${query}%`, `%${query}%`);
  }
  if (categoryId) {
    conditions.push('category_id = ?');
    params.push(categoryId);
  }
  return dataSource.query(
    `SELECT id, category_id, title_en, title_am, slug, sort_order, updated_at
     FROM kb_articles WHERE ${conditions.join(' AND ')}
     ORDER BY sort_order, title_en`,
    params,
  );
}

export async function getKbArticle(slug: string): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT id, category_id, title_en, title_am, content_en, content_am, slug, updated_at
     FROM kb_articles WHERE slug = ? AND is_published = 1 AND deleted_at IS NULL LIMIT 1`,
    [slug],
  );
  if (!rows.length) throw sbmsError('Article not found', 404, 'ARTICLE_NOT_FOUND');
  return rows[0];
}

export async function listMyReviews(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT id, booking_id, reviewee_id, rating, comment, is_published, created_at
     FROM reviews WHERE reviewer_id = ? ORDER BY created_at DESC`,
    [viewer.id],
  );
}

/**
 * Reviews written about the signed-in user (the counterparty's feedback).
 * Providers use this to see client ratings next to their work portfolio.
 */
export async function listReceivedReviews(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT r.id, r.booking_id, r.reviewer_id, r.rating, r.comment,
            r.is_published, r.created_at,
            COALESCE(NULLIF(u.full_name, ''), 'Client') AS reviewer_name,
            s.title AS service_title
       FROM reviews r
       JOIN users u ON u.id = r.reviewer_id
       LEFT JOIN bookings b ON b.id = r.booking_id
       LEFT JOIN services s ON s.id = b.service_id
      WHERE r.reviewee_id = ? AND r.is_published = 1
      ORDER BY r.created_at DESC
      LIMIT 100`,
    [viewer.id],
  );
}

export async function reportReview(
  reviewId: string,
  viewer: BookingViewer,
  input: { reason: string; details?: string },
): Promise<unknown> {
  const rows = await dataSource.query('SELECT id FROM reviews WHERE id = ? LIMIT 1', [reviewId]);
  if (!rows.length) throw sbmsError('Review not found', 404, 'REVIEW_NOT_FOUND');
  if (!input.reason) throw sbmsError('reason is required', 400, 'VALIDATION_FAILED');
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details)
     VALUES (?, ?, 'review', ?, ?, ?)`,
    [id, viewer.id, reviewId, input.reason, input.details ?? null],
  );
  const created = await dataSource.query('SELECT * FROM reports WHERE id = ?', [id]);
  return created[0];
}

export async function listAvailableSurveys(viewer: BookingViewer): Promise<unknown[]> {
  const rows = await dataSource.query(
    `SELECT s.id, s.booking_id, s.type, s.status, s.title, s.created_at
     FROM surveys s
     WHERE s.status IN ('pending','active')
       AND NOT EXISTS (
         SELECT 1 FROM survey_responses sr
         WHERE sr.survey_id = s.id AND sr.respondent_id = ?
       )
     ORDER BY s.created_at DESC`,
    [viewer.id],
  );
  return rows;
}

export async function listMySurveys(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT s.id, s.booking_id, s.type, s.status, s.title, s.created_at,
            sr.id AS response_id, sr.completed_at
     FROM surveys s
     LEFT JOIN survey_responses sr ON sr.survey_id = s.id AND sr.respondent_id = ?
     WHERE s.status IN ('pending','active','completed','closed')
     ORDER BY s.created_at DESC`,
    [viewer.id],
  );
}

export async function submitSurveyResponse(
  surveyId: string,
  viewer: BookingViewer,
  answers: Array<{ questionId: string; text?: string; rating?: number }>,
): Promise<unknown> {
  const surveys = await dataSource.query(
    'SELECT id, type, status FROM surveys WHERE id = ? LIMIT 1',
    [surveyId],
  );
  if (!surveys.length) throw sbmsError('Survey not found', 404, 'SURVEY_NOT_FOUND');
  const survey = surveys[0];
  if (!['pending', 'active'].includes(survey.status)) {
    throw sbmsError('Survey is not accepting responses', 409, 'STATE_CONFLICT');
  }
  const existing = await dataSource.query(
    'SELECT id FROM survey_responses WHERE survey_id = ? AND respondent_id = ? LIMIT 1',
    [surveyId, viewer.id],
  );
  if (existing.length) {
    throw sbmsError('You have already answered this survey', 409, 'STATE_CONFLICT');
  }

  const questions = await dataSource.query(
    'SELECT id, input_type FROM survey_questions WHERE survey_type = ? AND is_active = 1',
    [survey.type],
  );
  const byId = new Map<string, Record<string, any>>(
    questions.map((q: Record<string, any>) => [q.id, q]),
  );
  if (!answers.length) throw sbmsError('answers are required', 400, 'VALIDATION_FAILED');

  return dataSource.transaction(async (manager) => {
    const responseId = uuidv4();
    await manager.query(
      `INSERT INTO survey_responses (id, survey_id, respondent_id, completed_at)
       VALUES (?, ?, ?, NOW(3))`,
      [responseId, surveyId, viewer.id],
    );
    for (const answer of answers) {
      const question = byId.get(answer.questionId);
      if (!question) {
        throw sbmsError('Question does not belong to this survey', 400, 'VALIDATION_FAILED');
      }
      if (question.input_type === 'rating') {
        if (!Number.isInteger(answer.rating) || (answer.rating ?? 0) < 1 || (answer.rating ?? 0) > 5) {
          throw sbmsError('Rating answers must be between 1 and 5', 400, 'VALIDATION_FAILED');
        }
      }
      await manager.query(
        `INSERT INTO survey_answers (id, response_id, question_id, answer_text, answer_rating)
         VALUES (?, ?, ?, ?, ?)`,
        [uuidv4(), responseId, answer.questionId, answer.text ?? null, answer.rating ?? null],
      );
    }
    return { id: responseId, survey_id: surveyId, completed_at: new Date() };
  });
}

export async function createSurvey(
  viewer: BookingViewer,
  input: { title: string; triggerType?: string },
): Promise<unknown> {
  if (!input.title) throw sbmsError('title is required', 400, 'VALIDATION_FAILED');
  const id = uuidv4();
  const type = `custom:${id}`;
  await dataSource.query(
    `INSERT INTO surveys (id, created_by, title, type, status)
     VALUES (?, ?, ?, ?, 'draft')`,
    [id, viewer.id, input.title, type],
  );
  return getSurvey(id, viewer);
}

async function loadSurvey(manager: QueryManager, surveyId: string): Promise<Record<string, any>> {
  const rows = await manager.query('SELECT * FROM surveys WHERE id = ? LIMIT 1', [surveyId]);
  if (!rows.length) throw sbmsError('Survey not found', 404, 'SURVEY_NOT_FOUND');
  return rows[0];
}

export async function getSurvey(surveyId: string, viewer: BookingViewer): Promise<unknown> {
  const survey = await loadSurvey(dataSource, surveyId);
  const isOwner = survey.created_by === viewer.id || isPlatform(viewer);
  const questions = await dataSource.query(
    `SELECT id, survey_type, question_en, question_am, input_type, options_json, sort_order, is_active
     FROM survey_questions WHERE survey_type = ? ORDER BY sort_order`,
    [survey.type],
  );
  return { ...survey, questions, is_owner: isOwner };
}

export async function updateSurvey(
  surveyId: string,
  viewer: BookingViewer,
  input: { title?: string; status?: string },
): Promise<unknown> {
  const survey = await loadSurvey(dataSource, surveyId);
  if (survey.created_by !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Survey not found', 404, 'SURVEY_NOT_FOUND');
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.title !== undefined) { fields.push('title = ?'); values.push(input.title); }
  if (input.status !== undefined) {
    if (!['draft', 'active', 'closed'].includes(input.status)) {
      throw sbmsError('Invalid survey status', 400, 'VALIDATION_FAILED');
    }
    fields.push('status = ?');
    values.push(input.status);
  }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(surveyId);
  await dataSource.query(
    `UPDATE surveys SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`,
    values,
  );
  return getSurvey(surveyId, viewer);
}

export async function addSurveyQuestion(
  surveyId: string,
  viewer: BookingViewer,
  input: {
    prompt: string;
    inputType?: string;
    options?: unknown;
    sortOrder?: number;
  },
): Promise<unknown> {
  const survey = await loadSurvey(dataSource, surveyId);
  if (survey.created_by !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Survey not found', 404, 'SURVEY_NOT_FOUND');
  }
  if (survey.status !== 'draft') {
    throw sbmsError('Questions can only be added while the survey is a draft', 409, 'STATE_CONFLICT');
  }
  const inputType = input.inputType ?? 'rating';
  if (!['rating', 'text', 'select'].includes(inputType)) {
    throw sbmsError('Invalid question input type', 400, 'VALIDATION_FAILED');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO survey_questions
       (id, survey_type, question_en, input_type, options_json, sort_order)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      survey.type,
      input.prompt,
      inputType,
      input.options ? JSON.stringify(input.options) : null,
      input.sortOrder ?? 0,
    ],
  );
  const rows = await dataSource.query('SELECT * FROM survey_questions WHERE id = ?', [id]);
  return rows[0];
}

async function loadQuestion(
  surveyId: string,
  questionId: string,
  viewer: BookingViewer,
): Promise<{ survey: Record<string, any>; question: Record<string, any> }> {
  const survey = await loadSurvey(dataSource, surveyId);
  if (survey.created_by !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Survey not found', 404, 'SURVEY_NOT_FOUND');
  }
  const rows = await dataSource.query(
    'SELECT * FROM survey_questions WHERE id = ? AND survey_type = ? LIMIT 1',
    [questionId, survey.type],
  );
  if (!rows.length) throw sbmsError('Question not found', 404, 'QUESTION_NOT_FOUND');
  return { survey, question: rows[0] };
}

export async function updateSurveyQuestion(
  surveyId: string,
  questionId: string,
  viewer: BookingViewer,
  input: { prompt?: string; inputType?: string; options?: unknown; sortOrder?: number },
): Promise<unknown> {
  const { survey } = await loadQuestion(surveyId, questionId, viewer);
  const responses = await dataSource.query(
    'SELECT COUNT(*) AS count FROM survey_responses WHERE survey_id = ?',
    [surveyId],
  );
  if (survey.status !== 'draft' && Number(responses[0]?.count ?? 0) > 0) {
    throw sbmsError('Questions cannot change after responses exist', 409, 'STATE_CONFLICT');
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.prompt !== undefined) { fields.push('question_en = ?'); values.push(input.prompt); }
  if (input.inputType !== undefined) {
    if (!['rating', 'text', 'select'].includes(input.inputType)) {
      throw sbmsError('Invalid question input type', 400, 'VALIDATION_FAILED');
    }
    fields.push('input_type = ?');
    values.push(input.inputType);
  }
  if (input.options !== undefined) {
    fields.push('options_json = ?');
    values.push(input.options === null ? null : JSON.stringify(input.options));
  }
  if (input.sortOrder !== undefined) { fields.push('sort_order = ?'); values.push(input.sortOrder); }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(questionId);
  await dataSource.query(
    `UPDATE survey_questions SET ${fields.join(', ')} WHERE id = ?`,
    values,
  );
  const rows = await dataSource.query('SELECT * FROM survey_questions WHERE id = ?', [questionId]);
  return rows[0];
}

export async function deleteSurveyQuestion(
  surveyId: string,
  questionId: string,
  viewer: BookingViewer,
): Promise<void> {
  const { survey } = await loadQuestion(surveyId, questionId, viewer);
  if (survey.status !== 'draft') {
    throw sbmsError('Questions can only be removed while the survey is a draft', 409, 'STATE_CONFLICT');
  }
  await dataSource.query('DELETE FROM survey_questions WHERE id = ?', [questionId]);
}

export async function getSurveyResults(
  surveyId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const survey = await loadSurvey(dataSource, surveyId);
  if (survey.created_by !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Survey not found', 404, 'SURVEY_NOT_FOUND');
  }
  const rows = await dataSource.query(
    `SELECT q.id AS question_id, q.question_en, q.input_type,
            COUNT(a.id) AS answers,
            AVG(a.answer_rating) AS average_rating
     FROM survey_questions q
     LEFT JOIN survey_answers a ON a.question_id = q.id
     LEFT JOIN survey_responses r ON r.id = a.response_id AND r.survey_id = ?
     WHERE q.survey_type = ?
     GROUP BY q.id, q.question_en, q.input_type
     ORDER BY q.sort_order`,
    [surveyId, survey.type],
  );
  const responseCount = await dataSource.query(
    'SELECT COUNT(*) AS count FROM survey_responses WHERE survey_id = ?',
    [surveyId],
  );
  return {
    survey_id: surveyId,
    responses: Number(responseCount[0]?.count ?? 0),
    questions: rows.map((row: Record<string, any>) => ({
      question_id: row.question_id,
      prompt: row.question_en,
      input_type: row.input_type,
      answers: Number(row.answers ?? 0),
      average_rating: row.average_rating === null ? null : Number(row.average_rating),
    })),
  };
}
