import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as svc from '../src/service.ts';
import { sembrarDemo } from '../src/seed.ts';
import { storeMemoria } from '../src/store.ts';
import { server } from '../src/server.ts';

test('estado de cuenta: cifras que cuadran mes con mes y con el saldo actual', () => {
  svc.usarStore(storeMemoria());
  const { prestamo } = sembrarDemo('2026-11-28'); // Mariana: dispersado 28 jun, 5 pagos puntuales
  const hoy = '2026-11-28';
  const per = svc.periodosEstadoCuenta(prestamo.id, hoy);
  assert.deepEqual(per.map(p => p.periodo), ['2026-11', '2026-10', '2026-09', '2026-08', '2026-07', '2026-06']);
  assert.deepEqual(per.filter(p => p.parcial).map(p => p.periodo), ['2026-11']);
  let anterior: number | null = null;
  for (const { periodo } of per.slice().reverse()) {
    const e = svc.estadoCuenta(prestamo.id, periodo, hoy);
    const aCapital = e.pagos.reduce((a, p) => a + p.capital + p.prepago, 0);
    assert.equal(e.saldoInicial - aCapital, e.saldoFinal, `capital cuadra en ${periodo}`);
    if (anterior !== null) assert.equal(e.saldoInicial, anterior, `el saldo inicial de ${periodo} es el final del mes anterior`);
    anterior = e.saldoFinal;
    for (const p of e.pagos) assert.equal(p.capital + p.interes + p.iva + p.moratorio + p.gastoCobranza + p.prepago + p.sobrante, p.monto, 'cada pago se reparte completo');
  }
  assert.equal(anterior, svc.obtenerPrestamo(prestamo.id, hoy).saldoInsoluto, 'el último corte coincide con el saldo del sistema');
  const jun = svc.estadoCuenta(prestamo.id, '2026-06', hoy);
  assert.deepEqual([jun.desde, jun.saldoInicial, jun.pagos.length], ['2026-06-28', 30_000_00, 0], 'el primer mes empieza el día de la dispersión');
  const jul = svc.estadoCuenta(prestamo.id, '2026-07', hoy);
  assert.equal(jul.pagos.length, 1); assert.ok(jul.cargos.interes > 0 && jul.cargos.ivaInteres > 0 && jul.cargos.moratorio === 0);
  assert.equal(jul.pagos[0].interes, jul.cargos.interes, 'pagó puntual: el interés cobrado es el que venció');
  assert.throws(() => svc.estadoCuenta(prestamo.id, '2026-05', hoy), /No hay estado de cuenta/);
  assert.throws(() => svc.estadoCuenta(prestamo.id, '2026-12', hoy), /No hay estado de cuenta/);
  assert.throws(() => svc.estadoCuenta(prestamo.id, '2026-13', hoy), /Periodo inválido/);
});

test('estado de cuenta: atraso con moratorios y descarga por API solo para el dueño', async () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-11-28');
  const carlos = svc.listarCartera('2026-11-28').find(p => p.clienteNombre === 'Carlos Garza')!;
  const oct = svc.estadoCuenta(carlos.id, '2026-10', '2026-11-28');
  assert.ok(oct.diasAtraso > 0 && oct.exigibleAlCorte > 0, 'al corte de octubre ya debía');
  assert.ok(oct.cargos.moratorio > 0 && oct.cargos.gastoCobranza > 0, 'muestra moratorios y gastos de cobranza del mes');
  await new Promise<void>(r => server.listen(0, r));
  const port = (server.address() as any).port, u = `http://localhost:${port}`;
  const token = async (tel: string) => {
    const { codigoDev } = await (await fetch(u + '/api/auth/otp', { method: 'POST', body: JSON.stringify({ telefono: tel }) })).json();
    return (await (await fetch(u + '/api/auth/verificar', { method: 'POST', body: JSON.stringify({ telefono: tel, codigo: codigoDev }) })).json()).token;
  };
  try {
    const h = { Authorization: `Bearer ${await token('8100002292')}` };
    const lista = await (await fetch(`${u}/api/prestamos/${carlos.id}/estados-cuenta`, { headers: h })).json();
    assert.ok(lista.length >= 4);
    const r = await fetch(`${u}/api/prestamos/${carlos.id}/estado-cuenta?periodo=2026-10`, { headers: h });
    assert.match(r.headers.get('content-type')!, /text\/html/);
    const html = await r.text();
    assert.match(html, /Estado de cuenta · octubre de 2026/); assert.match(html, /Carlos Garza/); assert.match(html, /Intereses moratorios/);
    const otro = { Authorization: `Bearer ${await token('8100002290')}` };
    assert.equal((await fetch(`${u}/api/prestamos/${carlos.id}/estado-cuenta?periodo=2026-10`, { headers: otro })).status, 403);
    assert.equal((await fetch(`${u}/internal/prestamos/${carlos.id}/estado-cuenta?periodo=2026-10`, { headers: { 'X-Norti-Key': 'dev-cobranza' } })).status, 200);
  } finally { server.close(); }
});
