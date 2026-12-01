// API REST mínima sin dependencias (node:http). En producción: Fastify/NestJS + auth (JWT) + PostgreSQL.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import * as svc from './service.ts';
import * as auth from './auth.ts';
import { documentoContratacion } from './documentos.ts';
import { readFileSync } from 'node:fs';
const PANEL = readFileSync(new URL('./panel.html', import.meta.url), 'utf8');

/** Un handler puede regresar HTML en vez de JSON. */
const html = (cuerpo: string) => ({ [HTML]: cuerpo });
const HTML = Symbol('html');

// acceso: 'publico' | 'cliente' (Bearer token del OTP) | roles de operador permitidos (X-Norti-Key; el admin puede todo)
type Acceso = 'publico' | 'cliente' | auth.Rol[];
type Ctx = { tel: string; idemKey?: string; repetida?: boolean; op?: auth.Operador };
const usr = (c: Ctx) => c.op?.usuario;
type Handler = (body: any, params: Record<string, string>, query: URLSearchParams, ctx: Ctx) => unknown;
const routes: [string, RegExp, string[], Acceso, Handler][] = [];
const route = (method: string, path: string, acceso: Acceso, h: Handler) => {
  const keys: string[] = [];
  const rx = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push([method, rx, keys, acceso, h]);
};

// Envuelve operaciones de dinero para que un reintento con la misma Idempotency-Key no se aplique dos veces.
const idem = <T>(c: Ctx, alcance: string, cuerpo: unknown, fn: () => T) => {
  const r = svc.idempotente(alcance, c.idemKey, cuerpo, fn); c.repetida = r.repetida; return r.respuesta;
};

// --- Públicos: catálogo, simulador e inicio de sesión ---
route('GET', '/api/productos', 'publico', () => svc.listarProductos());
// Panel interno (la página es pública; los datos piden la llave interna). En producción: red privada + SSO de operadores.
route('GET', '/panel', 'publico', () => ({ [HTML]: PANEL, csp: "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:" }));
route('POST', '/api/simulaciones', 'publico', b => svc.simular(b));
route('POST', '/api/documentos/caratula', 'publico', (b, _, __, c) => {
  const sim = svc.simular(b);
  // Si viene con sesión, los documentos llevan el nombre del cliente (para firmar); sin sesión salen como oferta.
  const cliente = c.tel ? svc.clientePorTelefono(c.tel) : null;
  return html(documentoContratacion({ sim, fecha: new Date().toISOString().slice(0, 10), cliente }));
});
route('POST', '/api/curp/validar', 'publico', b => svc.revisarCurp(b?.curp));
route('POST', '/api/auth/otp', 'publico', b => auth.solicitarOtp(b.telefono));
route('POST', '/api/auth/verificar', 'publico', b => {
  const r = auth.verificarOtp(b.telefono, b.codigo);
  return { ...r, cliente: svc.vistaCliente(svc.clientePorTelefono(auth.normalizarTelefono(b.telefono))) };
});

