// Cerebro do grupo Financeiro: entende a frase e muda projetos e lancamentos. Sem banco e sem rede (facil de testar).
import crypto from 'node:crypto';
import { ETAPAS, etapasDoServico } from '../api/comissao.js';
import { fazerHoje } from './crono.js';

// Tira acento sem mudar o tamanho do texto, para poder cortar o original na mesma posicao.
export const base = s => [...String(s || '')].map(c => { const x = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return x.length === c.length ? x : c; }).join('');
export const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const hash = s => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 14);
const real = n => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const br = d => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '');
const maisDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const maisMes = (iso, n) => { const [y, m, d] = iso.split('-').map(Number), u = new Date(Date.UTC(y, m + n, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(d, u))).toISOString().slice(0, 10); };
const ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const c2 = v => Math.round((Number(v) || 0) * 100) / 100;
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '');
const SERV = { site: 'Site', google: 'Google', both: 'Site + Google', instagram: 'Instagram', site_ig: 'Site + Instagram', google_ig: 'Google + Instagram', todos: 'Site + Google + Instagram' };
const PAG = { entrega: 'após a entrega', avista: 'à vista', pix2: 'Pix em 2x', cartao: 'no cartão' };
const nomePag = p => PAG[p] || p || 'após a entrega';
const parcelasPix = p => (p === 'pix2' ? 2 : Math.min(24, Number(String(p || '').match(/^Pix em (\d+)x$/)?.[1]) || 1));
const nomeP = p => p.client || p.name || 'Cliente';
const etapasDe = etapasDoServico;
const feita = (p, k) => !!p.steps?.[k]?.done;
const faltaDe = p => etapasDe(p).find(e => !feita(p, e[0]));
const nomeEt = k => ETAPAS.find(e => e[0] === k)?.[1] || k;
const vencDe = t => String(t.dataVencimento || t.vencimento || t.dataCompetencia || t.data || '').slice(0, 10);
const aberto = t => !t.pago && !t.dataPagamento;
const parte = t => String(t.clienteFornecedor || t.cliente || '').trim();
const ehComissao = t => !!(t.isComissaoAutomatica || t.origemComissaoVendaId);

// ---------- leitura de pedacos ----------
export function lerValor(s) {
  const m = String(s).match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?(\s*mil\b)?/i);
  if (!m) return null;
  let v = Number(m[1].replace(/\./g, '') + '.' + (m[2] || '0'));
  if (m[3]) v *= 1000;
  return v > 0 && v < 1e7 ? v : null;
}
const NUM = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, meia: 0.5 };
export function lerDuracao(b) {
  const n = '(\\d+(?:[.,]\\d+)?|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|meia)';
  const v = x => NUM[x] ?? Number(String(x).replace(',', '.'));
  let m = b.match(/\b(\d{1,2})\s*(?:h|:)\s*(\d{2})\b/);
  if (m) return { min: +m[1] * 60 + +m[2], m };
  m = b.match(new RegExp('\\b' + n + '\\s*(?:h|hr|hrs|hora|horas)\\b(?:\\s*e\\s*(meia|\\d{1,2})(?:\\s*(?:min|minuto|minutos))?)?'));
  if (m) return { min: Math.round(v(m[1]) * 60 + (m[2] === 'meia' ? 30 : Number(m[2]) || 0)), m };
  m = b.match(new RegExp('\\b' + n + '\\s*(?:min|minuto|minutos)\\b'));
  return m ? { min: Math.round(v(m[1])), m } : null;
}
const MESN = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// "pagamento dia 2 de fevereiro", "paga dia 10", "vence 15/01": devolve { data, i, n } (posicao no texto) ou null
export function lerVence(b, hoje) {
  const m = b.match(new RegExp('\\b(?:(?:o )?(?:prazo|data|dia) (?:de |do |para (?:o )?)?pagamento|pagamento|pagar|paga|vencimento|vencendo|vence)(?: (?:e|vai ser|sera|fica|ficou|para|pra|no|na|em|ate|so|o|a|ele|ela|me))*? (?:(?:o )?dia (\\d{1,2})(?!\\d)(?:\\/(\\d{1,2})| (?:de |do mes de )?(' + MESN.join('|') + '))?|(\\d{1,2})\\/(\\d{1,2})(?!\\d)|(\\d{1,2}) de (' + MESN.join('|') + '))(?! ?(?:x|vezes|dias?|parcelas?)\\b)'));
  if (!m) return null;
  const dia = +(m[1] || m[4] || m[6]), nm = m[3] || m[7], mes = nm ? MESN.indexOf(nm) + 1 : +(m[2] || m[5] || 0);
  if (!(dia >= 1 && dia <= 31) || mes > 12) return null;
  const p2 = x => String(x).padStart(2, '0'), ano = +hoje.slice(0, 4);
  let d = mes ? `${ano}-${p2(mes)}-${p2(dia)}` : hoje.slice(0, 8) + p2(dia);
  if (d < hoje) d = mes ? `${ano + 1}-${p2(mes)}-${p2(dia)}` : maisMes(d, 1);
  return { data: d, i: m.index, n: m[0].length };
}
export function lerData(b, hoje) {
  if (/\bontem\b/.test(b)) return maisDias(hoje, -1);
  if (/\bamanha\b/.test(b)) return maisDias(hoje, 1);
  let m = b.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m) { const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : +hoje.slice(0, 4), d = `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`; return +m[2] <= 12 && +m[1] <= 31 ? d : ''; }
  m = b.match(/\bdia (\d{1,2})\b/);
  if (m && +m[1] >= 1 && +m[1] <= 31) { const d = hoje.slice(0, 8) + String(m[1]).padStart(2, '0'); return d < hoje ? maisMes(d, 1) : d; }
  return '';
}
const LIXO = new Set('o a os as do da de dos das no na em com para pra por e ja me eu foi cliente dr dra doutor doutora advocacia advogado advogada'.split(' '));
const tokens = s => norm(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(x => x && !LIXO.has(x));
// 3 = nome igual, 2 = todas as palavras, 0 = nao bate
export function bate(busca, nome) {
  const a = tokens(busca), b = tokens(nome);
  if (!a.length || !b.length) return 0;
  if (a.join(' ') === b.join(' ')) return 3;
  return a.every(x => b.includes(x)) ? 2 : 0;
}
function acha(busca, lista, nome) {
  const l = lista.map(x => [bate(busca, nome(x)), x]).filter(x => x[0]), m = Math.max(0, ...l.map(x => x[0]));
  return l.filter(x => x[0] === m).map(x => x[1]);
}
export function achaVend(nome, vends) {
  const k = norm(nome).replace(/^(o|a|do|da) /, '');
  if (!k) return null;
  if (/^(eu|ele|eliel|eu mesmo|minha|sem vendedor|ninguem)$/.test(k)) return 'Eliel';
  const igual = vends.find(v => norm(v) === k); if (igual) return igual;
  const l = vends.filter(v => norm(v).split(' ')[0] === k.split(' ')[0]);
  return l.length === 1 ? l[0] : null;
}

// ---------- entender a frase por regra ----------
const ETAPA_RX = [
  ['noar', /\bsite (?:ja )?(?:(?:ta|esta|foi|entrou|subiu)(?: (?:pro|para o|no))? ar|no ar|publicado)\b|\b(?:coloquei|botei|subi) o site(?: d[oa])?\b(?=.*\bno ar\b)|\bno ar\b/],
  ['aprovacao', /\b(?:aprovou|aprovado|aprovada)(?: (?:o|a|tudo))?(?: (?:site|versao|reformulacao))?\b/],
  ['reformulacao', /\b(?:reformulacao|ajustes|alteracoes)(?: do site)? (?:pronta|prontos|prontas|feita|feitas|feitos|terminada|ok)\b|\b(?:terminei|fiz|finalizei) (?:a reformulacao|os ajustes|as alteracoes)(?: do site)?\b/],
  ['site1', /\b(?:primeira|1a|1ª) versao(?: do site)?(?: (?:pronta|enviada|feita|ok))?\b|\bsite pronto\b|\b(?:terminei|fiz|mandei|enviei|montei) o site\b/],
  ['google', /\bgoogle (?:pronto|feito|finalizado|atualizado|ok)\b|\b(?:terminei|fiz|finalizei|atualizei) o (?:perfil do )?google\b/],
  ['instagram', /\binsta(?:gram)? (?:ja )?(?:(?:ta|esta|foi) )?(?:pronto|feito|finalizado|atualizado|entregue|ok)\b|\b(?:terminei|fiz|finalizei|atualizei|entreguei) o (?:perfil do )?insta(?:gram)?\b/],
  ['contrato', /\b(?:assinou(?: o contrato)?|contrato (?:assinado|ok|feito|fechado))\b/],
  ['formulario', /\b(?:mandou|enviou|preencheu|respondeu|devolveu) o formulario\b|\bformulario (?:preenchido|recebido|respondido|ok|feito)\b/],
  ['reuniao', /\breuniao (?:feita|ok|realizada|concluida)\b|\b(?:fiz|fizemos|tive|terminei) a? ?reuniao\b/],
  ['entrega', /\b(?:entreguei(?: (?:o|a))?(?: (?:site|projeto|trabalho))?|(?:site |projeto )?entregue|projeto finalizado|finalizei o projeto)\b/],
];
const limpaNome = s => String(s || '').replace(/[,;:.!]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:(?:o|a|os|as|do|da|de|dos|das|no|na|com|para|pra|pro|pelo|pela|cliente|e|é|já|ja)\s+)+/i, '').replace(/\s+(?:o|a|do|da|de|no|na|com|para|pra|pro|já|ja|e|hoje|ontem|cliente|site)$/i, '').trim();

