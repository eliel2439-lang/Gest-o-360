// Opcoes de dominio para o cliente escolher no formulario: monta os nomes e ve quais estao livres no Registro.br.
import { PREFIXO } from '../api/_banco.js';

const junto = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' e ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
const SOLTA = new Set('e de da do dos das di del la o a os as em'.split(' '));
const GENERICA = new Set('advocacia advogado advogada advogados advogadas associados associadas sociedade individual escritorio juridico juridica consultoria assessoria adv dr dra doutor doutora sc ss ltda me eireli'.split(' '));
export const NOME_OK = /^[a-z0-9](?:[a-z0-9-]{0,24}[a-z0-9])?\.(?:com|adv)\.br$/;

export function candidatos({ empresa, resp, gen }) {
  const e = junto(empresa).filter(x => !SOLTA.has(x) && !GENERICA.has(x)).slice(0, 3).join(''), r = junto(resp).filter(x => !SOLTA.has(x) && !GENERICA.has(x));
  const p = r.length > 1 ? r[0] + r[r.length - 1] : r[0] || '', sobre = r.length > 1 ? r[r.length - 1] : '', dr = gen === 'Advogada' ? 'dra' : 'dr';
  const mesmo = e && (e === p || e === r.join('')), E = mesmo ? '' : e, l = [];
  const poe = (n, t = 'com') => { if (n && n.length >= 5 && n.length <= 26) l.push(n + '.' + t + '.br'); };
  poe(E && E + 'advocacia'); poe(p && p + 'adv'); poe(E && E + 'adv'); poe(p && p + 'advocacia'); poe(E, 'adv'); poe(p, 'adv');
  poe(E && 'advocacia' + E); poe(p && dr + p); poe(E && E + 'advogados'); poe(sobre && sobre + 'advocacia'); poe(p && 'adv' + p); poe(sobre && 'advocacia' + sobre);
  return [...new Set(l)].filter(d => NOME_OK.test(d)).slice(0, 12);
}

const pega = async (url, ms = 4500) => { const a = new AbortController(), t = setTimeout(() => a.abort(), ms); try { return await fetch(url, { signal: a.signal, headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; ES-Gestao360)' } }); } finally { clearTimeout(t); } };
// true = livre, false = ja tem dono, null = nao deu para saber (nunca mostra como livre).
async function consulta(d) {
  try { const q = await pega('https://registro.br/v2/ajax/avail/raw/' + d); if (q.ok) { const j = await q.json(), s = Number(j.status); if (Number.isFinite(s) && j.fqdn) return s === 0; } } catch (e) {}
  try { const q = await pega('https://brasilapi.com.br/api/registrobr/v1/' + d); if (q.ok) { const j = await q.json(); if (j.status_code != null || j.status) return Number(j.status_code) === 0 || j.status === 'AVAILABLE'; } } catch (e) {}
  try { const q = await pega('https://rdap.registro.br/domain/' + d); if (q.status === 404) return true; if (q.ok) return false; } catch (e) {}
  return null;
}
export async function livre(c, d) {
  if (!NOME_OK.test(d)) return null;
  const k = PREFIXO + 'dom:' + d, v = await c.get(k);
  if (v === '1' || v === '0') return v === '1';
  const r = await consulta(d);
  if (r != null) await c.set(k, r ? '1' : '0', { EX: r ? 3 * 3600 : 24 * 3600 });
  return r;
}
export async function opcoes(c, quem, max = 5) {
  const l = candidatos(quem), r = await Promise.all(l.map(d => livre(c, d)));
  return { livres: l.filter((d, i) => r[i] === true).slice(0, max), soube: r.some(x => x != null) };
}
// O que o cliente escreveu vira um endereco valido: "Silva Advocacia" -> silvaadvocacia.com.br
export function arruma(t) {
  let s = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  const fim = s.match(/\.(com|adv)\.br$/)?.[1] || 'com'; s = s.replace(/\.(?:com|adv)\.br$/, '').replace(/\.br$|\.com$/g, '').replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '');
  const d = s + '.' + fim + '.br'; return NOME_OK.test(d) && s.length >= 3 ? d : '';
}
