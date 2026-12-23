// Testes do servidor com Firebase e Zernio simulados. Rodar com: npm test
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { firebaseConfig } from '../site/firebase-config.js';
import { montar } from '../netlify/lib/validar.mjs';
import api from '../netlify/functions/api.mjs';

const PROJ = 'projeto-teste';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const outra = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const agora = () => Math.floor(Date.now() / 1000);
function token(mais = {}, chave = privateKey, cab = {}) {
  const t = b64({ alg: 'RS256', kid: 'k1', ...cab }) + '.' + b64({ aud: PROJ, iss: 'https://securetoken.google.com/' + PROJ, sub: 'DONA', iat: agora() - 5, exp: agora() + 3600, ...mais });
  return t + '.' + crypto.sign('RSA-SHA256', Buffer.from(t), chave).toString('base64url');
}
let chamadas = [], resposta = null;
before(() => {
  firebaseConfig.projectId = PROJ; process.env.PAINEL_DONA_UID = 'DONA'; process.env.ZERNIO_API_KEY = 'segredo-zernio';
  globalThis.fetch = async (u, o = {}) => {
    u = String(u);
    if (u.includes('googleapis.com')) return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
    chamadas.push({ u, ...o, corpo: o.body && JSON.parse(o.body) });
    if (u.endsWith('/accounts')) return Response.json({ accounts: [{ _id: 'ig1', platform: 'instagram', profileId: { _id: 'p1' }, username: 'x' }, { _id: 'tt1', platform: 'tiktok', profileId: 'p1', username: 'y' }, { _id: 'fb', platform: 'facebook', profileId: 'p1' }] });
    if (resposta) return resposta();
    return Response.json({ automations: [{ id: 'a1', accountId: 'ig1' }, { id: 'a2', accountId: 'tt1' }], automation: { id: 'n' }, logs: [] });
  };
});
const pedir = (cam, t = token(), op = {}) => { chamadas = []; return api(new Request('https://x.app/api/' + cam, { ...op, body: op.body && JSON.stringify(op.body), headers: t ? { authorization: 'Bearer ' + t } : {} })); };
const base = { nome: 'Guia', gatilho: 'comment', post: { id: '179', titulo: 't' }, palavras: ['GUIA'], modo: 'word', respostas: ['Oi', 'Olá'], dm: 'Segue', botoes: [{ titulo: 'Baixar', url: 'https://a.com' }], filtro: 'todos', ativa: true };

test('só a dona entra', async () => {
  for (const [t, s] of [[null, 401], ['a.b.c', 401], [token({}, outra), 401], [token({ exp: agora() - 1 }), 401], [token({ aud: 'outro' }), 401], [token({ iss: 'https://mal' }), 401], [token({}, privateKey, { alg: 'none' }), 401], [token({}, privateKey, { kid: 'zz' }), 401], [token({ sub: 'INTRUSA' }), 403]]) {
    const r = await pedir('contas', t); assert.equal(r.status, s); assert.equal(chamadas.length, 0);
  }
  assert.equal((await pedir('contas')).status, 200);
});
test('sem configuração, ninguém entra', async () => {
  process.env.PAINEL_DONA_UID = ''; assert.equal((await pedir('contas')).status, 503); process.env.PAINEL_DONA_UID = 'DONA';
});
test('contas: só Instagram e TikTok e sem vazar a chave', async () => {
  const txt = await (await pedir('contas')).text();
  assert.deepEqual(JSON.parse(txt).contas.map((c) => c.id), ['ig1', 'tt1']); assert.ok(!txt.includes('segredo-zernio'));
});
test('lista só as automações da conta aberta', async () => {
  assert.deepEqual((await (await pedir('automacoes?conta=tt1')).json()).automacoes.map((a) => a.id), ['a2']);
  assert.equal((await pedir('automacoes?conta=fb')).status, 404);
});
test('criar no Instagram', async () => {
  const r = await pedir('automacoes', token(), { method: 'POST', body: { conta: 'ig1', dados: { ...base, extra: 1 } } });
  assert.equal(r.status, 200); const c = chamadas.at(-1).corpo;
  assert.equal(c.accountId, 'ig1'); assert.equal(c.profileId, 'p1'); assert.equal(c.isActive, true); assert.equal(c.platformPostId, '179'); assert.ok(!('extra' in c));
});
test('TikTok não leva nenhum campo de DM', () => {
  const b = montar({ ...base, filtro: 'seguidores', tambemDm: true }, 'tiktok');
  for (const k of ['dmMessage', 'dmMessageVariations', 'buttons', 'alsoMatchInDms', 'audience', 'followGate', 'dmDelaySeconds']) assert.ok(!(k in b), k);
  assert.equal(b.commentReply, 'Oi'); assert.throws(() => montar({ ...base, respostas: [] }, 'tiktok'));
});
test('validações do formulário', () => {
  assert.throws(() => montar({ ...base, botoes: [{ titulo: 'x', url: 'javascript:alert(1)' }] }, 'instagram'), /https/);
  assert.throws(() => montar({ ...base, dm: 'a'.repeat(641) }, 'instagram'), /640/);
  assert.throws(() => montar({ ...base, botoes: [{ titulo: 'a'.repeat(21), url: 'https://a.com' }] }, 'instagram'), /20/);
  assert.throws(() => montar({ ...base, nome: '' }, 'instagram'));
  assert.equal(montar({ ...base, filtro: 'seguidores', portaMsg: 'Me segue' }, 'instagram').followGate.buttonLabel, 'Já estou seguindo');
  const e = montar({ ...base, post: null, botoes: [], respostas: [] }, 'instagram', true);
  assert.equal(e.platformPostId, null); assert.deepEqual(e.buttons, []); assert.ok(!('isActive' in e));
});
test('ligar, desligar, apagar e endereço inválido', async () => {
  await pedir('automacoes/a1', token(), { method: 'PATCH', body: { ativa: false } }); assert.deepEqual(chamadas.at(-1).corpo, { isActive: false });
  await pedir('automacoes/a1', token(), { method: 'DELETE' }); assert.equal(chamadas.at(-1).method, 'DELETE');
  assert.equal((await pedir('automacoes/a%2F..', token(), { method: 'DELETE' })).status, 404); assert.equal(chamadas.length, 0);
});
test('erro do Zernio vira frase simples', async () => {
  resposta = () => Response.json({ error: 'stack interno', code: 'x', param: 'buttons' }, { status: 400 });
  const j = await (await pedir('automacoes/a1/historico')).json(); resposta = null;
  assert.match(j.erro, /botões/); assert.ok(!j.erro.includes('interno'));
});
