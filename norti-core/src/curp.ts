// Validación de CURP (formato, fecha y dígito verificador de RENAPO). No consulta RENAPO: eso lo hace el proveedor de identidad.
const DIC = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
const ENTIDADES = new Set(['AS','BC','BS','CC','CL','CM','CS','CH','DF','DG','GT','GR','HG','JC','MC','MN','MS','NT','NL','OC','PL','QT','QR','SP','SL','SR','TC','TS','TL','VZ','YN','ZS','NE']);
const RX = /^([A-Z][AEIOUX][A-Z]{2})(\d{2})(\d{2})(\d{2})([HMX])([A-Z]{2})([B-DF-HJ-NP-TV-Z]{3})([A-Z\d])(\d)$/;

export function digitoCurp(base17: string): string {
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += DIC.indexOf(base17[i]) * (18 - i);
  return String((10 - (suma % 10)) % 10);
}

export type ResultadoCurp = { ok: true; fechaNacimiento: string; sexo: 'H' | 'M' | 'X'; entidad: string } | { ok: false; error: string };

export function validarCurp(curpCruda: string): ResultadoCurp {
  const curp = String(curpCruda ?? '').trim().toUpperCase();
  const m = curp.match(RX);
  if (!m) return { ok: false, error: 'La CURP debe tener 18 caracteres con el formato oficial' };
  const [, , yy, mm, dd, sexo, ent, , dif] = m;
  if (!ENTIDADES.has(ent)) return { ok: false, error: 'La entidad de nacimiento de la CURP no existe' };
  // El caracter 17 distingue el siglo: dígito = nacidos antes de 2000, letra = desde 2000.
  const siglo = /\d/.test(dif) ? 1900 : 2000;
  const fecha = `${siglo + Number(yy)}-${mm}-${dd}`;
  const d = new Date(fecha + 'T00:00:00Z');
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== fecha) return { ok: false, error: 'La fecha de nacimiento de la CURP no es válida' };
  if (digitoCurp(curp.slice(0, 17)) !== curp[17]) return { ok: false, error: 'La CURP no es válida (revisa el último dígito)' };
  return { ok: true, fechaNacimiento: fecha, sexo: sexo as 'H' | 'M' | 'X', entidad: ent };
}
