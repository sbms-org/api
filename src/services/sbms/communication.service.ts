/**
 * src/services/sbms/communication.service.ts
 *
 * Conversations, messages, contact sharing, notifications and devices
 * (FR 64-66, 82).
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';
import { BookingViewer } from './bookings.service';
import { createNotification, notifyUsers, unreadNotificationCount } from './notifications.service';
import { emitToConversation } from '../../socket/io';

interface QueryManager {
  query(sql: string, params?: unknown[]): Promise<any>;
}

const PLATFORM_ROLES = new Set(['support_agent', 'administrator']);

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => PLATFORM_ROLES.has(role));
}

async function isParticipant(
  manager: QueryManager,
  conversationId: string,
  userId: string,
): Promise<boolean> {
  const rows = await manager.query(
    'SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ? LIMIT 1',
    [conversationId, userId],
  );
  return rows.length > 0;
}

/** Participants used to fan a realtime event out to every personal room. */
export async function conversationParticipantIds(
  conversationId: string,
): Promise<string[]> {
  const rows = await dataSource.query(
    'SELECT user_id FROM conversation_participants WHERE conversation_id = ?',
    [conversationId],
  );
  return rows.map((row: { user_id: string }) => row.user_id);
}

async function bookingParticipants(bookingId: string): Promise<string[]> {
  const rows = await dataSource.query(
    `SELECT client_id, provider_user_id, assigned_staff_id, broker_id
     FROM bookings WHERE id = ? LIMIT 1`,
    [bookingId],
  );
  if (!rows.length) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  const row = rows[0];
  return [
    row.client_id,
    row.provider_user_id,
    row.assigned_staff_id,
    row.broker_id,
  ].filter(Boolean) as string[];
}

export async function listConversations(viewer: BookingViewer): Promise<unknown[]> {
  const rows = await dataSource.query(
    `SELECT c.id, c.booking_id, c.type, c.created_at,
            cp.last_read_at, cp.muted_until,
            (SELECT COUNT(*) FROM messages m
              WHERE m.conversation_id = c.id AND m.is_deleted = 0
                AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
                AND m.sender_id <> ?) AS unread_count,
            (SELECT m.id FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0
              ORDER BY m.created_at DESC LIMIT 1) AS last_message_id,
            (SELECT m.content FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0
              ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview,
            (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0
              ORDER BY m.created_at DESC LIMIT 1) AS last_message_at
     FROM conversations c
     JOIN conversation_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
     ORDER BY COALESCE(last_message_at, c.created_at) DESC`,
    [viewer.id, viewer.id],
  );

  const ids = rows.map((row: { id: string }) => row.id);
  const participants = ids.length
    ? await dataSource.query(
        `SELECT cp.conversation_id, cp.user_id, cp.last_read_at, cp.muted_until,
                u.full_name, u.avatar_url
         FROM conversation_participants cp
         JOIN users u ON u.id = cp.user_id
         WHERE cp.conversation_id IN (${ids.map(() => '?').join(', ')})`,
        ids,
      )
    : [];
  const byConversation = new Map<string, Array<Record<string, unknown>>>();
  for (const participant of participants) {
    const list = byConversation.get(participant.conversation_id) ?? [];
    list.push(participant);
    byConversation.set(participant.conversation_id, list);
  }

  return rows.map((row: Record<string, any>) => ({
    ...row,
    unread_count: Number(row.unread_count ?? 0),
    participants: byConversation.get(row.id) ?? [],
  }));
}

