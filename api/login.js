import { banco, PREFIXO, senhaCerta, darAcesso, tirarAcesso, temAcesso } from './_banco.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(temAcesso(req) ? 200 : 401).json({ ok: temAcesso(req) });
  if (req.method === 'DELETE') { tirarAcesso(res); return res.status(200).json({ ok: true }); }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido.' });
  try {
    const c = await banco();
    const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '?').split(',')[0].trim();
    const k = PREFIXO + 'tentativas:' + ip;
    if (Number(await c.get(k)) >= 15) return res.status(429).json({ error: 'Muitas tentativas. Espere 15 minutos.' });
    if (!senhaCerta((req.body || {}).senha || '')) {
      await c.multi().incr(k).expire(k, 900).exec();
      return res.status(401).json({ error: 'Senha incorreta.' });
    }
    await c.del(k);
    darAcesso(res);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e.message);
    return res.status(500).json({ error: 'Servidor sem acesso ao banco agora.' });
  }
}
