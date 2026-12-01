// Datos de ejemplo para probar la app contra la API (solo desarrollo, nunca en producción).
// Cliente ficticia "Mariana González" con un préstamo de $30,000 a 12 meses y 5 pagos puntuales.
import * as svc from './service.ts';
import { addMonths } from './dates.ts';

export const TELEFONO_DEMO = '8100002290';

export function sembrarDemo(hoy = new Date().toISOString().slice(0, 10)) {
  if (process.env.NODE_ENV === 'production') throw new Error('No se siembran datos de ejemplo en producción');
  sembrarCartera(hoy);
  const existente = svc.clientePorTelefono(TELEFONO_DEMO);
  if (existente) return { cliente: existente, prestamo: svc.listarPrestamos(existente.id)[0] };
  const cliente = svc.crearCliente({
    nombre: 'Mariana González', curp: 'GOGM920315MNLNNR07', rfc: null, telefono: TELEFONO_DEMO,
    email: 'mariana@example.com', fechaNacimiento: '1992-03-15', ingresoMensual: 28_000_00,
  });
  svc.aprobarKyc(cliente.id, 'Cliente de ejemplo: INE y selfie revisadas');
  const sol = svc.crearSolicitud({ clienteId: cliente.id, productoId: 'personal-v1', monto: 30_000_00, plazo: 12, frecuencia: 'mensual' });
  svc.evaluarSolicitud(sol.id, { deudaMensualActual: 0, scoreBuro: 700, antiguedadEmpleoMeses: 48, enListasPLD: false });
  svc.firmar(sol.id);
  let prestamo = svc.dispersar(sol.id, addMonths(hoy, -5));
  for (const c of svc.amortizacion(prestamo.id, hoy).slice(0, 5)) {
    prestamo = svc.registrarPago({ prestamoId: prestamo.id, monto: c.total, metodo: 'domiciliacion', referencia: `DEMO-${c.numero}`, fecha: c.fecha }).prestamo;
  }
  return { cliente, prestamo: svc.obtenerPrestamo(prestamo.id, hoy) };
}

/** Más casos para el panel interno: una solicitud en revisión y un préstamo con atraso. Idempotente por teléfono. */
export function sembrarCartera(hoy = new Date().toISOString().slice(0, 10)) {
  if (!svc.clientePorTelefono('8100002291')) {
    const luis = svc.crearCliente({ nombre: 'Luis Treviño', curp: 'TEGL880710HNLRRS06', rfc: null, telefono: '8100002291',
      email: 'luis@example.com', fechaNacimiento: '1988-07-10', ingresoMensual: 14_000_00 });
    svc.aprobarKyc(luis.id, 'Cliente de ejemplo: INE y selfie revisadas');
    const sol = svc.crearSolicitud({ clienteId: luis.id, productoId: 'personal-v1', monto: 30_000_00, plazo: 12, frecuencia: 'mensual' });
    svc.evaluarSolicitud(sol.id, { deudaMensualActual: 1_500_00, scoreBuro: 640, antiguedadEmpleoMeses: 14, enListasPLD: false });
  }
  if (!svc.clientePorTelefono('8100002292')) {
    const carlos = svc.crearCliente({ nombre: 'Carlos Garza', curp: 'GACC900222HNLRRR05', rfc: null, telefono: '8100002292',
      email: 'carlos@example.com', fechaNacimiento: '1990-02-22', ingresoMensual: 20_000_00 });
    svc.aprobarKyc(carlos.id, 'Cliente de ejemplo: INE y selfie revisadas');
    const sol = svc.crearSolicitud({ clienteId: carlos.id, productoId: 'personal-v1', monto: 15_000_00, plazo: 12, frecuencia: 'mensual' });
    svc.evaluarSolicitud(sol.id, { deudaMensualActual: 0, scoreBuro: 680, antiguedadEmpleoMeses: 30, enListasPLD: false });
    svc.firmar(sol.id);
    const p = svc.dispersar(sol.id, addMonths(hoy, -3));
    const primera = svc.amortizacion(p.id, hoy)[0];
    svc.registrarPago({ prestamoId: p.id, monto: primera.total, metodo: 'oxxo', referencia: 'DEMO-1', fecha: primera.fecha });
  }
}
