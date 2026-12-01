import { test } from 'node:test';
import assert from 'node:assert/strict';
import { server } from '../src/server.ts';
import { sembrarDemo } from '../src/seed.ts';
import { simular, documentoPrestamo } from '../src/service.ts';
import { documentoContratacion } from '../src/documentos.ts';
import { fmt } from '../src/money.ts';

test('carátula: usa los números del motor y marca lo pendiente', () => {
  const sim = simular({ productoId: 'personal-v1', monto: 20_000_00, plazo: 12, frecuencia: 'mensual', fecha: '2026-11-18' });
  const h = documentoContratacion({ sim, fecha: '2026-11-18' });
  for (const x of [fmt(sim.monto), fmt(sim.totalAPagar), fmt(sim.pago), fmt(sim.montoDispersado), fmt(sim.comisionApertura), (sim.cat * 100).toFixed(1) + '%', '55.0%'])
    assert.ok(h.includes(x), `falta ${x}`);
  assert.equal((h.match(/<tbody><tr><td>\d/g) ?? []).length, 1);
  assert.equal((h.match(/<tr><td>\d+<\/td><td class="l">/g) ?? []).length, 12, '12 filas en la tabla');
  assert.ok(h.includes('$290.00'), 'gasto de cobranza con IVA');
  assert.match(h, /número RECA/); assert.match(h, /Nombre del cliente/);
  assert.match(h, /no es una aprobación/);
});

test('carátula escapa el nombre del cliente', () => {
  const sim = simular({ productoId: 'personal-v1', monto: 5_000_00, plazo: 6, frecuencia: 'mensual' });
  const h = documentoContratacion({ sim, fecha: '2026-11-18', cliente: { nombre: '<script>x</script>' } });
  assert.ok(!h.includes('<script>x'));
  assert.ok(h.includes('&lt;script&gt;'));
});

test('API: carátula pública de simulación y del préstamo propio (HTML)', async () => {
  const { prestamo } = sembrarDemo();
  assert.match(documentoPrestamo(prestamo.id), /Mariana González/);
  await new Promise<void>(r => server.listen(0, r));
  const port = (server.address() as any).port;
  try {
    const r = await fetch(`http://localhost:${port}/api/documentos/caratula`, { method: 'POST', body: JSON.stringify({ productoId: 'personal-v1', monto: 20_000_00, plazo: 12, frecuencia: 'mensual' }) });
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type')!, /text\/html/);
    assert.match(await r.text(), /Carátula de crédito/);
    const mal = await fetch(`http://localhost:${port}/api/documentos/caratula`, { method: 'POST', body: JSON.stringify({ productoId: 'personal-v1', monto: 1, plazo: 12, frecuencia: 'mensual' }) });
    assert.equal(mal.status, 400);
    assert.equal((await fetch(`http://localhost:${port}/api/prestamos/${prestamo.id}/caratula`)).status, 401);
  } finally { server.close(); }
});

test('monto con letra para el pagaré', async () => {
  const { montoEnLetra } = await import('../src/documentos.ts');
  assert.equal(montoEnLetra(20_000_00), 'veinte mil pesos 00/100 M.N.');
  assert.equal(montoEnLetra(21_000_00), 'veintiún mil pesos 00/100 M.N.');
  assert.equal(montoEnLetra(41_345_77), 'cuarenta y un mil trescientos cuarenta y cinco pesos 77/100 M.N.');
  assert.equal(montoEnLetra(100_000_00), 'cien mil pesos 00/100 M.N.');
  assert.equal(montoEnLetra(1_000_000_00), 'un millón de pesos 00/100 M.N.');
  assert.equal(montoEnLetra(1_00), 'un peso 00/100 M.N.');
});

test('los 4 documentos llevan su sección y el nombre del cliente con sesión', async () => {
  const sim = simular({ productoId: 'personal-v1', monto: 20_000_00, plazo: 12, frecuencia: 'mensual' });
  const h = documentoContratacion({ sim, fecha: '2026-11-20', cliente: { nombre: 'Ana López' } });
  for (const id of ['caratula', 'tabla', 'contrato', 'pagare']) assert.match(h, new RegExp(`id="${id}"`));
  assert.match(h, /veinte mil pesos 00\/100 M\.N\./);
  assert.match(h, /Ana López<br>Suscriptor/);
  const { server: srv } = await import('../src/server.ts');
  const { firmarToken } = await import('../src/auth.ts');
  const { sembrarDemo: sem } = await import('../src/seed.ts');
  sem();
  await new Promise<void>(r => srv.listen(0, r));
  const port = (srv.address() as any).port;
  try {
    const body = JSON.stringify({ productoId: 'personal-v1', monto: 20_000_00, plazo: 12, frecuencia: 'mensual' });
    const con = await (await fetch(`http://localhost:${port}/api/documentos/caratula`, { method: 'POST', body, headers: { Authorization: `Bearer ${firmarToken('8100002290')}` } })).text();
    assert.match(con, /Mariana González<br>Suscriptor/);
    const falso = await fetch(`http://localhost:${port}/api/documentos/caratula`, { method: 'POST', body, headers: { Authorization: 'Bearer x.y.z' } });
    assert.equal(falso.status, 200, 'token inválido no rompe la oferta pública');
    assert.match(await falso.text(), /Nombre del cliente/);
  } finally { srv.close(); }
});
