import { test } from 'node:test';
import assert from 'node:assert/strict';
import { server } from '../src/server.ts';
import { sembrarDemo } from '../src/seed.ts';
import * as svc from '../src/service.ts';

test('pago con folio repetido no se aplica dos veces', () => {
  const { prestamo } = sembrarDemo();
  const base = { prestamoId: prestamo.id, monto: 1_000_00, metodo: 'spei' as const, referencia: 'clabe', folio: 'MBAN01202611170001' };
  const a = svc.registrarPago(base);
  const b = svc.registrarPago(base);
  assert.equal(a.duplicado, false); assert.equal(b.duplicado, true);
  assert.equal(b.pago.id, a.pago.id);
  assert.equal(b.prestamo.saldoInsoluto, a.prestamo.saldoInsoluto, 'el saldo no baja dos veces');
  assert.throws(() => svc.registrarPago({ ...base, monto: 2_000_00 }), /otro monto/);
  assert.equal(svc.registrarPago({ ...base, metodo: 'oxxo' }).duplicado, false, 'el folio es único por método');
});

test('Idempotency-Key: misma llave regresa la misma respuesta; otros datos → 409; falla no se guarda', () => {
  const { prestamo } = sembrarDemo();
  let veces = 0;
  const op = () => { veces++; return { n: veces }; };
  const r1 = svc.idempotente('x', 'llave-12345', { a: 1 }, op);
  const r2 = svc.idempotente('x', 'llave-12345', { a: 1 }, op);
  assert.equal(veces, 1); assert.equal(r2.repetida, true); assert.deepEqual(r2.respuesta, r1.respuesta);
  assert.throws(() => svc.idempotente('x', 'llave-12345', { a: 2 }, op), e => (e as any).status === 409);
  assert.equal(svc.idempotente('otro', 'llave-12345', { a: 2 }, op).repetida, false, 'las llaves van por alcance');
  assert.throws(() => svc.idempotente('x', 'llave-fallo', {}, () => { throw new Error('boom'); }), /boom/);
  assert.equal(svc.idempotente('x', 'llave-fallo', {}, () => 'ok').respuesta, 'ok', 'tras fallar se puede reintentar');
  assert.throws(() => svc.idempotente('x', 'corta', {}, op), /inválida/);
  void prestamo;
});

test('API: webhook de pago repetido con Idempotency-Key', async () => {
  const { prestamo } = sembrarDemo();
  await new Promise<void>(r => server.listen(0, r));
  const port = (server.address() as any).port;
  const post = (key: string, body: unknown) => fetch(`http://localhost:${port}/internal/pagos`, {
    method: 'POST', headers: { 'X-Norti-Key': 'dev-internal', 'Idempotency-Key': key }, body: JSON.stringify(body) });
  try {
    const body = { prestamoId: prestamo.id, monto: 500_00, metodo: 'oxxo', referencia: 'ref' };
    const antes = svc.listarPagos(prestamo.id).length;
    const a = await post('webhook-evt-0001', body), ja = await a.json();
    const b = await post('webhook-evt-0001', body), jb = await b.json();
    assert.equal(a.status, 200); assert.equal(b.status, 200);
    assert.equal(b.headers.get('idempotent-replayed'), 'true');
    assert.equal(jb.pago.id, ja.pago.id);
    assert.equal(svc.listarPagos(prestamo.id).length, antes + 1);
    assert.equal((await post('webhook-evt-0001', { ...body, monto: 1 })).status, 409);
  } finally { server.close(); }
});
