// Le e grava os dados do Gestao 360. Exige o acesso dado por /api/login.
// Os modulos enviam 'value' ja como texto JSON: grava-se como veio, sem serializar de novo.
import { banco, PREFIXO, temAcesso, marca, trocaSe } from './_banco.js';

const CHAVE = /^[\w:.-]{1,100}$/;
const RESERVADA = /^(?:(?:copia|tentativas|comissao|robo|form|claude|site|siterun|mat|plano|dom):|form_idx$)/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!temAcesso(req)) return res.status(401).json({ error: 'Entre com a senha.' });
  try {
    if (req.method === 'GET') {
      const key = String(req.query.key || '');
      if (!CHAVE.test(key)) return res.status(400).json({ error: 'Parametro key invalido.' });
      if (/^(claude|siterun|plano):/.test(key)) return res.status(400).json({ error: 'Parametro key invalido.' });
      const c = await banco();
      return res.status(200).json({ value: await c.get(PREFIXO + key) });
    }
    if (req.method === 'POST') {
      const { key, value, base } = req.body || {};
      if (typeof key !== 'string' || !CHAVE.test(key) || RESERVADA.test(key)) return res.status(400).json({ error: 'Campo key invalido.' });
      const texto = typeof value === 'string' ? value : JSON.stringify(value === undefined ? null : value);
      const c = await banco();
      if (key === 'transacoes') {
        // Guarda como estava antes da primeira mudanca de cada dia, por 60 dias.
        const dia = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
        const antes = await c.get(PREFIXO + key);
        // Quem grava diz qual versao estava vendo. Se o grupo Financeiro (ou outro aparelho) lancou depois, devolve a atual para juntar.
        if (base && antes != null && antes !== texto && marca(antes) !== base) return res.status(409).json({ error: 'mudou', value: antes });
        if (antes != null && antes !== texto) await c.set(PREFIXO + 'copia:' + key + ':' + dia, antes, { NX: true, EX: 60 * 86400 });
        if (base && antes != null) {
          if (!(await trocaSe(c, PREFIXO + key, antes, texto))) return res.status(409).json({ error: 'mudou', value: await c.get(PREFIXO + key) });
          return res.status(200).json({ ok: true });
        }
        if (antes != null) {
          // Tela aberta antes desta versao: nao deixa apagar sem querer o que o grupo lancou.
          try { const novo = JSON.parse(texto), tem = new Set(novo.map(x => x.id)), falta = JSON.parse(antes).filter(x => x.origemRobo && !tem.has(x.id)); if (falta.length) { await c.set(PREFIXO + key, JSON.stringify([...novo, ...falta])); return res.status(200).json({ ok: true }); } } catch (e) {}
        }
      }
      await c.set(PREFIXO + key, texto);
      // Projeto corrigido na tela (valor, servico, pagamento) antes da assinatura: o contrato e refeito.
      if (key === 'g360_projetos_v3') try { const { seMudou, ler } = await import('../lib/contratos.js'); let db = JSON.parse(texto); if (typeof db === 'string') db = JSON.parse(db); for (const p of db?.projects || []) if (await ler(c, p.id)) await seMudou(c, p, Date.now()); } catch (e) { console.error('contrato tela', e.message); }
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', ['GET', 'POST']);
    return res.status(405).json({ error: 'Metodo nao permitido.' });
  } catch (e) {
    console.error(e.message);
    return res.status(500).json({ error: 'Erro interno ao acessar o banco de dados.' });
  }
}
