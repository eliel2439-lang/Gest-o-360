// Plano do dia: as tarefas de hoje com passo a passo, onde fazer e o que falta do cliente. So le; quem desenha o PDF e o Painel.
import { fazerHoje, cronoDe } from './crono.js';
import crypto from 'node:crypto';
import { PREFIXO, trocaSe } from '../api/_banco.js';
import { K, SITE, lerForm, abre, diaSP } from './formulario.js';
import { KS, matInfo } from './site.js';
import { etapasDoServico } from '../api/comissao.js';

const SERV = { site: 'Site', google: 'Google', both: 'Site + Google', instagram: 'Instagram', site_ig: 'Site + Instagram', google_ig: 'Google + Instagram', todos: 'Site + Google + Instagram' };
const PASSOS = {
  site1: ['Ver na conversa do Claude se a prévia ficou pronta', 'Conferir nome, OAB, telefone e áreas com o formulário', 'Abrir a prévia no celular e conferir tudo', 'Se a logo chegou, pôr a cor da logo no site', 'Enviar a prévia ao cliente, com o link separado'],
  reformulacao: ['Reler no WhatsApp o que o cliente pediu', 'Aplicar os ajustes no site', 'Rodar a conferência de erros e do celular', 'Publicar a prévia de novo e avisar o cliente'],
  noar: ['Confirmar o domínio com o cliente', 'Separar o site e subir no GitHub', 'Ligar o domínio no Registro.br e esperar as 2 horas', 'Search Console, Analytics e painel do Looker Studio', 'Gerar o PDF e o vídeo de finalização'],
  google: ['Conferir se você já é Gerente do perfil', 'Nome, categorias e descrição', '20 serviços por categoria e os produtos', '10 postagens e 30 programadas no GBP Check', 'Fotos, link de avaliação e placa', 'Relatórios de finalização e concorrência, e os vídeos'],
  instagram: ['Conferir o acesso ao perfil', 'Bio, destaques e link do site', 'Roteiros dos Reels e dos carrosséis', 'Programar as postagens'],
  entrega: ['Enviar o site no ar com o PDF e o vídeo', 'Enviar o relatório do Google e o pedido de avaliação', 'Explicar como pedir alterações depois', 'Combinar o pagamento'],
};
const MARCAR = { site1: n => `fiz o site de ${n}`, reformulacao: n => `fiz os ajustes de ${n}`, noar: n => `site de ${n} no ar`, google: n => `fiz o google de ${n}`, instagram: n => `fiz o instagram de ${n}`, entrega: n => `entreguei ${n}` };
const CURTO = { site1: 'Site', reformulacao: 'Ajustes', noar: 'No ar', google: 'Google', instagram: 'Instagram', entrega: 'Entrega' };
const COBRA = { formulario: 'Para começar o seu site, preciso do formulário preenchido. Leva uns 10 minutos e dá para fazer pelo celular. O link é o que te mandei aqui na conversa.', aprovacao: 'Conseguiu ver o site? Se quiser ajustar alguma coisa, como textos, fotos ou cores, é só me dizer por aqui. Estando tudo certo, me avisa que eu já coloco no ar.', pagamento: 'O site já está no ar e a entrega foi concluída. Ficou faltando o pagamento, que pode ser no Pix ou em até 12x no cartão. Qual fica melhor para você?' };
const entre = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const mais = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// extras[id] = { conversa, previa, logo, fotos, dominio, ficha } vindos do formulario e do site de cada projeto
// minutos[k] = tempo medio da etapa, so quando ha historico suficiente
const NOMES = { reuniao: 'Reunião', contrato: 'Contrato', formulario: 'Formulário', site1: 'Site 1ª versão', reformulacao: 'Ajustes', aprovacao: 'Aprovação', noar: 'Site no ar', google: 'Google', instagram: 'Instagram', entrega: 'Entrega', pagamento: 'Pagamento' };
const DOCLI = new Set(['contrato', 'formulario', 'aprovacao', 'pagamento']);
const dia = v => (!v ? '' : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : new Date(Number(v) - 3 * 36e5).toISOString().slice(0, 10));
export function planoDoDia({ db, hoje, extras = {}, minutos = {}, site = '', passos = {} }) {
  const vivos = db.projects.filter(p => p.status !== 'complete'), F = fazerHoje(vivos, hoje), porId = Object.fromEntries(vivos.map(p => [p.id, p]));
  const gasto = (id, k) => (db.logs || []).reduce((a, l) => a + (l.projectId === id && (!k || l.step === k) ? Number(l.minutes) || 0 : 0), 0);
  const fone = p => { let n = String(p?.phone || '').replace(/\D/g, ''); if (n.length < 10) return ''; return n.length <= 11 ? '55' + n : n; };
  // linha do tempo do projeto: cada etapa com a data em que foi feita ou esta prevista
  const linha = p => { const c = cronoDe(p, hoje), ok = k => !!p.steps?.[k]?.done, vez = new Set([...c.fazer, ...c.espera].map(z => z.k));
    return etapasDoServico(p).filter(e => !['reuniao', 'contrato'].includes(e[0])).map(e => ({ k: e[0], n: NOMES[e[0]] || e[1], feito: ok(e[0]) || (e[0] === 'reformulacao' && ok('aprovacao')), d: ok(e[0]) ? dia(p.steps[e[0]].at) : c.datas[e[0]] || '', cli: DOCLI.has(e[0]), agora: vez.has(e[0]) })); };
  const andamento = p => { const l = etapasDoServico(p), ok = k => !!p.steps?.[k]?.done, c = cronoDe(p, hoje), f = c.fazer.slice().sort((a, b) => a.d.localeCompare(b.d))[0], e = c.espera[0], perto = f && f.d <= hoje; return { feitas: l.filter(x => ok(x[0])).length, total: l.length, etapa: perto || !e ? (f ? NOMES[f.k] : p.paused ? 'pausado' : 'nada') : NOMES[e.k], com: perto || !e ? 'voce' : 'cliente' }; };
  const base = p => ({ servico: SERV[p?.service] || 'Site', vendedor: p?.seller || '', fechou: /^\d{4}-/.test(p?.start || '') ? p.start : '', diasAberto: /^\d{4}-/.test(p?.start || '') ? Math.max(0, entre(p.start, hoje)) : null, fone: fone(p), ...andamento(p), linha: linha(p), gastoTotal: gasto(p.id) });
  const todas = [...F.atrasado, ...F.hoje];
  const tarefas = todas.map((x, i) => {
    const p = porId[x.id], e = extras[x.id] || {}, falta = [], links = [];
    if (x.k === 'site1' || x.k === 'reformulacao') { if (e.logo === 0) falta.push('a logo'); if (e.fotos === 0) falta.push('as fotos'); }
    if ((x.k === 'site1' || x.k === 'noar') && e.dominio === '') falta.push('escolher o domínio');
    if (e.conversa && x.k === 'site1') links.push(['Conversa do Claude que montou o site', e.conversa]);
    if (e.previa) links.push(['Prévia do site', e.previa]);
    links.push(['Gestão 360 (projeto e respostas do formulário)', site || SITE]);
    const faltam = x.entrega ? entre(hoje, x.entrega) : null;
    const porque = x.atraso ? `Está atrasada há ${x.atraso} ${x.atraso === 1 ? 'dia' : 'dias'}: vem antes de tudo.` : faltam != null && faltam <= 1 ? `A entrega ao cliente é ${faltam <= 0 ? 'hoje' : 'amanhã'}.` : i === 0 ? (todas.length > 1 ? 'É a entrega mais próxima entre as tarefas de hoje.' : 'É a única tarefa do dia.') : faltam != null ? `Entrega em ${faltam} dias.` : 'Sem prazo marcado.';
    return { n: i + 1, id: x.id, cliente: x.cliente, ...base(p), k: x.k, tarefa: x.tarefa, atraso: x.atraso, entrega: x.entrega, faltam, porque, passos: passos[x.k]?.length ? passos[x.k] : PASSOS[x.k] || [], passosSeus: !!passos[x.k]?.length, links, falta, tem: { logo: e.logo ?? null, fotos: e.fotos ?? null }, dominio: e.dominio || '', ficha: ['site1', 'reformulacao', 'google'].includes(x.k) ? e.ficha || null : null, marcar: (MARCAR[x.k] || (n => n))(x.cliente), min: minutos[x.k] || 0, gasto: gasto(x.id, x.k) };
  });
  const espera = F.espera.map(x => { const p = porId[x.id]; return { id: x.id, k: x.k, cliente: x.cliente, ...base(p), oQue: x.oQue, dias: x.dias, desde: x.desde, ate: x.ate, motivo: x.motivo, entrega: x.entrega, faltam: x.entrega ? entre(hoje, x.entrega) : null, previa: extras[x.id]?.previa || '', msg: COBRA[x.k] || '' }; });
  const semana = Array.from({ length: 6 }, (_, i) => { const d = mais(hoje, i + 1); return { d, itens: vivos.flatMap(p => { const c = cronoDe(p, hoje); return [...c.fazer.filter(z => z.d === d).map(z => ({ cliente: p.client || p.name, curto: CURTO[z.k] || z.k })), ...(p.due === d && !p.steps?.entrega?.done && !c.fazer.some(z => z.k === 'entrega' && z.d === d) ? [{ cliente: p.client || p.name, curto: 'Prazo de entrega', prazo: true }] : [])]; }) }; });
  const projetos = vivos.map(p => { const a = andamento(p), cr = cronoDe(p, hoje), px = cr.fazer.slice().sort((x, y) => x.d.localeCompare(y.d))[0], ex = extras[p.id] || {}, ft = [], due = /^\d{4}-/.test(p.due || '') ? p.due : '', ent = !!p.steps?.entrega?.done; const tp = { voce: 0, cliente: 0 }; { let cur = /^\d{4}-/.test(p.start || '') ? p.start : ''; for (const e of linha(p)) { if (!cur) { if (e.feito && e.d) cur = e.d; continue; } if (e.feito) { if (e.d && e.d > cur) { tp[e.cli ? 'cliente' : 'voce'] += entre(cur, e.d); cur = e.d; } } else { if (hoje > cur) tp[a.com === 'cliente' ? 'cliente' : 'voce'] += entre(cur, hoje); break; } } }
    if (ex.logo === 0) ft.push('logo'); if (ex.fotos === 0) ft.push('fotos'); if (ex.dominio === '') ft.push('domínio');
    return { id: p.id, cliente: p.client || p.name || 'Cliente', servico: SERV[p.service] || 'Site', vendedor: p.seller || '', linha: linha(p), prox: px ? { k: px.k, n: NOMES[px.k] || px.k, d: px.d } : null, site: ex.site || '', previa: ex.previa || '', falta: ft, tempo: tp, diasAberto: /^\d{4}-/.test(p.start || '') ? Math.max(0, entre(p.start, hoje)) : null, ...a, entrega: due, faltam: due ? entre(hoje, due) : null, atrasoPrazo: !p.paused && !ent && due && due < hoje ? entre(due, hoje) : 0, pausado: !!p.paused, entregue: ent }; }).sort((a, b) => (a.pausado - b.pausado) || ((a.faltam ?? 999) - (b.faltam ?? 999)));
  const resumo = { abertos: projetos.filter(p => !p.pausado).length, comVoce: projetos.filter(p => !p.pausado && p.com === 'voce').length, comCliente: projetos.filter(p => !p.pausado && p.com === 'cliente').length, prazoVencido: projetos.filter(p => p.atrasoPrazo).length, entregasSemana: projetos.filter(p => !p.pausado && !p.entregue && p.faltam != null && p.faltam >= 0 && p.faltam <= 7).length, maisParado: espera[0] ? { cliente: espera[0].cliente, dias: espera[0].dias } : null };
  for (const x of projetos) if (porId[x.id]?.espera?.ate >= hoje) { x.com = 'cliente'; x.etapa = 'o prazo que ele pediu'; x.emEspera = porId[x.id].espera.ate; }
  return { hoje, tarefas, espera, semana, projetos, resumo, atrasadas: F.atrasado.length, minutos: tarefas.reduce((q, t) => q + t.min, 0), semTempo: tarefas.some(t => !t.min) };
}