export function regra(texto, { vends = [], hoje, venda }) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, ''), b = base(t);
  if (!t) return null;
  if (/^(?:ajuda|comandos|menu|o que (?:voce|vc) (?:faz|entende)\??)$/.test(b)) return [{ tipo: 'ajuda' }];
  if (/^(?:nao[, ]*)?(?:cancela|cancelar|cancele|desfaz|desfazer|desfaca|apaga|apagar)(?: (?:isso|esse|essa|o ultimo|a ultima|ultimo|o lancamento|esse lancamento|o ultimo lancamento))?$/.test(b)) return [{ tipo: 'cancela' }];
  // link do formulario do cliente: "formulario do Silva", "manda o link do formulario da Costa"
  { const x = b.match(/^(?:(?:me )?(?:manda|mande|envia|gera|gere|cria|crie|quero|pega)(?: ai)? )?(?:o )?(?:link (?:do |de |d[oa] )?)?formulario (?:d[oae]|para o|para a|para|pra|pro) (.+?)$/); if (x && !/\b(?:preenchido|recebido|respondido|ok|feito|chegou|mandou|enviou)$/.test(b) && !/\?$/.test(t)) return [{ tipo: 'formulario', cliente: limpaNome(t.slice(t.length - x[1].length)) }]; }
  // tarefa do dono para o plano do dia: "tarefa: ligar para o contador", "tarefa amanha: ..."
  { const x = t.match(/^(?:nova |anota(?:r)? )?tarefas?(?:\s+p([1-4]))?(?:\s+(?:de |para |pra )?(hoje|amanh[ãa]))?(?:\s+p([1-4]))?\s*[:\-–]\s*(.{2,})$/i); if (x) return [{ tipo: 'tarefa', texto: x[4].trim(), nivel: Number(x[1] || x[3] || 2), quando: /^amanh/i.test(x[2] || '') ? 'amanha' : 'hoje' }]; }
  // data combinada de pagamento de um projeto que ja existe: "pagamento da Raquel dia 2 de fevereiro", "Raquel vai pagar dia 10"
  if (!/\b(?:fechou|fechei|fechamos|fecho|vendi|vendeu|pagou|paguei|recebi)\b/.test(b) && !/\?$/.test(t)) {
    let x = b.match(/^(?:o |a )?(?:prazo de |data de |dia de )?(?:pagamento|vencimento) d[aeo]s? (?:cliente )?(.+?) ((?:e |vai ser |sera |fica |ficou |para |pra |no |em |ate |so |o )*(?:dia )?\d.*)$/), nome = x && x[1], resto = x && x[2];
    if (!x) { x = b.match(/^(?:o |a |cliente )?(.+?) (?:vai (?:me )?pagar|paga|so paga|so vai pagar|vai acertar)( .*\d.*)$/); nome = x && x[1]; resto = x && x[2]; }
    const v = x && lerVence('pagamento ' + resto.trim(), hoje);
    if (v && tokens(limpaNome(nome)).length && tokens(limpaNome(nome)).length <= 6) return [{ tipo: 'vencimento', cliente: limpaNome(nome), data: v.data }];
  }
  // cliente pediu para esperar: "Gabriel pediu para esperar ate dia 5, esta viajando"
  { const x = b.match(/^(?:o |a |cliente )?(.+?) (?:pediu|falou|disse|quer)(?: (?:pra|para))?(?: (?:eu|a gente))? (?:esperar|aguardar)(?: (?:ate|ate o|ate a))?(?: (?:o )?dia)?(?: (\d{1,2})(?:\/(\d{1,2}))?)?(?:\s*[,:;\-]\s*| (?:porque|pois|que) )?(.*)$/); if (x && !/\?$/.test(t)) return [{ tipo: 'espera', cliente: limpaNome(x[1]), dia: x[2] ? Number(x[2]) : 0, mes: x[3] ? Number(x[3]) : 0, motivo: x[4] ? ((t.match(/(?:[,:;]| - | porque | pois )\s*([^,:;]{2,})$/i) || [])[1] || x[4]).trim().replace(/[.!]+$/, '') : '' }]; }
  // cliente pediu ajustes no site: a reformulacao volta para a lista de fazer
  { const x = b.match(/^(?:o |a |cliente )?(.+?) (?:pediu|quer|solicitou|mandou|passou)(?: (?:uns|umas|alguns|algumas|os|as|mais))? (?:ajustes?|alteracao|alteracoes|mudancas?|correcao|correcoes)(?: (?:no|do) site)?$/); if (x && !/\?$/.test(t)) return [{ tipo: 'ajuste', cliente: limpaNome(x[1]) }]; }
  if (/^(?:(?:o que|oque|qual|quais|me fala|mostra|manda|lista)(?: (?:eu|que|e|a|o|as|os|tenho|tem|faco|minha|minhas|meu))* ?)?(?:(?:pra |para |de )?fazer hoje|faco hoje|tarefas?(?: de hoje| do dia)?|lista de hoje|cronograma|o que (?:tenho|tem) (?:pra|para) (?:fazer )?hoje)\??$/.test(b)) return [{ tipo: 'pergunta', q: 'hoje' }];
  const negado = /\bnao\b/.test(b);
  // perguntas
  if (/^(?:o que|oque|quem|quais|qual|tem|quantos|me fala|mostra|lista|projetos?|clientes?)?.{0,30}\batrasad[oa]s?\??$/.test(b)) return [{ tipo: 'pergunta', q: 'atrasados' }];
  if (/^(?:quem|quanto|o que|oque|quais|mostra|lista|me fala)?.{0,25}\b(?:me deve|me devem|ta devendo|esta devendo|estao devendo|falta (?:me )?(?:pagar|receber)|tenho (?:a|para|pra) receber|a receber|devendo)\b.{0,12}\??$/.test(b) && !/\bcomiss|vendedor/.test(b)) return [{ tipo: 'pergunta', q: 'receber' }];
  if (/^(?:quem|quanto|o que|oque|quais|mostra|lista|me fala|contas?)\b.{0,25}\b(?:tenho (?:que|de|para|pra|a) pagar|devo|a pagar|pagar hoje)\b.{0,25}\??$/.test(b)) return [{ tipo: 'pergunta', q: 'pagar' }];
  if (/^(?:resumo|resumo do dia|como (?:ta|esta|estao) (?:tudo|as coisas)|o que (?:tenho|tem) (?:pra|para) hoje)\??$/.test(b)) return [{ tipo: 'pergunta', q: 'resumo' }];
  { const x = b.match(/^(?:(?:me )?(?:manda|mande|envia|gera|faz|quero)(?: ai)? )?(?:o |um )?(relatorio|fechamento|pdf)(?: (?:d[oae] |em |de )?(dia|hoje|noite|manha|agora|mes|pdf|completo|financeiro|projetos?))?$/); if (x) return [{ tipo: 'pergunta', q: x[1] === 'fechamento' || /^(?:dia|hoje|noite)$/.test(x[2] || '') ? 'pdf_noite' : 'pdf_manha' }]; }
  if (/^(?:bom dia|resumo da manha)$/.test(b)) return [{ tipo: 'pergunta', q: 'manha' }];
  let m = b.match(/^(?:como (?:ta|esta|vai|anda)|status d[oa]|situacao d[oa]|em que etapa (?:ta|esta)|qual (?:a )?etapa d[oa]) (.+?)\??$/);
  if (m) return [{ tipo: 'pergunta', q: 'cliente', cliente: limpaNome(t.slice(b.indexOf(m[1]), b.indexOf(m[1]) + m[1].length)) }];
  if (/\?$/.test(t) || negado) return null;
  const corta = (g) => { const i = b.indexOf(g); return t.slice(i, i + g.length); };
  const quando = lerData(b, hoje), semQuando = s => s.replace(/\b(?:hoje|ontem)\b/gi, ' ').replace(/\s+/g, ' ').trim();

  // tempo: "trabalhei 2 horas no Silva, site"
  if (/\b(?:trabalhei|gastei|fiquei|fiz)\b/.test(b) || /^\d+\s*(?:h|hora|min)/.test(b)) {
    const d = lerDuracao(b);
    if (d && d.min > 0 && d.min <= 1440 && !/r\$|reais/.test(b)) {
      let r = (t.slice(0, d.m.index) + ' | ' + t.slice(d.m.index + d.m[0].length)), rb = base(r), et = '';
      for (const [k, rx] of [['reformulacao', /\b(?:n[oa]s? |em |de |com )?(?:reformulacao|ajustes?|alteracoes)\b/], ['google', /\b(?:no |do |em |de )?(?:perfil do )?google\b/], ['instagram', /\b(?:no |do |em |de )?(?:perfil do )?insta(?:gram)?\b/], ['reuniao', /\b(?:em |na |de |com )?(?:uma )?reuniao\b/], ['noar', /\b(?:publicando|colocando no ar|no ar)\b/], ['entrega', /\b(?:na |em )?entrega\b/], ['site1', /\b(?:no |do |fazendo o |montando o )?site\b/]]) { const x = rb.match(rx); if (x) { if (!et) et = k; r = r.slice(0, x.index) + ' | ' + r.slice(x.index + x[0].length); rb = base(r); } }
      const nome = r.replace(/\b(?:trabalhei|gastei|fiquei|fiz|hoje|ontem|trabalhando)\b/gi, ' | ').split(/[|,]/).map(limpaNome).filter(x => tokens(x).length)[0] || '';
      return [{ tipo: 'tempo', cliente: nome, etapa: et, minutos: d.min, data: /\bontem\b/.test(b) ? quando : hoje }];
    }
  }
  // venda
  if (/\b(?:fechou|fechei|fechamos|fecho|vendi|vendeu)\b/.test(b) && venda) {
    const vc = lerVence(b, hoje), o = venda(vc ? t.slice(0, vc.i) + ' , ' + t.slice(vc.i + vc.n) : t);
    if (/^(?:fechei|vendi|fechamos)\b/i.test(o.client || '')) o.client = o.client.replace(/^(?:fechei|vendi|fechamos)\s*(?:com|para|pra|pro)?\s*(?:(?:o|a)\s+)?/i, '');
    if (!o.seller && /\b(?:eu (?:que |mesmo )?(?:vendi|fechei)|venda minha|minha venda|sem vendedor)\b/.test(b)) { o.seller = 'Eliel'; o.client = limpaNome(String(o.client || '').replace(/\b(?:eu (?:que |mesmo )?(?:vendi|fechei)|venda minha|minha venda|sem vendedor)\b/i, ' ')); }
    if (o.client && tokens(o.client).length <= 6 && !/\d/.test(o.client)) return [{ tipo: 'venda', cliente: o.client, valor: o.value || null, vendedor: o.seller || '', servico: o.service || '', pagamento: o.payment || '', prazo: o.prazo || null, comissao: o.commissionPct ?? null, telefone: o.phone || '', vence: vc ? vc.data : '' }];
    return null;
  }
  // paguei o vendedor
  m = b.match(/^(?:ja )?(?:paguei|fiz o pix d?|pix) (?:a comissao )?(?:para |pra |pro )?(?:(?:o|a|ao|do|da) )?([a-z]+(?: pedro)?)(?: (?:(?:a comissao )?(?:d[oa]|pel[oa]|referente a?o?|n[oa]) )(?:cliente )?(.+?)| (tudo|todas?|todos))?(?: (?:hoje|ontem))?$/);
  if (m) {
    const v = achaVend(m[1], vends);
    if (v && v !== 'Eliel' && !/\d/.test(m[2] || '')) return [{ tipo: 'paguei_vendedor', vendedor: v, cliente: m[2] ? limpaNome(semQuando(corta(m[2]))) : '', tudo: !!m[3], data: /\bontem\b/.test(b) ? quando : hoje }];
  }
  // despesa
  m = b.match(/^(?:gastei|gasto|despesa|paguei|comprei|gastamos)\b[:,]?\s*(.+)$/);
  if (m) {
    const s0 = t.slice(t.length - m[1].length), v = lerValor(s0), nums = (s0.match(/\d+/g) || []).length;
    if (v && !/\d\s*x\b|parcel|\bdia \d|\//.test(m[1]) && nums <= (/,\d/.test(s0) || /\d\.\d{3}/.test(s0) ? 2 : 1)) {
      const nome = limpaNome(semQuando(s0.replace(/(?:r\$\s*)?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?(?:\s*mil\b)?(?:\s*reais)?/i, ' ')).replace(/^(?:por|de|com|no|na|em|uma?|uns|umas)\s+/i, '').replace(/\s+por$/i, ''));
      if (nome && !(achaVend(nome, vends) && achaVend(nome, vends) !== 'Eliel')) return [{ tipo: 'despesa', nome: cap(nome), valor: v, data: /\bontem\b/.test(b) ? quando : hoje, pago: true }];
      if (!nome) return [{ tipo: 'despesa', nome: '', valor: v, data: hoje, pago: true }];
    }
    return null;
  }
  // cliente pagou / recebi do cliente
  m = b.match(/^(.+?) (?:ja )?(?:me )?(?:pagou|quitou|acertou|fez o pix)\b(.*)$/) || (m = b.match(/^(?:recebi|entrou)()(.*)$/));
  if (m) {
    let r = m[1] ? '' : m[2], extra = m[1] ? m[2] : '';
    const v = lerValor(m[1] ? extra : r);
    const resto = extra.replace(/(?:r\$\s*)?\d[\d.,]*(?:\s*reais)?/, ' ').replace(/\b(?:hoje|ontem|tudo|no|na|em|o|a|pix|cartao|dinheiro|site|google|instagram|insta|projeto|valor|total|e|parcela|primeira|segunda|1a|2a|avista|vista)\b/g, ' ').trim();
    if (!m[1] && v && r.includes(',')) { const [q1, ...q2] = t.slice(t.length - r.length).replace(/(?:r\$\s*)?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?(?:\s*reais)?/i, ' ').split(','); const c = limpaNome(semQuando(q1)), o = limpaNome(semQuando(q2.join(' '))); if (c && o) return [{ tipo: 'recebimento', cliente: c, nome: o, valor: v, data: /\bontem\b/.test(b) ? quando : hoje }]; }
    const nome = m[1] ? limpaNome(corta(m[1])) : limpaNome(semQuando(t.slice(t.length - r.length).replace(/(?:r\$\s*)?\d[\d.,]*(?:\s*reais)?/i, ' ')));
    if (nome && !resto && !/\d/.test(nome) && !/\b(?:e|aprovou|fechou)\b/.test(norm(nome))) return [{ tipo: 'cliente_pagou', cliente: nome, valor: v, data: /\bontem\b/.test(b) ? quando : hoje, novo: !m[1] }];
    return null;
  }
  // prazo: "prazo do Silva para 10/01"
  m = b.match(/\bprazo\b/);
  if (m && quando) { const dp = quando < hoje && !/\/\d{2,4}\b.*\/|\/\d{1,2}\/\d/.test(b) ? maisMes(quando, 12) : quando, nome = limpaNome(t.replace(/\b(?:mud[ae]r?|novo|muda|passa|troca)\b/gi, ' ').replace(/\bprazo\b/i, ' ').replace(/\b(?:para |pra |até |ate )?(?:o )?(?:dia )?\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?)?\b|\bamanh[ãa]\b/gi, ' ')); if (nome) return [{ tipo: 'prazo', cliente: nome, data: dp }]; }
  m = b.match(/^(pausa|pausar|pausei|retoma|retomar|voltou|despausa)\s+(.+)$/);
  if (m) return [{ tipo: 'pausa', cliente: limpaNome(corta(m[2])), pausar: /^paus/.test(m[1]) }];
  // etapa
  m = b.match(/^(?:o )?site d[oa] (.+?) (?:ta |esta |ficou )?pronto$/);
  if (m) return [{ tipo: 'etapa', cliente: limpaNome(corta(m[1])), etapa: 'site1' }];
  for (const [k, rx] of ETAPA_RX) {
    const x = b.match(rx); if (!x) continue;
    let r = t.slice(0, x.index) + ' ' + t.slice(x.index + x[0].length);
    if (k === 'noar') r = r.replace(/\bno ar\b/i, ' ');
    const nome = limpaNome(limpaNome(semQuando(r)).replace(/^(?:site|google|instagram|insta|projeto|perfil)\s+d[oa]\s+/i, '')), rb = base(nome);
    if (ETAPA_RX.some(e => e[0] !== k && e[1].test(rb)) || /\d/.test(nome) || tokens(nome).length > 6) return null;
    return [{ tipo: 'etapa', cliente: nome, etapa: k }];
  }
  return null;
}

