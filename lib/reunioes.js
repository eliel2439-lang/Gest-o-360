// Reunioes: o registro de cada reuniao (quem trouxe, como foi) e os numeros do mes para a aba "Reunioes" do painel do dia.
// Nasce quando a reuniao e marcada pelo painel ou aparece no Google Agenda. O resultado quem diz e o dono, com um toque.
import crypto from 'node:crypto';
import { PREFIXO, trocaSe } from '../api/_banco.js';
import { K, abre, diaSP } from './formulario.js';
import { lerDados, novasTarefas, mexeDados } from './plano.js';
import { eventosEntre, mudaEvento, criaReuniao } from './agenda.js';
import { funilEntrega, funilDinheiro, funilCarteira, projecao } from './funis.js';
import { vendas as vendasDoFinanceiro } from './metas.js';

export const KR = PREFIXO + 'reunioes', KRS = PREFIXO + 'reunioes:sinc';
const DIA = /^\d{4}-\d\d-\d\d$/, HORA = /^\d\d:\d\d$/, MES = /^\d{4}-\d\d$/;
export const RES = { feita: 'Feita, aguardando resposta', fechou: 'Fechou', nao: 'Não fechou', faltou: 'Cliente faltou', remarcada: 'Remarcada', cancelada: 'Cancelada' };
export const MOTIVOS = ['Achou caro', 'Vai pensar', 'Precisa falar com o sócio', 'Já tem site', 'Sem dinheiro agora', 'Outro'];
const EU = 'Eliel';
const txt = (v, n = 80) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\b(?:dr|dra|doutor|doutora|advogad[oa]s?|advocacia|escritorio|contabilidade|contador[a]?|reuniao|com|de|da|do|e)\b/g, ' ').replace(/\s+/g, ' ').trim();
const mais = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const novoId = () => crypto.randomBytes(6).toString('base64url');
const vazio = () => ({ l: [], metas: {}, metasV: {} });
const EH_REUNIAO = /\breuni[aã]o\b|\bmeet\b|videochamada|v[ií]deo chamada|\bcall\b|apresenta[cç][aã]o/i;
const quemDe = t => txt(String(t || '').replace(/^\s*(?:reuni[aã]o|meet|call|videochamada|apresenta[cç][aã]o)\s*(?:com|c\/|de|do|da|-|–|:)?\s*/i, ''), 80) || txt(t, 80);

async function ler(c) { const t = await c.get(KR); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {} return { t, d: { ...vazio(), ...(d || {}) } }; }
async function muda(c, f) { for (let i = 0; i < 6; i++) { const { t, d } = await ler(c), r = f(d); if (typeof r === 'string') return r; if (d.l.length > 3000) d.l = d.l.slice(-3000); if (t == null ? await c.set(KR, JSON.stringify(d), { NX: true }) : await trocaSe(c, KR, t, JSON.stringify(d))) return ''; } return 'Ocupado. Tente de novo.'; }
const mesmo = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 4 && (` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `)))); };

// Quem sao os vendedores: os dos projetos, os da Prospeccao e os ja usados nas reunioes.
async function listaVend(c, db, d) {
  const s = new Map([[norm(EU), EU]]), poe = n => { const v = txt(n, 40), k = norm(v); if (k && !s.has(k)) s.set(k, v); };
  for (const p of db.projects || []) poe(p.seller);
  try { const g = JSON.parse(await c.get(PREFIXO + 'plano:prosp')); for (const v of g?.d?.equipe || []) poe(v.n); } catch (e) {}
  for (const r of d.l) poe(r.vend);
  return [...s.values()];
}
const acertaVend = (lista, v) => { const k = norm(v); if (!k) return ''; return lista.find(n => norm(n) === k) || lista.find(n => norm(n).split(' ')[0] === k.split(' ')[0]) || txt(v, 40); };
// "reuniao com o Silva quinta as 15h, do Guilherme" -> Guilherme (so nome de vendedor conhecido e que nao e o proprio cliente)
function vendDoTexto(lista, texto, com) { const t = ` ${norm(texto)} `, cn = ` ${norm(com)} `; for (const n of lista) { const p = norm(n).split(' ')[0]; if (p.length >= 3 && norm(n) !== norm(EU) && t.includes(` ${p} `) && !cn.includes(` ${p} `)) return n; } return ''; }

