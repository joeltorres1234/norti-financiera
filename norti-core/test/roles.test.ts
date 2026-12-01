import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as auth from '../src/auth.ts';
import * as svc from '../src/service.ts';
import { server } from '../src/server.ts';
import { sembrarDemo } from '../src/seed.ts';
import { storeMemoria } from '../src/store.ts';

test('operadores: configuración por variable, llaves largas en producción y admin obligatorio', () => {
  const ops = auth.cargarOperadores({ NORTI_OPERADORES: 'ana:analista:llave-ana, beto:cobranza:llave-beto' }, false);
  assert.deepEqual(ops.map(o => [o.usuario, o.rol]), [['ana', 'analista'], ['beto', 'cobranza']], 'sin llaves de desarrollo si hay operadores');
  assert.throws(() => auth.cargarOperadores({ NORTI_OPERADORES: 'ana:jefe:x' }, false), /entrada inválida/);
  assert.throws(() => auth.cargarOperadores({ NORTI_OPERADORES: 'ana:admin:corta' }, true), /24 caracteres/);
  assert.throws(() => auth.cargarOperadores({ NORTI_OPERADORES: 'ana:analista:' + 'x'.repeat(30) }, true), /admin/);
  assert.throws(() => auth.cargarOperadores({ NORTI_OPERADORES: 'a1:analista:misma,b1:cobranza:misma' }, false), /compartir llave/);
  assert.throws(() => auth.cargarOperadores({}, true), /admin/, 'en producción no hay llaves de desarrollo');
  const conVieja = auth.cargarOperadores({ NORTI_INTERNAL_KEY: 'y'.repeat(30) }, true);
  assert.deepEqual(conVieja.map(o => [o.usuario, o.rol]), [['admin', 'admin']], 'NORTI_INTERNAL_KEY sigue funcionando');
});

test('roles: cada operador solo usa sus rutas y queda registrado quién hizo qué', async () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-11-26');
  const rev = svc.listarSolicitudes('en_revision')[0];
  await new Promise<void>(r => server.listen(0, r));
  const port = (server.address() as any).port;
  const call = async (key: string, m: string, p: string, b?: unknown) => {
    const r = await fetch(`http://localhost:${port}${p}`, { method: m, headers: { 'X-Norti-Key': key }, body: b ? JSON.stringify(b) : undefined });
    return { status: r.status, j: await r.json() };
  };
  try {
    assert.deepEqual((await call('dev-analista', 'GET', '/internal/yo')).j, { usuario: 'dev-analista', rol: 'analista', puede: ['solicitudes', 'cartera', 'une'] });
    assert.equal((await call('nadie', 'GET', '/internal/yo')).status, 403);
    // cobranza no decide solicitudes ni ve PLD; cumplimiento no manda avisos; nadie salvo sistema/admin registra pagos
    const neg = await call('dev-cobranza', 'POST', `/internal/solicitudes/${rev.id}/aprobar`, { nota: 'x' });
    assert.deepEqual([neg.status, neg.j.error], [403, 'Tu rol no permite esta acción']);
    assert.equal((await call('dev-cobranza', 'GET', '/internal/reportes/pld?trimestre=2026-T4&tipoCambio=18')).status, 403);
    assert.equal((await call('dev-cumplimiento', 'POST', '/internal/cobranza/enviar')).status, 403);
    assert.equal((await call('dev-analista', 'POST', '/internal/pagos', {})).status, 403);
    assert.equal((await call('dev-analista', 'GET', '/internal/auditoria')).status, 403, 'auditoría solo admin');
    assert.equal((await call('dev-cumplimiento', 'GET', '/internal/reportes/pld?trimestre=2026-T4&tipoCambio=18')).status, 200);
    assert.equal((await call('dev-cobranza', 'GET', '/internal/prestamos')).status, 200);
    const ok = await call('dev-analista', 'POST', `/internal/solicitudes/${rev.id}/aprobar`, { nota: 'Ingreso comprobado con estados de cuenta' });
    assert.equal(ok.status, 200);
    const ev = svc.obtenerSolicitud(rev.id).timeline.at(-1)!;
    assert.deepEqual([ev.estatus, ev.usuario], ['aprobada', 'dev-analista'], 'la decisión guarda quién la tomó');
    const aud = (await call('dev-internal', 'GET', '/internal/auditoria')).j;
    assert.deepEqual(aud.map((a: any) => [a.usuario, a.metodo, a.ruta]).slice(0, 2),
      [['dev-analista', 'POST', `/internal/solicitudes/${rev.id}/aprobar`], ['dev-cumplimiento', 'GET', '/internal/reportes/pld']]);
    assert.ok(!aud.some((a: any) => a.usuario === 'dev-cobranza'), 'los intentos sin permiso no llegan a ejecutarse');
  } finally { server.close(); }
});
