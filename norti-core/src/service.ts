// Lógica de negocio sobre un almacén en memoria. En producción: PostgreSQL (ver db/schema.sql).
import { randomUUID, createHash } from 'node:crypto';
import { round } from './money.ts';
import { PRODUCTOS, type Producto as Prod, type Frecuencia } from './products.ts';
import { tablaAmortizacion, pagoFijo } from './amortization.ts';
import { catDeTabla } from './cat.ts';
import { nuevaCuotaEstado, aplicarPago, devengarMora, pendienteCuota, estatusCuota, type CuotaEstado, type Aplicacion } from './payments.ts';
import { diasAtraso, esCarteraVencida } from './delinquency.ts';
import { evaluar, type DatosEvaluacion } from './scoring.ts';
import { crearStore, type Store } from './store.ts';
import { documentoContratacion, documentoEstadoCuenta } from './documentos.ts';
import { validarCurp } from './curp.ts';
import { reportePld as armarReportePld, csvRelevantes } from './pld.ts';
import { avisoDelDia, dentroDeHorario, fechaLocal, horaLocal, HORARIO, CALENDARIO, OPCIONALES, type Aviso } from './cobranza.ts';
import type { Cliente, Solicitud, Prestamo, Pago, Simulacion, Amortizacion, MetodoPago, Producto } from './types.ts';

type RegAviso = { clave: string; prestamoId: string; plantilla: string; telefono: string; mensaje?: string; enviadoEn: string; estatus: 'enviado' | 'simulado' | 'fallido'; error?: string };
export type Gestion = {
  id: string; prestamoId: string; fecha: string; usuario: string; canal: 'llamada' | 'mensaje' | 'app';
  resultado: 'contactado' | 'no_contesta' | 'promesa_pago' | 'numero_equivocado'; nota: string;
  promesa: { fecha: string; monto: number } | null;
};
export type Aclaracion = {
  id: string; folio: string; clienteId: string; prestamoId: string | null;
  tipo: 'aclaracion' | 'queja' | 'consulta'; motivo: string; descripcion: string;
  creada: string; fechaLimite: string; estatus: 'recibida' | 'en_atencion' | 'respondida';
  respuesta: string | null; procede: boolean | null;
  eventos: { fecha: string; estatus: Aclaracion['estatus']; nota?: string; usuario?: string }[];
};
type RegAuditoria = { id: string; fecha: string; usuario: string; rol: string; metodo: string; ruta: string };
type RegIdem = { huella: string; respuesta: unknown; creado: string };
type RegPrestamo = { p: Omit<Prestamo, 'saldoInsoluto' | 'saldoExigible' | 'montoLiquidacion' | 'proximoPago' | 'diasAtraso' | 'estatus'>; cuotas: CuotaEstado[] };
let store: Store = crearStore();
let db = abrir(store);
function abrir(st: Store) {
  return {
    clientes: st.tabla<Cliente>('clientes'),
    solicitudes: st.tabla<Solicitud>('solicitudes'),
    prestamos: st.tabla<RegPrestamo>('prestamos'),
    pagos: st.tabla<Pago>('pagos'),
    idempotencia: st.tabla<RegIdem>('idempotencia'),
    avisos: st.tabla<RegAviso>('avisos'),
    auditoria: st.tabla<RegAuditoria>('auditoria'),
    gestiones: st.tabla<Gestion>('gestiones'),
    aclaraciones: st.tabla<Aclaracion>('aclaraciones'),
  };
}
/** Cambia el almacenamiento (pruebas o arranque con otra base). */
export function usarStore(st: Store) { store.cerrar(); store = st; db = abrir(st); }

export class ErrorNegocio extends Error { status = 400; }
const req = <T>(x: T | undefined, msg: string): T => { if (x === undefined) { const e = new ErrorNegocio(msg); e.status = 404; throw e; } return x; };
const hoy = () => new Date().toISOString().slice(0, 10);

export function producto(id: string): Prod { return req(PRODUCTOS[id], 'Producto no encontrado'); }

export function listarProductos(): Producto[] {
  return Object.values(PRODUCTOS).map(p => {
    const s = simular({ productoId: p.id, monto: 10_000_00, plazo: 12, frecuencia: 'mensual' });
    return {
      id: p.id, nombre: p.nombre, montoMin: p.montoMin, montoMax: p.montoMax, plazos: p.plazos,
      tasaAnualSinIva: p.tasaAnual, comisionAperturaPct: p.comisionApertura, catInformativo: s.cat,
    };
  });
}

export function simular(i: { productoId: string; monto: number; plazo: number; frecuencia: Frecuencia; fecha?: string }): Simulacion {
  const prod = producto(i.productoId);
  if (!Number.isInteger(i.monto) || i.monto < prod.montoMin || i.monto > prod.montoMax) throw new ErrorNegocio('Monto fuera de rango');
  if (!prod.plazos[i.frecuencia]?.includes(i.plazo)) throw new ErrorNegocio('Plazo no disponible para esa frecuencia');
  const tabla = tablaAmortizacion({ monto: i.monto, tasaAnual: prod.tasaAnual, iva: prod.iva, plazo: i.plazo, frecuencia: i.frecuencia, fechaDesembolso: i.fecha ?? hoy() });
  const comision = round(i.monto * prod.comisionApertura);
  const comisionConIva = comision + round(comision * prod.iva);
  const cat = catDeTabla(tabla, i.monto, comision, i.frecuencia);
  return {
    productoId: prod.id, monto: i.monto, plazo: i.plazo, frecuencia: i.frecuencia,
    pago: pagoFijo(i.monto, prod.tasaAnual, prod.iva, i.plazo, i.frecuencia),
    totalAPagar: tabla.reduce((a, c) => a + c.pago, 0),
    comisionApertura: comisionConIva, montoDispersado: i.monto - comisionConIva,
    tasaAnual: prod.tasaAnual, cat: Math.round(cat * 1000) / 1000,
    tabla: tabla.map(c => ({ numero: c.numero, fecha: c.fecha, capital: c.capital, interes: c.interes, iva: c.ivaInteres, total: c.pago })),
  };
}

