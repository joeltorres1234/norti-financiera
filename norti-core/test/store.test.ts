import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { storeMemoria, storeSqlite, type Store } from '../src/store.ts';
import * as svc from '../src/service.ts';
import { sembrarDemo } from '../src/seed.ts';

const dir = mkdtempSync(join(tmpdir(), 'norti-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

for (const [nombre, crear] of [['memoria', () => storeMemoria()], ['sqlite', () => storeSqlite(join(dir, 'a.db'))]] as [string, () => Store][]) {
  test(`store ${nombre}: copia, transacción y rollback`, () => {
    const st = crear(); const t = st.tabla<{ n: number }>('cosas');
    t.set('a', { n: 1 });
    const x = t.get('a')!; x.n = 99;
    assert.equal(t.get('a')!.n, 1, 'get regresa copia');
    st.transaccion(() => t.set('b', { n: 2 }));
    assert.throws(() => st.transaccion(() => { t.set('a', { n: 5 }); t.set('c', { n: 3 }); throw new Error('falla'); }), /falla/);
    assert.equal(t.get('a')!.n, 1, 'rollback deshace cambios');
    assert.equal(t.get('c'), undefined);
    assert.deepEqual(t.values().map(v => v.n), [1, 2]);
    st.cerrar();
  });
}

test('sqlite: el préstamo sobrevive a reiniciar el servidor', () => {
  const ruta = join(dir, 'norti.db');
  svc.usarStore(storeSqlite(ruta));
  const { cliente, prestamo } = sembrarDemo('2026-11-16');
  const ref = svc.referenciaPago(prestamo.id, 'spei');
  svc.registrarPago({ prestamoId: prestamo.id, monto: 1_000_00, metodo: 'spei', referencia: ref.referencia, fecha: '2026-11-16' });
  const antes = svc.obtenerPrestamo(prestamo.id, '2026-11-16');

  svc.usarStore(storeSqlite(ruta)); // "reinicio": nueva conexión al mismo archivo
  assert.equal(svc.clientePorTelefono(cliente.telefono)?.id, cliente.id);
  const despues = svc.obtenerPrestamo(prestamo.id, '2026-11-16');
  assert.equal(despues.saldoInsoluto, antes.saldoInsoluto);
  assert.equal(svc.listarPagos(prestamo.id).length, 6);
  assert.equal(svc.obtenerSolicitud(prestamo.solicitudId).estatus, 'dispersada');
  assert.equal(sembrarDemo('2026-11-16').prestamo.id, prestamo.id, 'no vuelve a sembrar');
  assert.throws(() => svc.crearCliente({ ...cliente, telefono: '8199999999' }), /CURP/, 'unicidad tras reinicio');
  svc.usarStore(storeMemoria());
});
