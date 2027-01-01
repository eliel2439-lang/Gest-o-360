// Entrada do grupo Financeiro do WhatsApp. So aceita pedido assinado pelo servidor do Painel de Prospeccao,
// que ja conferiu o Acesso 1. Cada mensagem vale uma vez so, mesmo se chegar repetida.
import crypto from 'node:crypto';
import { banco, PREFIXO, trocaSe } from './_banco.js';
import { sincronizar } from './comissao.js';
import { regra, firmeza, valida, executar, completa, AJUDA } from '../lib/robo.js';
import { relatorio } from '../lib/relatorio.js';
import { linkPlano, codigoPlano, novasTarefas, montaPlano } from '../lib/plano.js';
import { criaReuniao } from '../lib/agenda.js';
import { ler as lerContrato, liberar, liberaSite, seMudou, lembrar, valeContrato, podePublicar } from '../lib/contratos.js';
import { formDe } from '../lib/formulario.js';
import { entender } from '../lib/frase-venda.js';
import { codigoDoProjeto, linkDe, tipoDe, lerForm, pegarAvisos, avisosFeitos, avisar } from '../lib/formulario.js';
import { comando as comandoPub, tenta as tentaPub, tick as tickPub, entregas, entregaFeita } from '../lib/publica.js';
import { comando as comandoGoo } from '../lib/google.js';
import { lerMeta, planoDo, fraseMeta, paraRelatorio } from '../lib/metas.js';

const K = { proj: PREFIXO + 'g360_projetos_v3', tx: PREFIXO + 'transacoes', metas: PREFIXO + 'metas', plano: PREFIXO + 'metas_plano', vend: PREFIXO + 'vendedores', est: PREFIXO + 'robo:estado', trava: PREFIXO + 'robo:trava' };
const diaSP = ms => new Date(ms - 3 * 36e5).toISOString().slice(0, 10);
const vazio = () => ({ version: 2, projects: [], logs: [], timer: null, settings: { dailyHours: 6, hourCost: 45 }, events: [], deleted: {} });
function abre(v) { let o = v; for (let i = 0; i < 2 && typeof o === 'string'; i++) o = JSON.parse(o); return o; }

