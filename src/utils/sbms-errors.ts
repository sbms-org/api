/**
 * src/utils/sbms-errors.ts
 *
 * Shared error shape for SBMS services. Controllers never throw raw errors;
 * services raise an Error carrying an HTTP status and a stable contract code.
 */

export interface SbmsError extends Error {
  status: number;
  errorCode: string;
  details?: unknown;
}

export function sbmsError(
  message: string,
  status: number,
  errorCode: string,
  details?: unknown,
): SbmsError {
  const error = new Error(message) as SbmsError;
  error.status = status;
  error.errorCode = errorCode;
  if (details !== undefined) error.details = details;
  return error;
}

export function isSbmsError(error: unknown): error is SbmsError {
  return (
    error instanceof Error &&
    typeof (error as Partial<SbmsError>).status === 'number' &&
    typeof (error as Partial<SbmsError>).errorCode === 'string'
  );
}
