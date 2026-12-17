import { hc } from 'hono/client';
import type { AppType } from '../server/index';

export const client = hc<AppType>('/');

export async function readJsonOrThrow<T>(res: {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}): Promise<T> {
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      const data = (await res.json()) as {
        error?: string | { issues?: Array<{ message?: string }> };
      };
      if (typeof data?.error === 'string' && data.error) {
        msg = data.error;
      } else if (
        data?.error &&
        typeof data.error === 'object' &&
        typeof data.error.issues?.[0]?.message === 'string'
      ) {
        msg = data.error.issues[0].message;
      }
    } catch {
      // ignorar si no es JSON
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}