function assinado(ts, texto, sig) {
  if (!(Math.abs(Date.now() - Number(ts)) < 5 * 60e3)) return false;
  let senha = ''; try { senha = decodeURIComponent(new URL(process.env.G360_REDIS_URL).password); } catch (e) {}
  if (!senha) return false;
  const chave = crypto.createHmac('sha256', senha).update('g360-grupo-v1').digest();
  const a = Buffer.from(crypto.createHmac('sha256', chave).update(ts + '.' + texto).digest('hex')), b = Buffer.from(String(sig || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const nomeEstranho = n => { const b = String(n).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), p = b.split(/\s+/).filter(Boolean); return p.length > 6 || /\d{3,}/.test(b) || /\b(eu|quero|queria|voce|ele|ela|que|pra|para|foi|vai|vou|tem|nao|sim|hoje|amanha|ontem|site|google|valor|prazo|pagamento|entrega|vendedor|cliente|nome|fechou|fechei|vendeu|vendi|pediu|falou|disse|isso|aqui|ai|la|mano|porra|lancar|lanca|reais|dia|dias)\b/.test(b); };
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido.' });
  const { ts, pedido, sig } = req.body || {};
  if (typeof pedido !== 'string' || pedido.length > 300000 || !assinado(ts, pedido, sig)) return res.status(401).json({ error: 'assinatura invalida' });
  const q = JSON.parse(pedido), agora = Date.now(), quando = Number(q.t) > agora - 40 * 864e5 && Number(q.t) <= agora + 6e4 ? Number(q.t) : agora, hoje = diaSP(quando);
  let c, dono = '';
  try {
    c = await banco();
    // Recados para o grupo (formulario que chegou): o robo busca e confirma quando mandou.
    if (q.avisos) {
      if (await c.set(PREFIXO + 'contrato:lembra', '1', { NX: true, EX: 1800 })) try { const t0 = await c.get(K.proj); if (t0) await lembrar(c, abre(t0), agora); } catch (e) { console.error('lembrar', e.message); }
      if (await c.set(PREFIXO + 'pub:tick', '1', { NX: true, EX: 600 })) try { await tickPub(c, agora); } catch (e) { console.error('pub tick', e.message); }
      if (Array.isArray(q.avisosFeitos) && q.avisosFeitos.length) await avisosFeitos(c, q.avisosFeitos.slice(0, 50).map(String));
      // Entrega no grupo do cliente: so a extensao nova pede (entregas=1) e confirma (entregaFeita).
      if (q.entregaFeita && q.entregaFeita.id) try { await entregaFeita(c, String(q.entregaFeita.id).slice(0, 60), { ok: q.entregaFeita.ok === true, motivo: String(q.entregaFeita.motivo || '').slice(0, 300), obs: String(q.entregaFeita.obs || '').slice(0, 300) }, agora); } catch (e) { console.error('entrega feita', e.message); }
      return res.status(200).json({ ok: true, avisos: await pegarAvisos(c, String(q.avisos).slice(0, 40)), ...(q.entregas ? { entregas: await entregas(c, agora) } : {}) });
    }
    // Recado que a conversa com o Claude manda postar no grupo Financeiro.
    if (q.avisar) { const tx = String(q.avisar.texto || '').slice(0, 3500), ia = String(q.avisar.id || '').replace(/[^\w.|:-]/g, '').slice(0, 100); if (!tx || !ia) return res.status(400).json({ error: 'faltou o recado' }); await avisar(c, 'conv-' + ia, tx); return res.status(200).json({ ok: true }); }
    // PDF diario: so leitura, sem trava.
    if (q.relatorio) {
      const [p, t] = [await c.get(K.proj), await c.get(K.tx)], db = p ? abre(p) : vazio(), tx = t ? abre(t) : [];
      if (!Array.isArray(db?.projects) || !Array.isArray(tx)) return res.status(500).json({ error: 'dados ilegiveis' });
      let metas = {}; try { metas = abre(await c.get(K.metas)) || {}; } catch (e) {}
      let salvo = {}; try { salvo = JSON.parse((await c.get(K.plano)) || '{}'); } catch (e) {}
      const M = paraRelatorio({ tx, salvo, tela: metas, hoje: diaSP(agora) });
      // Junto com os relatorios das 8h e das 18h vai o link do plano do dia, uma vez por dia, pela fila de recados do grupo.
      { const h = process.env.PLANO_HORA_TESTE ? Number(process.env.PLANO_HORA_TESTE) : new Date(agora - 3 * 36e5).getUTCHours(), d = diaSP(agora), tipoR = q.relatorio === 'noite' ? 'noite' : 'manha';
        if ((tipoR === 'manha' ? h >= 6 && h < 12 : h >= 17) && await c.set(PREFIXO + 'plano:avisou:' + tipoR + ':' + d, '1', { NX: true, EX: 2 * 86400 })) try {
          const P = await montaPlano(c, agora), n = P.tarefas.length, lk = linkPlano(await codigoPlano(c)), fe = (P.feitas || []).length, par = (P.espera || []).filter(e => e.k !== 'pediu' && (e.dias || 0) >= 3), parTx = par.length ? `\n\n*Parados no cliente (${par.length})*\n` + par.slice(0, 6).map(e => `• ${e.cliente}: há ${e.dias} dias, falta ${e.oQue || 'resposta'}`).join('\n') : '';
          await avisar(c, 'plano-' + tipoR + '-' + d, tipoR === 'manha' ? `*Plano de hoje: ${n === 1 ? '1 tarefa' : n + ' tarefas'}*` + (P.atrasadas ? ` · ${P.atrasadas} ${P.atrasadas === 1 ? 'atrasada' : 'atrasadas'}` : '') + (n ? '\n' + P.tarefas.slice(0, 8).map((x, i) => `${i + 1}. [P${x.nivel || 2}] ${x.cliente ? x.cliente + ': ' : ''}${x.tarefa}`).join('\n') + (n > 8 ? `\ne mais ${n - 8}` : '') : '') + parTx + '\n\n' + lk
            : `*Fechamento do dia*\n${fe === 1 ? '1 tarefa feita' : fe + ' tarefas feitas'}, ${n === 1 ? '1 ficou' : n + ' ficaram'}.` + (n ? '\nFicou:\n' + P.tarefas.slice(0, 6).map(x => `• [P${x.nivel || 2}] ${x.cliente ? x.cliente + ': ' : ''}${x.tarefa}`).join('\n') : '') + parTx + '\n\n' + lk);
        } catch (e) { console.error('plano aviso', e.message); } }
      if (q.relatorio === 'metas') return res.status(200).json({ ok: true, r: { hoje: diaSP(agora), metas: M } });
      return res.status(200).json({ ok: true, r: relatorio({ db, tx, comissoes: Array.isArray(q.comissoes) ? q.comissoes : [], metas, hoje: diaSP(agora), plano: M.planos, tipo: q.relatorio === 'noite' ? 'noite' : 'manha' }) });
    }
    for (let i = 0; i < 40 && !dono; i++) { const d = crypto.randomUUID(); if (await c.set(K.trava, d, { NX: true, EX: 60 })) dono = d; else await new Promise(z => setTimeout(z, 300)); }
    if (!dono) return res.status(503).json({ error: 'ocupado' });
    const estado = Object.assign({ feitos: {}, pend: null, hist: [] }, JSON.parse((await c.get(K.est)) || '{}'));
    const id = String(q.id || '').slice(0, 120), alt = String(q.alt || '').slice(0, 120), texto = String(q.texto || '').trim().slice(0, 1500);
    if (!id || !texto) return res.status(400).json({ error: 'faltou a mensagem' });
    const ja = estado.feitos[id] || (alt && estado.feitos[alt]);
    // Contrato: "ok contrato Silva" libera o link ao cliente; "liberar site do Silva" deixa publicar sem assinatura.
    if (!ja && !Array.isArray(q.acoes)) {
      const b0 = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.!?,]+$/g, '').replace(/\s+/g, ' ').trim();
      const mc = b0.match(/^(?:ok|pode liberar|libera|liberar|aprovado|aprovo|pode mandar)(?: o)? contrato (?:d[oae] |para (?:o |a )?)?(.+)$/), ms = !mc && b0.match(/^(?:pode )?(?:liberar|libera|publicar|publica) (?:o )?site (?:d[oae] )?(.+?) sem (?:o )?contrato$/);
      if (mc || ms) {
        const t0 = await c.get(K.proj), db0 = t0 ? abre(t0) : vazio(), alvo = (mc || ms)[1].trim(), nm = p => String(p.client || p.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const ls = (db0.projects || []).filter(p => p.status !== 'complete' && valeContrato(p) && (nm(p) === alvo || nm(p).split(' ').includes(alvo) || nm(p).includes(alvo)));
        let r = '';
        if (!ls.length) r = `Não achei projeto aberto com contrato para "${alvo}".`;
        else if (ls.length > 1) r = `Achei mais de um: ${ls.map(p => p.client || p.name).join(', ')}. Repita com o nome completo.`;
        else if (q.simular) r = mc ? `(libera o contrato de ${ls[0].client || ls[0].name})` : `(libera o site de ${ls[0].client || ls[0].name} sem contrato)`;
        else if (ms) { await liberaSite(c, ls[0].id); r = `*Site de ${ls[0].client || ls[0].name} liberado para publicar sem o contrato assinado.*`; try { const r3 = await tentaPub(c, ls[0], agora, 'contrato'); if (r3) r += '\n' + r3; } catch (e) { console.error('pub', e.message); } }
        else {
          const p = ls[0], cod = await c.hGet(PREFIXO + 'form_idx', p.id); let S = null; try { S = cod ? JSON.parse(await c.get(PREFIXO + 'form:' + cod))?.dados : null; } catch (e) {}
          const x = await liberar(c, p, S, agora), n = p.client || p.name;
          r = x.ok ? `*Contrato de ${n} liberado*\nO cliente já vê o botão na última tela do formulário. Link para assinar:\n${x.link}` : x.ja ? `O contrato de ${n} já estava liberado:\n${x.link}` : x.nao === 'assinado' ? `O contrato de ${n} já foi assinado.` : x.nao === 'falta' ? `O contrato de ${n} ainda não saiu: faltam dados (${(x.falta || []).join(', ')}).` : x.nao === 'sem' ? `${n} ainda não tem contrato montado. Ele sai quando o cliente envia o formulário.` : `Não consegui mandar o contrato de ${n} para assinatura: ${x.erro}`;
        }
        if (!q.simular) { estado.feitos[id] = { t: agora, r }; await c.set(K.est, JSON.stringify(estado)); }
        return res.status(200).json({ ok: true, resposta: r, acoes: ls.length === 1 ? [{ tipo: 'comando' }] : [], lancou: !q.simular && !!ls.length && ls.length === 1, simulado: !!q.simular });
      }
    }
    // Dominio, publicacao e entrega: "comprei o dominio do Silva: x.com.br", "grupo do Silva: ...", "publicar o site do Silva", "ok" na entrega.
    if (!ja && !Array.isArray(q.acoes)) {
      // O Google do cliente e a publicacao do site comecam pelo painel do dia (botao ou fala, com confirmacao). No grupo, so aviso.
      let rg = null;   // Google ligado ao projeto: desligado a pedido do Eliel (ele usa a skill direto na conversa)
      if (rg) { if (!q.simular) { estado.feitos[id] = { t: agora, r: rg.resposta }; await c.set(K.est, JSON.stringify(estado)); } return res.status(200).json({ ok: true, resposta: rg.resposta, acoes: rg.acoes || [], lancou: false, simulado: !!q.simular }); }
      let rp = null; try { rp = await comandoPub(c, texto, { agora, simular: !!q.simular, cit: String(q.cit || '').slice(0, 240), painel: q.painel === true }); } catch (e) { console.error('pub comando', e.message); }
      if (rp) { if (!q.simular) { estado.feitos[id] = { t: agora, r: rp }; await c.set(K.est, JSON.stringify(estado)); } return res.status(200).json({ ok: true, resposta: rp, acoes: [{ tipo: 'comando' }], lancou: !q.simular, simulado: !!q.simular }); }
    }
    // Pedido de PDF: cada WhatsApp aberto com o robo recebe o seu. Assim um robo antigo, que le primeiro e nao consegue anexar, nao segura o que consegue.
    if (ja && ja.pdf && !q.simular && Date.now() - ja.t < 3600e3) return res.status(200).json({ ok: true, resposta: '', pdf: ja.pdf });
    if (ja && !q.simular) return res.status(200).json({ ok: true, repetida: true, resposta: ja.r, pagar: ja.pagar || [], desfazerPag: ja.des || [] });

    // Metas do mes: ver, mudar ou pedir o relatorio. Fica numa chave so dela, sem mexer em lancamento nenhum.
    const mt = lerMeta(texto, hoje);
    if (mt && !mt.nada) {
      let salvo = {}, tela = {}, resp = ''; try { salvo = JSON.parse((await c.get(K.plano)) || '{}'); } catch (e) {} try { tela = abre(await c.get(K.metas)) || {}; } catch (e) {}
      if (mt.erro) resp = 'Não entendi o valor da meta. Exemplo: meta de fevereiro 20 mil';
      else if (!mt.pdf) {
        if (!mt.ver) { const a = salvo[mt.m] || {}; if (mt.meta) { a.meta = mt.meta; delete a.qtd; } if (Object.keys(mt.qtd).length) a.qtd = { ...(planoDo(mt.m, salvo, tela)?.qtd || {}), ...(a.qtd || {}), ...mt.qtd }; salvo[mt.m] = a; }
        resp = fraseMeta(planoDo(mt.m, salvo, tela), mt.m);
      }
      if (!q.simular) { if (!mt.pdf && !mt.ver && !mt.erro) await c.set(K.plano, JSON.stringify(salvo)); estado.feitos[id] = { t: agora, r: resp, pdf: mt.pdf }; if (alt) estado.feitos[alt] = estado.feitos[id]; await c.set(K.est, JSON.stringify(estado)); }
      return res.status(200).json({ ok: true, resposta: resp, pdf: mt.pdf });
    }

    for (let vez = 0; vez < 4; vez++) {
      const [pTxt, tTxt, vTxt] = [await c.get(K.proj), await c.get(K.tx), await c.get(K.vend)];
      const db = pTxt ? abre(pTxt) : vazio(), tx = tTxt ? abre(tTxt) : [], vendsFin = vTxt ? abre(vTxt) : [];
      if (!Array.isArray(db?.projects) || !Array.isArray(tx)) return res.status(500).json({ error: 'dados ilegiveis' });
      const vends = (Array.isArray(q.vendedores) ? q.vendedores : []).map(String);
      const est = JSON.parse(JSON.stringify(estado));
      if (est.pend && agora - est.pend.em > 24 * 36e5) est.pend = null;

      // Painel do dia: o Claude le primeiro (fala ditada, com erro, varios assuntos de uma vez). As regras ficam de reserva.
      const ctxIA = () => ({ hoje, clientes: db.projects.filter(p => p.status !== 'complete').slice(-60).map(p => p.client || p.name), devendo: [...new Set(tx.filter(t => t.tipo === 'Entrada' && !t.pago).map(t => t.clienteFornecedor))].slice(0, 60), categorias: [...new Set(tx.filter(t => t.tipo === 'Saída').map(t => t.categoriaFinanceira).filter(Boolean))].slice(0, 30), pergunta: est.pend ? { ...est.pend.acao, falta: est.pend.falta } : null });
      // PN = pedido do painel do dia. La o Claude le tudo, tambem a resposta a uma pergunta do robo; so resposta curta e exata (sim, nao, 1, deixa, um valor, um vendedor) dispensa a leitura.
      const PN = q.painel === true, DINHEIRO = ['venda', 'cliente_pagou', 'paguei_vendedor', 'despesa', 'recebimento', 'vencimento'];
      const rapida = PN && est.pend && (est.pend.opcoes || ['confirmado', 'valor', 'vendedor'].includes(est.pend.falta) || /^(deixa|deixa pra la|esquece|nada|cancela|cancelar|nao precisa)$/.test(String(texto).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.!]+$/, ''))) ? completa(est.pend, texto, { vends, hoje, proprio: false }) : null;
      if (q.forcaIA && !Array.isArray(q.acoes) && (PN ? !rapida : !est.pend)) return res.status(200).json({ ok: true, ia: { ...ctxIA(), forcada: true } });
      let acoes = null, larga = '';
      const lidasIA = Array.isArray(q.acoes) && (PN || (q.forcaIA && !est.pend)) ? q.acoes.slice(0, 8).map(a => valida(a, hoje)).filter(Boolean) : [];
      if (lidasIA.length) acoes = lidasIA;
      const r = acoes ? null : regra(texto, { vends, hoje, venda: t => entender(t, ['Eliel', ...vends]) });
      // No painel, se o Claude nao leu, a regra fixa nao lanca dinheiro nem completa nome de cliente: pede para falar de novo.
      if (PN && Array.isArray(q.acoes) && !acoes && !rapida && (!r || r.some(a => DINHEIRO.includes(a.tipo)) || (est.pend && !r.every(a => ['pergunta', 'ajuda'].includes(a.tipo))))) {
        const resp = 'Não consegui entender essa fala, então não lancei nada.' + (est.pend ? '\nA pergunta anterior continua valendo: responda de novo ou diga "deixa".' : '\nFale de novo com o nome do cliente, o que aconteceu e o valor.');
        return res.status(200).json({ ok: true, resposta: resp });
      }
      if (est.pend && !acoes) {
        const x = completa(est.pend, texto, { vends, hoje, proprio: !!r });
        if (x?.larga) { est.pend = null; est.feitos[id] = { t: agora, r: 'Certo, deixei de lado.' }; if (!q.simular) await c.set(K.est, JSON.stringify(est)); return res.status(200).json({ ok: true, resposta: 'Certo, deixei de lado.' }); }
        if (x) acoes = [x];
      }
      // Regra sem firmeza: a inteligencia artificial le de novo. Se ela nao responder, vale a regra, menos quando o nome saiu errado.
      const f = !acoes && r ? firmeza(r, texto, { db, tx, vends: ['Eliel', ...vends] }) : '';
      if (!acoes && !f) acoes = r;
      if (!acoes && Array.isArray(q.acoes)) acoes = q.acoes.slice(0, 8).map(a => valida(a, hoje)).filter(Boolean);
      if (!acoes?.length && q.semIA && f === 'duvida') acoes = r;
      if (!acoes && !q.semIA) {
        const nomes = db.projects.filter(p => p.status !== 'complete').slice(-60).map(p => p.client || p.name), dev = [...new Set(tx.filter(t => t.tipo === 'Entrada' && !t.pago).map(t => t.clienteFornecedor))].slice(0, 60);
        return res.status(200).json({ ok: true, ia: { hoje, clientes: nomes, devendo: dev, categorias: [...new Set(tx.filter(t => t.tipo === 'Saída').map(t => t.categoriaFinanceira).filter(Boolean))].slice(0, 30), pergunta: est.pend ? est.pend.acao : null } });
      }
      // Venda no cartao: guarda em quantas vezes foi dito ("cartao em 3x", "3 vezes no cartao"), para o contrato.
      { const vs = (acoes || []).filter(a => a?.tipo === 'venda' && a.pagamento === 'cartao'), mx = String(texto || '').match(/\b(\d{1,2})\s*(?:x\b|vezes\b|parcelas?\b)/i), nx = mx ? Number(mx[1]) : 0; if (vs.length === 1 && nx >= 1 && nx <= 12) vs[0].cartaoX = nx; }
      if (!acoes || !acoes.length) {
        const resp = 'Não entendi, então não lancei nada.\n' + AJUDA;
        if (!q.simular) { est.feitos[id] = { t: agora, r: resp }; await c.set(K.est, JSON.stringify(est)); }
        return res.status(200).json({ ok: true, resposta: resp });
      }
      if (est.pend && !['pergunta', 'ajuda'].includes(acoes[0].tipo)) { const p = est.pend.acao; if (acoes[0].tipo !== p.tipo || (p.cliente && acoes[0].cliente !== p.cliente)) larga = `Deixei de lado o que faltava responder${p.cliente ? ' de ' + p.cliente : ''}.`; est.pend = null; }

      // Painel: nome de cliente com cara de frase nao vira venda; o robo pergunta o nome (menos quando ele acabou de responder essa pergunta).
      if (PN && !(estado.pend && estado.pend.falta === 'cliente')) for (const a of acoes) if (a.tipo === 'venda' && a.cliente && nomeEstranho(a.cliente)) { a.nomeLido = a.cliente; a.cliente = ''; }
      const o = executar(acoes, { db, tx, vendsFin, vends, comissoes: Array.isArray(q.comissoes) ? q.comissoes : [], estado: est, hoje, agora, id });
      if (o.pend) est.pend = o.pend;
      let resposta = [...o.linhas, larga].filter(Boolean).join('\n\n').slice(0, 3500);
      // Link do formulario: em toda venda nova com site (menos contabilidade) e quando ele pede.
      const novas = o.undo.proj.filter(x => !x[1]).map(x => x[0]);
      for (const pid of [...new Set([...novas, ...(o.form || [])])]) {
        const p = db.projects.find(x => x.id === pid), pediu = (o.form || []).includes(pid); let t = '';
        if (!p || !formDe(p)) t = 'Este projeto não tem formulário.';
        else if (q.simular) t = '(link do formulário)';
        else { const cod = await codigoDoProjeto(c, p, agora), f = (await lerForm(c, cod))?.f || {}; t = linkDe(cod) + (pediu ? f.enviado ? '\nJá foi preenchido. As respostas estão em Projetos.' : f.salvo ? '\nEle já começou a preencher e ainda não enviou.' : '' : ''); }
        if (pediu) resposta = resposta.replace(`{{form:${pid}}}`, t);
        else if (p && (tipoDe(p) ? p.ramo !== 'contabilidade' : valeContrato(p))) resposta += '\nFormulário para mandar ao cliente: ' + t;
      }
      if (o.tarefas && !q.simular) for (const t of o.tarefas) await novasTarefas(c, [t.texto], t.dia, '', agora, t.nivel || 2, t.reuniao ? t : null);
      // Reuniao marcada: entra tambem no registro da aba Reunioes (quem trouxe e como foi). Se falhar, a reuniao continua marcada.
      if (o.tarefas && !q.simular) for (const t of o.tarefas) if (t.reuniao) try { const { registra } = await import('../lib/reunioes.js'); await registra(c, { com: t.texto, dia: t.dia, hora: t.hora, dur: t.dur, texto }, agora); } catch (e) { console.error('reuniao registra', e.message); }
      // Reuniao: se o Google Agenda esta ligado, o evento ja e criado la e o botao de salvar some da resposta.
      if (o.tarefas && !q.simular) for (const t of o.tarefas) if (t.reuniao && await criaReuniao(c, t)) resposta = resposta.replace(/https:\/\/calendar\.google\.com\/calendar\/render\?\S+/, 'Já está no seu Google Agenda, com aviso 1 dia, 2 horas, 30 e 10 minutos antes.');
      if (o.plano) resposta = resposta.split('{{plano}}').join(q.simular ? '(link do plano)' : linkPlano(await codigoPlano(c)));
      if (q.simular) return res.status(200).json({ ok: true, simulado: true, acoes, pdf: o.pdf, resposta });
      const temUndo = o.undo.tx.length || o.undo.proj.length || o.undo.logs.length || o.undo.pag.length;
      if (temUndo && !o.cancelou) est.hist = [...(est.hist || []), { ...o.undo, em: agora }].slice(-15);
      est.feitos[id] = { t: agora, r: resposta, pdf: !temUndo && o.pdf || undefined, pagar: o.pagar.length ? o.pagar : undefined, des: o.desfazerPag.length ? o.desfazerPag : undefined };
      if (alt) est.feitos[alt] = est.feitos[id];
      const ks = Object.keys(est.feitos); if (ks.length > 500) ks.sort((x, y) => est.feitos[x].t - est.feitos[y].t).slice(0, ks.length - 500).forEach(k => delete est.feitos[k]);

      // Copia do dia antes da primeira mudanca, por 60 dias.
      const hj = diaSP(agora);
      if (o.mudouTx) {
        if (tTxt) await c.set(PREFIXO + 'copia:transacoes:' + hj, tTxt, { NX: true, EX: 60 * 86400 });
        if (!(await trocaSe(c, K.tx, tTxt, JSON.stringify(tx)))) continue;
      }
      if (o.mudouDb) {
        if (pTxt) await c.set(PREFIXO + 'copia:projetos:' + hj, pTxt, { NX: true, EX: 60 * 86400 });
        db.salvo = agora + '-grupo';
        if (!(await trocaSe(c, K.proj, pTxt, JSON.stringify(db)))) {
          // Alguem salvou Projetos no mesmo instante: refaz tudo a partir do que esta la agora.
          if (o.mudouTx && !(await trocaSe(c, K.tx, JSON.stringify(tx), tTxt))) throw new Error('conflito');
          continue;
        }
      }
      if (o.mudouVend) await c.set(K.vend, JSON.stringify(vendsFin));
      await c.set(K.est, JSON.stringify(est));
      let avisos = '';
      if (o.mudouDb) {
        let s = null; for (let i = 0; i < 4; i++) { s = await sincronizar(); if (!s.corpo.ocupado) break; await new Promise(z => setTimeout(z, 700)); }
        if (!s?.corpo?.ok) avisos = '\nO painel dos vendedores não respondeu agora; ele atualiza sozinho quando você abrir Projetos.';
        else for (const [pid] of o.undo.proj) { const e = s.corpo.estado?.[pid]; if (e && (e.erro || e.aviso)) avisos += '\n' + (e.erro || e.aviso); }
      }
      // Cliente aprovou o site: confere contrato, dominio e arquivo final e comeca a publicacao (uma vez so).
      if (o.mudouDb) try { const tN = await c.get(K.proj), dbN = tN ? abre(tN) : null; for (const [pid, antes] of o.undo.proj) { const pN = dbN?.projects?.find(x => x.id === pid); if (pN?.steps?.aprovacao?.done && !antes?.steps?.aprovacao?.done && ['site', 'both', 'site_ig', 'todos'].includes(pN.service)) avisos += `\nPara colocar o site no ar, use o painel do dia: botão "Colocar no ar" no projeto do ${pN.client || pN.name}, ou fale "colocar o site do ${pN.client || pN.name} no ar".`; } } catch (e) { console.error('pub aprovou', e.message); }
      // Venda corrigida antes da assinatura: cancela o contrato antigo e gera outro. Depois de assinado, nada muda sozinho.
      if (o.mudouDb) try { const tN = await c.get(K.proj), dbN = tN ? abre(tN) : null; for (const [pid] of o.undo.proj) { const pN = dbN?.projects?.find(x => x.id === pid); if (!pN) continue; const ctA = await lerContrato(c, pid), r2 = await seMudou(c, pN, agora); if (r2 && ctA && r2.v !== ctA.v) avisos += `\nO contrato de ${pN.client || pN.name} foi refeito com os dados novos. O anterior foi cancelado.`; else if (ctA?.estado === 'assinado') avisos += `\nAtenção: o contrato de ${pN.client || pN.name} já foi assinado e não foi alterado.`;
        if (valeContrato(pN) && pN.steps?.noar?.done && !podePublicar(ctA) && /Site no ar/i.test((o.linhas || []).join(' '))) avisos += `\nAtenção: o contrato de ${pN.client || pN.name} ainda não está assinado.`; } } catch (e) { console.error('contrato mudou', e.message); }
      return res.status(200).json({ ok: true, resposta: resposta + avisos, pdf: o.pdf, pagar: o.pagar, desfazerPag: o.desfazerPag, lancou: !!(temUndo || o.mudouTx || o.mudouDb || (o.tarefas || []).length) });
    }
    return res.status(503).json({ error: 'ocupado' });
  } catch (e) {
    console.error('robo', e.message);
    return res.status(500).json({ error: 'Nao consegui lancar agora.' });
  } finally {
    try { if (c && dono && (await c.get(K.trava)) === dono) await c.del(K.trava); } catch (e) {}
  }
}
