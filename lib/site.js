// Comeca o site sozinho: guarda logo e fotos do projeto, chama a tarefa do Claude e recebe o site pronto.
import crypto from 'node:crypto';
import { PREFIXO } from '../api/_banco.js';
import { K, SITE, tipoDe, textoDados, lerForm, avisar, diaSP } from './formulario.js';

export const KS = { cfg: PREFIXO + 'claude:cfg', site: PREFIXO + 'site:', mat: PREFIXO + 'mat:', run: PREFIXO + 'siterun:' };
export const URL_FIRE = /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/[A-Za-z0-9_-]{5,80}\/fire$/;
const BASE = process.env.CLAUDE_FIRE_TESTE || '';                       // so nos testes locais
const LINK = /^https:\/\/eliel2439-lang\.github\.io\/previas\/[A-Za-z0-9._\/-]{1,120}$/;
export const LUGARES = ['logo', 'logo2', 'logo3', 'foto1', 'foto2', 'foto3', 'foto4', 'foto5', 'foto6', 'foto7', 'foto8'];
const ehLogo = k => k.startsWith('logo');
// So os nomes e o tamanho de cada imagem (a tela busca cada uma pelo endereco dela).
export async function matInfo(c, id) { const o = {}; for (const k of await c.hKeys(KS.mat + id)) if (LUGARES.includes(k)) o[k] = await c.hStrLen(KS.mat + id, k); return o; }
const POR_DIA = 10;

export async function lerCfg(c) { const t = await c.get(KS.cfg); return t ? JSON.parse(t) : {}; }
export async function lerSite(c, id) { const t = await c.get(KS.site + id); return t ? JSON.parse(t) : {}; }
const gravaSite = (c, id, s) => c.set(KS.site + id, JSON.stringify(s));
export async function material(c, id) { const o = {}; for (const [k, v] of Object.entries(await c.hGetAll(KS.mat + id))) if (LUGARES.includes(k)) o[k] = v; return o; }
export async function guardaImagem(c, id, lugar, data) {
  if (!LUGARES.includes(lugar)) return 'Lugar inválido.';
  if (!data) { await c.hDel(KS.mat + id, lugar); return ''; }
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(data) || data.length > 3.2e6) return 'Use uma imagem PNG, JPG ou WebP.';
  await c.hSet(KS.mat + id, lugar, data); return '';
}

// Devolve o que aconteceu: comecou, ou o motivo de nao ter comecado.
export async function comecar(c, p, { cod, semLogo = false, deNovo = false } = {}, agora = Date.now()) {
  const tipo = tipoDe(p); if (!tipo) return { nao: 'tipo' };
  if (p.ramo === 'contabilidade') return { nao: 'tipo' };
  const form = await lerForm(c, cod); if (!form?.f.enviado) return { nao: 'formulario' };
  const cfg = await lerCfg(c); if (!cfg.url || !cfg.chave) return { nao: 'chave' };
  const antes = await lerSite(c, p.id);
  if (antes.estado === 'fazendo' && !(deNovo && agora - antes.em > 20 * 60e3)) return { nao: 'fazendo', site: antes };
  if (antes.estado === 'pronto' && !deNovo) return { nao: 'pronto', site: antes };
  const mat = await c.hKeys(KS.mat + p.id);
  if (!mat.some(ehLogo) && !semLogo && !cfg.semLogo) return { nao: 'logo' };
  if (!(await c.set(PREFIXO + 'claude:trava:' + p.id, '1', { NX: true, EX: 90 }))) return { nao: 'fazendo', site: antes };
  const dia = PREFIXO + 'claude:dia:' + diaSP(agora), n = await c.incr(dia); if (n === 1) await c.expire(dia, 172800);
  if (n > POR_DIA) return { nao: 'limite' };
  const run = crypto.randomBytes(24).toString('base64url');
  await c.set(KS.run + run, JSON.stringify({ proj: p.id, cod }), { EX: 10 * 86400 });
  const nome = p.client || p.name || 'Cliente', texto = `Cliente: ${nome}\nServiço: ${tipo === 'google' ? 'site + Google (fazer só o site)' : 'só site'}\nFicha: ${SITE}/api/site?k=${run}`;
  let erro = '';
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(BASE || cfg.url, { method: 'POST', signal: AbortSignal.timeout(25000), headers: { Authorization: 'Bearer ' + cfg.chave, 'anthropic-beta': 'experimental-cc-routine-2026-04-01', 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' }, body: JSON.stringify({ text: texto }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        const conversa = /^https:\/\/claude\.ai\//.test(d.claude_code_session_url || '') ? d.claude_code_session_url : '';
        const site = { estado: 'fazendo', em: agora, conversa, semLogo: !mat.some(ehLogo), run };
        await gravaSite(c, p.id, site); return { ok: true, site };
      }
      erro = r.status === 401 || r.status === 403 ? 'a chave do Claude não vale mais' : r.status === 429 ? 'o Claude chegou no limite de uso agora' : r.status === 404 ? 'a tarefa do Claude não foi achada' : 'o Claude respondeu com erro ' + r.status;
      if (r.status < 500) break;
    } catch (e) { erro = 'o Claude não respondeu'; break; }              // pode ter comecado: nao chama duas vezes
  }
  await c.del(KS.run + run);
  const site = { estado: 'erro', em: agora, erro }; await gravaSite(c, p.id, site); return { nao: 'erro', erro, site };
}
export const frase = r => (r.ok ? 'O Claude já começou a montar o site.' + (r.site.semLogo ? ' Vai sem a logo.' : '') : {
  logo: 'Falta a logo: coloque em Projetos, no cliente, e o site começa sozinho.',
  chave: '', tipo: '', formulario: '', fazendo: 'O site já está sendo feito.', pronto: 'O site já foi montado.',
  limite: 'O site não começou: passou de ' + POR_DIA + ' hoje.', erro: 'O site não começou sozinho: ' + r.erro + '. Tente pelo botão em Projetos.'
}[r.nao] || '');

