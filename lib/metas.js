// Plano de metas de venda e as vendas de verdade, para o Relatorio de Metas. So leitura dos lancamentos: nada aqui altera venda ou pagamento.
const num = v => Number(v) || 0, c2 = v => Math.round(num(v) * 100) / 100, ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const sa = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const EQUIPE = ['Eliel', 'Guilherme', 'Raquel', 'Marcos'], PRECO = { Eliel: 599, Guilherme: 699, Raquel: 699, Marcos: 699 }, INICIO = '2027-01';
export const FIXA = { nome: 'Adorada', valor: 250, dia: 28 };                       // mensalidade que conta na meta, no dia 28
const PLANO = { '2027-01': { meta: 15000, qtd: { Eliel: 15, Guilherme: 6, Raquel: 2, Marcos: 1 } }, '2027-02': { meta: 20000 }, '2027-03': { meta: 25000 } };
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'], NOME = ['janeiro', 'fevereiro', 'março', ...MESES.slice(3)];

// Quantidade de cada um quando ninguem disse: 60% do Eliel a 599 e o resto dos vendedores a 699, na proporcao de janeiro (6, 2 e 1).
export function divide(meta) {
  const e = Math.round(0.6 * meta / 599), v = Math.max(0, Math.ceil((meta - FIXA.valor - e * 599) / 699)), p = [['Guilherme', 6], ['Raquel', 2], ['Marcos', 1]].map(([n, k]) => ({ n, x: v * k / 9 })), q = Object.fromEntries(p.map(o => [o.n, Math.floor(o.x)]));
  let s = v - p.reduce((a, o) => a + Math.floor(o.x), 0); for (const o of [...p].sort((a, b) => (b.x % 1) - (a.x % 1))) if (s-- > 0) q[o.n]++;
  return { Eliel: e, ...q };
}
// O que foi dito no grupo vale mais; depois o combinado de janeiro a marco; depois a meta gravada na tela do Financeiro.
export function planoDo(m, salvo = {}, tela = {}) {
  const meta = num(salvo?.[m]?.meta) || num(PLANO[m]?.meta) || (m >= INICIO ? num(tela?.[m]?.receita) : 0);
  if (!meta) return null;
  const s = salvo?.[m]?.qtd, trocou = num(salvo?.[m]?.meta) && num(salvo[m].meta) !== num(PLANO[m]?.meta);
  return { m, meta, qtd: { ...divide(meta), ...(trocou ? {} : PLANO[m]?.qtd || {}), ...(s || {}) }, dito: !!(s || PLANO[m]?.qtd) };
}

const chave = t => t.projetoId || t.parcelamentoId || t.vendaId || '';
const parc = t => { const x = /parcela\s*(\d+)\s*(?:\/|de)\s*(\d+)/i.exec(t.descricao || ''); return num(t.parcelaNumero) || (x ? +x[1] : 1); };
const ehFixa = t => sa(t.clienteFornecedor || t.cliente).includes('adorada') && num(t.valor) <= FIXA.valor * 1.2;
// Uma venda = todas as parcelas juntas, pelo valor cheio, no dia em que fechou.
export function vendas(tx) {
  const g = new Map(), ent = tx.filter(t => t.tipo === 'Entrada' && num(t.valor) > 0 && !ehFixa(t)).map(t => ({ t, d: String(t.dataCompetencia || t.data || '').slice(0, 10), n: String(t.clienteFornecedor || t.cliente || '').trim() })).filter(x => ok(x.d)).sort((a, b) => a.d.localeCompare(b.d) || parc(a.t) - parc(b.t));
  for (const x of ent) {
    let k = chave(x.t);
    // parcela solta (sem ligacao gravada): entra na venda mais recente do mesmo cliente, nao vira venda nova
    if (!k && parc(x.t) > 1) { const l = [...g.values()].filter(o => sa(o.n) === sa(x.n)); if (l.length) k = l[l.length - 1].k; }
    k = k || x.t.id;
    const o = g.get(k) || { k, n: x.n || 'Cliente', d: x.d, v: 0, quem: '', ps: [] };
    o.v = c2(o.v + num(x.t.valor)); if (x.d < o.d) o.d = x.d; o.quem = o.quem || String(x.t.vendedor || '').trim().split(/\s+/)[0];
    if (x.t.pago) o.ps.push({ d: String(x.t.dataPagamento || x.d).slice(0, 10), v: num(x.t.valor) });
    g.set(k, o);
  }
  return [...g.values()].map(o => ({ d: o.d, n: o.n, v: o.v, quem: o.quem || 'Eliel', ps: o.ps })).sort((a, b) => a.d.localeCompare(b.d));
}
export function paraRelatorio({ tx, salvo, tela, hoje }) {
  const m0 = hoje.slice(0, 7) < INICIO ? INICIO : hoje.slice(0, 7), a = +m0.slice(0, 4), q = Math.floor((+m0.slice(5, 7) - 1) / 3) * 3;
  const ms = [...new Set([...[1, 2, 3].map(i => `${a}-${String(q + i).padStart(2, '0')}`), new Date(Date.UTC(a, +m0.slice(5, 7) - 2, 1)).toISOString().slice(0, 7)])].sort();
  const pg = tx.filter(t => t.tipo === 'Entrada' && ehFixa(t) && t.pago).map(t => ({ d: String(t.dataPagamento || t.data).slice(0, 10), c: String(t.dataCompetencia || t.data || '').slice(0, 7), v: num(t.valor) }));
  return { inicio: INICIO, m: m0, planos: Object.fromEntries(ms.map(m => [m, planoDo(m, salvo, tela)]).filter(x => x[1])), trimestre: [1, 2, 3].map(i => `${a}-${String(q + i).padStart(2, '0')}`), vendas: vendas(tx), fixa: { ...FIXA, pagos: pg }, equipe: EQUIPE, preco: PRECO };
}

