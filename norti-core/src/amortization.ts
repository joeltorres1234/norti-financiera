import { round, type Centavos } from './money.ts';
import { fechaCuota } from './dates.ts';
import { PERIODOS_POR_ANIO, type Frecuencia } from './products.ts';

export type Cuota = {
  numero: number;
  fecha: string;
  saldoInicial: Centavos;
  capital: Centavos;
  interes: Centavos;
  ivaInteres: Centavos;
  pago: Centavos;        // capital + interés + IVA
  saldoFinal: Centavos;
};

export const tasaPeriodo = (tasaAnual: number, frecuencia: Frecuencia) =>
  tasaAnual / PERIODOS_POR_ANIO[frecuencia];

/** Pago fijo (método francés) incluyendo el IVA del interés. */
export function pagoFijo(monto: Centavos, tasaAnual: number, iva: number, n: number, frecuencia: Frecuencia): Centavos {
  const r = tasaPeriodo(tasaAnual, frecuencia) * (1 + iva);
  if (r === 0) return Math.ceil(monto / n);
  return Math.ceil((monto * r) / (1 - Math.pow(1 + r, -n)));
}

/**
 * Genera la tabla desde un saldo con un pago fijo dado, hasta liquidar.
 * Se usa tanto para la tabla original como para recalcular tras un pago anticipado.
 */
export function tablaDesdeSaldo(opts: {
  saldo: Centavos; tasaAnual: number; iva: number; pago: Centavos;
  frecuencia: Frecuencia; fechaInicio: string; numeroInicial?: number; maxCuotas?: number;
}): Cuota[] {
  const r = tasaPeriodo(opts.tasaAnual, opts.frecuencia);
  const cuotas: Cuota[] = [];
  let saldo = opts.saldo;
  let k = 1;
  const max = opts.maxCuotas ?? 1000;
  while (saldo > 0 && k <= max) {
    const interes = round(saldo * r);
    const ivaInteres = round(interes * opts.iva);
    let capital = opts.pago - interes - ivaInteres;
    if (capital <= 0) throw new Error('El pago no cubre los intereses: el crédito no amortiza');
    if (capital > saldo || k === max) capital = saldo; // última cuota ajusta centavos
    cuotas.push({
      numero: (opts.numeroInicial ?? 1) + k - 1,
      fecha: fechaCuota(opts.fechaInicio, opts.frecuencia, k),
      saldoInicial: saldo,
      capital, interes, ivaInteres,
      pago: capital + interes + ivaInteres,
      saldoFinal: saldo - capital,
    });
    saldo -= capital;
    k++;
  }
  return cuotas;
}

export function tablaAmortizacion(opts: {
  monto: Centavos; tasaAnual: number; iva: number; plazo: number;
  frecuencia: Frecuencia; fechaDesembolso: string;
}): Cuota[] {
  const pago = pagoFijo(opts.monto, opts.tasaAnual, opts.iva, opts.plazo, opts.frecuencia);
  return tablaDesdeSaldo({
    saldo: opts.monto, tasaAnual: opts.tasaAnual, iva: opts.iva, pago,
    frecuencia: opts.frecuencia, fechaInicio: opts.fechaDesembolso, maxCuotas: opts.plazo,
  });
}
