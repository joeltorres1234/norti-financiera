import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as svc from '../src/service.ts';
import { sembrarDemo } from '../src/seed.ts';
import { storeMemoria } from '../src/store.ts';
import { server } from '../src/server.ts';

// sembrarDemo('2026-10-01'): Carlos lleva 30 días de atraso (aviso atraso_30d); Mariana paga el 1 de noviembre (recordatorio el 29 oct)
const a11 = (d: string, h = 17) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00Z`); // 17 UTC = 11:00 en Monterrey

test('gestiones de cobranza: validaciones, horario, tope diario y promesa que pausa los avisos de atraso', () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  const carlos = svc.listarCartera('2026-10-01').find(p => p.clienteNombre === 'Carlos Garza')!;
  const g = (x: any, ahora = a11('2026-10-01')) => svc.registrarGestion(carlos.id, x, 'dev-cobranza', ahora);
  assert.throws(() => g({ canal: 'visita', resultado: 'contactado', nota: 'x' }), /Canal/);
  assert.throws(() => g({ canal: 'llamada', resultado: 'contactado', nota: ' ' }), /nota/);
  assert.throws(() => g({ canal: 'llamada', resultado: 'no_contesta', nota: 'x' }, a11('2026-10-01', 3)), /horario/, '21:00 del día anterior en Monterrey');
  assert.throws(() => g({ canal: 'llamada', resultado: 'promesa_pago', nota: 'x', promesa: { fecha: '2026-09-30', monto: 100 } }), /hoy o después/);
  assert.throws(() => g({ canal: 'llamada', resultado: 'promesa_pago', nota: 'x', promesa: { fecha: '2026-11-15', monto: 100 } }), /30 días/);
  assert.throws(() => g({ canal: 'llamada', resultado: 'promesa_pago', nota: 'x', promesa: { fecha: '2026-10-05', monto: 999_999_99 } }), /Monto/);
  assert.equal(svc.avisosCobranza('2026-10-01').length, 1, 'antes de la promesa sí hay aviso de atraso');
  g({ canal: 'llamada', resultado: 'no_contesta', nota: 'Buzón' });
  const prom = g({ canal: 'llamada', resultado: 'promesa_pago', nota: 'Paga el lunes en OXXO', promesa: { fecha: '2026-10-05', monto: 3_500_00 } }, a11('2026-10-01', 18));
  assert.equal(prom.usuario, 'dev-cobranza');
  g({ canal: 'mensaje', resultado: 'contactado', nota: 'Le mandé su referencia OXXO' }, a11('2026-10-01', 19));
  assert.throws(() => g({ canal: 'llamada', resultado: 'contactado', nota: 'otra' }, a11('2026-10-01', 20)), /Ya hay 3 gestiones/);
  assert.deepEqual(svc.promesaVigente(carlos.id, '2026-10-01'), { fecha: '2026-10-05', monto: 3_500_00 });
  assert.equal(svc.avisosCobranza('2026-10-01').length, 0, 'con promesa vigente no se manda el aviso de atraso');
  assert.equal(svc.promesaVigente(carlos.id, '2026-10-06'), null, 'la promesa vencida ya no pausa');
  const det = svc.detallePrestamoInterno(carlos.id, '2026-10-01');
  assert.equal(det.gestiones.length, 3); assert.equal(det.gestiones[0].canal, 'mensaje', 'la más reciente primero');
});

test('el cliente apaga los recordatorios desde la app; los avisos de atraso siguen', async () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  assert.deepEqual(svc.avisosCobranza('2026-10-29').map(a => a.nombre), ['Mariana González']);
  await new Promise<void>(r => server.listen(0, r));
  const port = (server.address() as any).port;
  try {
    const u = `http://localhost:${port}`;
    const { codigoDev } = await (await fetch(u + '/api/auth/otp', { method: 'POST', body: JSON.stringify({ telefono: '8100002290' }) })).json();
    const { token } = await (await fetch(u + '/api/auth/verificar', { method: 'POST', body: JSON.stringify({ telefono: '8100002290', codigo: codigoDev }) })).json();
    const put = (b: unknown) => fetch(u + '/api/yo/avisos', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(b) });
    assert.equal((await put({ recordatorios: 'no' })).status, 400);
    const r = await put({ recordatorios: false });
    assert.equal(r.status, 200); assert.deepEqual((await r.json()).avisos, { recordatorios: false });
    assert.equal(svc.avisosCobranza('2026-10-29').length, 0, 'ya no recibe el recordatorio');
    const lejos = await fetch(u + '/internal/prestamos/x/gestiones', { method: 'POST', headers: { 'X-Norti-Key': 'dev-analista' }, body: '{}' });
    assert.equal(lejos.status, 403, 'solo cobranza registra gestiones');
  } finally { server.close(); }
});

test('app: el cliente ve sus avisos y promete un pago, que pausa los avisos de atraso', () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  const carlos = svc.listarCartera('2026-10-01').find(p => p.clienteNombre === 'Carlos Garza')!;
  const mariana = svc.listarCartera('2026-10-01').find(p => p.clienteNombre === 'Mariana González')!;
  svc.enviarAvisos(a11('2026-10-01'));
  const vista = svc.cobranzaCliente(carlos.id, a11('2026-10-01'));
  assert.equal(vista.avisos.length, 1); assert.match(vista.avisos[0].mensaje, /^Norti: hola Carlos/);
  assert.equal(vista.promesaVigente, null); assert.equal(vista.recordatorios, true);
  const ahora = a11('2026-10-02', 4); // 22:00 del 1 de oct en Monterrey: la app sí deja prometer fuera del horario de cobranza
  assert.throws(() => svc.promesaDesdeApp(mariana.id, { fecha: '2026-10-03', monto: 100_00 }, ahora), /No tienes pagos vencidos/);
  assert.throws(() => svc.promesaDesdeApp(carlos.id, { fecha: '2026-10-20', monto: 100_00 }, ahora), /hasta 7 días/);
  assert.throws(() => svc.promesaDesdeApp(carlos.id, { fecha: '2026-09-30', monto: 100_00 }, ahora), /hoy en adelante/);
  const r = svc.promesaDesdeApp(carlos.id, { fecha: '2026-10-05', monto: 3_500_00 }, ahora);
  assert.deepEqual(r.promesaVigente, { fecha: '2026-10-05', monto: 3_500_00 });
  assert.throws(() => svc.promesaDesdeApp(carlos.id, { fecha: '2026-10-06', monto: 100_00 }, ahora), /Ya tienes una promesa/);
  assert.equal(svc.listarGestiones(carlos.id)[0].canal, 'app');
  assert.equal(svc.avisosCobranza('2026-10-02').length, 0);
});
