import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sembrarDemo } from '../src/seed.ts';
import * as svc from '../src/service.ts';

test('CLABE: dígito verificador conocido', () => {
  // CLABE de ejemplo publicada por Banxico: 032180000118359719
  assert.equal(svc.digitoClabe('03218000011835971'), '9');
  assert.ok(svc.clabeValida('032180000118359719'));
  assert.ok(!svc.clabeValida('032180000118359718'));
});

test('referencias: CLABE STP válida, OXXO numérica, estables y con concepto', () => {
  const { prestamo } = sembrarDemo();
  const spei = svc.referenciaPago(prestamo.id, 'spei');
  assert.ok(svc.clabeValida(spei.referencia) && spei.referencia.startsWith('646180'));
  assert.equal(svc.referenciaPago(prestamo.id, 'spei').referencia, spei.referencia);
  const oxxo = svc.referenciaPago(prestamo.id, 'oxxo', 'liquidacion');
  assert.match(oxxo.referencia, /^93\d{12}$/);
  assert.equal(oxxo.montoSugerido, svc.obtenerPrestamo(prestamo.id).montoLiquidacion);
  assert.equal(spei.montoSugerido, svc.obtenerPrestamo(prestamo.id).proximoPago?.monto);
  assert.throws(() => svc.referenciaPago(prestamo.id, 'efectivo' as any), /Método/);
  assert.throws(() => svc.referenciaPago(prestamo.id, 'spei', 'otro' as any), /Concepto/);
});

test('pagar el monto de liquidación deja el préstamo liquidado y sin saldo a favor', () => {
  const { prestamo } = sembrarDemo();
  const hoy = new Date().toISOString().slice(0, 10);
  const p = svc.obtenerPrestamo(prestamo.id, hoy);
  assert.ok(p.montoLiquidacion < p.saldoInsoluto + p.saldoExigible + 1 && p.montoLiquidacion >= p.saldoInsoluto);
  const r = svc.registrarPago({ prestamoId: p.id, monto: p.montoLiquidacion, metodo: 'spei', referencia: 'x', fecha: hoy });
  assert.equal(r.aplicacion.sobrante, 0);
  assert.equal(r.prestamo.saldoInsoluto, 0);
  assert.equal(r.prestamo.estatus, 'liquidado');
  assert.equal(r.prestamo.montoLiquidacion, 0);
});
