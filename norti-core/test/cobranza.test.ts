import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisoDelDia, dentroDeHorario, fechaLocal, textoAviso } from '../src/cobranza.ts';
import * as svc from '../src/service.ts';
import { sembrarDemo } from '../src/seed.ts';
import { storeMemoria } from '../src/store.ts';

const base = { prestamoId: 'p1', clienteId: 'c1', nombre: 'Ana López', telefono: '8112345678', diasAtraso: 0, saldoExigible: 2_296_99 };
const cuotas = (pend: number) => [{ numero: 1, fecha: '2026-12-10', pendiente: pend }, { numero: 2, fecha: '2027-01-10', pendiente: 2_296_99 }];

test('cobranza: calendario de avisos por cuota', () => {
  const p = { ...base, cuotas: cuotas(2_296_99) };
  assert.equal(avisoDelDia(p, '2026-12-07')?.plantilla, 'recordatorio_3d');
  assert.equal(avisoDelDia(p, '2026-12-08'), null);
  assert.equal(avisoDelDia(p, '2026-12-10')?.plantilla, 'vence_hoy');
  assert.equal(avisoDelDia(p, '2026-12-11')?.plantilla, 'atraso_1d');
  assert.equal(avisoDelDia(p, '2026-12-12'), null, 'un solo aviso por día del calendario');
  assert.equal(avisoDelDia(p, '2026-12-17')?.plantilla, 'atraso_7d');
  assert.equal(avisoDelDia(p, '2027-01-07'), null, 'con atraso no se manda el recordatorio de la siguiente cuota');
  const pagada = { ...base, cuotas: cuotas(0) };
  assert.equal(avisoDelDia(pagada, '2026-12-11'), null);
  assert.equal(avisoDelDia(pagada, '2027-01-07')?.cuota, 2);
  const a = avisoDelDia(p, '2026-12-07')!;
  assert.equal(a.clave, 'p1:1:recordatorio_3d');
  assert.match(a.mensaje, /^Norti: hola Ana, tu pago de \$2,296\.99 vence el 10 de diciembre\./);
  for (const pl of ['recordatorio_3d', 'vence_hoy', 'atraso_1d', 'atraso_30d'] as const) {
    const t = textoAviso(pl, 'Ana López', 2_296_99, '2026-12-10', 30);
    assert.ok(t.startsWith('Norti:') && t.includes('Si ya pagaste'), 'se identifica y aclara si ya pagó');
    assert.doesNotMatch(t, /demanda|embargo|cárcel|buró|familia|trabajo/i, 'sin amenazas ni terceros');
    assert.ok(t.length <= 320, 'cabe en 2 SMS');
  }
});

test('cobranza: horario y día de Monterrey', () => {
  assert.equal(dentroDeHorario(new Date('2026-11-24T14:48:00Z')), false, '8:48 en Monterrey');
  assert.equal(dentroDeHorario(new Date('2026-11-24T16:00:00Z')), true, '10:00');
  assert.equal(dentroDeHorario(new Date('2026-11-25T02:30:00Z')), false, '20:30');
  assert.equal(fechaLocal(new Date('2026-11-25T02:30:00Z')), '2026-11-24', 'en UTC ya es mañana, en Monterrey no');
});

test('cobranza: avisos de la cartera y envío una sola vez', () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  let hoy = svc.avisosCobranza('2026-10-01');
  assert.deepEqual(hoy.map(a => [a.nombre, a.plantilla]), [['Carlos Garza', 'atraso_30d']]);
  assert.ok(hoy[0].monto > 0 && hoy[0].envio === null);
  assert.throws(() => svc.enviarAvisos(new Date('2026-10-01T13:00:00Z')), /Fuera del horario/);
  const r1 = svc.enviarAvisos(new Date('2026-10-01T17:00:00Z'));
  assert.deepEqual(r1, { fecha: '2026-10-01', enviados: 0, simulados: 1, yaEnviados: 0, fallidos: 0 }, 'sin proveedor queda simulado');
  assert.equal(svc.enviarAvisos(new Date('2026-10-01T18:00:00Z')).yaEnviados, 1, 'no se repite');
  assert.equal(svc.avisosCobranza('2026-10-01')[0].envio?.estatus, 'simulado');

  assert.deepEqual(svc.avisosCobranza('2026-10-29').map(a => [a.nombre, a.plantilla]), [['Mariana González', 'recordatorio_3d']]);
  const enviados: string[] = [];
  svc.configurarMensajeria(() => { throw new Error('proveedor caído'); });
  try {
    assert.equal(svc.enviarAvisos(new Date('2026-10-31T17:00:00Z')).fallidos, 1, 'Carlos llega a 60 días');
    svc.configurarMensajeria((tel, msg) => { enviados.push(tel + ' ' + msg); });
    assert.equal(svc.enviarAvisos(new Date('2026-10-31T18:00:00Z')).enviados, 1, 'el fallido se reintenta');
    assert.match(enviados[0], /^8100002292 Norti: hola Carlos, tu préstamo tiene 60 días de atraso/);
  } finally { svc.configurarMensajeria(null); }
  assert.throws(() => svc.avisosCobranza('ayer'), /Fecha inválida/);
});
