// Cronograma de cada projeto e a lista "Fazer hoje". So conta em cima das etapas ja marcadas: nao guarda nada a mais.
// Este arquivo tambem e copiado para dentro da tela de Projetos (build2.py), por isso nao importa nada.

// Dia em que cada etapa cai, contando do dia em que o formulario chega (dia 0) ate a entrega (dia 6).
const CR_DIA = { site1: 0, reformulacao: 3, aprovacao: 4, noar: 4, google: 5, instagram: 5, entrega: 6, pagamento: 6 };
const CR_SERV = { site: ['site'], google: ['google'], both: ['site', 'google'], instagram: ['instagram'], site_ig: ['site', 'instagram'], google_ig: ['google', 'instagram'], todos: ['site', 'google', 'instagram'] };
const CR_DE = { site1: 'site', reformulacao: 'site', aprovacao: 'site', noar: 'site', google: 'google', instagram: 'instagram' };
const CR_FAZER = { site1: 'Montar a 1ª versão e enviar ao cliente', reformulacao: 'Fazer os ajustes que o cliente pediu', noar: 'Colocar o site no ar', google: 'Fazer o perfil do Google', instagram: 'Fazer o Instagram', entrega: 'Entregar ao cliente' };
const CR_ESPERA = { formulario: 'preencher o formulário', aprovacao: 'ver o site e responder', pagamento: 'pagar', pediu: 'o prazo que ele pediu' };
// Projeto que ja estava aberto antes do cronograma existir entra pela etapa em que estava neste dia.
const CR_DESDE = '2026-12-31';

const crOk = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const crDia = v => (!v ? '' : crOk(String(v)) ? String(v) : new Date((typeof v === 'number' || /^\d+$/.test(v) ? Number(v) : Date.parse(v)) - 3 * 36e5).toISOString().slice(0, 10));
const crMais = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const crEntre = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const crMax = (...l) => l.filter(crOk).sort().pop() || '';

// O que e do projeto hoje: o que voce faz (com a data) e o que esta com o cliente (ha quantos dias).
function cronoDe(p, hoje) {
  const sv = CR_SERV[p.service] || ['site'], tem = k => !CR_DE[k] || sv.includes(CR_DE[k]);
  const ok = k => !!p.steps?.[k]?.done, em = k => (ok(k) ? crDia(p.steps[k].at) || hoje : '');
  const out = { fazer: [], espera: [], datas: {} };
  if (p.paused) return out;
  // O cliente pediu para esperar: ate a data marcada, nada e cobrado de ninguem.
  if (p.espera && crOk(p.espera.ate) && p.espera.ate >= hoje) { out.espera.push({ k: 'pediu', desde: crDia(p.espera.em) || hoje, ate: p.espera.ate, motivo: String(p.espera.motivo || '') }); return out; }
  const trab = ['site1', 'reformulacao', 'aprovacao', 'noar', 'google', 'instagram'].filter(tem), comecou = trab.some(ok) || ok('entrega');
  const inicio = crOk(p.start) ? p.start : hoje;
  // Site sem formulario: nada comeca. Fica com o cliente.
  if (sv.includes('site') && !ok('formulario') && !comecou) { out.espera.push({ k: 'formulario', desde: crMax(inicio, em('contrato')) || hoje }); return out; }
  const ancora = crMax(ok('formulario') ? em('formulario') : inicio, CR_DESDE);
  const aprovou = ok('aprovacao'), pronta = k => ok(k) || (k === 'reformulacao' && aprovou);
  const resta = [...trab, 'entrega', 'pagamento'].filter(k => !(pronta(k) && (em(k) || '') < ancora));
  const r0 = Math.min(6, ...resta.map(k => CR_DIA[k])), den = 6 - r0, fim = crOk(p.due) && p.due > ancora ? p.due : crMais(ancora, den), vao = crEntre(ancora, fim);
  const data = k => (den ? crMais(ancora, Math.round((CR_DIA[k] - r0) * vao / den)) : fim);
  for (const k of resta) out.datas[k] = data(k);
  const fazer = (k, depoisDe) => out.fazer.push({ k, d: crMax(data(k), depoisDe) });
  if (tem('site1')) {
    if (!ok('site1')) fazer('site1', ancora);
    else if (!aprovou) {
      // Com o cliente ate ele responder. Se pediu ajustes, volta para voce.
      if (p.ajuste && !ok('reformulacao')) out.fazer.push({ k: 'reformulacao', d: crDia(p.ajuste) || hoje });
      else out.espera.push({ k: 'aprovacao', desde: crMax(em('site1'), em('reformulacao')) || hoje });
    } else if (!ok('noar')) fazer('noar', em('aprovacao'));
  }
  for (const k of ['google', 'instagram']) if (tem(k) && !ok(k)) fazer(k, ancora);
  const antes = ['site1', 'aprovacao', 'noar', 'google', 'instagram'].filter(tem);
  if (!ok('entrega')) { if (antes.every(ok)) fazer('entrega', crMax(...antes.map(em))); }
  else if (!ok('pagamento')) out.espera.push({ k: 'pagamento', desde: em('entrega') || hoje });
  return out;
}

// A lista do dia, de todos os projetos: atrasado primeiro, depois o de hoje.
function fazerHoje(projects, hoje) {
  const r = { atrasado: [], hoje: [], amanha: [], depois: [], espera: [] }, am = crMais(hoje, 1);
  for (const p of projects || []) {
    const c = cronoDe(p, hoje), base = { id: p.id, cliente: p.client || p.name || 'Cliente', entrega: crOk(p.due) ? p.due : '' };
    for (const x of c.fazer) { const it = { ...base, k: x.k, tarefa: CR_FAZER[x.k] || x.k, d: x.d, atraso: x.d < hoje ? crEntre(x.d, hoje) : 0 }; (it.atraso ? r.atrasado : x.d === hoje ? r.hoje : x.d === am ? r.amanha : r.depois).push(it); }
    for (const x of c.espera) r.espera.push({ ...base, k: x.k, oQue: CR_ESPERA[x.k] || x.k, desde: x.desde, dias: Math.max(0, crEntre(x.desde, hoje)), ate: x.ate || '', motivo: x.motivo || '' });
  }
  const pe = (a, b) => (a.entrega || '9').localeCompare(b.entrega || '9') || a.cliente.localeCompare(b.cliente);
  r.atrasado.sort((a, b) => b.atraso - a.atraso || pe(a, b)); r.hoje.sort(pe); r.amanha.sort(pe); r.depois.sort((a, b) => a.d.localeCompare(b.d) || pe(a, b)); r.espera.sort((a, b) => (!!a.ate - !!b.ate) || b.dias - a.dias || pe(a, b));
  return r;
}
/*FIM*/
export { cronoDe, fazerHoje, CR_FAZER, CR_ESPERA };