export function crearCliente(c: Omit<Cliente, 'id' | 'estatusKyc'>, hoyStr = hoy()): Cliente {
  const nombre = String(c.nombre ?? '').trim().replace(/\s+/g, ' ');
  if (nombre.length < 5 || !/^[\p{L}' .-]+$/u.test(nombre) || nombre.split(' ').length < 2) throw new ErrorNegocio('Escribe tu nombre completo, como aparece en tu INE');
  const curp = String(c.curp ?? '').trim().toUpperCase();
  const v = validarCurp(curp);
  if (!v.ok) throw new ErrorNegocio(v.error);
  const fechaNacimiento = c.fechaNacimiento || v.fechaNacimiento;
  if (fechaNacimiento !== v.fechaNacimiento) throw new ErrorNegocio('La fecha de nacimiento no coincide con tu CURP');
  const edad = Math.floor((Date.parse(hoyStr) - Date.parse(fechaNacimiento)) / (365.25 * 86_400_000));
  if (edad < 18) throw new ErrorNegocio('Debes ser mayor de edad');
  const email = String(c.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new ErrorNegocio('Correo electrónico inválido');
  if (!Number.isInteger(c.ingresoMensual) || c.ingresoMensual <= 0 || c.ingresoMensual > 10_000_000_00) throw new ErrorNegocio('Ingreso mensual inválido');
  const rfc = c.rfc ? String(c.rfc).trim().toUpperCase() : null;
  if (rfc && !/^[A-ZÑ&]{4}\d{6}[A-Z\d]{3}$/.test(rfc)) throw new ErrorNegocio('RFC inválido');
  for (const x of db.clientes.values()) {
    if (x.curp === curp) throw new ErrorNegocio('Ya existe una cuenta con esa CURP');
    if (x.telefono === c.telefono) throw new ErrorNegocio('Ya existe una cuenta con ese teléfono');
  }
  // Solo campos conocidos (no se copia lo que mande la app de más).
  const cliente: Cliente = { id: randomUUID(), nombre, curp, rfc, telefono: c.telefono, email, estatusKyc: 'pendiente', fechaNacimiento, ingresoMensual: c.ingresoMensual };
  db.clientes.set(cliente.id, cliente);
  return cliente;
}

/** Revisa la CURP sin crear nada (la app la usa para llenar la fecha de nacimiento). */
export const revisarCurp = (curp: string) => validarCurp(curp);

export const clientePorTelefono = (tel: string) => [...db.clientes.values()].find(c => c.telefono === tel) ?? null;

// --- Propiedad de recursos: la app solo puede ver lo del cliente dueño del teléfono verificado ---
export class ErrorAcceso extends ErrorNegocio { status = 403; }
const dueno = (clienteId: string, tel: string) => {
  if (db.clientes.get(clienteId)?.telefono !== tel) throw new ErrorAcceso('No tienes acceso a este recurso');
};
export const verificarCliente = (clienteId: string, tel: string) => dueno(clienteId, tel);
export const verificarSolicitud = (id: string, tel: string) => dueno(obtenerSolicitud(id).clienteId, tel);
export const verificarPrestamo = (id: string, tel: string) => dueno(req(db.prestamos.get(id), 'Préstamo no encontrado').p.clienteId, tel);

/**
 * Identidad verificada por un analista (mientras no hay proveedor de INE/selfie). La nota es obligatoria y queda en el expediente.
 * Las solicitudes del cliente que esperaban esta verificación pasan a `kyc_ok` (la app lo muestra como paso cumplido).
 */
export function aprobarKyc(clienteId: string, nota: string, usuario?: string) {
  return store.transaccion(() => {
    const c = req(db.clientes.get(clienteId), 'Cliente no encontrado');
    if (!String(nota ?? '').trim()) throw new ErrorNegocio('Escribe cómo verificaste la identidad (queda en el expediente)');
    if (c.estatusKyc !== 'aprobado') {
      c.estatusKyc = 'aprobado';
      c.kyc = { fecha: new Date().toISOString(), metodo: 'manual', nota: String(nota).trim(), ...(usuario ? { usuario } : {}) };
      db.clientes.set(c.id, c);
    }
    for (const s of db.solicitudes.values()) if (s.clienteId === c.id && s.estatus === 'enviada') mover(s, 'kyc_ok', 'Identidad verificada: ' + String(nota).trim(), usuario);
    return c;
  });
}

const mover = (s: Solicitud, estatus: Solicitud['estatus'], nota?: string, usuario?: string) => {
  s.estatus = estatus; s.timeline.push({ estatus, fecha: new Date().toISOString(), nota, ...(usuario ? { usuario } : {}) });
  db.solicitudes.set(s.id, s);
};

const EN_PROCESO: Solicitud['estatus'][] = ['borrador', 'enviada', 'kyc_ok', 'en_revision', 'aprobada', 'firmada'];

export function crearSolicitud(i: { clienteId: string; productoId: string; monto: number; plazo: number; frecuencia: Frecuencia; aceptaDocumentos?: boolean }): Solicitud {
  const cliente = req(db.clientes.get(i.clienteId), 'Cliente no encontrado');
  const sim = simular(i); // valida monto y plazo
  if (db.solicitudes.values().some(x => x.clienteId === i.clienteId && EN_PROCESO.includes(x.estatus)))
    throw new ErrorNegocio('Ya tienes una solicitud en proceso');
  // Solo los campos conocidos: lo demás que mande el cliente se ignora.
  const s: Solicitud = { id: randomUUID(), clienteId: i.clienteId, productoId: i.productoId, monto: i.monto, plazo: i.plazo, frecuencia: i.frecuencia,
    estatus: 'borrador', motivo: null, timeline: [], aceptacion: null };
  if (i.aceptaDocumentos === true) {
    // Evidencia de lo que aceptó: huella de los documentos exactos que se le mostraron (misma simulación, nombre y fecha).
    const fecha = new Date().toISOString();
    const html = documentoContratacion({ sim, fecha: fecha.slice(0, 10), cliente });
    s.aceptacion = { fecha, documentosSha256: createHash('sha256').update(html).digest('hex') };
  }
  mover(s, 'enviada', s.aceptacion ? 'Documentos aceptados y firmados en la app' : undefined);
  return s;
}

export const listarSolicitudesCliente = (clienteId: string) =>
  db.solicitudes.values().filter(s => s.clienteId === clienteId).sort((a, b) => (b.timeline[0]?.fecha ?? '').localeCompare(a.timeline[0]?.fecha ?? ''));

export const obtenerSolicitud = (id: string) => req(db.solicitudes.get(id), 'Solicitud no encontrada');

/** Evalúa con datos de buró/PLD (en producción vienen de los proveedores). */
/** Valida los datos de buró/PLD que captura el analista o manda el proveedor (solo campos conocidos). */
function leerDatosEvaluacion(x: any): Omit<DatosEvaluacion, 'ingresoMensual' | 'edad'> {
  const deuda = x?.deudaMensualActual, score = x?.scoreBuro ?? null, ant = x?.antiguedadEmpleoMeses, pld = x?.enListasPLD;
  if (!Number.isInteger(deuda) || deuda < 0) throw new ErrorNegocio('Deuda mensual inválida (en centavos, 0 o más)');
  if (score !== null && (!Number.isInteger(score) || score < 300 || score > 850)) throw new ErrorNegocio('Score de buró inválido (300 a 850, o vacío si no tiene historial)');
  if (!Number.isInteger(ant) || ant < 0 || ant > 720) throw new ErrorNegocio('Antigüedad laboral inválida (meses)');
  if (typeof pld !== 'boolean') throw new ErrorNegocio('Indica si hay coincidencia en listas PLD');
  return { deudaMensualActual: deuda, scoreBuro: score, antiguedadEmpleoMeses: ant, enListasPLD: pld };
}

export function evaluarSolicitud(id: string, datosCrudos: unknown, usuario?: string) {
  return store.transaccion(() => {
  const s = obtenerSolicitud(id);
  const c = req(db.clientes.get(s.clienteId), 'Cliente no encontrado');
  if (!['enviada', 'kyc_ok'].includes(s.estatus)) throw new ErrorNegocio('La solicitud ya fue evaluada');
  if (c.estatusKyc !== 'aprobado') throw new ErrorNegocio('KYC pendiente');
  const datos = leerDatosEvaluacion(datosCrudos);
  if (s.estatus === 'enviada') mover(s, 'kyc_ok', undefined, usuario);
  const edad = Math.floor((Date.now() - new Date(c.fechaNacimiento).getTime()) / (365.25 * 86_400_000));
  const r = evaluar(producto(s.productoId), s.monto, s.plazo, s.frecuencia, { ...datos, ingresoMensual: c.ingresoMensual, edad });
  s.motivo = r.motivos.join('; ') || null;
  mover(s, r.decision === 'preaprobada' ? 'aprobada' : r.decision === 'rechazada' ? 'rechazada' : 'en_revision', s.motivo ?? undefined, usuario);
  return { solicitud: s, evaluacion: r };
  });
}

// --- Lo que ve la app: sin notas internas (motivos de buró/PLD, notas del analista). Avisar al cliente de una alerta PLD está prohibido. ---
export const vistaSolicitudCliente = (s: Solicitud) => ({ ...s, motivo: null, timeline: s.timeline.map(t => ({ estatus: t.estatus, fecha: t.fecha })) });
export const vistaCliente = (c: Cliente | null) => c && { ...c, kyc: c.kyc ? { fecha: c.kyc.fecha, metodo: c.kyc.metodo } : null };

/** Decisión del analista sobre una solicitud que el motor mandó a revisión. La nota es obligatoria (queda en el expediente). */
export function aprobarManual(id: string, nota: string, usuario?: string) {
  const s = obtenerSolicitud(id);
  if (s.estatus !== 'en_revision') throw new ErrorNegocio('Solo se aprueban a mano solicitudes en revisión');
  if (!nota?.trim()) throw new ErrorNegocio('Escribe el motivo de la decisión');
  mover(s, 'aprobada', nota.trim(), usuario);
}
export function rechazarManual(id: string, nota: string, usuario?: string) {
  const s = obtenerSolicitud(id);
  if (!['enviada', 'kyc_ok', 'en_revision'].includes(s.estatus)) throw new ErrorNegocio('La solicitud ya no se puede rechazar');
  if (!nota?.trim()) throw new ErrorNegocio('Escribe el motivo de la decisión');
  s.motivo = nota.trim();
  mover(s, 'rechazada', nota.trim(), usuario);
}
export function firmar(id: string, usuario?: string) {
  const s = obtenerSolicitud(id);
  if (s.estatus !== 'aprobada') throw new ErrorNegocio('La solicitud no está aprobada');
  mover(s, 'firmada', undefined, usuario);
}

export function dispersar(solicitudId: string, fecha = hoy()): Prestamo {
  return store.transaccion(() => {
  const s = obtenerSolicitud(solicitudId);
  if (s.estatus !== 'firmada') throw new ErrorNegocio('Falta la firma del contrato');
  const sim = simular({ ...s, fecha });
  const prod = producto(s.productoId);
  const tabla = tablaAmortizacion({ monto: s.monto, tasaAnual: prod.tasaAnual, iva: prod.iva, plazo: s.plazo, frecuencia: s.frecuencia, fechaDesembolso: fecha });
  const id = randomUUID();
  db.prestamos.set(id, {
    p: { id, solicitudId, clienteId: s.clienteId, productoId: s.productoId, monto: s.monto, montoDispersado: sim.montoDispersado,
      tasaAnual: prod.tasaAnual, cat: sim.cat, frecuencia: s.frecuencia, plazo: s.plazo, fechaDispersion: fecha },
    cuotas: tabla.map(nuevaCuotaEstado),
  });
  mover(s, 'dispersada');
  return obtenerPrestamo(id, fecha);
  });
}

export function obtenerPrestamo(id: string, fecha = hoy()): Prestamo {
  const r = req(db.prestamos.get(id), 'Préstamo no encontrado');
  devengarMora(r.cuotas, fecha, producto(r.p.productoId));
  db.prestamos.set(id, r); // guarda moratorios devengados
  const saldoInsoluto = r.cuotas.reduce((a, c) => a + c.capital - c.pagadoCapital, 0);
  const saldoExigible = r.cuotas.filter(c => c.fecha <= fecha).reduce((a, c) => a + pendienteCuota(c), 0);
  const prox = r.cuotas.find(c => pendienteCuota(c) > 0);
  const dias = diasAtraso(r.cuotas, fecha);
  // Monto para liquidar hoy: lo exigible + capital de las cuotas futuras (igual a como aplica el pago anticipado
  // en payments.ts). No cobra interés devengado del periodo en curso: decisión de producto pendiente.
  const montoLiquidacion = saldoExigible + r.cuotas.filter(c => c.fecha > fecha)
    .reduce((a, c) => a + (c.pagadoCapital === 0 && c.pagadoInteres === 0 ? c.capital : pendienteCuota(c)), 0);
  return {
    ...r.p, saldoInsoluto, saldoExigible, montoLiquidacion,
    proximoPago: prox ? { fecha: prox.fecha, monto: prox.fecha <= fecha ? saldoExigible : pendienteCuota(prox) } : null,
    diasAtraso: dias,
    estatus: saldoInsoluto === 0 && !prox ? 'liquidado' : esCarteraVencida(dias) ? 'vencido' : 'vigente',
  };
}

export const listarPrestamos = (clienteId: string) =>
  [...db.prestamos.values()].filter(r => r.p.clienteId === clienteId).map(r => obtenerPrestamo(r.p.id));

export function amortizacion(id: string, fecha = hoy()): Amortizacion[] {
  const r = req(db.prestamos.get(id), 'Préstamo no encontrado');
  return r.cuotas.map(c => ({ prestamoId: id, numero: c.numero, fecha: c.fecha, capital: c.capital, interes: c.interes,
    iva: c.ivaInteres, total: c.pago, estatus: estatusCuota(c, fecha) }));
}

/** Dígito verificador de CLABE (pesos 3-7-1, módulo 10). */
export function digitoClabe(base17: string) {
  const pesos = [3, 7, 1];
  const suma = [...base17].reduce((a, d, i) => a + (Number(d) * pesos[i % 3]) % 10, 0);
  return String((10 - (suma % 10)) % 10);
}
export const clabeValida = (c: string) => /^\d{18}$/.test(c) && digitoClabe(c.slice(0, 17)) === c[17];

/** Dígitos estables derivados del préstamo (en producción los asigna STP / el agregador de efectivo). */
const digitos = (semilla: string, n: number) => {
  const h = createHash('sha256').update(semilla).digest();
  return [...h].map(b => String(b % 10)).join('').slice(0, n);
};

/**
 * Genera una referencia de pago. En producción: CLABE referenciada de STP (646 = STP, 180 = plaza) y
 * referencia de efectivo del agregador (OXXO Pay/Paynet). `concepto`: 'cuota' (próximo pago) o 'liquidacion'.
 */
export function referenciaPago(prestamoId: string, metodo: MetodoPago, concepto: 'cuota' | 'liquidacion' = 'cuota') {
  const p = obtenerPrestamo(prestamoId);
  if (!['spei', 'oxxo', 'domiciliacion'].includes(metodo)) throw new ErrorNegocio('Método de pago inválido');
  if (!['cuota', 'liquidacion'].includes(concepto)) throw new ErrorNegocio('Concepto inválido');
  const base = '646180' + digitos(prestamoId, 11);
  const referencia = metodo === 'spei' ? base + digitoClabe(base) : metodo === 'oxxo' ? '93' + digitos('oxxo:' + prestamoId, 12) : `DOM-${digitos(prestamoId, 8)}`;
  return { prestamoId, metodo, concepto, referencia,
    montoSugerido: concepto === 'liquidacion' ? p.montoLiquidacion : p.proximoPago?.monto ?? 0,
    vigencia: concepto === 'liquidacion' ? hoy() : p.proximoPago?.fecha ?? null };
}

/** Registra y aplica un pago conciliado (llega por webhook del procesador de pagos). */
export function registrarPago(i: { prestamoId: string; monto: number; metodo: MetodoPago; referencia: string; folio?: string | null; fecha?: string; modo?: 'anticipado' | 'adelantado' }) {
  if (!Number.isInteger(i.monto) || i.monto <= 0) throw new ErrorNegocio('Monto inválido');
  const fecha = i.fecha ?? hoy();
  const folio = i.folio ? String(i.folio).trim() : null;
  return store.transaccion(() => {
    const r = req(db.prestamos.get(i.prestamoId), 'Préstamo no encontrado');
    // Un mismo movimiento bancario (clave de rastreo SPEI / folio OXXO) solo se aplica una vez.
    if (folio) {
      const previo = db.pagos.values().find(p => p.metodo === i.metodo && p.folio === folio);
      if (previo) {
        if (previo.prestamoId !== i.prestamoId || previo.monto !== i.monto) throw new ErrorConflicto('Ese folio ya se aplicó a otro préstamo o con otro monto');
        return { pago: previo, aplicacion: null, prestamo: obtenerPrestamo(previo.prestamoId, fecha), duplicado: true };
      }
    }
    const res = aplicarPago({ cuotas: r.cuotas, monto: i.monto, fecha, prod: producto(r.p.productoId), tasaAnual: r.p.tasaAnual, frecuencia: r.p.frecuencia, modo: i.modo });
    r.cuotas = res.cuotas;
    const pago: Pago = { id: randomUUID(), prestamoId: i.prestamoId, monto: i.monto, metodo: i.metodo, referencia: i.referencia, folio, fecha, aplicado: true };
    db.prestamos.set(r.p.id, r);
    db.pagos.set(pago.id, pago);
    return { pago, aplicacion: res.aplicacion, prestamo: obtenerPrestamo(i.prestamoId, fecha), duplicado: false };
  });
}

export class ErrorConflicto extends ErrorNegocio { status = 409; }

/**
 * Idempotencia (encabezado `Idempotency-Key`): si la misma operación llega dos veces con la misma llave, la segunda
 * regresa la respuesta guardada sin volver a ejecutarse. Misma llave con otro cuerpo → 409. Si la operación falla no
 * se guarda nada, así que se puede reintentar. La llave queda guardada junto con el resultado en la misma transacción.
 */
export function idempotente<T>(alcance: string, clave: string | undefined, cuerpo: unknown, fn: () => T): { respuesta: T; repetida: boolean } {
  if (clave === undefined) return { respuesta: fn(), repetida: false };
  if (!/^[A-Za-z0-9_.:-]{8,200}$/.test(clave)) throw new ErrorNegocio('Idempotency-Key inválida (8 a 200 caracteres: letras, números, _ . : -)');
  const id = `${alcance}|${clave}`;
  const huella = createHash('sha256').update(JSON.stringify(cuerpo ?? null)).digest('hex');
  return store.transaccion(() => {
    const previo = db.idempotencia.get(id);
    if (previo) {
      if (previo.huella !== huella) throw new ErrorConflicto('Esa Idempotency-Key ya se usó con otros datos');
      return { respuesta: previo.respuesta as T, repetida: true };
    }
    const respuesta = fn();
    db.idempotencia.set(id, { huella, respuesta, creado: new Date().toISOString() });
    return { respuesta, repetida: false };
  });
}

export const listarPagos = (prestamoId: string) => [...db.pagos.values()].filter(p => p.prestamoId === prestamoId);

// --- Consultas del panel interno ---
const bucket = (dias: number) => dias === 0 ? 'al_corriente' : dias < 30 ? '1-29' : dias < 60 ? '30-59' : dias < 90 ? '60-89' : '90+';

export function listarSolicitudes(estatus?: string) {
  return db.solicitudes.values()
    .filter(s => !estatus || s.estatus === estatus)
    .map(s => {
      const c = db.clientes.get(s.clienteId);
      const sim = simular({ productoId: s.productoId, monto: s.monto, plazo: s.plazo, frecuencia: s.frecuencia });
      return { ...s, clienteNombre: c?.nombre ?? '', estatusKyc: c?.estatusKyc ?? 'pendiente', telefono: c?.telefono ?? '', ingresoMensual: c?.ingresoMensual ?? 0, pagoEstimado: sim.pago,
        relacionPagoIngreso: c?.ingresoMensual ? Math.round(1000 * sim.pago / c.ingresoMensual) / 1000 : null,
        creada: s.timeline[0]?.fecha ?? null };
    })
    .sort((a, b) => (b.creada ?? '').localeCompare(a.creada ?? ''));
}

export function listarCartera(fecha = hoy()) {
  return db.prestamos.values().map(r => {
    const p = obtenerPrestamo(r.p.id, fecha);
    const c = db.clientes.get(p.clienteId);
    return { ...p, clienteNombre: c?.nombre ?? '', telefono: c?.telefono ?? '', bucket: bucket(p.diasAtraso) };
  }).sort((a, b) => b.diasAtraso - a.diasAtraso || b.saldoInsoluto - a.saldoInsoluto);
}

export function detallePrestamoInterno(id: string, fecha = hoy()) {
  const prestamo = obtenerPrestamo(id, fecha);
  return { prestamo, cliente: db.clientes.get(prestamo.clienteId) ?? null, solicitud: db.solicitudes.get(prestamo.solicitudId) ?? null,
    amortizacion: amortizacion(id, fecha), pagos: listarPagos(id).sort((a, b) => b.fecha.localeCompare(a.fecha)),
    gestiones: listarGestiones(id), promesaVigente: promesaVigente(id, fecha) };
}

/** Reporte de cartera para el panel interno: saldos por bucket de mora. */
export function reporteCartera(fecha = hoy()) {
  const out: Record<string, { prestamos: number; saldo: number }> = {};
  for (const r of db.prestamos.values()) {
    const p = obtenerPrestamo(r.p.id, fecha);
    const b = bucket(p.diasAtraso);
    out[b] ??= { prestamos: 0, saldo: 0 };
    out[b].prestamos++; out[b].saldo += p.saldoInsoluto;
  }
  return out;
}

/** Carátula, tabla y resumen del contrato de un préstamo contratado (con su tabla original y fecha de dispersión). */
export function documentoPrestamo(id: string) {
  const r = req(db.prestamos.get(id), 'Préstamo no encontrado');
  const sim = simular({ productoId: r.p.productoId, monto: r.p.monto, plazo: r.p.plazo, frecuencia: r.p.frecuencia, fecha: r.p.fechaDispersion });
  // Si la tasa del producto cambia después de contratar, la carátula debe salir de la tabla guardada, no de una simulación nueva.
  if (sim.tasaAnual !== r.p.tasaAnual) throw new ErrorNegocio('La tasa del producto cambió desde la contratación');
  const cliente = db.clientes.get(r.p.clienteId) ?? null;
  return documentoContratacion({ sim, fecha: r.p.fechaDispersion, cliente, folio: 'NRT-' + id.slice(0, 8).toUpperCase(), esPrestamo: true });
}

// --- Cobranza: recordatorios y avisos de atraso (reglas en cobranza.ts) ---
export type EnviarMensaje = (telefono: string, mensaje: string) => void;
let enviarMensaje: EnviarMensaje | null = null; // sin proveedor de SMS/WhatsApp los envíos quedan como "simulado"
export const configurarMensajeria = (f: EnviarMensaje | null) => { enviarMensaje = f; };

/** Avisos que tocan en la fecha dada, con su envío si ya se hizo. */
export function avisosCobranza(fecha = fechaLocal(new Date())): (Aviso & { envio: RegAviso | null })[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new ErrorNegocio('Fecha inválida (AAAA-MM-DD)');
  const out: (Aviso & { envio: RegAviso | null })[] = [];
  for (const r of db.prestamos.values()) {
    const p = obtenerPrestamo(r.p.id, fecha);
    const c = db.clientes.get(p.clienteId);
    if (p.estatus === 'liquidado' || !c) continue;
    const cuotas = req(db.prestamos.get(p.id), 'Préstamo no encontrado').cuotas.map(q => ({ numero: q.numero, fecha: q.fecha, pendiente: pendienteCuota(q) }));
    const a = avisoDelDia({ prestamoId: p.id, clienteId: c.id, nombre: c.nombre, telefono: c.telefono, cuotas, diasAtraso: p.diasAtraso, saldoExigible: p.saldoExigible }, fecha);
    if (!a) continue;
    if (c.avisos?.recordatorios === false && (OPCIONALES as readonly string[]).includes(a.plantilla)) continue; // el cliente los apagó
    if (CALENDARIO[a.plantilla] > 0 && promesaVigente(p.id, fecha)) continue; // tiene promesa de pago vigente: no se le presiona
    if (CALENDARIO[a.plantilla] > 0 && aclaracionAbierta(p.id)) continue; // aclaración en curso sobre este préstamo: no se le cobra mientras se resuelve
    out.push({ ...a, envio: db.avisos.get(a.clave) ?? null });
  }
  return out.sort((x, y) => CALENDARIO[y.plantilla] - CALENDARIO[x.plantilla]); // los más atrasados primero
}

/**
 * Manda los avisos de hoy (día de Monterrey). Solo dentro del horario de Norti y una sola vez por aviso:
 * si el operador vuelve a presionar, o el proceso corre dos veces, no se repiten mensajes.
 */
export function enviarAvisos(ahora = new Date()) {
  if (!dentroDeHorario(ahora)) throw new ErrorNegocio(`Fuera del horario de envío (${HORARIO.desde}:00 a ${HORARIO.hasta}:00, hora de Monterrey)`);
  const fecha = fechaLocal(ahora);
  const r = { fecha, enviados: 0, simulados: 0, yaEnviados: 0, fallidos: 0 };
  for (const a of avisosCobranza(fecha)) {
    if (a.envio && a.envio.estatus !== 'fallido') { r.yaEnviados++; continue; }
    const reg: RegAviso = { clave: a.clave, prestamoId: a.prestamoId, plantilla: a.plantilla, telefono: a.telefono, mensaje: a.mensaje, enviadoEn: ahora.toISOString(), estatus: 'simulado' };
    try { if (enviarMensaje) { enviarMensaje(a.telefono, a.mensaje); reg.estatus = 'enviado'; } }
    catch (e) { reg.estatus = 'fallido'; reg.error = String((e as Error).message ?? e); }
    db.avisos.set(a.clave, reg);
    r[reg.estatus === 'enviado' ? 'enviados' : reg.estatus === 'simulado' ? 'simulados' : 'fallidos']++;
  }
  return r;
}

// --- Cobranza, tercera parte (v0.18): envío automático diario y seguimiento de promesas ---
/** Hora local (Monterrey) a partir de la cual corre el envío automático. Dentro de HORARIO. */
export const HORA_ENVIO_AUTO = 10;
let corridaAuto: { fecha: string; en: string; resultado: ReturnType<typeof enviarAvisos> | null; error?: string } | null = null;
export const estadoEnvioAuto = (activo: boolean) => ({ activo, hora: HORA_ENVIO_AUTO, zona: HORARIO.zona, ultimaCorrida: corridaAuto });
export const _reiniciarEnvioAuto = () => { corridaAuto = null; };

/**
 * La llama un reloj cada minuto. Manda los avisos del día una sola vez, a partir de las 10:00 de Monterrey y antes del
 * cierre del horario. Si el proceso se reinicia y corre otra vez, enviarAvisos no repite mensajes ya mandados.
 */
export function envioAutomatico(ahora = new Date()) {
  const fecha = fechaLocal(ahora);
  if (corridaAuto?.fecha === fecha || horaLocal(ahora) < HORA_ENVIO_AUTO || !dentroDeHorario(ahora)) return null;
  corridaAuto = { fecha, en: ahora.toISOString(), resultado: null };
  try { corridaAuto.resultado = enviarAvisos(ahora); }
  catch (e) { corridaAuto.error = String((e as Error).message ?? e); }
  registrarAuditoria({ usuario: 'reloj-cobranza', rol: 'sistema', metodo: 'AUTO', ruta: '/internal/cobranza/enviar' });
  return corridaAuto;
}

export type EstadoPromesa = 'vigente' | 'cumplida' | 'parcial' | 'incumplida' | 'reemplazada';
/**
 * Promesas de pago cuya fecha cae entre desde y hasta, con lo que el cliente pagó desde que prometió hasta la fecha
 * prometida. Una promesa sin cumplir que fue sustituida por otra antes de su fecha cuenta como "reemplazada" y no entra
 * en la tasa de cumplimiento.
 */
export function reportePromesas(desde: string, hasta: string, hoy = fechaLocal(new Date())) {
  const f = /^\d{4}-\d{2}-\d{2}$/;
  if (!f.test(desde) || !f.test(hasta) || desde > hasta) throw new ErrorNegocio('Periodo inválido (desde y hasta en AAAA-MM-DD)');
  const todas = db.gestiones.values().filter(g => g.promesa);
  const filas = todas.filter(g => g.promesa!.fecha >= desde && g.promesa!.fecha <= hasta).map(g => {
    const pr = g.promesa!, hecha = fechaLocal(new Date(g.fecha));
    const pagado = listarPagos(g.prestamoId).filter(x => x.fecha >= hecha && x.fecha <= pr.fecha).reduce((a, x) => a + x.monto, 0);
    const despues = todas.some(o => o.id !== g.id && o.prestamoId === g.prestamoId && o.fecha > g.fecha && fechaLocal(new Date(o.fecha)) <= pr.fecha);
    const estado: EstadoPromesa = pagado >= pr.monto ? 'cumplida' : despues ? 'reemplazada' : pr.fecha >= hoy ? 'vigente' : pagado > 0 ? 'parcial' : 'incumplida';
    const r = db.prestamos.get(g.prestamoId); const c = r && db.clientes.get(r.p.clienteId);
    return { gestionId: g.id, prestamoId: g.prestamoId, clienteNombre: c?.nombre ?? '', telefono: c?.telefono ?? '', hecha, canal: g.canal,
      usuario: g.usuario, fecha: pr.fecha, monto: pr.monto, pagado, estado };
  }).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hecha.localeCompare(b.hecha));
  const cuenta = (e: EstadoPromesa) => filas.filter(x => x.estado === e).length;
  const resueltas = filas.filter(x => ['cumplida', 'parcial', 'incumplida'].includes(x.estado));
  const tasa = (l: typeof filas) => { const n = l.filter(x => ['cumplida', 'parcial', 'incumplida'].includes(x.estado)); return n.length ? Math.round(1000 * n.filter(x => x.estado === 'cumplida').length / n.length) / 10 : null; };
  const grupos = (k: (x: typeof filas[number]) => string) => [...new Set(filas.map(k))].map(g => { const l = filas.filter(x => k(x) === g); return { grupo: g, promesas: l.length, tasaCumplimiento: tasa(l) }; });
  return {
    desde, hasta, hoy,
    resumen: { promesas: filas.length, cumplidas: cuenta('cumplida'), parciales: cuenta('parcial'), incumplidas: cuenta('incumplida'), vigentes: cuenta('vigente'), reemplazadas: cuenta('reemplazada'),
      tasaCumplimiento: tasa(filas), montoPrometido: resueltas.reduce((a, x) => a + x.monto, 0), montoPagado: resueltas.reduce((a, x) => a + Math.min(x.pagado, x.monto), 0) },
    porOrigen: grupos(x => x.canal === 'app' ? 'Desde la app' : x.usuario),
    promesas: filas,
  };
}

// --- PLD: reporte trimestral de operaciones relevantes y alertas (reglas en pld.ts) ---
export function reportePld(trimestre: string, tipoCambio: number) {
  const ops = db.pagos.values().flatMap(p => {
    const r = db.prestamos.get(p.prestamoId); const c = r && db.clientes.get(r.p.clienteId);
    return c ? [{ pagoId: p.id, prestamoId: p.prestamoId, clienteId: c.id, nombre: c.nombre, curp: c.curp, fecha: p.fecha, monto: p.monto, metodo: p.metodo }] : [];
  });
  const prestamos = db.prestamos.values().flatMap(r => {
    const c = db.clientes.get(r.p.clienteId);
    return c ? [{ prestamoId: r.p.id, clienteId: c.id, nombre: c.nombre, monto: r.p.monto, fechaDispersion: r.p.fechaDispersion }] : [];
  });
  try {
    const rep = armarReportePld(ops, prestamos, trimestre, tipoCambio);
    return { ...rep, csv: csvRelevantes(rep) };
  } catch (e) { throw new ErrorNegocio((e as Error).message); }
}

// --- Bitácora de auditoría: quién hizo cada acción interna (v0.13). En PostgreSQL: tabla de solo inserción. ---
export function registrarAuditoria(a: Omit<RegAuditoria, 'id' | 'fecha'>) {
  const r: RegAuditoria = { id: randomUUID(), fecha: new Date().toISOString(), usuario: a.usuario, rol: a.rol, metodo: a.metodo, ruta: a.ruta };
  db.auditoria.set(r.id, r);
}
export const listarAuditoria = (limite = 100) =>
  db.auditoria.values().reverse().sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, Math.min(Math.max(1, limite || 100), 500));

// --- Gestiones de cobranza (llamadas y mensajes del equipo) y promesas de pago (v0.14) ---
export const MAX_GESTIONES_DIA = 3; // por préstamo, para no hostigar al cliente
const CANALES = ['llamada', 'mensaje'] as const;
const RESULTADOS = ['contactado', 'no_contesta', 'promesa_pago', 'numero_equivocado'] as const;

export const listarGestiones = (prestamoId: string) =>
  db.gestiones.values().filter(g => g.prestamoId === prestamoId).sort((a, b) => b.fecha.localeCompare(a.fecha));

/** Promesa de pago cuya fecha aún no pasa (la más reciente manda). */
export function promesaVigente(prestamoId: string, fecha = fechaLocal(new Date())) {
  const g = listarGestiones(prestamoId).find(x => x.promesa);
  return g?.promesa && g.promesa.fecha >= fecha ? g.promesa : null;
}

export function registrarGestion(prestamoId: string, x: any, usuario: string, ahora = new Date()): Gestion {
  return store.transaccion(() => {
    const hoyLocal = fechaLocal(ahora);
    const p = obtenerPrestamo(prestamoId, hoyLocal);
    if (p.estatus === 'liquidado') throw new ErrorNegocio('El préstamo ya está liquidado');
    const canal = x?.canal, resultado = x?.resultado, nota = String(x?.nota ?? '').trim();
    if (!CANALES.includes(canal)) throw new ErrorNegocio('Canal inválido (llamada o mensaje)');
    if (!RESULTADOS.includes(resultado)) throw new ErrorNegocio('Resultado inválido');
    if (!nota) throw new ErrorNegocio('Escribe una nota de la gestión');
    if (!dentroDeHorario(ahora)) throw new ErrorNegocio(`Fuera del horario de cobranza (${HORARIO.desde}:00 a ${HORARIO.hasta}:00, hora de Monterrey)`);
    const delDia = listarGestiones(prestamoId).filter(g => fechaLocal(new Date(g.fecha)) === hoyLocal).length;
    if (delDia >= MAX_GESTIONES_DIA) throw new ErrorNegocio(`Ya hay ${MAX_GESTIONES_DIA} gestiones hoy con este cliente; intenta mañana`);
    let promesa: Gestion['promesa'] = null;
    if (resultado === 'promesa_pago') {
      const f = String(x?.promesa?.fecha ?? ''), m = x?.promesa?.monto;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || f < hoyLocal) throw new ErrorNegocio('La fecha de la promesa debe ser hoy o después');
      if (Math.round((Date.parse(f) - Date.parse(hoyLocal)) / 86_400_000) > 30) throw new ErrorNegocio('La promesa no puede ser a más de 30 días');
      if (!Number.isInteger(m) || m <= 0 || m > p.montoLiquidacion) throw new ErrorNegocio('Monto de la promesa inválido');
      promesa = { fecha: f, monto: m };
    }
    const g: Gestion = { id: randomUUID(), prestamoId, fecha: ahora.toISOString(), usuario, canal, resultado, nota, promesa };
    db.gestiones.set(g.id, g);
    return g;
  });
}