export async function createConversation(
  viewer: BookingViewer,
  input: { contextType: string; contextId: string },
): Promise<unknown> {
  if (!['booking', 'support', 'broadcast'].includes(input.contextType)) {
    throw sbmsError('Invalid conversation context', 400, 'VALIDATION_FAILED');
  }
  if (input.contextType === 'booking') {
    const participants = await bookingParticipants(input.contextId);
    if (!participants.includes(viewer.id) && !isPlatform(viewer)) {
      throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    }
    const existing = await dataSource.query(
      'SELECT id FROM conversations WHERE booking_id = ? LIMIT 1',
      [input.contextId],
    );
    if (existing.length) return getConversation(existing[0].id, viewer);

    const id = uuidv4();
    await dataSource.transaction(async (manager) => {
      await manager.query(
        `INSERT INTO conversations (id, booking_id, type) VALUES (?, ?, 'booking')`,
        [id, input.contextId],
      );
      for (const userId of participants) {
        await manager.query(
          `INSERT IGNORE INTO conversation_participants (conversation_id, user_id)
           VALUES (?, ?)`,
          [id, userId],
        );
      }
    });
    // Read after commit: getConversation uses the shared pool, so reading
    // inside the transaction would not see the uncommitted conversation row.
    return getConversation(id, viewer);
  }

  if (!isPlatform(viewer)) {
    throw sbmsError('Only support may open this conversation type', 403, 'FORBIDDEN');
  }
  const id = uuidv4();
  await dataSource.transaction(async (manager) => {
    await manager.query(
      `INSERT INTO conversations (id, booking_id, type) VALUES (?, NULL, ?)`,
      [id, input.contextType],
    );
    await manager.query(
      `INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`,
      [id, viewer.id],
    );
  });
  return getConversation(id, viewer);
}

