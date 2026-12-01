import type { Producto, Frecuencia } from './products.ts';
import { PERIODOS_POR_ANIO } from './products.ts';
import { pagoFijo } from './amortization.ts';
import type { Centavos } from './money.ts';

export type DatosEvaluacion = {
  ingresoMensual: Centavos;
  deudaMensualActual: Centavos;   // pagos mensuales de otros créditos (del buró)
  scoreBuro?: number | null;      // p. ej. BC Score / FICO; null si no hay historial
  edad: number;
  antiguedadEmpleoMeses: number;
  enListasPLD: boolean;           // coincidencia en listas negras / PEP no resuelta
};

export type Resultado = {
  decision: 'preaprobada' | 'revision_manual' | 'rechazada';
  motivos: string[];
  pago: Centavos;
  pagoMensualEquivalente: Centavos;
  relacionPagoIngreso: number;
  montoMaximoSugerido: Centavos;
};

/** Reglas de política simples y explicables. Sustituir por un modelo real cuando haya datos. */
export function evaluar(prod: Producto, monto: Centavos, plazo: number, frecuencia: Frecuencia, d: DatosEvaluacion): Resultado {
  const motivos: string[] = [];
  const pago = pagoFijo(monto, prod.tasaAnual, prod.iva, plazo, frecuencia);
  const pagoMensual = Math.round(pago * PERIODOS_POR_ANIO[frecuencia] / 12);
  const relacion = (pagoMensual + d.deudaMensualActual) / Math.max(1, d.ingresoMensual);

  let rechazo = false, revision = false;
  if (d.enListasPLD) { rechazo = true; motivos.push('Coincidencia en listas PLD: requiere revisión del oficial de cumplimiento'); }
  if (d.edad < 18 || d.edad > 75) { rechazo = true; motivos.push('Edad fuera de política'); }
  if (monto < prod.montoMin || monto > prod.montoMax) { rechazo = true; motivos.push('Monto fuera de rango del producto'); }
  if (!prod.plazos[frecuencia].includes(plazo)) { rechazo = true; motivos.push('Plazo no disponible'); }
  if (relacion > prod.maxRelacionPagoIngreso + 0.15) { rechazo = true; motivos.push('Capacidad de pago insuficiente'); }
  else if (relacion > prod.maxRelacionPagoIngreso) { revision = true; motivos.push('Capacidad de pago ajustada'); }
  if (d.scoreBuro == null) { revision = true; motivos.push('Sin historial en buró'); }
  else if (d.scoreBuro < 550) { rechazo = true; motivos.push('Score de buró bajo'); }
  else if (d.scoreBuro < 620) { revision = true; motivos.push('Score de buró medio'); }
  if (d.antiguedadEmpleoMeses < 6) { revision = true; motivos.push('Antigüedad laboral menor a 6 meses'); }

  // Monto máximo que cabe en la capacidad de pago (búsqueda lineal en pasos de $500).
  const disponible = prod.maxRelacionPagoIngreso * d.ingresoMensual - d.deudaMensualActual;
  let maxMonto = 0;
  for (let m = prod.montoMin; m <= prod.montoMax; m += 500_00) {
    const pm = pagoFijo(m, prod.tasaAnual, prod.iva, plazo, frecuencia) * PERIODOS_POR_ANIO[frecuencia] / 12;
    if (pm <= disponible) maxMonto = m; else break;
  }

  return {
    decision: d.enListasPLD ? 'revision_manual' : rechazo ? 'rechazada' : revision ? 'revision_manual' : 'preaprobada',
    motivos, pago, pagoMensualEquivalente: pagoMensual, relacionPagoIngreso: relacion, montoMaximoSugerido: maxMonto,
  };
}
