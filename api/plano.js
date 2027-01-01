// Plano do dia no celular. Com o codigo do link: ve o plano de hoje e marca o que fez. Com a senha do Gestao: pega ou troca o link.
import { banco, PREFIXO, temAcesso } from './_banco.js';
import { ligada, eventos } from '../lib/agenda.js';
import { ler as lerContrato, situacao, podePublicar, KC } from '../lib/contratos.js';
import { situacaoPub, comeca as comecaPub } from '../lib/publica.js';
import { quadro as quadroGoo, botao as botaoGoo } from '../lib/google.js';
import { KP, CODP, linkPlano, codigoPlano, montaPlano, marcaPlano, mexeDados } from '../lib/plano.js';
import { sincronizar } from './comissao.js';
import { painelReun, mexeReun } from '../lib/reunioes.js';
import crypto from 'node:crypto';

export const config = { maxDuration: 60 };
const PAINEL = process.env.PAINEL_URL || 'https://painel-de-contabilidade.vercel.app/api/data';
// Fala ou texto do painel do dia: vai para o mesmo robo do grupo Financeiro, assinado com o segredo que os dois sistemas dividem.
async function falar(texto, simular) {
  const senha = decodeURIComponent(new URL(process.env.G360_REDIS_URL).password), chave = crypto.createHmac('sha256', senha).update('g360-painel-v1').digest();
  const ts = Date.now(), id = 'pn-' + ts + '-' + crypto.randomBytes(4).toString('hex');
  const sig = crypto.createHmac('sha256', chave).update(`${ts}.${id}.${simular ? 1 : 0}.${texto}`).digest('hex');
  const r = await fetch(PAINEL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(55000), body: JSON.stringify({ action: 'g360_grupo', id, t: ts, ts, texto, simular: simular === true, origem: 'painel', avisos: 1, sig }) });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d?.ok) throw new Error('painel respondeu ' + r.status);
  return d;
}

// Prospecção: quem está esperando resposta, vindo do Painel de Prospecção. Guarda por 5 minutos; se o Painel não responder, fica o último.
const KPR = PREFIXO + 'plano:prosp', KPO = PREFIXO + 'plano:prospok';
async function prospDe(c, agora, buscar) {
  let g = null; try { g = JSON.parse(await c.get(KPR)); } catch (e) {}
  if (buscar && (!g || agora - g.em > 5 * 60e3)) {
    try {
      const senha = decodeURIComponent(new URL(process.env.G360_REDIS_URL).password), chave = crypto.createHmac('sha256', senha).update('g360-painel-v1').digest(), ts = Date.now();
      const r = await fetch(PAINEL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(9000), body: JSON.stringify({ action: 'g360_prosp', ts, sig: crypto.createHmac('sha256', chave).update(`${ts}.prosp`).digest('hex') }) });
      const d = await r.json().catch(() => null);
      if (r.ok && d?.ok) { g = { em: agora, d: { ref: d.ref, imp: d.imp || [], equipe: d.equipe || [], fu: d.fu || 0 } }; await c.set(KPR, JSON.stringify(g), { EX: 7 * 86400 }); }
      else console.error('prosp', r.status);
    } catch (e) { console.error('prosp', e.message); }
  }
  if (!g) return null;
  const ok = (await c.hGetAll(KPO)) || {};
  for (const [k, v] of Object.entries(ok)) if (agora - Number(v) > 20 * 86400e3) await c.hDel(KPO, k);
  return { ...g.d, em: g.em, imp: g.d.imp.map(i => ({ ...i, k: `${String(i.n).replace(/\D/g, '')}.${i.t}` })).filter(i => !ok[i.k]) };
}
const planoCom = async (c, agora, buscar) => { const p = await montaPlano(c, agora); p.prosp = await prospDe(c, agora, buscar); p.gLigada = await ligada(c); p.agenda = p.gLigada ? (await eventos(c, p.hoje, agora, buscar)) || [] : [];
  // Situacao do contrato em cada projeto (so a situacao e se ha PDF; nenhum dado do cliente).
  try { const db = JSON.parse(await c.get(PREFIXO + 'g360_projetos_v3')), pj = typeof db === 'string' ? JSON.parse(db) : db; for (const x of p.projetos || []) { const pr = pj?.projects?.find(y => y.id === x.id); if (!pr) continue; const o = await lerContrato(c, pr.id), s = situacao(pr, o, !!pr.steps?.formulario?.done); try { const sp = await situacaoPub(c, pr); if (sp) x.pb = sp; x.pbPode = ['site', 'both', 'site_ig', 'todos'].includes(pr.service) && !!pr.steps?.aprovacao?.done && (!sp?.pub || ['falta', 'parou'].includes(sp.pub.k)); } catch (e) { console.error('plano pub', e.message); } if (s) x.ct = { ...s, pdf: !!o && o.estado !== 'falta' && !!(await c.exists(KC.pdf + pr.id)), ass: !!o?.guardou, link: o?.liberado && o?.estado === 'aguardando' ? o.link || '' : '' };
      // Site so vai ao ar com contrato assinado, salvo se o dono liberar: a tarefa de publicar mostra o que falta.
      if (s && !podePublicar(o)) for (const t of p.tarefas || []) if (t.id === pr.id && t.k === 'noar' && Array.isArray(t.falta) && !t.falta.includes('contrato assinado')) t.falta.push('contrato assinado'); } } catch (e) { console.error('plano contrato', e.message); }
  return p; };