/** El cliente apaga o prende los recordatorios previos al vencimiento desde la app. */
export function preferenciasAvisos(clienteId: string, x: any) {
  if (typeof x?.recordatorios !== 'boolean') throw new ErrorNegocio('Indica si quieres recordatorios (true o false)');
  const c = req(db.clientes.get(clienteId), 'Cliente no encontrado');
  c.avisos = { recordatorios: x.recordatorios };
  db.clientes.set(c.id, c);
  return c;
}

// --- Cobranza vista por el cliente en la app (v0.15) ---
export const DIAS_PROMESA_APP = 7;

/** Lo que la app muestra: avisos que le mandamos, su promesa vigente y si tiene recordatorios. Sin notas del equipo. */
export function cobranzaCliente(prestamoId: string, ahora = new Date()) {
  const r = req(db.prestamos.get(prestamoId), 'Préstamo no encontrado');
  const c = db.clientes.get(r.p.clienteId);
  const avisos = db.avisos.values().filter(a => a.prestamoId === prestamoId && a.estatus !== 'fallido')
    .sort((a, b) => b.enviadoEn.localeCompare(a.enviadoEn))
    .map(a => ({ fecha: a.enviadoEn, plantilla: a.plantilla, mensaje: a.mensaje ?? '' }));
  return { promesaVigente: promesaVigente(prestamoId, fechaLocal(ahora)), avisos, recordatorios: c?.avisos?.recordatorios !== false, diasPromesa: DIAS_PROMESA_APP };
}

