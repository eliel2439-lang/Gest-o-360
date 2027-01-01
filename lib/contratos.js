// Fluxo do contrato: monta o PDF com a venda e o formulario, manda para assinatura (Autentique) e guarda o assinado.
// CPF, CNPJ, endereco e o PDF ficam so no banco, em chaves proprias. Nunca vao para o grupo nem para o painel dos vendedores.
import PDFDocument from 'pdfkit';
import crypto from 'node:crypto';
import { PREFIXO, trocaSe } from '../api/_banco.js';
import { montaContrato, pgDoProjeto, faltaContrato, modeloDe, pacoteDe } from './contrato.js';
import { clienteDoForm, faltaContratoForm, formDe, avisar, diaSP, abre, K as KF } from './formulario.js';

export const KC = { ct: PREFIXO + 'contrato:p:', pdf: PREFIXO + 'contrato:pdf:', ass: PREFIXO + 'contrato:assinado:', lib: PREFIXO + 'contrato:liberados', doc: PREFIXO + 'contrato:doc', tx: PREFIXO + 'transacoes' };
export const DESDE = process.env.CONTRATO_DESDE || '2027-01-01';   // projetos fechados antes disso nao tem contrato automatico
export const CONFERIR = 3;                                            // os primeiros contratos reais passam pelo dono
const API = process.env.AUTENTIQUE_API || 'https://api.autentique.com.br/v2/graphql';
export const contratado = () => ({ nome: 'Eliel Santos da Silva', cpf: process.env.CONTRATADO_CPF || '', endereco: 'Av. Dois, 304, Jardim Tranquilidade, Guarulhos - SP, CEP 07051-090', email: process.env.CONTRATADO_EMAIL || 'elielconsultoriagmb@gmail.com' });
const nomeP = p => p.client || p.name || 'Cliente';
// Data do projeto em AAAA-MM-DD (aceita tambem DD/MM/AAAA); sem data valida, o projeto fica fora do contrato.
const diaDe = v => { const t = String(v || ''), a = t.match(/^(\d{4})-(\d{2})-(\d{2})/), b = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/); return a ? a[0] : b ? `${b[3]}-${b[2]}-${b[1]}` : ''; };
export const valeContrato = p => !!p && !!pacoteDe(p.service) && !['instagram'].includes(p.service) && diaDe(p.start || p.created) >= DESDE;
export const termosDe = p => [p.service, Number(p.value) || 0, p.payment || '', p.payDate || '', p.prazo || '', p.cardX || ''].join('|').replace(/\|$/, '');
export async function ler(c, pid) { try { return JSON.parse(await c.get(KC.ct + pid)) || null; } catch (e) { return null; } }
const grava = (c, pid, o) => c.set(KC.ct + pid, JSON.stringify(o));

