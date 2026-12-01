// Formatos para México. Los montos de la API vienen en centavos.
export function pesos(centavos: number, decimales = true): string {
  const v = centavos / 100;
  return '$' + v.toLocaleString('es-MX', { minimumFractionDigits: decimales ? 2 : 0, maximumFractionDigits: decimales ? 2 : 0 });
}

export function porcentaje(fraccion: number, decimales = 1): string {
  return (fraccion * 100).toFixed(decimales) + '%';
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** 'YYYY-MM-DD' o ISO 8601 → '15 nov 2026' (sin corrimientos de zona horaria para fechas simples). */
export function fecha(iso: string, conAnio = true): string {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!a || !m || !d) return iso;
  return `${d} ${MESES[m - 1]}${conAnio ? ' ' + a : ''}`;
}

/** Deja solo dígitos y quita el +52 si viene. */
export function limpiarTelefono(t: string): string {
  let d = t.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('52')) d = d.slice(2);
  return d.slice(0, 10);
}

export const ESTATUS_SOLICITUD: Record<string, string> = {
  borrador: 'Borrador',
  enviada: 'Solicitud enviada',
  kyc_ok: 'Identidad verificada',
  en_revision: 'Revisión de crédito',
  aprobada: 'Aprobada',
  rechazada: 'No aprobada',
  firmada: 'Contrato firmado',
  dispersada: 'Depositado en tu cuenta',
};