// A regra respondeu, mas sem firmeza? 'lixo' = o nome do cliente veio com palavra solta da frase; 'duvida' = falta algo que a frase parece dizer.
const SOLTA = /^(?:entao|ai|la|aqui|que|fechei|fechou|fechamos|vendi|vendeu|pagou|paguei|aprovou|mandei|fiquei|gastei|umas?|uns|quase|tipo|agora|hoje|ontem|amanha|mexendo|fazendo|trabalhando|comigo|gente|cara|mais|menos|meio|meia|acho|ele|ela|meu|minha|mesmo|tava|estava|ta|esta|site|valor|reais|dias|prazo|final|tudo|perfil|google|instagram|insta)$/;
export function firmeza(acoes, texto, { db, tx, vends }) {
  const b = base(texto), conhece = c => db.projects.some(p => bate(c, nomeP(p))) || tx.some(t => bate(c, parte(t)));
  let r = '';
  for (const a of acoes || []) {
    if (a.cliente && norm(a.cliente).replace(/[^a-z0-9 ]/g, ' ').split(' ').some(x => SOLTA.test(x)) && !conhece(a.cliente)) return 'lixo';
    if (a.tipo === 'venda' && (!a.valor || (!a.vendedor && (/\b(?:vendi|vendeu|vendedora?|eu mesmo)\b/.test(b) || vends.some(v => b.includes(norm(v).split(' ')[0])))))) r = 'duvida';
    if (['tempo', 'etapa', 'prazo', 'pausa', 'cliente_pagou', 'ajuste', 'espera', 'vencimento'].includes(a.tipo) && !(a.cliente && conhece(a.cliente))) r = 'duvida';
  }
  return r;
}

