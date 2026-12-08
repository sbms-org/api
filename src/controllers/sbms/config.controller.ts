/**
 * src/controllers/sbms/config.controller.ts
 *
 * Public client configuration that is safe to expose, such as the map
 * provider key. Secrets (JWT, DB, Cloudinary secret) never appear here.
 */

import { Request, Response, NextFunction } from 'express';
import { config } from '../../configurations/env.config';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function withKey(base: string, key: string): string {
  if (!key) return base;
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}key=${encodeURIComponent(key)}`;
}

const ConfigController = {
  async maps(req: Request, res: Response, next: NextFunction) {
    try {
      const key = config.maps.maptilerApiKey;
      return SbmsApiResponse.success(req, res, {
        provider: 'maptiler',
        configured: Boolean(key),
        api_key: key || null,
        style_url: key ? withKey(config.maps.maptilerStyleUrl, key) : null,
        tiles_url: key ? withKey(config.maps.maptilerTilesUrl, key) : null,
        attribution: '© MapTiler © OpenStreetMap contributors',
      });
    } catch (err) { return next(err); }
  },
};

export default ConfigController;
