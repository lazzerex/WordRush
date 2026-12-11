import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { generateRuntimeUuid } from '@/lib/uuid';

export const API_ERROR_REGISTRY = {
  BAD_REQUEST: { status: 400, defaultMessage: 'Bad request' },
  VALIDATION_FAILED: { status: 400, defaultMessage: 'Validation failed' },
  UNAUTHORIZED: { status: 401, defaultMessage: 'Unauthorized' },
  FORBIDDEN: { status: 403, defaultMessage: 'Forbidden' },
  CSRF_FORBIDDEN: { status: 403, defaultMessage: 'Origin check failed' },
  NOT_FOUND: { status: 404, defaultMessage: 'Not found' },
  CONFLICT: { status: 409, defaultMessage: 'Conflict' },
  RATE_LIMITED: { status: 429, defaultMessage: 'Rate limit exceeded' },
  INTERNAL_ERROR: { status: 500, defaultMessage: 'Internal server error' },
  SERVICE_UNAVAILABLE: { status: 503, defaultMessage: 'Service unavailable' },
} as const;

export type ApiErrorCode = keyof typeof API_ERROR_REGISTRY;

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: unknown;
  readonly retryAfter?: number;

  constructor(
    code: ApiErrorCode,
    message?: string,
    options?: { details?: unknown; retryAfter?: number }
  ) {
    const entry = API_ERROR_REGISTRY[code];
    super(message || entry.defaultMessage);
    this.name = 'ApiError';
    this.code = code;
    this.status = entry.status;
    this.details = options?.details;
    this.retryAfter = options?.retryAfter;
  }
}

const REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{8,64}$/;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function resolveRequestId(request: Request): string {
  const inbound = request.headers.get('x-request-id')?.trim();
  if (inbound && REQUEST_ID_REGEX.test(inbound)) {
    return inbound;
  }
  return generateRuntimeUuid();
}

export function verifyOrigin(request: Request): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) {
    return true;
  }

  const fetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (fetchSite === 'cross-site') {
    return false;
  }

  const allowedOrigins = new Set<string>();
  try {
    allowedOrigins.add(new URL(request.url).origin);
  } catch {
    return false;
  }

  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (configuredSiteUrl) {
    try {
      allowedOrigins.add(new URL(configuredSiteUrl).origin);
    } catch {}
  }

  const host = request.headers.get('host');
  if (host) {
    const proto = request.headers.get('x-forwarded-proto') || 'https';
    allowedOrigins.add(`${proto}://${host}`);
  }

  const origin = request.headers.get('origin');
  if (origin) {
    return allowedOrigins.has(origin);
  }

  const referer = request.headers.get('referer');
  if (referer) {
    try {
      return allowedOrigins.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  if (request.headers.get('cookie')) {
    return false;
  }

  return true;
}

export function errorResponse(
  error: ApiError,
  requestId: string,
  options?: { noStore?: boolean }
): NextResponse {
  const headers: Record<string, string> = {
    'X-Request-Id': requestId,
  };

  if (error.status === 429) {
    headers['Retry-After'] = String(Math.max(1, Math.ceil(error.retryAfter ?? 60)));
  }

  if (options?.noStore) {
    headers['Cache-Control'] = 'no-store';
  }

  return NextResponse.json(
    {
      error: {
        code: error.code,
        message: error.message,
        ...(error.details !== undefined ? { details: error.details } : {}),
        requestId,
      },
    },
    { status: error.status, headers }
  );
}

export interface ApiHandlerContext {
  requestId: string;
}

export function withApiHandler(
  handler: (request: NextRequest, context: ApiHandlerContext) => Promise<NextResponse>,
  options?: { noStore?: boolean; checkOrigin?: boolean }
) {
  return async (request: NextRequest): Promise<NextResponse> => {
    const requestId = resolveRequestId(request);

    if (options?.checkOrigin && !verifyOrigin(request)) {
      return errorResponse(new ApiError('CSRF_FORBIDDEN'), requestId, options);
    }

    try {
      const response = await handler(request, { requestId });
      response.headers.set('X-Request-Id', requestId);
      if (options?.noStore) {
        response.headers.set('Cache-Control', 'no-store');
      }
      return response;
    } catch (error) {
      if (error instanceof ApiError) {
        return errorResponse(error, requestId, options);
      }
      logger.error('Unhandled API route error', { requestId, error });
      return errorResponse(new ApiError('INTERNAL_ERROR'), requestId, options);
    }
  };
}
