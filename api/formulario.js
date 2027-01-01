// Formulario do cliente. Com o codigo do link: le e salva so as respostas daquele cliente. Com a senha do Gestao: cria o link e ve as respostas.
import { banco, PREFIXO, temAcesso, trocaSe } from './_banco.js';
import { gerar, ler as lerContrato, valeContrato } from '../lib/contratos.js';
import { K, linkDe, formDe as tipoDe, limpa, faltando, textoDados, codigoDoProjeto, lerForm, projetoDe, recebeu, avisar, fraseAviso } from '../lib/formulario.js';
import { sincronizar } from './comissao.js';
import { comecar, frase, material, matInfo, guardaImagem } from '../lib/site.js';
import { opcoes, livre, arruma } from '../lib/dominio.js';

// O cliente so ve o link depois de liberado (os primeiros contratos passam pela conferencia do dono).
const paraCliente = o => (!o ? null : { estado: o.estado === 'assinado' ? 'assinado' : '', link: o.liberado && o.estado === 'aguardando' && o.link ? o.link : '' });
const ipDe = req => String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '?').split(',')[0].trim();
async function conta(c, k, seg) { const n = await c.incr(k); if (n === 1) await c.expire(k, seg); return n; }

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  try {
    const c = await banco(), agora = Date.now();
    // ----- dono -----
    const proj = String((req.method === 'GET' ? req.query.projeto : req.body?.projeto) || '').slice(0, 120);
    if (proj) {
      if (!temAcesso(req)) return res.status(401).json({ error: 'Entre com a senha.' });
      const { p } = await projetoDe(c, proj);
      if (!p) return res.status(404).json({ error: 'Projeto ainda não chegou ao servidor. Espere salvar e tente de novo.' });
      const tipo = tipoDe(p); if (!tipo) return res.status(200).json({ ok: true, tipo: '' });
      const cod = req.method === 'POST' ? await codigoDoProjeto(c, p, agora) : await c.hGet(K.idx, proj);
      if (!cod) return res.status(200).json({ ok: true, tipo, link: '' });
      const f = (await lerForm(c, cod))?.f || {}, S = f.dados || {};
      return res.status(200).json({ ok: true, tipo, link: linkDe(cod), salvo: f.salvo || 0, enviado: f.enviado || 0, mudou: f.mudou || 0, falta: f.dados ? faltando(S, tipo, valeContrato(p)).length : 0, texto: f.dados ? textoDados(S, tipo) : '' });
    }
    // ----- cliente -----
    const cod = String((req.method === 'GET' ? req.query.c : req.body?.c) || ''), ip = ipDe(req);
    if (Number(await c.get(PREFIXO + 'tentativas:form:' + ip)) >= 40) return res.status(429).json({ error: 'Muitas tentativas. Espere 15 minutos.' });
    const x = await lerForm(c, cod), p = x ? (await projetoDe(c, x.f.proj)).p : null;
    if (!x || !p || !tipoDe(p)) { await conta(c, PREFIXO + 'tentativas:form:' + ip, 900); return res.status(404).json({ error: 'link' }); }
    const tipo = tipoDe(p);
    // Logo e fotos que o cliente manda pelo formulario: ficam no mesmo lugar das que o dono guarda no projeto.
    if (req.method === 'GET' && req.query.img) {
      const d = (await material(c, p.id))[String(req.query.img)], m = d && d.match(/^data:(image\/\w+);base64,(.+)$/);
      if (!m) return res.status(404).json({ error: 'Sem imagem.' });
      res.setHeader('Content-Type', m[1]); return res.status(200).end(Buffer.from(m[2], 'base64'));
    }
    // Enderecos livres para o site: as opcoes pelo nome do escritorio, ou um que o cliente escreveu.
    if (req.method === 'GET' && (req.query.dom || req.query.ver)) {
      if (await conta(c, PREFIXO + 'tentativas:formdom:' + cod, 3600) > 40) return res.status(429).json({ error: 'Muitas consultas. Espere um pouco.' });
      if (req.query.ver) { const d = arruma(String(req.query.ver).slice(0, 80)); return res.status(200).json({ ok: true, dominio: d, livre: d ? await livre(c, d) : null }); }
      const S0 = x.f.dados || {};
      return res.status(200).json({ ok: true, ...(await opcoes(c, { empresa: S0.empresa, resp: S0.resp, gen: S0.gen })) });
    }
    if (req.method === 'GET') return res.status(200).json({ ok: true, tipo, ct: valeContrato(p), contrato: paraCliente(x.f.enviado ? await lerContrato(c, p.id) : null), dados: x.f.dados, v: x.f.v || 0, enviado: !!x.f.enviado, imgs: Object.keys(await matInfo(c, p.id)) });
    if (req.method === 'POST' && req.body.lugar) {
      if (await conta(c, PREFIXO + 'tentativas:formimg:' + cod, 3600) > 80) return res.status(429).json({ error: 'Muitas imagens. Espere um pouco.' });
      const lugar = String(req.body.lugar), erro = await guardaImagem(c, p.id, lugar, req.body.data ? String(req.body.data) : '');
      if (erro) return res.status(400).json({ error: erro });
      // Logo que chega depois do envio: se o site estava esperando por ela, comeca agora.
      if (x.f.enviado && lugar.startsWith('logo') && req.body.data) try { const r = await comecar(c, p, { cod }, agora); if (r.ok) await avisar(c, 'l' + cod.slice(0, 10) + agora, `*${p.client || p.name} mandou a logo*\n${frase(r)}`); } catch (e) { console.error('comecar', e.message); }
      return res.status(200).json({ ok: true });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido.' });
    if (await conta(c, PREFIXO + 'tentativas:formgrava:' + cod, 3600) > 600) return res.status(429).json({ error: 'Muitas gravações. Espere um pouco.' });
    if (JSON.stringify(req.body.dados || '').length > 80000) return res.status(413).json({ error: 'Texto grande demais.' });
    const S = limpa(req.body.dados), enviar = req.body.enviar === true;
    delete S.tipo; delete S.ct;
    if (enviar) { const f = faltando(S, tipo, valeContrato(p)); if (f.length) return res.status(422).json({ error: 'Faltam respostas.', falta: f }); }
    for (let i = 0; i < 6; i++) {
      const y = i ? await lerForm(c, cod) : x; if (!y) return res.status(404).json({ error: 'link' });
      const f = { ...y.f, dados: S, salvo: agora, v: (y.f.v || 0) + 1 }, primeira = enviar && !y.f.enviado;
      if (primeira) f.enviado = agora; else if (enviar) f.mudou = agora;
      if (!(await trocaSe(c, K.form + cod, y.t, JSON.stringify(f)))) continue;
      if (enviar) {
        // Se algo falhar daqui para a frente, desfaz o "enviado" para o cliente poder tentar de novo.
        try {
          if (primeira) {
            const r = await recebeu(c, p.id, agora);
            // Com a logo ja no projeto, o Claude comeca o site agora. Falha aqui nao atrapalha o envio do cliente.
            let sit = ''; if (r) try { sit = frase(await comecar(c, r.p, { cod }, agora)); } catch (e) { console.error('comecar', e.message); }
            if (r) await avisar(c, 'f' + cod.slice(0, 10), fraseAviso(r, S, tipo, Object.keys(await matInfo(c, p.id))) + (sit ? '\n*' + sit + '*' : ''));
            try { const { prepara, temGoogle } = await import('../lib/google.js'); if (temGoogle(p)) await prepara(c, (await projetoDe(c, p.id)).p || p, agora); } catch (e) { console.error('google prepara', e.message); }
            try { await sincronizar(); } catch (e) {}
          } else if (await conta(c, PREFIXO + 'tentativas:formaviso:' + cod, 3600) <= 3) await avisar(c, 'm' + cod.slice(0, 10) + agora, `*${p.client || p.name} mudou respostas do formulário*\nConfira em Projetos, no cliente.`);
        } catch (e) { if (primeira) { const z = await lerForm(c, cod); if (z) { delete z.f.enviado; await c.set(K.form + cod, JSON.stringify(z.f)); } } throw e; }
      }
      // Contrato: sai na hora com o que foi lancado na venda e o que o cliente preencheu. Falha aqui nao atrapalha o envio.
      let ct = null; if (enviar) try { const pj = (await projetoDe(c, p.id)).p || p; ct = await gerar(c, pj, S, agora); } catch (e) { console.error('contrato', e.message); }
      return res.status(200).json({ ok: true, v: f.v, enviado: !!f.enviado, contrato: paraCliente(ct) });
    }
    return res.status(503).json({ error: 'ocupado' });
  } catch (e) {
    console.error('formulario', e.message);
    return res.status(500).json({ error: 'Não consegui salvar agora.' });
  }
}
