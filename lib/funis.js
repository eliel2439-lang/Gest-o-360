// Os outros funis do painel do dia, montados so com o que o Gestao ja guarda: entrega dos projetos, dinheiro, carteira e a projecao do mes.
// So leitura: nada aqui altera projeto, lancamento ou meta.
import { PREFIXO } from '../api/_banco.js';
import { etapasDoServico } from '../api/comissao.js';
import { planoDo, EQUIPE, FIXA } from './metas.js';

const DIA = /^\d{4}-\d\d-\d\d$/, num = v => Number(v) || 0;
const ms = v => { const n = Number(v); return Number.isFinite(n) && n > 1e11 ? n : Date.parse(v) || 0; };
const dias = (a, b) => Math.round((b - a) / 864e5 * 10) / 10;
const mais = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const media = l => l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length * 10) / 10 : null;
const teste = p => /^teste\b/i.test(p.client || p.name || '');
const nomeP = p => String(p.client || p.name || 'Cliente').slice(0, 60);
const NOME = { contrato: 'Contrato assinado', formulario: 'Formulário', site1: 'Primeira versão', reformulacao: 'Ajustes', aprovacao: 'Aprovação', noar: 'Site no ar', google: 'Google', instagram: 'Instagram', entrega: 'Entrega', pagamento: 'Pagamento' };
const ORDEM = ['contrato', 'formulario', 'site1', 'aprovacao', 'noar', 'google', 'instagram', 'entrega', 'pagamento'];
const SERV = { site: 'Só site', google: 'Só Google', both: 'Site + Google', instagram: 'Só Instagram', site_ig: 'Site + Instagram', google_ig: 'Google + Instagram', todos: 'Site + Google + Instagram' };
const feito = (p, k) => !!p.steps?.[k]?.done, quando = (p, k) => feito(p, k) ? ms(p.steps[k].at) : 0;
const inicio = p => DIA.test(String(p.start || '').slice(0, 10)) ? Date.parse(String(p.start).slice(0, 10) + 'T12:00:00Z') : 0;

// Entrega: da venda ao pagamento. Quantos passaram por cada etapa, quanto tempo leva e onde cada projeto aberto esta parado.
export function funilEntrega(projetos, agora, prazoDias = 6) {
  const P = projetos.filter(p => !teste(p) && inicio(p) && inicio(p) >= agora - 180 * 864e5);
  const etapas = ORDEM.map(k => { const com = P.filter(p => etapasDoServico(p).some(e => e[0] === k)); const t = [];
    for (const p of com) { if (!feito(p, k)) continue; const ks = ORDEM.filter(x => etapasDoServico(p).some(e => e[0] === x)), i = ks.indexOf(k); let ant = inicio(p); for (let j = i - 1; j >= 0; j--) if (feito(p, ks[j])) { ant = quando(p, ks[j]); break; } const q = quando(p, k); if (q && ant && q >= ant) t.push(dias(ant, q)); }
    return { k, n: NOME[k], tem: com.length, feito: com.filter(p => feito(p, k)).length, dias: media(t) }; }).filter(e => e.tem);
  const abertos = P.filter(p => p.status !== 'complete' && !feito(p, 'entrega')).map(p => { const ks = ORDEM.filter(x => x !== 'pagamento' && etapasDoServico(p).some(e => e[0] === x)), at = ks.find(k => !feito(p, k)) || 'entrega'; let desde = inicio(p); for (const k of ks) if (feito(p, k)) desde = Math.max(desde, quando(p, k));
    return { cliente: nomeP(p), vend: String(p.seller || 'Eliel').slice(0, 40), etapa: NOME[at], parado: Math.max(0, Math.floor((agora - desde) / 864e5)), total: Math.max(0, Math.floor((agora - inicio(p)) / 864e5)), pausado: !!(p.paused || p.espera) }; }).sort((a, b) => b.parado - a.parado);
  const entregues = P.filter(p => feito(p, 'entrega') && quando(p, 'entrega')), te = entregues.map(p => dias(inicio(p), quando(p, 'entrega'))).filter(x => x >= 0);
  return { vendidos: P.length, etapas, abertos: abertos.slice(0, 40), prazo: { dias: prazoDias, entregues: te.length, media: media(te), noPrazo: te.filter(x => x <= prazoDias).length } };
}