const ipDe = req => String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '?').split(',')[0].trim();
async function conta(c, k, seg) { const n = await c.incr(k); if (n === 1) await c.expire(k, seg); return n; }

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  try {
    const c = await banco(), agora = Date.now(), b = req.body || {};
    // ----- dono -----
    if (req.query.link || b.trocar) {
      if (!temAcesso(req)) return res.status(401).json({ error: 'Entre com a senha.' });
      return res.status(200).json({ ok: true, link: linkPlano(await codigoPlano(c, req.method === 'POST' && b.trocar === true)) });
    }
    // ----- link do celular -----
    const k = String((req.method === 'GET' ? req.query.k : b.k) || ''), ip = ipDe(req);
    if (Number(await c.get(PREFIXO + 'tentativas:plano:' + ip)) >= 30) return res.status(429).json({ error: 'Muitas tentativas. Espere 15 minutos.' });
    const certo = await c.get(KP);
    if (!CODP.test(k) || !certo || k !== certo) { await conta(c, PREFIXO + 'tentativas:plano:' + ip, 900); return res.status(404).json({ error: 'link' }); }
    if (req.method === 'POST') {
      if (await conta(c, PREFIXO + 'tentativas:planomarca', 3600) > 300) return res.status(429).json({ error: 'Muitas marcações. Espere um pouco.' });
      if (b.acao === 'falar') {
        const texto = String(b.texto || '').replace(/\s+/g, ' ').trim().slice(0, 1500); if (!texto) return res.status(400).json({ error: 'Fale ou escreva o que aconteceu.' });
        if (await conta(c, PREFIXO + 'tentativas:planofala', 3600) > 80) return res.status(429).json({ error: 'Muitos pedidos nesta hora. Espere um pouco.' });
        let d; try { d = await falar(texto, b.simular === true); } catch (e) { console.error('falar', e.message); return res.status(502).json({ error: 'O robô não respondeu agora. Tente de novo.' }); }
        return res.status(200).json({ ok: true, fala: { resposta: String(d.resposta || ''), lancou: d.lancou === true, acoes: (d.acoes || []).map(a => ({ tipo: a.tipo })), simulado: b.simular === true, pdf: !!d.pdf }, plano: await planoCom(c, Date.now(), false) });
      }
      // Aba Reunioes: botoes (resultado, vendedor, remarcar, meta). Devolve so os dados da aba.
      if (String(b.acao || '').startsWith('reu_')) { const e = await mexeReun(c, b, agora); if (e) return res.status(400).json({ error: e }); if (e === null) return res.status(400).json({ error: 'Ação inválida.' }); return res.status(200).json({ ok: true, reun: await painelReun(c, String(b.mes || ''), Date.now(), false) }); }
      if (b.acao === 'pok' || b.acao === 'pvolta') { const pk = String(b.id || '').replace(/[^\d.]/g, '').slice(0, 40); if (!pk) return res.status(400).json({ error: 'Item inválido.' }); if (b.acao === 'pok') await c.hSet(KPO, pk, String(agora)); else await c.hDel(KPO, pk); return res.status(200).json({ ok: true, plano: await planoCom(c, agora, false) }); }
      // Google do cliente e publicacao do site: botoes do projeto (a confirmacao e feita na tela).
      if (['gprepara', 'gnome', 'gliberou', 'gentregue'].includes(b.acao)) { const e = await botaoGoo(c, { id: String(b.id || '').slice(0, 120), acao: b.acao, nome: b.nome }, agora); if (e) return res.status(400).json({ error: e }); return res.status(200).json({ ok: true, plano: await planoCom(c, Date.now(), false) }); }
      if (b.acao === 'pubcomeca') { const [e, fr] = await comecaPub(c, String(b.id || '').slice(0, 120), agora); if (e) return res.status(400).json({ error: e }); return res.status(200).json({ ok: true, aviso: fr.replace(/\*/g, ''), plano: await planoCom(c, Date.now(), false) }); }
      let erro = await mexeDados(c, b, agora);
      if (erro === null) { erro = await marcaPlano(c, { id: String(b.id || '').slice(0, 120), k: String(b.etapa || ''), acao: ['pediu', 'desfaz', 'espera', 'voltou'].includes(b.acao) ? b.acao : 'feito', ate: String(b.ate || ''), motivo: b.motivo }, agora); if (!erro) try { await sincronizar(); } catch (e) {} }
      if (erro) return res.status(400).json({ error: erro });
    } else if (req.method !== 'GET') return res.status(405).json({ error: 'Metodo nao permitido.' });
    if (req.method === 'GET' && req.query.reun) return res.status(200).json({ ok: true, reun: await painelReun(c, String(req.query.reun), agora, true) });
    return res.status(200).json({ ok: true, plano: await planoCom(c, agora, req.method === 'GET') });
  } catch (e) {
    console.error('plano', e.message);
    return res.status(500).json({ error: 'Não consegui abrir agora.' });
  }
}
