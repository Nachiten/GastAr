import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyCloudflareAccessJwt } from '../../src/server/auth';

function toBase64Url(input: string | ArrayBuffer): string {
  const bytes =
    typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function createRsaKeyPair(kid: string) {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const publicJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey & {
    kid?: string;
    alg?: string;
  };
  publicJwk.kid = kid;
  publicJwk.alg = 'RS256';
  return { privateKey: pair.privateKey, publicJwk };
}

async function signJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKey: CryptoKey,
): Promise<string> {
  const h = toBase64Url(JSON.stringify(header));
  const p = toBase64Url(JSON.stringify(payload));
  const data = new TextEncoder().encode(`${h}.${p}`);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, data);
  return `${h}.${p}.${toBase64Url(sig)}`;
}

describe('verifyCloudflareAccessJwt', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('valida JWT correcto, rechaza expirado, aud/iss inválido, firma alterada y refresca JWKS al rotar kid', async () => {
    const teamDomain = 'gastar-test.cloudflareaccess.com';
    const aud = 'aud-gastar-prod';
    const now = Math.floor(Date.now() / 1000);

    const key1 = await createRsaKeyPair('kid-1');
    const key2 = await createRsaKeyPair('kid-2');

    let currentKeys = [key1.publicJwk];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(JSON.stringify({ keys: currentKeys }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    // 1. Válido
    const validJwt = await signJwt(
      { alg: 'RS256', kid: 'kid-1' },
      {
        email: 'Nacho@Test.com',
        aud: [aud],
        iss: `https://${teamDomain}`,
        exp: now + 300,
      },
      key1.privateKey,
    );
    await expect(verifyCloudflareAccessJwt(validJwt, teamDomain, aud)).resolves.toEqual({
      email: 'nacho@test.com',
    });

    // 2. Expirado
    const expiredJwt = await signJwt(
      { alg: 'RS256', kid: 'kid-1' },
      { email: 'nacho@test.com', aud: [aud], iss: `https://${teamDomain}`, exp: now - 10 },
      key1.privateKey,
    );
    await expect(verifyCloudflareAccessJwt(expiredJwt, teamDomain, aud)).rejects.toThrow(
      /expirado/i,
    );

    // 3. AUD incorrecto
    const wrongAudJwt = await signJwt(
      { alg: 'RS256', kid: 'kid-1' },
      { email: 'nacho@test.com', aud: ['otro-aud'], iss: `https://${teamDomain}`, exp: now + 300 },
      key1.privateKey,
    );
    await expect(verifyCloudflareAccessJwt(wrongAudJwt, teamDomain, aud)).rejects.toThrow(/AUD/i);

    // 4. ISS incorrecto
    const wrongIssJwt = await signJwt(
      { alg: 'RS256', kid: 'kid-1' },
      { email: 'nacho@test.com', aud: [aud], iss: 'https://otro.cloudflareaccess.com', exp: now + 300 },
      key1.privateKey,
    );
    await expect(verifyCloudflareAccessJwt(wrongIssJwt, teamDomain, aud)).rejects.toThrow(/ISS/i);

    // 5. Firma adulterada
    const parts = validJwt.split('.');
    const tamperedJwt = `${parts[0]}.${parts[1]}.${parts[2]?.slice(0, -4)}AAAA`;
    await expect(verifyCloudflareAccessJwt(tamperedJwt, teamDomain, aud)).rejects.toThrow(/Firma/i);

    // 6. Rotación de clave (kid-2 no está en caché, debe refrescar JWKS una vez y pasar)
    currentKeys = [key2.publicJwk];
    const rotatedJwt = await signJwt(
      { alg: 'RS256', kid: 'kid-2' },
      { email: 'ary@test.com', aud: [aud], iss: `https://${teamDomain}`, exp: now + 300 },
      key2.privateKey,
    );
    await expect(verifyCloudflareAccessJwt(rotatedJwt, teamDomain, aud)).resolves.toEqual({
      email: 'ary@test.com',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
