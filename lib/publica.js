// Publicacao do site: dominio adiantado, gatilho "aprovou", etapas e entrega no grupo do cliente.
// A tarefa automatica do Claude separa o site e sobe no GitHub. O que precisa do Chrome do dono (Registro.br, Search Console,
// Analytics, PDF e video) continua numa conversa com o Claude: o robo avisa no grupo com o texto pronto para colar.
import crypto from 'node:crypto';
import { PREFIXO, trocaSe } from '../api/_banco.js';
import { K as KF, SITE, avisar, abre } from './formulario.js';
import { lerSite, lerCfg } from './site.js';
import { ler as lerContrato, podePublicar, valeContrato } from './contratos.js';

export const KPUB = { p: PREFIXO + 'pub:', run: PREFIXO + 'pubrun:', ent: PREFIXO + 'pub:entregas', tick: PREFIXO + 'pub:tick' };
const BASE = process.env.CLAUDE_FIRE_TESTE || '';
const PREVIA = /^https:\/\/eliel2439-lang\.github\.io\/previas\/([A-Za-z0-9._-]{1,80})\/?$/;
const ARQ = /^https:\/\/eliel2439-lang\.github\.io\/previas\/entregas\/[A-Za-z0-9._\/-]{1,160}\.(?:pdf|mp4)$/;
const DUAS_H = 2 * 36e5;
const nomeP = p => p.client || p.name || 'Cliente';
const sem = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const limpo = (v, n) => String(v || '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n);
const real = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const br = d => /^\d{4}-\d{2}-\d{2}/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) : '';

export const ETAPAS = { falta: 'falta resolver', preparando: 'preparando', login: 'esperando meu login', dominio: 'esperando o domínio', noar: 'no ar', pdf: 'fazendo PDF e vídeo', ok: 'esperando meu ok', enviando: 'enviando ao cliente', entregue: 'entregue', parou: 'parou' };
export const SIT_DOM = { a_comprar: 'a comprar', comprado: 'comprado', preparando: 'preparando (2 horas)', pronto: 'pronto', ligado: 'ligado' };
export const arrumaDom = t => { const d = sem(t).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[\/\s].*$/, '').replace(/[.,;:]+$/, ''); return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]{2,24}){1,3}$/.test(d) ? d : ''; };
export const repoDe = d => d.replace(/\./g, '-');

export async function lerPub(c, pid) { try { return JSON.parse(await c.get(KPUB.p + pid)) || null; } catch (e) { return null; } }
const gravaPub = (c, pid, o) => c.set(KPUB.p + pid, JSON.stringify(o));
const textoColar = (p, o) => `Coloca no ar o site do ${nomeP(p)} e continua de onde parou. Ficha: ${SITE}/api/publica?k=${o.run}`;

// Muda um projeto no banco sem passar por cima de quem salvou no mesmo instante.
async function mudaProjeto(c, pid, fn) {
  for (let i = 0; i < 6; i++) {
    const t = await c.get(KF.proj), db = t ? abre(t) : null, p = db?.projects?.find(x => x.id === pid); if (!p) return null;
    if (fn(p) === false) return p; p.u = Date.now();
    if (await trocaSe(c, KF.proj, t, JSON.stringify(db))) return p;
  }
  return null;
}
async function projetos(c) { const t = await c.get(KF.proj); return t ? abre(t)?.projects || [] : []; }
function acha(ls, alvo) {
  const a = sem(alvo).replace(/\s+/g, ' ').trim(), vivos = ls.filter(p => p.status !== 'complete');
  const igual = vivos.filter(p => sem(nomeP(p)) === a); if (igual.length === 1) return igual;
  return vivos.filter(p => { const n = sem(nomeP(p)); return n === a || n.split(' ').includes(a) || n.includes(a); });
}
// Dominio que o cliente informou no formulario (quando o dono ainda nao escreveu nenhum).
async function domDoForm(c, pid) {
  try { const cod = await c.hGet(KF.idx, pid); if (!cod) return ''; const S = JSON.parse(await c.get(KF.form + cod))?.dados || {}; return arrumaDom(S.temdom === 'Sim' ? S.dom : /\.br$/.test(S.domesc || '') ? S.domesc : ''); } catch (e) { return ''; }
}
// Projeto que entra no contrato automatico so publica com contrato assinado ou liberado pelo dono.
async function contratoOk(c, p) { if (!valeContrato(p)) return true; const o = await lerContrato(c, p.id); return !!o && podePublicar(o); }
async function previaDe(c, p) { const s = await lerSite(c, p.id); return PREVIA.test(p.pubPrevia || '') ? p.pubPrevia : s?.estado === 'pronto' && PREVIA.test(s.link || '') ? s.link : ''; }

