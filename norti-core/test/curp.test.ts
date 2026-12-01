import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarCurp, digitoCurp } from '../src/curp.ts';
import * as svc from '../src/service.ts';

test('CURP: dígito verificador con CURP públicas conocidas', () => {
  assert.equal(digitoCurp('HEGG560427MVZRRL0'), '4');
  assert.equal(digitoCurp('LOOA531113HTCPBN0'), '7');
  const r = validarCurp('hegg560427mvzrrl04');
  assert.deepEqual(r, { ok: true, fechaNacimiento: '1956-04-27', sexo: 'M', entidad: 'VZ' });
  assert.match((validarCurp('HEGG560427MVZRRL05') as any).error, /último dígito/);
  assert.match((validarCurp('HEGG561327MVZRRL04') as any).error, /fecha/);
  assert.match((validarCurp('HEGG560427MXXRRL04') as any).error, /entidad/);
  assert.match((validarCurp('HEGG5604') as any).error, /18 caracteres/);
});

test('registro: valida nombre, CURP, fecha, edad, correo e ingreso; ignora campos extra', () => {
  const base = { nombre: 'Gloria Hernández García', curp: 'HEGG560427MVZRRL04', rfc: null, telefono: '8155550001', email: 'Gloria@Example.com', fechaNacimiento: '', ingresoMensual: 15_000_00 };
  assert.throws(() => svc.crearCliente({ ...base, nombre: 'Glo' }), /nombre completo/);
  assert.throws(() => svc.crearCliente({ ...base, fechaNacimiento: '1960-01-01' }), /no coincide/);
  assert.throws(() => svc.crearCliente({ ...base, email: 'gloria@' }), /Correo/);
  assert.throws(() => svc.crearCliente({ ...base, ingresoMensual: 0 }), /Ingreso/);
  assert.throws(() => svc.crearCliente({ ...base, rfc: 'XX' }), /RFC/);
  const c = svc.crearCliente({ ...base, estatusKyc: 'aprobado' } as any);
  assert.equal(c.fechaNacimiento, '1956-04-27', 'sale de la CURP');
  assert.equal(c.email, 'gloria@example.com');
  assert.equal(c.estatusKyc, 'pendiente', 'no acepta estatus desde la app');
  assert.throws(() => svc.crearCliente({ ...base, telefono: '8155550002' }), /CURP/);
  // Menor de edad (nacido en 2010; dígito de siglo con letra → 2000s)
  const menor = 'GOMA100101HNLMRNA'; const curpMenor = menor + digitoCurp(menor);
  assert.throws(() => svc.crearCliente({ ...base, curp: curpMenor, telefono: '8155550003' }, '2026-11-22'), /mayor de edad/);
});
