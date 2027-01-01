// Perfil Google do cliente, lado do Claude (tarefa automatica ou conversa): le a ficha do Google do projeto e conta a etapa.
// So responde com o codigo da vez (k), criado quando a preparacao comeca.
import { banco, PREFIXO } from './_banco.js';
import { fichaGoo, dadosGoo, atualiza } from '../lib/google.js';

const ipDe = req => String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '?').split(',')[0].trim();
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const c = await banco(), b = req.method === 'POST' ? (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}) : {}, k = String((req.method === 'POST' ? b.k : req.query.k) || '');
    const kt = PREFIXO + 'tentativas:google:' + ipDe(req);
    if (Number(await c.get(kt)) >= 30) return res.status(429).json({ error: 'Muitas tentativas.' });
    const x = await fichaGoo(c, k);
    if (!x) { const n = await c.incr(kt); if (n === 1) await c.expire(kt, 900); return res.status(404).json({ error: 'Este código não vale (preparação trocada por outra ou projeto apagado).' }); }
    if (req.method === 'GET') return res.status(200).json({ ok: true, ...(await dadosGoo(c, x)) });
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido.' });
    const erro = await atualiza(c, x, b);
    if (erro) return res.status(400).json({ error: erro });
    const y = await fichaGoo(c, k);
    return res.status(200).json({ ok: true, estado: y?.o.estado || '' });
  } catch (e) { console.error('google', e.message); return res.status(500).json({ error: 'Erro no Google do projeto.' }); }
}
