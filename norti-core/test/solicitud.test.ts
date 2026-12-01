import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as svc from '../src/service.ts';
import { sembrarDemo } from '../src/seed.ts';

test('solicitud desde la app: guarda evidencia de aceptación, ignora campos extra y no permite dos en proceso', () => {
  const { cliente } = sembrarDemo(); // Mariana: su solicitud anterior ya está dispersada
  const s = svc.crearSolicitud({ clienteId: cliente.id, productoId: 'personal-v1', monto: 10_000_00, plazo: 6, frecuencia: 'mensual',
    aceptaDocumentos: true, estatus: 'aprobada', motivo: 'hack' } as any);
  assert.equal(s.estatus, 'enviada');
  assert.equal(s.motivo, null);
  assert.equal((s as any).aceptaDocumentos, undefined);
  assert.match(s.aceptacion!.documentosSha256, /^[0-9a-f]{64}$/);
  assert.match(s.timeline[0].nota!, /Documentos aceptados/);
  assert.throws(() => svc.crearSolicitud({ clienteId: cliente.id, productoId: 'personal-v1', monto: 5_000_00, plazo: 6, frecuencia: 'mensual' }), /en proceso/);
  assert.equal(svc.listarSolicitudesCliente(cliente.id)[0].id, s.id, 'la más reciente primero');
  svc.rechazarManual(s.id, 'prueba');
  assert.doesNotThrow(() => svc.crearSolicitud({ clienteId: cliente.id, productoId: 'personal-v1', monto: 5_000_00, plazo: 6, frecuencia: 'mensual' }), 'tras rechazo puede volver a pedir');
});
