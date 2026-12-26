// Conexao com o banco e controle de acesso do Gestao 360.
// O banco (redis-aero-tree) e o mesmo do Painel de Prospeccao: aqui so se mexe
// em chaves que comecam com PREFIXO. Nunca usar FLUSHDB, KEYS ou SCAN sem prefixo.
import { createClient } from 'redis';
import crypto from 'node:crypto';

export const PREFIXO = 'g360:';
const URL_BANCO = process.env.G360_REDIS_URL;
// SHA-256 da senha de entrada (a mesma da tela).
const HASH_SENHA = 'c4df03d55b366f4a1c27b3ffa0473ad8c83156658fc77e35953965b32c101bc1';
const COOKIE = 'g360_acesso';
const DIAS = 30;

let conexao = null;
export async function banco() {
  if (!URL_BANCO) throw new Error('G360_REDIS_URL ausente');
  if (conexao) {
    try { const c = await conexao; if (c.isReady) return c; } catch (e) {}
    conexao = null;
  }
  conexao = (async () => {
    const c = createClient({ url: URL_BANCO, socket: { connectTimeout: 6000, reconnectStrategy: n => (n > 3 ? false : 200 * n) } });
    c.on('error', e => console.error('redis', e.message));
    await c.connect();
    return c;
  })();
  try { return await conexao; } catch (e) { conexao = null; throw e; }
}

const igual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
// A assinatura usa o endereco secreto do banco, que so existe no servidor.
const assinar = t => crypto.createHmac('sha256', String(URL_BANCO) + HASH_SENHA).update('acesso:' + t).digest('hex');

export const senhaCerta = s => igual(crypto.createHash('sha256').update(String(s)).digest('hex'), HASH_SENHA);
export function darAcesso(res) {
  const ate = Date.now() + DIAS * 864e5;
  res.setHeader('Set-Cookie', `${COOKIE}=${ate}.${assinar(ate)}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${DIAS * 86400}`);
}
export const tirarAcesso = res => res.setHeader('Set-Cookie', `${COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
export function temAcesso(req) {
  if (!URL_BANCO) return false;
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=(\\d+)\\.([0-9a-f]{64})'));
  return !!m && Number(m[1]) > Date.now() && igual(m[2], assinar(m[1]));
}

// Mesma conta da tela (index.html), para saber se quem grava viu a versao atual.
export function marca(t) { let a = 5381, b = 52711; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; a |= 0; b |= 0; } return t.length + '.' + (a >>> 0).toString(36) + (b >>> 0).toString(36); }
// Grava so se o valor ainda for o que foi lido (antes = null: so se nao existir).
const LUA = "local v=redis.call('GET',KEYS[1]) if (v==false and ARGV[1]=='0') or (v~=false and ARGV[1]=='1' and v==ARGV[2]) then redis.call('SET',KEYS[1],ARGV[3]) return 1 end return 0";
export const trocaSe = async (c, chave, antes, novo) => (await c.eval(LUA, { keys: [chave], arguments: [antes == null ? '0' : '1', antes ?? '', novo] })) === 1;