// ----- comandos escritos no grupo ou no painel -----
// Devolve a resposta (texto) ou null quando a mensagem nao e sobre dominio, publicacao ou entrega.
export async function comando(c, texto, { agora = Date.now(), simular = false, cit = '', painel = false } = {}) {
  const orig = String(texto || '').replace(/\s+/g, ' ').trim(), b = sem(orig).replace(/[.!?]+$/g, '');
  const ls = await projetos(c);
  const um = (alvo, fn) => { const r = acha(ls, alvo); return !r.length ? `Não achei projeto aberto para "${alvo}".` : r.length > 1 ? `Achei mais de um: ${r.map(nomeP).join(', ')}. Repita com o nome completo.` : fn(r[0]); };
  let m;
  // "comprei o dominio do Silva: silva.com.br" / "dominio do Silva e silva.com.br, na conta do cliente, ja tem e-mail"
  m = b.match(/^(comprei|registrei|o cliente comprou|cliente comprou)? ?(?:o )?dominio (?:d[oae] )?(.+?)(?: e| sera| vai ser|:| =| -) ?((?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}\S*)(.*)$/);
  if (m) {
    const d = arrumaDom(m[3]); if (!d) return 'Não entendi o domínio. Exemplo: comprei o domínio do Silva: silvaadvocacia.com.br';
    const resto = m[4] || '', comprou = !!m[1], onde = /conta do cliente|no nome do cliente|do cliente/.test(resto) || /cliente comprou/.test(m[1] || '') ? 'cliente' : /fora do registro|outro lugar|hostgator|hostinger|uol|godaddy|locaweb|cloudflare/.test(resto) ? 'fora' : /minha conta/.test(resto) ? 'minha' : '';
    const uso = /ja tem (?:site|e-?mail)|em uso|site antigo|ja (?:esta|ta) no ar/.test(resto) ? 'em_uso' : /novo|nunca (?:usou|teve)/.test(resto) ? 'novo' : '';
    return um(m[2].trim(), async p => {
      if (simular) return `(domínio de ${nomeP(p)}: ${d})`;
      const p2 = await mudaProjeto(c, p.id, x => { const a = x.dom || {}; const troca = !!a.nome && a.nome !== d, o2 = onde || (troca ? '' : a.onde) || 'minha', u2 = uso || (troca ? '' : a.uso) || 'novo'; x.dom = { nome: d, onde: o2, uso: u2, sit: comprou || u2 === 'em_uso' || o2 !== 'minha' ? (troca || !a.sit || a.sit === 'a_comprar' ? 'comprado' : a.sit) : (troca ? 'a_comprar' : a.sit || 'a_comprar'), em: agora }; if (!troca && a.prepEm) { x.dom.prepEm = a.prepEm; if (a.avisou) x.dom.avisou = a.avisou; } });
      if (!p2) return 'Não consegui gravar agora. Tente de novo.';
      const D = p2.dom, l = [`*Domínio de ${nomeP(p2)}: ${d}*`, `${D.onde === 'cliente' ? 'Na conta do cliente' : D.onde === 'fora' ? 'Fora do Registro.br' : 'Na sua conta do Registro.br'} · ${D.uso === 'em_uso' ? 'em uso (tem site ou e-mail): não mexo em nada antes da publicação' : 'novo'} · ${SIT_DOM[D.sit]}`];
      if (D.sit === 'a_comprar') l.push(`Quando comprar, escreva: comprei o domínio do ${nomeP(p2)}: ${d}`);
      if (D.uso !== 'em_uso' && D.onde !== 'fora' && D.sit === 'comprado') l.push(await contratoOk(c, p2) ? `Para adiantar as 2 horas do Registro.br, cole numa conversa com o Claude:\nAtiva o modo avançado do DNS do domínio ${d} (projeto ${nomeP(p2)}) e me chama para o login do Registro.br. Quando ativar, eu aviso aqui: "DNS do ${nomeP(p2)} em preparo".` : 'O contrato ainda não está assinado: o domínio só é adiantado depois da assinatura, ou se você escrever "liberar site do ' + nomeP(p2) + ' sem contrato".');
      const r = await tenta(c, p2, agora, 'dominio'); if (r) l.push(r);
      return l.join('\n');
    });
  }
  // "dns do Silva em preparo" / "ativei o modo avancado do Silva"
  m = b.match(/^(?:dns|dominio|modo avancado) (?:d[oae] )?(.+?) (?:em preparo|preparando|ativado|ativo)$/) || b.match(/^ativei o (?:modo avancado|dns)(?: do dns)? (?:d[oae] )?(.+)$/);
  if (m) return um(m[1].trim(), async p => {
    if (!p.dom?.nome) return `${nomeP(p)} ainda não tem domínio informado.`;
    if (simular) return `(DNS de ${nomeP(p)} em preparo)`;
    await mudaProjeto(c, p.id, x => { x.dom = { ...x.dom, sit: 'preparando', prepEm: agora }; delete x.dom.avisou; });
    const h = new Date(agora + DUAS_H - 3 * 36e5).toISOString().slice(11, 16);
    return `*DNS de ${nomeP(p)} em preparo*\nO Registro.br libera em até 2 horas (por volta das ${h}). Eu aviso aqui quando passar.`;
  });
  // "dominio do Silva pronto" / "dominio do Silva ligado"
  m = b.match(/^(?:dns|dominio) (?:d[oae] )?(.+?) (pronto|liberado|liberou|ligado|no ar)$/);
  if (m) return um(m[1].trim(), async p => {
    if (!p.dom?.nome) return `${nomeP(p)} ainda não tem domínio informado.`;
    const sit = /ligado|no ar/.test(m[2]) ? 'ligado' : 'pronto'; if (simular) return `(domínio de ${nomeP(p)}: ${SIT_DOM[sit]})`;
    await mudaProjeto(c, p.id, x => { x.dom = { ...x.dom, sit, avisou: agora }; });
    return `*Domínio de ${nomeP(p)}: ${SIT_DOM[sit]}*`;
  });
  // "grupo do Silva: Site Silva Advocacia"
  m = orig.match(/^grupo (?:d[oae] )?(?:cliente )?(.+?)\s*[:=]\s*(.{2,80})$/i);
  if (m) return um(m[1].trim(), async p => {
    const g = m[2].trim(); if (simular) return `(grupo de ${nomeP(p)}: ${g})`;
    await mudaProjeto(c, p.id, x => { x.grupoCliente = g; });
    return `*Grupo do cliente ${nomeP(p)}: ${g}*\nA entrega só sai nesse grupo, com o nome exatamente assim, e só depois do seu ok.`;
  });
  // "previa do Silva: https://eliel2439-lang.github.io/previas/silva/" (site que nao foi montado pela tarefa automatica)
  m = orig.match(/^(?:pr[eé]via|site final|arquivo final) (?:d[oae] )?(.+?)\s*[:=]\s*(https:\/\/\S+)$/i);
  if (m) return um(m[1].trim(), async p => {
    const u = m[2].replace(/[.,;]+$/, ''); if (!PREVIA.test(u)) return 'O link tem que ser de https://eliel2439-lang.github.io/previas/<pasta>/.';
    if (simular) return `(prévia de ${nomeP(p)}: ${u})`;
    const p2 = await mudaProjeto(c, p.id, x => { x.pubPrevia = u; });
    const r = p2 ? await tenta(c, p2, agora, 'previa') : ''; return `*Site final de ${nomeP(p)} anotado*\n${u}` + (r ? '\n' + r : '');
  });
  // "publicar o site do Silva" / "coloca o Silva no ar": tenta de novo depois de resolver o que faltava
  m = b.match(/^(?:pode )?(?:publicar|publica|colocar|coloca|por|poe|bota|botar) (?:o )?(?:site (?:d[oae] )?)?(.+?)(?: no ar)?$/);
  if (m && /\b(publica|no ar)/.test(b) && !/\bsem (?:o )?contrato$/.test(b)) return um(m[1].replace(/^(?:o|a) /, '').trim(), async p => {
    if (!painel) return `A publicação começa pelo painel do dia: botão "Colocar no ar" no projeto do ${nomeP(p)}, ou fale isso no painel.`;
    if (simular) return `*Colocar o site do ${nomeP(p)} no ar?*`;
    if (!p.steps?.aprovacao?.done) return `${nomeP(p)} ainda não aprovou o site. Quando aprovar, escreva: ${nomeP(p)} aprovou`;
    return (await tenta(c, p, agora, 'pedido', true)) || `A publicação de ${nomeP(p)} já está em andamento.`;
  });
  // "ok" em cima do aviso de entrega: manda no grupo do cliente
  m = b.match(/^(?:ok|pode enviar|pode mandar|envia|manda|pode entregar|entrega)(?: (?:a )?entrega)?(?: (?:d[oae] |para (?:o |a )?|pro |pra )?(.+))?$/);
  if (m && !/\bcontrato\b/.test(b)) {
    const esp = []; for (const p of ls.filter(x => x.status !== 'complete')) { const o = await lerPub(c, p.id); if (o?.etapa === 'ok') esp.push([p, o]); }
    if (!esp.length) return null;                                               // sem entrega esperando: nao e comigo
    // Vale o "ok" respondido em cima do aviso de entrega (a mensagem citada traz o cliente) ou o "ok" com o nome. "ok" solto nao envia nada.
    let al = esp;
    if (m[1]) { const r = acha(esp.map(x => x[0]), m[1].trim()); al = esp.filter(x => r.includes(x[0])); if (!al.length) return null; }
    else { const q = sem(cit); if (!/pronto para entregar/.test(q)) return esp.length && b !== 'ok' ? `Para mandar ao cliente, responda ok em cima do aviso "pronto para entregar" ou escreva: ok ${nomeP(esp[0][0])}` : null; al = esp.filter(x => q.includes('site do ' + sem(nomeP(x[0])) + ' pronto')); if (!al.length) return null; }
    if (al.length > 1) return `Tem mais de uma entrega esperando: ${al.map(x => nomeP(x[0])).join(', ')}. Escreva: ok ${nomeP(al[0][0])}`;
    const [p, o] = al[0];
    if (!p.grupoCliente) return `Falta escolher o grupo do cliente. Escreva: grupo do ${nomeP(p)}: <nome exato do grupo no WhatsApp>\nDepois responda ok de novo.`;
    if (simular) return `(manda a entrega de ${nomeP(p)} no grupo ${p.grupoCliente})`;
    const id = 'e' + p.id.slice(-10) + (o.v || 1);
    await c.hSet(KPUB.ent, id, JSON.stringify({ id, pid: p.id, t: agora, grupo: p.grupoCliente, cliente: nomeP(p), textos: [o.mensagem, o.links.site].filter(Boolean), arquivos: [o.links.pdf && { url: o.links.pdf, nome: `Relatório de Finalização do Site - ${nomeP(p)}.pdf`, tipo: 'application/pdf' }, o.links.video && { url: o.links.video, nome: `Site ${nomeP(p)}.mp4`, tipo: 'video/mp4' }].filter(Boolean) }));
    Object.assign(o, { etapa: 'enviando', okEm: agora, entId: id }); await gravaPub(c, p.id, o);
    return `*Entrega de ${nomeP(p)} liberada*\nVou mandar no grupo "${p.grupoCliente}" e aviso aqui quando sair.`;
  }
  return null;
}

