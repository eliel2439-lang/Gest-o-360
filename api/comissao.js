// Leva para o Painel de Prospeccao a comissao dos projetos salvos aqui.
// Le os projetos direto do banco, manda so o que mudou e guarda o resultado.
import crypto from 'node:crypto';
import { banco, PREFIXO, temAcesso } from './_banco.js';

const PAINEL = process.env.PAINEL_URL || 'https://painel-de-contabilidade.vercel.app/api/data';
const PROJETOS = PREFIXO + 'g360_projetos_v3', FEITO = PREFIXO + 'comissao:feito', TRAVA = PREFIXO + 'comissao:trava';
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const dia = ms => new Date(Number(ms) - 3 * 36e5).toISOString().slice(0, 10);
const ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const maisMes = (iso, n) => { const [y, m, d] = iso.split('-').map(Number), u = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(d, u))).toISOString().slice(0, 10); };

// Em que etapa o cliente esta, para o vendedor acompanhar. Mesma ordem da tela de Projetos.
export const ETAPAS = [['reuniao', 'Reunião'], ['contrato', 'Contrato'], ['formulario', 'Formulário'], ['site1', 'Site 1ª versão', 'site'], ['reformulacao', 'Reformulação', 'site'], ['aprovacao', 'Aprovação', 'site'], ['noar', 'Site no ar', 'site'], ['google', 'Google', 'google'], ['instagram', 'Instagram', 'instagram'], ['entrega', 'Entrega'], ['pagamento', 'Pagamento']];
// O que cada combinacao inclui. Cliente pode fechar so um, dois ou os tres.
export const SERVICOS = {site:['site'],google:['google'],both:['site','google'],instagram:['instagram'],site_ig:['site','instagram'],google_ig:['google','instagram'],todos:['site','google','instagram']};
export const etapasDoServico = p => ETAPAS.filter(e => !e[2] || (SERVICOS[p.service] || ['site']).includes(e[2]));
export function andamentoDe(p) {
  const l = etapasDoServico(p);
  const ok1 = k => !!p.steps?.[k]?.done, falta = l.find(e => !ok1(e[0]));
  return { etapa: falta ? falta[1] : 'Finalizado', feitas: l.filter(e => ok1(e[0])).length, total: l.length, prazo: ok(p.due) ? p.due : '', entregue: ok1('entrega'), pausado: !!p.paused, pago: ok1('pagamento') };
}

// Cliente pagou: o vendedor recebe no mesmo dia, inteiro. So o Pix parcelado divide.
export function itemDe(p) {
  const taxa = !norm(p.seller) || norm(p.seller) === 'eliel' ? 0 : Number(p.commissionPct ?? 50) || 0;
  if (!taxa || !(Number(p.value) > 0) || !ok(p.start)) return null;
  const pg = p.steps?.pagamento, en = p.steps?.entrega, pago = pg?.done ? dia(pg.at || Date.now()) : '';
  const q = p.payment === 'pix2' ? 2 : Math.min(24, Number(String(p.payment || '').match(/^Pix em (\d+)x$/)?.[1]) || 1);
  let datas;
  if (q > 1) datas = Array.from({ length: q }, (_, i) => maisMes(p.start, i)).map(d => (pago && d > pago ? pago : d));
  else if (pago) datas = [pago];
  else if (p.payment === 'avista' || p.payment === 'cartao') datas = [p.start];
  else datas = [en?.done && en.at ? dia(en.at) : ok(p.due) ? p.due : p.start];
  return { id: p.id, seller: p.seller, client: p.client || p.name, phone: p.phone || '', saleDate: p.start, saleValue: Number(p.value), rate: taxa, forma: p.payment || 'entrega', datas, clientePagou: !!pago, andamento: andamentoDe(p) };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!temAcesso(req)) return res.status(401).json({ error: 'Entre com a senha.' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido.' });
  const r = await sincronizar();
  return res.status(r.http || 200).json(r.corpo);
}

// Tambem usado pelo grupo Financeiro (api/robo.js).
export async function sincronizar() {
  let c, dono = '';
  try {
    c = await banco();
    dono = crypto.randomUUID();
    if (!(await c.set(TRAVA, dono, { NX: true, EX: 40 }))) return { corpo: { ok: false, ocupado: true } };
    const db = JSON.parse((await c.get(PROJETOS)) || 'null');
    const feito = JSON.parse((await c.get(FEITO)) || '{}');
    const itens = [], marcas = {};
    for (const p of db?.projects || []) {
      let it = itemDe(p);
      if (!it) { if (!feito[p.id] || feito[p.id].cancelado) continue; it = { id: p.id, cancelar: true, motivo: 'projeto sem comissao' }; }
      const m = crypto.createHash('sha1').update(JSON.stringify(it)).digest('hex');
      if (feito[p.id]?.m === m && feito[p.id].r?.ok) continue;
      marcas[p.id] = { m, cancelado: !!it.cancelar }; itens.push(it);
    }
    // So cancela o que foi excluido de proposito aqui, nunca o que apenas nao apareceu.
    for (const id of Object.keys(feito)) if (!feito[id].cancelado && db?.deleted?.[id] && !(db.projects || []).some(p => p.id === id)) { itens.push({ id, cancelar: true, motivo: 'projeto excluido' }); marcas[id] = { m: 'x', cancelado: true }; }
    if (itens.length) {
      const senha = decodeURIComponent(new URL(process.env.G360_REDIS_URL).password);
      const chave = crypto.createHmac('sha256', senha).update('g360-comissao-v1').digest();
      const texto = JSON.stringify(itens.slice(0, 200)), ts = Date.now();
      const r = await fetch(PAINEL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(25000), body: JSON.stringify({ action: 'g360_comissoes', itens: texto, ts, sig: crypto.createHmac('sha256', chave).update(ts + '.' + texto).digest('hex') }) });
      if (!r.ok) throw new Error('painel respondeu ' + r.status);
      const { respostas = {} } = await r.json();
      for (const [id, x] of Object.entries(respostas)) if (marcas[id]) feito[id] = { ...marcas[id], r: x };
      await c.set(FEITO, JSON.stringify(feito));
    }
    const vivos = new Set((db?.projects || []).map(p => p.id));
    return { corpo: { ok: true, enviados: itens.length, estado: Object.fromEntries(Object.entries(feito).filter(([id]) => vivos.has(id)).map(([id, x]) => [id, x.r])) } };
  } catch (e) {
    console.error('comissao', e.message);
    return { http: 502, corpo: { error: 'Nao consegui falar com o painel agora.' } };
  } finally {
    try { if (c && dono && (await c.get(TRAVA)) === dono) await c.del(TRAVA); } catch (e) {}
  }
}
