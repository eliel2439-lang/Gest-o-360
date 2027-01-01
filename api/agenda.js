// Liga o painel do dia ao Google Agenda do dono (uma vez) e recebe a volta do Google.
import { banco } from './_banco.js';
import { KP } from '../lib/plano.js';
import { linkAutorizar, recebeCodigo, desligar, ligada } from '../lib/agenda.js';

const pagina = (titulo, texto) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titulo}</title><body style="font-family:system-ui,sans-serif;background:#0b1220;color:#e8edf7;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px"><div style="max-width:520px;text-align:center"><h1 style="font-size:24px;margin:0 0 12px">${titulo}</h1><p style="font-size:17px;line-height:1.5;color:#b7c2d8">${texto}</p></div></body></html>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Metodo nao permitido.' });
  try {
    const c = await banco(), q = req.query || {};
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    // volta do Google
    if (q.code || q.error) {
      if (q.error) return res.status(200).send(pagina('Agenda não ligada', 'Você não autorizou o acesso. Nada foi alterado.'));
      const erro = await recebeCodigo(c, String(q.code), String(q.state || ''));
      return res.status(erro ? 400 : 200).send(erro ? pagina('Agenda não ligada', esc(erro)) : pagina('Google Agenda ligado', 'As reuniões marcadas no painel do dia passam a ser criadas na sua agenda, e as da sua agenda aparecem no painel. Pode fechar esta página.'));
    }
    // pedido do dono: so com o codigo do painel do dia
    const k = String(q.k || ''), certo = await c.get(KP);
    if (!k || !certo || k !== certo) return res.status(404).send(pagina('Link inválido', 'Abra pelo painel do dia.'));
    if (q.desligar === '1') { await desligar(c); return res.status(200).send(pagina('Google Agenda desligado', 'O painel não cria nem lê mais eventos da sua agenda.')); }
    if (q.estado === '1') { res.setHeader('Content-Type', 'application/json'); return res.status(200).send(JSON.stringify({ ligada: await ligada(c), chave: !!process.env.GOOGLE_CLIENT_SECRET })); }
    res.statusCode = 302; res.setHeader('Location', await linkAutorizar(c)); return res.end();
  } catch (e) { console.error('agenda', e.message); return res.status(500).json({ error: 'Erro na agenda.' }); }
}
