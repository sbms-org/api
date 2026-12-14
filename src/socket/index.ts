/**
 * src/socket/index.ts
 *
 * Socket.IO gateway for realtime chat.
 *
 * The REST API stays the source of truth; these handlers apply the same
 * services and permission checks as the HTTP controllers and then broadcast
 * the resulting rows. Authentication reuses the HTTP session resolver, so a
 * revoked session or stale active role cannot keep a socket alive.
 *
 * Events
 *   client -> server
 *     conversation:join   { conversation_id }
 *     conversation:leave  { conversation_id }
 *     message:send        { conversation_id, content?, media_url?, media_type?, client_id? }
 *     message:edit        { conversation_id, message_id, content }
 *     message:delete      { conversation_id, message_id }
 *     conversation:read   { conversation_id, message_id? }
 *     typing             { conversation_id, is_typing }
 *   server -> client
 *     message:new | message:updated | message:deleted
 *     conversation:read
 *     typing
 *     notification:new
 */

import type { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { config } from '../configurations/env.config';
import logger from '../configurations/logger';
import {
  resolveSbmsUser,
  SbmsUser,
} from '../middlewares/sbms-auth';
import { isSbmsError, sbmsError } from '../utils/sbms-errors';
import * as CommunicationService from '../services/sbms/communication.service';
import { conversationRoom, setSocketServer, userRoom } from './io';

const MESSAGE_MAX_LENGTH = 4000;
const MEDIA_URL_MAX_LENGTH = 500;
const MEDIA_TYPE_MAX_LENGTH = 20;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Ack = (response: Record<string, unknown>) => void;

function responder(ack: unknown): Ack {
  return typeof ack === 'function' ? (ack as Ack) : () => undefined;
}

function tokenFrom(socket: Socket): string | null {
  const fromAuth = socket.handshake.auth?.token;
  if (typeof fromAuth === 'string' && fromAuth.trim()) {
    return fromAuth.replace(/^Bearer\s+/i, '').trim();
  }
  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string') {
    const match = header.match(/^Bearer\s+(\S+)$/i);
    if (match) return match[1];
  }
  return null;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function conversationIdOf(payload: unknown): string {
  const value = stringValue((payload as Record<string, unknown>)?.conversation_id);
  if (!value || !UUID_PATTERN.test(value)) {
    throw sbmsError('conversation_id must be a UUID', 400, 'VALIDATION_FAILED');
  }
  return value;
}

function messageIdOf(payload: unknown): string {
  const value = stringValue((payload as Record<string, unknown>)?.message_id);
  if (!value || !UUID_PATTERN.test(value)) {
    throw sbmsError('message_id must be a UUID', 400, 'VALIDATION_FAILED');
  }
  return value;
}

function contentOf(payload: unknown): string | undefined {
  const value = stringValue((payload as Record<string, unknown>)?.content);
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MESSAGE_MAX_LENGTH) {
    throw sbmsError(
      `content must be at most ${MESSAGE_MAX_LENGTH} characters`,
      400,
      'VALIDATION_FAILED',
    );
  }
  return trimmed;
}

function mediaOf(payload: unknown): {
  mediaUrl?: string;
  mediaType?: string;
} {
  const url = stringValue((payload as Record<string, unknown>)?.media_url);
  const type = stringValue((payload as Record<string, unknown>)?.media_type);
  if (url !== undefined) {
    if (url.length > MEDIA_URL_MAX_LENGTH || !/^https?:\/\//i.test(url)) {
      throw sbmsError('media_url must be an http(s) URL', 400, 'VALIDATION_FAILED');
    }
  }
  if (type !== undefined && type.length > MEDIA_TYPE_MAX_LENGTH) {
    throw sbmsError('media_type is too long', 400, 'VALIDATION_FAILED');
  }
  return {
    mediaUrl: url,
    mediaType: type || (url ? 'image' : undefined),
  };
}

function replyError(ack: Ack, error: unknown): void {
  if (isSbmsError(error)) {
    ack({
      ok: false,
      error: { code: error.errorCode, message: error.message },
    });
    return;
  }
  logger.warn('Socket handler failed', error);
  ack({
    ok: false,
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
  });
}

function limiter(max: number, windowMs: number): () => boolean {
  let windowStart = Date.now();
  let count = 0;
  return () => {
    const now = Date.now();
    if (now - windowStart >= windowMs) {
      windowStart = now;
      count = 0;
    }
    count += 1;
    return count <= max;
  };
}

function viewer(user: SbmsUser) {
  return { id: user.id, roles: user.roles };
}