// "meta de fevereiro 22 mil", "meta de fevereiro: eu 20, Guilherme 8, Raquel 3, Marcos 2", "qual a meta de fevereiro?"
export function lerMeta(texto, hoje) {
  const t = sa(texto);
  // "relatorio" traz os tres (Metas, Empresa e Prospeccao); o nome de um traz so ele.
  const pd = t.match(/^(?:(?:me )?(?:manda|mande|envia|quero|gera|faz)(?: ai)? )?(?:(?:o|a|os|as|um|todos os|os tres|os 3|3|tres) )?(?:relatorios?(?: (?:de|da|das|do))?(?: |$))?(metas?|empresa|prospeccao|todos|completo|manha|agora)?[?.!]*$/);
  if (pd && (pd[1] || /relatorio/.test(t))) return { pdf: { meta: 'metas', metas: 'metas', empresa: 'empresa', prospeccao: 'prosp' }[pd[1]] || (/relatorio/.test(t) ? 'todos' : null) || undefined, nada: !/relatorio/.test(t) && /^(?:todos|completo|manha|agora)$/.test(pd[1] || '') };
  if (!/^(?:(?:muda|mudar|troca|coloca|poe|ajusta|altera|qual|quais)(?: e| sao)? )?(?:a |as )?(?:nova )?metas?\b/.test(t)) return null;
  const i = MESES.findIndex(x => new RegExp('\\b' + x + '\\b').test(t)); if (i < 0 && !/\b(?:desse|deste|do) mes\b/.test(t)) return null;
  let m = hoje.slice(0, 7); if (i >= 0) { const mh = +hoje.slice(5, 7) - 1, a = +hoje.slice(0, 4) + (i < mh ? 1 : 0); m = `${a}-${String(i + 1).padStart(2, '0')}`; }
  if (/^qua(?:l|is)/.test(t) || /\?$/.test(t)) return { m, ver: true };
  const qtd = {}; let r = t.replace(/\b20\d\d\b/g, ' ');
  for (const [n, rx] of [['Eliel', '(?:eu|eliel|minha|minhas)'], ['Guilherme', 'guilherme'], ['Raquel', 'raquel'], ['Marcos', 'marcos']]) { const x = new RegExp('\\b' + rx + '\\b\\s*(?:=|:|faz|com|vende)?\\s*(\\d{1,3})(?!\\d|[.,]\\d|\\s*mil)').exec(r); if (x) { qtd[n] = +x[1]; r = r.replace(x[0], ' '); } }
  const v = /(\d{1,3}(?:[.,]\d+)?)\s*mil\b|(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+|\d{4,6})(?:,\d{2})?\b/.exec(r), meta = v ? (v[1] ? Math.round(parseFloat(v[1].replace(',', '.')) * 1000) : +v[2].replace(/\./g, '')) : 0;
  if (!meta && !Object.keys(qtd).length) return { m, ver: true };
  if (meta && (meta < 500 || meta > 500000)) return { m, erro: true };
  return { m, meta, qtd };
}
export function fraseMeta(p, m) {
  const nm = NOME[+m.slice(5, 7) - 1], r$ = v => 'R$ ' + num(v).toLocaleString('pt-BR');
  if (!p) return `Ainda não tem meta de ${nm}. Escreva, por exemplo: meta de ${nm} 20 mil`;
  const total = EQUIPE.reduce((a, n) => a + (p.qtd[n] || 0) * PRECO[n], 0) + FIXA.valor;
  return `*Meta de ${nm}: ${r$(p.meta)}*\n` + EQUIPE.map(n => `${n}: ${p.qtd[n] || 0} ${p.qtd[n] === 1 ? 'venda' : 'vendas'} de ${r$(PRECO[n])}`).join('\n') + `\nCom a Adorada (${r$(FIXA.valor)}), as vendas somam ${r$(total)}` + (total < p.meta ? `. Faltam ${r$(p.meta - total)} para a meta: aumente a quantidade de alguém.` : '.') + `\nPara mudar: meta de ${nm}: eu 20, Guilherme 8, Raquel 3, Marcos 1`;
}
