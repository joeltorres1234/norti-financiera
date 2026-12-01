import { test } from 'node:test';
import assert from 'node:assert/strict';
import { server } from '../src/server.ts';

test('flujo completo por API con sesión: OTP → cliente → solicitud → evaluación → dispersión → pago', async () => {
  await new Promise<void>(r => server.listen(0, r));
  const port = (server.address() as any).port;
  const raw = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`http://localhost:${port}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const mk = (headers: Record<string, string>) => async (method: string, path: string, body?: unknown) => {
    const r = await raw(method, path, body, headers);
    const j = await r.json();
    if (!r.ok) throw new Error(`${path}: ${j.error}`);
    return j;
  };
  const pub = mk({});
  const interno = mk({ 'X-Norti-Key': 'dev-internal' });
  const login = async (tel: string) => {
    const { codigoDev } = await pub('POST', '/api/auth/otp', { telefono: tel });
    const v = await pub('POST', '/api/auth/verificar', { telefono: tel, codigo: codigoDev });
    return mk({ Authorization: `Bearer ${v.token}` });
  };
  try {
    const productos = await pub('GET', '/api/productos');
    assert.ok(productos[0].catInformativo > 0.5);
    const ana = await login('81 1234 5678');
    assert.equal((await ana('GET', '/api/yo')).cliente, null);
    const cli = await ana('POST', '/api/clientes', { nombre: 'Ana López', curp: 'LOPA900101MNLPNN01', rfc: null, telefono: 'ignorado', email: 'ana@example.com', fechaNacimiento: '1990-01-01', ingresoMensual: 18_000_00 });
    assert.equal(cli.telefono, '8112345678', 'el teléfono sale del OTP, no del cuerpo');
    await interno('POST', `/internal/clientes/${cli.id}/kyc`, { nota: 'INE y selfie revisadas por videollamada' });
    const sol = await ana('POST', '/api/solicitudes', { clienteId: cli.id, productoId: 'personal-v1', monto: 15_000_00, plazo: 12, frecuencia: 'mensual' });
    const ev = await interno('POST', `/internal/solicitudes/${sol.id}/evaluar`, { deudaMensualActual: 0, scoreBuro: 690, antiguedadEmpleoMeses: 36, enListasPLD: false });
    assert.equal(ev.solicitud.estatus, 'aprobada');
    await interno('POST', `/internal/solicitudes/${sol.id}/firmar`);
    const pr = await interno('POST', `/internal/solicitudes/${sol.id}/dispersar`, { fecha: '2026-01-10' });
    assert.equal(pr.saldoInsoluto, 15_000_00);
    assert.equal((await ana('GET', '/api/prestamos')).length, 1, 'sin clienteId lista los propios');
    const tabla = await ana('GET', `/api/prestamos/${pr.id}/amortizacion`);
    assert.equal(tabla.length, 12);
    const ref = await ana('POST', '/api/pagos/referencia', { prestamoId: pr.id, metodo: 'spei' });
    assert.equal(ref.referencia.length, 18);
    const pago = await interno('POST', '/internal/pagos', { prestamoId: pr.id, monto: tabla[0].total, metodo: 'spei', referencia: ref.referencia, fecha: tabla[0].fecha });
    assert.equal(pago.prestamo.diasAtraso, 0);
    assert.equal((await ana('GET', `/api/solicitudes/${sol.id}`)).timeline.at(-1).estatus, 'dispersada');
    const cartera = await interno('GET', '/internal/cartera?fecha=2026-02-10');
    assert.equal(cartera.al_corriente.prestamos, 1);

    // --- Seguridad ---
    assert.equal((await raw('GET', `/api/prestamos/${pr.id}`)).status, 401, 'sin sesión');
    assert.equal((await raw('GET', `/api/prestamos/${pr.id}`, undefined, { Authorization: 'Bearer a.b.c' })).status, 401, 'token falso');
    const beto = await login('8187654321');
    await assert.rejects(beto('GET', `/api/prestamos/${pr.id}`), /No tienes acceso/);
    await assert.rejects(beto('GET', `/api/solicitudes/${sol.id}`), /No tienes acceso/);
    await assert.rejects(beto('GET', `/api/prestamos?clienteId=${cli.id}`), /No tienes acceso/);
    await assert.rejects(beto('GET', `/api/pagos?prestamoId=${pr.id}`), /No tienes acceso/);
    await assert.rejects(beto('POST', '/api/solicitudes', { clienteId: cli.id, productoId: 'personal-v1', monto: 5_000_00, plazo: 6, frecuencia: 'mensual' }), /No tienes acceso/);
    assert.equal((await raw('POST', `/internal/clientes/${cli.id}/kyc`)).status, 403, 'internos sin llave');
    assert.equal((await raw('GET', '/internal/cartera', undefined, { 'X-Norti-Key': 'otra' })).status, 403);
    await assert.rejects(beto('POST', '/api/clientes', { nombre: 'Beto Ruiz', curp: 'LOPA900101MNLPNN01', rfc: null, email: 'b@example.com', fechaNacimiento: '1990-01-01', ingresoMensual: 1 }), /CURP/);
  } finally { server.close(); }
});