// ----- PDF: A4 em pe, no visual aprovado -----
export function pdfDe(blocos) {
  return new Promise((ok, erro) => {
    const d = new PDFDocument({ size: 'A4', margins: { top: 62, bottom: 62, left: 71, right: 71 }, bufferPages: true, info: { Title: 'Contrato de Prestação de Serviços', Author: 'ES Soluções Digitais' } }), partes = [];
    d.on('data', x => partes.push(x)); d.on('end', () => ok(Buffer.concat(partes))); d.on('error', erro);
    const AZ = '#0f2a4a', W = d.page.width - 142, rico = (x, op = {}) => { const ps = String(x).split('**'); ps.forEach((t, i) => { if (!t) return; d.font(i % 2 ? 'Helvetica-Bold' : 'Helvetica').text(t, { ...op, continued: i < ps.length - 1 && ps.slice(i + 1).some(Boolean) }); }); };
    for (const b of blocos) {
      if (b.t === 'titulo') { d.fillColor(AZ).font('Helvetica-Bold').fontSize(17).text(b.x, { align: 'center' }); d.moveDown(0.2); }
      else if (b.t === 'sub') { d.fillColor('#555555').font('Helvetica').fontSize(11.5).text(b.x, { align: 'center' }); d.moveDown(1.2); }
      else if (b.t === 'h') { if (d.y > d.page.height - 150) d.addPage(); d.moveDown(0.9); d.fillColor(AZ).font('Helvetica-Bold').fontSize(12.5).text(b.x, { width: W }); d.moveDown(0.25); d.moveTo(71, d.y).lineTo(71 + W, d.y).lineWidth(0.6).strokeColor('#c9d2de').stroke(); d.moveDown(0.6); }
      else if (b.t === 'data') { if (d.y > d.page.height - 250) d.addPage(); d.moveDown(0.8); d.fillColor('#111111').font('Helvetica').fontSize(11.5).text(b.x, { width: W }); }
      else if (b.t === 'p') { d.fillColor('#111111').fontSize(11.5); rico(b.x, { width: W, lineGap: 4.5 }); d.moveDown(0.6); }
      else if (b.t === 'b') { d.fillColor('#111111').font('Helvetica').fontSize(11.5).text('•  ' + b.x, { width: W - 14, indent: 0, lineGap: 4.5 }, d.y).moveDown(0.3); }
      else if (b.t === 'assina') { if (d.y > d.page.height - 130) d.addPage(); d.moveDown(2.2); d.fillColor('#111111').font('Helvetica').fontSize(11.5).text('_______________________________________________', { width: W }); d.moveDown(0.3); rico(b.x, { width: W }); }
    }
    const r = d.bufferedPageRange();
    for (let i = 0; i < r.count; i++) { d.switchToPage(i); d.page.margins.bottom = 0; d.font('Helvetica').fontSize(8).fillColor('#777777').text('ES Soluções Digitais · Contrato de prestação de serviços', 71, d.page.height - 34, { lineBreak: false }).text('Página ' + (i + 1), 71, d.page.height - 34, { width: W, align: 'right', lineBreak: false }); }
    d.end();
  });
}

// ----- Autentique -----
async function gql(query, variables, arquivo) {
  const tk = process.env.AUTENTIQUE_TOKEN; if (!tk) return { semChave: true };
  let r;
  if (arquivo) {
    const f = new FormData(); f.append('operations', JSON.stringify({ query, variables: { ...variables, file: null } })); f.append('map', JSON.stringify({ file: ['variables.file'] }));
    f.append('file', new Blob([arquivo.dados], { type: 'application/pdf' }), arquivo.nome);
    r = await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + tk }, body: f, signal: AbortSignal.timeout(20000) });
  } else r = await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) { console.error('autentique', r.status, JSON.stringify(j.errors || j).slice(0, 300)); return { erro: (j.errors?.[0]?.message || 'HTTP ' + r.status).slice(0, 160) }; }
  return { dados: j.data };
}
// Cliente de teste (nome comecando com "Teste"): o documento vai como teste no Autentique, nao e cobrado e nao conta nos 3 primeiros.
const teste = p => process.env.AUTENTIQUE_SANDBOX === '1' || /^\s*teste\b/i.test(String(p?.client || p?.name || ''));
async function enviaAssinatura(p, cli, pdf) {
  const ct = contratado(), nome = `Contrato - ${nomeP(p)} - ${modeloDe(p.service)}`;
  const q = `mutation C($document: DocumentInput!, $signers: [SignerInput!]!, $file: Upload!${teste(p) ? ', $sandbox: Boolean' : ''}) { createDocument(document: $document, signers: $signers, file: $file${teste(p) ? ', sandbox: $sandbox' : ''}) { id signatures { public_id name email action { name } link { short_link } } } }`;
  const v = { document: { name: nome, refusable: false, sortable: false }, signers: [{ name: cli.pj ? cli.assina : cli.nome, action: 'SIGN' }, { email: ct.email, action: 'SIGN' }], ...(teste(p) ? { sandbox: true } : {}) };
  const r = await gql(q, v, { dados: pdf, nome: nome.normalize('NFD').replace(/[^\w -]/g, '') + '.pdf' });
  if (!r.dados) return r;
  const d = r.dados.createDocument, s = (d.signatures || []).find(x => x.link?.short_link && !x.email) || (d.signatures || []).find(x => x.link?.short_link);
  return { docId: d.id, link: s?.link?.short_link || '', quemCli: s?.public_id || '' };
}
const apagaDoc = id => gql('mutation D($id: UUID!) { deleteDocument(id: $id) }', { id }).catch(() => ({}));

