import { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors';
export function notFoundHandler(req: Request, res: Response): void { res.status(404).json({ error: `No route for ${req.method} ${req.path}` }); }
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) { _next(err); return; }
  if (err instanceof AppError) { res.status(err.status).json({ error:err.message }); return; }
  const type = (err as { type?: string } | null)?.type;
  if (type === 'entity.parse.failed') { res.status(400).json({ error:'Request body must contain valid JSON.' }); return; }
  if (type === 'entity.too.large') { res.status(413).json({ error:'Request body exceeds the 2 MB limit.' }); return; }
  // Exception messages can contain SQL, paths or sensitive values; log classification only.
  console.error(JSON.stringify({ event:'request_error', requestId:res.locals.requestId, type:err instanceof Error ? err.name : 'unknown' }));
  res.status(500).json({ error:'Internal server error.' });
}
