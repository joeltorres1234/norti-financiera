import { round, type Centavos } from './money.ts';
import { daysBetween } from './dates.ts';
import { tablaDesdeSaldo, type Cuota } from './amortization.ts';
import type { Producto, Frecuencia } from './products.ts';

export type EstatusCuota = 'pendiente' | 'parcial' | 'pagada' | 'vencida';

export type CuotaEstado = Cuota & {
  pagadoCapital: Centavos;
  pagadoInteres: Centavos;
  pagadoIva: Centavos;
  moratorioPagado: Centavos;     // incluye IVA
  gastoCobranzaCargado: Centavos; // incluye IVA
  gastoCobranzaPagado: Centavos;
  fechaUltimoCalculoMora: string | null;
  moratorioDevengado: Centavos;   // incluye IVA
};

export type Aplicacion = {
  moratorio: Centavos; gastoCobranza: Centavos; ivaInteres: Centavos;
  interes: Centavos; capital: Centavos; prepagoCapital: Centavos; sobrante: Centavos;
};

export const nuevaCuotaEstado = (c: Cuota): CuotaEstado => ({
  ...c, pagadoCapital: 0, pagadoInteres: 0, pagadoIva: 0, moratorioPagado: 0,
  gastoCobranzaCargado: 0, gastoCobranzaPagado: 0, fechaUltimoCalculoMora: null, moratorioDevengado: 0,
});

export const pendienteCuota = (c: CuotaEstado) =>
  (c.capital - c.pagadoCapital) + (c.interes - c.pagadoInteres) + (c.ivaInteres - c.pagadoIva)
  + (c.moratorioDevengado - c.moratorioPagado) + (c.gastoCobranzaCargado - c.gastoCobranzaPagado);

export const estatusCuota = (c: CuotaEstado, hoy: string): EstatusCuota => {
  if (pendienteCuota(c) <= 0) return 'pagada';
  if (hoy > c.fecha) return 'vencida';
  return c.pagadoCapital + c.pagadoInteres + c.pagadoIva > 0 ? 'parcial' : 'pendiente';
};

/**
 * Devenga moratorios (sobre capital vencido no pagado, por día, año de 360 días)
 * y carga un gasto de cobranza por cuota vencida. Ambos llevan IVA.
 */
export function devengarMora(cuotas: CuotaEstado[], hoy: string, prod: Producto) {
  for (const c of cuotas) {
    if (hoy <= c.fecha || pendienteCuota(c) <= 0) continue;
    const desde = c.fechaUltimoCalculoMora ?? c.fecha;
    const dias = daysBetween(desde, hoy);
    if (dias > 0) {
      const capitalVencido = c.capital - c.pagadoCapital;
      const mora = round(capitalVencido * prod.tasaMoratoriaAnual / 360 * dias);
      c.moratorioDevengado += mora + round(mora * prod.iva);
      c.fechaUltimoCalculoMora = hoy;
    }
    if (c.gastoCobranzaCargado === 0 && prod.gastoCobranza > 0) {
      c.gastoCobranzaCargado = prod.gastoCobranza + round(prod.gastoCobranza * prod.iva);
    }
  }
}

/**
 * Aplica un pago. Orden de prelación (cuota más antigua primero):
 * moratorios → gastos de cobranza → IVA del interés → interés → capital.
 * Lo que sobra tras cubrir lo exigible se aplica como pago anticipado a capital y se
 * recalcula la tabla conservando el pago (se reduce el plazo), salvo que el cliente pida
 * expresamente un pago adelantado.
 * Nota: el orden definitivo debe quedar en el contrato registrado ante CONDUSEF.
 */
export function aplicarPago(opts: {
  cuotas: CuotaEstado[]; monto: Centavos; fecha: string; prod: Producto;
  tasaAnual: number; frecuencia: Frecuencia;
  /** 'anticipado' (default legal): el excedente reduce capital. 'adelantado': cubre cuotas futuras completas, solo si el cliente lo pide por escrito. */
  modo?: 'anticipado' | 'adelantado';
}): { cuotas: CuotaEstado[]; aplicacion: Aplicacion } {
  const { prod, fecha } = opts;
  let cuotas = opts.cuotas;
  devengarMora(cuotas, fecha, prod);
  let resto = opts.monto;
  const ap: Aplicacion = { moratorio: 0, gastoCobranza: 0, ivaInteres: 0, interes: 0, capital: 0, prepagoCapital: 0, sobrante: 0 };

  const tomar = (debe: Centavos) => { const x = Math.min(resto, Math.max(0, debe)); resto -= x; return x; };

  // Primero lo exigible (cuotas vencidas o que vencen hoy). En modo 'adelantado' sigue con las futuras.
  const adelantado = opts.modo === 'adelantado';
  for (const c of cuotas) {
    if (resto <= 0) break;
    if (pendienteCuota(c) <= 0) continue;
    if (c.fecha > fecha && !adelantado) break;
    let x;
    x = tomar(c.moratorioDevengado - c.moratorioPagado); c.moratorioPagado += x; ap.moratorio += x;
    x = tomar(c.gastoCobranzaCargado - c.gastoCobranzaPagado); c.gastoCobranzaPagado += x; ap.gastoCobranza += x;
    x = tomar(c.ivaInteres - c.pagadoIva); c.pagadoIva += x; ap.ivaInteres += x;
    x = tomar(c.interes - c.pagadoInteres); c.pagadoInteres += x; ap.interes += x;
    x = tomar(c.capital - c.pagadoCapital); c.pagadoCapital += x; ap.capital += x;
  }

  if (resto > 0) {
    // Pago anticipado a capital: reduce el saldo y recalcula las cuotas futuras.
    const futuras = cuotas.filter(c => c.fecha > fecha && c.pagadoCapital === 0 && c.pagadoInteres === 0);
    const saldoFuturo = futuras.reduce((a, c) => a + c.capital, 0);
    const prepago = Math.min(resto, saldoFuturo);
    resto -= prepago;
    ap.prepagoCapital = prepago;
    if (futuras.length > 0) {
      const primera = futuras[0];
      const pagoOriginal = primera.pago;
      const anteriores = cuotas.filter(c => !futuras.includes(c));
      const fechaBase = anteriores.length ? anteriores[anteriores.length - 1].fecha : fecha;
      const nuevas = saldoFuturo - prepago > 0
        ? tablaDesdeSaldo({
            saldo: saldoFuturo - prepago, tasaAnual: opts.tasaAnual, iva: prod.iva, pago: pagoOriginal,
            frecuencia: opts.frecuencia, fechaInicio: fechaBase, numeroInicial: primera.numero,
          }).map(nuevaCuotaEstado)
        : [];
      cuotas = [...anteriores, ...nuevas];
    }
  }
  ap.sobrante = resto; // saldo a favor del cliente (devolver o abonar)
  return { cuotas, aplicacion: ap };
}
