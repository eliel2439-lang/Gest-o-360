// Site feito pelo Claude. Dono (com a senha): liga a tarefa, guarda logo e fotos, comeca. Claude (com o codigo da vez): le a ficha e avisa o fim.
import { banco, PREFIXO, temAcesso } from './_banco.js';
import { K, projetoDe } from '../lib/formulario.js';
import { KS, URL_FIRE, lerCfg, lerSite, material, matInfo, guardaImagem, comecar, frase, ficha, dadosDaFicha, terminou } from '../lib/site.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex');
  try {
    const c = await banco(), get = req.method === 'GET', b = get ? req.query : req.body || {};
    if (b.k !== undefined) {
      const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '?').split(',')[0].trim(), tk = PREFIXO + 'tentativas:site:' + ip;
      if (Number(await c.get(tk)) >= 30) return res.status(429).json({ error: 'Muitas tentativas.' });
      const x = await ficha(c, String(b.k), projetoDe);
      if (!x) { if ((await c.incr(tk)) === 1) await c.expire(tk, 900); return res.status(404).json({ error: 'Codigo invalido ou vencido.' }); }
      if (get && b.img) {
        const d = (await material(c, x.p.id))[String(b.img)], m = d && d.match(/^data:(image\/\w+);base64,(.+)$/);
        if (!m) return res.status(404).json({ error: 'Sem imagem.' });
        res.setHeader('Content-Type', m[1]); return res.status(200).end(Buffer.from(m[2], 'base64'));
      }
      if (get) return res.status(200).json(await dadosDaFicha(c, x));
      const erro = await terminou(c, x, b); return res.status(erro ? 400 : 200).json(erro ? { error: erro } : { ok: true });
    }
    if (!temAcesso(req)) return res.status(401).json({ error: 'Entre com a senha.' });
    if (b.cfg !== undefined) {
      const cfg = await lerCfg(c);
      if (!get) {
        const n = { ...cfg };
        if (b.cfg.url) { if (!URL_FIRE.test(String(b.cfg.url).trim())) return res.status(400).json({ error: 'O endereço tem que terminar em /fire. Copie de novo do Claude.' }); n.url = String(b.cfg.url).trim(); }
        if (b.cfg.chave) { const k = String(b.cfg.chave).trim(); if (!/^[\w-]{20,300}$/.test(k)) return res.status(400).json({ error: 'A chave parece incompleta. Copie de novo do Claude.' }); n.chave = k; }
        if (typeof b.cfg.semLogo === 'boolean') n.semLogo = b.cfg.semLogo;
        if (b.cfg.desligar) { delete n.url; delete n.chave; }
        await c.set(KS.cfg, JSON.stringify(n)); Object.assign(cfg, n); if (b.cfg.desligar) { delete cfg.url; delete cfg.chave; }
      }
      return res.status(200).json({ ok: true, ligado: !!(cfg.url && cfg.chave), semLogo: !!cfg.semLogo });       // a chave nunca volta para a tela
    }
    const id = String(b.projeto || '').slice(0, 120), { p } = await projetoDe(c, id);
    if (!p) return res.status(404).json({ error: 'Projeto ainda não chegou ao servidor.' });
    if (get && b.img) {
      const d = (await material(c, id))[String(b.img)], m = d && d.match(/^data:(image\/\w+);base64,(.+)$/);
      if (!m) return res.status(404).json({ error: 'Sem imagem.' });
      res.setHeader('Content-Type', m[1]); res.setHeader('Cache-Control', 'private, max-age=86400'); return res.status(200).end(Buffer.from(m[2], 'base64'));
    }
    let msg = '';
    if (!get) {
      const cod = await c.hGet(K.idx, id);
      if (b.lugar) { msg = await guardaImagem(c, id, String(b.lugar), b.data ? String(b.data) : ''); if (msg) return res.status(400).json({ error: msg }); if (String(b.lugar).startsWith('logo') && b.data) { const r = await comecar(c, p, { cod }); msg = r.ok || r.nao === 'erro' ? frase(r) : ''; } }
      if (b.comecar) { const r = await comecar(c, p, { cod, semLogo: b.semLogo === true, deNovo: b.deNovo === true }); msg = frase(r) || (r.nao === 'chave' ? 'Falta ligar o Claude em Ajustes.' : r.nao === 'formulario' ? 'O cliente ainda não enviou o formulário.' : ''); }
    }
    const cfg = await lerCfg(c), { run, ...s } = await lerSite(c, id);
    return res.status(200).json({ ok: true, msg, site: s, mat: await matInfo(c, id), ligado: !!(cfg.url && cfg.chave), semLogo: !!cfg.semLogo });
  } catch (e) { console.error('site', e.message); return res.status(500).json({ error: 'Não consegui agora. Tente de novo.' }); }
}