export async function getConversation(
  conversationId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT c.id, c.booking_id, c.type, c.created_at FROM conversations c WHERE c.id = ? LIMIT 1`,
    [conversationId],
  );
  if (!rows.length) throw sbmsError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  if (!(await isParticipant(dataSource, conversationId, viewer.id)) && !isPlatform(viewer)) {
    throw sbmsError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  }
  const participants = await dataSource.query(
    `SELECT cp.user_id, cp.joined_at, cp.last_read_at, cp.muted_until, u.full_name, u.avatar_url
     FROM conversation_participants cp JOIN users u ON u.id = cp.user_id
     WHERE cp.conversation_id = ?`,
    [conversationId],
  );
  return { ...rows[0], participants };
}

async function messageBoundary(messageId: string): Promise<Date> {
  const rows = await dataSource.query(
    'SELECT created_at FROM messages WHERE id = ? LIMIT 1',
    [messageId],
  );
  if (!rows.length) throw sbmsError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  return new Date(rows[0].created_at);
}

export async function listMessages(
  conversationId: string,
  viewer: BookingViewer,
  filters: { beforeId?: string; afterId?: string; limit?: number },
): Promise<unknown> {
  await getConversation(conversationId, viewer);
  const conditions = ['conversation_id = ?', 'is_deleted = 0'];
  const params: unknown[] = [conversationId];
  if (filters.beforeId) {
    conditions.push('created_at < ?');
    params.push(await messageBoundary(filters.beforeId));
  }
  if (filters.afterId) {
    conditions.push('created_at > ?');
    params.push(await messageBoundary(filters.afterId));
  }
  const limit = Math.min(Math.max(filters.limit ?? 30, 1), 100);
  const rows = await dataSource.query(
    `SELECT id, conversation_id, sender_id, content, media_url, media_type, edited_at, created_at
     FROM messages WHERE ${conditions.join(' AND ')}
     ORDER BY created_at DESC, id DESC LIMIT ?`,
    [...params, limit + 1],
  );
  const page = rows.slice(0, limit);
  return {
    items: page.reverse(),
    has_more: rows.length > limit,
    next_before_id: rows.length > limit ? page[0].id : null,
  };
}

export async function postMessage(
  conversationId: string,
  viewer: BookingViewer,
  input: {
    content?: string;
    mediaUrl?: string;
    mediaType?: string;
    clientId?: string;
  },
): Promise<unknown> {
  await getConversation(conversationId, viewer);
  if (!input.content && !input.mediaUrl) {
    throw sbmsError('A message needs content or media', 400, 'VALIDATION_FAILED');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO messages (id, conversation_id, sender_id, content, media_url, media_type)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, conversationId, viewer.id, input.content ?? null, input.mediaUrl ?? null, input.mediaType ?? null],
  );
  await dataSource.query(
    `UPDATE conversation_participants SET last_read_at = NOW(3)
     WHERE conversation_id = ? AND user_id = ?`,
    [conversationId, viewer.id],
  );
  const rows = await dataSource.query(
    `SELECT id, conversation_id, sender_id, content, media_url, media_type, edited_at, created_at
     FROM messages WHERE id = ?`,
    [id],
  );
  const message = rows[0];

  void notifyConversation(conversationId, viewer.id, input.content);

  emitToConversation(
    conversationId,
    await conversationParticipantIds(conversationId),
    'message:new',
    { ...message, ...(input.clientId ? { client_id: input.clientId } : {}) },
  );

  return { ...message, ...(input.clientId ? { client_id: input.clientId } : {}) };
}

/** Edit the text of a message. Only the sender may change it. */
export async function editMessage(
  conversationId: string,
  messageId: string,
  viewer: BookingViewer,
  content: string,
): Promise<unknown> {
  await getConversation(conversationId, viewer);
  const trimmed = content.trim();
  if (!trimmed) {
    throw sbmsError('content is required', 400, 'VALIDATION_FAILED');
  }
  if (trimmed.length > 4000) {
    throw sbmsError('content is too long', 400, 'VALIDATION_FAILED');
  }

  const rows = await dataSource.query(
    `SELECT id, sender_id, is_deleted FROM messages
     WHERE id = ? AND conversation_id = ? LIMIT 1`,
    [messageId, conversationId],
  );
  if (!rows.length) {
    throw sbmsError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  }
  if (rows[0].sender_id !== viewer.id) {
    throw sbmsError('Only the sender can edit a message', 403, 'FORBIDDEN');
  }
  if (Number(rows[0].is_deleted) === 1) {
    throw sbmsError('Message was deleted', 409, 'MESSAGE_DELETED');
  }

  await dataSource.query(
    'UPDATE messages SET content = ?, edited_at = NOW(3) WHERE id = ?',
    [trimmed, messageId],
  );
  const updated = await dataSource.query(
    `SELECT id, conversation_id, sender_id, content, media_url, media_type, edited_at, created_at
     FROM messages WHERE id = ?`,
    [messageId],
  );

  emitToConversation(
    conversationId,
    await conversationParticipantIds(conversationId),
    'message:updated',
    updated[0],
  );

  return updated[0];
}

/** Soft-delete a message. The sender or platform staff may do this. */
export async function deleteMessage(
  conversationId: string,
  messageId: string,
  viewer: BookingViewer,
): Promise<{ id: string; conversation_id: string; deleted: boolean }> {
  await getConversation(conversationId, viewer);
  const rows = await dataSource.query(
    `SELECT id, sender_id, is_deleted FROM messages
     WHERE id = ? AND conversation_id = ? LIMIT 1`,
    [messageId, conversationId],
  );
  if (!rows.length) {
    throw sbmsError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  }
  if (rows[0].sender_id !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('You cannot delete this message', 403, 'FORBIDDEN');
  }

  await dataSource.query(
    'UPDATE messages SET is_deleted = 1, content = NULL, media_url = NULL WHERE id = ?',
    [messageId],
  );

  const payload = {
    id: messageId,
    conversation_id: conversationId,
    deleted: true,
  };
  emitToConversation(
    conversationId,
    await conversationParticipantIds(conversationId),
    'message:deleted',
    payload,
  );

  return payload;
}

/**
 * Notify the other participants of a conversation. Muted participants are
 * filtered out here, so a muted chat stays quiet in both the inbox and push.
 */
async function notifyConversation(
  conversationId: string,
  senderId: string,
  content?: string,
): Promise<void> {
  try {
    const context = await dataSource.query(
      'SELECT booking_id, type FROM conversations WHERE id = ? LIMIT 1',
      [conversationId],
    );
    const participants = await dataSource.query(
      `SELECT cp.user_id, cp.muted_until
       FROM conversation_participants cp
       WHERE cp.conversation_id = ? AND cp.user_id <> ?
         AND (cp.muted_until IS NULL OR cp.muted_until <= NOW(3))`,
      [conversationId, senderId],
    );
    const sender = await dataSource.query(
      'SELECT full_name FROM users WHERE id = ? LIMIT 1',
      [senderId],
    );
    const senderName = sender[0]?.full_name ?? 'Someone';
    const bookingId = context[0]?.booking_id ?? null;
    const preview = (content ?? '').trim().slice(0, 120);

    await notifyUsers(
      participants.map((row: { user_id: string }) => row.user_id),
      {
        type: 'message',
        titleEn: `New message from ${senderName}`,
        titleAm: `ከ${senderName} አዲስ መልእክት`,
        bodyEn: preview || 'You received a new message.',
        bodyAm: preview || 'አዲስ መልእክት ደርሶዎታል።',
        data: {
          conversation_id: conversationId,
          ...(bookingId ? { booking_id: bookingId, path: `/bookings/${bookingId}` } : {}),
        },
      },
    );
  } catch (error) {
    // Messaging must still succeed if notification storage fails.
    console.warn('Message notification failed', error);
  }
}

export async function markRead(
  conversationId: string,
  viewer: BookingViewer,
  lastReadMessageId?: string,
): Promise<unknown> {
  await getConversation(conversationId, viewer);
  let lastReadAt: Date;
  if (lastReadMessageId) {
    const rows = await dataSource.query(
      'SELECT created_at FROM messages WHERE id = ? AND conversation_id = ? LIMIT 1',
      [lastReadMessageId, conversationId],
    );
    if (!rows.length) throw sbmsError('Message not found', 404, 'MESSAGE_NOT_FOUND');
    lastReadAt = new Date(rows[0].created_at);
    await dataSource.query(
      `UPDATE conversation_participants SET last_read_at = ?
       WHERE conversation_id = ? AND user_id = ?`,
      [lastReadAt, conversationId, viewer.id],
    );
  } else {
    lastReadAt = new Date();
    await dataSource.query(
      `UPDATE conversation_participants SET last_read_at = NOW(3)
       WHERE conversation_id = ? AND user_id = ?`,
      [conversationId, viewer.id],
    );
  }

  emitToConversation(
    conversationId,
    await conversationParticipantIds(conversationId),
    'conversation:read',
    {
      conversation_id: conversationId,
      user_id: viewer.id,
      last_read_at: lastReadAt.toISOString(),
    },
  );

  return getConversation(conversationId, viewer);
}

export async function muteConversation(
  conversationId: string,
  viewer: BookingViewer,
  mutedUntil: string | null,
): Promise<unknown> {
  await getConversation(conversationId, viewer);
  await dataSource.query(
    `UPDATE conversation_participants SET muted_until = ?
     WHERE conversation_id = ? AND user_id = ?`,
    [mutedUntil ? new Date(mutedUntil) : null, conversationId, viewer.id],
  );
  return getConversation(conversationId, viewer);
}

async function loadBookingParty(bookingId: string): Promise<Record<string, any>> {
  const rows = await dataSource.query(
    `SELECT id, client_id, provider_user_id, assigned_staff_id, broker_id
     FROM bookings WHERE id = ? LIMIT 1`,
    [bookingId],
  );
  if (!rows.length) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  return rows[0];
}

export async function createContactShareRequest(
  bookingId: string,
  viewer: BookingViewer,
  recipientId: string,
): Promise<unknown> {
  const booking = await loadBookingParty(bookingId);
  const parties = [booking.client_id, booking.provider_user_id, booking.assigned_staff_id, booking.broker_id]
    .filter(Boolean);
  if (!parties.includes(viewer.id)) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  if (!parties.includes(recipientId) || recipientId === viewer.id) {
    throw sbmsError('Recipient must be the other booking party', 400, 'VALIDATION_FAILED');
  }

  const existing = await dataSource.query(
    `SELECT * FROM contact_share_consents
     WHERE booking_id = ? AND sharer_id = ? AND recipient_id = ? LIMIT 1`,
    [bookingId, viewer.id, recipientId],
  );
  if (existing.length) return existing[0];

  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO contact_share_consents (id, booking_id, sharer_id, recipient_id, status)
     VALUES (?, ?, ?, ?, 'pending')`,
    [id, bookingId, viewer.id, recipientId],
  );
  const rows = await dataSource.query('SELECT * FROM contact_share_consents WHERE id = ?', [id]);

  void createNotification({
    userId: recipientId,
    type: 'consent',
    titleEn: 'Contact share request',
    titleAm: 'የመገኛ መረጃ ማጋራት ጥያቄ',
    bodyEn: 'The other booking party asked to share contact details.',
    bodyAm: 'ሌላው የቦታ ማስያዝ ወገን የመገኛ መረጃ ለማጋራት ጠይቋል።',
    data: { booking_id: bookingId, request_id: id, path: '/consents' },
  }).catch(() => undefined);

  return rows[0];
}

