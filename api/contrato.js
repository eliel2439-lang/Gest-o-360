// Contrato do cliente: o dono ve o PDF (pelo painel do dia ou logado) e o Autentique avisa quando alguem assina.
// Nada aqui e publico: sem o codigo do painel, a senha ou a assinatura do aviso, nao responde.
import { banco, PREFIXO, temAcesso } from './_banco.js';
import { KP } from '../lib/plano.js';
import { KC, ler, chegouAviso, hookOk, hookSegredoOk, segredoHook } from '../lib/contratos.js';

export const config = { api: { bodyParser: false } };
const ipDe = req => String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '?').split(',')[0].trim();
const bruto = req => new Promise((ok, erro) => { const p = []; let n = 0; req.on('data', d => { n += d.length; if (n > 2e6) { req.destroy(); erro(new Error('grande')); } else p.push(d); }); req.on('end', () => ok(Buffer.concat(p))); req.on('error', erro); });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const c = await banco(), agora = Date.now(), q = req.query || {};
    if (req.method === 'POST') {
      const corpo = await bruto(req);
      if (!hookOk(corpo, req.headers['x-autentique-signature']) && !(await hookSegredoOk(c, q.w))) return res.status(401).json({ error: 'assinatura' });
      let ev = null; try { ev = JSON.parse(corpo.toString('utf8')); } catch (e) { return res.status(400).json({ error: 'json' }); }
      await chegouAviso(c, ev, agora);
      return res.status(200).json({ ok: true });
    }
    if (req.method !== 'GET') return res.status(405).json({ error: 'Metodo nao permitido.' });
    const ip = ipDe(req), kt = PREFIXO + 'tentativas:contrato:' + ip;
    if (Number(await c.get(kt)) >= 20) return res.status(429).json({ error: 'Muitas tentativas.' });
    const k = String(q.k || ''), certo = await c.get(KP), dono = temAcesso(req) || (k && certo && k === certo);
    if (!dono) { const n = await c.incr(kt); if (n === 1) await c.expire(kt, 900); return res.status(404).json({ error: 'nao encontrado' }); }
    if (q.hook === '1') return res.status(200).json({ ok: true, url: `https://${req.headers.host}/api/contrato?w=${await segredoHook(c)}`, chave: !!process.env.AUTENTIQUE_TOKEN, cpf: !!process.env.CONTRATADO_CPF, fila: (await c.lRange(PREFIXO + 'robo:avisos', 0, -1)).map(t => { try { const x = JSON.parse(t); return [x.id, Math.round((agora - x.t) / 60000)]; } catch (e) { return null; } }).filter(Boolean) });   // fila: so o codigo do aviso e ha quantos minutos espera (sem texto)
    const pid = String(q.projeto || '').slice(0, 120), o = pid ? await ler(c, pid) : null;
    if (!o) return res.status(404).json({ error: 'Este projeto ainda não tem contrato.' });
    const b64 = await c.get((q.assinado === '1' ? KC.ass : KC.pdf) + pid);
    if (!b64) return res.status(404).json({ error: 'Sem PDF guardado.' });
    res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', 'inline; filename="contrato.pdf"');
    return res.status(200).end(Buffer.from(b64, 'base64'));
  } catch (e) { console.error('contrato', e.message); return res.status(500).json({ error: 'Erro no contrato.' }); }
}
