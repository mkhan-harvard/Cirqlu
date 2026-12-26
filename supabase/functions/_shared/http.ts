import { DatabaseError } from './order-store.ts';
import { StripeGatewayError } from './stripe-gateway.ts';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An error whose message is safe to show to the student. */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/** Postgres codes the migrations raise on purpose, with messages written for students. */
const DATABASE_STATUS: Record<string, number> = { '22023': 400, P0002: 404, '42501': 403 };

/**
 * Turns an error into a response. Messages the database and these functions wrote for
 * students go through; anything else is logged and replaced with a general message.
 */
export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  if (error instanceof DatabaseError && error.code && DATABASE_STATUS[error.code]) {
    return json({ error: error.message }, DATABASE_STATUS[error.code]);
  }
  if (error instanceof StripeGatewayError) {
    console.error(
      `Stripe error (${error.status ?? 'no response'} ${error.code ?? ''}): ${error.message}`,
    );
    return json({ error: 'Payments are having trouble right now. Try again in a minute.' }, 502);
  }
  console.error(error);
  return json({ error: 'Something went wrong. Try again.' }, 500);
}

/** Stripe refused the request itself; asking again won't change the answer. */
export function isPermanentStripeError(error: unknown): error is StripeGatewayError {
  return (
    error instanceof StripeGatewayError &&
    error.status !== null &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 409 &&
    error.status !== 429
  );
}

/** Reads a JSON object from a request body. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Send a JSON object.');
  }
  return body as Record<string, unknown>;
}

/** Checks that a request field is a UUID. */
export function uuidField(value: unknown, name: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new HttpError(400, `${name} must be a UUID.`);
  }
  return value;
}

/** Reads `{"order_id": "<uuid>"}` from a request body. */
export async function readOrderId(request: Request): Promise<string> {
  const body = (await request.json().catch(() => null)) as { order_id?: unknown } | null;
  return uuidField(body?.order_id, 'order_id');
}
