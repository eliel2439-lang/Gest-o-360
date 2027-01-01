// Formulario do cliente: um link por projeto. As respostas ficam em chaves proprias (g360:form:CODIGO), fora do JSON de Projetos.
import crypto from 'node:crypto';
import { PREFIXO, trocaSe } from '../api/_banco.js';
import { cpfValido, cnpjValido } from './contrato.js';

export const K = { form: PREFIXO + 'form:', idx: PREFIXO + 'form_idx', proj: PREFIXO + 'g360_projetos_v3', avisos: PREFIXO + 'robo:avisos' };
export const SITE = process.env.GESTAO_SITE || 'https://gest-o-360-cyan.vercel.app';
export const DIAS_ENTREGA = 6;
// So projeto que inclui site tem formulario. A versao muda conforme o que o cliente fechou.
export const tipoDe = p => ({ site: 'site', site_ig: 'site', both: 'google', todos: 'google' })[p?.service || 'site'] || '';
// Formulario que o cliente recebe: o do site, ou o curto (so os dados do contrato) para quem fechou so Google e para contabilidade.
export const formDe = p => (!p ? '' : p.ramo === 'contabilidade' ? 'contrato' : tipoDe(p) || (['google', 'google_ig'].includes(p.service) ? 'contrato' : ''));
export const FORM_SITE = process.env.FORM_SITE || (process.env.GESTAO_SITE ? '' : 'https://formulario.essolucoesdigitais.com.br');
export const linkDe = c => FORM_SITE ? FORM_SITE + '/' + c : SITE + '/f/' + c;
export const CODIGO = /^(?:[A-Za-z0-9_-]{20,40}|[a-z0-9]+(?:-[a-z0-9]+){0,7}-[a-hj-km-np-z2-9]{4,8})$/;
export const diaSP = ms => new Date(ms - 3 * 36e5).toISOString().slice(0, 10);
const maisDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const br = d => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '');
export function abre(v) { let o = v; for (let i = 0; i < 2 && typeof o === 'string'; i++) o = JSON.parse(o); return o; }

const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n);
// So guarda o que tem formato de resposta.
export function limpa(d) {
  const o = {};
  if (!d || typeof d !== 'object' || Array.isArray(d)) return o;
  for (const [k, v] of Object.entries(d).slice(0, 160)) {
    if (!/^[a-zA-Z0-9]{1,14}$/.test(k)) continue;
    if (k === 'servArea') { if (Array.isArray(v)) o[k] = v.slice(0, 40).filter(Array.isArray).map(([a, l]) => [txt(a, 80), (Array.isArray(l) ? l : []).slice(0, 80).map(x => txt(x, 160)).filter(Boolean)]); }
    else if (Array.isArray(v)) o[k] = v.slice(0, 120).map(x => txt(x, 160)).filter(Boolean);
    else if (typeof v === 'string') o[k] = txt(v, 4000);
    else if (typeof v === 'number' && Number.isFinite(v)) o[k] = v;
    else if (typeof v === 'boolean') o[k] = v;
  }
  return o;
}
const cheio = (S, k) => (Array.isArray(S[k]) ? S[k].length > 0 : !!String(S[k] ?? '').trim());
export function faltando(S, tipo, pede = true) {
  const l = ['gen', 'empresa', 'resp', 'reg', 'temsoc', 'zap', 'temend', 'onde', 'h24', 'areas', 'serv', 'tam', 'temdom', 'capa', 'efeitos', 'fundo', 'estilo', 'cores'];
  if (tipo === 'google') l.push('gtem', 'gprinc');
  return [...(tipo === 'contrato' ? [] : l.filter(k => !cheio(S, k))), ...(pede || tipo === 'contrato' ? faltaContratoForm(S, tipo) : [])];
}
// O que o contrato precisa: nome ou razao social, CPF ou CNPJ valido, e-mail e endereco com CEP.
export function faltaContratoForm(S, tipo) {
  const pj = S.ctp === 'Empresa', l = ['ctp', 'cemail', ...(pj ? ['crazao', 'ccnpj', 'cassina'] : ['cnome', 'cpf']), ...(tipo === 'contrato' ? ['zap'] : [])];
  const fora = tipo === 'contrato' || S.temend !== 'Sim' || S.cmesmo === 'Não';
  if (fora) l.push('ccep', 'crua', 'cnum', 'cbairro', 'ccidade', 'cuf'); else l.push('cmesmo');
  const f = l.filter(k => !cheio(S, k));
  if (!pj && cheio(S, 'cpf') && !cpfValido(S.cpf)) f.push('cpf');
  if (pj && cheio(S, 'ccnpj') && !cnpjValido(S.ccnpj)) f.push('ccnpj');
  if (cheio(S, 'cemail') && !/^\S+@\S+\.\S+$/.test(String(S.cemail).trim())) f.push('cemail');
  if (fora && cheio(S, 'ccep') && String(S.ccep).replace(/\D/g, '').length !== 8) f.push('ccep');
  return f;
}
// Dados do contratante, a partir das respostas.
export function clienteDoForm(S) {
  const pj = S.ctp === 'Empresa', t = k => String(S[k] ?? '').trim(), fora = S.temend !== 'Sim' || S.cmesmo === 'Não', e = fora ? 'c' : '';
  const cep = t(e + 'cep').replace(/\D/g, '').replace(/(\d{5})(\d{3})/, '$1-$2');
  return { pj, nome: pj ? t('crazao') : t('cnome'), doc: pj ? t('ccnpj') : t('cpf'), assina: pj ? t('cassina') : '', email: t('cemail'), fone: t('zap'),
    endereco: `${t(e + 'rua')}, ${t(e + 'num')}${t(e + 'compl') ? ', ' + t(e + 'compl') : ''}, ${t(e + 'bairro')}, ${t(e + 'cidade')} - ${t(e + 'uf')}, CEP ${cep}` };
}

