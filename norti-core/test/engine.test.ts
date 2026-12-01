import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tablaAmortizacion, pagoFijo } from '../src/amortization.ts';
import { calcularCAT, catDeTabla } from '../src/cat.ts';
import { nuevaCuotaEstado, aplicarPago, pendienteCuota } from '../src/payments.ts';
import { diasAtraso, bucket } from '../src/delinquency.ts';
import { evaluar } from '../src/scoring.ts';
import { PRESTAMO_PERSONAL as P } from '../src/products.ts';
import { addMonths, fechaCuota } from '../src/dates.ts';

const base = { monto: 20_000_00, tasaAnual: P.tasaAnual, iva: P.iva, plazo: 12, frecuencia: 'mensual' as const, fechaDesembolso: '2026-01-31' };

test('la tabla amortiza exactamente el capital', () => {
  const t = tablaAmortizacion(base);
  assert.equal(t.length, 12);
  assert.equal(t.reduce((a, c) => a + c.capital, 0), base.monto);
  assert.equal(t.at(-1)!.saldoFinal, 0);
  for (const c of t) assert.equal(c.ivaInteres, Math.round(c.interes * 0.16));
  // todas las cuotas iguales salvo ajuste de centavos en la última
  for (const c of t.slice(0, -1)) assert.equal(c.pago, t[0].pago);
  assert.ok(Math.abs(t.at(-1)!.pago - t[0].pago) <= 12);
});

test('fechas: fin de mes y quincenas', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(fechaCuota('2026-01-01', 'quincenal', 1), '2026-01-16');
  assert.equal(fechaCuota('2026-01-01', 'quincenal', 2), '2026-02-01');
});

test('CAT: sin comisiones e interés mensual equivale a tasa efectiva anual', () => {
  const t = tablaAmortizacion({ ...base, iva: 0 });
  const cat = catDeTabla(t, base.monto, 0, 'mensual');
  const efectiva = Math.pow(1 + P.tasaAnual / 12, 12) - 1;
  assert.ok(Math.abs(cat - efectiva) < 0.002, `${cat} vs ${efectiva}`);
});

test('CAT: la comisión de apertura lo sube', () => {
  const t = tablaAmortizacion(base);
  assert.ok(catDeTabla(t, base.monto, 400_00, 'mensual') > catDeTabla(t, base.monto, 0, 'mensual'));
  assert.ok(calcularCAT({ montoRecibido: 100, pagos: [100], frecuencia: 'mensual' }) < 1e-9);
});

test('pago puntual cubre la cuota completa', () => {
  const cuotas = tablaAmortizacion(base).map(nuevaCuotaEstado);
  const { cuotas: c2, aplicacion } = aplicarPago({ cuotas, monto: cuotas[0].pago, fecha: cuotas[0].fecha, prod: P, tasaAnual: P.tasaAnual, frecuencia: 'mensual' });
  assert.equal(pendienteCuota(c2[0]), 0);
  assert.equal(aplicacion.moratorio, 0);
  assert.equal(aplicacion.prepagoCapital, 0);
});

test('pago tardío: primero moratorios y gastos, luego interés y capital', () => {
  const cuotas = tablaAmortizacion(base).map(nuevaCuotaEstado);
  const fecha = '2026-03-20'; // 20 días después de la primera cuota (2026-02-28)
  assert.equal(diasAtraso(cuotas, fecha), 20);
  assert.equal(bucket(20), '1-29');
  const { aplicacion } = aplicarPago({ cuotas, monto: 1_000_00, fecha, prod: P, tasaAnual: P.tasaAnual, frecuencia: 'mensual' });
  assert.ok(aplicacion.moratorio > 0);
  assert.equal(aplicacion.gastoCobranza, 290_00); // $250 + IVA
  assert.equal(aplicacion.capital, 0); // con $1,000 no alcanza a capital
});

test('pago anticipado reduce el plazo', () => {
  const cuotas = tablaAmortizacion(base).map(nuevaCuotaEstado);
  const { cuotas: c2, aplicacion } = aplicarPago({ cuotas, monto: cuotas[0].pago + 8_000_00, fecha: cuotas[0].fecha, prod: P, tasaAnual: P.tasaAnual, frecuencia: 'mensual' });
  assert.equal(aplicacion.prepagoCapital, 8_000_00);
  assert.ok(c2.length < 12);
  const capitalTotal = c2.reduce((a, c) => a + c.capital, 0) + aplicacion.prepagoCapital;
  assert.equal(capitalTotal, base.monto);
});

test('pago adelantado (a petición del cliente) cubre cuotas futuras', () => {
  const cuotas = tablaAmortizacion(base).map(nuevaCuotaEstado);
  const { cuotas: c2, aplicacion } = aplicarPago({ cuotas, monto: cuotas[0].pago * 3, fecha: cuotas[0].fecha, prod: P, tasaAnual: P.tasaAnual, frecuencia: 'mensual', modo: 'adelantado' });
  assert.equal(aplicacion.prepagoCapital, 0);
  assert.equal(c2.length, 12);
  assert.equal(pendienteCuota(c2[2]), 0);
});

test('evaluación: capacidad de pago y PLD', () => {
  const ok = evaluar(P, 20_000_00, 12, 'mensual', { ingresoMensual: 18_000_00, deudaMensualActual: 0, scoreBuro: 680, edad: 30, antiguedadEmpleoMeses: 24, enListasPLD: false });
  assert.equal(ok.decision, 'preaprobada');
  const bajo = evaluar(P, 50_000_00, 6, 'mensual', { ingresoMensual: 10_000_00, deudaMensualActual: 0, scoreBuro: 700, edad: 30, antiguedadEmpleoMeses: 24, enListasPLD: false });
  assert.equal(bajo.decision, 'rechazada');
  assert.ok(bajo.montoMaximoSugerido < 50_000_00);
  const pld = evaluar(P, 20_000_00, 12, 'mensual', { ingresoMensual: 18_000_00, deudaMensualActual: 0, scoreBuro: 700, edad: 30, antiguedadEmpleoMeses: 24, enListasPLD: true });
  assert.equal(pld.decision, 'revision_manual');
});

test('pagoFijo con tasa cero', () => assert.equal(pagoFijo(1200, 0, 0.16, 12, 'mensual'), 100));