/** El cliente se compromete a pagar en una fecha cercana. Pausa los avisos de atraso hasta esa fecha. */
export function promesaDesdeApp(prestamoId: string, x: any, ahora = new Date()) {
  return store.transaccion(() => {
    const hoyLocal = fechaLocal(ahora);
    const p = obtenerPrestamo(prestamoId, hoyLocal);
    if (p.saldoExigible <= 0) throw new ErrorNegocio('No tienes pagos vencidos; no hace falta prometer un pago');
    if (promesaVigente(prestamoId, hoyLocal)) throw new ErrorNegocio('Ya tienes una promesa de pago vigente');
    const f = String(x?.fecha ?? ''), m = x?.monto;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || f < hoyLocal) throw new ErrorNegocio('Elige una fecha de hoy en adelante');
    if (Math.round((Date.parse(f) - Date.parse(hoyLocal)) / 86_400_000) > DIAS_PROMESA_APP) throw new ErrorNegocio(`Desde la app puedes prometer hasta ${DIAS_PROMESA_APP} días; para más, escríbenos por el chat`);
    if (!Number.isInteger(m) || m <= 0 || m > p.montoLiquidacion) throw new ErrorNegocio('Monto inválido');
    const g: Gestion = { id: randomUUID(), prestamoId, fecha: ahora.toISOString(), usuario: 'cliente', canal: 'app', resultado: 'promesa_pago',
      nota: 'Promesa hecha por el cliente en la app', promesa: { fecha: f, monto: m } };
    db.gestiones.set(g.id, g);
    return { promesaVigente: g.promesa };
  });
}

