// Numeros do PDF diario do dono: financeiro e projetos. So leitura e conta, com a mesma conta de caixa da tela do Financeiro.
import { ETAPAS, etapasDoServico } from '../api/comissao.js';
import { fazerHoje } from './crono.js';

const ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d || ''), num = v => Number(v) || 0, c2 = v => Math.round(num(v) * 100) / 100;
const maisDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const entre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const diaDe = v => (!v ? '' : ok(String(v)) ? String(v) : new Date((typeof v === 'number' || /^\d+$/.test(v) ? Number(v) : Date.parse(v)) - 3 * 36e5).toISOString().slice(0, 10));
const fimMes = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
const mesAntes = m => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 2, 1)); return d.toISOString().slice(0, 7); };
const venc = t => String(t.dataVencimento || t.vencimento || t.dataCompetencia || t.data || '').slice(0, 10), comp = t => String(t.dataCompetencia || t.data || '').slice(0, 10);
const aberto = t => !t.pago && !t.dataPagamento, parte = t => String(t.clienteFornecedor || t.cliente || '').trim() || 'Sem nome', ehCom = t => !!(t.isComissaoAutomatica || t.origemComissaoVendaId);
const nomeS = t => String(t.nomeDespesa || t.clienteFornecedor || '').trim() || 'Sem nome', soma = (l, f = t => t.valor) => c2(l.reduce((q, x) => q + num(f(x)), 0));
const CLIENTE = new Set(['contrato', 'formulario', 'aprovacao', 'pagamento']);          // etapas que dependem do cliente

