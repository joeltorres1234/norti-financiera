// Autenticación de la app de clientes: OTP al celular + token firmado (JWT HS256), sin dependencias.
// En producción el OTP se envía por SMS/WhatsApp (Twilio, Infobip, etc.) y los secretos vienen del entorno.
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export class ErrorAuth extends Error { status: number; constructor(msg: string, status = 401) { super(msg); this.status = status; } }

const PROD = process.env.NODE_ENV === 'production';
// En desarrollo el secreto es fijo para que las sesiones de la app sobrevivan a reiniciar el servidor.
const SECRETO = process.env.NORTI_JWT_SECRET ?? (PROD ? '' : 'dev-norti-secreto-solo-desarrollo');
if (PROD && !SECRETO) throw new Error('Falta NORTI_JWT_SECRET');

export const OTP_VIGENCIA_MS = 5 * 60_000;
export const OTP_MAX_INTENTOS = 5;
export const OTP_MAX_ENVIOS = 3;          // por teléfono en la ventana
export const OTP_VENTANA_MS = 15 * 60_000;
export const TOKEN_VIGENCIA_S = 30 * 24 * 3600;

type Otp = { hash: string; expira: number; intentos: number; envios: number[] };
const otps = new Map<string, Otp>();

/** Envía el código. Devuelve el código solo fuera de producción (para pruebas y para el prototipo). */
export type EnviarSms = (telefono: string, mensaje: string) => void;
let enviarSms: EnviarSms = () => {};
export const configurarSms = (f: EnviarSms) => { enviarSms = f; };

export const normalizarTelefono = (t: unknown): string => {
  const d = String(t ?? '').replace(/\D/g, '').replace(/^52/, '');
  if (!/^\d{10}$/.test(d)) throw new ErrorAuth('Teléfono inválido (10 dígitos)', 400);
  return d;
};

const hashOtp = (tel: string, codigo: string) => createHmac('sha256', SECRETO).update(`${tel}:${codigo}`).digest('hex');

export function solicitarOtp(telefonoCrudo: unknown, ahora = Date.now()) {
  const tel = normalizarTelefono(telefonoCrudo);
  const prev = otps.get(tel);
  const envios = (prev?.envios ?? []).filter(t => ahora - t < OTP_VENTANA_MS);
  if (envios.length >= OTP_MAX_ENVIOS) throw new ErrorAuth('Demasiados códigos solicitados, intenta en unos minutos', 429);
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
  otps.set(tel, { hash: hashOtp(tel, codigo), expira: ahora + OTP_VIGENCIA_MS, intentos: 0, envios: [...envios, ahora] });
  enviarSms(tel, `Tu código Norti es ${codigo}. No lo compartas con nadie.`);
  return { enviado: true, vigenciaSegundos: OTP_VIGENCIA_MS / 1000, ...(PROD ? {} : { codigoDev: codigo }) };
}

export function verificarOtp(telefonoCrudo: unknown, codigo: unknown, ahora = Date.now()) {
  const tel = normalizarTelefono(telefonoCrudo);
  const o = otps.get(tel);
  if (!o || ahora > o.expira) throw new ErrorAuth('Código vencido, solicita otro');
  if (o.intentos >= OTP_MAX_INTENTOS) throw new ErrorAuth('Demasiados intentos, solicita otro código', 429);
  o.intentos++;
  const a = Buffer.from(hashOtp(tel, String(codigo ?? ''))), b = Buffer.from(o.hash);
  if (!timingSafeEqual(a, b)) throw new ErrorAuth('Código incorrecto');
  otps.delete(tel);
  return { token: firmarToken(tel, ahora), expiraEn: new Date(ahora + TOKEN_VIGENCIA_S * 1000).toISOString() };
}

const b64 = (x: string | Buffer) => Buffer.from(x).toString('base64url');
const firma = (s: string) => createHmac('sha256', SECRETO).update(s).digest('base64url');