// Dinheiro: o que foi vendido no mes, o que ja entrou, o que falta e o que esta vencido. Comissoes a pagar por vendedor.
export function funilDinheiro(tx, projetos, mes, hoje) {
  const fixa = t => String(t.clienteFornecedor || t.cliente || '').toLowerCase().includes(FIXA.nome.toLowerCase()) && num(t.valor) <= FIXA.valor * 1.2;
  const ent = tx.filter(t => t.tipo === 'Entrada' && num(t.valor) > 0 && !/^teste\b/i.test(String(t.clienteFornecedor || ''))), pago = t => !!(t.pago || t.dataPagamento), comp = t => String(t.dataCompetencia || t.data || '').slice(0, 10), venc = t => String(t.dataVencimento || '').slice(0, 10);
  const doMes = ent.filter(t => comp(t).slice(0, 7) === mes && !fixa(t)), soma = l => Math.round(l.reduce((a, t) => a + num(t.valor), 0) * 100) / 100;
  const entregue = new Set(projetos.filter(p => feito(p, 'entrega')).map(p => p.id));
  const abertas = ent.filter(t => !pago(t)), vencidas = abertas.filter(t => DIA.test(venc(t)) && venc(t) < hoje);
  const pagas90 = ent.filter(t => pago(t) && DIA.test(comp(t)) && DIA.test(String(t.dataPagamento || '').slice(0, 10)) && comp(t) >= mais(hoje, -120)).map(t => Math.max(0, Math.round((Date.parse(String(t.dataPagamento).slice(0, 10)) - Date.parse(comp(t))) / 864e5)));
  const com = tx.filter(t => t.tipo === 'Saída' && (t.isComissaoAutomatica || t.origemComissaoVendaId) && !pago(t)), porV = {}; for (const t of com) { const v = String(t.vendedor || t.clienteFornecedor || 'Sem nome').split(/\s+/)[0]; porV[v] = Math.round(((porV[v] || 0) + num(t.valor)) * 100) / 100; }
  return { mes, vendido: soma(doMes), vendas: new Set(doMes.map(t => t.projetoId || t.parcelamentoId || t.id)).size, entregue: soma(doMes.filter(t => entregue.has(t.projetoId))), recebido: soma(doMes.filter(pago)), aReceber: soma(doMes.filter(t => !pago(t))),
    fixaMes: soma(ent.filter(t => fixa(t) && comp(t).slice(0, 7) === mes)), fixaPaga: soma(ent.filter(t => fixa(t) && comp(t).slice(0, 7) === mes && pago(t))),
    emAbertoTotal: soma(abertas), vencidoTotal: soma(vencidas), vencidos: vencidas.map(t => ({ cliente: String(t.clienteFornecedor || 'Cliente').slice(0, 60), valor: num(t.valor), dias: Math.max(0, Math.round((Date.parse(hoje) - Date.parse(venc(t))) / 864e5)) })).sort((a, b) => b.dias - a.dias).slice(0, 20),
    diasReceber: media(pagas90), amostraReceber: pagas90.length, comissoes: Object.entries(porV).map(([n, v]) => ({ n, v })).sort((a, b) => b.v - a.v), comissaoTotal: soma(com) };
}