// ---------- o que veio da inteligencia artificial: so passa o que tem formato certo ----------
const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export function valida(a, hoje) {
  if (!a || typeof a !== 'object') return null;
  const v = Number(a.valor), valor = Number.isFinite(v) && v > 0 && v < 1e7 ? c2(v) : null, data = ok(a.data) && a.data >= maisDias(hoje, -400) && a.data <= maisDias(hoje, 400) ? a.data : hoje, cliente = txt(a.cliente, 120);
  const et = ETAPAS.some(e => e[0] === a.etapa) ? a.etapa : '';
  switch (a.tipo) {
    case 'venda': return { tipo: 'venda', cliente, valor, vendedor: txt(a.vendedor, 60), servico: SERV[a.servico] ? a.servico : '', pagamento: PAG[a.pagamento] || /^Pix em \d{1,2}x$/.test(a.pagamento || '') ? a.pagamento : '', prazo: Number(a.prazo) > 0 && Number(a.prazo) < 366 ? Math.round(a.prazo) : null, comissao: a.comissao != null && a.comissao !== '' && Number(a.comissao) >= 0 && Number(a.comissao) <= 100 ? Number(a.comissao) : null, telefone: txt(a.telefone, 30), vence: /^\d{4}-\d\d-\d\d$/.test(a.vence || '') && a.vence >= hoje && a.vence <= maisDias(hoje, 400) ? a.vence : '' };
    case 'cliente_pagou': return { tipo: a.tipo, cliente, valor, data };
    case 'paguei_vendedor': return { tipo: a.tipo, vendedor: txt(a.vendedor, 60), cliente, tudo: a.tudo === true, data };
    case 'despesa': return { tipo: a.tipo, nome: cap(txt(a.nome, 80)), valor, data, pago: a.pago !== false, categoria: txt(a.categoria, 60) };
    case 'recebimento': return { tipo: a.tipo, cliente, nome: txt(a.nome, 80), valor, data };
    case 'tempo': { const m = Math.round(Number(a.minutos)); return m > 0 && m <= 1440 ? { tipo: a.tipo, cliente, etapa: et, minutos: m, data } : null; }
    case 'etapa': return et ? { tipo: a.tipo, cliente, etapa: et } : null;
    case 'prazo': return ok(a.data) ? { tipo: a.tipo, cliente, data } : null;
    case 'pausa': return { tipo: a.tipo, cliente, pausar: a.pausar !== false };
    case 'ajuste': return { tipo: a.tipo, cliente };
    case 'vencimento': return cliente && /^\d{4}-\d\d-\d\d$/.test(a.data || '') && a.data >= hoje && a.data <= maisDias(hoje, 400) ? { tipo: a.tipo, cliente, data: a.data } : null;
    case 'espera': return { tipo: a.tipo, cliente, dia: Number(a.dia) >= 1 && Number(a.dia) <= 31 ? Number(a.dia) : 0, mes: Number(a.mes) >= 1 && Number(a.mes) <= 12 ? Number(a.mes) : 0, motivo: txt(a.motivo, 160) || '' };
    case 'reuniao': { const com = txt(a.com || a.cliente || a.titulo, 80), dOk = /^\d{4}-\d\d-\d\d$/.test(a.data || '') && a.data >= hoje && a.data <= maisDias(hoje, 400); const hm = String(a.hora || '').match(/^(\d{1,2})[:h](\d{2})?$/), hora = hm && +hm[1] < 24 && +(hm[2] || 0) < 60 ? String(hm[1]).padStart(2, '0') + ':' + (hm[2] || '00') : ''; return com ? { tipo: a.tipo, com, data: dOk ? a.data : '', hora, dur: Math.min(600, Math.max(15, Number(a.dur) || 60)) } : null; }
    case 'tarefa': return txt(a.texto, 200) ? { tipo: a.tipo, texto: txt(a.texto, 200), nivel: [1, 2, 3, 4].includes(Number(a.nivel)) ? Number(a.nivel) : 2, quando: a.quando === 'amanha' ? 'amanha' : 'hoje' } : null;
    case 'pergunta': return ['atrasados', 'receber', 'pagar', 'resumo', 'hoje', 'cliente', 'pdf_manha', 'pdf_noite'].includes(a.q) ? { tipo: a.tipo, q: a.q, cliente } : null;
    case 'cancela': case 'ajuda': return { tipo: a.tipo };
    default: return null;
  }
}

export const AJUDA = 'Escreva do seu jeito. Exemplos:\n• Silva fechou site 499, vendedor Guilherme, prazo 10 dias\n• Silva aprovou o site\n• Silva pagou\n• Pagamento do Silva dia 10 de fevereiro\n• Paguei o Guilherme do Silva\n• Gastei 150 de internet\n• Trabalhei 2 horas no Silva, site\n• Prazo do Silva para 10/01\n• Formulário do Silva (manda o link)\n• Fazer hoje (a lista do dia)\n• Tarefa p1: ligar para o contador (p1 a p4, hoje ou amanhã)\n• Silva pediu ajustes\n• Silva pediu para esperar até dia 5, está viajando\n• O que está atrasado?\n• Quem me deve?\n• O que tenho que pagar?\n• Relatório (manda o PDF)\n• Cancela';

// A lista do dia, em texto, para o grupo.
export function textoHoje(F, hoje) {
  const n = F.atrasado.length + F.hoje.length, l = [...F.atrasado, ...F.hoje], nomes = x => x.slice(0, 4).map(y => y.cliente).filter((v, i, a) => a.indexOf(v) === i).join(', ') + (x.length > 4 ? ' e mais ' + (x.length - 4) : '');
  return [`*${n ? (n === 1 ? 'Hoje é 1 tarefa' : `Hoje são ${n} tarefas`) : 'Hoje não tem tarefa sua'}*` + (F.atrasado.length ? ` · ${F.atrasado.length} ${F.atrasado.length === 1 ? 'atrasada' : 'atrasadas'}` : '') + (n ? `\n${nomes(l)}` : ''),
    F.espera.length ? `Esperando o cliente: ${nomes(F.espera)}` : '', 'Abra para ver o passo a passo e marcar o que fez:', '{{plano}}'].filter(Boolean).join('\n');
}