// Registra a reuniao marcada pelo painel (fala ou botao). Nao repete a mesma (nome, dia e hora).
export async function registra(c, { com, dia, hora, dur, vend, texto }, agora = Date.now()) {
  com = quemDe(com); if (!com || !DIA.test(dia || '') || !HORA.test(hora || '')) return '';
  const db = abre((await c.get(K.proj)) || '{"projects":[]}');
  return muda(c, d => { if (d.l.some(r => r.dia === dia && r.hora === hora && mesmo(r.com, com) && r.res !== 'apagada')) return; const lv = [...new Set([...(db.projects || []).map(p => txt(p.seller, 40)).filter(Boolean), ...d.l.map(r => r.vend).filter(Boolean)])]; d.l.push({ id: novoId(), com, dia, hora, dur: Math.min(600, Math.max(15, Number(dur) || 60)), vend: vend ? acertaVend(lv, vend) : vendDoTexto(lv, texto || '', com), res: '', criada: agora, de: 'painel' }); });
}

// Junta com o Google Agenda: traz as reunioes marcadas direto la e acompanha mudanca de dia e hora. No maximo a cada 10 minutos.
export async function sincroniza(c, agora = Date.now(), forcar = false) {
  const u = Number(await c.get(KRS)) || 0; if (!forcar && agora - u < 10 * 60e3) return;
  const hoje = diaSP(agora), { d: d0 } = await ler(c), primeira = !d0.sinc;
  const ini = mais(hoje, primeira ? -120 : -35), fim = mais(hoje, 90), ev = await eventosEntre(c, ini, fim);
  await c.set(KRS, String(agora), { EX: 86400 });
  if (!ev) return;
  await muda(c, d => {
    const porG = new Map(d.l.filter(r => r.gid).map(r => [r.gid, r])), vistos = new Set();
    for (const e of ev.l) {
      vistos.add(e.gid);
      let r = porG.get(e.gid);
      if (!r) { if (!e.painel && !EH_REUNIAO.test(e.titulo)) continue; const com = quemDe(e.titulo);
        r = d.l.find(x => !x.gid && x.dia === e.dia && x.hora === e.hora && mesmo(x.com, com));                 // a que o painel criou ganha o id do evento
        if (!r && d.l.some(x => x.gid && x.res !== 'apagada' && x.dia === e.dia && x.hora === e.hora && norm(x.com) === norm(com))) continue;   // o mesmo evento duas vezes no Google: conta uma so
        if (r) r.gid = e.gid; else { r = { id: novoId(), com, dia: e.dia, hora: e.hora, dur: e.dur, vend: '', res: '', criada: agora, de: e.painel ? 'painel' : 'agenda', gid: e.gid }; d.l.push(r); }
        porG.set(e.gid, r); continue; }
      if (!r.res && (r.dia !== e.dia || r.hora !== e.hora)) { r.dia = e.dia; r.hora = e.hora; r.dur = e.dur; }      // mudou no Google
    }
    // evento que sumiu do Google (apagado la) e ainda ia acontecer: fica como cancelada
    if (ev.inteira) for (const r of d.l) if (r.gid && !r.res && r.dia >= hoje && r.dia <= fim && !vistos.has(r.gid)) { r.res = 'cancelada'; r.resEm = agora; }
    { const v = new Set(); for (const r of d.l) { if (r.res) continue; const k = r.dia + r.hora + norm(r.com); if (v.has(k)) { r.res = 'apagada'; r.resEm = agora; } else v.add(k); } }   // repetidas que ja tinham entrado
    d.sinc = agora;
  });
}

