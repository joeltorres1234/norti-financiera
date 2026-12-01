import type { Frecuencia } from './products.ts';

// Fechas como 'YYYY-MM-DD' (sin zona horaria) para evitar líos de husos.
export const parse = (s: string): Date => new Date(s + 'T00:00:00Z');
export const iso = (d: Date): string => d.toISOString().slice(0, 10);

export const addDays = (s: string, n: number): string => {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};

export const addMonths = (s: string, n: number): string => {
  const d = parse(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return iso(d);
};

export const daysBetween = (a: string, b: string): number =>
  Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);

export const fechaCuota = (inicio: string, frecuencia: Frecuencia, k: number): string => {
  switch (frecuencia) {
    case 'semanal': return addDays(inicio, 7 * k);
    case 'catorcenal': return addDays(inicio, 14 * k);
    case 'quincenal': return k % 2 === 0 ? addMonths(inicio, k / 2) : addDays(addMonths(inicio, (k - 1) / 2), 15);
    case 'mensual': return addMonths(inicio, k);
  }
};
