import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as svc from '../src/service.ts';
import { sembrarDemo } from '../src/seed.ts';
import { server } from '../src/server.ts';
import { storeMemoria } from '../src/store.ts';

const nuevo = () => svc.crearCliente({ nombre: 'Gabriela Hernández Garza', curp: 'HEGG560427MVZRRL04', rfc: null, telefono: '8155550001',
  email: 'gaby@correo.com', fechaNacimiento: '', ingresoMensual: 25_000_00 });
const pedir = (clienteId: string) => svc.crearSolicitud({ clienteId, productoId: 'personal-v1', monto: 15_000_00, plazo: 12, frecuencia: 'mensual', aceptaDocumentos: true });
const buenos = { deudaMensualActual: 0, scoreBuro: 700, antiguedadEmpleoMeses: 36, enListasPLD: false };

test('panel: validar identidad con nota y evaluar una solicitud nueva', () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-11-23');
  const c = nuevo(); const s = pedir(c.id);
  assert.throws(() => svc.evaluarSolicitud(s.id, buenos), /KYC pendiente/);
  assert.throws(() => svc.aprobarKyc(c.id, '  '), /cómo verificaste/);
  const fila = svc.listarSolicitudes('enviada').find(x => x.id === s.id)!;
  assert.equal(fila.estatusKyc, 'pendiente');
  svc.aprobarKyc(c.id, 'INE y selfie revisadas por videollamada');
  const tras = svc.obtenerSolicitud(s.id);
  assert.equal(tras.estatus, 'kyc_ok', 'la solicitud que esperaba identidad avanza');
  assert.match(tras.timeline.at(-1)!.nota!, /videollamada/);
  // Datos inválidos no mueven nada (transacción)
  assert.throws(() => svc.evaluarSolicitud(s.id, { ...buenos, scoreBuro: 9000 }), /Score/);
  assert.throws(() => svc.evaluarSolicitud(s.id, { ...buenos, deudaMensualActual: -1 }), /Deuda/);
  assert.throws(() => svc.evaluarSolicitud(s.id, { ...buenos, enListasPLD: 'no' }), /PLD/);
  assert.equal(svc.obtenerSolicitud(s.id).estatus, 'kyc_ok');
  const r = svc.evaluarSolicitud(s.id, { ...buenos, extra: 'x' });
  assert.equal(r.solicitud.estatus, 'aprobada');
  assert.equal(r.solicitud.timeline.filter(t => t.estatus === 'kyc_ok').length, 1, 'no repite el paso de identidad');
  assert.throws(() => svc.evaluarSolicitud(s.id, buenos), /ya fue evaluada/);
});

test('la app no ve notas internas (motivos de buró, alertas PLD ni notas del analista)', async () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-11-23');
  const c = nuevo(); const s = pedir(c.id);
  svc.aprobarKyc(c.id, 'Nota interna del analista');
  svc.evaluarSolicitud(s.id, { ...buenos, enListasPLD: true });
  assert.match(svc.obtenerSolicitud(s.id).motivo!, /PLD/, 'el expediente interno sí lo guarda');
  await new Promise<void>(r => server.listen(0, r));
  const port = (server.address() as any).port;
  try {
    const { codigoDev } = await (await fetch(`http://localhost:${port}/api/auth/otp`, { method: 'POST', body: JSON.stringify({ telefono: c.telefono }) })).json();
    const { token } = await (await fetch(`http://localhost:${port}/api/auth/verificar`, { method: 'POST', body: JSON.stringify({ telefono: c.telefono, codigo: codigoDev }) })).json();
    const h = { Authorization: `Bearer ${token}` };
    const texto = await (await fetch(`http://localhost:${port}/api/solicitudes/${s.id}`, { headers: h })).text()
      + await (await fetch(`http://localhost:${port}/api/solicitudes`, { headers: h })).text()
      + await (await fetch(`http://localhost:${port}/api/yo`, { headers: h })).text();
    assert.doesNotMatch(texto, /PLD|Nota interna|motivo":"/);
    assert.match(texto, /"estatus":"en_revision"/);
    const panel = await (await fetch(`http://localhost:${port}/internal/solicitudes?estatus=en_revision`, { headers: { 'X-Norti-Key': 'dev-internal' } })).json();
    assert.match(panel.find((x: any) => x.id === s.id).motivo, /PLD/);
  } finally { server.close(); }
});