async function loadContactShare(requestId: string): Promise<Record<string, any>> {
  const rows = await dataSource.query(
    'SELECT * FROM contact_share_consents WHERE id = ? LIMIT 1',
    [requestId],
  );
  if (!rows.length) throw sbmsError('Contact share request not found', 404, 'SHARE_NOT_FOUND');
  return rows[0];
}

export async function decideContactShare(
  requestId: string,
  viewer: BookingViewer,
  action: 'grant' | 'decline' | 'revoke',
): Promise<unknown> {
  const request = await loadContactShare(requestId);
  if (action === 'revoke') {
    if (![request.sharer_id, request.recipient_id].includes(viewer.id)) {
      throw sbmsError('Contact share request not found', 404, 'SHARE_NOT_FOUND');
    }
  } else if (request.recipient_id !== viewer.id) {
    throw sbmsError('Contact share request not found', 404, 'SHARE_NOT_FOUND');
  }

  const status = action === 'grant' ? 'granted' : action === 'decline' ? 'denied' : 'revoked';
  await dataSource.query(
    `UPDATE contact_share_consents SET status = ?, decided_at = NOW(3) WHERE id = ?`,
    [status, requestId],
  );
  const updated = await loadContactShare(requestId);
  if (status === 'granted') {
    const users = await dataSource.query(
      `SELECT id, full_name, phone FROM users WHERE id IN (?, ?)`,
      [request.sharer_id, request.recipient_id],
    );
    const otherParty =
      viewer.id === request.recipient_id ? request.sharer_id : request.recipient_id;
    void createNotification({
      userId: otherParty,
      type: 'consent',
      titleEn: status === 'granted' ? 'Contact request accepted' : 'Contact request declined',
      titleAm: status === 'granted' ? 'የመገኛ መረጃ ጥያቄ ተቀባይነት አግኝቷል' : 'የመገኛ መረጃ ጥያቄ ውድቅ ተደርጓል',
      bodyEn:
        status === 'granted'
          ? 'The other booking party shared their contact details.'
          : 'The other booking party declined to share contact details.',
      bodyAm:
        status === 'granted'
          ? 'ሌላው የቦታ ማስያዝ ወገን የመገኛ መረጃውን አጋርቷል።'
          : 'ሌላው የቦታ ማስያዝ ወገን የመገኛ መረጃ ለማጋራት ፈቃደኛ አልሆነም።',
      data: { request_id: requestId, booking_id: request.booking_id, path: '/consents' },
    }).catch(() => undefined);
    return { ...updated, contacts: users };
  }
  if (status === 'revoked') {
    const otherParty =
      viewer.id === request.sharer_id ? request.recipient_id : request.sharer_id;
    void createNotification({
      userId: otherParty,
      type: 'consent',
      titleEn: 'Contact sharing revoked',
      titleAm: 'የመገኛ መረጃ ማጋራት ተሰርዟል',
      bodyEn: 'Shared contact details are no longer available.',
      bodyAm: 'የተጋራው የመገኛ መረጃ ከእንግዲህ አይገኝም።',
      data: { request_id: requestId, booking_id: request.booking_id, path: '/consents' },
    }).catch(() => undefined);
  }
  if (status === 'denied') {
    void createNotification({
      userId: request.sharer_id,
      type: 'consent',
      titleEn: 'Contact request declined',
      titleAm: 'የመገኛ መረጃ ጥያቄ ውድቅ ተደርጓል',
      bodyEn: 'The other booking party declined to share contact details.',
      bodyAm: 'ሌላው የቦታ ማስያዝ ወገን የመገኛ መረጃ ለማጋራት ፈቃደኛ አልሆነም።',
      data: { request_id: requestId, booking_id: request.booking_id, path: '/consents' },
    }).catch(() => undefined);
  }
  return updated;
}

