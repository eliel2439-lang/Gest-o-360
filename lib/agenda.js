// Google Agenda: o painel do dia cria as reunioes la e le as que ja existem.
// O segredo do cliente fica so na Vercel (GOOGLE_CLIENT_SECRET); a autorizacao do dono fica no banco.
import crypto from 'node:crypto';
import { PREFIXO } from '../api/_banco.js';

export const CLIENTE = process.env.GOOGLE_CLIENT_ID || '780478457723-4sa8797aqi9kvuohac4u02rah09c4g5d.apps.googleusercontent.com';
export const VOLTA = (process.env.GESTAO_SITE || 'https://gest-o-360-cyan.vercel.app') + '/api/agenda';
const ESCOPO = 'https://www.googleapis.com/auth/calendar.events';
const KG = PREFIXO + 'agenda:google', KT = PREFIXO + 'agenda:token', KE = PREFIXO + 'agenda:estado:', KL = PREFIXO + 'agenda:lista';
const FUSO = 'America/Sao_Paulo', G = process.env.GOOGLE_API || 'https://www.googleapis.com', TOKEN = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';

export const ligada = async c => !!(await c.get(KG));
export async function linkAutorizar(c) {
  const estado = crypto.randomBytes(18).toString('base64url');
  await c.set(KE + estado, '1', { EX: 900 });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: CLIENTE, redirect_uri: VOLTA, response_type: 'code', scope: ESCOPO, access_type: 'offline', prompt: 'consent', state: estado });
}
export async function recebeCodigo(c, code, estado) {
  if (!/^[\w-]{10,60}$/.test(estado || '') || !(await c.getDel(KE + estado))) return 'Este pedido de autorização expirou. Comece de novo pelo painel.';
  const seg = process.env.GOOGLE_CLIENT_SECRET; if (!seg) return 'Falta cadastrar a chave do Google na Vercel (GOOGLE_CLIENT_SECRET).';
  const r = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(15000), body: new URLSearchParams({ code, client_id: CLIENTE, client_secret: seg, redirect_uri: VOLTA, grant_type: 'authorization_code' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.refresh_token) return 'O Google não liberou o acesso (' + (j.error_description || j.error || r.status) + ').';
  await c.set(KG, JSON.stringify({ r: j.refresh_token, em: Date.now() }));
  if (j.access_token) await c.set(KT, j.access_token, { EX: Math.max(60, (j.expires_in || 3600) - 300) });
  await c.del(KL);
  return '';
}
export const desligar = async c => { await c.del([KG, KT, KL]); };
async function token(c) {
  const t = await c.get(KT); if (t) return t;
  const g = JSON.parse((await c.get(KG)) || 'null'), seg = process.env.GOOGLE_CLIENT_SECRET; if (!g || !seg) return '';
  const r = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(12000), body: new URLSearchParams({ refresh_token: g.r, client_id: CLIENTE, client_secret: seg, grant_type: 'refresh_token' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) { console.error('agenda token', r.status, j.error); if (j.error === 'invalid_grant') await c.del(KG); return ''; }
  await c.set(KT, j.access_token, { EX: Math.max(60, (j.expires_in || 3600) - 300) });
  return j.access_token;
}
const p2 = n => String(n).padStart(2, '0');
// Cria a reuniao na agenda principal. Devolve o link do evento ou '' se nao deu.
export async function criaReuniao(c, { texto, dia, hora, dur }) {
  try {
    const t = await token(c); if (!t) return '';
    const [h, m] = hora.split(':').map(Number), fim = h * 60 + m + (dur || 60), d1 = new Date(dia + 'T12:00:00Z'); if (fim >= 1440) d1.setUTCDate(d1.getUTCDate() + 1);
    const corpo = { summary: texto, start: { dateTime: `${dia}T${p2(h)}:${p2(m)}:00`, timeZone: FUSO }, end: { dateTime: `${d1.toISOString().slice(0, 10)}T${p2(Math.floor(fim % 1440 / 60))}:${p2(fim % 60)}:00`, timeZone: FUSO }, extendedProperties: { private: { painel: '1' } }, reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 1440 }, { method: 'popup', minutes: 120 }, { method: 'popup', minutes: 30 }, { method: 'popup', minutes: 10 }] } };
    const r = await fetch(G + '/calendar/v3/calendars/primary/events', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(12000), body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { console.error('agenda cria', r.status, j.error?.message); return ''; }
    await c.del(KL);
    return j.htmlLink || 'ok';
  } catch (e) { console.error('agenda cria', e.message); return ''; }
}
// Eventos dos proximos 8 dias marcados direto no Google (os que o painel criou ficam de fora: ja estao nas tarefas). Guarda 5 minutos.
export async function eventos(c, hoje, agora = Date.now(), buscar = true) {
  let g = null; try { g = JSON.parse(await c.get(KL)); } catch (e) {}
  if (g && (agora - g.em < 5 * 60e3 || !buscar)) return g.l;
  if (!buscar || !(await ligada(c))) return g ? g.l : null;
  try {
    const t = await token(c); if (!t) return g ? g.l : null;
    const fim = new Date(hoje + 'T12:00:00Z'); fim.setUTCDate(fim.getUTCDate() + 8);
    const r = await fetch(G + '/calendar/v3/calendars/primary/events?' + new URLSearchParams({ timeMin: hoje + 'T00:00:00-03:00', timeMax: fim.toISOString().slice(0, 10) + 'T00:00:00-03:00', singleEvents: 'true', orderBy: 'startTime', maxResults: '60', timeZone: FUSO }), { headers: { Authorization: 'Bearer ' + t }, signal: AbortSignal.timeout(9000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { console.error('agenda lista', r.status, j.error?.message); return g ? g.l : null; }
    const l = (j.items || []).filter(e => e.status !== 'cancelled' && e.extendedProperties?.private?.painel !== '1').map(e => { const ini = e.start?.dateTime || e.start?.date || ''; return { dia: ini.slice(0, 10), hora: e.start?.dateTime ? ini.slice(11, 16) : '', titulo: String(e.summary || 'Sem título').slice(0, 120), link: e.htmlLink || '' }; }).filter(e => /^\d{4}-\d\d-\d\d$/.test(e.dia));
    await c.set(KL, JSON.stringify({ em: agora, l }), { EX: 86400 });
    return l;
  } catch (e) { console.error('agenda lista', e.message); return g ? g.l : null; }
}

// ----- para a aba Reunioes do painel (so acrescenta; nada acima mudou) -----
// Todos os eventos entre dois dias, com o id de cada um. Devolve null se a agenda nao esta ligada ou nao respondeu.
export async function eventosEntre(c, ini, fim) {
  try {
    if (!(await ligada(c))) return null;
    const t = await token(c); if (!t) return null;
    const r = await fetch(G + '/calendar/v3/calendars/primary/events?' + new URLSearchParams({ timeMin: ini + 'T00:00:00-03:00', timeMax: fim + 'T23:59:59-03:00', singleEvents: 'true', orderBy: 'startTime', maxResults: '250', timeZone: FUSO }), { headers: { Authorization: 'Bearer ' + t }, signal: AbortSignal.timeout(9000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { console.error('agenda entre', r.status, j.error?.message); return null; }
    const l = (j.items || []).filter(e => e.status !== 'cancelled' && e.start?.dateTime).map(e => { const ini = e.start.dateTime, f = e.end?.dateTime || ''; return { gid: String(e.id || '').slice(0, 200), dia: ini.slice(0, 10), hora: ini.slice(11, 16), dur: f ? Math.max(15, Math.round((Date.parse(f) - Date.parse(ini)) / 60000)) : 60, titulo: String(e.summary || '').slice(0, 120), painel: e.extendedProperties?.private?.painel === '1' }; }).filter(e => /^\d{4}-\d\d-\d\d$/.test(e.dia) && e.gid);
    return { l, inteira: !j.nextPageToken };
  } catch (e) { console.error('agenda entre', e.message); return null; }
}
// Muda o dia e a hora de um evento que ja existe. Devolve true se mudou.
export async function mudaEvento(c, gid, { dia, hora, dur }) {
  try {
    const t = await token(c); if (!t || !gid) return false;
    const [h, m] = hora.split(':').map(Number), fim = h * 60 + m + (dur || 60), d1 = new Date(dia + 'T12:00:00Z'); if (fim >= 1440) d1.setUTCDate(d1.getUTCDate() + 1);
    const corpo = { start: { dateTime: `${dia}T${p2(h)}:${p2(m)}:00`, timeZone: FUSO }, end: { dateTime: `${d1.toISOString().slice(0, 10)}T${p2(Math.floor(fim % 1440 / 60))}:${p2(fim % 60)}:00`, timeZone: FUSO } };
    const r = await fetch(G + '/calendar/v3/calendars/primary/events/' + encodeURIComponent(gid), { method: 'PATCH', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(12000), body: JSON.stringify(corpo) });
    if (!r.ok) { console.error('agenda muda', r.status); return false; }
    await c.del(KL); return true;
  } catch (e) { console.error('agenda muda', e.message); return false; }
}