export function firmarToken(telefono: string, ahora = Date.now()) {
  const iat = Math.floor(ahora / 1000);
  const cuerpo = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify({ sub: telefono, iat, exp: iat + TOKEN_VIGENCIA_S }))}`;
  return `${cuerpo}.${firma(cuerpo)}`;
}

/** Valida `Authorization: Bearer <token>` y devuelve el teléfono verificado. */
export function telefonoDeToken(header: string | undefined, ahora = Date.now()): string {
  const t = header?.match(/^Bearer (.+)$/)?.[1];
  if (!t) throw new ErrorAuth('Inicia sesión');
  const [h, p, s] = t.split('.');
  const esperada = Buffer.from(firma(`${h}.${p}`));
  if (!s || esperada.length !== Buffer.from(s).length || !timingSafeEqual(esperada, Buffer.from(s))) throw new ErrorAuth('Sesión inválida');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (typeof payload.exp !== 'number' || payload.exp * 1000 < ahora) throw new ErrorAuth('Sesión vencida');
  return payload.sub;
}

// --- Operadores del sistema interno (v0.13): cada persona o integración tiene su llave y un rol ---
export type Rol = 'admin' | 'analista' | 'cobranza' | 'cumplimiento' | 'sistema';
export const ROLES: Rol[] = ['admin', 'analista', 'cobranza', 'cumplimiento', 'sistema'];
export type Operador = { usuario: string; rol: Rol };
type RegOperador = Operador & { huella: Buffer };
const huella = (llave: string) => createHash('sha256').update(llave).digest();

/**
 * NORTI_OPERADORES="ana:analista:<llave>,beto:cobranza:<llave>,pagos:sistema:<llave>" (llaves de 24+ caracteres en producción).
 * NORTI_INTERNAL_KEY, si existe, sigue funcionando como el usuario "admin" (compatibilidad con v0.12).
 * En desarrollo, sin variables: dev-internal (admin), dev-analista, dev-cobranza, dev-cumplimiento y dev-sistema.
 */
export function cargarOperadores(env: Record<string, string | undefined> = process.env, prod = PROD): RegOperador[] {
  const ops: RegOperador[] = [];
  for (const parte of (env.NORTI_OPERADORES ?? '').split(',').map(x => x.trim()).filter(Boolean)) {
    const [usuario, rol, ...resto] = parte.split(':'); const llave = resto.join(':');
    if (!/^[a-z0-9._-]{2,40}$/.test(usuario ?? '') || !ROLES.includes(rol as Rol) || !llave) throw new Error(`NORTI_OPERADORES: entrada inválida para "${usuario ?? ''}" (usuario:rol:llave)`);
    if (prod && llave.length < 24) throw new Error(`NORTI_OPERADORES: la llave de "${usuario}" debe tener al menos 24 caracteres`);
    if (ops.some(o => o.usuario === usuario)) throw new Error(`NORTI_OPERADORES: usuario repetido "${usuario}"`);
    ops.push({ usuario, rol: rol as Rol, huella: huella(llave) });
  }
  if (env.NORTI_INTERNAL_KEY) ops.push({ usuario: 'admin', rol: 'admin', huella: huella(env.NORTI_INTERNAL_KEY) });
  if (!ops.length && !prod) for (const [u, r, k] of [['dev-admin', 'admin', 'dev-internal'], ['dev-analista', 'analista', 'dev-analista'], ['dev-cobranza', 'cobranza', 'dev-cobranza'],
    ['dev-cumplimiento', 'cumplimiento', 'dev-cumplimiento'], ['dev-sistema', 'sistema', 'dev-sistema']] as const) ops.push({ usuario: u, rol: r, huella: huella(k) });
  if (prod && !ops.some(o => o.rol === 'admin')) throw new Error('Falta un operador admin (NORTI_OPERADORES o NORTI_INTERNAL_KEY)');
  if (new Set(ops.map(o => o.huella.toString('hex'))).size !== ops.length) throw new Error('NORTI_OPERADORES: dos operadores no pueden compartir llave');
  return ops;
}
let operadores = cargarOperadores();
export const _usarOperadores = (env: Record<string, string | undefined>, prod = false) => { operadores = cargarOperadores(env, prod); };

/** Identifica al operador por su llave (`X-Norti-Key`). Compara huellas de igual longitud en tiempo constante. */
export function operadorDeLlave(llave: string | undefined): Operador {
  const h = huella(llave ?? '');
  let hallado: RegOperador | undefined;
  for (const o of operadores) if (timingSafeEqual(h, o.huella)) hallado = o; // recorre todos, sin salir antes
  if (!llave || !hallado) throw new ErrorAuth('No autorizado', 403);
  return { usuario: hallado.usuario, rol: hallado.rol };
}

/** Valida llave y rol. El admin puede todo. */
export function autorizar(llave: string | undefined, roles: Rol[]): Operador {
  const op = operadorDeLlave(llave);
  if (op.rol !== 'admin' && !roles.includes(op.rol)) throw new ErrorAuth('Tu rol no permite esta acción', 403);
  return op;
}

export const _resetOtps = () => otps.clear();
