// Contrato compartido con la app de clientes (React Native / Expo).
// Montos en centavos (enteros), fechas 'YYYY-MM-DD' o ISO 8601, moneda MXN.
// Copia de norti-core/src/types.ts (contrato v0.18). Si cambia allá, actualiza esta copia.
export type Frecuencia = 'semanal' | 'catorcenal' | 'quincenal' | 'mensual';

export type EstatusKYC = 'pendiente' | 'en_revision' | 'aprobado' | 'rechazado';
export type EstatusSolicitud =
  'borrador' | 'enviada' | 'kyc_ok' | 'en_revision' | 'aprobada' | 'rechazada' | 'firmada' | 'dispersada';
export type EstatusPrestamo = 'vigente' | 'vencido' | 'liquidado';
export type MetodoPago = 'spei' | 'oxxo' | 'domiciliacion';

export type Cliente = {
  id: string; nombre: string; curp: string; rfc: string | null;
  telefono: string; email: string; estatusKyc: EstatusKYC;
  fechaNacimiento: string; ingresoMensual: number;
  /** Evidencia de la verificación de identidad (v0.10). `nota` es interna: la app solo recibe la fecha. */
  kyc?: { fecha: string; metodo: 'manual' | 'proveedor'; nota?: string; usuario?: string } | null;
  /** Preferencias de avisos (v0.14). Los recordatorios antes del vencimiento se pueden apagar; los avisos de atraso no. */
  avisos?: { recordatorios: boolean };
};

export type Producto = {
  id: string; nombre: string; montoMin: number; montoMax: number;
  plazos: Record<Frecuencia, number[]>; tasaAnualSinIva: number;
  comisionAperturaPct: number; catInformativo: number;
};

export type EventoSolicitud = { estatus: EstatusSolicitud; fecha: string; nota?: string; usuario?: string };

export type Solicitud = {
  id: string; clienteId: string; productoId: string;
  monto: number; plazo: number; frecuencia: Frecuencia;
  estatus: EstatusSolicitud; motivo: string | null; timeline: EventoSolicitud[];
  /** Evidencia de aceptación en la app: fecha y SHA-256 de los documentos mostrados. */
  aceptacion?: { fecha: string; documentosSha256: string } | null;
};

export type Amortizacion = {
  prestamoId: string; numero: number; fecha: string;
  capital: number; interes: number; iva: number; total: number;
  estatus: 'pendiente' | 'parcial' | 'pagada' | 'vencida';
};

export type Prestamo = {
  id: string; solicitudId: string; clienteId: string; productoId: string;
  monto: number; montoDispersado: number; tasaAnual: number; cat: number;
  frecuencia: Frecuencia; plazo: number; fechaDispersion: string;
  saldoInsoluto: number; saldoExigible: number; montoLiquidacion: number; proximoPago: { fecha: string; monto: number } | null;
  diasAtraso: number; estatus: EstatusPrestamo;
};

export type Pago = {
  id: string; prestamoId: string; monto: number; metodo: MetodoPago;
  referencia: string; folio?: string | null; fecha: string; aplicado: boolean;
};

export type Simulacion = {
  productoId: string; monto: number; plazo: number; frecuencia: Frecuencia;
  pago: number; totalAPagar: number; comisionApertura: number; montoDispersado: number;
  tasaAnual: number; cat: number; tabla: Omit<Amortizacion, 'prestamoId' | 'estatus'>[];
};