// Texto que o Eliel copia e que a skill do site le.
export function textoDados(S, tipo) {
  const v = k => (Array.isArray(S[k]) ? S[k].join(', ') : String(S[k] ?? '')), L = (r, k) => `${r}: ${v(k)}`, num = l => (l || []).map((x, i) => `${i + 1}. ${x}`).join('\n');
  const se = l => l.filter(([, k]) => cheio(S, k)).map(([r, k]) => L(r, k)), nsoc = S.temsoc === 'Sim' ? Number(S.nsoc) || 0 : 0;
  const p = (a, b) => (S[a] ? `${S[a]} às ${S[b] || ''}` : ''), t24 = S.h24 === 'Sim, todos os dias', hs = t24 ? '24 horas' : p('abre', 'fecha'), dia = (q, a, b) => (t24 ? hs : S[q] === 'Sim' ? p(a, b) : S[q] ? 'não atende' : '');
  const end = S.temend === 'Sim' ? `${v('rua')}, ${v('num')}${S.compl ? ', ' + S.compl : ''}, Bairro ${v('bairro')}, CEP ${v('cep')} - ${v('cidade')}/${v('uf')}` : S.temend ? 'Não mostrar no site' : '';
  return [`FORMULÁRIO DE INFORMAÇÕES (${tipo === 'google' ? 'site + Google' : 'só site'})`, L('Nome da empresa', 'empresa'), L('Razão social', 'razao'), L('CNPJ', 'cnpj'), L('Nome completo do advogado(a)', 'resp'), L('Tratamento', 'gen'), L('Número da OAB', 'reg'), `Endereço completo: ${end}`, '',
    L('WhatsApp', 'zap'), L('Telefone fixo', 'fixo'), L('E-mail', 'email'), L('Instagram', 'insta'), L('Facebook', 'face'), L('LinkedIn', 'linkedin'), '',
    L('Onde atende', 'onde'), ...se([['Cidades', 'cidades']]), `Horário de segunda a quinta: ${hs}`, `Horário de sexta: ${!t24 && S.sexta === 'Não' ? p('sexa', 'sexf') : hs}`, `Horário de sábado: ${dia('sab', 'saba', 'sabf')}`, `Horário de domingo: ${dia('dom7', 'doma', 'domf')}`, L('Atende 24 horas', 'h24'), L('Horário de almoço', 'almoco'), L('Tem', 'atend'), '',
    L('Advoga desde', 'desde'), `Formação:\n${v('form')}`, `Breve história:\n${v('hist')}`, L('Frase do cliente', 'frase'), '',
    ...(nsoc ? ['SÓCIOS E EQUIPE', ...Array.from({ length: Math.min(8, nsoc) }, (_, i) => { const k = 's' + (i + 1); return [`${i + 1}. ${v(k + 'nome')}`, ...se([['OAB', k + 'oab'], ['No escritório', k + 'cargo'], ['Advoga desde', k + 'desde'], ['Formação', k + 'form'], ['Breve história', k + 'hist']])].join('\n   '); }), ''] : []),
    'ÁREAS DE ATUAÇÃO E SERVIÇOS', `Áreas de atuação:\n${num(S.areas)}`, `Serviços (dentro da página de cada área, sem criar página por serviço):\n${S.servArea?.length ? S.servArea.map(([a, l]) => `${a}: ${l.join(', ')}`).join('\n') : v('serv')}`, `Destaques:\n${num(S.dest)}`, `Perguntas dos clientes:\n${v('perg')}`, '',
    ...(tipo === 'google' ? ['PERFIL NO GOOGLE', L('Já tem perfil', 'gtem'), ...se([['Perfil', 'glink'], ['Consegue entrar', 'gacesso'], ['Gmail', 'gmail']]), L('Área principal', 'gprinc'), L('Escritório abriu em', 'gabriu'), L('Mostrar o endereço', 'gend'), L('Estrutura', 'gestr'), L('Acessibilidade', 'gaces'), L('O escritório também', 'gmais'), L('Abre em feriados', 'gfer'), ''] : []),
    'ESTRUTURAÇÃO DO SITE', L('Tamanho do site', 'tam'), L('Outras páginas', 'pags'), ...se([['Página a mais', 'outrap']]), L('Já tem domínio', 'temdom'), ...se(S.temdom === 'Sim' ? [['Domínio', 'dom']] : S.temdom === 'Não' ? [['Domínio que escolheu', 'domesc'], ['Estavam livres na hora', 'domops']] : []), `Página inicial: ${(S.home || []).filter(x => x !== 'Equipe' || nsoc).join(', ')}`, L('Capa', 'capa'), L('Cores', 'cores'), ...se(S.cores === 'Outras cores' ? [['Quais cores', 'quais']] : []), L('Fundo', 'fundo'), L('Estilo', 'estilo'), L('Efeitos', 'efeitos'), ...se([['Site de que gosta', 'ref'], ['O que não quer no site', 'nao'], ['Mais alguma coisa', 'mais']])].join('\n');
}

