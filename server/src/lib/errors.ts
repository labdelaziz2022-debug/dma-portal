/**
 * Structured application error. Route handlers/middleware throw this (or
 * next(err)) and the centralized error handler in
 * `middleware/errorHandler.ts` turns it into `{ error: string }` with the
 * given status code — stack traces never reach the client.
 */
export class AppError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

/** Mirrors the SQL Server `THROW 50032, 'Interactive order range cannot exceed seven days.', 1;` style messages. */
export function badRequest(message: string): AppError {
  return new AppError(400, message);
}

export function notFound(message: string): AppError {
  return new AppError(404, message);
}

export function forbidden(message: string): AppError {
  return new AppError(403, message);
}

export function unauthorized(message: string): AppError {
  return new AppError(401, message);
}
