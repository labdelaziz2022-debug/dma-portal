import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
/** Correlation and duration without bodies, query values, tokens or raw paths. */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startedAt = performance.now();
  const requestId = randomUUID();
  res.locals.requestId = requestId; res.setHeader('X-Request-ID', requestId);
  res.on('finish', () => {
    console.log(JSON.stringify({ event:'http_request', requestId, method:req.method, route:req.route?.path ?? 'unmatched', status:res.statusCode, durationMs:Math.round(performance.now()-startedAt), userId:req.dmaUser?.userId ?? null }));
  });
  next();
}
