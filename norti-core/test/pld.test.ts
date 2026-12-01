import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportePld, periodoTrimestre, csvRelevantes, type OperacionPLD } from '../src/pld.ts';
import * as svc from '../src/service.ts';
import { sembrarDemo } from '../src/seed.ts';
import { storeMemoria } from '../src/store.ts';

const op = (id: string, fecha: string, pesos: number, metodo: OperacionPLD['metodo'] = 'oxxo', cliente = 'c1'): OperacionPLD =>
  ({ pagoId: id, prestamoId: 'p-' + cliente, clienteId: cliente, nombre: cliente === 'c1' ? 'Ana López, "La Güera"' : 'Beto Ruiz', curp: 'LOPA900101MNLPNN01', fecha, monto: pesos * 100, metodo });

test('PLD: periodo, umbral en pesos, relevantes y efectivo fraccionado', () => {
  assert.deepEqual(periodoTrimestre('2026-T4'), { trimestre: '2026-T4', desde: '2026-10-01', hasta: '2026-12-31' });
  assert.equal(periodoTrimestre('2024-T1').hasta, '2024-03-31');
  assert.throws(() => periodoTrimestre('2026-4'), /Trimestre inválido/);
  assert.throws(() => reportePld([], [], '2026-T4', NaN), /Tipo de cambio/);
  const ops = [
    op('a', '2026-10-05', 150_000),              // efectivo sobre el umbral (7,500 USD × 18 = 135,000)
    op('b', '2026-10-05', 150_000, 'spei'),      // transferencia: no es efectivo
    op('c', '2026-11-02', 70_000), op('d', '2026-11-20', 70_000),  // fraccionado: 140,000 en el mes
    op('e', '2026-11-03', 70_000, 'oxxo', 'c2'), op('f', '2026-12-03', 70_000, 'oxxo', 'c2'), // meses distintos: no
    op('g', '2026-09-30', 200_000),              // otro trimestre
  ];
  const r = reportePld(ops, [], '2026-T4', 18);
  assert.equal(r.umbralMxn, 135_000_00);
  assert.deepEqual(r.relevantes.map(o => o.pagoId), ['a']);
  assert.deepEqual(r.alertas.map(a => [a.tipo, a.pagos.join()]), [['efectivo_fraccionado', 'c,d']]);
  assert.deepEqual(r.resumen, { operaciones: 6, enEfectivo: 5, relevantes: 1, alertas: 1 });
  const csv = csvRelevantes(r).trim().split('\n');
  assert.equal(csv.length, 2);
  assert.equal(csv[1], '2026-T4,2026-10-05,a,p-c1,LOPA900101MNLPNN01,"Ana López, ""La Güera""",oxxo,150000.00,MXN');
});

test('PLD: alerta de liquidación temprana desde la cartera y validación por API de servicio', () => {
  svc.usarStore(storeMemoria()); sembrarDemo('2026-10-01');
  const c = svc.crearCliente({ nombre: 'Gabriela Hernández Garza', curp: 'HEGG560427MVZRRL04', rfc: null, telefono: '8155550001', email: 'g@correo.com', fechaNacimiento: '', ingresoMensual: 40_000_00 });
  svc.aprobarKyc(c.id, 'prueba');
  const s = svc.crearSolicitud({ clienteId: c.id, productoId: 'personal-v1', monto: 20_000_00, plazo: 12, frecuencia: 'mensual' });
  svc.evaluarSolicitud(s.id, { deudaMensualActual: 0, scoreBuro: 720, antiguedadEmpleoMeses: 60, enListasPLD: false });
  svc.firmar(s.id);
  const p = svc.dispersar(s.id, '2026-10-02');
  const liq = svc.obtenerPrestamo(p.id, '2026-11-01').montoLiquidacion;
  svc.registrarPago({ prestamoId: p.id, monto: liq, metodo: 'spei', referencia: 'X', fecha: '2026-11-01' });
  const r = svc.reportePld('2026-T4', 18.2);
  assert.deepEqual(r.alertas.map(a => [a.tipo, a.nombre]), [['liquidacion_temprana', 'Gabriela Hernández Garza']]);
  assert.match(r.alertas[0].detalle, /primeros 30 días/);
  assert.equal(r.relevantes.length, 0);
  assert.match(r.csv, /^trimestre,fecha/);
  assert.equal(svc.reportePld('2026-T3', 18.2).alertas.length, 0, 'la alerta cae en el trimestre del último pago');
  assert.throws(() => svc.reportePld('2026-T4', 0), (e: any) => e.status === 400 && /Tipo de cambio/.test(e.message));
});
