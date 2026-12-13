/**
 * src/configurations/firebase.config.ts
 *
 * Lazily initialised Firebase Admin app used for Cloud Messaging (push).
 *
 * Push is optional: when no service-account credentials are configured the
 * API keeps storing in-app notifications and simply skips delivery. That lets
 * local development and CI run without Firebase secrets.
 */

import fs from 'fs';
import admin from 'firebase-admin';
import { config } from './env.config';
import logger from './logger';

let cachedApp: admin.app.App | null | undefined;

function normalizePrivateKey(value: string): string {
  // Service-account JSON pasted into an env var often keeps escaped newlines.
  return value.includes('\\n') ? value.replace(/\\n/g, '\n') : value;
}

function readServiceAccount(): admin.ServiceAccount | null {
  let json = config.firebase.serviceAccountJson.trim();

  if (!json && config.firebase.serviceAccountJsonBase64) {
    try {
      json = Buffer.from(
        config.firebase.serviceAccountJsonBase64,
        'base64',
      ).toString('utf8');
    } catch (error) {
      logger.error('FIREBASE_SERVICE_ACCOUNT_JSON_BASE64 could not be decoded', error);
      return null;
    }
  }

  if (json) {
    try {
      const parsed = JSON.parse(json) as admin.ServiceAccount & {
        private_key?: string;
      };
      if (parsed.private_key) {
        parsed.private_key = normalizePrivateKey(parsed.private_key);
      }
      return parsed;
    } catch (error) {
      logger.error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON', error);
      return null;
    }
  }

  if (
    config.firebase.projectId &&
    config.firebase.clientEmail &&
    config.firebase.privateKey
  ) {
    return {
      projectId: config.firebase.projectId,
      clientEmail: config.firebase.clientEmail,
      privateKey: normalizePrivateKey(config.firebase.privateKey),
    };
  }

  if (config.firebase.serviceAccountPath) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(config.firebase.serviceAccountPath, 'utf8'),
      ) as admin.ServiceAccount & { private_key?: string };
      if (parsed.private_key) {
        parsed.private_key = normalizePrivateKey(parsed.private_key);
      }
      return parsed;
    } catch (error) {
      logger.error(
        `Firebase service account file could not be read: ${config.firebase.serviceAccountPath}`,
        error,
      );
      return null;
    }
  }

  return null;
}

function firebaseApp(): admin.app.App | null {
  if (cachedApp !== undefined) return cachedApp;

  const credentials = readServiceAccount();
  if (!credentials) {
    logger.warn(
      'Firebase is not configured. In-app notifications still work; push delivery is disabled.',
    );
    cachedApp = null;
    return cachedApp;
  }

  try {
    cachedApp = admin.apps.length
      ? admin.app()
      : admin.initializeApp({
          credential: admin.credential.cert(credentials),
          projectId:
            config.firebase.projectId ||
            (credentials as { project_id?: string }).project_id ||
            undefined,
        });
    logger.info('Firebase Admin initialised for push notifications');
  } catch (error) {
    logger.error('Firebase Admin initialisation failed', error);
    cachedApp = null;
  }

  return cachedApp;
}

/** Returns the Cloud Messaging client, or null when push is not configured. */
export function getFirebaseMessaging(): admin.messaging.Messaging | null {
  const app = firebaseApp();
  return app ? admin.messaging(app) : null;
}

/** True when credentials are present (the app may still fail to initialise). */
export function isFirebaseConfigured(): boolean {
  return (
    Boolean(config.firebase.serviceAccountJson.trim()) ||
    Boolean(config.firebase.serviceAccountJsonBase64) ||
    Boolean(config.firebase.projectId && config.firebase.clientEmail && config.firebase.privateKey) ||
    Boolean(config.firebase.serviceAccountPath)
  );
}
