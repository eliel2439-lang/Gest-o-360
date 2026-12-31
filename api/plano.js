// Plano do dia no celular. Com o codigo do link: ve o plano de hoje e marca o que fez. Com a senha do Gestao: pega ou troca o link.
import { banco, PREFIXO, temAcesso } from './_banco.js';
import { KP, CODP, linkPlano, codigoPlano, montaPlano, marcaPlano, mexeDados } from '../lib/plano.js';
import { sincronizar } from './comissao.js';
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
        return res.status(200).json({ ok: true, fala: { resposta: String(d.resposta || ''), lancou: d.lancou === true, acoes: (d.acoes || []).map(a => ({ tipo: a.tipo })), simulado: b.simular === true, pdf: !!d.pdf }, plano: await montaPlano(c, Date.now()) });
      }
      let erro = await mexeDados(c, b, agora);
      if (erro === null) { erro = await marcaPlano(c, { id: String(b.id || '').slice(0, 120), k: String(b.etapa || ''), acao: ['pediu', 'desfaz', 'espera', 'voltou'].includes(b.acao) ? b.acao : 'feito', ate: String(b.ate || ''), motivo: b.motivo }, agora); if (!erro) try { await sincronizar(); } catch (e) {} }
      if (erro) return res.status(400).json({ error: erro });
    } else if (req.method !== 'GET') return res.status(405).json({ error: 'Metodo nao permitido.' });
    return res.status(200).json({ ok: true, plano: await montaPlano(c, agora) });
  } catch (e) {
    console.error('plano', e.message);
    return res.status(500).json({ error: 'Não consegui abrir agora.' });
  }
}