// ---------- executar ----------
// s = { db, tx, vendsFin, vends (do painel), comissoes (abertas no painel), estado, hoje, agora, id }
export function executar(acoes, s) {
  const out = { linhas: [], pagar: [], desfazerPag: [], undo: { tx: [], proj: [], logs: [], pag: [], rot: [] }, mudouTx: false, mudouDb: false, mudouVend: false, pend: null };
  const { db, tx, hoje, agora, estado } = s;
  const txById = id => tx.find(t => t.id === id);
  const guardaTx = (id, antes) => { if (!out.undo.tx.some(x => x[0] === id)) out.undo.tx.push([id, antes ? JSON.parse(JSON.stringify(antes)) : null]); out.mudouTx = true; };
  const guardaP = (id, antes) => { if (!out.undo.proj.some(x => x[0] === id)) out.undo.proj.push([id, antes ? JSON.parse(JSON.stringify(antes)) : null]); out.mudouDb = true; };
  const toca = p => { p.u = agora; const f = !faltaDe(p); p.status = f ? 'complete' : p.paused ? 'paused' : 'active'; };
  const ev = (msg, id) => { db.events = Array.isArray(db.events) ? db.events : []; db.events.unshift({ id: 'robo_ev_' + hash(s.id + msg + id), date: new Date(agora).toISOString(), projectId: id || '', message: msg + ' (grupo)' }); db.events = db.events.slice(0, 400); };
  const novoId = (pre, n) => `robo_${pre}_${hash(s.id + '|' + n)}`;
  const pergunta = (acao, falta, frase, opcoes) => { out.pend = { acao, falta, opcoes: opcoes || null, em: agora }; out.linhas.push(frase); };
  const lista = l => l.map((x, i) => `${i + 1}. ${x}`).join('\n');
  let n = 0;

  // Acha o projeto; com mais de um, pergunta.
  const projeto = (a, ativos = true) => {
    if (a.projId) return db.projects.find(p => p.id === a.projId) || null;
    if (!a.cliente) { pergunta(a, 'cliente', 'De qual cliente?'); return undefined; }
    let l = acha(a.cliente, db.projects, nomeP);
    if (ativos && l.length > 1) { const x = l.filter(p => faltaDe(p)); if (x.length) l = x; }
    if (l.length > 1) { pergunta(a, 'projId', `Tem ${l.length} com esse nome. Qual?\n` + lista(l.map(p => `${nomeP(p)} · ${real(p.value)} · ${faltaDe(p)?.[1] || 'finalizado'}`)), l.slice(0, 9).map(p => ({ v: p.id, r: nomeP(p) }))); return undefined; }
    return l[0] || null;
  };
  const semProjeto = a => { const l = db.projects.filter(p => faltaDe(p)).slice(-6).map(nomeP); out.linhas.push(`Não achei o cliente "${a.cliente}" em Projetos.` + (l.length ? ` Abertos: ${l.join(', ')}.` : ' Ainda não tem projeto aberto.')); };

  const FAZ = {
    ajuda: () => out.linhas.push(AJUDA),
    venda(a) {
      if (!a.cliente) { const lido = a.nomeLido; delete a.nomeLido; return pergunta(a, 'cliente', lido ? `Entendi o nome do cliente como "${lido}", e isso não parece um nome. Qual é o nome do cliente?` : 'Qual o nome do cliente que fechou?'); }
      if (!a.valor) return pergunta(a, 'valor', `${cap(a.cliente)}: qual o valor?`);
      if (!a.vendedor) return pergunta(a, 'vendedor', `${cap(a.cliente)}, ${real(a.valor)}: quem vendeu? Se foi você, escreva "eu".`);
      const vend = achaVend(a.vendedor, s.vends);
      if (!vend) { return pergunta({ ...a, vendedor: '' }, 'vendedor', `Não achei o vendedor "${a.vendedor}" no painel. Os que existem: ${s.vends.join(', ') || 'nenhum'}. Quem vendeu?`); }
      const nome = cap(a.cliente);
      const ja = db.projects.find(p => bate(nome, nomeP(p)) === 3 && faltaDe(p));
      if (ja && !a.confirmado) return pergunta(a, 'confirmado', `Já existe um projeto aberto de ${nomeP(ja)} (${real(ja.value)}). É outra venda? Responda sim ou não.`);
      const servico = a.servico || 'site', pag = a.pagamento || 'entrega', prazo = a.prazo || 10, due = maisDias(hoje, prazo);
      const taxa = vend === 'Eliel' ? 0 : a.comissao ?? 50, id = novoId('p', n), valor = c2(a.valor);
      if (!db.projects.some(p => p.id === id)) {
        const p = { id, name: nome, type: 'Adaptação de modelo', targetRate: 50, costs: 0, estimate: 15, next: '', pages: [], adjustments: [], publish: {}, phases: [], created: new Date(agora).toISOString(), steps: {}, client: nome, phone: a.telefone || '', service: servico, value: valor, seller: vend, commissionPct: taxa, payment: pag, ramo: /advoc|advog|\bdra?\b|juridic/.test(norm(nome)) ? 'advocacia' : /contab|contad/.test(norm(nome)) ? 'contabilidade' : '', start: hoje, due, description: '', origem: 'grupo' };
        if (!p.ramo) delete p.ramo;
        if (a.vence) p.payDate = a.vence;
        if (a.prazo) p.prazo = prazo;
        if (pag === 'cartao' && a.cartaoX) p.cardX = a.cartaoX;
        guardaP(id, null); toca(p); db.projects.push(p); ev('Projeto aberto', id);
      }
      let vf = null;
      if (taxa) {
        vf = s.vendsFin.find(v => norm(v.nome) === norm(vend)) || s.vendsFin.find(v => norm(v.nome).split(' ')[0] === norm(vend).split(' ')[0]);
        if (!vf) { vf = { id: 'robo_v_' + norm(vend).replace(/\W+/g, '_'), nome: vend, taxaComissao: taxa, custoMensal: 0 }; s.vendsFin.push(vf); out.mudouVend = true; }
      }
      const q = parcelasPix(pag), grupo = q > 1 ? 'parcel_' + id : '', vs = divide(valor, q), cs = divide(c2(valor * taxa / 100), q);
      for (let i = 0; i < q; i++) {
        const tid = novoId('t', n + '.' + i); if (txById(tid)) continue;
        const venc = a.vence ? maisMes(a.vence, i) : q > 1 ? maisMes(hoje, i) : pag === 'avista' || pag === 'cartao' ? hoje : due;
        const e = { id: tid, projetoId: id, origemRobo: true, dataCompetencia: hoje, dataVencimento: venc, dataPagamento: '', data: hoje, tipo: 'Entrada', clienteFornecedor: nome, nomeDespesa: '', servicoProduto: SERV[servico], categoriaFinanceira: 'Receita de serviços', subcategoriaFinanceira: '', descricao: q > 1 ? `Parcela ${i + 1}/${q} · venda parcelada` : '', projetoContrato: '', centroCusto: '', classificacaoGerencial: '', vendedorId: vf?.id || '', vendedor: vf?.nome || '', taxaComissao: vf ? taxa : 0, valorComissao: vf ? cs[i] : 0, comissaoPaga: false, valor: vs[i], pago: false, investimento: false, categoria: 'Receita de serviços', subcategoria: '' };
        if (q > 1) Object.assign(e, { parcelamentoId: grupo, parcelaNumero: i + 1, parcelasTotal: q, valorTotalVenda: valor, origemVendaParcelada: true });
        guardaTx(tid, null); tx.push(e);
        if (vf && cs[i] > 0) {
          const cid = tid.replace('robo_t_', 'robo_c_'), suf = q > 1 ? ` · Parcela ${i + 1}/${q}` : '';
          guardaTx(cid, null); tx.push({ id: cid, projetoId: id, origemRobo: true, dataCompetencia: hoje, dataVencimento: venc, dataPagamento: '', data: hoje, tipo: 'Saída', clienteFornecedor: vf.nome, nomeDespesa: vf.nome, servicoProduto: SERV[servico], categoriaFinanceira: 'Comissões de vendas', subcategoriaFinanceira: 'Comissão automática', descricao: `Comissão automática${suf} da venda para ${nome}`, projetoContrato: '', centroCusto: 'Comercial', classificacaoGerencial: 'Custo variável', vendedorId: vf.id, vendedor: vf.nome, valor: cs[i], pago: false, investimento: false, origemComissaoVendaId: tid, origemParcelamentoVendaId: grupo, comissaoParcelaNumero: i + 1, comissaoParcelasTotal: q, valorTotalVenda: valor, isComissaoAutomatica: true, categoria: 'Comissões de vendas', subcategoria: 'Comissão automática' });
        }
      }
      const supus = [!a.servico && 'serviço site', !a.pagamento && !a.vence && 'pagamento após a entrega', !a.prazo && 'prazo 10 dias'].filter(Boolean);
      out.undo.rot.push(`venda de ${nome}`);
      out.linhas.push(`*Venda lançada: ${nome}*\n${SERV[servico]} · ${real(valor)} · ${a.vence ? (q > 1 ? `${nomePag(pag)}, 1ª parcela em ${br(a.vence)}` : `pagamento em ${br(a.vence)}`) : nomePag(pag) + (pag === 'cartao' && a.cartaoX ? ` em ${a.cartaoX}x` : '')}\nEntrega até ${br(due)}\n` + (taxa ? `Vendedor ${vend} · comissão ${real(valor * taxa / 100)}, paga quando o cliente pagar` : 'Venda sua, sem comissão') + (supus.length ? `\nVocê não falou, então usei: ${supus.join(', ')}.` : ''));
    },
    etapa(a) {
      const p = projeto(a); if (p === undefined) return; if (!p) return semProjeto(a);
      if (a.etapa === 'pagamento') return FAZ.cliente_pagou({ tipo: 'cliente_pagou', cliente: nomeP(p), projId: p.id, data: hoje });
      const es = etapasDe(p); let k = a.etapa;
      if (!es.some(e => e[0] === k)) return out.linhas.push(`${nomeP(p)} não tem a etapa ${nomeEt(k)} (o serviço é ${SERV[p.service] || 'Site'}).`);
      if (feita(p, k)) return out.linhas.push(`${nomeP(p)}: ${nomeEt(k)} já estava marcada.`);
      // O que vem antes dela tambem ja aconteceu. O Google e o Instagram andam separados do site.
      const i = es.findIndex(e => e[0] === k), antes = es.slice(0, i).filter(e => !feita(p, e[0]) && !(k === 'google' && e[2] === 'site') && !(k === 'instagram' && e[2] && e[2] !== 'instagram'));
      guardaP(p.id, p); p.steps = p.steps || {};
      for (const e of [...antes, es[i]]) p.steps[e[0]] = { done: true, at: agora };
      if ([...antes.map(e => e[0]), k].includes('noar')) { p.publish = p.publish || {}; if (!p.publish.publicationDate) p.publish.publicationDate = hoje; }
      toca(p); ev(nomeEt(k) + ' concluída', p.id);
      out.undo.rot.push(`${nomeEt(k)} de ${nomeP(p)}`);
      const f = faltaDe(p);
      out.linhas.push(`*${nomeP(p)}: ${nomeEt(k)} ${/^(google|instagram|contrato|formulario|noar)$/.test(k) ? (k === 'noar' ? '✓' : 'feito') : 'feita'}*` + (antes.length ? `\nMarquei também o que vinha antes: ${antes.map(e => e[1]).join(', ')}.` : '') + (f ? `\nPróxima etapa: ${f[1]}${p.due && !feita(p, 'entrega') ? ` · entrega até ${br(p.due)}` : ''}` : '\nProjeto finalizado.'));
    },
    cliente_pagou(a) {
      let p = a.projId ? db.projects.find(x => x.id === a.projId) : null, ls;
      if (a.txId) ls = tx.filter(t => t.id === a.txId);
      else {
        if (!a.cliente) return pergunta(a, 'cliente', 'Qual cliente pagou?');
        const ent = tx.filter(t => t.tipo === 'Entrada' && aberto(t));
        if (!p) { const l = acha(a.cliente, db.projects.filter(x => !feita(x, 'pagamento')), nomeP); if (l.length > 1) { const x = projeto(a); if (!x) return; p = x; } else p = l[0] || null; }
        ls = p ? ent.filter(t => t.projetoId === p.id) : [];
        if (!ls.length) ls = acha(a.cliente, ent.filter(t => !t.projetoId || !p), parte);
        ls.sort((x, y) => vencDe(x).localeCompare(vencDe(y)));
        const nomes = [...new Set(ls.map(t => norm(parte(t))))];
        if (ls.length > 1) {
          const parcelas = nomes.length === 1 && ls.every(t => t.parcelamentoId && t.parcelamentoId === ls[0].parcelamentoId), total = c2(ls.reduce((q, t) => q + Number(t.valor || 0), 0));
          if (a.valor && Math.abs(total - a.valor) < 0.01 && nomes.length === 1) { /* pagou tudo */ }
          else if (a.valor && ls.filter(t => Math.abs(t.valor - a.valor) < 0.01).length >= 1 && (parcelas || ls.filter(t => Math.abs(t.valor - a.valor) < 0.01).length === 1)) ls = [ls.find(t => Math.abs(t.valor - a.valor) < 0.01)];
          else if (a.tudo) { /* todas */ }
          else if (parcelas && !a.valor) ls = [ls[0]];
          else return pergunta({ ...a, projId: p?.id }, 'txId', `Tem ${ls.length} valores em aberto de "${a.cliente}". Qual ele pagou?\n` + lista(ls.slice(0, 9).map(t => `${parte(t)} · ${real(t.valor)} · vence ${br(vencDe(t))}`)) + (nomes.length === 1 ? '\nOu responda: tudo' : ''), ls.slice(0, 9).map(t => ({ v: t.id, r: parte(t) })));
        }
      }
      if (!p && ls[0]?.projetoId) p = db.projects.find(x => x.id === ls[0].projetoId) || null;
      if (!p && !ls.length) {
        if (a.novo && a.valor) return pergunta({ tipo: 'recebimento', cliente: a.cliente, nome: 'Serviço', valor: a.valor, data: a.data }, 'confirmado', `Não achei nada em aberto de "${a.cliente}". Lanço ${real(a.valor)} como entrada nova? Responda sim ou não.`);
        const jaPg = acha(a.cliente, db.projects, nomeP).find(x => feita(x, 'pagamento'));
        return out.linhas.push(jaPg ? `${nomeP(jaPg)} já estava marcado como pago.` : `Não achei nada em aberto de "${a.cliente}". Se foi uma entrada nova, escreva por exemplo: recebi 200 de ${a.cliente}, manutenção.`);
      }
      const total = c2(ls.reduce((q, t) => q + Number(t.valor || 0), 0));
      if (ls.length && a.valor && Math.abs(total - a.valor) > 0.009) return out.linhas.push(`${parte(ls[0])} tem ${real(total)} em aberto e você falou ${real(a.valor)}. Não lancei. Se foi só uma parte, ajuste no Financeiro; se pagou tudo, escreva: ${parte(ls[0])} pagou`);
      const dia = a.data || hoje, nome = p ? nomeP(p) : parte(ls[0]);
      for (const t of ls) { guardaTx(t.id, t); t.pago = true; t.dataPagamento = dia; }
      const restam = p ? tx.filter(t => t.tipo === 'Entrada' && aberto(t) && t.projetoId === p.id).length : 0;
      if (p && !restam) { guardaP(p.id, p); p.steps = p.steps || {}; p.steps.pagamento = { done: true, at: Date.parse(dia + 'T15:00:00Z') || agora }; toca(p); ev('Pagamento concluído', p.id); }
      out.undo.rot.push(`pagamento de ${nome}`);
      const val = ls.length ? total : Number(p?.value) || 0;
      let com = 0, vend = '';
      for (const t of ls) for (const c of tx) if (c.origemComissaoVendaId === t.id && aberto(c)) { com += Number(c.valor) || 0; vend = c.vendedor || c.clienteFornecedor; }
      if (!ls.length && p && norm(p.seller) !== 'eliel' && p.seller) { vend = p.seller; com = c2(p.value * (p.commissionPct ?? 50) / 100); }
      out.linhas.push(`*Recebido: ${nome} · ${real(val)}*` + (dia !== hoje ? ` (em ${br(dia)})` : '') + (restam ? `\nAinda falta${restam > 1 ? 'm' : ''} ${restam} parcela${restam > 1 ? 's' : ''}.` : '') + (com > 0 ? `\nPagar ${real(com)} para ${vend} hoje. Quando pagar, escreva: paguei ${vend.split(' ')[0]} do ${nome}` : '') + (!ls.length ? '\nEsse cliente não tinha valor a receber no Financeiro, marquei só em Projetos.' : ''));
    },
    paguei_vendedor(a) {
      const v = achaVend(a.vendedor || '', s.vends);
      if (!v || v === 'Eliel') return pergunta({ ...a, vendedor: '' }, 'vendedor', 'Qual vendedor você pagou?');
      let l = s.comissoes.filter(c => norm(c.seller) === norm(v)).sort((x, y) => x.due.localeCompare(y.due));
      if (!l.length) return out.linhas.push(`${v} não tem comissão em aberto no painel.`);
      if (a.instId) l = l.filter(c => c.inst === a.instId);
      else if (a.cliente) {
        const x = acha(a.cliente, l, c => c.client);
        if (!x.length) return pergunta({ ...a, cliente: '' }, 'instId', `Não achei comissão do ${v} com o cliente "${a.cliente}". Em aberto:\n` + lista(l.slice(0, 15).map(c => `${c.client} · ${real(c.amount)}`)) + '\nResponda o número ou: tudo', l.slice(0, 15).map(c => ({ v: c.inst, r: c.client })));
        l = x.length > 1 && new Set(x.map(c => c.saleId)).size === 1 ? x.slice(0, 1) : x;
        if (l.length > 1) return pergunta({ ...a, cliente: '' }, 'instId', 'Qual delas?\n' + lista(l.slice(0, 9).map(c => `${c.client} · ${real(c.amount)} · ${br(c.due)}`)), l.slice(0, 9).map(c => ({ v: c.inst, r: c.client })));
      } else if (l.length > 1 && !a.tudo) return pergunta(a, 'instId', `${v} tem ${l.length} comissões em aberto. Qual você pagou?\n` + lista(l.slice(0, 15).map(c => `${c.client} · ${real(c.amount)}`)) + '\nResponda o número ou: tudo', l.slice(0, 15).map(c => ({ v: c.inst, r: c.client })));
      const dia = a.data || hoje; let noFin = 0;
      l.forEach((c, i) => {
        const pid = `robo_${hash(s.id + '|' + n)}_${i}`; out.pagar.push({ installmentId: c.inst, requestId: pid, paidAt: dia, amount: c.amount }); out.undo.pag.push(pid);
        // A mesma comissao no Financeiro: pela venda do grupo ou pelo nome do cliente.
        const pj = String(c.saleId).replace(/^g360_/, '');
        const fin = tx.filter(t => t.tipo === 'Saída' && aberto(t) && ehComissao(t) && norm(t.vendedor || t.clienteFornecedor).split(' ')[0] === norm(v).split(' ')[0]);
        const f = fin.find(t => t.projetoId && t.projetoId === pj && (Number(t.comissaoParcelaNumero) || 1) === (c.number || 1)) || fin.find(t => { const o = txById(t.origemComissaoVendaId); return o && bate(c.client, parte(o)) === 3 && Math.abs(t.valor - c.amount) < 0.01; });
        if (f) { noFin++; guardaTx(f.id, f); f.pago = true; f.dataPagamento = dia; const o = txById(f.origemComissaoVendaId); if (o) { guardaTx(o.id, o); o.comissaoPaga = true; if (o.pago) c.espera = false; } }
      });
      const tot = l.reduce((q, c) => q + c.amount, 0);
      out.undo.rot.push(`comissão paga para ${v}`);
      out.linhas.push(`*Comissão paga: ${v} · ${real(tot)}*\n` + (l.length > 6 ? `${l.length} clientes` : l.map(c => c.client).join(', ')) + (dia !== hoje ? ` · em ${br(dia)}` : '') + (l.some(c => c.espera) ? '\nAtenção: tem cliente aí que ainda não pagou você.' : '') + (noFin < l.length ? '\nMarquei no painel. No Financeiro essa comissão não estava lançada.' : ''));
    },
    despesa(a) {
      if (!a.valor) return pergunta(a, 'valor', `${a.nome || 'Despesa'}: qual o valor?`);
      if (!a.nome) return pergunta(a, 'nome', `${real(a.valor)} em quê?`);
      const id = novoId('d', n), dia = a.data || hoje, ant = [...tx].reverse().find(t => t.tipo === 'Saída' && !ehComissao(t) && bate(a.nome, t.nomeDespesa || parte(t) || '') === 3 && t.categoriaFinanceira);
      const cats = [...new Set(tx.filter(t => t.tipo === 'Saída' && t.categoriaFinanceira).map(t => t.categoriaFinanceira))];
      const cat = ant?.categoriaFinanceira || cats.find(c => norm(c) === norm(a.categoria || a.nome)) || 'Despesas operacionais', pago = a.pago && dia <= hoje;
      if (!txById(id)) { guardaTx(id, null); tx.push({ id, origemRobo: true, dataCompetencia: dia, dataVencimento: dia, dataPagamento: pago ? dia : '', data: dia, tipo: 'Saída', clienteFornecedor: a.nome, nomeDespesa: a.nome, servicoProduto: '', categoriaFinanceira: cat, subcategoriaFinanceira: '', descricao: '', projetoContrato: '', centroCusto: '', classificacaoGerencial: ant?.classificacaoGerencial || '', vendedorId: '', vendedor: '', taxaComissao: 0, valorComissao: 0, comissaoPaga: false, valor: c2(a.valor), pago, investimento: false, categoria: cat, subcategoria: '' }); }
      out.undo.rot.push(`despesa ${a.nome}`);
      out.linhas.push(`*Despesa lançada: ${a.nome} · ${real(a.valor)}*\n${cat} · ${pago ? 'paga em ' + br(dia) : 'a pagar em ' + br(dia)}`);
    },
    recebimento(a) {
      if (!a.valor) return pergunta(a, 'valor', 'Qual o valor que entrou?');
      if (!a.cliente) return pergunta(a, 'cliente', `${real(a.valor)} de quem?`);
      const ab = acha(a.cliente, tx.filter(t => t.tipo === 'Entrada' && aberto(t)), parte).find(t => Math.abs(t.valor - a.valor) < 0.01);
      if (ab) return FAZ.cliente_pagou({ tipo: 'cliente_pagou', cliente: a.cliente, valor: a.valor, txId: ab.id, data: a.data });
      const id = novoId('r', n), dia = a.data && a.data <= hoje ? a.data : hoje, nome = cap(a.cliente);
      if (!txById(id)) { guardaTx(id, null); tx.push({ id, origemRobo: true, dataCompetencia: dia, dataVencimento: dia, dataPagamento: dia, data: dia, tipo: 'Entrada', clienteFornecedor: nome, nomeDespesa: '', servicoProduto: cap(a.nome || 'Serviço'), categoriaFinanceira: 'Receita de serviços', subcategoriaFinanceira: '', descricao: '', projetoContrato: '', centroCusto: '', classificacaoGerencial: '', vendedorId: '', vendedor: '', taxaComissao: 0, valorComissao: 0, comissaoPaga: false, valor: c2(a.valor), pago: true, investimento: false, categoria: 'Receita de serviços', subcategoria: '' }); }
      out.undo.rot.push(`entrada de ${nome}`);
      out.linhas.push(`*Entrada lançada: ${nome} · ${real(a.valor)}*\n${cap(a.nome || 'Serviço')} · recebida em ${br(dia)}`);
    },
    tempo(a) {
      const p = projeto(a); if (p === undefined) return; if (!p) return semProjeto(a);
      let k = a.etapa || ({ google: 'google', google_ig: 'google', instagram: 'instagram' }[p.service] || 'site1');
      if (k === 'site1' && feita(p, 'site1') && !feita(p, 'reformulacao')) k = 'reformulacao';
      const id = novoId('l', n), h = m => Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0');
      db.logs = db.logs || [];
      if (!db.logs.some(l => l.id === id)) { db.logs.push({ id, projectId: p.id, step: k, phase: 0, minutes: a.minutos, description: '', started: (a.data || hoje) + 'T15:00:00.000Z', kind: 'manual' }); out.undo.logs.push(id); guardaP(p.id, p); toca(p); ev(nomeEt(k) + ': ' + h(a.minutos), p.id); }
      const tot = db.logs.filter(l => l.projectId === p.id).reduce((q, l) => q + (Number(l.minutes) || 0), 0);
      out.undo.rot.push(`tempo de ${nomeP(p)}`);
      out.linhas.push(`*Tempo lançado: ${nomeP(p)} · ${h(a.minutos)}*\n${nomeEt(k)} · total no cliente: ${h(tot)}`);
    },
    prazo(a) {
      const p = projeto(a); if (p === undefined) return; if (!p) return semProjeto(a);
      const de = p.due; guardaP(p.id, p); p.due = a.data; toca(p); ev('Prazo mudou para ' + br(a.data), p.id);
      if ((p.payment === 'entrega' || !p.payment) && !p.payDate) for (const t of tx) if (t.projetoId === p.id && aberto(t) && !t.parcelamentoId) { guardaTx(t.id, t); t.dataVencimento = a.data; }
      out.undo.rot.push(`prazo de ${nomeP(p)}`);
      out.linhas.push(`*${nomeP(p)}: entrega até ${br(a.data)}*` + (de ? `\nAntes era ${br(de)}.` : ''));
    },
    formulario(a) {
      const p = projeto(a); if (p === undefined) return; if (!p) return semProjeto(a);
      (out.form = out.form || []).push(p.id); out.linhas.push(`*Formulário de ${nomeP(p)}*\n{{form:${p.id}}}`);
    },
    reuniao(a) {
      if (!a.data) return pergunta(a, 'data', `Reunião com ${a.com}: em que dia? Pode falar "amanhã" ou "dia 5".`);
      if (!a.hora) return pergunta(a, 'hora', `Reunião com ${a.com} em ${br(a.data)}: a que horas?`);
      const texto = 'Reunião com ' + a.com, p2 = n => String(n).padStart(2, '0'), [h, m] = a.hora.split(':').map(Number), fim = h * 60 + m + a.dur, d0 = a.data.replace(/-/g, '');
      const d1 = fim >= 1440 ? maisDias(a.data, 1).replace(/-/g, '') : d0, hf = p2(Math.floor((fim % 1440) / 60)) + p2(fim % 60);
      const link = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(texto) + '&dates=' + d0 + 'T' + p2(h) + p2(m) + '00%2F' + d1 + 'T' + hf + '00&ctz=America%2FSao_Paulo';
      (out.tarefas = out.tarefas || []).push({ texto, nivel: 1, dia: a.data, reuniao: true, hora: a.hora, dur: a.dur });
      out.plano = true; out.linhas.push(`*Reunião marcada: ${a.com}*\n${['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][new Date(a.data + 'T12:00:00Z').getUTCDay()]}, ${br(a.data)} às ${a.hora} (${a.dur} min)\n${link}`);
    },
    tarefa(a) {
      (out.tarefas = out.tarefas || []).push({ texto: a.texto, nivel: a.nivel || 2, dia: a.quando === 'amanha' ? maisDias(hoje, 1) : hoje });
      out.plano = true; out.linhas.push(`*Tarefa P${a.nivel || 2} anotada para ${a.quando === 'amanha' ? 'amanhã' : 'hoje'}*\n${a.texto}\n{{plano}}`);
    },
    vencimento(a) {
      const p = projeto(a); if (p === undefined) return; if (!p) return semProjeto(a);
      const ab = tx.filter(t => t.projetoId === p.id && aberto(t)).sort((x, y) => (x.parcelaNumero || 0) - (y.parcelaNumero || 0));
      if (!ab.length) { out.linhas.push(`${nomeP(p)} não tem nada em aberto para mudar a data.`); return; }
      const antes = vencDe(ab.find(t => t.tipo === 'Entrada') || ab[0]);
      for (const t of ab) { guardaTx(t.id, t); t.dataVencimento = maisMes(a.data, Math.max(0, (t.parcelaNumero || 1) - 1)); }
      guardaP(p.id, p); p.payDate = a.data; toca(p); ev('Pagamento combinado para ' + br(a.data), p.id);
      out.undo.rot.push(`data de pagamento de ${nomeP(p)}`);
      out.linhas.push(`*${nomeP(p)}: pagamento em ${br(a.data)}*` + (antes ? `\nAntes era ${br(antes)}.` : '') + (ab.some(t => t.tipo === 'Saída') ? '\nA comissão do vendedor vai para a mesma data.' : ''));
    },
    espera(a) {
      const p = projeto(a); if (p === undefined) return; if (!p) return semProjeto(a);
      let ate = maisDias(hoje, 3); if (a.dia) { let [y, m] = hoje.split('-').map(Number); if (a.mes) { if (a.mes < m) y++; m = a.mes; } else if (a.dia < Number(hoje.slice(8))) { m++; if (m > 12) { m = 1; y++; } } ate = `${y}-${String(m).padStart(2, '0')}-${String(a.dia).padStart(2, '0')}`; if (Number.isNaN(Date.parse(ate + 'T12:00:00Z')) || ate < hoje) ate = maisDias(hoje, 3); }
      guardaP(p.id, p); p.espera = { ate, motivo: a.motivo || '', em: agora }; toca(p); ev('Cliente pediu para esperar até ' + ate.slice(8) + '/' + ate.slice(5, 7), p.id);
      out.undo.rot.push(`espera de ${nomeP(p)}`); out.plano = true;
      out.linhas.push(`*${nomeP(p)}: em espera até ${ate.slice(8)}/${ate.slice(5, 7)}*${a.motivo ? '\nMotivo: ' + a.motivo : ''}\nSai da sua lista e volta sozinho no dia seguinte.\n{{plano}}`);
    },
    ajuste(a) {
      const p = projeto(a); if (p === undefined) return; if (!p) return semProjeto(a);
      if (!feita(p, 'site1')) return out.linhas.push(`${nomeP(p)}: a 1ª versão do site ainda não está marcada como feita.`);
      if (feita(p, 'aprovacao')) return out.linhas.push(`${nomeP(p)} já aprovou o site. Se mudou, escreva o que precisa em Projetos.`);
      guardaP(p.id, p); p.ajuste = agora; if (feita(p, 'reformulacao')) p.steps.reformulacao = { done: false, at: agora }; toca(p); ev('Cliente pediu ajustes', p.id);
      out.undo.rot.push(`pedido de ajustes de ${nomeP(p)}`);
      out.linhas.push(`*${nomeP(p)}: pediu ajustes*\nEntrou em Fazer hoje. Quando terminar, escreva: fiz os ajustes do ${nomeP(p)}.`);
    },
    pausa(a) {
      const p = projeto(a); if (p === undefined) return; if (!p) return semProjeto(a);
      if (!!p.paused === a.pausar) return out.linhas.push(`${nomeP(p)} já estava ${a.pausar ? 'pausado' : 'em andamento'}.`);
      guardaP(p.id, p); p.paused = a.pausar; toca(p); ev(a.pausar ? 'Pausado' : 'Retomado', p.id);
      out.undo.rot.push(`${a.pausar ? 'pausa' : 'retomada'} de ${nomeP(p)}`);
      out.linhas.push(`*${nomeP(p)}: ${a.pausar ? 'pausado' : 'de volta ao andamento'}*`);
    },
    pergunta(a) {
      if (/^pdf_/.test(a.q)) { out.pdf = a.q.slice(4); return; }
      if (a.q === 'hoje') { out.plano = true; return out.linhas.push(textoHoje(fazerHoje(db.projects.filter(p => faltaDe(p)), hoje), hoje)); }
      const vivos = db.projects.filter(p => faltaDe(p)), at = vivos.filter(p => !p.paused && !feita(p, 'entrega') && ok(p.due) && p.due < hoje).sort((x, y) => x.due.localeCompare(y.due));
      const dd = d => Math.round((Date.parse(hoje) - Date.parse(d)) / 864e5), dias = q => q + (q === 1 ? ' dia' : ' dias');
      const corta = (l, m = 10) => l.slice(0, m).join('\n') + (l.length > m ? `\ne mais ${l.length - m}` : '');
      const linhaAt = p => `• ${nomeP(p)}: ${dias(dd(p.due))} · falta ${faltaDe(p)[1]}`;
      const rec = tx.filter(t => t.tipo === 'Entrada' && aberto(t)).sort((x, y) => vencDe(x).localeCompare(vencDe(y))), venc = rec.filter(t => vencDe(t) && vencDe(t) < hoje);
      const sai = tx.filter(t => t.tipo === 'Saída' && aberto(t) && !ehComissao(t)).sort((x, y) => vencDe(x).localeCompare(vencDe(y))), saiJa = sai.filter(t => vencDe(t) <= hoje);
      const com = s.comissoes.filter(c => !c.espera && c.due <= hoje), sm = (l, f) => l.reduce((q, x) => q + (Number(f(x)) || 0), 0);
      if (a.q === 'atrasados') return out.linhas.push(at.length ? `*${at.length} ${at.length === 1 ? 'projeto atrasado' : 'projetos atrasados'}*\n` + corta(at.map(linhaAt)) : 'Nenhum projeto atrasado.' + (vivos.length ? ` ${vivos.length} em andamento.` : ''));
      if (a.q === 'receber') return out.linhas.push(rec.length ? (venc.length ? `*Vencido: ${real(sm(venc, t => t.valor))}* (${venc.length})\n` + corta(venc.map(t => `• ${parte(t)}: ${real(t.valor)} · ${dias(dd(vencDe(t)))}`)) : '*Nada vencido*') + (rec.length > venc.length ? `\n*Ainda vai vencer: ${real(sm(rec, t => t.valor) - sm(venc, t => t.valor))}* (${rec.length - venc.length})` : '') : 'Ninguém está devendo.');
      if (a.q === 'pagar') { const g = {}; for (const c of com) g[c.seller] = (g[c.seller] || 0) + c.amount; const l = [...Object.entries(g).map(([k, v]) => `• ${k} (comissão): ${real(v)}`), ...saiJa.map(t => `• ${t.nomeDespesa || parte(t)}: ${real(t.valor)} · ${br(vencDe(t))}`)], prox = sai.filter(t => vencDe(t) > hoje && vencDe(t) <= maisDias(hoje, 7)); return out.linhas.push((l.length ? `*Pagar agora: ${real(sm(com, c => c.amount) + sm(saiJa, t => t.valor))}*\n` + corta(l, 12) : 'Nada para pagar agora.') + (prox.length ? `\nNos próximos 7 dias: ${real(sm(prox, t => t.valor))}` : '')); }
      if (a.q === 'manha') {
        const sem = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][new Date(hoje + 'T12:00:00Z').getUTCDay()], bl = [];
        const perto = vivos.filter(p => !p.paused && !feita(p, 'entrega') && ok(p.due) && p.due >= hoje && p.due <= maisDias(hoje, 2)).sort((x, y) => x.due.localeCompare(y.due));
        const quandoE = d => (d === hoje ? 'hoje' : d === maisDias(hoje, 1) ? 'amanhã' : br(d)), vhj = rec.filter(t => vencDe(t) === hoje), g = {};
        for (const c of com) g[c.seller] = (g[c.seller] || 0) + c.amount;
        if (at.length) bl.push(`*Atrasados: ${at.length}*\n` + corta(at.map(linhaAt), 6));
        if (perto.length) bl.push('*Entregas chegando*\n' + corta(perto.map(p => `• ${nomeP(p)}: ${quandoE(p.due)} · falta ${faltaDe(p)[1]}`), 6));
        if (vhj.length) bl.push('*Vence hoje para receber*\n' + corta(vhj.map(t => `• ${parte(t)}: ${real(t.valor)}`), 6));
        if (venc.length) bl.push(`*Clientes devendo: ${real(sm(venc, t => t.valor))}* (${venc.length})\n` + [...venc].reverse().slice(0, 3).map(t => `• ${parte(t)}: ${real(t.valor)} · ${dias(dd(vencDe(t)))}`).join('\n') + (venc.length > 3 ? '\nPara ver todos, escreva: quem me deve?' : ''));
        const pg = [...Object.entries(g).map(([k, v]) => `• ${k} (comissão): ${real(v)}`), ...saiJa.map(t => `• ${t.nomeDespesa || parte(t)}: ${real(t.valor)}` + (vencDe(t) < hoje ? ` · venceu ${br(vencDe(t))}` : ''))];
        if (pg.length) bl.push(`*Pagar: ${real(sm(com, c => c.amount) + sm(saiJa, t => t.valor))}*\n` + corta(pg, 6));
        return out.linhas.push(`*Bom dia! ${cap(sem)}, ${br(hoje)}*\n\n` + (bl.length ? bl.join('\n\n') : `Nada atrasado, nada vencido e nada para pagar hoje.${vivos.length ? ` ${vivos.length} em andamento.` : ''}`));
      }
      if (a.q === 'resumo') return out.linhas.push(`*Resumo*\nProjetos em andamento: ${vivos.length}\nAtrasados: ${at.length}${at.length ? ' (' + at.slice(0, 4).map(nomeP).join(', ') + ')' : ''}\nClientes devendo: ${real(sm(venc, t => t.valor))}\nComissão para pagar agora: ${real(sm(com, c => c.amount))}\nContas para pagar agora: ${real(sm(saiJa, t => t.valor))}`);
      const p = projeto(a, true); if (p === undefined) return; 
      if (!p) { const l = acha(a.cliente, rec, parte); return l.length ? out.linhas.push(`${parte(l[0])} não tem projeto, mas deve ${real(sm(l, t => t.valor))}.`) : semProjeto(a); }
      const es = etapasDe(p), f = faltaDe(p);
      out.linhas.push(`*${nomeP(p)}* · ${real(p.value)}\nEtapa: ${p.paused ? 'pausado em ' : ''}${f ? f[1] : 'Finalizado'} (${es.filter(e => feita(p, e[0])).length} de ${es.length})` + (p.due && !feita(p, 'entrega') ? `\nEntrega: ${br(p.due)}${p.due < hoje ? ', atrasado ' + dias(dd(p.due)) : ''}` : '') + `\nPagamento: ${feita(p, 'pagamento') ? 'recebido' : 'falta receber'}` + (p.seller ? `\nVendedor: ${p.seller}` : ''));
    },
    cancela() {
      const h = estado.hist || [], u = h[h.length - 1];
      if (!u) return out.linhas.push('Não tem lançamento do grupo para desfazer.');
      const mudou = u.proj.some(([id, , uu]) => { const p = db.projects.find(x => x.id === id); return p && uu && p.u !== uu; });
      if (mudou) return out.linhas.push(`Não desfiz: ${u.rot.join(', ')}. Você já mexeu nesse projeto depois, no Gestão 360. Corrija por lá.`);
      for (const [id, antes] of u.tx) { const i = tx.findIndex(t => t.id === id); if (antes) { if (i >= 0) tx[i] = antes; } else if (i >= 0) tx.splice(i, 1); out.mudouTx = true; }
      db.deleted = db.deleted || {};
      for (const [id, antes] of u.proj) { const i = db.projects.findIndex(p => p.id === id); out.mudouDb = true; if (antes) { if (i >= 0) { db.projects[i] = antes; toca(antes); } } else if (i >= 0) { db.projects.splice(i, 1); db.deleted[id] = agora; } }
      if (u.logs.length) { db.logs = (db.logs || []).filter(l => !u.logs.includes(l.id)); for (const id of u.logs) db.deleted[id] = agora; out.mudouDb = true; }
      out.desfazerPag.push(...u.pag); h.pop(); out.cancelou = true;
      out.linhas.push(`*Desfeito:* ${u.rot.join(', ')}.`);
    },
  };
  for (const a of acoes) { if (out.pend) { out.linhas.push('Depois me mande de novo o resto da mensagem.'); break; } FAZ[a.tipo](a); n++; }
  out.undo.proj = out.undo.proj.map(([id, antes]) => [id, antes, db.projects.find(p => p.id === id)?.u || 0]);
  return out;
}
function divide(v, q) { const c = Math.round(v * 100), b = Math.floor(c / q); return Array.from({ length: q }, (_, i) => (i === 0 ? c - b * (q - 1) : b) / 100); }

