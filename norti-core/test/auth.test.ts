import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as auth from '../src/auth.ts';

test('OTP: código correcto da token válido y se consume', () => {
  auth._resetOtps();
  const { codigoDev } = auth.solicitarOtp('+52 81 1111 2222');
  const { token } = auth.verificarOtp('8111112222', codigoDev);
  assert.equal(auth.telefonoDeToken(`Bearer ${token}`), '8111112222');
  assert.throws(() => auth.verificarOtp('8111112222', codigoDev), /vencido/);
});

test('OTP: vence, limita intentos y envíos', () => {
  auth._resetOtps();
  const t0 = 1_800_000_000_000;
  const { codigoDev } = auth.solicitarOtp('8133334444', t0);
  assert.throws(() => auth.verificarOtp('8133334444', codigoDev, t0 + auth.OTP_VIGENCIA_MS + 1), /vencido/);
  auth.solicitarOtp('8133334444', t0 + 1);
  for (let i = 0; i < auth.OTP_MAX_INTENTOS; i++) assert.throws(() => auth.verificarOtp('8133334444', '000000x', t0 + 2), /incorrecto/);
  assert.throws(() => auth.verificarOtp('8133334444', '123456', t0 + 3), /Demasiados intentos/);
  auth.solicitarOtp('8133334444', t0 + 4);
  assert.throws(() => auth.solicitarOtp('8133334444', t0 + 5), /Demasiados códigos/);
  assert.doesNotThrow(() => auth.solicitarOtp('8133334444', t0 + auth.OTP_VENTANA_MS + 10));
  assert.throws(() => auth.solicitarOtp('123'), /Teléfono inválido/);
});

test('token: vencido o alterado se rechaza', () => {
  const t0 = Date.now();
  const tok = auth.firmarToken('8155556666', t0);
  assert.throws(() => auth.telefonoDeToken(`Bearer ${tok}`, t0 + (auth.TOKEN_VIGENCIA_S + 1) * 1000), /vencida/);
  const [h, , s] = tok.split('.');
  const falso = Buffer.from(JSON.stringify({ sub: '8100000000', iat: 0, exp: 9e9 })).toString('base64url');
  assert.throws(() => auth.telefonoDeToken(`Bearer ${h}.${falso}.${s}`), /inválida/);
});
