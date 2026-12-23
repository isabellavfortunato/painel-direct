// Transforma o formulário do painel no formato do Zernio. Só passam os campos desta lista.
export class ErroForm extends Error {}
const falha = (m) => { throw new ErroForm(m); };
const texto = (v, max, nome) => {
  const t = typeof v === 'string' ? v.trim() : '';
  if (t.length > max) falha(`${nome} passou de ${max} caracteres.`);
  return t;
};
const lista = (v, qtd, max, nome) => {
  const l = (Array.isArray(v) ? v : []).map((x) => texto(x, max, nome)).filter(Boolean);
  if (l.length > qtd) falha(`${nome}: o máximo é ${qtd}.`);
  return [...new Set(l)];
};
export const GATILHOS = ['comment', 'story_reply', 'story_mention', 'live_comment'];

export function montar(f, plataforma, editando = false) {
  if (!f || typeof f !== 'object') falha('Formulário vazio.');
  const insta = plataforma === 'instagram';
  const gatilho = insta ? f.gatilho : 'comment';
  if (!GATILHOS.includes(gatilho)) falha('Escolha quando a automação dispara.');
  const palavras = gatilho === 'story_mention' ? [] : lista(f.palavras, 20, 60, 'Palavras');
  const modo = ['word', 'contains', 'exact'].includes(f.modo) ? f.modo : 'word';
  const respostas = ['comment', 'live_comment'].includes(gatilho) ? lista(f.respostas, 6, insta ? 300 : 150, 'Respostas públicas') : [];
  const b = {
    name: texto(f.nome, 80, 'O nome') || falha('Dê um nome para a automação.'),
    trigger: gatilho, keywords: palavras, matchMode: modo,
    excludeKeywords: palavras.length ? lista(f.excluir, 20, 60, 'Palavras que bloqueiam') : [],
    typoTolerance: modo === 'word' && palavras.length > 0 && f.tolerar === true,
  };
  if (gatilho === 'comment' && f.post?.id) {
    if (!/^[\w.:-]{1,120}$/.test(String(f.post.id))) falha('Post inválido.');
    b.platformPostId = String(f.post.id);
    b.postTitle = String(f.post.titulo || '').trim().slice(0, 120) || 'Post';
  } else if (editando) b.platformPostId = null;

  if (!insta) {
    if (!respostas.length) falha('No TikTok, escreva pelo menos 1 resposta pública.');
    b.commentReply = respostas[0];
    b.commentReplyVariations = respostas.slice(1);
  } else {
    b.dmMessage = texto(f.dm, 1000, 'A mensagem na DM') || falha('Escreva a mensagem que vai na DM.');
    const botoes = (Array.isArray(f.botoes) ? f.botoes : []).filter((x) => x?.titulo || x?.url);
    if (botoes.length > 3) falha('São no máximo 3 botões.');
    b.buttons = botoes.map((x) => {
      const title = texto(x.titulo, 20, 'O texto do botão') || falha('Escreva o texto do botão.');
      let u; try { u = new URL(String(x.url || '').trim()); } catch { falha(`O link do botão "${title}" está incompleto. Ele começa com https://`); }
      if (!['https:', 'http:'].includes(u.protocol)) falha(`O link do botão "${title}" precisa começar com https://`);
      return { type: 'url', title, url: u.href };
    });
    if (b.buttons.length && b.dmMessage.length > 640) falha('Com botão, a mensagem na DM pode ter até 640 caracteres.');
    if (respostas.length || editando) {
      b.commentReply = respostas[0] || '';
      b.commentReplyVariations = respostas.slice(1);
    }
    if (f.filtro === 'seguidores' || f.filtro === 'toque') {
      const seg = f.filtro === 'seguidores';
      b.audience = seg ? { followerStatus: 'follower', whenUnknown: 'verify' } : { tapToUnlock: true };
      b.followGate = {
        message: texto(f.portaMsg, 640, 'O pedido antes do link') || falha('Escreva a mensagem que vai antes do link.'),
        buttonLabel: texto(f.portaBotao, 20, 'O botão do pedido') || (seg ? 'Já estou seguindo' : 'Quero receber'),
      };
    } else b.audience = { followerStatus: 'any' };
    b.repeatPolicy = f.repetir === 'sempre' ? { mode: 'every_comment', cooldownHours: 24 } : { mode: 'once' };
    const tambem = gatilho === 'comment' && f.tambemDm === true;
    if (tambem && !palavras.length) falha('Para responder também no direct, coloque pelo menos 1 palavra.');
    if (tambem || editando) b.alsoMatchInDms = tambem;
  }
  if (!editando) b.isActive = f.ativa === true;
  return b;
}