// --- Estado de cuenta mensual (v0.16) ---
// Se reconstruye desde el contrato y los pagos (mismo motor que al cobrar), así cada estado de cuenta es reproducible.
const ultimoDiaMes = (periodo: string) => { const [y, m] = periodo.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const diaAntes = (f: string) => new Date(Date.parse(f) - 86_400_000).toISOString().slice(0, 10);

function reconstruir(r: RegPrestamo, hasta: string) {
  const prod = producto(r.p.productoId);
  let cuotas = tablaAmortizacion({ monto: r.p.monto, tasaAnual: r.p.tasaAnual, iva: prod.iva, plazo: r.p.plazo, frecuencia: r.p.frecuencia, fechaDesembolso: r.p.fechaDispersion }).map(nuevaCuotaEstado);
  const aplicados: { pago: Pago; ap: Aplicacion }[] = [];
  for (const pago of listarPagos(r.p.id).filter(x => x.fecha <= hasta).sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const res = aplicarPago({ cuotas, monto: pago.monto, fecha: pago.fecha, prod, tasaAnual: r.p.tasaAnual, frecuencia: r.p.frecuencia });
    cuotas = res.cuotas; aplicados.push({ pago, ap: res.aplicacion });
  }
  if (hasta >= r.p.fechaDispersion) devengarMora(cuotas, hasta, prod);
  const capital = cuotas.reduce((a, c) => a + c.capital - c.pagadoCapital, 0);
  const tot = (k: 'moratorioDevengado' | 'gastoCobranzaCargado') => cuotas.reduce((a, c) => a + c[k], 0);
  return { cuotas, aplicados, capital, moratorio: tot('moratorioDevengado'), gasto: tot('gastoCobranzaCargado') };
}

/** Periodos (AAAA-MM) con estado de cuenta: del mes de la dispersión al mes en curso. */
export function periodosEstadoCuenta(prestamoId: string, hoyStr = fechaLocal(new Date())) {
  const r = req(db.prestamos.get(prestamoId), 'Préstamo no encontrado');
  const out: { periodo: string; parcial: boolean }[] = [];
  for (let [y, m] = r.p.fechaDispersion.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= hoyStr.slice(0, 7); m === 12 ? (y++, m = 1) : m++)
    out.push({ periodo: `${y}-${String(m).padStart(2, '0')}`, parcial: ultimoDiaMes(`${y}-${String(m).padStart(2, '0')}`) >= hoyStr });
  return out.reverse();
}

export function estadoCuenta(prestamoId: string, periodo: string, hoyStr = fechaLocal(new Date())) {
  const r = req(db.prestamos.get(prestamoId), 'Préstamo no encontrado');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(periodo))) throw new ErrorNegocio('Periodo inválido (AAAA-MM)');
  const desdeMes = `${periodo}-01`;
  if (ultimoDiaMes(periodo) < r.p.fechaDispersion || desdeMes > hoyStr) throw new ErrorNegocio('No hay estado de cuenta para ese periodo');
  const desde = desdeMes < r.p.fechaDispersion ? r.p.fechaDispersion : desdeMes;
  const corte = ultimoDiaMes(periodo) < hoyStr ? ultimoDiaMes(periodo) : hoyStr;
  const ini = desde === r.p.fechaDispersion ? null : reconstruir(r, diaAntes(desde));
  const fin = reconstruir(r, corte);
  const delPeriodo = fin.aplicados.filter(x => x.pago.fecha >= desde);
  const vencenEnPeriodo = fin.cuotas.filter(c => c.fecha >= desde && c.fecha <= corte);
  const vencidas = fin.cuotas.filter(c => c.fecha <= corte && pendienteCuota(c) > 0);
  const prox = fin.cuotas.find(c => c.fecha > corte && pendienteCuota(c) > 0) ?? null;
  const c = db.clientes.get(r.p.clienteId);
  return {
    prestamoId, folio: 'NRT-' + prestamoId.slice(0, 8).toUpperCase(), cliente: { nombre: c?.nombre ?? '' }, periodo, desde, corte,
    emision: hoyStr, parcial: corte < ultimoDiaMes(periodo),
    tasaAnual: r.p.tasaAnual, tasaMoratoriaAnual: producto(r.p.productoId).tasaMoratoriaAnual, cat: r.p.cat, monto: r.p.monto, plazo: r.p.plazo,
    saldoInicial: ini ? ini.capital : r.p.monto, saldoFinal: fin.capital,
    exigibleAlCorte: vencidas.reduce((a, q) => a + pendienteCuota(q), 0), diasAtraso: diasAtraso(fin.cuotas, corte),
    cargos: { interes: vencenEnPeriodo.reduce((a, q) => a + q.interes, 0), ivaInteres: vencenEnPeriodo.reduce((a, q) => a + q.ivaInteres, 0),
      moratorio: fin.moratorio - (ini?.moratorio ?? 0), gastoCobranza: fin.gasto - (ini?.gasto ?? 0) },
    pagos: delPeriodo.map(({ pago, ap }) => ({ fecha: pago.fecha, metodo: pago.metodo, monto: pago.monto, capital: ap.capital, interes: ap.interes,
      iva: ap.ivaInteres, moratorio: ap.moratorio, gastoCobranza: ap.gastoCobranza, prepago: ap.prepagoCapital, sobrante: ap.sobrante })),
    proximoPago: prox ? { fecha: prox.fecha, monto: pendienteCuota(prox) } : null,
  };
}
export const estadoCuentaHtml = (prestamoId: string, periodo: string) => documentoEstadoCuenta(estadoCuenta(prestamoId, periodo));