// ----- lado do Claude: com o codigo da vez, le a ficha e avisa quando terminou -----
export async function ficha(c, k, projetoDe) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(k || '')) return null;
  const t = await c.get(KS.run + k); if (!t) return null;
  const { proj, cod } = JSON.parse(t), { p } = await projetoDe(c, proj), form = await lerForm(c, cod);
  return p && form ? { p, form: form.f, run: k } : null;
}
export async function dadosDaFicha(c, x) {
  const tipo = tipoDe(x.p), S = { ...(x.form.dados || {}) }; for (const k of ['p', 'max', 'ts', 'env', 'vm', 'ctp', 'cnome', 'cpf', 'crazao', 'ccnpj', 'cassina', 'cemail', 'cmesmo', 'ccep', 'crua', 'cnum', 'ccompl', 'cbairro', 'ccidade', 'cuf']) delete S[k];
  const mat = await c.hKeys(KS.mat + x.p.id), img = l => `${SITE}/api/site?k=${x.run}&img=${l}`, logos = LUGARES.filter(l => ehLogo(l) && mat.includes(l)).map(img);
  return { cliente: x.p.client || x.p.name, servico: tipo, logo: logos[0] || '', logos, fotos: LUGARES.filter(l => !ehLogo(l) && mat.includes(l)).map(img), nota: 'logo e a principal (a primeira enviada); logos traz todas as versoes que o cliente mandou: escolha a de melhor qualidade para o site. fotos: a primeira e a principal do advogado.', formulario: textoDados(S, tipo), respostas: S };
}
export async function terminou(c, x, b, agora = Date.now()) {
  const s = await lerSite(c, x.p.id); if (s.run !== x.run) return 'Esta montagem foi trocada por outra mais nova.';
  const nome = x.p.client || x.p.name, limpo = (v, n) => String(v || '').replace(/[\u0000-\u0009\u000b-\u001f*_~]/g, ' ').trim().slice(0, n);
  if (b.estado === 'pronto') {
    if (!LINK.test(b.link || '')) return 'O link tem que ser de https://eliel2439-lang.github.io/previas/.';
    const novo = s.link !== b.link || s.estado !== 'pronto';
    await gravaSite(c, x.p.id, { ...s, estado: 'pronto', link: b.link, fim: agora, resumo: limpo(b.resumo, 600) });
    if (novo) await avisar(c, 's' + x.run.slice(0, 8) + agora, `*Site do ${nome} montado*\n${b.link}\n${b.resumo ? limpo(b.resumo, 400) + '\n' : ''}Confira antes de mandar ao cliente. Para corrigir, abra a conversa pelo projeto.`);
    return '';
  }
  if (b.estado === 'parou') {
    await gravaSite(c, x.p.id, { ...s, estado: 'parou', fim: agora, resumo: limpo(b.resumo, 600) });
    await avisar(c, 's' + x.run.slice(0, 8) + agora, `*O site do ${nome} parou*\n${limpo(b.resumo, 400) || 'Veja a conversa pelo projeto.'}`); return '';
  }
  return 'Estado inválido.';
}