export function relatorio({ db, tx, comissoes = [], metas = {}, plano = {}, hoje, tipo = 'manha' }) {
  const ontem = maisDias(hoje, -1), noite = tipo === 'noite';
  const caixa = tx.filter(t => t.pago && t.dataPagamento).map(t => ({ t, d: String(t.dataPagamento).slice(0, 10), v: num(t.valor), e: t.tipo === 'Entrada' }));
  const doDia = d => { const l = caixa.filter(x => x.d === d), i = x => ({ n: x.e ? parte(x.t) : nomeS(x.t), v: c2(x.v), e: x.e }); return { dia: d, entrou: soma(l.filter(x => x.e), x => x.v), saiu: soma(l.filter(x => !x.e), x => x.v), itens: l.map(i).sort((a, b) => b.e - a.e || b.v - a.v) }; };

  // ---- projetos
  const logs = db.logs || [], feita = (p, k) => !!p.steps?.[k]?.done;
  const proj = db.projects.map(p => {
    const l = etapasDoServico(p), falta = l.find(e => !feita(p, e[0]));
    if (!falta) return null;
    const mov = [p.start, ...Object.values(p.steps || {}).map(s => (s?.done ? diaDe(s.at) : '')), ...logs.filter(x => x.projectId === p.id).map(x => diaDe(x.started))].filter(ok).filter(d => d <= hoje).sort().pop() || hoje;
    const entregue = feita(p, 'entrega'), due = ok(p.due) ? p.due : '', atraso = !p.paused && !entregue && due && due < hoje ? entre(due, hoje) : 0, parado = entre(mov, hoje);
    return { cliente: p.client || p.name || 'Cliente', k: falta[0], etapa: falta[1], feitas: l.filter(e => feita(p, e[0])).length, total: l.length, due, dias: due ? entre(hoje, due) : null, atraso, parado, pausado: !!p.paused, entregue, vendedor: p.seller || '', com: CLIENTE.has(falta[0]) ? 'cliente' : 'voce', valor: num(p.value) };
  }).filter(Boolean);
  const vivos = proj.filter(p => !p.pausado), ativos = vivos.filter(p => !p.entregue);
  const ordem = p => (p.pausado ? 9e5 : p.entregue ? 8e5 : p.atraso ? -1000 - p.atraso : p.dias == null ? 7e5 : p.dias);
  proj.sort((a, b) => ordem(a) - ordem(b));
  const atrasados = ativos.filter(p => p.atraso), parados = ativos.filter(p => !p.atraso && p.parado >= 5), perto = ativos.filter(p => !p.atraso && p.dias != null && p.dias <= 7);

  // ---- a receber e a pagar
  const rec = tx.filter(t => t.tipo === 'Entrada' && aberto(t)), recVenc = rec.filter(t => venc(t) && venc(t) < hoje), recHoje = rec.filter(t => venc(t) === hoje);
  const junta = l => { const g = new Map(); for (const t of l) { const k = parte(t).toLowerCase(), o = g.get(k) || { n: parte(t), v: 0, q: 0, desde: venc(t) }; o.v = c2(o.v + num(t.valor)); o.q++; if (venc(t) < o.desde) o.desde = venc(t); g.set(k, o); } return [...g.values()].map(o => ({ ...o, dias: entre(o.desde, hoje) })).sort((a, b) => b.v - a.v); };
  const devem = junta(recVenc), sai = tx.filter(t => t.tipo === 'Saída' && aberto(t) && !ehCom(t)), pagar = [], gC = {};
  for (const c of comissoes.filter(c => !c.espera && c.due <= maisDias(hoje, 7))) { const f = c.due > hoje ? c.due : ''; const k = c.seller + '|' + f; gC[k] = gC[k] || { n: c.seller, det: 'comissão', v: 0, d: f || hoje, com: true }; gC[k].v = c2(gC[k].v + num(c.amount)); if (!f && c.due < hoje) gC[k].venceu = true; }
  pagar.push(...Object.values(gC), ...sai.filter(t => venc(t) <= maisDias(hoje, 7)).map(t => ({ n: nomeS(t), det: t.categoriaFinanceira || '', v: c2(t.valor), d: venc(t), venceu: venc(t) < hoje })));
  pagar.sort((a, b) => a.d.localeCompare(b.d) || b.v - a.v);
  const pagarJa = pagar.filter(x => x.d <= hoje);

  // ---- o mes (no dia 1o, de manha, fecha o mes que acabou)
  const fecha = !noite && hoje.slice(8) === '01', m = fecha ? ontem.slice(0, 7) : hoje.slice(0, 7), ate = fecha ? ontem : hoje, ma = mesAntes(m);
  const noMes = caixa.filter(x => x.d.slice(0, 7) === m && x.d <= ate), diaN = ate === fimMes(m) ? '31' : ate.slice(8), ant = caixa.filter(x => x.d.slice(0, 7) === ma && x.d.slice(8) <= diaN);
  const entrou = soma(noMes.filter(x => x.e), x => x.v), saiu = soma(noMes.filter(x => !x.e), x => x.v), aE = soma(ant.filter(x => x.e), x => x.v), aS = soma(ant.filter(x => !x.e), x => x.v);
  const porDia = Array.from({ length: +fimMes(m).slice(8) }, (_, i) => { const d = m + '-' + String(i + 1).padStart(2, '0'), l = noMes.filter(x => x.d === d); return { d, e: soma(l.filter(x => x.e), x => x.v), s: soma(l.filter(x => !x.e), x => x.v) }; });
  const gCat = new Map(); for (const x of noMes.filter(x => !x.e)) { const n = String(ehCom(x.t) ? 'Comissão' : x.t.categoriaFinanceira || 'Outros').trim(), k = n.toLowerCase(), o = gCat.get(k) || { n: n[0].toUpperCase() + n.slice(1), v: 0 }; o.v = c2(o.v + x.v); gCat.set(k, o); }
  const vKey = t => t.projetoId || t.parcelamentoId || t.vendaId || t.id, vendasDe = (a, b) => { const g = new Map(); for (const t of tx.filter(t => t.tipo === 'Entrada' && comp(t) >= a && comp(t) <= b)) { const o = g.get(vKey(t)) || { n: parte(t), v: 0, vend: t.vendedor || '' }; o.v = c2(o.v + num(t.valor)); g.set(vKey(t), o); } return [...g.values()]; };
  const vendas = vendasDe(m + '-01', ate), fm = fimMes(m);
  const vaiEntrar = fecha ? 0 : soma(rec.filter(t => venc(t) >= hoje && venc(t) <= fm)), vaiSair = fecha ? 0 : c2(soma(sai.filter(t => venc(t) <= fm)) + soma(comissoes.filter(c => c.due <= fm && !(c.espera && c.due < hoje)), c => c.amount));

  // ---- a semana que passou (so na segunda de manha)
  let semana = null;
  if (!noite && new Date(hoje + 'T12:00:00Z').getUTCDay() === 1) {
    const de = maisDias(hoje, -7), at = ontem, l = caixa.filter(x => x.d >= de && x.d <= at), v = vendasDe(de, at), min = logs.filter(x => { const d = diaDe(x.started); return d >= de && d <= at; }).reduce((q, x) => q + num(x.minutes), 0);
    const ent = db.projects.filter(p => { const s = p.steps?.entrega; const d = s?.done ? diaDe(s.at) : ''; return d >= de && d <= at; }).map(p => p.client || p.name), et = db.projects.reduce((q, p) => q + Object.values(p.steps || {}).filter(s => { const d = s?.done ? diaDe(s.at) : ''; return d >= de && d <= at; }).length, 0);
    semana = { de, ate: at, entrou: soma(l.filter(x => x.e), x => x.v), saiu: soma(l.filter(x => !x.e), x => x.v), vendas: v.length, valorVendas: soma(v, x => x.v), quem: v, entregues: ent, etapas: et, minutos: min, dias: Array.from({ length: 7 }, (_, i) => { const d = maisDias(de, i), y = l.filter(x => x.d === d); return { d, e: soma(y.filter(x => x.e), x => x.v), s: soma(y.filter(x => !x.e), x => x.v) }; }) };
  }

  // ---- as coisas mais importantes, em ordem
  const cN = s => (s.length > 27 ? s.slice(0, 26).trim() + '…' : s), P = [], R$ = v => 'R$ ' + num(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), dd = n => n + (n === 1 ? ' dia' : ' dias'), br = d => d.slice(8) + '/' + d.slice(5, 7);
  for (const p of atrasados.slice(0, 2)) P.push({ k: 'ruim', t: `${cN(p.cliente)}: ${dd(p.atraso)} de atraso`, s: `Falta ${p.etapa} · está ${p.com === 'cliente' ? 'com o cliente, cobre a resposta' : 'com você'}` });
  for (const p of perto.filter(p => p.dias <= 2).slice(0, 2)) P.push({ k: 'aviso', t: `${cN(p.cliente)}: entrega ${p.dias === 0 ? 'hoje' : p.dias === 1 ? 'amanhã' : 'em 2 dias'}`, s: `Falta ${p.etapa} · etapa ${p.feitas + 1} de ${p.total}` });
  if (recHoje.length) P.push({ k: 'bom', t: `Vence hoje para receber: ${R$(soma(recHoje))}`, s: recHoje.map(parte).slice(0, 3).join(', ') });
  if (pagarJa.length) P.push({ k: 'aviso', t: `Pagar: ${R$(soma(pagarJa, x => x.v))}`, s: pagarJa.slice().sort((a, b) => b.v - a.v).slice(0, 3).map(x => `${x.n}${x.com ? ' (comissão)' : ''} ${R$(x.v)}`).join(' · ') });
  if (devem.length) P.push({ k: 'ruim', t: `Cobrar ${cN(devem[0].n)}: ${R$(devem[0].v)}`, s: `Venceu há ${dd(devem[0].dias)}` + (devem.length > 1 ? ` · ao todo ${devem.length} clientes devem ${R$(soma(devem, x => x.v))}` : '') });
  for (const p of parados.slice(0, 1)) P.push({ k: 'aviso', t: `${cN(p.cliente)}: parado há ${dd(p.parado)}`, s: `Falta ${p.etapa} · está ${p.com === 'cliente' ? 'com o cliente' : 'com você'}` });

  const curto = noite ? `Hoje: entrou ${R$(doDia(hoje).entrou)} e gastou ${R$(doDia(hoje).saiu)}. Esqueceu de lançar algo? Escreva aqui.`
    : [`${atrasados.length ? atrasados.length + (atrasados.length === 1 ? ' projeto atrasado' : ' projetos atrasados') : 'Nenhum projeto atrasado'}`, recHoje.length ? `vence hoje ${R$(soma(recHoje))} para receber` : '', pagarJa.length ? `pagar ${R$(soma(pagarJa, x => x.v))}` : 'nada para pagar hoje'].filter(Boolean).join(' · ') + '.';
  const amanha = maisDias(hoje, 1);
  const empresa = noite ? null : daEmpresa({ db, tx, comissoes, metas, plano, hoje, ontem, m, ate, feita, vendasDe });
  return { tipo, hoje, curto, empresa, fazer: fazerHoje(db.projects.filter(p => etapasDoServico(p).some(e => !feita(p, e[0]))), hoje), prioridades: P.slice(0, 5), hojeDia: doDia(hoje), ontem: doDia(ontem),
    projetos: { lista: proj, andamento: ativos.length, atrasados: atrasados.length, parados: parados.length, perto: perto.length, comCliente: ativos.filter(p => p.com === 'cliente').length, comVoce: ativos.filter(p => p.com === 'voce').length },
    receber: { hoje: soma(recHoje), vencido: soma(recVenc), devem, qtd: recVenc.length, aVencer: soma(rec.filter(t => venc(t) > hoje)) }, pagar: { lista: pagar, ja: soma(pagarJa, x => x.v), semana: soma(pagar.filter(x => x.d > hoje), x => x.v) },
    mes: { m, ate, fecha, entrou, saiu, sobrou: c2(entrou - saiu), antes: { m: ma, entrou: aE, saiu: aS, sobrou: c2(aE - aS) }, porDia, gastos: [...gCat.values()].sort((a, b) => b.v - a.v), vendas: vendas.length, valorVendas: soma(vendas, x => x.v), vaiEntrar, vaiSair, previsao: c2(entrou - saiu + vaiEntrar - vaiSair) },
    semana, amanha: { dia: amanha, receber: rec.filter(t => venc(t) === amanha).map(t => ({ n: parte(t), v: c2(t.valor) })), pagar: [...sai.filter(t => venc(t) === amanha).map(t => ({ n: nomeS(t), v: c2(t.valor) })), ...comissoes.filter(c => c.due === amanha && !c.espera).map(c => ({ n: c.seller + ' (comissão)', v: c2(c.amount) }))], entregas: ativos.filter(p => p.due === amanha).map(p => p.cliente) },
    trabalhado: logs.filter(x => diaDe(x.started) === hoje).reduce((q, x) => q + num(x.minutes), 0), etapasHoje: db.projects.flatMap(p => Object.entries(p.steps || {}).filter(([, s]) => s?.done && diaDe(s.at) === hoje).map(([k]) => ({ cliente: p.client || p.name, etapa: ETAPAS.find(e => e[0] === k)?.[1] || k }))), vendasHoje: vendasDe(hoje, hoje) };
}