// --- Aclaraciones y quejas ante la UNE (v0.17) ---
// Plazo de respuesta PROVISIONAL: el abogado debe confirmar el plazo legal y si se cuenta en días hábiles.
export const PLAZO_UNE_DIAS = 30;
export const MOTIVOS_UNE: Record<string, string> = {
  cargo_no_reconocido: 'Cargo o comisión que no reconozco', pago_no_aplicado: 'Hice un pago y no se ve aplicado',
  cobranza_indebida: 'Trato o contacto de cobranza indebido', datos_personales: 'Uso de mis datos personales',
  contrato: 'Condiciones de mi contrato', otro: 'Otro',
};
const TIPOS_UNE = ['aclaracion', 'queja', 'consulta'] as const;

/** Aclaración sin responder sobre un préstamo: mientras exista, no se mandan avisos de atraso de ese préstamo. */
export const aclaracionAbierta = (prestamoId: string) =>
  db.aclaraciones.values().some(a => a.prestamoId === prestamoId && a.tipo === 'aclaracion' && a.estatus !== 'respondida');

export function abrirAclaracion(clienteId: string, x: any, ahora = new Date()): Aclaracion {
  const tipo = x?.tipo, motivo = x?.motivo, descripcion = String(x?.descripcion ?? '').trim();
  if (!TIPOS_UNE.includes(tipo)) throw new ErrorNegocio('Elige si es aclaración, queja o consulta');
  if (!(motivo in MOTIVOS_UNE)) throw new ErrorNegocio('Elige el motivo');
  if (descripcion.length < 10 || descripcion.length > 2000) throw new ErrorNegocio('Cuéntanos qué pasó (de 10 a 2,000 caracteres)');
  let prestamoId: string | null = null;
  if (x?.prestamoId) {
    const r = db.prestamos.get(String(x.prestamoId));
    if (!r || r.p.clienteId !== clienteId) throw new ErrorAcceso('No tienes acceso a ese préstamo');
    prestamoId = r.p.id;
  }
  const abiertas = db.aclaraciones.values().filter(a => a.clienteId === clienteId && a.estatus !== 'respondida').length;
  if (abiertas >= 5) throw new ErrorNegocio('Ya tienes 5 folios abiertos; te responderemos pronto');
  const creada = ahora.toISOString(), hoyL = fechaLocal(ahora);
  const limite = new Date(Date.parse(hoyL + 'T12:00:00Z') + PLAZO_UNE_DIAS * 86_400_000).toISOString().slice(0, 10);
  const id = randomUUID();
  const a: Aclaracion = { id, folio: 'UNE-' + hoyL.slice(2, 4) + hoyL.slice(5, 7) + '-' + id.slice(0, 6).toUpperCase(), clienteId, prestamoId,
    tipo, motivo, descripcion, creada, fechaLimite: limite, estatus: 'recibida', respuesta: null, procede: null,
    eventos: [{ fecha: creada, estatus: 'recibida' }] };
  db.aclaraciones.set(a.id, a);
  return a;
}