// Carteira: que servico cada cliente tem, quem pode comprar mais, e a divisao por ramo.
export function funilCarteira(projetos) {
  const P = projetos.filter(p => !teste(p)), porServ = {}, porRamo = {};
  for (const p of P) { const s = SERV[p.service] || 'Site'; porServ[s] = porServ[s] || { n: s, q: 0, valor: 0 }; porServ[s].q++; porServ[s].valor += num(p.value);
    const r = p.ramo === 'contabilidade' ? 'Contabilidade' : p.ramo && p.ramo !== 'advocacia' ? String(p.ramo)[0].toUpperCase() + String(p.ramo).slice(1, 30) : 'Advocacia'; porRamo[r] = porRamo[r] || { n: r, q: 0, valor: 0 }; porRamo[r].q++; porRamo[r].valor += num(p.value); }
  const tem = (p, x) => ({ site: ['site', 'both', 'site_ig', 'todos'], google: ['google', 'both', 'google_ig', 'todos'], ig: ['instagram', 'site_ig', 'google_ig', 'todos'] })[x].includes(p.service || 'site');
  const lista = f => P.filter(f).map(nomeP).slice(0, 40);
  return { clientes: P.length, valor: P.reduce((a, p) => a + num(p.value), 0), ticket: P.length ? Math.round(P.reduce((a, p) => a + num(p.value), 0) / P.length) : 0,
    servicos: Object.values(porServ).sort((a, b) => b.q - a.q), ramos: Object.values(porRamo).sort((a, b) => b.q - a.q).map(r => ({ ...r, ticket: r.q ? Math.round(r.valor / r.q) : 0 })),
    comSite: P.filter(p => tem(p, 'site')).length, comGoogle: P.filter(p => tem(p, 'google')).length, comIg: P.filter(p => tem(p, 'ig')).length,
    semGoogle: lista(p => tem(p, 'site') && !tem(p, 'google')), semSite: lista(p => !tem(p, 'site')), semIg: lista(p => !tem(p, 'ig')).length, fixa: { nome: FIXA.nome, valor: FIXA.valor } };
}

// Projecao do mes atual: meta de vendas de cada um, quanto ja vendeu, o ritmo e quantas mensagens por dia util faltam.
export async function projecao(c, mes, hoje, funil, historico) {
  if (mes !== hoje.slice(0, 7)) return null;
  let salvo = {}, tela = {}; try { salvo = JSON.parse(await c.get(PREFIXO + 'metas_plano')) || {}; } catch (e) {} try { tela = JSON.parse(await c.get(PREFIXO + 'metas')) || {}; } catch (e) {}
  const plano = planoDo(mes, salvo, tela), fim = mais(mais(mes + '-28', 4).slice(0, 8) + '01', -1), util = d => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w >= 1 && w <= 5; };
  let passados = 0, restam = 0; for (let d = mes + '-01'; d <= fim; d = mais(d, 1)) if (util(d)) (d <= hoje ? passados++ : restam++);
  const pri = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(' ')[0];
  const linhas = EQUIPE.map(n => { const l = funil.linhas.find(x => pri(x.n) === pri(n)) || { env: 0, vendas: 0 }, h = historico.reduce((a, F) => { const x = F?.linhas?.find(y => pri(y.n) === pri(n)); return x ? { env: a.env + x.env, vendas: a.vendas + x.vendas } : a; }, { env: 0, vendas: 0 });
    const meta = plano ? num(plano.qtd?.[n]) : 0, porVenda = h.vendas >= 1 && h.env ? Math.round(h.env / h.vendas) : null, falta = Math.max(0, meta - l.vendas);
    return { n, meta, vendas: l.vendas, env: l.env, ritmo: passados ? Math.round(l.vendas / passados * (passados + restam) * 10) / 10 : 0, porVenda, amostra: h.vendas, falta, msgDia: falta && porVenda && restam ? Math.ceil(falta * porVenda / restam) : null }; }).filter(x => x.meta || x.vendas || x.env);
  return { temPlano: !!plano, metaValor: plano ? num(plano.meta) : 0, uteisPassados: passados, uteisRestam: restam, linhas };
}
