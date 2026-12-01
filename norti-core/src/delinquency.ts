import { daysBetween } from './dates.ts';
import { pendienteCuota, type CuotaEstado } from './payments.ts';

export type Bucket = 'al_corriente' | '1-29' | '30-59' | '60-89' | '90+';

export function diasAtraso(cuotas: CuotaEstado[], hoy: string): number {
  const vencida = cuotas.find(c => c.fecha < hoy && pendienteCuota(c) > 0);
  return vencida ? daysBetween(vencida.fecha, hoy) : 0;
}

export function bucket(dias: number): Bucket {
  if (dias <= 0) return 'al_corriente';
  if (dias < 30) return '1-29';
  if (dias < 60) return '30-59';
  if (dias < 90) return '60-89';
  return '90+';
}

/** Créditos de consumo con pagos periódicos pasan a cartera vencida a los 90 días (criterio contable CNBV). */
export const esCarteraVencida = (dias: number) => dias >= 90;
