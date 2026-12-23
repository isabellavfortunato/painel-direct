// Servidor do painel. Guarda a chave do Zernio longe do navegador e só atende a dona.
// Variáveis no Netlify: ZERNIO_API_KEY (secreta) e PAINEL_DONA_UID (UID do usuário no Firebase).
import { firebaseConfig } from '../../site/firebase-config.js';
import { conferirToken } from '../lib/token.mjs';
import { montar, ErroForm } from '../lib/validar.mjs';

const ZERNIO = 'https://zernio.com/api/v1';
const REDES = ['instagram', 'tiktok'];
const env = (n) => (globalThis.Netlify?.env?.get(n) ?? process.env[n] ?? '').trim();
const json = (status, corpo) => new Response(JSON.stringify(corpo), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});
const erro = (status, mensagem, codigo) => json(status, { erro: mensagem, codigo });

const CAMPOS = { platformPostId: 'post', keywords: 'palavras', dmMessage: 'mensagem na DM', buttons: 'botões', commentReply: 'resposta pública', followGate: 'pedido antes do link', audience: 'quem recebe', alsoMatchInDms: 'responder também no direct' };

class ErroZernio extends Error { constructor(status, mensagem) { super(mensagem); this.status = status; } }

async function zernio(metodo, caminho, corpo) {
  let r;
  try {
    r = await fetch(ZERNIO + caminho, {
      method: metodo, signal: AbortSignal.timeout(25000),
      headers: { Authorization: `Bearer ${env('ZERNIO_API_KEY')}`, 'Content-Type': 'application/json' },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch { throw new ErroZernio(502, 'O Zernio não respondeu. Tente de novo em alguns instantes.'); }
  const dados = await r.json().catch(() => ({}));
  if (r.ok) return dados;
  const cod = String(dados.code || dados.error?.code || '');
  const param = String(dados.param || dados.error?.param || '').split(/[.[]/)[0];
  console.error('Zernio recusou', metodo, caminho.split('?')[0], r.status, cod, param);
  const m = cod === 'TOKEN_EXPIRED' ? 'A conexão da rede social com o Zernio caiu. Entre no Zernio e reconecte a conta.'
    : r.status === 401 ? 'O Zernio não aceitou a chave. Confira a variável ZERNIO_API_KEY no Netlify.'
    : r.status === 402 ? 'O Zernio pediu um cartão: o limite do plano gratuito foi atingido.'
    : r.status === 403 ? 'O Zernio negou o acesso. A conta pode estar sem permissão de comentários e mensagens.'
    : r.status === 404 ? 'Essa automação não existe mais no Zernio.'
    : r.status === 409 ? 'Já existe uma automação ligada nesse post. Desligue a outra antes.'
    : r.status === 429 ? 'Muitas chamadas seguidas. Espere 1 minuto e tente de novo.'
    : cod === 'platform_not_supported' ? 'O Zernio não permite essa automação nesta conta. No TikTok, a conta precisa ser comercial.'
    : r.status < 500 ? `O Zernio recusou os dados${CAMPOS[param] ? ` do campo ${CAMPOS[param]}` : ''}. Confira e tente de novo.`
    : 'O Zernio está com problema agora. Tente de novo em alguns instantes.';
  throw new ErroZernio(r.status >= 500 ? 502 : r.status === 401 ? 424 : r.status, m);
}

const idDe = (o) => o?._id || o?.id || '';
async function contas() {
  const d = await zernio('GET', '/accounts');
  return (d.accounts || []).filter((a) => REDES.includes(a.platform)).map((a) => ({
    id: idDe(a), perfil: typeof a.profileId === 'object' ? idDe(a.profileId) : a.profileId,
    rede: a.platform, usuario: a.username || '', nome: a.displayName || '', foto: a.profilePicture || '',
    caiu: a.needsReconnection === true || a.isActive === false, tipoTiktok: a.tiktokAccountType || null,
  }));
}
async function contaPedida(id) {
  const c = (await contas()).find((x) => x.id === id);
  if (!c) throw new ErroZernio(404, 'Conta não encontrada no Zernio.');
  return c;
}

export default async (req) => {
  try {
    const dona = env('PAINEL_DONA_UID');
    // Falha fechada: sem configuração completa, ninguém entra.
    if (!firebaseConfig.projectId || !dona || !env('ZERNIO_API_KEY')) {
      const falta = [!firebaseConfig.projectId && 'firebaseConfig', !dona && 'PAINEL_DONA_UID', !env('ZERNIO_API_KEY') && 'ZERNIO_API_KEY'].filter(Boolean);
      return erro(503, `Falta configurar no servidor: ${falta.join(', ')}.`, 'configuracao');
    }
    const uid = await conferirToken((req.headers.get('authorization') || '').replace(/^Bearer /, ''), firebaseConfig.projectId);
    if (!uid) return erro(401, 'Entre de novo para continuar.', 'login');
    if (uid !== dona) return erro(403, 'Este login não tem acesso ao painel.', 'sem-acesso');

    const url = new URL(req.url);
    const partes = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const [rota, id, extra] = partes;
    const m = req.method;
    const corpo = ['POST', 'PATCH'].includes(m) ? await req.json().catch(() => ({})) : {};

    if (rota === 'contas' && m === 'GET') return json(200, { contas: await contas() });
    if (rota === 'posts' && m === 'GET') {
      const c = await contaPedida(url.searchParams.get('conta'));
      const d = await zernio('GET', `/accounts/${c.id}/posts?limit=24`);
      return json(200, { posts: (d.posts || []).map((p) => ({ id: p.id, texto: p.message || p.title || '', imagem: p.picture || '', data: p.createdTime || '', comentarios: p.commentCount ?? null })) });
    }
    if (rota === 'automacoes') {
      if (id && !/^[\w-]{1,64}$/.test(id)) return erro(404, 'Automação não encontrada.');
      if (!id && m === 'GET') {
        const c = await contaPedida(url.searchParams.get('conta'));
        const d = await zernio('GET', `/comment-automations?profileId=${encodeURIComponent(c.perfil)}`);
        return json(200, { automacoes: (d.automations || []).filter((a) => idDe({ id: a.accountId?._id || a.accountId }) === c.id) });
      }
      if (!id && m === 'POST') {
        const c = await contaPedida(corpo.conta);
        const d = await zernio('POST', '/comment-automations', { ...montar(corpo.dados, c.rede), profileId: c.perfil, accountId: c.id });
        return json(200, { automacao: d.automation, avisos: d.warnings || [] });
      }
      if (id && !extra && m === 'PATCH') {
        if (typeof corpo.ativa === 'boolean' && !corpo.dados) {
          await zernio('PATCH', `/comment-automations/${id}`, { isActive: corpo.ativa });
          return json(200, { ok: true });
        }
        const c = await contaPedida(corpo.conta);
        const d = await zernio('PATCH', `/comment-automations/${id}`, montar(corpo.dados, c.rede, true));
        return json(200, { ok: true, avisos: d.warnings || [] });
      }
      if (id && !extra && m === 'DELETE') { await zernio('DELETE', `/comment-automations/${id}`); return json(200, { ok: true }); }
      if (id && extra === 'historico' && m === 'GET') {
        const d = await zernio('GET', `/comment-automations/${id}/logs?limit=50`);
        return json(200, {
          total: d.pagination?.total ?? null,
          itens: (d.logs || []).map((l) => ({ usuario: l.commenterUsername || l.commenterName || '', texto: l.commentText || '', status: l.status, publica: l.commentReplyStatus || null, publico: l.audienceOutcome || null, gasta: l.privateReplyConsumed === true, cliques: l.clickCount || 0, data: l.createdAt })),
          semPalavra: { total: d.misses?.total || 0, exemplos: (d.misses?.samples || []).slice(0, 5).map((x) => x.commentText || '').filter(Boolean) },
        });
      }
    }
    return erro(404, 'Endereço não encontrado.');
  } catch (e) {
    if (e instanceof ErroForm) return erro(400, e.message, 'formulario');
    if (e instanceof ErroZernio) return erro(e.status, e.message, 'zernio');
    console.error('Erro no painel', e);
    return erro(500, 'Algo deu errado. Tente de novo em alguns instantes.');
  }
};

export const config = {
  path: '/api/*',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 120 },
};