export async function listNotifications(
  viewer: BookingViewer,
  filters: { unread?: boolean; channel?: string; type?: string; limit?: number; cursor?: string },
): Promise<unknown> {
  const conditions = ['user_id = ?'];
  const params: unknown[] = [viewer.id];
  if (filters.unread) conditions.push('is_read = 0');
  if (filters.channel) { conditions.push('channel = ?'); params.push(filters.channel); }
  if (filters.type) { conditions.push('type = ?'); params.push(filters.type); }
  if (filters.cursor) { conditions.push('created_at < ?'); params.push(new Date(filters.cursor)); }
  const limit = Math.min(Math.max(filters.limit ?? 30, 1), 100);
  const rows = await dataSource.query(
    `SELECT id, type, title_en, title_am, body_en, body_am, data, is_read, channel, read_at, created_at
     FROM notifications WHERE ${conditions.join(' AND ')}
     ORDER BY created_at DESC LIMIT ?`,
    [...params, limit + 1],
  );
  const page = rows.slice(0, limit).map((row: Record<string, unknown>) => {
    if (typeof row.data !== 'string') return row;
    try {
      return { ...row, data: JSON.parse(row.data) };
    } catch {
      return { ...row, data: null };
    }
  });
  return {
    items: page,
    next_cursor: rows.length > limit ? page[page.length - 1].created_at : null,
  };
}

