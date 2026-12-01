// Cobranza preventiva y avisos de atraso. Funciones puras: qué aviso toca hoy a cada préstamo y si la hora permite enviarlo.
// Reglas de trato (Disposiciones de CONDUSEF para despachos de cobranza; validar con abogado antes de lanzar):
// - Solo se contacta al cliente (nunca a referencias, familiares ni empleador) y Norti se identifica en cada mensaje.
// - Sin amenazas, sin lenguaje ofensivo y sin mencionar consecuencias que no existan.
// - Horario: la norma permite de 7:00 a 22:00 en la hora local del cliente; Norti usa una ventana más corta (HORARIO).
// - Un solo aviso por préstamo al día, y cada aviso de cada cuota se manda una sola vez.
import { daysBetween } from './dates.ts';

/** Plantillas que el cliente puede apagar (recordatorios previos). Los avisos de atraso siempre se mandan. */
export const OPCIONALES = ['recordatorio_3d', 'vence_hoy'] as const;

export type Plantilla = 'recordatorio_3d' | 'vence_hoy' | 'atraso_1d' | 'atraso_7d' | 'atraso_15d' | 'atraso_30d' | 'atraso_60d';

/** Días respecto al vencimiento de la cuota: negativo = antes, positivo = días de atraso. */
export const CALENDARIO: Record<Plantilla, number> = {
  recordatorio_3d: -3, vence_hoy: 0, atraso_1d: 1, atraso_7d: 7, atraso_15d: 15, atraso_30d: 30, atraso_60d: 60,
};

/** Ventana de envío de Norti (hora de Monterrey). Más corta que la permitida por la norma (7 a 22 h). */
export const HORARIO = { desde: 9, hasta: 20, zona: 'America/Monterrey' } as const;

export type CuotaParaAviso = { numero: number; fecha: string; pendiente: number };
export type PrestamoParaAviso = {
  prestamoId: string; clienteId: string; nombre: string; telefono: string;
  cuotas: CuotaParaAviso[]; diasAtraso: number; saldoExigible: number;
};
export type Aviso = {
  clave: string; prestamoId: string; clienteId: string; telefono: string; nombre: string;
  plantilla: Plantilla; cuota: number; fechaCuota: string; monto: number; mensaje: string;
};

const pesos = (c: number) => (c / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dia = (s: string) => `${Number(s.slice(8, 10))} de ${MES[Number(s.slice(5, 7)) - 1]}`;

export function textoAviso(p: Plantilla, nombre: string, monto: number, fechaCuota: string, dias: number): string {
  const n = nombre.split(' ')[0];
  const pie = ' Paga en la app de Norti con SPEI u OXXO. Si ya pagaste, ignora este mensaje.';
  switch (p) {
    case 'recordatorio_3d': return `Norti: hola ${n}, tu pago de ${pesos(monto)} vence el ${dia(fechaCuota)}.` + pie;
    case 'vence_hoy': return `Norti: hola ${n}, hoy vence tu pago de ${pesos(monto)}.` + pie;
    case 'atraso_1d': return `Norti: hola ${n}, no vimos tu pago del ${dia(fechaCuota)}. Tienes ${pesos(monto)} pendientes; pagar pronto evita más intereses moratorios.` + pie;
    default: return `Norti: hola ${n}, tu préstamo tiene ${dias} días de atraso y ${pesos(monto)} pendientes. Si necesitas ayuda para ponerte al corriente, escríbenos por el chat de la app.` + pie;
  }
}

/** El aviso que toca hoy a un préstamo (o null). El atraso tiene prioridad sobre los recordatorios. */
export function avisoDelDia(p: PrestamoParaAviso, fecha: string): Aviso | null {
  const mk = (plantilla: Plantilla, c: CuotaParaAviso, monto: number, dias: number): Aviso => ({
    clave: `${p.prestamoId}:${c.numero}:${plantilla}`, prestamoId: p.prestamoId, clienteId: p.clienteId, telefono: p.telefono, nombre: p.nombre,
    plantilla, cuota: c.numero, fechaCuota: c.fecha, monto, mensaje: textoAviso(plantilla, p.nombre, monto, c.fecha, dias),
  });
  const vencida = p.cuotas.find(c => c.fecha < fecha && c.pendiente > 0);
  if (vencida) {
    const dias = daysBetween(vencida.fecha, fecha);
    const pl = (Object.keys(CALENDARIO) as Plantilla[]).find(k => CALENDARIO[k] > 0 && CALENDARIO[k] === dias);
    return pl ? mk(pl, vencida, p.saldoExigible, dias) : null;
  }
  const prox = p.cuotas.find(c => c.fecha >= fecha && c.pendiente > 0);
  if (!prox) return null;
  const faltan = daysBetween(fecha, prox.fecha);
  if (faltan === 0) return mk('vence_hoy', prox, prox.pendiente, 0);
  if (faltan === 3) return mk('recordatorio_3d', prox, prox.pendiente, 0);
  return null;
}

/** Hora local de Monterrey de un instante (0 a 23). */
export const horaLocal = (ahora: Date, zona: string = HORARIO.zona) =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone: zona, hour: 'numeric', hourCycle: 'h23' }).format(ahora));

export const dentroDeHorario = (ahora: Date) => { const h = horaLocal(ahora); return h >= HORARIO.desde && h < HORARIO.hasta; };

/** Fecha (YYYY-MM-DD) en Monterrey de un instante: los avisos se calculan con el día local del cliente, no con UTC. */
export const fechaLocal = (ahora: Date, zona: string = HORARIO.zona) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
