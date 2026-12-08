import { randomUUID } from 'node:crypto';
import { Request, Response } from 'express';

function requestId(req: Request, res: Response): string {
  const incoming = req.get('x-request-id');
  const id = incoming && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(incoming)
    ? incoming
    : randomUUID();
  res.setHeader('X-Request-ID', id);
  return id;
}

export class SbmsApiResponse {
  static success(
    req: Request,
    res: Response,
    data: unknown,
    status = 200,
    meta: Record<string, unknown> = {},
  ): Response {
    return res.status(status).json({
      data,
      meta: { request_id: requestId(req, res), ...meta },
    });
  }

  static error(
    req: Request,
    res: Response,
    status: number,
    code: string,
    message: string,
    details?: unknown,
  ): Response {
    return res.status(status).json({
      error: {
        code,
        message,
        ...(details === undefined ? {} : { details }),
        request_id: requestId(req, res),
      },
    });
  }
}