export async function markNotificationRead(
  notificationId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT id FROM notifications WHERE id = ? AND user_id = ? LIMIT 1',
    [notificationId, viewer.id],
  );
  if (!rows.length) throw sbmsError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  await dataSource.query(
    `UPDATE notifications SET is_read = 1, read_at = NOW(3) WHERE id = ?`,
    [notificationId],
  );
  const updated = await dataSource.query('SELECT * FROM notifications WHERE id = ?', [notificationId]);
  return updated[0];
}

export async function getUnreadNotificationCount(
  viewer: BookingViewer,
): Promise<{ count: number }> {
  return { count: await unreadNotificationCount(viewer.id) };
}

export async function markAllNotificationsRead(viewer: BookingViewer): Promise<unknown> {
  const result = await dataSource.query(
    `UPDATE notifications SET is_read = 1, read_at = NOW(3)
     WHERE user_id = ? AND is_read = 0`,
    [viewer.id],
  );
  return { updated: Number(result?.affectedRows ?? 0) };
}

export async function getNotificationPreferences(viewer: BookingViewer): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT * FROM notification_preferences WHERE user_id = ? LIMIT 1',
    [viewer.id],
  );
  if (rows.length) return rows[0];
  return {
    user_id: viewer.id,
    push_enabled: 1,
    sms_enabled: 1,
    email_enabled: 1,
    booking_updates: 1,
    marketing: 0,
    quiet_hours: null,
  };
}

export async function replaceNotificationPreferences(
  viewer: BookingViewer,
  input: {
    pushEnabled?: boolean;
    smsEnabled?: boolean;
    emailEnabled?: boolean;
    bookingUpdates?: boolean;
    marketing?: boolean;
    quietHours?: unknown;
  },
): Promise<unknown> {
  await dataSource.query(
    `INSERT INTO notification_preferences
       (user_id, push_enabled, sms_enabled, email_enabled, booking_updates, marketing, quiet_hours)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       push_enabled = VALUES(push_enabled),
       sms_enabled = VALUES(sms_enabled),
       email_enabled = VALUES(email_enabled),
       booking_updates = VALUES(booking_updates),
       marketing = VALUES(marketing),
       quiet_hours = VALUES(quiet_hours)`,
    [
      viewer.id,
      input.pushEnabled === false ? 0 : 1,
      input.smsEnabled === false ? 0 : 1,
      input.emailEnabled === false ? 0 : 1,
      input.bookingUpdates === false ? 0 : 1,
      input.marketing ? 1 : 0,
      input.quietHours === undefined || input.quietHours === null
        ? null
        : JSON.stringify(input.quietHours),
    ],
  );
  return getNotificationPreferences(viewer);
}

