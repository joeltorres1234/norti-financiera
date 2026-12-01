// Prevención de lavado de dinero (PLD): base del reporte trimestral de operaciones relevantes y alertas para revisión.
// IMPORTANTE: umbrales, qué cuenta como efectivo y el formato de envío (SITI PLD de la CNBV) deben confirmarse con el
// oficial de cumplimiento antes de usarse. Esto prepara los datos; no decide qué se reporta como operación inusual.
import { daysBetween } from './dates.ts';
import type { MetodoPago } from './types.ts';

/** Operación relevante: pago en efectivo igual o mayor al equivalente en pesos de este monto en dólares (a confirmar). */
export const UMBRAL_RELEVANTE_USD = 7_500;
/** Métodos que se tratan como efectivo. El pago en OXXO se hace en efectivo en tienda (a confirmar con el oficial). */
export const METODOS_EFECTIVO: MetodoPago[] = ['oxxo'];
/** Ventana para la alerta de liquidación temprana. */
export const DIAS_LIQUIDACION_TEMPRANA = 90;

export type OperacionPLD = {
  pagoId: string; prestamoId: string; clienteId: string; nombre: string; curp: string;
  fecha: string; monto: number; metodo: MetodoPago;
};
export type PrestamoPLD = { prestamoId: string; clienteId: string; nombre: string; monto: number; fechaDispersion: string };
export type AlertaPLD = {
  tipo: 'efectivo_fraccionado' | 'liquidacion_temprana';
  clienteId: string; nombre: string; detalle: string; pagos: string[];
};

/** "2026-T4" → del 1 de octubre al 31 de diciembre de 2026. */
export function periodoTrimestre(t: string): { trimestre: string; desde: string; hasta: string } {
  const m = /^(\d{4})-T([1-4])$/.exec(String(t ?? ''));
  if (!m) throw new Error('Trimestre inválido (usa AAAA-T1 a AAAA-T4)');
  const y = Number(m[1]), q = Number(m[2]);
  const ini = (q - 1) * 3 + 1, fin = q * 3;
  const ultimo = new Date(Date.UTC(y, fin, 0)).getUTCDate();
  return { trimestre: t, desde: `${y}-${String(ini).padStart(2, '0')}-01`, hasta: `${y}-${String(fin).padStart(2, '0')}-${ultimo}` };
}

const pesos = (c: number) => (c / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

export function reportePld(ops: OperacionPLD[], prestamos: PrestamoPLD[], trimestre: string, tipoCambio: number) {
  if (!Number.isFinite(tipoCambio) || tipoCambio < 5 || tipoCambio > 50) throw new Error('Tipo de cambio inválido: usa el FIX de Banxico del periodo (pesos por dólar)');
  const per = periodoTrimestre(trimestre);
  const umbral = Math.round(UMBRAL_RELEVANTE_USD * tipoCambio * 100);
  ops = [...ops].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const delPeriodo = ops.filter(o => o.fecha >= per.desde && o.fecha <= per.hasta);
  const efectivo = delPeriodo.filter(o => METODOS_EFECTIVO.includes(o.metodo));
  const relevantes = efectivo.filter(o => o.monto >= umbral);

  const alertas: AlertaPLD[] = [];
  // Efectivo fraccionado: varios pagos en efectivo de un cliente en el mismo mes, cada uno bajo el umbral, que juntos lo alcanzan.
  const porMes = new Map<string, OperacionPLD[]>();
  for (const o of efectivo) if (o.monto < umbral) { const k = `${o.clienteId}|${o.fecha.slice(0, 7)}`; porMes.set(k, [...(porMes.get(k) ?? []), o]); }
  for (const [k, l] of porMes) {
    const total = l.reduce((a, o) => a + o.monto, 0);
    if (l.length >= 2 && total >= umbral)
      alertas.push({ tipo: 'efectivo_fraccionado', clienteId: l[0].clienteId, nombre: l[0].nombre, pagos: l.map(o => o.pagoId),
        detalle: `${l.length} pagos en efectivo en ${k.split('|')[1]} por ${pesos(total)}; cada uno bajo el umbral de ${pesos(umbral)}` });
  }
  // Liquidación temprana: pagó 80% o más del monto prestado dentro de los primeros 90 días.
  for (const p of prestamos) {
    const l = ops.filter(o => o.prestamoId === p.prestamoId && daysBetween(p.fechaDispersion, o.fecha) <= DIAS_LIQUIDACION_TEMPRANA);
    const total = l.reduce((a, o) => a + o.monto, 0);
    const ultimo = l.at(-1)?.fecha ?? '';
    if (total >= 0.8 * p.monto && ultimo >= per.desde && ultimo <= per.hasta)
      alertas.push({ tipo: 'liquidacion_temprana', clienteId: p.clienteId, nombre: p.nombre, pagos: l.map(o => o.pagoId),
        detalle: `Pagó ${pesos(total)} de un préstamo de ${pesos(p.monto)} en los primeros ${daysBetween(p.fechaDispersion, ultimo)} días` });
  }
  return {
    ...per, tipoCambio, umbralUsd: UMBRAL_RELEVANTE_USD, umbralMxn: umbral,
    resumen: { operaciones: delPeriodo.length, enEfectivo: efectivo.length, relevantes: relevantes.length, alertas: alertas.length },
    relevantes, alertas,
    nota: 'Borrador para el oficial de cumplimiento. Umbral, métodos en efectivo y formato SITI PLD por confirmar. Las alertas son para revisión: no se reportan como inusuales sin el dictamen del comité.',
  };
}

/** CSV de operaciones relevantes (columnas de trabajo; el formato oficial de envío se arma al confirmar el layout). */
export function csvRelevantes(r: ReturnType<typeof reportePld>): string {
  const q = (s: string) => /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  const filas = r.relevantes.map(o => [r.trimestre, o.fecha, o.pagoId, o.prestamoId, o.curp, o.nombre, o.metodo, (o.monto / 100).toFixed(2), 'MXN'].map(String).map(q).join(','));
  return ['trimestre,fecha,folio_operacion,prestamo,curp,nombre,instrumento,monto,moneda', ...filas].join('\n') + '\n';
}