// A venda do cliente depois da reuniao: projeto com o mesmo nome, aberto ate 60 dias depois.
const GENERICO = new Set(['teste', 'cliente', 'site', 'google', 'reuniao', 'agenda']);
function mesmoCliente(reuniao, projeto) { const x = norm(reuniao), y = norm(projeto); if (!x || !y) return false; if (x === y) return true; const a = x.split(' '), b = y.split(' '), [curto, longo, curtoEhReuniao] = a.length <= b.length ? [a, b, true] : [b, a, false]; if (!curto.every(w => longo.includes(w))) return false; if (curto.length >= 2) return true; return curtoEhReuniao && curto[0].length >= 4 && !GENERICO.has(curto[0]); }
function vendaDe(r, projetos) { for (const p of projetos) { const ini = String(p.start || '').slice(0, 10); if (!DIA.test(ini) || ini < r.dia || ini > mais(r.dia, 60)) continue; if (mesmoCliente(r.com, p.client || p.name)) return { pid: p.id, valor: Number(p.value) || 0, vend: txt(p.seller, 40), dia: ini }; } return null; }
const metaDe = (metas, mes) => { const ks = Object.keys(metas || {}).filter(k => MES.test(k) && k <= mes).sort(); return ks.length ? Number(metas[ks[ks.length - 1]]) || 0 : 0; };

function conta(lista) {
  const t = { marcadas: 0, feitas: 0, aguardando: 0, fecharam: 0, nao: 0, faltou: 0, remarcadas: 0, canceladas: 0, semResp: 0, futuras: 0, valor: 0 };
  for (const r of lista) {
    if (r.res === 'remarcada') { t.remarcadas++; continue; } if (r.res === 'cancelada') { t.canceladas++; continue; }
    t.marcadas++;
    if (r.st === 'fechou') { t.feitas++; t.fecharam++; t.valor += r.valor || 0; } else if (r.st === 'nao') { t.feitas++; t.nao++; } else if (r.st === 'feita') { t.feitas++; t.aguardando++; } else if (r.st === 'faltou') t.faltou++; else if (r.st === 'futura') t.futuras++; else t.semResp++;
  }
  t.taxa = t.feitas ? Math.round(t.fecharam * 100 / t.feitas) : null;
  t.comparec = t.feitas + t.faltou ? Math.round(t.feitas * 100 / (t.feitas + t.faltou)) : null;
  return t;
}