// --- App de clientes (requiere sesión; cada cliente solo ve lo suyo) ---
route('GET', '/api/yo', 'cliente', (_, __, ___, c) => ({ telefono: c.tel, cliente: svc.vistaCliente(svc.clientePorTelefono(c.tel)) }));
route('POST', '/api/yo/avisos', 'cliente', (b, _, __, c) => {
  const cl = svc.clientePorTelefono(c.tel); if (!cl) throw new svc.ErrorNegocio('Primero completa tu registro');
  return svc.vistaCliente(svc.preferenciasAvisos(cl.id, b));
});
route('POST', '/api/clientes', 'cliente', (b, _, __, c) => svc.vistaCliente(svc.crearCliente({ ...b, telefono: c.tel })));
route('POST', '/api/solicitudes', 'cliente', (b, _, __, c) => (svc.verificarCliente(b.clienteId, c.tel), idem(c, `sol:${c.tel}`, b, () => svc.vistaSolicitudCliente(svc.crearSolicitud(b)))));
route('GET', '/api/solicitudes', 'cliente', (_, __, ___, c) => { const cl = svc.clientePorTelefono(c.tel); return cl ? svc.listarSolicitudesCliente(cl.id).map(svc.vistaSolicitudCliente) : []; });
route('GET', '/api/solicitudes/:id', 'cliente', (_, p, __, c) => (svc.verificarSolicitud(p.id, c.tel), svc.vistaSolicitudCliente(svc.obtenerSolicitud(p.id))));
route('POST', '/api/solicitudes/:id/documentos', 'cliente', (b, p, __, c) => (svc.verificarSolicitud(p.id, c.tel), { solicitudId: p.id, recibido: true, tipo: b?.tipo ?? null })); // TODO: storage S3 + verificación de identidad
route('GET', '/api/prestamos', 'cliente', (_, __, q, c) => {
  const id = q.get('clienteId') ?? svc.clientePorTelefono(c.tel)?.id;
  if (!id) return [];
  svc.verificarCliente(id, c.tel);
  return svc.listarPrestamos(id);
});
route('GET', '/api/prestamos/:id', 'cliente', (_, p, __, c) => (svc.verificarPrestamo(p.id, c.tel), svc.obtenerPrestamo(p.id)));
route('GET', '/api/prestamos/:id/amortizacion', 'cliente', (_, p, __, c) => (svc.verificarPrestamo(p.id, c.tel), svc.amortizacion(p.id)));
route('GET', '/api/prestamos/:id/caratula', 'cliente', (_, p, __, c) => (svc.verificarPrestamo(p.id, c.tel), html(svc.documentoPrestamo(p.id))));
route('GET', '/api/aclaraciones', 'cliente', (_, __, ___, c) => { const cl = svc.clientePorTelefono(c.tel); return cl ? svc.aclaracionesCliente(cl.id) : []; });
route('POST', '/api/aclaraciones', 'cliente', (b, _, __, c) => {
  const cl = svc.clientePorTelefono(c.tel); if (!cl) throw new svc.ErrorNegocio('Primero completa tu registro');
  return idem(c, `une:${c.tel}`, b, () => svc.vistaAclaracionCliente(svc.abrirAclaracion(cl.id, b)));
});
route('GET', '/api/prestamos/:id/estados-cuenta', 'cliente', (_, p, __, c) => (svc.verificarPrestamo(p.id, c.tel), svc.periodosEstadoCuenta(p.id)));
route('GET', '/api/prestamos/:id/estado-cuenta', 'cliente', (_, p, q, c) => (svc.verificarPrestamo(p.id, c.tel), html(svc.estadoCuentaHtml(p.id, q.get('periodo') ?? ''))));
route('GET', '/api/prestamos/:id/cobranza', 'cliente', (_, p, __, c) => (svc.verificarPrestamo(p.id, c.tel), svc.cobranzaCliente(p.id)));
route('POST', '/api/prestamos/:id/promesa', 'cliente', (b, p, __, c) => (svc.verificarPrestamo(p.id, c.tel), svc.promesaDesdeApp(p.id, b)));
route('POST', '/api/pagos/referencia', 'cliente', (b, _, __, c) => (svc.verificarPrestamo(b.prestamoId, c.tel), svc.referenciaPago(b.prestamoId, b.metodo, b.concepto)));
route('GET', '/api/pagos', 'cliente', (_, __, q, c) => { const id = q.get('prestamoId') ?? ''; svc.verificarPrestamo(id, c.tel); return svc.listarPagos(id); });

// --- Internos (backoffice / integraciones). Cada ruta dice qué roles la usan (v0.13). En producción además: red privada ---
const LECTURA_CARTERA: auth.Rol[] = ['analista', 'cobranza', 'cumplimiento'];
route('GET', '/internal/yo', [...auth.ROLES], (_, __, ___, c) => ({ ...c.op, puede: PERMISOS[c.op!.rol] }));
route('POST', '/internal/clientes/:id/kyc', ['analista'], (b, p, __, c) => ({ ok: true, cliente: svc.aprobarKyc(p.id, b?.nota ?? '', usr(c)) }));
route('POST', '/internal/solicitudes/:id/evaluar', ['analista'], (b, p, __, c) => svc.evaluarSolicitud(p.id, b, usr(c)));
route('POST', '/internal/solicitudes/:id/aprobar', ['analista'], (b, p, __, c) => (svc.aprobarManual(p.id, b?.nota ?? '', usr(c)), svc.obtenerSolicitud(p.id)));
route('POST', '/internal/solicitudes/:id/rechazar', ['analista'], (b, p, __, c) => (svc.rechazarManual(p.id, b?.nota ?? '', usr(c)), svc.obtenerSolicitud(p.id)));
route('GET', '/internal/solicitudes', ['analista', 'cumplimiento'], (_, __, q) => svc.listarSolicitudes(q.get('estatus') ?? undefined));
route('GET', '/internal/prestamos', LECTURA_CARTERA, (_, __, q) => svc.listarCartera(q.get('fecha') ?? undefined));
route('GET', '/internal/prestamos/:id/estado-cuenta', LECTURA_CARTERA, (_, p, q) => html(svc.estadoCuentaHtml(p.id, q.get('periodo') ?? '')));
route('GET', '/internal/prestamos/:id', LECTURA_CARTERA, (_, p, q) => svc.detallePrestamoInterno(p.id, q.get('fecha') ?? undefined));
route('POST', '/internal/solicitudes/:id/firmar', ['sistema'], (_, p, __, c) => (svc.firmar(p.id, usr(c)), svc.obtenerSolicitud(p.id)));
route('POST', '/internal/solicitudes/:id/dispersar', ['sistema'], (b, p, __, c) => idem(c, `disp:${p.id}`, b, () => svc.dispersar(p.id, b?.fecha))); // sale dinero: solo integración de tesorería o admin
route('POST', '/internal/pagos', ['sistema'], (b, _, __, c) => idem(c, 'pagos', b, () => svc.registrarPago(b))); // webhook del procesador de pagos
route('POST', '/internal/prestamos/:id/gestiones', ['cobranza'], (b, p, __, c) => svc.registrarGestion(p.id, b, usr(c)!));
route('GET', '/internal/cobranza/avisos', ['cobranza'], (_, __, q) => svc.avisosCobranza(q.get('fecha') ?? undefined));
route('POST', '/internal/cobranza/enviar', ['cobranza'], () => svc.enviarAvisos());
route('GET', '/internal/cobranza/auto', ['cobranza'], () => svc.estadoEnvioAuto(ENVIO_AUTO));
route('GET', '/internal/cobranza/promesas', ['cobranza'], (_, __, q) => svc.reportePromesas(q.get('desde') ?? '', q.get('hasta') ?? ''));
route('GET', '/internal/reportes/pld', ['cumplimiento'], (_, __, q) => svc.reportePld(q.get('trimestre') ?? '', Number(q.get('tipoCambio'))));
route('GET', '/internal/cartera', LECTURA_CARTERA, (_, __, q) => svc.reporteCartera(q.get('fecha') ?? undefined));
route('GET', '/internal/aclaraciones', ['analista', 'cumplimiento'], (_, __, q) => svc.listarAclaraciones(q.get('estatus') ?? undefined));
route('POST', '/internal/aclaraciones/:id/atender', ['analista', 'cumplimiento'], (b, p, __, c) => svc.atenderAclaracion(p.id, b?.nota ?? '', usr(c)!));
route('POST', '/internal/aclaraciones/:id/responder', ['analista', 'cumplimiento'], (b, p, __, c) => svc.responderAclaracion(p.id, b, usr(c)!));
route('GET', '/internal/auditoria', [], (_, __, q) => svc.listarAuditoria(Number(q.get('limite') ?? 100)));