/** Lo que ve el cliente: sin notas internas ni nombres del equipo. */
export const vistaAclaracionCliente = (a: Aclaracion) => ({
  id: a.id, folio: a.folio, prestamoId: a.prestamoId, tipo: a.tipo, motivo: a.motivo, motivoTexto: MOTIVOS_UNE[a.motivo], descripcion: a.descripcion,
  creada: a.creada, fechaLimite: a.fechaLimite, estatus: a.estatus, respuesta: a.respuesta, procede: a.procede,
  eventos: a.eventos.map(e => ({ fecha: e.fecha, estatus: e.estatus })),
});
export const aclaracionesCliente = (clienteId: string) =>
  db.aclaraciones.values().filter(a => a.clienteId === clienteId).sort((a, b) => b.creada.localeCompare(a.creada)).map(vistaAclaracionCliente);

export function listarAclaraciones(estatus?: string, hoyStr = fechaLocal(new Date())) {
  return db.aclaraciones.values().filter(a => !estatus || (estatus === 'abiertas' ? a.estatus !== 'respondida' : a.estatus === estatus))
    .map(a => { const c = db.clientes.get(a.clienteId);
      return { ...a, motivoTexto: MOTIVOS_UNE[a.motivo], clienteNombre: c?.nombre ?? '', telefono: c?.telefono ?? '',
        diasRestantes: Math.round((Date.parse(a.fechaLimite) - Date.parse(hoyStr)) / 86_400_000) }; })
    .sort((a, b) => (a.estatus === 'respondida' ? 1 : 0) - (b.estatus === 'respondida' ? 1 : 0) || a.fechaLimite.localeCompare(b.fechaLimite));
}

