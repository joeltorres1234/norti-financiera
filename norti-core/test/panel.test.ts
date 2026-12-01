import { test } from 'node:test';
import assert from 'node:assert/strict';
import { server } from '../src/server.ts';
import { sembrarDemo } from '../src/seed.ts';
import * as svc from '../src/service.ts';

test('panel: solicitudes por revisar, decisión con motivo y cartera por atraso', async () => {
  sembrarDemo('2026-11-19');
  const rev = svc.listarSolicitudes('en_revision');
  assert.equal(rev.length, 1); assert.equal(rev[0].clienteNombre, 'Luis Treviño');
  assert.ok(rev[0].relacionPagoIngreso! > 0.24);
  assert.throws(() => svc.aprobarManual(rev[0].id, '  '), /motivo/);
  const aprobada = svc.listarSolicitudes('aprobada');
  assert.equal(aprobada.length, 0);
  const otra = svc.listarSolicitudes('dispersada')[0];
  assert.throws(() => svc.aprobarManual(otra.id, 'x'), /en revisión/);
  assert.throws(() => svc.rechazarManual(otra.id, 'x'), /ya no se puede/);

  const cartera = svc.listarCartera('2026-11-19');
  assert.equal(cartera.length, 2);
  assert.equal(cartera[0].clienteNombre, 'Carlos Garza', 'los atrasados van primero');
  assert.equal(cartera[0].bucket, '30-59');
  assert.equal(cartera[1].bucket, 'al_corriente');
  const det = svc.detallePrestamoInterno(cartera[0].id, '2026-11-19');
  assert.equal(det.cliente?.nombre, 'Carlos Garza');
  assert.equal(det.amortizacion.filter(a => a.estatus === 'vencida').length, 1, 'la que vence hoy aún no está vencida');
  assert.equal(det.pagos.length, 1);

  await new Promise<void>(r => server.listen(0, r));
  const port = (server.address() as any).port;
  const call = (m: string, p: string, b?: unknown, key = 'dev-internal') => fetch(`http://localhost:${port}${p}`, { method: m, headers: { 'X-Norti-Key': key }, body: b ? JSON.stringify(b) : undefined });
  try {
    const pg = await fetch(`http://localhost:${port}/panel`);
    assert.match(pg.headers.get('content-type')!, /text\/html/); assert.match(await pg.text(), /Panel interno/);
    assert.equal((await call('GET', '/internal/solicitudes', undefined, 'mala')).status, 403);
    const r = await call('POST', `/internal/solicitudes/${rev[0].id}/rechazar`, { nota: 'Capacidad de pago ajustada con deuda actual' });
    assert.equal(r.status, 200); assert.equal((await r.json()).estatus, 'rechazada');
    assert.equal((await (await call('GET', '/internal/solicitudes?estatus=en_revision')).json()).length, 0);
    assert.equal((await (await call('GET', '/internal/prestamos')).json()).length, 2);
  } finally { server.close(); }
});