/** Pestañas del panel que ve cada rol. */
/** Envío automático diario de avisos (v0.18). Se prende con NORTI_COBRANZA_AUTO=1; apagado por omisión. */
export const ENVIO_AUTO = process.env.NORTI_COBRANZA_AUTO === '1';
export function iniciarEnvioAuto(cadaMs = 60_000) {
  const t = setInterval(() => {
    const r = svc.envioAutomatico();
    if (r) console.log(`[cobranza] envío automático ${r.fecha}:`, r.error ?? JSON.stringify(r.resultado));
  }, cadaMs);
  t.unref(); return t;
}
const PERMISOS: Record<auth.Rol, string[]> = {
  admin: ['solicitudes', 'cartera', 'cobranza', 'pld', 'une', 'auditoria'], analista: ['solicitudes', 'cartera', 'une'],
  cobranza: ['cartera', 'cobranza'], cumplimiento: ['solicitudes', 'cartera', 'pld', 'une'], sistema: [],
};

const readBody = (req: IncomingMessage) => new Promise<any>((ok, ko) => {
  let s = ''; req.on('data', c => (s += c)); req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { ko(new svc.ErrorNegocio('JSON inválido')); } });
});

export const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? '/', 'http://x');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key');
  res.setHeader('Access-Control-Expose-Headers', 'Idempotent-Replayed');
  if (req.method === 'OPTIONS') { res.end(); return; }
  for (const [m, rx, keys, acceso, h] of routes) {
    const match = req.method === m && url.pathname.match(rx);
    if (!match) continue;
    try {
      const params = Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]));
      const idemKey = req.headers['idempotency-key'];
      const ctx: Ctx = { tel: '', idemKey: Array.isArray(idemKey) ? idemKey[0] : idemKey };
      if (acceso === 'cliente') ctx.tel = auth.telefonoDeToken(req.headers.authorization);
      if (acceso === 'publico' && req.headers.authorization) { try { ctx.tel = auth.telefonoDeToken(req.headers.authorization); } catch { /* sesión opcional */ } }
      if (Array.isArray(acceso)) ctx.op = auth.autorizar(req.headers['x-norti-key'] as string | undefined, acceso);
      let out: unknown;
      try { out = await h(await readBody(req), params, url.searchParams, ctx); }
      finally { if (ctx.op && (m !== 'GET' || url.pathname.startsWith('/internal/reportes'))) svc.registrarAuditoria({ ...ctx.op, metodo: m, ruta: url.pathname }); }
      if (ctx.repetida) res.setHeader('Idempotent-Replayed', 'true');
      if (out && typeof out === 'object' && HTML in out) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Content-Security-Policy', (out as any).csp ?? "default-src 'none'; style-src 'unsafe-inline'");
        res.end((out as any)[HTML]); return;
      }
      res.end(JSON.stringify(out));
    } catch (e: any) {
      res.statusCode = e instanceof svc.ErrorNegocio || e instanceof auth.ErrorAuth ? e.status : 500;
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }
  res.statusCode = 404; res.end(JSON.stringify({ error: 'Ruta no encontrada' }));
});

if (import.meta.main ?? process.argv[1]?.endsWith('server.ts')) {
  const port = Number(process.env.PORT ?? 3000);
  server.listen(port, () => console.log(`norti-core escuchando en http://localhost:${port}`));
  if (ENVIO_AUTO) iniciarEnvioAuto();
}
