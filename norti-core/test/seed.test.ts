import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sembrarDemo } from '../src/seed.ts';
import { amortizacion, listarPagos } from '../src/service.ts';

test('datos de ejemplo: préstamo de $30,000 con 5 de 12 pagos al corriente', () => {
  const { prestamo } = sembrarDemo('2026-11-14');
  assert.equal(prestamo.monto, 30_000_00);
  assert.equal(prestamo.diasAtraso, 0);
  assert.equal(prestamo.estatus, 'vigente');
  assert.equal(amortizacion(prestamo.id, '2026-11-14').filter(c => c.estatus === 'pagada').length, 5);
  assert.equal(listarPagos(prestamo.id).length, 5);
  assert.equal(prestamo.proximoPago?.fecha, '2026-12-14');
  assert.equal(sembrarDemo('2026-11-14').prestamo.id, prestamo.id, 'no duplica si ya existe');
});