// ----- fluxo -----
async function vencimentos(c, pid) { try { return abre(await c.get(KC.tx)).filter(t => t.projetoId === pid && t.tipo === 'Entrada').map(t => t.dataVencimento).filter(Boolean).sort(); } catch (e) { return []; } }
// Monta (ou monta de novo) o contrato do projeto. Chamado quando o formulario chega e quando a venda muda antes da assinatura.
export async function gerar(c, p, S, agora = Date.now(), { deNovo = false } = {}) {
  if (!valeContrato(p)) return null;
  const antes = await ler(c, p.id);
  if (antes?.estado === 'assinado') return antes;                       // assinado nao muda sozinho
  const termos = termosDe(p);
  // So refaz se mudou a venda ou os dados do cliente que vao no contrato (reenviar o formulario igual nao cancela nada).
  const cli = clienteDoForm(S || {}), marca = crypto.createHash('sha256').update(JSON.stringify(cli)).digest('hex').slice(0, 16);
  if (antes && antes.termos === termos && antes.dados === marca && !deNovo && antes.estado !== 'falta') return antes;
  const ctd = contratado(), falta = [...faltaContratoForm(S || {}, formDe(p)), ...faltaContrato({ service: p.service, valor: p.value, contratado: ctd })];
  if (falta.length) { const o = { estado: 'falta', falta: [...new Set(falta)], termos, v: (antes?.v || 0), em: agora }; await grava(c, p.id, o); return o; }
  const blocos = montaContrato({ service: p.service, valor: Number(p.value), pg: pgDoProjeto(p, await vencimentos(c, p.id)), prazo: Number(p.prazo) || 6, cli, contratado: ctd, hoje: diaSP(agora) });
  const pdf = await pdfDe(blocos);
  if (antes?.docId) { await apagaDoc(antes.docId); await c.hDel(KC.doc, antes.docId); }
  await c.set(KC.pdf + p.id, pdf.toString('base64'));
  const conferir = !antes?.liberado && (Number(await c.get(KC.lib)) || 0) < CONFERIR;
  const o = { estado: conferir ? 'conferencia' : 'aguardando', termos, dados: marca, v: (antes?.v || 0) + 1, em: agora, modelo: modeloDe(p.service), liberado: !conferir, trocado: !!antes?.docId || antes?.estado === 'conferencia' };
  if (!conferir) Object.assign(o, await paraAssinar(c, p, cli, pdf));
  await grava(c, p.id, o);
  await avisar(c, 'ct' + p.id.slice(-10) + o.v, conferir
    ? `*Contrato de ${nomeP(p)} pronto para você conferir*\nModelo: ${o.modelo}. ${o.trocado ? 'É uma versão nova, a anterior foi cancelada. ' : ''}Abra pelo painel do dia, no projeto.\nPara liberar ao cliente, responda: ok contrato ${nomeP(p)}`
    : o.link ? `*Contrato de ${nomeP(p)} pronto para assinar*${o.trocado ? '\nA versão anterior foi cancelada.' : ''}\n${o.link}` : `*Contrato de ${nomeP(p)} montado, mas não foi para assinatura*\n${o.erro || 'Falta a chave do Autentique na Vercel.'}`);
  return o;
}
async function paraAssinar(c, p, cli, pdf) {
  const r = await enviaAssinatura(p, cli, pdf);
  if (r.docId) { await c.hSet(KC.doc, r.docId, p.id); return { docId: r.docId, link: r.link, quemCli: r.quemCli, estado: 'aguardando', enviado: Date.now() }; }
  return { estado: 'sem_assinatura', erro: r.semChave ? '' : r.erro };
}
// O dono respondeu "ok contrato X": manda para assinatura e libera o link ao cliente.
export async function liberar(c, p, S, agora = Date.now()) {
  const o = await ler(c, p.id); if (!o) return { nao: 'sem' }; if (o.estado === 'assinado') return { nao: 'assinado' }; if (o.estado === 'falta') return { nao: 'falta', falta: o.falta };
  if (o.link) return { ja: true, link: o.link };
  const pdf = Buffer.from((await c.get(KC.pdf + p.id)) || '', 'base64'); if (!pdf.length) return { nao: 'sem' };
  Object.assign(o, await paraAssinar(c, p, clienteDoForm(S || {}), pdf), { liberado: true });
  if (o.link && !teste(p)) await c.incr(KC.lib);
  await grava(c, p.id, o);
  return o.link ? { ok: true, link: o.link } : { nao: 'erro', erro: o.erro || 'Falta a chave do Autentique na Vercel.' };
}
// A venda mudou (valor, servico, prazo, pagamento) antes de assinar: cancela o antigo e gera outro.
export async function seMudou(c, p, agora = Date.now()) {
  const o = await ler(c, p.id); if (!o || o.estado === 'assinado' || o.termos === termosDe(p)) return null;
  const cod = await c.hGet(KF.idx, p.id); let f = null; try { f = cod ? JSON.parse(await c.get(KF.form + cod)) : null; } catch (e) {}
  if (!f?.enviado) { await grava(c, p.id, { ...o, termos: termosDe(p) }); return null; }
  return gerar(c, p, f.dados, agora, { deNovo: true });
}
// Aviso do Autentique: alguem assinou ou o documento terminou.
// O aviso do Autentique so serve de gatilho: a situacao verdadeira e lida na conta do Autentique.
export async function chegouAviso(c, ev, agora = Date.now()) {
  const tipo = ev?.event?.type || ev?.type || '', d = ev?.event?.data || ev?.data || {}, docId = d.document?.id || (typeof d.document === 'string' ? d.document : '') || d.document_id || (tipo.startsWith('document') ? d.id : '') || d.id || '';
  const pid = docId ? await c.hGet(KC.doc, String(docId)) : ''; if (!pid) return { ok: true, ignorado: true };
  await conferir(c, pid, agora);
  return { ok: true };
}
// Le no Autentique quem ja assinou e atualiza o projeto (tambem roda sozinho de tempos em tempos, se o aviso nao chegar).
export async function conferir(c, pid, agora = Date.now()) {
  const o = await ler(c, pid); if (!o || !o.docId || o.estado === 'assinado' || !/^[\w-]{3,80}$/.test(o.docId)) return o;
  const r = await gql(`query { document(id: "${o.docId}") { id files { signed } signatures { public_id email action { name } signed { created_at } } } }`, {});
  const doc = r?.dados?.document; if (!doc) return o;
  const sg = (doc.signatures || []).filter(x => x.action?.name === 'SIGN'); if (!sg.length) return o;
  const cli = sg.find(x => x.public_id === o.quemCli) || sg.find(x => !x.email), todos = sg.every(x => x.signed?.created_at);
  const db = abre(await c.get(KF.proj)), p = db?.projects?.find(x => x.id === pid), nome = p ? nomeP(p) : 'Cliente';
  if (cli?.signed?.created_at && !o.cliAssinou) { o.cliAssinou = agora; await grava(c, pid, o); if (!todos) await avisar(c, 'cs' + pid.slice(-10) + o.v, `*${nome} assinou o contrato*\nFalta a sua assinatura. O Autentique mandou o link no seu e-mail.`); }
  if (!todos) return o;
  const url = doc.files?.signed || '';
  if (url) try { const q = await fetch(url, { headers: { Authorization: 'Bearer ' + (process.env.AUTENTIQUE_TOKEN || '') }, signal: AbortSignal.timeout(20000) }); if (q.ok) { const b = Buffer.from(await q.arrayBuffer()); if (b.length > 800 && b.length < 6e6 && b.subarray(0, 4).toString() === '%PDF') await c.set(KC.ass + pid, b.toString('base64')); } } catch (e) { console.error('pdf assinado', e.message); }
  Object.assign(o, { estado: 'assinado', assinado: agora, guardou: !!(await c.exists(KC.ass + pid)) }); await grava(c, pid, o);
  // Marca a etapa Contrato do projeto como feita.
  for (let i = 0; i < 5; i++) { const t = await c.get(KF.proj), b2 = abre(t), p2 = b2?.projects?.find(x => x.id === pid); if (!p2 || p2.steps?.contrato?.done) break; p2.steps = p2.steps || {}; p2.steps.contrato = { done: true, at: agora }; p2.u = agora; if (await trocaSe(c, KF.proj, t, JSON.stringify(b2))) break; }
  try { const { tenta } = await import('./publica.js'); const pA = abre(await c.get(KF.proj))?.projects?.find(x => x.id === pid), r3 = pA ? await tenta(c, pA, agora, 'contrato') : ''; if (r3) await avisar(c, 'cp' + pid.slice(-10) + o.v, r3); } catch (e) { console.error('pub contrato', e.message); }
  await avisar(c, 'ca' + pid.slice(-10) + o.v, `*Contrato de ${nome} assinado pelos dois*\n${o.guardou ? 'O PDF assinado está guardado no projeto.' : 'Não consegui guardar o PDF assinado agora; ele está na sua conta do Autentique.'}`);
  return o;
}
// Situacao para o painel.
export function situacao(p, o, formEnviado) {
  if (!valeContrato(p)) return null;
  if (o?.estado === 'assinado') return { k: 'assinado', t: 'Contrato assinado' };
  if (!formEnviado) return { k: 'formulario', t: 'Contrato: aguardando formulário' };
  if (!o || o.estado === 'falta') return { k: 'falta', t: 'Contrato: faltam dados' + (o?.falta?.includes('cpf_contratado') ? ' (seu CPF na Vercel)' : '') };
  if (o.estado === 'conferencia') return { k: 'conferencia', t: 'Contrato: aguardando sua conferência' };
  if (o.estado === 'sem_assinatura') return { k: 'erro', t: 'Contrato montado, sem assinatura ligada' };
  return { k: 'aguardando', t: o.cliAssinou ? 'Contrato: falta a sua assinatura' : 'Contrato: aguardando assinatura' };
}
// 24 horas sem assinar: avisa so o dono, uma vez por contrato.
export async function lembrar(c, db, agora = Date.now()) {
  let n = 0;
  for (const p of db?.projects || []) {
    if (!valeContrato(p) || p.status === 'complete') continue;
    let o = await ler(c, p.id); if (!o || o.estado !== 'aguardando') continue;
    if (n++ < 6) try { o = (await conferir(c, p.id, agora)) || o; } catch (e) { console.error('conferir', e.message); }   // se o aviso do Autentique nao chegou
    if (o.estado !== 'aguardando' || o.lembrou || !o.enviado || agora - o.enviado < 24 * 36e5) continue;
    o.lembrou = agora; await grava(c, p.id, o);
    await avisar(c, 'cl' + p.id.slice(-10) + o.v, o.cliAssinou ? `*Contrato de ${nomeP(p)}: falta a sua assinatura*\nO cliente já assinou. O link está no seu e-mail, enviado pelo Autentique.` : `*${nomeP(p)} ainda não assinou o contrato*\nO link foi liberado há mais de 24 horas.\n${o.link || ''}`);
  }
}
export const podePublicar = o => !o || o.estado === 'assinado' || !!o.liberaSite;
export async function liberaSite(c, pid) { const o = (await ler(c, pid)) || { estado: 'falta', v: 0 }; o.liberaSite = Date.now(); await grava(c, pid, o); }
export const hookOk = (bruto, assinatura) => { const s = process.env.AUTENTIQUE_WEBHOOK_SECRET; if (!s || !assinatura) return false; const h = crypto.createHmac('sha256', s).update(bruto).digest('hex'); try { return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(String(assinatura).trim())); } catch (e) { return false; } };
// Conta gratis do Autentique nao assina o aviso: o endereco leva um segredo proprio, guardado no banco.
const KH = PREFIXO + 'contrato:hook';
export async function segredoHook(c) { let s = await c.get(KH); if (!s) { s = crypto.randomBytes(24).toString('base64url'); await c.set(KH, s, { NX: true }); s = await c.get(KH); } return s; }
export async function hookSegredoOk(c, w) { const s = await c.get(KH), a = Buffer.from(String(w || '')), b = Buffer.from(String(s || '')); return !!s && a.length === b.length && crypto.timingSafeEqual(a, b); }
