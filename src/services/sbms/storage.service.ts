/**
 * src/services/sbms/storage.service.ts
 *
 * Object storage adapter for SBMS uploads (FR 12, 39, 57, 85).
 *
 * Cloudinary is the deployment adapter behind this interface. The API keeps
 * ownership, validation and metadata in `upload_sessions`; the adapter only
 * moves bytes and returns a stable key and URL.
 */

import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { config } from '../../configurations/env.config';
import { sbmsError } from '../../utils/sbms-errors';

export interface StoredObject {
  publicId: string;
  url: string;
  bytes: number;
  format: string | null;
  resourceType: string;
}

function ensureConfigured(): void {
  if (
    !config.cloudinary.cloudName ||
    !config.cloudinary.apiKey ||
    !config.cloudinary.apiSecret
  ) {
    throw sbmsError(
      'Object storage is not configured',
      503,
      'STORAGE_UNAVAILABLE',
    );
  }
  cloudinary.config({
    cloud_name: config.cloudinary.cloudName,
    api_key: config.cloudinary.apiKey,
    api_secret: config.cloudinary.apiSecret,
    secure: true,
  });
}

/**
 * Upload an in-memory buffer to Cloudinary.
 *
 * `folder` is scoped by the caller (purpose + user id) so objects stay
 * attributable. Media bytes never touch local disk.
 */
export function uploadBuffer(
  buffer: Buffer,
  folder: string,
  filename: string,
): Promise<StoredObject> {
  ensureConfigured();
  return new Promise<StoredObject>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'auto',
        use_filename: true,
        filename_override: filename,
        unique_filename: true,
        overwrite: false,
      },
      (error, result: UploadApiResponse | undefined) => {
        if (error) {
          reject(
            sbmsError(
              'Object storage upload failed',
              502,
              'STORAGE_UPLOAD_FAILED',
            ),
          );
          return;
        }
        if (!result?.secure_url || !result.public_id) {
          reject(
            sbmsError(
              'Object storage returned an empty result',
              502,
              'STORAGE_UPLOAD_FAILED',
            ),
          );
          return;
        }
        resolve({
          publicId: result.public_id,
          url: result.secure_url,
          bytes: result.bytes,
          format: result.format ?? null,
          resourceType: result.resource_type,
        });
      },
    );
    stream.end(buffer);
  });
}

/** Delete an object when an upload is aborted after bytes were stored. */
export async function destroyObject(publicId: string, resourceType = 'image'): Promise<void> {
  ensureConfigured();
  try {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType as 'image' | 'video' | 'raw',
      invalidate: true,
    });
  } catch {
    // Storage cleanup is best-effort; the metadata row remains authoritative.
  }
}