// O mesmo projeto devolve sempre o mesmo link.
export async function codigoDoProjeto(c, p, agora = Date.now()) {
  const tipo = formDe(p); if (!tipo) return '';
  // link curto com o nome do cliente: carol-7k2m (4 letras sorteadas, sem 0/1/i/l/o para nao confundir)
  const AB = 'abcdefghjkmnpqrstuvwxyz23456789', sorteia = () => [...crypto.randomBytes(4)].map(b => AB[b % AB.length]).join('');
  const nome = String(p.client || p.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').filter(Boolean).slice(0, 3).join('-').slice(0, 30).replace(/-+$/, '');
  let novo = ''; for (let i = 0; i < 6; i++) { novo = (nome ? nome + '-' : 'site-') + sorteia(); if (!(await c.get(K.form + novo))) break; }
  await c.hSetNX(K.idx, p.id, novo);
  const cod = await c.hGet(K.idx, p.id);
  await c.set(K.form + cod, JSON.stringify({ proj: p.id, criado: agora, v: 0, dados: null }), { NX: true });
  return cod;
}
export async function lerForm(c, cod) { if (!CODIGO.test(cod || '')) return null; const t = await c.get(K.form + cod); return t ? { t, f: JSON.parse(t) } : null; }
export async function projetoDe(c, id) { const t = await c.get(K.proj), db = t ? abre(t) : null; return { t, db, p: db?.projects?.find(x => x.id === id) || null }; }

// Marca a etapa e comeca o prazo. So na primeira vez que o cliente envia.
export async function recebeu(c, id, agora) {
  for (let i = 0; i < 6; i++) {
    const { t, db, p } = await projetoDe(c, id); if (!p) return null;
    const hoje = diaSP(agora), feito = k => !!p.steps?.[k]?.done; p.steps = p.steps || {};
    const antes = p.due || '';
    if (!feito('reuniao')) p.steps.reuniao = { done: true, at: agora };
    if (!feito('formulario')) p.steps.formulario = { done: true, at: agora };
    if (!feito('site1') && !feito('entrega')) p.due = maisDias(hoje, DIAS_ENTREGA);
    p.u = agora; if (p.status !== 'complete') p.status = p.paused ? 'paused' : 'active';
    db.events = Array.isArray(db.events) ? db.events : [];
    db.events.unshift({ id: 'form_ev_' + id + '_' + agora, date: new Date(agora).toISOString(), projectId: id, message: 'Formulário preenchido pelo cliente' + (antes && antes !== p.due ? `. Entrega passou de ${br(antes)} para ${br(p.due)}` : '') }); db.events = db.events.slice(0, 400);
    db.salvo = agora + '-form';
    await c.set(PREFIXO + 'copia:projetos:' + hoje, t, { NX: true, EX: 60 * 86400 });
    if (await trocaSe(c, K.proj, t, JSON.stringify(db))) return { p, contrato: !feito('contrato') };
  }
  throw new Error('projetos ocupado');
}

// Recado para o grupo Financeiro. Fica na fila ate um robo confirmar que mandou.
export async function avisar(c, id, texto) {
  await c.rPush(K.avisos, JSON.stringify({ id, t: Date.now(), texto: String(texto).slice(0, 1500) }));
  await c.lTrim(K.avisos, -50, -1);
}
export async function pegarAvisos(c, quem, agora = Date.now()) {
  const out = [];
  for (const t of await c.lRange(K.avisos, 0, -1)) {
    const a = JSON.parse(t);
    if (agora - a.t > 5 * 864e5) { await c.lRem(K.avisos, 1, t); continue; }
    const tr = PREFIXO + 'robo:avisando:' + a.id;
    if ((await c.set(tr, quem, { NX: true, EX: 600 })) || (await c.get(tr)) === quem) out.push({ id: a.id, texto: a.texto });
  }
  return out;
}
export async function avisosFeitos(c, ids) { for (const t of await c.lRange(K.avisos, 0, -1)) if (ids.includes(JSON.parse(t).id)) await c.lRem(K.avisos, 1, t); }
export const fraseAviso = (r, S, tipo, mat = []) => {
  if (tipo === 'contrato') return `*${r.p.client || r.p.name} preencheu os dados do contrato*\nO prazo de entrega passou a contar: até ${br(r.p.due)}.`;
  const p = r.p, l = [`*${p.client || p.name} preencheu o formulário*`, `${tipo === 'google' ? 'Site + Google' : 'Site'} · ${(S.areas || []).length} ${(S.areas || []).length === 1 ? 'área' : 'áreas'}`];
  if (!p.steps?.site1?.done) l.push(`Montar a 1ª versão hoje. Entrega até ${br(p.due)}.`);
  const f = []; if (r.contrato) f.push('contrato ainda não está marcado'); if (S.temdom === 'Não') f.push(/\.br$/.test(S.domesc || '') ? `escolheu o domínio ${S.domesc}, conferir e registrar` : S.domesc ? 'vai decidir o domínio depois' : 'não tem domínio, mandar as opções');
  if (tipo === 'google' && S.gtem === 'Sim' && S.gacesso !== 'Sim') f.push('não consegue entrar no perfil do Google'); { const nf = mat.filter(k => k.startsWith('foto')).length; f.push(mat.some(k => k.startsWith('logo')) ? 'a logo veio pelo formulário' + (nf ? `, com ${nf} ${nf === 1 ? 'foto' : 'fotos'}` : ', sem fotos') : 'o cliente não mandou a logo' + (nf ? `, mas mandou ${nf} ${nf === 1 ? 'foto' : 'fotos'}` : ' nem fotos')); }
  l.push('Ver: ' + f.join('; ') + '.', 'As respostas estão em Projetos, no cliente.');
  return l.join('\n');
};
