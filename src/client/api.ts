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
      const data = (await res.json()) as { error?: string };
      if (data?.error) msg = data.error;
    } catch {
      // ignorar si no es JSON
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}