export async function registerDevice(
  viewer: BookingViewer,
  input: { pushToken: string; platform?: string; deviceFingerprint?: string; appVersion?: string },
): Promise<unknown> {
  if (!input.pushToken) throw sbmsError('push_token is required', 400, 'VALIDATION_FAILED');
  const platform = input.platform ?? 'android';
  if (!['android', 'ios', 'web', 'admin', 'api'].includes(platform)) {
    throw sbmsError('Invalid platform', 400, 'VALIDATION_FAILED');
  }
  const existing = await dataSource.query(
    'SELECT id FROM user_devices WHERE push_token = ? LIMIT 1',
    [input.pushToken],
  );
  if (existing.length) {
    await dataSource.query(
      `UPDATE user_devices
       SET user_id = ?, platform = ?, device_fingerprint = ?, app_version = ?,
           last_seen_at = NOW(3), revoked_at = NULL
       WHERE id = ?`,
      [viewer.id, platform, input.deviceFingerprint ?? null, input.appVersion ?? null, existing[0].id],
    );
    const rows = await dataSource.query('SELECT * FROM user_devices WHERE id = ?', [existing[0].id]);
    return rows[0];
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO user_devices
       (id, user_id, device_fingerprint, platform, push_token, app_version, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW(3))`,
    [id, viewer.id, input.deviceFingerprint ?? null, platform, input.pushToken, input.appVersion ?? null],
  );
  const rows = await dataSource.query('SELECT * FROM user_devices WHERE id = ?', [id]);
  return rows[0];
}

export async function revokeDevice(deviceId: string, viewer: BookingViewer): Promise<void> {
  const rows = await dataSource.query(
    'SELECT id FROM user_devices WHERE id = ? AND user_id = ? LIMIT 1',
    [deviceId, viewer.id],
  );
  if (!rows.length) throw sbmsError('Device not found', 404, 'DEVICE_NOT_FOUND');
  await dataSource.query(
    'UPDATE user_devices SET revoked_at = NOW(3) WHERE id = ?',
    [deviceId],
  );
}

export async function listNotificationTemplates(): Promise<unknown[]> {
  return dataSource.query('SELECT * FROM notification_templates ORDER BY code, channel, locale');
}

export async function createNotificationTemplate(input: {
  code: string;
  type: string;
  channel?: string;
  locale?: string;
  titleEn: string;
  bodyEn: string;
  titleAm?: string;
  bodyAm?: string;
}): Promise<unknown> {
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO notification_templates
       (id, code, type, channel, locale, title_en, title_am, body_en, body_am)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.code,
      input.type,
      input.channel ?? 'in_app',
      input.locale ?? 'en',
      input.titleEn,
      input.titleAm ?? null,
      input.bodyEn,
      input.bodyAm ?? null,
    ],
  );
  const rows = await dataSource.query('SELECT * FROM notification_templates WHERE id = ?', [id]);
  return rows[0];
}

export async function updateNotificationTemplate(
  templateId: string,
  input: { titleEn?: string; bodyEn?: string; titleAm?: string; bodyAm?: string; isActive?: boolean },
): Promise<unknown> {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.titleEn !== undefined) { fields.push('title_en = ?'); values.push(input.titleEn); }
  if (input.bodyEn !== undefined) { fields.push('body_en = ?'); values.push(input.bodyEn); }
  if (input.titleAm !== undefined) { fields.push('title_am = ?'); values.push(input.titleAm); }
  if (input.bodyAm !== undefined) { fields.push('body_am = ?'); values.push(input.bodyAm); }
  if (input.isActive !== undefined) { fields.push('is_active = ?'); values.push(input.isActive ? 1 : 0); }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(templateId);
  const result = await dataSource.query(
    `UPDATE notification_templates SET ${fields.join(', ')} WHERE id = ?`,
    values,
  );
  if (!result?.affectedRows) {
    throw sbmsError('Notification template not found', 404, 'TEMPLATE_NOT_FOUND');
  }
  const rows = await dataSource.query('SELECT * FROM notification_templates WHERE id = ?', [templateId]);
  return rows[0];
}
