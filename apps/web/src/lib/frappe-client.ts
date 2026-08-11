import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import type { z } from 'zod';

/**
 * Typed wrapper around the Frappe / ERPNext REST API.
 *   GET  /api/resource/{DocType}
 *   POST /api/method/{method-path}
 * Auth: token-based via API key + secret in Authorization header.
 */

const baseHeaders = (): HeadersInit => ({
  Authorization: `token ${env.FRAPPE_API_KEY}:${env.FRAPPE_API_SECRET}`,
  'Content-Type': 'application/json',
  Accept: 'application/json',
});

class FrappeError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: unknown,
  ) {
    super(message);
    this.name = 'FrappeError';
  }
}

async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  pathname: string,
  body?: unknown,
  schema?: z.ZodType<T>,
): Promise<T> {
  const url = new URL(pathname, env.FRAPPE_BASE_URL).toString();
  const init: RequestInit = {
    method,
    headers: baseHeaders(),
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  };

  const res = await fetch(url, init);
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON body */
  }

  if (!res.ok) {
    logger.error('Frappe API error', { method, url, status: res.status, body: json });
    throw new FrappeError(`Frappe ${method} ${pathname} -> ${res.status}`, res.status, json);
  }

  if (schema) return schema.parse(json);
  return json as T;
}

export const frappe = {
  list<T>(
    doctype: string,
    params: { filters?: unknown; fields?: string[]; limit?: number } = {},
    schema?: z.ZodType<T>,
  ) {
    const query = new URLSearchParams();
    if (params.filters) query.set('filters', JSON.stringify(params.filters));
    if (params.fields) query.set('fields', JSON.stringify(params.fields));
    if (params.limit) query.set('limit_page_length', String(params.limit));
    return request<T>(
      'GET',
      `/api/resource/${encodeURIComponent(doctype)}?${query.toString()}`,
      undefined,
      schema,
    );
  },

  get<T>(doctype: string, name: string, schema?: z.ZodType<T>) {
    return request<T>(
      'GET',
      `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
      undefined,
      schema,
    );
  },

  create<T>(doctype: string, data: Record<string, unknown>, schema?: z.ZodType<T>) {
    return request<T>('POST', `/api/resource/${encodeURIComponent(doctype)}`, data, schema);
  },

  update<T>(doctype: string, name: string, data: Record<string, unknown>, schema?: z.ZodType<T>) {
    return request<T>(
      'PUT',
      `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
      data,
      schema,
    );
  },

  remove(doctype: string, name: string) {
    return request<void>(
      'DELETE',
      `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
    );
  },

  method<T>(methodPath: string, args: Record<string, unknown> = {}, schema?: z.ZodType<T>) {
    return request<T>('POST', `/api/method/${methodPath}`, args, schema);
  },
};

export { FrappeError };
