import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, setPersistence, browserLocalPersistence, browserSessionPersistence } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { firebaseConfig } from './firebase-config.js';

const app = document.getElementById('app');
const $ = (s, el = app) => el.querySelector(s);
const $$ = (s, el = app) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n || 0).toLocaleString('pt-BR');
const REDES = { instagram: 'Instagram', tiktok: 'TikTok' };
const GATILHOS = { comment: 'Comentário em um post', story_reply: 'Resposta a um story', story_mention: 'Menção em um story', live_comment: 'Comentário na live' };
let S = {}, auth;
const zerar = () => { S = { contas: [], conta: null, lista: [], posts: {}, vez: 0 }; };
zerar();

let relogio;
function avisar(t, ruim) {
  const a = document.getElementById('aviso');
  a.innerHTML = `<div class="${ruim ? 'erro' : ''}">${esc(t)}</div>`;
  clearTimeout(relogio); relogio = setTimeout(() => { a.innerHTML = ''; }, ruim ? 7000 : 3500);
}

async function api(metodo, caminho, corpo) {
  if (!auth.currentUser) throw new Error('Entre de novo para continuar.');
  const token = await auth.currentUser.getIdToken();
  let r;
  try {
    r = await fetch('/api/' + caminho, { method: metodo, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
  } catch { throw new Error('Sem conexão com a internet. Tente de novo.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.erro || 'Não foi possível concluir. Tente de novo em alguns instantes.'); e.codigo = j.codigo; throw e; }
  return j;
}

// ---------- entrada ----------
function telaEntrar() {
  app.innerHTML = `<div class="entrar"><h1>Painel Direct<i></i></h1><p>Respostas automáticas do Instagram e do TikTok.</p>
  <form><label class="campo"><span>E-mail</span><input type="email" name="email" autocomplete="username" required></label>
  <label class="campo"><span>Senha</span><input type="password" name="senha" autocomplete="current-password" required></label>
  <label class="marca"><input type="checkbox" name="manter" checked> Manter conectado neste aparelho</label>
  <p class="falha" role="alert" hidden></p><p class="pe"><button class="b">Entrar</button><button type="button" class="link" id="esqueci">Esqueci a senha</button></p></form></div>`;
  const f = $('form'), falha = $('.falha');
  const dizer = (t) => { falha.textContent = t; falha.hidden = false; };
  f.onsubmit = async (e) => {
    e.preventDefault(); falha.hidden = true; const b = $('.b'); b.disabled = true;
    try {
      await setPersistence(auth, f.manter.checked ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, f.email.value.trim(), f.senha.value);
    } catch (er) { console.error(er); dizer('E-mail ou senha incorretos.'); b.disabled = false; }
  };
  $('#esqueci').onclick = async () => {
    if (!f.email.value.trim()) return dizer('Escreva o e-mail primeiro.');
    try { await sendPasswordResetEmail(auth, f.email.value.trim()); } catch (er) { console.error(er); }
    avisar('Se esse e-mail tiver conta, o link chega em alguns minutos.');
  };
}

// ---------- moldura ----------
function moldura(dentro) {
  app.innerHTML = `<header class="topo"><div class="linha"><h1>Painel Direct<i></i></h1><button class="sair">Sair</button></div>
  <nav class="contas" aria-label="Contas">${S.contas.map((c) => `<button data-c="${esc(c.id)}" aria-pressed="${c.id === S.conta?.id}">${REDES[c.rede]}<small>@${esc(c.usuario)}</small></button>`).join('')}</nav></header><main>${dentro}</main>`;
  $('.sair').onclick = () => signOut(auth);
  $$('[data-c]').forEach((b) => { b.onclick = () => { S.conta = S.contas.find((c) => c.id === b.dataset.c); abrirLista(); }; });
  scrollTo(0, 0);
}
const problema = (e) => { moldura(`<div class="vazio"><h2>Não deu para abrir</h2><p>${esc(e.message)}</p><button class="b" id="denovo">Tentar de novo</button></div>`); $('#denovo').onclick = iniciar; };

async function iniciar() {
  const vez = ++S.vez;
  app.innerHTML = '<p class="carregando">Buscando suas contas...</p>';
  try {
    const { contas } = await api('GET', 'contas');
    if (vez !== S.vez) return;
    S.contas = contas.sort((a, b) => a.rede.localeCompare(b.rede));
    S.conta = S.contas.find((c) => c.id === S.conta?.id) || S.contas[0];
    if (!S.conta) return problema(new Error('Não encontrei Instagram nem TikTok conectados no Zernio.'));
    abrirLista();
  } catch (e) { if (vez === S.vez) problema(e); }
}

// ---------- lista ----------
async function abrirLista() {
  const vez = ++S.vez;
  moldura('<p class="carregando">Buscando as automações...</p>');
  try {
    const { automacoes } = await api('GET', 'automacoes?conta=' + encodeURIComponent(S.conta.id));
    if (vez !== S.vez) return;
    S.lista = automacoes; desenharLista();
  } catch (e) { if (vez === S.vez) problema(e); }
}
const soma = (k) => S.lista.reduce((t, a) => t + Number(a.stats?.[k] || 0), 0);
function desenharLista() {
  const insta = S.conta.rede === 'instagram', ligadas = S.lista.filter((a) => a.isActive).length;
  const cards = insta ? [[ligadas, 'ligadas'], [soma('triggered'), 'vezes que dispararam'], [soma('dmsSent'), 'DMs enviadas'], [soma('linkClicks'), 'cliques nos links']]
    : [[ligadas, 'ligadas'], [S.lista.length - ligadas, 'desligadas'], [soma('triggered'), 'vezes que dispararam']];
  moldura(`${S.conta.caiu ? '<p class="nota">A conexão desta conta com o Zernio caiu. Entre no Zernio e reconecte, porque as automações ficam paradas até lá.</p>' : ''}
  ${!insta && S.conta.tipoTiktok !== 'business' ? '<p class="nota">O Zernio não confirma que esta conta do TikTok é comercial. Sem isso, a resposta automática não funciona.</p>' : ''}
  <div class="numeros">${cards.map(([n, t]) => `<div class="numero"><b>${num(n)}</b><span>${t}</span></div>`).join('')}</div>
  <div class="cabeca"><h2>Automações</h2><button class="b dest" id="nova">Nova automação</button></div>
  ${S.lista.length ? S.lista.map(cartao).join('') : `<div class="vazio"><h2>Nenhuma automação ainda</h2><p>${insta ? 'Escolha um post, uma palavra e a mensagem que a pessoa recebe no direct.' : 'No TikTok, a automação responde em público ao comentário. A rede não permite mandar DM para quem comenta.'}</p></div>`}`);
  $('#nova').onclick = () => editor(null);
  $$('[data-liga]').forEach((i) => { i.onchange = async () => {
    const a = S.lista.find((x) => x.id === i.dataset.liga), quer = i.checked; i.disabled = true;
    try { await api('PATCH', 'automacoes/' + a.id, { ativa: quer }); a.isActive = quer; avisar(quer ? 'Automação ligada.' : 'Automação desligada.'); if (i.isConnected) desenharLista(); }
    catch (e) { i.checked = !quer; i.disabled = false; avisar(e.message, true); }
  }; });
  $$('[data-ed]').forEach((b) => { b.onclick = () => editor(S.lista.find((a) => a.id === b.dataset.ed)); });
  $$('[data-hi]').forEach((b) => { b.onclick = () => historico(S.lista.find((a) => a.id === b.dataset.hi)); });
}
function cartao(a) {
  const insta = S.conta.rede === 'instagram', s = a.stats || {};
  const onde = a.trigger === 'comment' || !a.trigger ? (a.platformPostId || a.postId ? `Post: ${a.postTitle || 'escolhido'}` : 'Todos os posts') : GATILHOS[a.trigger];
  const quem = a.audience?.tapToUnlock ? 'Toque antes do link' : a.audience?.followerStatus === 'follower' ? 'Só seguidores' : '';
  return `<article class="cartao"><div><h3>${esc(a.name)}</h3><p class="onde">${esc(onde.slice(0, 110))}</p>
  ${(a.keywords?.length ? a.keywords : ['Qualquer mensagem']).map((k) => `<span class="etq">${esc(k)}</span>`).join('')}</div>
  <label class="chave"><input type="checkbox" role="switch" data-liga="${esc(a.id)}" ${a.isActive ? 'checked' : ''} aria-label="Ligar ou desligar ${esc(a.name)}"><span></span></label>
  <p class="num"><span><b>${num(s.triggered)}</b> disparos</span>${insta ? `<span><b>${num(s.dmsSent)}</b> DMs</span><span><b>${num(s.linkClicks)}</b> cliques</span>${s.dmsFailed ? `<span><b>${num(s.dmsFailed)}</b> falhas</span>` : ''}` : ''}${quem ? `<span>${quem}</span>` : ''}</p>
  <div class="acoes"><button class="b leve" data-ed="${esc(a.id)}">Editar</button><button class="b leve" data-hi="${esc(a.id)}">Quem recebeu</button></div></article>`;
}

// ---------- criar e editar ----------
function editor(a) {
  const vez = ++S.vez, conta = S.conta, insta = conta.rede === 'instagram';
  const filtro0 = a?.audience?.tapToUnlock ? 'toque' : a?.audience?.followerStatus === 'follower' ? 'seguidores' : 'todos';
  let post = a?.platformPostId ? { id: a.platformPostId, titulo: a.postTitle || '' } : null;
  let botoes = (a?.buttons || []).map((b) => ({ titulo: b.title, url: b.url || '' })); if (!botoes.length) botoes = [{ titulo: '', url: '' }];
  // O painel não edita estes recursos do Zernio; avisa em vez de apagar sem dizer nada.
  const especial = !!a && (a.template || a.quickReplies?.length || (a.buttons || []).some((b) => b.type !== 'url') || a.targetType === 'ad' || (a.postId && !a.platformPostId) || (a.audience && (a.audience.minFollowerCount || a.audience.gateEveryone || a.audience.followerStatus === 'non_follower' || (filtro0 === 'seguidores' && a.audience.whenUnknown !== 'verify'))) || a.dmMessageVariations?.length);
  if (especial) { avisar('Esta automação usa recursos que o painel não edita. Mude pelo Zernio para não perder nada.', true); S.vez--; return; }
  const op = (n, v, t, d = '') => `<label class="marca"><input type="radio" name="${n}" value="${v}"> <span>${t}${d ? `<small class="dica">${d}</small>` : ''}</span></label>`;
  moldura(`<div class="cabeca"><h2>${a ? 'Editar automação' : 'Nova automação'}</h2><button class="b leve" id="voltar">Voltar</button></div>
  <form class="editor" novalidate><div>
  ${insta ? `<fieldset class="bloco"><h3>Quando dispara</h3><label class="campo"><span>Situação</span><select name="gatilho">${Object.entries(GATILHOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></fieldset>` : ''}
  <fieldset class="bloco" id="bPost"><h3>Em qual post</h3>${op('escopo', 'post', 'Um post específico')}${op('escopo', 'todos', 'Todos os posts')}<div id="posts"></div><p class="dica">Só valem os comentários feitos depois que a automação está ligada.</p></fieldset>
  <fieldset class="bloco" id="bPal"><h3>Palavra-chave</h3><label class="campo"><span>Palavras, separadas por vírgula</span><input type="text" name="palavras" placeholder="QUERO, GUIA" autocapitalize="characters"><small>Em branco, responde a qualquer mensagem.</small></label>
  <label class="campo"><span>Como comparar</span><select name="modo"><option value="word">Palavra inteira no meio da frase</option><option value="contains">Contém o trecho</option><option value="exact">Mensagem idêntica</option></select></label>
  <label class="marca"><input type="checkbox" name="tolerar"> Aceitar erro de digitação em palavras de 4 letras ou mais</label></fieldset>
  <fieldset class="bloco" id="bPub"><h3>Resposta pública no comentário</h3><label class="campo"><span>1 resposta por linha, até 6</span><textarea name="respostas" rows="4" placeholder="${insta ? 'Te mandei no direct!' : 'O link está na minha bio!'}"></textarea><small>O Zernio alterna as frases. Várias versões parecem menos repetitivas.${insta ? ' Em branco, não responde em público.' : ''}</small></label></fieldset>
  ${insta ? `<fieldset class="bloco"><h3>Mensagem no direct</h3><label class="campo"><span>Mensagem</span><textarea name="dm" rows="5" maxlength="1000"></textarea><small>Escreva {{first_name}} onde quiser o primeiro nome da pessoa. Com botão, até 640 caracteres.</small></label>
  <span class="leg">Botões com link</span><div id="botoes"></div><button type="button" class="link" id="mais">Acrescentar botão</button></fieldset>
  <fieldset class="bloco"><h3>Quem recebe</h3>${op('filtro', 'todos', 'Todo mundo, direto')}${op('filtro', 'toque', 'Todo mundo, com um toque antes', 'A pessoa toca em um botão e recebe o link. É o mais seguro para o link chegar a quem não segue.')}${op('filtro', 'seguidores', 'Só quem me segue', 'Quem não segue recebe primeiro o pedido para seguir.')}
  <div id="porta"><label class="campo"><span>Mensagem antes do link</span><textarea name="portaMsg" rows="3" maxlength="640"></textarea></label><label class="campo"><span>Texto do botão, até 20 caracteres</span><input type="text" name="portaBotao" maxlength="20"></label></div></fieldset>
  <fieldset class="bloco"><h3>Repetição</h3>${op('repetir', 'uma', '1 vez por pessoa')}${op('repetir', 'sempre', 'A cada novo comentário, com intervalo de 24 horas')}<label class="marca" id="lDm"><input type="checkbox" name="tambemDm"> Responder também quem mandar a palavra no direct</label></fieldset>` : ''}
  <fieldset class="bloco"><label class="campo"><span>Nome da automação, só você vê</span><input type="text" name="nome" maxlength="80" placeholder="Guia gratuito"></label></fieldset>
  <p class="falha" role="alert" hidden></p>
  <div class="pe">${a ? '<button class="b" value="salvar">Salvar mudanças</button><button type="button" class="b per" id="apagar">Apagar</button>' : '<button class="b" value="ligar">Salvar e ligar</button><button class="b leve" value="desligada">Salvar desligada</button>'}</div></div>
  <aside class="previa" aria-label="Prévia"></aside></form>`);
  const f = $('form.editor');
  $('#voltar').onclick = () => abrirLista();
  const por = (n, v) => { if (f[n]) f[n].value = v; };
  por('gatilho', a?.trigger || 'comment'); por('escopo', a && !post ? 'todos' : 'post');
  por('palavras', (a?.keywords || []).join(', ')); por('modo', a?.matchMode || 'word'); f.tolerar.checked = a ? !!a.typoTolerance : true;
  por('respostas', [a?.commentReply, ...(a?.commentReplyVariations || [])].filter(Boolean).join('\n')); por('nome', a?.name || '');
  if (insta) {
    por('dm', a?.dmMessage || ''); por('filtro', filtro0); por('repetir', a?.repeatPolicy?.mode === 'every_comment' ? 'sempre' : 'uma'); f.tambemDm.checked = !!a?.alsoMatchInDms;
    por('portaMsg', a?.followGate?.message || ''); por('portaBotao', a?.followGate?.buttonLabel || '');
  }
  const ler = () => {
    const gatilho = insta ? f.gatilho.value : 'comment';
    return { nome: f.nome.value, gatilho, post: gatilho === 'comment' && f.escopo.value === 'post' ? post : null, palavras: f.palavras.value.split(',').map((x) => x.trim()).filter(Boolean), modo: f.modo.value, tolerar: f.tolerar.checked, excluir: a?.excludeKeywords || [],
      respostas: f.respostas.value.split('\n').map((x) => x.trim()).filter(Boolean), dm: f.dm?.value, botoes, filtro: f.filtro?.value, portaMsg: f.portaMsg?.value, portaBotao: f.portaBotao?.value, repetir: f.repetir?.value, tambemDm: !!f.tambemDm?.checked };
  };
  const desenharBotoes = () => {
    if (!insta) return;
    $('#botoes').innerHTML = botoes.map((b, i) => `<div class="botaozinho"><input type="text" data-i="${i}" data-k="titulo" maxlength="20" value="${esc(b.titulo)}" placeholder="Baixar o guia" aria-label="Texto do botão ${i + 1}"><input type="url" inputmode="url" data-i="${i}" data-k="url" value="${esc(b.url)}" placeholder="https://" aria-label="Link do botão ${i + 1}"><button type="button" class="b leve" data-tira="${i}" aria-label="Tirar botão ${i + 1}">Tirar</button></div>`).join('');
    $('#mais').hidden = botoes.length >= 3;
    $$('[data-tira]').forEach((x) => { x.onclick = () => { botoes.splice(+x.dataset.tira, 1); desenharBotoes(); atualizar(); }; });
  };
  const atualizar = () => {
    const d = ler(), comenta = d.gatilho === 'comment';
    $('#bPost').hidden = !comenta; $('#posts').hidden = f.escopo.value !== 'post';
    $('#bPal').hidden = d.gatilho === 'story_mention'; $('#bPub').hidden = !['comment', 'live_comment'].includes(d.gatilho);
    if (insta) {
      $('#porta').hidden = d.filtro === 'todos'; $('#lDm').hidden = !comenta;
      if (d.filtro !== 'todos' && !f.portaMsg.value) { f.portaMsg.value = d.filtro === 'seguidores' ? 'Esse material é só para quem me segue. Me segue e toca no botão abaixo.' : 'Oi, {{first_name}}! Toca no botão para receber o link.'; f.portaBotao.value = d.filtro === 'seguidores' ? 'Já estou seguindo' : 'Quero receber'; }
    }
    const nome = (t) => esc(String(t || '').replace(/\{\{\s*first_name\s*\}\}/g, 'Maria')), bal = (t, bs = []) => `<div class="balao">${nome(t)}${bs.map((x) => `<span class="bt">${esc(x)}</span>`).join('')}</div>`;
    const fala = d.gatilho === 'story_mention' ? 'Menção ao seu perfil no story' : d.palavras[0] || 'Que legal!';
    let h = `<span class="leg">A pessoa ${{ comment: 'comenta', live_comment: 'comenta na live', story_reply: 'responde ao story', story_mention: 'te menciona' }[d.gatilho]}</span><div class="balao dela">${esc(fala)}</div>`;
    if (!$('#bPub').hidden && d.respostas[0]) h += `<span class="leg">Resposta pública</span>${bal(d.respostas[0])}`;
    if (insta) {
      h += '<hr><span class="leg">No direct</span>';
      if (d.filtro !== 'todos') h += bal(f.portaMsg.value, [f.portaBotao.value || 'Quero receber']) + `<div class="balao dela">${esc(f.portaBotao.value || 'Quero receber')}</div>`;
      h += bal(d.dm || 'Sua mensagem aparece aqui.', botoes.map((b) => b.titulo).filter(Boolean));
    }
    $('.previa').innerHTML = h;
  };
  f.oninput = (e) => { const t = e.target; if (t.dataset.k) botoes[+t.dataset.i][t.dataset.k] = t.value; atualizar(); };
  if (insta) $('#mais').onclick = () => { botoes.push({ titulo: '', url: '' }); desenharBotoes(); };
  desenharBotoes(); atualizar();

  const desenharPosts = () => {
    const l = S.posts[conta.id] || [], cx = $('#posts'); if (!cx) return;
    if (post && !l.some((p) => p.id === post.id)) l.unshift({ id: post.id, texto: post.titulo || 'Post escolhido', imagem: '' });
    cx.className = 'posts';
    cx.innerHTML = l.length ? l.map((p) => `<button type="button" data-p="${esc(p.id)}" aria-pressed="${p.id === post?.id}" aria-label="Post: ${esc((p.texto || 'sem legenda').slice(0, 80))}"><span>${esc((p.texto || 'Sem legenda').slice(0, 90))}</span>${/^https:/.test(p.imagem) ? `<img src="${esc(p.imagem)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</button>`).join('') : '<p>Nenhum post encontrado.</p>';
    $$('img', cx).forEach((i) => { i.onerror = () => i.remove(); });
    $$('[data-p]', cx).forEach((b) => { b.onclick = () => { const p = l.find((x) => x.id === b.dataset.p); post = { id: p.id, titulo: p.texto }; $$('[data-p]', cx).forEach((x) => x.setAttribute('aria-pressed', x === b)); }; });
  };
  if (S.posts[conta.id]) desenharPosts();
  else {
    $('#posts').innerHTML = '<p>Buscando seus posts...</p>';
    api('GET', 'posts?conta=' + encodeURIComponent(conta.id)).then((r) => { if (vez !== S.vez) return; S.posts[conta.id] = r.posts; desenharPosts(); })
      .catch((e) => { if (vez === S.vez) $('#posts').innerHTML = `<p class="falha">${esc(e.message)}</p>`; });
  }
  const dizer = (t) => { const p = $('.falha[role=alert]'); p.textContent = t; p.hidden = false; p.scrollIntoView({ block: 'center' }); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const dados = ler(); dados.ativa = e.submitter?.value === 'ligar';
    if (dados.gatilho === 'comment' && f.escopo.value === 'post' && !post) return dizer('Escolha o post ou marque "Todos os posts".');
    if (!dados.palavras.length && dados.gatilho !== 'story_mention' && !confirm('Sem palavra-chave, a automação responde a qualquer mensagem. Continuar?')) return;
    const bs = $$('.pe .b'); bs.forEach((b) => { b.disabled = true; });
    try {
      await api(a ? 'PATCH' : 'POST', a ? 'automacoes/' + a.id : 'automacoes', { conta: conta.id, dados });
      avisar(a ? 'Mudanças salvas.' : dados.ativa ? 'Automação criada e ligada.' : 'Automação salva, ainda desligada.');
      if (vez === S.vez) abrirLista();
    } catch (er) { if (vez === S.vez) { dizer(er.message); bs.forEach((b) => { b.disabled = false; }); } }
  };
  if (a) $('#apagar').onclick = async () => {
    if (!confirm(`Apagar "${a.name}"? Isso não pode ser desfeito.`)) return;
    try { await api('DELETE', 'automacoes/' + a.id); avisar('Automação apagada.'); if (vez === S.vez) abrirLista(); } catch (er) { dizer(er.message); }
  };
}

// ---------- histórico ----------
const ESTADO = { sent: 'Enviada', pending: 'Na fila', failed: 'Falhou', skipped: 'Pulada', gated: 'Esperando o toque' };
function motivo(i) {
  if (i.status === 'gated') return 'O pedido foi enviado e a pessoa ainda não tocou no botão.';
  if (i.status === 'skipped') return i.publico === 'blocked' ? 'A pessoa não segue o perfil.' : 'Não passou na regra. Pode já ter recebido antes.';
  if (i.status === 'failed') return i.gasta ? 'O Instagram recusou a DM. Usar o toque antes do link evita isso.' : 'A rede social recusou o envio.';
  return i.cliques ? `${num(i.cliques)} ${i.cliques === 1 ? 'clique' : 'cliques'} no link` : '';
}
async function historico(a) {
  const vez = ++S.vez;
  moldura('<p class="carregando">Buscando o histórico...</p>');
  try {
    const h = await api('GET', `automacoes/${a.id}/historico`);
    if (vez !== S.vez) return;
    moldura(`<div class="cabeca"><h2>Quem recebeu: ${esc(a.name)}</h2><button class="b leve" id="voltar">Voltar</button></div>
    ${h.semPalavra.total ? `<p class="nota">${num(h.semPalavra.total)} ${h.semPalavra.total === 1 ? 'comentário não tinha' : 'comentários não tinham'} a palavra-chave.${h.semPalavra.exemplos.length ? ' Exemplos: ' + h.semPalavra.exemplos.map((x) => `"${esc(x.slice(0, 60))}"`).join(', ') + '.' : ''}</p>` : ''}
    ${h.itens.length ? `<div class="tab">${h.itens.map((i) => `<div class="reg"><p><b>${i.usuario ? '@' + esc(i.usuario) : 'Sem nome'}</b> ${esc(i.texto)}</p><span class="q">${i.data ? new Date(i.data).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</span><p><span class="st ${esc(i.status)}">${ESTADO[i.status] || esc(i.status)}</span> ${motivo(i)}</p></div>`).join('')}</div>${h.total > h.itens.length ? `<p class="dica">Mostrando os ${h.itens.length} mais recentes de ${num(h.total)}.</p>` : ''}` : '<div class="vazio"><h2>Ninguém ainda</h2><p>Quando alguém comentar a palavra, aparece aqui.</p></div>'}`);
    $('#voltar').onclick = () => abrirLista();
  } catch (e) { if (vez === S.vez) problema(e); }
}

// ---------- início ----------
if (!firebaseConfig.apiKey) app.innerHTML = '<div class="entrar"><h1>Painel Direct<i></i></h1><p>Falta ligar o painel ao Firebase.</p></div>';
else {
  auth = getAuth(initializeApp(firebaseConfig));
  onAuthStateChanged(auth, (u) => { const v = S.vez; zerar(); S.vez = v + 1; if (u) iniciar(); else telaEntrar(); });
}
