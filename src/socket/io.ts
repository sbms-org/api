/**
 * src/socket/io.ts
 *
 * Tiny accessor so REST services can push realtime events without importing
 * the Socket.IO server (and creating a circular dependency).
 */

import type { Server } from 'socket.io';

let io: Server | null = null;

export const userRoom = (userId: string): string => `user:${userId}`;
export const conversationRoom = (conversationId: string): string =>
  `conversation:${conversationId}`;

export function setSocketServer(server: Server | null): void {
  io = server;
}

export function getSocketServer(): Server | null {
  return io;
}

function rooms(conversationId: string, userIds: string[]): string[] {
  return [
    conversationRoom(conversationId),
    ...new Set(userIds.filter(Boolean).map(userRoom)),
  ];
}

/** Deliver an event to every open session of one user. */
export function emitToUser(
  userId: string,
  event: string,
  payload: unknown,
): void {
  io?.to(userRoom(userId)).emit(event, payload);
}

/**
 * Deliver a conversation event to the conversation room plus the personal
 * rooms of every participant, so clients that have not opened the thread yet
 * still update their conversation list and unread badges.
 */
export function emitToConversation(
  conversationId: string,
  participantIds: string[],
  event: string,
  payload: unknown,
): void {
  if (!io) return;
  io.to(rooms(conversationId, participantIds)).emit(event, payload);
}