// Tudo o que a aba mostra para um mes.
export async function painelReun(c, mes, agora = Date.now(), buscar = true) {
  const hoje = diaSP(agora); if (!MES.test(mes || '')) mes = hoje.slice(0, 7);
  if (buscar) try { await sincroniza(c, agora); } catch (e) { console.error('reunioes sinc', e.message); }
  const { d } = await ler(c), db = abre((await c.get(K.proj)) || '{"projects":[]}'), projetos0 = db.projects || [], vends = await listaVend(c, db, d);
  let tx = []; try { const t = JSON.parse(await c.get(PREFIXO + 'transacoes')); tx = Array.isArray(t) ? t : []; } catch (e) {}
  // vendas = as do financeiro (todas as parcelas juntas), sem as de teste; servem para o funil e para ligar a reuniao a venda
  const comissoes = tx.filter(t => t.tipo === 'Saída' && (t.isComissaoAutomatica || t.origemComissaoVendaId) && !/^teste\b/i.test(String(t.cliente || t.descricao || ''))).map(t => ({ d: String(t.dataCompetencia || t.data || '').slice(0, 10), quem: String(t.vendedor || t.clienteFornecedor || '').trim().split(/\s+/)[0], v: Number(t.valor) || 0 }));
  const vendasFin = vendasDoFinanceiro(tx).filter(v => !/^teste\b/i.test(v.n || '')), projetos = [...projetos0, ...vendasFin.map(v => ({ id: 'fin', client: v.n, start: v.d, value: v.v, seller: v.quem }))];
  const horaSP = new Date(agora - 3 * 36e5).toISOString().slice(11, 16);
  const todas = d.l.filter(r => r.res !== 'apagada').map(r => { const passou = r.dia < hoje || (r.dia === hoje && r.hora <= horaSP), v = passou || r.res === 'feita' || r.res === 'nao' ? vendaDe(r, projetos) : null;
    const st = r.res === 'faltou' || r.res === 'remarcada' || r.res === 'cancelada' ? r.res : r.res === 'fechou' || v ? 'fechou' : r.res === 'nao' ? 'nao' : r.res === 'feita' ? 'feita' : passou ? 'pendente' : 'futura';
    return { id: r.id, com: r.com, dia: r.dia, hora: r.hora, dur: r.dur || 60, vend: r.vend || v?.vend || '', semVend: !r.vend && !v?.vend, res: r.res || '', st, motivo: r.motivo || '', valor: st === 'fechou' ? v?.valor || 0 : 0, venda: !!v, de: r.de || 'painel', agenda: !!r.gid }; });
  const ord = (a, b) => (a.dia + a.hora).localeCompare(b.dia + b.hora);
  const doMes = todas.filter(r => r.dia.slice(0, 7) === mes).sort(ord), ma = mais(mes + '-01', -1).slice(0, 7), doAnt = todas.filter(r => r.dia.slice(0, 7) === ma);
  const tot = conta(doMes), ant = conta(doAnt);
  const porVend = vends.map(n => { const l = doMes.filter(r => norm(r.vend) === norm(n)); return { n, ...conta(l), meta: Number(d.metasV?.[norm(n)]) || 0 }; }).filter(v => v.marcadas || v.remarcadas || v.canceladas || v.meta).sort((a, b) => b.marcadas - a.marcadas || b.fecharam - a.fecharam);
  { const l = doMes.filter(r => !r.vend), k = conta(l); if (k.marcadas) porVend.push({ n: 'Não informado', semDono: true, ...k, meta: 0 }); }   // reunioes sem "quem trouxe": ficam a parte, sem entrar na conta de ninguem
  // semanas do mes (segunda a domingo) e dias da semana
  const semanas = []; { let i = mes + '-01'; const fimMes = mais(mais(mes + '-28', 4).slice(0, 8) + '01', -1); while (i <= fimMes) { const dw = new Date(i + 'T12:00:00Z').getUTCDay(), f0 = mais(i, dw === 0 ? 0 : 7 - dw), f = f0 > fimMes ? fimMes : f0, l = doMes.filter(r => r.dia >= i && r.dia <= f && r.res !== 'remarcada' && r.res !== 'cancelada'); semanas.push({ ini: i, fim: f, n: l.length, feitas: l.filter(r => r.st === 'fechou' || r.st === 'nao' || r.st === 'feita').length, fecharam: l.filter(r => r.st === 'fechou').length }); i = mais(f, 1); } }
  const porDia = [0, 0, 0, 0, 0, 0, 0]; for (const r of doMes) if (r.res !== 'remarcada' && r.res !== 'cancelada') porDia[new Date(r.dia + 'T12:00:00Z').getUTCDay()]++;
  const mot = {}; for (const r of doMes) if (r.st === 'nao' && r.motivo) mot[r.motivo] = (mot[r.motivo] || 0) + 1;
  const funil = montaFunil(await prospDoMes(c, mes, agora, buscar), doMes, vendasFin, mes, comissoes), funilAnt = montaFunil(await prospDoMes(c, ma, agora, buscar), doAnt, vendasFin, ma, comissoes);
  // tendencia de 3 meses, projecao do mes e os outros funis (entrega, dinheiro, carteira)
  const ma2 = mais(ma + '-01', -1).slice(0, 7), funil2 = montaFunil(await prospDoMes(c, ma2, agora, buscar), todas.filter(r => r.dia.slice(0, 7) === ma2), vendasFin, ma2, comissoes);
  const tend = [[ma2, funil2], [ma, funilAnt], [mes, funil]].map(([m, F]) => ({ mes: m, env: F.tot.env, ped: F.tot.ped, reun: F.tot.reun, vendas: F.tot.vendas, valor: F.tot.valor, comissao: F.tot.comissao, porVend: F.linhas.map(l => ({ n: l.n, env: l.env, resp: l.resp, ped: l.ped, reun: l.reun, feitas: l.feitas, fechReun: l.fechReun, vendas: l.vendas, valor: l.valor, comissao: l.comissao, envExt: l.envExt || 0, siteExt: l.siteExt || 0 })) }));
  let outros = null; try { outros = { proj: await projecao(c, mes, hoje, funil, [funilAnt, funil2]) }; } catch (e) { console.error('funis', e.message); }
  const meses = [...new Set(todas.map(r => r.dia.slice(0, 7)).concat(hoje.slice(0, 7)))].sort();
  return { mes, hoje, atual: mes === hoje.slice(0, 7), meta: metaDe(d.metas, mes), tot, ant: { mes: ma, marcadas: ant.marcadas, feitas: ant.feitas, fecharam: ant.fecharam, taxa: ant.taxa }, porVend, semanas, porDia, funil, funilAnt, tend, outros, motivos: Object.entries(mot).map(([m, n]) => ({ m, n })).sort((a, b) => b.n - a.n), vendedores: vends, listaMotivos: MOTIVOS,
    proximas: todas.filter(r => r.st === 'futura').sort(ord).slice(0, 40), pendentes: todas.filter(r => r.st === 'pendente').sort(ord).slice(-40), lista: doMes.filter(r => r.st !== 'futura' && r.st !== 'pendente').sort((a, b) => -ord(a, b)), primeiroMes: meses[0], ultimoMes: meses[meses.length - 1] > mais(hoje, 90).slice(0, 7) ? meses[meses.length - 1] : mais(hoje, 90).slice(0, 7) };
}

