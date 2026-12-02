/**
 * src/services/sbms/uploads.service.ts
 *
 * Upload session lifecycle and file metadata (FR 12, 39, 57, 85).
 *
 * The API records the session and validates ownership. Object storage and
 * transcoding are deployment concerns; `storage_key` and `public_url` are
 * populated by the storage adapter, so this service never handles bytes.
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';
import { BookingViewer } from './bookings.service';

const PURPOSES = new Set(['work_post', 'verification', 'service', 'message', 'evidence']);
const MIME_ALLOWED = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime)|application\/pdf)$/;

export async function createUpload(
  viewer: BookingViewer,
  input: {
    filename: string;
    mimeType: string;
    sizeBytes: number;
    purpose: string;
  },
): Promise<unknown> {
  if (!input.filename || !input.mimeType || !Number.isInteger(input.sizeBytes)) {
    throw sbmsError('filename, mime_type and size_bytes are required', 400, 'VALIDATION_FAILED');
  }
  if (!PURPOSES.has(input.purpose)) {
    throw sbmsError('Invalid upload purpose', 400, 'VALIDATION_FAILED');
  }
  if (!MIME_ALLOWED.test(input.mimeType)) {
    throw sbmsError('Unsupported file type', 400, 'VALIDATION_FAILED');
  }
  if (input.sizeBytes <= 0 || input.sizeBytes > 50 * 1024 * 1024) {
    throw sbmsError('File must be between 1 byte and 50 MB', 400, 'VALIDATION_FAILED');
  }

  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO upload_sessions
       (id, user_id, filename, mime_type, size_bytes, status, expires_at)
     VALUES (?, ?, ?, ?, ?, 'pending', DATE_ADD(NOW(3), INTERVAL 24 HOUR))`,
    [id, viewer.id, input.filename, input.mimeType, input.sizeBytes],
  );
  return getUpload(id, viewer);
}

async function loadUpload(uploadId: string, viewer: BookingViewer): Promise<Record<string, any>> {
  const rows = await dataSource.query(
    'SELECT * FROM upload_sessions WHERE id = ? LIMIT 1',
    [uploadId],
  );
  if (!rows.length || rows[0].user_id !== viewer.id) {
    throw sbmsError('Upload not found', 404, 'UPLOAD_NOT_FOUND');
  }
  return rows[0];
}

export async function getUpload(uploadId: string, viewer: BookingViewer): Promise<unknown> {
  const upload = await loadUpload(uploadId, viewer);
  return {
    id: upload.id,
    filename: upload.filename,
    mime_type: upload.mime_type,
    size_bytes: Number(upload.size_bytes),
    status: upload.status,
    public_url: upload.public_url,
    expires_at: upload.expires_at,
    created_at: upload.created_at,
  };
}

export async function putPart(
  uploadId: string,
  partNumber: number,
  viewer: BookingViewer,
): Promise<unknown> {
  const upload = await loadUpload(uploadId, viewer);
  if (!['pending', 'processing'].includes(upload.status)) {
    throw sbmsError('Upload is not accepting parts', 409, 'STATE_CONFLICT');
  }
  if (!Number.isInteger(partNumber) || partNumber < 1) {
    throw sbmsError('part_number must be a positive integer', 400, 'VALIDATION_FAILED');
  }
  return { upload_id: uploadId, part_number: partNumber, received: true };
}

export async function completeUpload(
  uploadId: string,
  viewer: BookingViewer,
  idempotencyKey: string | undefined,
): Promise<unknown> {
  if (!idempotencyKey) {
    throw sbmsError('Idempotency-Key is required', 400, 'IDEMPOTENCY_KEY_REQUIRED');
  }
  const upload = await loadUpload(uploadId, viewer);
  if (upload.status === 'ready') return getUpload(uploadId, viewer);
  if (!['pending', 'processing'].includes(upload.status)) {
    throw sbmsError('Upload cannot be completed', 409, 'STATE_CONFLICT');
  }
  const storageKey = `uploads/${viewer.id}/${uploadId}/${upload.filename}`;
  await dataSource.query(
    `UPDATE upload_sessions SET status = 'ready', storage_key = ?, public_url = ? WHERE id = ?`,
    [storageKey, `/api/v1/files/${uploadId}`, uploadId],
  );
  return getUpload(uploadId, viewer);
}

export async function abortUpload(uploadId: string, viewer: BookingViewer): Promise<void> {
  const upload = await loadUpload(uploadId, viewer);
  if (upload.status === 'ready') {
    throw sbmsError('A completed upload cannot be aborted', 409, 'STATE_CONFLICT');
  }
  await dataSource.query(
    `UPDATE upload_sessions SET status = 'failed' WHERE id = ?`,
    [uploadId],
  );
}

export async function getFile(fileId: string, viewer: BookingViewer): Promise<unknown> {
  const upload = await loadUpload(fileId, viewer);
  if (upload.status !== 'ready') {
    throw sbmsError('File is not ready', 409, 'STATE_CONFLICT');
  }
  return {
    id: upload.id,
    filename: upload.filename,
    mime_type: upload.mime_type,
    size_bytes: Number(upload.size_bytes),
    public_url: upload.public_url,
    status: upload.status,
  };
}

export async function signFile(fileId: string, viewer: BookingViewer): Promise<unknown> {
  const upload = await loadUpload(fileId, viewer);
  if (upload.status !== 'ready') {
    throw sbmsError('File is not ready', 409, 'STATE_CONFLICT');
  }
  return {
    file_id: upload.id,
    url: `/api/v1/files/${upload.id}?token=${uuidv4()}`,
    expires_in: 300,
  };
}