// Resposta a uma pergunta que o robo fez. Devolve a acao completa, null (nao era resposta) ou { larga: true }.
export function completa(pend, texto, { vends, hoje, proprio }) {
  const t = String(texto || '').trim(), b = norm(t).replace(/[.!]+$/, ''), a = { ...pend.acao };
  if (/^(deixa|deixa pra la|esquece|nada|cancela|cancelar|nao precisa)$/.test(b)) return { larga: true };
  if (pend.falta === 'confirmado') { if (/^(sim|s|e|isso|pode|outra|e outra|e outro|isso mesmo|pode lancar)$/.test(b)) return { ...a, confirmado: true }; if (/^(nao|n)$/.test(b)) return { larga: true }; return null; }
  if (pend.opcoes) {
    if (/^(tudo|todos|todas|os dois|as duas)$/.test(b)) return a.tipo === 'paguei_vendedor' || a.tipo === 'cliente_pagou' ? { ...a, tudo: true } : null;
    const m = b.match(/^(?:o |a )?(?:numero |opcao )?(\d{1,2})$/);
    if (m) { const o = pend.opcoes[+m[1] - 1]; return o ? { ...a, [pend.falta]: o.v } : null; }
    const l = proprio ? [] : acha(t, pend.opcoes, o => o.r); return l.length === 1 ? { ...a, [pend.falta]: l[0].v } : null;
  }
  if (proprio) return null;
  if (pend.falta === 'valor') { const v = /^[^a-z]*(?:r\$ ?)?[\d.,]+(?: ?mil)?(?: ?reais)?$|^(?:e |foi |valor |foram )+(?:de )?(?:r\$ ?)?[\d.,]+(?: ?reais)?$/.test(b) ? lerValor(t) : null; return v ? { ...a, valor: v } : null; }
  if (pend.falta === 'vendedor') { const v = achaVend(b.replace(/^(foi |vendedora? |quem vendeu foi |e )+/, '').replace(/^(o|a) /, ''), vends); return v ? { ...a, vendedor: v } : null; }
  if (pend.falta === 'cliente') return t.length <= 60 && !/\?$/.test(t) ? { ...a, cliente: t.replace(/^(?:é |e |foi )?(?:o |a |do |da )?/i, '') } : null;
  if (pend.falta === 'nome') return t.length <= 60 ? { ...a, nome: cap(t.replace(/^(?:em |com |de |no |na |foi )+/i, '')) } : null;
  return null;
}