// ---------- o que vem do banco para o plano: site, formulario, logo e fotos, e o tempo medio de cada etapa ----------

export const KP = PREFIXO + 'plano:cod', CODP = /^[A-Za-z0-9_-]{24,40}$/, linkPlano = c => SITE + '/hoje/' + c;
export async function codigoPlano(c, trocar) { if (trocar) await c.set(KP, crypto.randomBytes(21).toString('base64url')); else await c.set(KP, crypto.randomBytes(21).toString('base64url'), { NX: true }); return c.get(KP); }

export function minutosPorEtapa(db) {
  const g = {}; for (const l of db.logs || []) if (l.step && l.minutes > 0) { g[l.step] = g[l.step] || {}; g[l.step][l.projectId] = (g[l.step][l.projectId] || 0) + Number(l.minutes); }
  const feitos = new Set(db.projects.filter(p => p.steps?.entrega?.done).map(p => p.id)), o = {};
  for (const [k, m] of Object.entries(g)) { const v = Object.entries(m).filter(([id]) => feitos.has(id)).map(x => x[1]); if (v.length >= 3) o[k] = Math.round(v.reduce((a, b) => a + b, 0) / v.length / 5) * 5; }
  return o;
}
export async function extrasDe(c, projetos) {
  const o = {};
  for (const p of projetos) {
    const e = {}, sv = p.service || 'site';
    if (!['google', 'instagram', 'google_ig'].includes(sv)) {
      try { const s = JSON.parse((await c.get(KS.site + p.id)) || 'null'); if (s) { e.conversa = s.conversa || ''; e.previa = s.link || ''; e.site = s.estado || ''; } } catch (x) {}
      const m = Object.keys(await matInfo(c, p.id)); e.logo = m.filter(k => k.startsWith('logo')).length; e.fotos = m.filter(k => k.startsWith('foto')).length;
      const cod = await c.hGet(K.idx, p.id), f = cod ? (await lerForm(c, cod))?.f : null, S = f?.dados;
      if (f?.enviado && S) { if (S.temdom === 'Sim') e.dominio = S.dom || ''; else if (/\.br$/.test(S.domesc || '')) e.dominio = S.domesc; else e.dominio = ''; }
      if (f?.enviado && S) { const j = v => (Array.isArray(v) ? v.join(', ') : String(v || '')), t = (r, v) => (j(v) ? [r, j(v).slice(0, 160)] : null);
        e.ficha = [t('Escritório', S.empresa), t('Advogado(a)', S.resp), t('OAB', S.reg), t('Áreas', S.areas), t('Destaques', S.dest), t('Onde atende', [j(S.onde), j(S.cidades)].filter(Boolean).join(' · ')), t('Sócios', S.temsoc === 'Sim' ? S.nsoc : ''), t('Tamanho do site', S.tam), t('Capa', S.capa), t('Cores', S.cores === 'Outras cores' ? S.quais : S.cores), t('Fundo', S.fundo), t('Estilo', S.estilo), t('Efeitos', S.efeitos), t('Site de que gosta', S.ref), t('Não quer no site', S.nao), t('Recado do cliente', S.mais), t('Perfil no Google', S.gtem ? (S.gtem === 'Sim' ? 'já tem' + (S.gacesso === 'Sim' ? ', com acesso' : ', sem acesso') : 'não tem') : '')].filter(Boolean); }
      else { delete e.logo; delete e.fotos; }                       // sem formulario nao da para dizer o que falta
    }
    o[p.id] = e;
  }
  return o;
}
// ---------- o que e so do plano: tarefas que o dono escreve, a ordem que ele escolhe para cada dia e os passos dele ----------
export const KD = PREFIXO + 'plano:dados';
const vazioD = () => ({ tarefas: [], planos: {}, passos: {}, repete: [], repfeitas: {}, adia: {}, cobrou: {} });
export const PARADO = 3;                                       // dias sem resposta para o cliente contar como atrasado
const semana = d => new Date(d + 'T12:00:00Z').getUTCDay();
export async function lerDados(c) { const t = await c.get(KD); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {} return { t, d: { ...vazioD(), ...(d || {}) } }; }
async function mudaDados(c, f) { for (let i = 0; i < 6; i++) { const { t, d } = await lerDados(c), r = f(d); if (typeof r === 'string') return r; if (t == null ? await c.set(KD, JSON.stringify(d), { NX: true }) : await trocaSe(c, KD, t, JSON.stringify(d))) return ''; } return 'Ocupado. Tente de novo.'; }
const limpaT = v => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const NIV = v => ([1, 2, 3, 4].includes(Number(v)) ? Number(v) : 2);
export async function novasTarefas(c, linhas, dia, proj, agora = Date.now(), nivel = 2, extra = null) {
  const ex = extra && extra.reuniao ? { reuniao: 1, hora: /^\d\d:\d\d$/.test(extra.hora || '') ? extra.hora : '', dur: Math.min(600, Math.max(15, Number(extra.dur) || 60)) } : {};
  const l = (Array.isArray(linhas) ? linhas : String(linhas || '').split(/\n+/)).map(x => limpaT(String(x).replace(/^\s*(?:[-•*]|\d+[.)])\s*/, ''))).filter(Boolean).slice(0, 60);
  if (!l.length) return 'Escreva a tarefa.';
  return mudaDados(c, d => { if (d.tarefas.filter(t => !t.feita).length + l.length > 300) return 'Tem tarefa demais aberta. Feche ou apague algumas.'; l.forEach((texto, i) => d.tarefas.push({ id: crypto.randomBytes(6).toString('base64url'), texto, dia: DIA.test(dia || '') ? dia : '', proj: String(proj || '').slice(0, 120), nivel: NIV(nivel), criada: agora + i, feita: 0, ...ex })); });
}
// A lista de um dia: o cronograma dos projetos, as tarefas do dono, a rotina que repete e, se ele ordenou, a ordem dele.
// O que ele passou para outro dia (adia) so aparece a partir desse dia. Nada some por causa da ordem: o que e novo vai para o fim.
function listaDoDia({ P, dados, dia, hoje, porNome }) {
  const itens = [], depois = [], adia = dados.adia || {};
  for (const t of P.tarefas) { const ch = t.id + '|' + t.k, a = adia[ch]; if (a && a > dia) { depois.push({ ch, tipo: 'projeto', id: t.id, k: t.k, tarefa: t.tarefa, cliente: t.cliente, dia: a }); continue; } const at = a ? Math.max(0, entre(a, hoje)) : t.atraso; itens.push({ ch, tipo: 'projeto', ...t, adiada: !!a, atraso: at, nivel: at || (t.faltam != null && t.faltam <= 1) ? 1 : t.faltam != null && t.faltam <= 3 ? 2 : 3 }); }
  for (const t of dados.tarefas) { if (t.feita || !t.dia) continue; const x = { ch: 't:' + t.id, tipo: 'sua', id: t.id, proj: t.proj || '', nivel: NIV(t.nivel), criada: t.criada || 0, tarefa: t.texto, cliente: porNome[t.proj] || '', atraso: t.dia < hoje ? entre(t.dia, hoje) : 0, dia: t.dia, entrega: '', faltam: null, reuniao: !!t.reuniao, hora: t.hora || '', dur: t.dur || 0 }; if (t.dia <= dia) itens.push(x); else depois.push(x); }
  const feitasR = new Set(dados.repfeitas?.[dia] || []);
  for (const r of dados.repete || []) if ((r.dias || []).includes(semana(dia)) && !feitasR.has(r.id)) itens.push({ ch: 'r:' + r.id, tipo: 'rotina', id: r.id, nivel: NIV(r.nivel || 3), tarefa: r.texto, cliente: '', atraso: 0, entrega: '', faltam: null });
  // tarefas que nascem sozinhas: cliente parado ha 3 dias ou mais (cobrar retorno) e entrega feita sem pagamento (cobrar)
  if (dia === hoje) for (const e of P.espera || []) { if (e.k === 'pediu' || (e.dias || 0) < (e.k === 'pagamento' ? 2 : PARADO)) continue; const u = dados.cobrou?.[e.id]; if (u && entre(u, hoje) < PARADO) continue;
    itens.push({ ch: 'a:' + e.id, tipo: 'auto', id: e.id, nivel: e.k === 'pagamento' ? 1 : 2, tarefa: e.k === 'pagamento' ? 'Cobrar o pagamento' : 'Cobrar retorno: falta ' + (e.oQue || 'resposta'), cliente: e.cliente, parado: e.dias || 0, atraso: 0, entrega: '', faltam: null }); }
  // ordem sugerida: atrasadas, entrega mais perto, depois as suas e a rotina
  const peso = x => x.tipo === 'projeto' ? 0 : x.tipo === 'auto' ? 1 : x.tipo === 'sua' ? 2 : 3;
  itens.sort((a, b) => (!!b.reuniao && b.dia === dia) - (!!a.reuniao && a.dia === dia) || (a.reuniao && b.reuniao ? String(a.hora || '99').localeCompare(String(b.hora || '99')) : 0) || a.nivel - b.nivel || (b.atraso > 0) - (a.atraso > 0) || b.atraso - a.atraso || (a.faltam ?? 999) - (b.faltam ?? 999) || peso(a) - peso(b));
  const pd = dados.planos[dia], plano = Array.isArray(pd?.ordem) ? pd.ordem : null;
  if (plano) { const pos = new Map(plano.map((k, i) => [k, i])); itens.sort((a, b) => (pos.get(a.ch) ?? 999) - (pos.get(b.ch) ?? 999)); }
  return { itens, depois, planejado: !!plano };
}
export async function montaPlano(c, agora = Date.now()) {
  const t = await c.get(K.proj), db = t ? abre(t) : { projects: [] }, hoje = diaSP(agora), amanha = mais(hoje, 1), vivos = (db.projects || []).filter(p => p.status !== 'complete');
  const { d: dados } = await lerDados(c), base = { db: { ...db, projects: db.projects || [] }, extras: await extrasDe(c, vivos), minutos: minutosPorEtapa({ logs: db.logs || [], projects: db.projects || [] }), passos: dados.passos || {} };
  const P = planoDoDia({ ...base, hoje }), porNome = Object.fromEntries(vivos.map(p => [p.id, p.client || p.name || '']));
  const H = listaDoDia({ P, dados, dia: hoje, hoje, porNome });
  P.tarefas = H.itens.map((x, i) => ({ ...x, n: i + 1 })); P.fora = []; P.planejado = H.planejado; P.depois = H.depois.filter(x => x.dia > amanha).sort((a, b) => a.dia.localeCompare(b.dia));
  P.suas = dados.tarefas.filter(x => !x.feita).map(x => ({ id: x.id, ch: 't:' + x.id, tarefa: x.texto, dia: x.dia || '', proj: x.proj || '', cliente: porNome[x.proj] || '', nivel: NIV(x.nivel), atraso: x.dia && x.dia < hoje ? entre(x.dia, hoje) : 0, reuniao: !!x.reuniao, hora: x.hora || '', dur: x.dur || 0 }));
  P.rotina = (dados.repete || []).map(r => ({ id: r.id, texto: r.texto, dias: r.dias, nivel: NIV(r.nivel || 3) }));
  P.atrasadas = P.tarefas.filter(x => x.atraso).length; P.minutos = P.tarefas.reduce((q, x) => q + (x.min || 0), 0); P.semTempo = P.tarefas.some(x => x.tipo === 'projeto' && !x.min);
  // o que foi marcado hoje, para aparecer riscado e poder desfazer
  P.feitas = [...(db.projects || []).flatMap(p => Object.entries(p.steps || {}).filter(([k, s]) => s?.done && CURTO[k] && diaSP(Number(s.at) || 0) === hoje).map(([k]) => ({ id: p.id, k, cliente: p.client || p.name, tarefa: CURTO[k] }))),
    ...dados.tarefas.filter(x => x.feita && diaSP(x.feita) === hoje).map(x => ({ id: x.id, sua: true, cliente: porNome[x.proj] || '', tarefa: x.texto })),
    ...(dados.repete || []).filter(r => (dados.repfeitas?.[hoje] || []).includes(r.id)).map(r => ({ id: r.id, rotina: true, cliente: '', tarefa: r.texto })),
    ...Object.entries(dados.cobrou || {}).filter(([, d]) => d === hoje).map(([id]) => ({ id, auto: true, cliente: porNome[id] || '', tarefa: 'Cobrar o cliente' }))];
  P.parado = PARADO;
  // para planejar amanha: o que o cronograma preve, o que sobrou de hoje e as tarefas soltas
  const PA = planoDoDia({ ...base, hoje: amanha }), A = listaDoDia({ P: PA, dados, dia: amanha, hoje: amanha, porNome }), curto = x => ({ ch: x.ch, tipo: x.tipo, id: x.id, k: x.k || '', adiada: !!x.adiada, tarefa: x.tarefa, cliente: x.cliente || '', atraso: x.atraso || 0, entrega: x.entrega || '', faltam: x.faltam ?? null });
  P.amanha = { dia: amanha, planejado: A.planejado, itens: A.itens.map(curto), fora: [], soltas: dados.tarefas.filter(x => !x.feita && !x.dia).map(x => ({ ch: 't:' + x.id, tipo: 'sua', id: x.id, tarefa: x.texto, cliente: porNome[x.proj] || '', atraso: 0, entrega: '', faltam: null })) };
  P.clientes = vivos.map(p => ({ id: p.id, n: p.client || p.name || 'Cliente' }));
  return P;
}

