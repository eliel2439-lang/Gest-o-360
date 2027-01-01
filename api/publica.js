// Publicacao do site, lado do Claude (tarefa automatica ou conversa): le a ficha da publicacao e conta a etapa.
// So responde com o codigo da vez (k), que o Gestao 360 gera quando o dono escreve que o cliente aprovou.
import { banco, PREFIXO } from './_banco.js';
import { fichaPub, dadosPub, atualiza } from '../lib/publica.js';

const ipDe = req => String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '?').split(',')[0].trim();
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const c = await banco(), b = req.method === 'POST' ? (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}) : {}, k = String((req.method === 'POST' ? b.k : req.query.k) || '');
    const kt = PREFIXO + 'tentativas:publica:' + ipDe(req);
    if (Number(await c.get(kt)) >= 30) return res.status(429).json({ error: 'Muitas tentativas.' });
    const x = await fichaPub(c, k);
    if (!x) { const n = await c.incr(kt); if (n === 1) await c.expire(kt, 900); return res.status(404).json({ error: 'Este código não vale (publicação trocada por outra ou já encerrada).' }); }
    if (req.method === 'GET') return res.status(200).json({ ok: true, ...(await dadosPub(c, x)) });
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido.' });
    const erro = await atualiza(c, x, b);
    if (erro) return res.status(400).json({ error: erro });
    const y = await fichaPub(c, k);
    return res.status(200).json({ ok: true, etapa: y?.o.etapa || '' });
  } catch (e) { console.error('publica', e.message); return res.status(500).json({ error: 'Erro na publicação.' }); }
}
