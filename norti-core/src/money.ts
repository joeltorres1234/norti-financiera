// Todo el dinero se maneja en centavos (enteros) para evitar errores de redondeo.
export type Centavos = number;

export const toCentavos = (pesos: number): Centavos => Math.round(pesos * 100);
export const toPesos = (c: Centavos): number => c / 100;
export const round = (x: number): Centavos => Math.round(x);

export const fmt = (c: Centavos): string =>
  (c / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