// ----- gatilho: o cliente aprovou -----
// Confere o que precisa e chama a tarefa do Claude. Devolve a frase para o dono ('' quando nao ha o que dizer).
export async function tenta(c, p, agora = Date.now(), motivo = '', forcar = false) {
  if (!p?.steps?.aprovacao?.done) return '';
  const antes = await lerPub(c, p.id);
  if (!antes && !forcar) return '';                                            // so comeca quando o dono manda pelo painel; depois disso, retoma sozinha quando o que faltava chega
  if (antes && !['falta', 'parou'].includes(antes.etapa)) return motivo === 'aprovou' ? `A publicação de ${nomeP(p)} já começou (${ETAPAS[antes.etapa]}). Não comecei de novo.` : '';
  if (antes?.etapa === 'parou' && !forcar) return '';
  const falta = [];
  if (!(await contratoOk(c, p))) falta.push(`contrato assinado (ou escreva: liberar site do ${nomeP(p)} sem contrato)`);
  const dom = p.dom?.nome || await domDoForm(c, p.id); if (!dom) falta.push(`domínio (escreva: domínio do ${nomeP(p)}: exemplo.com.br)`);
  const previa = await previaDe(c, p); if (!previa) falta.push(`arquivo final do site (escreva: prévia do ${nomeP(p)}: <link da prévia>)`);
  if (falta.length) {
    const o = { ...(antes || {}), etapa: 'falta', falta, em: agora, v: antes?.v || 0 }; await gravaPub(c, p.id, o);
    return `*Publicação de ${nomeP(p)} não começou.* Falta:\n${falta.map(f => '• ' + f).join('\n')}\nQuando resolver, ela começa sozinha.`;
  }
  if (!(await c.set(PREFIXO + 'pub:trava:' + p.id, '1', { NX: true, EX: 120 }))) return '';
  const run = crypto.randomBytes(24).toString('base64url'), o = { etapa: 'preparando', em: agora, run, dominio: dom, repo: repoDe(dom), previa, v: (antes?.v || 0) + 1, hist: [['preparando', agora]] };
  await c.set(KPUB.run + run, p.id, { EX: 60 * 86400 });
  if (!p.dom?.nome) await mudaProjeto(c, p.id, x => { x.dom = { nome: dom, onde: 'minha', uso: 'novo', sit: 'a_comprar', em: agora, ...(x.dom || {}) }; });
  const r = await dispara(c, `Tarefa: colocar no ar\nCliente: ${nomeP(p)}\nDomínio: ${dom}\nFicha: ${SITE}/api/publica?k=${run}`);
  if (r.conversa) o.conversa = r.conversa;
  if (!r.ok) { o.semTarefa = r.erro; }
  await gravaPub(c, p.id, o);
  return r.ok ? `*Publicação de ${nomeP(p)} começou*\nO Claude está separando o site e subindo no GitHub (${dom}). Eu aviso quando precisar de você.`
    : `*Publicação de ${nomeP(p)}: a tarefa automática não começou* (${r.erro}).\nCole numa conversa com o Claude:\n${textoColar(p, o)}`;
}
async function dispara(c, texto) {
  const cfg = await lerCfg(c); if (!cfg.url || !cfg.chave) return { erro: 'falta ligar o Claude em Ajustes' };
  try {
    const r = await fetch(BASE || cfg.url, { method: 'POST', signal: AbortSignal.timeout(25000), headers: { Authorization: 'Bearer ' + cfg.chave, 'anthropic-beta': 'experimental-cc-routine-2026-04-01', 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' }, body: JSON.stringify({ text: texto }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, conversa: /^https:\/\/claude\.ai\//.test(d.claude_code_session_url || '') ? d.claude_code_session_url : '' };
    return { erro: r.status === 401 || r.status === 403 ? 'a chave do Claude não vale mais' : r.status === 429 ? 'o Claude chegou no limite de uso agora' : 'o Claude respondeu com erro ' + r.status };
  } catch (e) { return { erro: 'o Claude não respondeu' }; }
}

// ----- lado do Claude (tarefa automatica ou conversa): le a ficha e conta em que etapa esta -----
export async function fichaPub(c, k) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(k || '')) return null;
  const pid = await c.get(KPUB.run + k); if (!pid) return null;
  const p = (await projetos(c)).find(x => x.id === pid), o = await lerPub(c, pid); if (!p || !o || o.run !== k) return null;
  return { p, o };
}
export async function dadosPub(c, x) {
  const { p, o } = x, D = p.dom || {};
  return { cliente: nomeP(p), servico: p.service, dominio: o.dominio, registro: D.onde || 'minha', uso: D.uso || 'novo', situacaoDominio: D.sit || 'comprado', dnsEmPreparoDesde: D.prepEm || 0,
    previa: o.previa, pastaPrevia: (o.previa.match(PREVIA) || [])[1] || '', repositorio: 'eliel2439-lang/' + o.repo, pastaNoAr: 'no-ar/' + o.repo, pastaEntrega: 'entregas/' + o.repo,
    etapa: o.etapa, etapaNome: ETAPAS[o.etapa], feito: o.feito || {}, anotacoes: o.notas || {}, contratoOk: await contratoOk(c, p), grupoCliente: p.grupoCliente || '', telefone: p.phone || '',
    regras: 'Senha e código quem digita é o Eliel, no Chrome. Nunca publicar com erro aberto. Domínio em uso: guardar o DNS antigo e não derrubar o e-mail. Nada vai ao cliente: a entrega sai pelo Gestão 360 depois do ok do Eliel.' };
}
// b = { k, etapa, ... } vindo do Claude. Devolve '' ou a frase do erro.
export async function atualiza(c, x, b, agora = Date.now()) {
  const { p, o } = x, nome = nomeP(p), e = String(b.etapa || '');
  if (['enviando', 'entregue'].includes(o.etapa)) return 'Esta publicação já foi liberada para entrega.';
  const passa = (etapa, extra = {}) => { Object.assign(o, extra, { etapa, em: agora }); (o.hist = o.hist || []).push([etapa, agora]); delete o.semTarefa; };
  if (b.feito && typeof b.feito === 'object') o.feito = { ...(o.feito || {}), ...Object.fromEntries(Object.entries(b.feito).slice(0, 30).map(([k, v]) => [limpo(k, 30), limpo(v, 200)])) };
  if (b.notas && typeof b.notas === 'object') o.notas = { ...(o.notas || {}), ...Object.fromEntries(Object.entries(b.notas).slice(0, 30).map(([k, v]) => [limpo(k, 30), limpo(v, 300)])) };
  if (e === 'anota') { await gravaPub(c, p.id, o); return ''; }                       // so guarda onde parou, sem aviso
  if (e === 'subiu') {                                                                // separou e subiu no GitHub: agora precisa do Chrome do dono
    const novo = o.etapa === 'preparando'; passa('login'); await gravaPub(c, p.id, o);
    if (novo) await avisar(c, 'pu' + o.run.slice(0, 8) + 's', `*Site do ${nome} separado e no GitHub*\n${limpo(b.resumo, 300) || ''}\nAgora precisa do seu Chrome (Registro.br, Search Console e Analytics). Cole numa conversa com o Claude:\n${textoColar(p, o)}`.replace(/\n\n/g, '\n'));
    return '';
  }
  if (e === 'login') { const novo = o.etapa !== 'login' || b.avisar === true; passa('login'); await gravaPub(c, p.id, o); if (novo && b.motivo) await avisar(c, 'pu' + o.run.slice(0, 8) + 'l' + agora, `*Publicação de ${nome}: preciso do seu login*\n${limpo(b.motivo, 300)}`); return ''; }
  if (e === 'dominio') { passa('dominio'); await gravaPub(c, p.id, o); await mudaProjeto(c, p.id, y => { if (y.dom?.sit !== 'preparando') { y.dom = { ...(y.dom || { nome: o.dominio }), sit: 'preparando', prepEm: agora }; delete y.dom.avisou; } }); return ''; }
  if (e === 'noar') {
    if (!new RegExp('^https://' + o.dominio.replace(/\./g, '\\.') + '/?$').test(b.site || '')) return 'O endereço do site tem que ser https://' + o.dominio + '/';
    passa('noar', { links: { ...(o.links || {}), site: 'https://' + o.dominio + '/' } }); await gravaPub(c, p.id, o);
    await mudaProjeto(c, p.id, y => { y.dom = { ...(y.dom || { nome: o.dominio }), sit: 'ligado' }; }); return '';
  }
  if (e === 'pdf') { passa('pdf'); await gravaPub(c, p.id, o); return ''; }
  if (e === 'pronto') {
    const L = b.links || {}; if (!o.links?.site) return 'Falta avisar que o site está no ar (etapa noar) antes de terminar.';
    if (!ARQ.test(L.pdf || '') || !/\.pdf$/.test(L.pdf)) return 'O PDF tem que estar em https://eliel2439-lang.github.io/previas/entregas/.../arquivo.pdf';
    if (L.video && (!ARQ.test(L.video) || !/\.mp4$/.test(L.video))) return 'O vídeo tem que estar em https://eliel2439-lang.github.io/previas/entregas/.../arquivo.mp4';
    if (L.painel && !/^https:\/\/(?:lookerstudio|datastudio)\.google\.com\/\S{5,200}$/.test(L.painel)) return 'O link do painel tem que ser do Looker Studio.';
    const msg = limpo(String(b.mensagem || '').replace(/\r/g, ''), 1800); if (msg.length < 40) return 'Falta a mensagem de entrega.';
    passa('ok', { links: { site: o.links.site, pdf: L.pdf, video: L.video || '', painel: L.painel || '' }, mensagem: String(b.mensagem).replace(/\r/g, '').trim().slice(0, 1800), resumo: limpo(b.resumo, 400) }); await gravaPub(c, p.id, o);
    await avisar(c, 'pu' + o.run.slice(0, 8) + 'k' + o.v, [`*Site do ${nome} pronto para entregar*`, `Site: ${o.links.site}`, `PDF: ${o.links.pdf}`, o.links.video && `Vídeo: ${o.links.video}`, o.links.painel && `Painel de visitas: ${o.links.painel}`, o.resumo, '', 'Mensagem de entrega:', o.mensagem, '', p.grupoCliente ? `Responda *ok* em cima desta mensagem (ou escreva: ok ${nome}) para eu mandar no grupo "${p.grupoCliente}".` : `Escolha o grupo: grupo do ${nome}: <nome exato do grupo>. Depois responda *ok* em cima desta mensagem (ou escreva: ok ${nome}).`].filter(x => x !== false && x !== undefined && x !== null).join('\n').slice(0, 1480));
    return '';
  }
  if (e === 'parou') { passa('parou', { erro: limpo(b.motivo, 400) }); await gravaPub(c, p.id, o); await avisar(c, 'pu' + o.run.slice(0, 8) + 'x' + agora, `*A publicação do ${nome} parou*\n${o.erro || 'Veja a conversa.'}\nNada foi entregue. Para continuar depois de resolver, cole numa conversa com o Claude:\n${textoColar(p, o)}`); return ''; }
  return 'Etapa inválida.';
}

// ----- entrega no grupo do cliente (a extensao busca, envia e confirma) -----
export async function entregas(c, agora = Date.now()) {
  const out = []; for (const t of Object.values(await c.hGetAll(KPUB.ent))) { try { const e = JSON.parse(t); if (agora - e.t < 3 * 864e5 && !e.feito) out.push(e); } catch (x) {} }
  return out.sort((a, b) => a.t - b.t).slice(0, 3);
}
export async function entregaFeita(c, id, r, agora = Date.now()) {
  const t = await c.hGet(KPUB.ent, String(id)); if (!t) return false; const e = JSON.parse(t); if (e.feito) return true;
  const o = await lerPub(c, e.pid), p = (await projetos(c)).find(x => x.id === e.pid); if (!o || !p) { await c.hDel(KPUB.ent, e.id); return false; }
  if (r.ok) {
    e.feito = agora; await c.hSet(KPUB.ent, e.id, JSON.stringify(e)); Object.assign(o, { etapa: 'entregue', entregueEm: agora }); (o.hist = o.hist || []).push(['entregue', agora]); await gravaPub(c, p.id, o);
    await mudaProjeto(c, p.id, y => { y.steps = y.steps || {}; for (const k of ['noar', 'entrega']) if (!y.steps[k]?.done) y.steps[k] = { done: true, at: agora }; y.publish = y.publish || {}; if (!y.publish.publicationDate) y.publish.publicationDate = new Date(agora - 3 * 36e5).toISOString().slice(0, 10); });
    let rec = ''; try { const tx = abre(await c.get(PREFIXO + 'transacoes')) || [], ab = tx.filter(t => t.projetoId === p.id && t.tipo === 'Entrada' && !t.pago); rec = ab.length ? '\nA receber: ' + ab.map(t => `${real(t.valor)}${br(t.dataVencimento) ? ' (vence ' + br(t.dataVencimento) + ')' : ''}`).join(' · ') : '\nNão há pagamento em aberto deste projeto.'; } catch (x) {}
    await avisar(c, 'pu' + o.run.slice(0, 8) + 'e', `*Site do ${nomeP(p)} entregue no grupo "${e.grupo}"*${r.obs ? '\nAtenção: ' + limpo(r.obs, 280) : ''}${rec}`);
  } else {
    await c.hDel(KPUB.ent, e.id); Object.assign(o, { etapa: 'ok' }); await gravaPub(c, p.id, o);
    await avisar(c, 'pu' + o.run.slice(0, 8) + 'n' + agora, `*Não mandei a entrega do ${nomeP(p)}*\n${limpo(r.motivo, 300) || 'O grupo não abriu.'}\nNada foi enviado ao cliente. Confira o nome do grupo (grupo do ${nomeP(p)}: <nome exato>) e responda ok de novo.`);
  }
  return true;
}

// Botao "Colocar no ar" do painel (depois de confirmado). Devolve [erro, frase].
export async function comeca(c, pid, agora = Date.now()) {
  const p = (await projetos(c)).find(x => x.id === String(pid || '')); if (!p) return ['Projeto não encontrado.', ''];
  if (!['site', 'both', 'site_ig', 'todos'].includes(p.service)) return ['Este projeto não tem site.', ''];
  if (!p.steps?.aprovacao?.done) return [`${nomeP(p)} ainda não aprovou o site.`, ''];
  return ['', (await tenta(c, p, agora, 'pedido', true)) || `A publicação de ${nomeP(p)} já está em andamento.`];
}

// ----- de tempos em tempos: as 2 horas do Registro.br -----
export async function tick(c, agora = Date.now()) {
  for (const p of await projetos(c)) {
    // A tarefa automatica nao deu noticia em 40 minutos: avisa uma vez, com o texto para continuar numa conversa.
    if (p.status !== 'complete' && p.steps?.aprovacao?.done) { const o = await lerPub(c, p.id); if (o?.etapa === 'preparando' && !o.semTarefa && !Object.keys(o.feito || {}).length && agora - o.em > 40 * 60e3) { o.semTarefa = 'sem resposta em 40 minutos'; await gravaPub(c, p.id, o); await avisar(c, 'pu' + o.run.slice(0, 8) + 't', `*Publicação de ${nomeP(p)}: a tarefa automática não deu notícia*\nCole numa conversa com o Claude para fazer por lá:\n${textoColar(p, o)}`); } }
    if (p.status === 'complete' || p.dom?.sit !== 'preparando' || p.dom.avisou || !p.dom.prepEm || agora - p.dom.prepEm < DUAS_H) continue;
    await mudaProjeto(c, p.id, y => { if (y.dom) y.dom.avisou = agora; });
    const o = await lerPub(c, p.id), cola = o && !['falta', 'entregue'].includes(o.etapa) ? textoColar(p, o) : `Confere se o DNS do domínio ${p.dom.nome} (projeto ${nomeP(p)}) já liberou no Registro.br. Se liberou, me diz para eu escrever "domínio do ${nomeP(p)} pronto".`;
    await avisar(c, 'pd' + p.id.slice(-10) + p.dom.prepEm, `*Passaram as 2 horas do domínio do ${nomeP(p)}*\n${p.dom.nome}\nCole numa conversa com o Claude para conferir e continuar:\n${cola}`);
  }
}

// ----- painel do dia: situacao do dominio e da publicacao de cada projeto -----
export async function situacaoPub(c, p) {
  const D = p.dom, o = await lerPub(c, p.id), out = {};
  if (D?.nome) out.dom = { nome: D.nome, sit: SIT_DOM[D.sit] || D.sit || '', onde: D.onde === 'cliente' ? 'conta do cliente' : D.onde === 'fora' ? 'fora do Registro.br' : 'sua conta', uso: D.uso === 'em_uso' ? 'em uso' : 'novo' };
  if (o) out.pub = { k: o.etapa, t: ETAPAS[o.etapa] || o.etapa, falta: o.etapa === 'falta' ? o.falta || [] : [], erro: o.etapa === 'parou' ? o.erro || '' : '', colar: ['preparando', 'login', 'dominio', 'noar', 'pdf', 'parou'].includes(o.etapa) ? textoColar(p, o) : '', conversa: o.conversa || '', site: o.links?.site || '' };
  if (p.grupoCliente) out.grupo = p.grupoCliente;
  return out.dom || out.pub || out.grupo ? out : null;
}
