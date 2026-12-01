import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as svc from '../src/service.ts';
import { sembrarDemo } from '../src/seed.ts';
import { storeMemoria } from '../src/store.ts';
import { server } from '../src/server.ts';

const mty = (d: string, h: number, m = 0) => new Date(Date.parse(`${d}T00:00:00Z`) + ((h + 6) * 60 + m) * 60_000); // Monterrey = UTC-6

test('envío automático: una vez al día, desde las 10:00 de Monterrey y dentro del horario', () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01'); svc._reiniciarEnvioAuto();
  assert.equal(svc.envioAutomatico(mty('2026-10-01', 9, 59)), null, 'antes de las 10 no corre');
  const r = svc.envioAutomatico(mty('2026-10-01', 10, 0))!;
  assert.equal(r.fecha, '2026-10-01'); assert.equal(r.resultado!.simulados, 1, 'el aviso de atraso de Carlos');
  assert.equal(svc.envioAutomatico(mty('2026-10-01', 10, 1)), null, 'no repite el mismo día');
  assert.equal(svc.envioAutomatico(mty('2026-10-01', 15)), null);
  svc._reiniciarEnvioAuto(); // reinicio del proceso a media mañana: vuelve a correr pero no duplica mensajes
  assert.deepEqual({ ...svc.envioAutomatico(mty('2026-10-01', 11))!.resultado, fecha: 'x' }, { fecha: 'x', enviados: 0, simulados: 0, yaEnviados: 1, fallidos: 0 });
  assert.equal(svc.estadoEnvioAuto(true).ultimaCorrida?.fecha, '2026-10-01');
  svc._reiniciarEnvioAuto();
  assert.equal(svc.envioAutomatico(mty('2026-10-02', 20, 30)), null, 'después del cierre (20:00) ya no manda');
  assert.equal(svc.listarAuditoria().filter(a => a.usuario === 'reloj-cobranza').length, 2, 'cada corrida queda en la auditoría');
});

test('promesas: cumplida, parcial, incumplida, vigente y reemplazada; tasa por origen', () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  const carlos = svc.listarCartera('2026-10-01').find(p => p.clienteNombre === 'Carlos Garza')!;
  const g = (d: string, h: number, fecha: string, monto: number) =>
    svc.registrarGestion(carlos.id, { canal: 'llamada', resultado: 'promesa_pago', nota: 'promete', promesa: { fecha, monto } }, 'dev-cobranza', mty(d, h));
  const pagar = (fecha: string, monto: number, ref: string) => svc.registrarPago({ prestamoId: carlos.id, monto, metodo: 'spei', referencia: ref, folio: ref, fecha });
  g('2026-10-01', 10, '2026-10-03', 1_000_00); pagar('2026-10-03', 1_000_00, 'SPEI-AUTO-001');            // cumplida
  g('2026-10-05', 10, '2026-10-08', 2_000_00); pagar('2026-10-07', 500_00, 'SPEI-AUTO-002');              // parcial
  g('2026-10-10', 10, '2026-10-12', 1_500_00);                                                             // incumplida
  g('2026-10-15', 10, '2026-10-20', 1_000_00); g('2026-10-16', 10, '2026-10-22', 1_000_00);              // la primera se reemplaza; la segunda sigue vigente
  const r = svc.reportePromesas('2026-10-01', '2026-10-31', '2026-10-18');
  assert.deepEqual(r.promesas.map(p => p.estado), ['cumplida', 'parcial', 'incumplida', 'reemplazada', 'vigente']);
  assert.equal(r.resumen.tasaCumplimiento, 33.3, '1 de 3 resueltas');
  assert.equal(r.resumen.montoPrometido, 4_500_00); assert.equal(r.resumen.montoPagado, 1_500_00);
  assert.deepEqual(r.porOrigen, [{ grupo: 'dev-cobranza', promesas: 5, tasaCumplimiento: 33.3 }]);
  assert.throws(() => svc.reportePromesas('2026-10-31', '2026-10-01'), /Periodo inválido/);
});

test('API: estado del envío automático y reporte de promesas solo para cobranza', async () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  await new Promise<void>(r => server.listen(0, r));
  const u = `http://localhost:${(server.address() as any).port}`;
  try {
    const get = (k: string, path: string) => fetch(u + path, { headers: { 'X-Norti-Key': k } });
    assert.equal((await get('dev-analista', '/internal/cobranza/promesas?desde=2026-10-01&hasta=2026-10-31')).status, 403);
    assert.equal((await get('dev-cobranza', '/internal/cobranza/promesas?desde=x&hasta=y')).status, 400);
    assert.equal((await (await get('dev-cobranza', '/internal/cobranza/promesas?desde=2026-10-01&hasta=2026-10-31')).json()).resumen.promesas, 0);
    const a = await (await get('dev-cobranza', '/internal/cobranza/auto')).json();
    assert.equal(a.activo, false, 'apagado por omisión'); assert.equal(a.hora, 10);
  } finally { server.close(); }
});
