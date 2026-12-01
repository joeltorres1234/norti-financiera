import type { Centavos } from './money.ts';
import { PERIODOS_POR_ANIO, type Frecuencia } from './products.ts';
import type { Cuota } from './amortization.ts';

/**
 * CAT según la metodología de Banxico (Circular 21/2009): la tasa anual i que
 * iguala el valor presente de lo que recibe el cliente con lo que paga,
 * con t_j expresado en años (j / periodos por año). El CAT se informa SIN IVA.
 */
export function calcularCAT(opts: {
  montoRecibido: Centavos;           // monto neto entregado al cliente (sin comisiones)
  pagos: Centavos[];                 // pagos periódicos sin IVA (capital + interés + comisiones periódicas)
  frecuencia: Frecuencia;
}): number {
  const p = PERIODOS_POR_ANIO[opts.frecuencia];
  const vpn = (i: number) =>
    opts.pagos.reduce((acc, a, j) => acc + a / Math.pow(1 + i, (j + 1) / p), 0) - opts.montoRecibido;
  let lo = 0, hi = 100; // 0% a 10,000% anual
  if (vpn(lo) < 0) return 0;
  for (let it = 0; it < 200; it++) {
    const mid = (lo + hi) / 2;
    if (vpn(mid) > 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function catDeTabla(tabla: Cuota[], monto: Centavos, comisionApertura: Centavos, frecuencia: Frecuencia) {
  return calcularCAT({
    montoRecibido: monto - comisionApertura,
    pagos: tabla.map(c => c.capital + c.interes),
    frecuencia,
  });
}