export function attachSocketServer(server: HttpServer): Server {
  const io = new Server(server, {
    cors: {
      origin: config.app.corsOrigins,
      credentials: true,
    },
    maxHttpBufferSize: 1_000_000,
    pingTimeout: 25_000,
    pingInterval: 20_000,
  });

  setSocketServer(io);

  io.use(async (socket, next) => {
    try {
      const token = tokenFrom(socket);
      if (!token) {
        next(new Error('UNAUTHORIZED'));
        return;
      }
      const result = await resolveSbmsUser(token);
      if ('error' in result) {
        next(new Error(result.error.code));
        return;
      }
      socket.data.user = result.user;
      next();
    } catch (error) {
      logger.warn('Socket authentication failed', error);
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as SbmsUser;
    const handshakeToken = tokenFrom(socket);
    socket.join(userRoom(user.id));

    // Sessions and active roles can change while a socket is open. Re-check
    // periodically so a revoked session or suspended account cannot keep
    // receiving events; the client refreshes over REST and reconnects.
    const revalidate = setInterval(async () => {
      if (!handshakeToken) {
        socket.disconnect(true);
        return;
      }
      try {
        const result = await resolveSbmsUser(handshakeToken);
        if ('error' in result) {
          socket.emit('auth:expired', {
            code: result.error.code,
            message: result.error.message,
          });
          socket.disconnect(true);
        }
      } catch (error) {
        logger.warn('Socket session revalidation failed', error);
      }
    }, 60_000);

    const canWrite = limiter(20, 10_000);
    const canType = limiter(40, 10_000);

    socket.on('conversation:join', async (payload, ack) => {
      const respond = responder(ack);
      try {
        const conversationId = conversationIdOf(payload);
        await CommunicationService.getConversation(conversationId, viewer(user));
        await socket.join(conversationRoom(conversationId));
        respond({ ok: true, conversation_id: conversationId });
      } catch (error) {
        replyError(respond, error);
      }
    });

    socket.on('conversation:leave', async (payload) => {
      try {
        await socket.leave(conversationRoom(conversationIdOf(payload)));
      } catch {
        // Leaving an invalid room is a no-op.
      }
    });

    socket.on('message:send', async (payload, ack) => {
      const respond = responder(ack);
      try {
        if (!canWrite()) {
          throw sbmsError('Too many messages, slow down', 429, 'RATE_LIMITED');
        }
        const conversationId = conversationIdOf(payload);
        const content = contentOf(payload);
        const { mediaUrl, mediaType } = mediaOf(payload);
        if (!content && !mediaUrl) {
          throw sbmsError(
            'A message needs content or media',
            400,
            'VALIDATION_FAILED',
          );
        }
        const message = await CommunicationService.postMessage(
          conversationId,
          viewer(user),
          {
            content,
            mediaUrl,
            mediaType,
            clientId: stringValue(
              (payload as Record<string, unknown>)?.client_id,
            ),
          },
        );
        respond({
          ok: true,
          message,
          client_id: stringValue((payload as Record<string, unknown>)?.client_id),
        });
      } catch (error) {
        replyError(respond, error);
      }
    });

    socket.on('message:edit', async (payload, ack) => {
      const respond = responder(ack);
      try {
        if (!canWrite()) {
          throw sbmsError('Too many messages, slow down', 429, 'RATE_LIMITED');
        }
        const conversationId = conversationIdOf(payload);
        const messageId = messageIdOf(payload);
        const content = contentOf(payload);
        if (!content) {
          throw sbmsError('content is required', 400, 'VALIDATION_FAILED');
        }
        const message = await CommunicationService.editMessage(
          conversationId,
          messageId,
          viewer(user),
          content,
        );
        respond({ ok: true, message });
      } catch (error) {
        replyError(respond, error);
      }
    });

    socket.on('message:delete', async (payload, ack) => {
      const respond = responder(ack);
      try {
        if (!canWrite()) {
          throw sbmsError('Too many messages, slow down', 429, 'RATE_LIMITED');
        }
        const conversationId = conversationIdOf(payload);
        const messageId = messageIdOf(payload);
        const result = await CommunicationService.deleteMessage(
          conversationId,
          messageId,
          viewer(user),
        );
        respond({ ok: true, ...result });
      } catch (error) {
        replyError(respond, error);
      }
    });

    socket.on('conversation:read', async (payload, ack) => {
      const respond = responder(ack);
      try {
        const conversationId = conversationIdOf(payload);
        const lastReadMessageId = stringValue(
          (payload as Record<string, unknown>)?.message_id,
        );
        const conversation = await CommunicationService.markRead(
          conversationId,
          viewer(user),
          lastReadMessageId,
        );
        respond({ ok: true, conversation });
      } catch (error) {
        replyError(respond, error);
      }
    });

    socket.on('typing', (payload) => {
      try {
        if (!canType()) return;
        const conversationId = conversationIdOf(payload);
        // Only participants who opened the thread may broadcast typing.
        if (!socket.rooms.has(conversationRoom(conversationId))) return;
        socket.to(conversationRoom(conversationId)).emit('typing', {
          conversation_id: conversationId,
          user_id: user.id,
          is_typing: Boolean(
            (payload as Record<string, unknown>)?.is_typing,
          ),
        });
      } catch {
        // Ignore malformed typing frames; they are high-frequency best-effort.
      }
    });

    socket.on('disconnect', (reason) => {
      clearInterval(revalidate);
      logger.debug?.(`Socket ${socket.id} disconnected: ${reason}`);
    });
  });

  return io;
}