// ----- Funil do mes: mensagens, respostas e pedidos de site (Painel de Prospeccao) + reunioes (daqui) + vendas (projetos) -----
const PAINEL = process.env.PAINEL_URL || 'https://painel-de-contabilidade.vercel.app/api/data', KF = PREFIXO + 'reunioes:funil2:';
async function prospDoMes(c, mes, agora, buscar) {
  let g = null; try { g = JSON.parse(await c.get(KF + mes)); } catch (e) {}
  const atual = mes === diaSP(agora).slice(0, 7), vale = atual ? 10 * 60e3 : 6 * 3600e3;
  if (g && (!buscar || agora - g.em < vale)) return g;
  if (!buscar) return g;
  try {
    const senha = decodeURIComponent(new URL(process.env.G360_REDIS_URL).password), chave = crypto.createHmac('sha256', senha).update('g360-painel-v1').digest(), ts = Date.now();
    const r = await fetch(PAINEL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(25000), body: JSON.stringify({ action: 'g360_funil', mes, ts, sig: crypto.createHmac('sha256', chave).update(`${ts}.funil.${mes}`).digest('hex') }) });
    const j = await r.json().catch(() => null);
    if (r.ok && j?.ok) { g = { em: agora, ate: j.ate || '', equipe: (j.equipe || []).map(v => ({ n: txt(v.n, 40), env: Number(v.env) || 0, ped: Number(v.ped) || 0, resp: v.resp == null ? null : Number(v.resp) || 0 })), det: Array.isArray(j.det) ? j.det.slice(0, 4) : [] }; await c.set(KF + mes, JSON.stringify(g), { EX: 40 * 86400 }); }
    else console.error('funil', r.status);
  } catch (e) { console.error('funil', e.message); }
  return g;
}
const pri = n => norm(n).split(' ')[0] || '';
function montaFunil(g, doMes, projetos, mes, comissoes = []) {   // projetos aqui = vendas do financeiro: { d, n, v, quem }; comissoes: { d, quem, v }
  const L = new Map(), linha = n => { const k = pri(n) || pri(EU); if (!L.has(k)) L.set(k, { n: txt(n, 40) || EU, env: 0, resp: null, ped: 0, reun: 0, feitas: 0, fechReun: 0, vendas: 0, valor: 0, comissao: 0 }); return L.get(k); };
  for (const v of g?.equipe || []) { const l = linha(v.n); l.n = v.n; l.env = v.env; l.ped = v.ped; l.resp = v.resp; }
  for (const d of g?.det || []) { const t = d?.turma; if (!t || !(Number(t.env) > 0) || !L.has(pri(d.n))) continue; const l = L.get(pri(d.n)); l.envExt = Number(t.env) || 0; l.siteExt = Number(t.site) || 0; l.respExt = Number(t.resp) || 0; }   // o que a extensao registrou sozinha, sem depender de lancamento
  for (const r of doMes) { if (r.res === 'remarcada' || r.res === 'cancelada' || !r.vend) continue; const l = linha(r.vend); l.reun++; if (['fechou', 'nao', 'feita'].includes(r.st)) l.feitas++; if (r.st === 'fechou') l.fechReun++; }
  for (const v of projetos) { if (String(v.d || '').slice(0, 7) !== mes) continue; const l = linha(v.quem || EU); l.vendas++; l.valor += Number(v.v) || 0; }
  for (const x of comissoes) { if (String(x.d || '').slice(0, 7) !== mes) continue; const l = linha(x.quem); l.comissao = Math.round((l.comissao + (Number(x.v) || 0)) * 100) / 100; }
  const linhas = [...L.values()].filter(l => l.env || l.ped || l.reun || l.vendas).sort((a, b) => b.vendas - a.vendas || b.reun - a.reun || b.ped - a.ped || b.env - a.env);
  const tot = linhas.reduce((t, l) => ({ n: 'Total', env: t.env + l.env, resp: l.resp == null ? t.resp : (t.resp || 0) + l.resp, ped: t.ped + l.ped, reun: t.reun + l.reun, feitas: t.feitas + l.feitas, fechReun: t.fechReun + l.fechReun, vendas: t.vendas + l.vendas, valor: t.valor + l.valor, comissao: Math.round((t.comissao + l.comissao) * 100) / 100 }), { n: 'Total', env: 0, resp: null, ped: 0, reun: 0, feitas: 0, fechReun: 0, vendas: 0, valor: 0, comissao: 0 });
  return { temProsp: !!g, ate: g?.ate || '', det: g?.det || [], semDono: doMes.filter(r => !r.vend && r.res !== 'remarcada' && r.res !== 'cancelada').length, linhas, tot };
}

