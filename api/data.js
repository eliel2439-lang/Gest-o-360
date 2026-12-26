// Le e grava os dados do Gestao 360. Exige o acesso dado por /api/login.
// Os modulos enviam 'value' ja como texto JSON: grava-se como veio, sem serializar de novo.
import { banco, PREFIXO, temAcesso } from './_banco.js';

const CHAVE = /^[\w:.-]{1,100}$/;
const RESERVADA = /^(copia|tentativas|comissao):/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!temAcesso(req)) return res.status(401).json({ error: 'Entre com a senha.' });
  try {
    if (req.method === 'GET') {
      const key = String(req.query.key || '');
      if (!CHAVE.test(key)) return res.status(400).json({ error: 'Parametro key invalido.' });
      const c = await banco();
      return res.status(200).json({ value: await c.get(PREFIXO + key) });
    }
    if (req.method === 'POST') {
      const { key, value } = req.body || {};
      if (typeof key !== 'string' || !CHAVE.test(key) || RESERVADA.test(key)) return res.status(400).json({ error: 'Campo key invalido.' });
      const texto = typeof value === 'string' ? value : JSON.stringify(value === undefined ? null : value);
      const c = await banco();
      if (key === 'transacoes') {
        // Guarda como estava antes da primeira mudanca de cada dia, por 60 dias.
        const dia = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
        const antes = await c.get(PREFIXO + key);
        if (antes != null && antes !== texto) await c.set(PREFIXO + 'copia:' + key + ':' + dia, antes, { NX: true, EX: 60 * 86400 });
      }
      await c.set(PREFIXO + key, texto);
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', ['GET', 'POST']);
    return res.status(405).json({ error: 'Metodo nao permitido.' });
  } catch (e) {
    console.error(e.message);
    return res.status(500).json({ error: 'Erro interno ao acessar o banco de dados.' });
  }
}
