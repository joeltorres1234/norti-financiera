// Cliente HTTP de la API de norti-core (ver norti-core/docs/api.md).
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import type {
  Aclaracion, Cliente, Pago, Prestamo, Producto, Simulacion, Solicitud, Amortizacion, MetodoPago,
} from './tipos-app';

/**
 * URL de la API. Si EXPO_PUBLIC_API_URL no está definida, en desarrollo se usa la misma computadora que sirve la app
 * (la IP que Expo Go ya conoce) en el puerto 3000. Así el teléfono encuentra la API sin configurar nada.
 */
function urlPorOmision(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `http://${window.location.hostname}:3000`;
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:3000` : 'http://localhost:3000';
}

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || urlPorOmision()).replace(/\/$/, '');

export class ErrorApi extends Error {
  constructor(public status: number, mensaje: string) { super(mensaje); }
}

let token: string | null = null;
export function usarToken(t: string | null) { token = t; }

async function pedir<T>(metodo: 'GET' | 'POST', ruta: string, cuerpo?: unknown, extra?: Record<string, string>): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...extra };
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(API_URL + ruta, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con Norti. Revisa tu internet e intenta de nuevo.');
  }
  const tipo = res.headers.get('content-type') ?? '';
  const datos = tipo.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = typeof datos === 'object' && datos && 'error' in datos ? String((datos as { error: unknown }).error) : `Error ${res.status}`;
    throw new ErrorApi(res.status, msg);
  }
  return datos as T;
}

export const api = {
  pedirCodigo: (telefono: string) =>
    pedir<{ enviado: boolean; vigenciaSegundos: number; codigoDev?: string }>('POST', '/api/auth/otp', { telefono }),
  verificar: (telefono: string, codigo: string) =>
    pedir<{ token: string; expiraEn: string; cliente: Cliente | null }>('POST', '/api/auth/verificar', { telefono, codigo }),
  yo: () => pedir<{ telefono: string; cliente: Cliente | null }>('GET', '/api/yo'),
  validarCurp: (curp: string) =>
    pedir<{ ok: true; fechaNacimiento: string } | { ok: false; error: string }>('POST', '/api/curp/validar', { curp }),
  registrar: (d: { nombre: string; curp: string; email: string; ingresoMensual: number }) =>
    pedir<Cliente>('POST', '/api/clientes', d),
  avisos: (recordatorios: boolean) => pedir<Cliente>('POST', '/api/yo/avisos', { recordatorios }),

  productos: () => pedir<Producto[]>('GET', '/api/productos'),
  simular: (d: { productoId: string; monto: number; plazo: number }) =>
    pedir<Simulacion>('POST', '/api/simulaciones', { ...d, frecuencia: 'mensual' }),
  documentos: (d: { productoId: string; monto: number; plazo: number }) =>
    pedir<string>('POST', '/api/documentos/caratula', { ...d, frecuencia: 'mensual' }),

  solicitudes: () => pedir<Solicitud[]>('GET', '/api/solicitudes'),
  solicitud: (id: string) => pedir<Solicitud>('GET', `/api/solicitudes/${encodeURIComponent(id)}`),
  solicitar: (d: { clienteId: string; productoId: string; monto: number; plazo: number }, llave: string) =>
    pedir<Solicitud>('POST', '/api/solicitudes', { ...d, frecuencia: 'mensual', aceptaDocumentos: true }, { 'Idempotency-Key': llave }),

  prestamos: () => pedir<Prestamo[]>('GET', '/api/prestamos'),
  amortizacion: (id: string) => pedir<Amortizacion[]>('GET', `/api/prestamos/${encodeURIComponent(id)}/amortizacion`),
  pagos: (prestamoId: string) => pedir<Pago[]>('GET', `/api/pagos?prestamoId=${encodeURIComponent(prestamoId)}`),
  referencia: (prestamoId: string, metodo: MetodoPago, concepto: 'cuota' | 'liquidacion') =>
    pedir<{ referencia: string; concepto: string; montoSugerido: number; vigencia: string }>(
      'POST', '/api/pagos/referencia', { prestamoId, metodo, concepto }),

  aclaraciones: () => pedir<Aclaracion[]>('GET', '/api/aclaraciones'),
};
