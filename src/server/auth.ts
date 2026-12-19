import { createMiddleware } from 'hono/factory';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from '../db/schema';
import type { AppEnv } from './types';

interface JwkKey extends JsonWebKey {
  kid?: string;
  alg?: string;
}

interface CachedJwks {
  keys: JwkKey[];
  expiresAt: number;
  lastForceRefreshAt: number;
}

const jwksCache = new Map<string, CachedJwks>();
const JWKS_TTL_MS = 5 * 60 * 1000;
const JWKS_REFRESH_COOLDOWN_MS = 30 * 1000;

function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJsonPart<T>(part: string): T {
  const bytes = base64UrlDecode(part);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

async function getJwks(teamDomain: string, forceRefresh = false): Promise<JwkKey[]> {
  const now = Date.now();
  const cached = jwksCache.get(teamDomain);
  if (cached) {
    if (!forceRefresh && cached.expiresAt > now) {
      return cached.keys;
    }
    // Permite 1 refresh inmediato ante rotación de kid, pero frena spam continuo de kids inválidos
    if (forceRefresh && now - cached.lastForceRefreshAt < JWKS_REFRESH_COOLDOWN_MS) {
      return cached.keys;
    }
  }

  const normalizedDomain = teamDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const res = await fetch(`https://${normalizedDomain}/cdn-cgi/access/certs`);
  if (!res.ok) {
    throw new Error(`No se pudieron obtener las claves JWKS (${res.status})`);
  }
  const data = (await res.json()) as { keys?: JwkKey[] };
  const keys = data.keys ?? [];
  jwksCache.set(teamDomain, {
    keys,
    expiresAt: now + JWKS_TTL_MS,
    lastForceRefreshAt: forceRefresh ? now : (cached?.lastForceRefreshAt ?? 0),
  });
  return keys;
}

export async function verifyCloudflareAccessJwt(
  token: string,
  teamDomain: string,
  expectedAud: string,
): Promise<{ email: string }> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('JWT inválido');
  }
  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  const header = decodeJsonPart<{ kid?: string; alg?: string }>(headerB64);
  if (header.alg !== 'RS256') {
    throw new Error('Algoritmo JWT inválido');
  }
  const payload = decodeJsonPart<{
    email?: string;
    aud?: string | string[];
    iss?: string;
    exp?: number;
    nbf?: number;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('JWT expirado');
  }
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 60) {
    throw new Error('JWT aún no válido');
  }

  const audList = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
  if (!audList.includes(expectedAud)) {
    throw new Error('AUD inválido');
  }

  const normalizedDomain = teamDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const expectedIss = `https://${normalizedDomain}`;
  if (payload.iss !== expectedIss) {
    throw new Error('ISS inválido');
  }

  if (!header.kid) {
    throw new Error('Header kid ausente en JWT');
  }

  let keys = await getJwks(normalizedDomain);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    // Reintentar una vez refrescando JWKS ante rotación de claves de Cloudflare
    keys = await getJwks(normalizedDomain, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error('Clave pública no encontrada');
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );

  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = base64UrlDecode(sigB64);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature.buffer as ArrayBuffer,
    data,
  );
  if (!valid) {
    throw new Error('Firma JWT inválida');
  }

  const email = payload.email?.trim().toLowerCase();
  if (!email) {
    throw new Error('Email ausente en JWT');
  }
  return { email };
}

function isLocalHost(requestUrl: string, hostHeader: string | undefined): boolean {
  const localHosts = new Set(['localhost', '127.0.0.1']);
  try {
    const urlHost = new URL(requestUrl).hostname.toLowerCase();
    if (!localHosts.has(urlHost)) return false;
  } catch {
    return false;
  }
  if (hostHeader) {
    const cleanHost = hostHeader.split(':')[0]?.trim().toLowerCase() ?? '';
    if (!localHosts.has(cleanHost)) return false;
  }
  return true;
}

function parseAllowedEmails(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const cfAud = c.env.CF_ACCESS_AUD?.trim();
  const cfTeamDomain = c.env.CF_ACCESS_TEAM_DOMAIN?.trim();

  let userEmail: string | null = null;

  if (cfAud) {
    // Producción / Cloudflare Access activo: jamás se permite bypass DEV_USER_EMAIL.
    if (!cfTeamDomain) {
      return c.json({ error: 'CF_ACCESS_TEAM_DOMAIN no configurado' }, 500);
    }
    const jwt = c.req.header('Cf-Access-Jwt-Assertion');
    if (!jwt) {
      return c.json({ error: 'No autenticado (falta header Cloudflare Access)' }, 401);
    }
    try {
      const verified = await verifyCloudflareAccessJwt(jwt, cfTeamDomain, cfAud);
      userEmail = verified.email;
    } catch {
      return c.json({ error: 'Token de Cloudflare Access inválido' }, 401);
    }
  } else {
    // Bypass local estrictamente limitado a localhost / 127.0.0.1 cuando CF_ACCESS_AUD no está configurado.
    const devEmail = c.env.DEV_USER_EMAIL?.trim().toLowerCase();
    if (!devEmail || !isLocalHost(c.req.url, c.req.header('host'))) {
      return c.json({ error: 'No autenticado' }, 401);
    }
    userEmail = devEmail;
  }

  const allowed = parseAllowedEmails(c.env.ALLOWED_EMAILS);
  if (!allowed.has(userEmail)) {
    return c.json({ error: 'Acceso denegado: email no autorizado' }, 403);
  }

  c.set('userEmail', userEmail);
  c.set('db', drizzle(c.env.DB, { schema }));
  await next();
});