export function atenderAclaracion(id: string, nota: string, usuario: string) {
  const a = req(db.aclaraciones.get(id), 'Folio no encontrado');
  if (a.estatus !== 'recibida') throw new ErrorNegocio('Ese folio ya está en atención o respondido');
  if (!String(nota ?? '').trim()) throw new ErrorNegocio('Escribe una nota interna');
  a.estatus = 'en_atencion'; a.eventos.push({ fecha: new Date().toISOString(), estatus: 'en_atencion', nota: String(nota).trim(), usuario });
  db.aclaraciones.set(a.id, a); return a;
}

export function responderAclaracion(id: string, x: any, usuario: string) {
  const a = req(db.aclaraciones.get(id), 'Folio no encontrado');
  if (a.estatus === 'respondida') throw new ErrorNegocio('Ese folio ya fue respondido');
  const respuesta = String(x?.respuesta ?? '').trim();
  if (respuesta.length < 20) throw new ErrorNegocio('Escribe la respuesta para el cliente (al menos 20 caracteres)');
  if (a.tipo !== 'consulta' && typeof x?.procede !== 'boolean') throw new ErrorNegocio('Indica si procede o no');
  a.estatus = 'respondida'; a.respuesta = respuesta; a.procede = a.tipo === 'consulta' ? null : x.procede;
  a.eventos.push({ fecha: new Date().toISOString(), estatus: 'respondida', usuario, ...(x?.nota ? { nota: String(x.nota).trim() } : {}) });
  db.aclaraciones.set(a.id, a); return a;
}
