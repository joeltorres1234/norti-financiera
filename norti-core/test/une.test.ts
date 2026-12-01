import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as svc from '../src/service.ts';
import { sembrarDemo } from '../src/seed.ts';
import { storeMemoria } from '../src/store.ts';
import { server } from '../src/server.ts';

const a11 = (d: string, h = 17) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00Z`); // 11:00 en Monterrey

test('UNE: abrir folio valida datos, dueño del préstamo y tope de 5 abiertos', () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  const cart = svc.listarCartera('2026-10-01');
  const carlos = cart.find(p => p.clienteNombre === 'Carlos Garza')!, mariana = cart.find(p => p.clienteNombre === 'Mariana González')!;
  const ok = { tipo: 'aclaracion', motivo: 'pago_no_aplicado', descripcion: 'Pagué en OXXO el 28 y no se ve' };
  assert.throws(() => svc.abrirAclaracion(carlos.clienteId, { ...ok, tipo: 'reclamo' }), /aclaración, queja o consulta/);
  assert.throws(() => svc.abrirAclaracion(carlos.clienteId, { ...ok, motivo: 'x' }), /motivo/);
  assert.throws(() => svc.abrirAclaracion(carlos.clienteId, { ...ok, descripcion: 'corto' }), /10 a 2,000/);
  assert.throws(() => svc.abrirAclaracion(carlos.clienteId, { ...ok, prestamoId: mariana.id }), svc.ErrorAcceso);
  const a = svc.abrirAclaracion(carlos.clienteId, { ...ok, prestamoId: carlos.id }, a11('2026-10-01'));
  assert.match(a.folio, /^UNE-2610-[0-9A-F]{6}$/);
  assert.equal(a.fechaLimite, '2026-10-31'); assert.equal(a.estatus, 'recibida');
  for (let i = 0; i < 4; i++) svc.abrirAclaracion(carlos.clienteId, { tipo: 'consulta', motivo: 'otro', descripcion: 'Pregunta número ' + i });
  assert.throws(() => svc.abrirAclaracion(carlos.clienteId, { tipo: 'consulta', motivo: 'otro', descripcion: 'Una más de las que caben' }), /5 folios/);
});

test('UNE: aclaración abierta pausa avisos de atraso; atender y responder; el cliente no ve notas internas', () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  const carlos = svc.listarCartera('2026-10-01').find(p => p.clienteNombre === 'Carlos Garza')!;
  assert.equal(svc.avisosCobranza('2026-10-01').length, 1);
  const q = svc.abrirAclaracion(carlos.clienteId, { tipo: 'queja', motivo: 'cobranza_indebida', descripcion: 'Me marcaron muy tarde' , prestamoId: carlos.id });
  assert.equal(svc.avisosCobranza('2026-10-01').length, 1, 'una queja no pausa la cobranza');
  const a = svc.abrirAclaracion(carlos.clienteId, { tipo: 'aclaracion', motivo: 'pago_no_aplicado', descripcion: 'Pagué y no aparece', prestamoId: carlos.id }, a11('2026-10-01'));
  assert.equal(svc.avisosCobranza('2026-10-01').length, 0, 'aclaración abierta: no se cobra mientras se resuelve');
  assert.throws(() => svc.atenderAclaracion(a.id, ' ', 'dev-analista'), /nota/);
  svc.atenderAclaracion(a.id, 'Revisando con OXXO la referencia', 'dev-analista');
  assert.throws(() => svc.atenderAclaracion(a.id, 'otra', 'dev-analista'), /ya está en atención/);
  assert.throws(() => svc.responderAclaracion(a.id, { respuesta: 'Corto', procede: true }, 'dev-analista'), /20 caracteres/);
  assert.throws(() => svc.responderAclaracion(a.id, { respuesta: 'Ya quedó aplicado tu pago del 28 de septiembre.' }, 'dev-analista'), /procede/);
  svc.responderAclaracion(a.id, { respuesta: 'Ya quedó aplicado tu pago del 28 de septiembre.', procede: true, nota: 'Conciliado' }, 'dev-cumplimiento');
  assert.throws(() => svc.responderAclaracion(a.id, { respuesta: 'Otra respuesta más larga de veinte', procede: false }, 'x'), /ya fue respondido/);
  assert.equal(svc.avisosCobranza('2026-10-01').length, 1, 'respondida: vuelve el aviso');
  const vista = svc.aclaracionesCliente(carlos.clienteId);
  assert.equal(vista.length, 2);
  const v = vista.find(x => x.id === a.id)!;
  assert.equal(v.procede, true); assert.equal(v.estatus, 'respondida');
  assert.ok(!JSON.stringify(vista).includes('dev-'), 'sin nombres del equipo');
  assert.ok(!JSON.stringify(vista).includes('Revisando con OXXO'), 'sin notas internas');
  const lista = svc.listarAclaraciones('abiertas', '2026-10-21');
  assert.deepEqual(lista.map(x => x.id), [q.id]); assert.equal(lista[0].clienteNombre, 'Carlos Garza');
  assert.equal(lista[0].diasRestantes, 10 + Math.round((Date.parse(q.fechaLimite) - Date.parse('2026-10-31')) / 86_400_000));
});

test('UNE por API: el cliente abre folio con Idempotency-Key; solo analista y cumplimiento lo atienden', async () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  await new Promise<void>(r => server.listen(0, r));
  const u = `http://localhost:${(server.address() as any).port}`;
  try {
    const { codigoDev } = await (await fetch(u + '/api/auth/otp', { method: 'POST', body: JSON.stringify({ telefono: '8100002290' }) })).json();
    const { token } = await (await fetch(u + '/api/auth/verificar', { method: 'POST', body: JSON.stringify({ telefono: '8100002290', codigo: codigoDev }) })).json();
    const H = { Authorization: `Bearer ${token}`, 'Idempotency-Key': 'une-prueba-0001' };
    const body = JSON.stringify({ tipo: 'consulta', motivo: 'contrato', descripcion: '¿Puedo adelantar pagos sin penalización?' });
    const r1 = await (await fetch(u + '/api/aclaraciones', { method: 'POST', headers: H, body })).json();
    const r2 = await (await fetch(u + '/api/aclaraciones', { method: 'POST', headers: H, body })).json();
    assert.equal(r1.folio, r2.folio, 'misma llave, mismo folio');
    assert.equal((await (await fetch(u + '/api/aclaraciones', { headers: H })).json()).length, 1);
    const ver = (k: string) => fetch(u + '/internal/aclaraciones?estatus=abiertas', { headers: { 'X-Norti-Key': k } });
    assert.equal((await ver('dev-cobranza')).status, 403);
    assert.equal((await (await ver('dev-cumplimiento')).json()).length, 1);
    const resp = await fetch(u + `/internal/aclaraciones/${r1.id}/responder`, { method: 'POST', headers: { 'X-Norti-Key': 'dev-analista' },
      body: JSON.stringify({ respuesta: 'Sí, puedes adelantar pagos sin penalización desde la app.' }) });
    assert.equal(resp.status, 200);
    assert.equal(svc.listarAuditoria().some(e => e.ruta?.includes('/responder')), true, 'queda en la auditoría');
  } finally { server.close(); }
});