// Contas fixas que o dono informou (29/12/2026). Entram no que tem para pagar so com o que ainda nao foi lancado ou pago no mes.
const FIXAS = [{ n: 'Claude', rx: /claude|anthropic/i, v: 1100, dia: 10, det: 'Assinatura mensal' }, { n: 'GBP Check', rx: /gbp|\bg\w*p\w* ?che[ck]+/i, v: 200, dia: 10, det: 'Relatórios do Google' }, { n: 'Crédito de celular', rx: /cr[eé]dito.*(celular|chip)|recarga/i, v: 240, dia: 10, det: 'Números dos WhatsApps' }];
const FIXAS_DESDE = '2027-01';
// A meta do mes e a mesma do Relatorio de Metas (lib/metas.js); sem ela, vale a da tela do Financeiro.
const metaDo = (plano, metas, m) => num(plano?.[m]?.meta) || num(metas?.[m]?.receita);

// Dados do Relatorio da Empresa (8h): vendas por vendedor e meta, recebimento e tudo o que tem para pagar, conta por conta.
function daEmpresa({ db, tx, comissoes, metas, plano, hoje, ontem, m, ate, feita, vendasDe }) {
  const f15 = maisDias(hoje, 14), mP = f15.slice(0, 7), fmP = fimMes(mP), lim = fmP > f15 ? fmP : f15, nomeV = v => String(v || '').trim().split(/\s+/)[0] || 'Eliel';
  // vendas do mes, por vendedor
  const porV = new Map(); for (const v of vendasDe(m + '-01', ate)) { const k = nomeV(v.vend), o = porV.get(k) || { n: k, q: 0, v: 0 }; o.q++; o.v = c2(o.v + v.v); porV.set(k, o); }
  const doMes = tx.filter(t => t.tipo === 'Entrada' && comp(t) >= m + '-01' && comp(t) <= ate), vendido = soma(doMes), recebido = soma(doMes.filter(t => t.pago));
  // quem deve e o que vai entrar, parcela por parcela
  const rec = tx.filter(t => t.tipo === 'Entrada' && aberto(t) && venc(t)).map(t => ({ n: parte(t), v: c2(t.valor), d: venc(t), det: String(t.servicoProduto || '').slice(0, 30) })).sort((a, b) => a.d.localeCompare(b.d));
  // o que tem para pagar
  const L = [];
  for (const c of comissoes) if (ok(c.due) && c.due <= lim && !(c.espera && c.due < hoje)) L.push({ d: c.due, n: c.seller, det: 'Comissão: ' + c.client, conta: c.espera ? 'se o cliente pagar' : 'comissão', v: c2(c.amount), com: true, espera: !!c.espera });
  const esperando = comissoes.filter(c => c.espera && ok(c.due) && c.due < hoje).map(c => ({ n: c.seller, det: c.client, v: c2(c.amount) }));
  const sai = tx.filter(t => t.tipo === 'Saída' && !ehCom(t)), nomeT = t => [t.nomeDespesa, t.clienteFornecedor, t.descricao].join(' ');
  for (const t of sai) if (aberto(t) && venc(t) && venc(t) <= lim) L.push({ d: venc(t), n: nomeS(t), det: String(t.categoriaFinanceira || 'Despesa'), conta: 'lançado no Gestão', v: c2(t.valor) });
  for (const mm of [...new Set([hoje.slice(0, 7), mP])]) if (mm >= FIXAS_DESDE) for (const x of FIXAS) {
    const d = mm + '-' + String(x.dia).padStart(2, '0'), ja = soma(sai.filter(t => x.rx.test(nomeT(t)) && (t.pago ? String(t.dataPagamento || t.data).slice(0, 7) : venc(t).slice(0, 7)) === mm)), falta = c2(x.v - ja);
    if (d >= hoje && falta > 0.05 * x.v) L.push({ d, n: x.n, det: x.det, conta: ja ? 'falta do valor fixo' : 'valor fixo', v: falta, fixa: true });
  }
  L.sort((a, b) => a.d.localeCompare(b.d) || b.v - a.v);
  const ent = db.projects.filter(p => { const s = p.steps?.entrega; return s?.done && diaDe(s.at) === ontem; }).map(p => p.client || p.name);
  return { m, ate, meta: metaDo(plano, metas, m), qtdMeta: plano?.[m]?.qtd || null, metasProx: [1, 2].map(i => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + i, 1)).toISOString().slice(0, 7); return { m: d, v: metaDo(plano, metas, d) }; }).filter(x => x.v), vendedores: [...porV.values()].sort((a, b) => b.v - a.v), vendido, recebido,
    vencidas: rec.filter(x => x.d < hoje).map(x => ({ ...x, dias: entre(x.d, hoje) })), entrar: rec.filter(x => x.d >= hoje && x.d <= f15), f15, pagar: L, esperando, mP,
    prontoSemPagar: db.projects.filter(p => !p.paused && (feita(p, 'noar') || feita(p, 'entrega')) && !feita(p, 'pagamento')).map(p => ({ n: p.client || p.name || 'Cliente', v: num(p.value) })),
    vendeuOntem: vendasDe(ontem, ontem), entregouOntem: ent };
}