// Marca pelo plano do celular: feito, aprovou, pediu ajustes ou desfazer o que foi marcado hoje.
const PODE = new Set(['site1', 'reformulacao', 'aprovacao', 'noar', 'google', 'instagram', 'entrega']);
const NOME = { site1: 'Site 1ª versão', reformulacao: 'Reformulação', aprovacao: 'Aprovação', noar: 'Site no ar', google: 'Google', instagram: 'Instagram', entrega: 'Entrega' };
export async function mexeDados(c, b, agora = Date.now()) {
  const hoje = diaSP(agora), id = String(b.id || '').slice(0, 40);
  if (b.acao === 'nova') return novasTarefas(c, String(b.texto || '').slice(0, 6000), b.dia === 'solta' ? '' : DIA.test(b.dia || '') ? b.dia : hoje, b.proj, agora, b.nivel);
  if (b.acao === 'tfeita' || b.acao === 'tdesfaz' || b.acao === 'tapaga' || b.acao === 'tdia') return mudaDados(c, d => { const t = d.tarefas.find(x => x.id === id); if (!t) return 'Tarefa não encontrada.'; if (b.acao === 'tapaga') d.tarefas = d.tarefas.filter(x => x !== t); else if (b.acao === 'tdia') t.dia = DIA.test(b.dia || '') ? b.dia : ''; else t.feita = b.acao === 'tfeita' ? agora : 0; d.tarefas = d.tarefas.filter(x => !x.feita || agora - x.feita < 40 * 864e5); });
  if (b.acao === 'plano') { const dia = String(b.dia || ''); if (!DIA.test(dia) || dia < hoje || dia > mais(hoje, 7)) return 'Dia inválido.'; const ordem = (Array.isArray(b.ordem) ? b.ordem : []).map(x => String(x).slice(0, 180)).slice(0, 200);
    return mudaDados(c, d => { d.planos[dia] = { ordem, em: agora }; for (const k of ordem) if (k.startsWith('t:')) { const t = d.tarefas.find(x => x.id === k.slice(2)); if (t && !t.feita && (!t.dia || t.dia > dia)) t.dia = dia; } for (const k of Object.keys(d.planos)) if (k < mais(hoje, -3)) delete d.planos[k]; }); }
  if (b.acao === 'adia') { const dia = String(b.dia || ''); if (!DIA.test(dia) || dia < hoje || dia > mais(hoje, 120)) return 'Dia inválido.'; const chs = (Array.isArray(b.chs) ? b.chs : []).map(x => String(x).slice(0, 180)).slice(0, 200); if (!chs.length) return 'Nada para mudar.';
    return mudaDados(c, d => { d.adia = d.adia || {}; for (const k of chs) { if (k.startsWith('r:')) continue; if (k.startsWith('t:')) { const t = d.tarefas.find(x => x.id === k.slice(2)); if (t && !t.feita) t.dia = dia; } else if (/^[^|]{1,120}\|[a-z0-9]{2,20}$/.test(k)) d.adia[k] = dia; } for (const k of Object.keys(d.adia)) if (d.adia[k] < mais(hoje, -30)) delete d.adia[k]; if (Object.keys(d.adia).length > 400) return 'Tem coisa demais adiada.'; }); }
  if (b.acao === 'rnova') { const texto = limpaT(b.texto), dias = [...new Set((Array.isArray(b.dias) ? b.dias : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort(); if (!texto) return 'Escreva a tarefa.'; if (!dias.length) return 'Escolha pelo menos um dia da semana.';
    return mudaDados(c, d => { d.repete = d.repete || []; if (d.repete.length >= 40) return 'Já tem 40 tarefas que repetem. Apague alguma.'; d.repete.push({ id: crypto.randomBytes(6).toString('base64url'), texto, dias, nivel: NIV(b.nivel || 3), criada: agora }); }); }
  if (b.acao === 'afeita' || b.acao === 'adesfaz') return mudaDados(c, d => { d.cobrou = d.cobrou || {}; if (b.acao === 'afeita') d.cobrou[String(b.id || '').slice(0, 120)] = hoje; else delete d.cobrou[String(b.id || '').slice(0, 120)]; for (const k of Object.keys(d.cobrou)) if (d.cobrou[k] < mais(hoje, -40)) delete d.cobrou[k]; });
  if (b.acao === 'rapaga') return mudaDados(c, d => { d.repete = (d.repete || []).filter(x => x.id !== id); });
  if (b.acao === 'rfeita' || b.acao === 'rdesfaz') return mudaDados(c, d => { if (!(d.repete || []).some(x => x.id === id)) return 'Tarefa não encontrada.'; d.repfeitas = d.repfeitas || {}; const l = new Set(d.repfeitas[hoje] || []); if (b.acao === 'rfeita') l.add(id); else l.delete(id); d.repfeitas[hoje] = [...l]; for (const k of Object.keys(d.repfeitas)) if (k < mais(hoje, -7)) delete d.repfeitas[k]; });
  if (b.acao === 'tnivel') return mudaDados(c, d => { const t = d.tarefas.find(x => x.id === id); if (!t) return 'Tarefa não encontrada.'; t.nivel = NIV(b.nivel); });
  if (b.acao === 'semplano') return mudaDados(c, d => { delete d.planos[String(b.dia || '')]; });
  if (b.acao === 'passos') { const k = String(b.etapa || ''); if (!PASSOS[k]) return 'Etapa inválida.'; const l = String(b.texto || '').split(/\n+/).map(limpaT).filter(Boolean).slice(0, 12); return mudaDados(c, d => { d.passos = d.passos || {}; if (l.length) d.passos[k] = l; else delete d.passos[k]; }); }
  return null;                                                    // nao e acao dos dados do plano
}
export async function marcaPlano(c, { id, k, acao, ate, motivo }, agora = Date.now()) {
  if (!['pediu', 'espera', 'voltou'].includes(acao) && !PODE.has(k)) return 'Etapa inválida.';
  for (let i = 0; i < 6; i++) {
    const t = await c.get(K.proj), db = t ? abre(t) : null, p = db?.projects?.find(x => x.id === id); if (!p) return 'Projeto não encontrado.';
    const hoje = diaSP(agora), ok = q => !!p.steps?.[q]?.done; p.steps = p.steps || {}; let msg = '';
    if (acao === 'espera') { if (!DIA.test(ate || '') || ate < hoje || ate > mais(hoje, 120)) return 'Escolha até quando esperar.'; p.espera = { ate, motivo: limpaT(motivo), em: agora }; msg = 'Cliente pediu para esperar até ' + ate.slice(8) + '/' + ate.slice(5, 7); }
    else if (acao === 'voltou') { if (!p.espera) return ''; delete p.espera; msg = 'Espera encerrada'; }
    else if (acao === 'pediu') { if (!ok('site1') || ok('aprovacao')) return 'Não dá para pedir ajustes nesta etapa.'; p.ajuste = agora; if (ok('reformulacao')) p.steps.reformulacao = { done: false, at: agora }; msg = 'Cliente pediu ajustes'; }
    else if (acao === 'desfaz') { if (!ok(k) || diaSP(Number(p.steps[k].at) || 0) !== hoje) return 'Só dá para desfazer o que foi marcado hoje.'; p.steps[k] = { done: false, at: agora }; msg = NOME[k] + ' reaberta'; }
    else { if (ok(k)) return ''; p.steps[k] = { done: true, at: agora }; if (k === 'noar') { p.publish = p.publish || {}; if (!p.publish.publicationDate) p.publish.publicationDate = hoje; } msg = NOME[k] + ' concluída'; }
    p.u = agora;
    db.events = Array.isArray(db.events) ? db.events : []; db.events.unshift({ id: 'plano_ev_' + id + '_' + agora, date: new Date(agora).toISOString(), projectId: id, message: msg + ' (plano do dia)' }); db.events = db.events.slice(0, 400);
    db.salvo = agora + '-plano';
    await c.set(PREFIXO + 'copia:projetos:' + hoje, t, { NX: true, EX: 60 * 86400 });
    if (await trocaSe(c, K.proj, t, JSON.stringify(db))) return '';
  }
  return 'Projetos está ocupado. Tente de novo.';
}
