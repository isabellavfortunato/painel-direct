// Confere o token de login do Firebase (assinatura, emissor, projeto e validade).
import crypto from 'node:crypto';

const JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let cache = { chaves: null, ate: 0 };

async function chaves() {
  if (cache.chaves && Date.now() < cache.ate) return cache.chaves;
  const r = await fetch(JWKS);
  if (!r.ok) throw new Error('chaves do Google indisponíveis');
  const idade = Number(/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1] || 3600);
  cache = { chaves: (await r.json()).keys || [], ate: Date.now() + idade * 1000 };
  return cache.chaves;
}
const ler = (parte) => JSON.parse(Buffer.from(parte, 'base64url').toString());

// Devolve o uid ou null. Nunca confia em nada que venha fora do token assinado.
export async function conferirToken(token, projeto) {
  const partes = String(token || '').split('.');
  if (!projeto || partes.length !== 3) return null;
  let cab, dados;
  try { cab = ler(partes[0]); dados = ler(partes[1]); } catch { return null; }
  if (cab.alg !== 'RS256') return null;
  const jwk = (await chaves()).find((k) => k.kid === cab.kid);
  if (!jwk) return null;
  const ok = crypto.verify('RSA-SHA256', Buffer.from(partes[0] + '.' + partes[1]),
    crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(partes[2], 'base64url'));
  const agora = Date.now() / 1000;
  if (!ok || dados.aud !== projeto || dados.iss !== `https://securetoken.google.com/${projeto}`) return null;
  if (!(dados.exp > agora) || !(dados.iat <= agora + 300) || !dados.sub || typeof dados.sub !== 'string') return null;
  return dados.sub;
}