// Fecha a tarefa da reuniao no painel (a que aparece em "Hoje"), se ainda estiver aberta.
async function fechaTarefa(c, r, agora) { try { const { d } = await lerDados(c), t = d.tarefas.find(x => x.reuniao && !x.feita && x.dia === r.dia && (x.hora || '') === r.hora && mesmo(x.texto, r.com)); if (t) await mexeDados(c, { acao: 'tfeita', id: t.id }, agora); } catch (e) { console.error('reunioes tarefa', e.message); } }

// Botoes da aba. Devolve '' ou o erro; null se a acao nao e daqui.
export async function mexeReun(c, b, agora = Date.now()) {
  const hoje = diaSP(agora), id = String(b.id || '').slice(0, 40);
  if (b.acao === 'reu_meta') { const n = Math.round(Number(b.n)); if (!(n >= 0 && n <= 999)) return 'Meta inválida.';
    if (b.vend) { const k = norm(txt(b.vend, 40)); if (!k) return 'Vendedor inválido.'; return muda(c, d => { d.metasV = d.metasV || {}; if (n) d.metasV[k] = n; else delete d.metasV[k]; }); }
    const mes = MES.test(b.mes || '') ? b.mes : hoje.slice(0, 7); return muda(c, d => { d.metas = d.metas || {}; d.metas[mes] = n; }); }
  if (b.acao === 'reu_nova') { const com = quemDe(txt(b.com, 80)), dia = String(b.dia || ''), hora = String(b.hora || ''); if (!com) return 'Escreva com quem é a reunião.'; if (!DIA.test(dia) || dia < mais(hoje, -400) || dia > mais(hoje, 400)) return 'Escolha o dia.'; if (!HORA.test(hora)) return 'Escolha a hora.';
    const { d } = await ler(c); if (d.l.some(r => r.dia === dia && r.hora === hora && mesmo(r.com, com) && r.res !== 'apagada')) return 'Essa reunião já está na lista.';
    const e = await registra(c, { com, dia, hora, dur: 60, vend: txt(b.vend, 40) }, agora); if (e) return e;
    if (dia >= hoje) { const texto = 'Reunião com ' + com; await novasTarefas(c, [texto], dia, '', agora, 1, { reuniao: true, hora, dur: 60 }); await criaReuniao(c, { texto, dia, hora, dur: 60 }); await c.del(KRS); }
    return ''; }
  if (!['reu_res', 'reu_vend', 'reu_remarca', 'reu_apaga'].includes(b.acao)) return null;
  let alvo = null, nova = null;
  const e = await muda(c, d => { const r = d.l.find(x => x.id === id && x.res !== 'apagada'); if (!r) return 'Reunião não encontrada.'; alvo = { ...r };
    if (b.acao === 'reu_vend') { r.vend = txt(b.vend, 40); return; }
    if (b.acao === 'reu_apaga') { r.res = 'apagada'; r.resEm = agora; return; }
    if (b.acao === 'reu_res') { const res = String(b.res || ''); if (res && !['feita', 'fechou', 'nao', 'faltou', 'cancelada'].includes(res)) return 'Resultado inválido.'; r.res = res; r.resEm = res ? agora : 0; if (res === 'nao') r.motivo = MOTIVOS.includes(b.motivo) ? b.motivo : txt(b.motivo, 60); else delete r.motivo; return; }
    const dia = String(b.dia || ''), hora = String(b.hora || ''); if (!DIA.test(dia) || dia < hoje || dia > mais(hoje, 400)) return 'Escolha o novo dia.'; if (!HORA.test(hora)) return 'Escolha a nova hora.'; if (dia === r.dia && hora === r.hora) return 'É o mesmo dia e hora.';
    r.res = 'remarcada'; r.resEm = agora; nova = { id: novoId(), com: r.com, dia, hora, dur: r.dur || 60, vend: r.vend || '', res: '', criada: agora, de: r.de || 'painel', veioDe: r.id }; if (r.gid) { nova.gid = r.gid; delete r.gid; } d.l.push(nova); });
  if (e) return e;
  if (b.acao === 'reu_res' && b.res) await fechaTarefa(c, alvo, agora);
  if (b.acao === 'reu_apaga') await fechaTarefa(c, alvo, agora);
  if (b.acao === 'reu_remarca' && nova) { await fechaTarefa(c, alvo, agora); const texto = 'Reunião com ' + nova.com; await novasTarefas(c, [texto], nova.dia, '', agora, 1, { reuniao: true, hora: nova.hora, dur: nova.dur });
    if (!(nova.gid && await mudaEvento(c, nova.gid, nova))) { if (nova.gid) await muda(c, d => { const r = d.l.find(x => x.id === nova.id); if (r) delete r.gid; }); await criaReuniao(c, { texto, dia: nova.dia, hora: nova.hora, dur: nova.dur }); } await c.del(KRS); }
  return '';
}
