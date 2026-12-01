// Documentos de contratación en HTML imprimible (carátula, tabla de amortización y resumen del contrato).
// Se generan con los mismos números del motor, para que lo que firma el cliente coincida con lo que se cobra.
// IMPORTANTE: formato y textos ilustrativos. El contenido definitivo (Disposiciones de transparencia de CONDUSEF,
// RECA, UNE, domicilio) lo valida un abogado antes de operar. La tasa es PROVISIONAL.
import { fmt } from './money.ts';
import { PRODUCTOS } from './products.ts';
import type { Simulacion, Cliente } from './types.ts';

const ORG = 'Norti Financiera, S.A. de C.V., SOFOM, E.N.R.';
const PENDIENTE = (x: string) => `<span class="pend">[${x}]</span>`;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (s: string) => { const [y, m, d] = s.split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${y}`; };
const pct = (x: number) => (x * 100).toFixed(1) + '%';
const CSS = `
:root{--ink:#14232B;--muted:#5A666C;--line:#D5DDE0;--sun:#E8962E;--bg:#fff}
*{box-sizing:border-box}body{margin:0;background:#EEF2F3;color:var(--ink);font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.hoja{background:var(--bg);max-width:820px;margin:16px auto;padding:32px 36px;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
h1{font-size:22px;margin:0}h2{font-size:16px;margin:24px 0 8px;border-bottom:2px solid var(--sun);padding-bottom:4px}
.org{color:var(--muted);font-size:12px;margin-bottom:12px}
.aviso{background:#FFF6E8;border:1px solid #F3D3A4;border-radius:8px;padding:8px 12px;font-size:12px;margin:12px 0}
.kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin:12px 0}
.kv div{border:1px solid var(--line);border-radius:8px;padding:10px 12px}.kv b{display:block;font-size:12px;color:var(--muted);font-weight:600}
.kv .big{display:block;font-size:24px;font-weight:800;line-height:1.2;margin:2px 0}.kv .cat{border:2px solid var(--ink)}
table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
th,td{border-bottom:1px solid var(--line);padding:6px 4px;text-align:right}th{background:#F5F7F8}td.l,th.l{text-align:left}
tfoot td{font-weight:700;border-top:2px solid var(--ink)}
.pend{background:#FFE7E7;color:#9A1C1C;padding:0 4px;border-radius:4px;font-size:12px}
.tabla-wrap{overflow-x:auto}.firma{display:grid;grid-template-columns:1fr 1fr;gap:32px;margin-top:40px}.firma div{border-top:1px solid var(--ink);padding-top:6px;font-size:12px;text-align:center}
@media (max-width:600px){.hoja{padding:20px 16px;margin:0;border-radius:0}.firma{grid-template-columns:1fr}}
@media print{body{background:#fff}.hoja{box-shadow:none;margin:0;max-width:none;padding:0}.salto{page-break-before:always}.aviso{display:none}}
`;

/** Cantidad con letra para pagarés: "veinte mil pesos 00/100 M.N.". Soporta hasta 999,999,999. */
export function montoEnLetra(centavos: number): string {
  const U = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
    'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco',
    'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  const D = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
  const C = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
  const cien = (n: number): string => {
    if (n === 100) return 'cien';
    const c = Math.floor(n / 100), r = n % 100;
    const dec = r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' y ' + U[r % 10] : '');
    return [C[c], dec].filter(Boolean).join(' ');
  };
  const pesos = Math.floor(centavos / 100), cts = String(centavos % 100).padStart(2, '0');
  const mill = Math.floor(pesos / 1_000_000), miles = Math.floor((pesos % 1_000_000) / 1000), resto = pesos % 1000;
  const partes = [
    mill ? (mill === 1 ? 'un millón' : cien(mill) + ' millones') : '',
    miles ? (miles === 1 ? 'mil' : cien(miles) + ' mil') : '',
    resto ? cien(resto) : '',
  ].filter(Boolean);
  const texto = partes.length ? partes.join(' ') : 'cero';
  const de = resto === 0 && miles === 0 && mill > 0 ? ' de' : '';
  return `${texto}${de} ${pesos === 1 ? "peso" : "pesos"} ${cts}/100 M.N.`;
}

export type DatosDocumento = {
  sim: Simulacion;
  fecha: string;                 // fecha de emisión (YYYY-MM-DD)
  cliente?: Pick<Cliente, 'nombre'> | null;
  folio?: string | null;         // folio del préstamo, si ya existe
  esPrestamo?: boolean;          // true = préstamo contratado; false = simulación / oferta
};

export function documentoContratacion(d: DatosDocumento): string {
  const { sim, fecha } = d;
  const prod = PRODUCTOS[sim.productoId];
  const t = sim.tabla;
  const tot = (k: 'capital' | 'interes' | 'iva' | 'total') => t.reduce((a, c) => a + c[k], 0);
  const cliente = d.cliente ? esc(d.cliente.nombre) : PENDIENTE('Nombre del cliente');
  const ultimo = t[t.length - 1].fecha;
  const periodo = sim.frecuencia === 'mensual' ? 'mensuales' : sim.frecuencia + 'es';
  const gasto = prod.gastoCobranza + Math.round(prod.gastoCobranza * prod.iva);
  let saldo = sim.monto;
  const filas = t.map(c => { const s = saldo; saldo -= c.capital; return `<tr><td>${c.numero}</td><td class="l">${fechaLarga(c.fecha)}</td><td>${fmt(s)}</td><td>${fmt(c.capital)}</td><td>${fmt(c.interes)}</td><td>${fmt(c.iva)}</td><td><b>${fmt(c.total)}</b></td></tr>`; }).join('');

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Carátula de crédito Norti</title>
<style>${CSS}</style></head><body>
<section class="hoja" id="caratula">
<h1>Carátula de crédito</h1>
<div class="org">${ORG} · Monterrey, Nuevo León · Emitida el ${fechaLarga(fecha)}${d.folio ? ' · Folio ' + esc(d.folio) : ''}</div>
<div class="aviso">${d.esPrestamo ? 'Documento del crédito contratado.' : 'Oferta ilustrativa calculada hoy; no es una aprobación de crédito.'} Formato de prototipo: la tasa es provisional y los textos legales están pendientes de revisión.</div>
<p><b>Nombre comercial del producto:</b> ${esc(prod.nombre)} · <b>Tipo de crédito:</b> crédito simple personal, tasa fija · <b>Acreditado:</b> ${cliente}</p>
<div class="kv">
  <div class="cat"><b>CAT (Costo Anual Total)</b><span class="big">${pct(sim.cat)}</span>Sin IVA. Para fines informativos y de comparación.</div>
  <div><b>Tasa de interés anual ordinaria</b><span class="big">${pct(sim.tasaAnual)}</span>Fija, sin IVA.</div>
  <div><b>Monto del crédito</b><span class="big">${fmt(sim.monto)}</span>Recibes ${fmt(sim.montoDispersado)}</div>
  <div><b>Monto total a pagar</b><span class="big">${fmt(sim.totalAPagar)}</span>Incluye intereses e IVA</div>
  <div><b>Plazo</b>${sim.plazo} pagos ${periodo} de ${fmt(sim.pago)}</div>
  <div><b>Fecha límite de pago</b>Ver tabla; último pago el ${fechaLarga(ultimo)}</div>
</div>
<h2>Comisiones</h2>
<table><thead><tr><th class="l">Concepto</th><th class="l">Monto o método</th><th class="l">Periodicidad</th></tr></thead><tbody>
<tr><td class="l">Apertura</td><td class="l">${pct(prod.comisionApertura)} del monto más IVA: ${fmt(sim.comisionApertura)}</td><td class="l">Única, se descuenta del depósito</td></tr>
<tr><td class="l">Gastos de cobranza</td><td class="l">${fmt(gasto)} (IVA incluido)</td><td class="l">Una vez por cada pago vencido</td></tr>
<tr><td class="l">Pago anticipado o liquidación</td><td class="l">Sin comisión</td><td class="l">—</td></tr>
</tbody></table>
<h2>Intereses moratorios</h2>
<p>Tasa anual de ${pct(prod.tasaMoratoriaAnual)} más IVA sobre el capital vencido no pagado, por cada día de atraso (año de 360 días).</p>
<h2>Advertencias</h2>
<p>«Incumplir tus obligaciones te puede generar comisiones e intereses moratorios.» «Contratar créditos que excedan tu capacidad de pago afecta tu historial crediticio.»</p>
<h2>Seguros</h2><p>Este crédito no incluye seguros.</p>
<h2>Estado de cuenta</h2><p>Mensual, disponible en la app de Norti y por correo electrónico.</p>
<h2>Aclaraciones y reclamaciones</h2>
<p>Unidad Especializada de Atención a Usuarios (UNE) de Norti: ${PENDIENTE('domicilio, teléfono y correo de la UNE')}. Comisión Nacional para la Protección y Defensa de los Usuarios de Servicios Financieros (CONDUSEF): 55 5340 0999, www.condusef.gob.mx.</p>
<p><b>Registro de Contratos de Adhesión (RECA):</b> ${PENDIENTE('número RECA ante CONDUSEF')}</p>
</section>

<section class="hoja salto" id="tabla">
<h1>Tabla de amortización</h1>
<div class="org">${esc(prod.nombre)} · ${fmt(sim.monto)} a ${sim.plazo} pagos ${periodo} · Tasa ${pct(sim.tasaAnual)} anual fija sin IVA · IVA ${pct(prod.iva)} sobre intereses</div>
<div class="tabla-wrap"><table><thead><tr><th>#</th><th class="l">Fecha de pago</th><th>Saldo inicial</th><th>Capital</th><th>Interés</th><th>IVA</th><th>Pago</th></tr></thead>
<tbody>${filas}</tbody>
<tfoot><tr><td colspan="3" class="l">Totales</td><td>${fmt(tot('capital'))}</td><td>${fmt(tot('interes'))}</td><td>${fmt(tot('iva'))}</td><td>${fmt(tot('total'))}</td></tr></tfoot></table></div>
<p style="font-size:12px;color:var(--muted)">Si pagas antes, el excedente se aplica a capital y se reduce el número de pagos. Los pagos se aplican en este orden: intereses moratorios, gastos de cobranza, IVA, intereses ordinarios y capital.</p>
</section>

<section class="hoja salto" id="contrato">
<h1>Resumen del contrato de crédito simple</h1>
<div class="org">${ORG}</div>
<p><b>Partes.</b> ${ORG} («Norti») y ${cliente} («el Cliente»).</p>
<p><b>Crédito.</b> Norti presta ${fmt(sim.monto)}. Descontada la comisión por apertura, deposita ${fmt(sim.montoDispersado)} por SPEI a la cuenta CLABE a nombre del Cliente.</p>
<p><b>Pagos.</b> ${sim.plazo} pagos ${periodo} de ${fmt(sim.pago)} según la tabla de amortización, por domiciliación, transferencia SPEI o efectivo en OXXO.</p>
<p><b>Pago anticipado.</b> El Cliente puede adelantar pagos o liquidar en cualquier momento sin penalización.</p>
<p><b>Cancelación.</b> El Cliente puede cancelar dentro de los 10 días hábiles siguientes a la firma sin responsabilidad, si no ha dispuesto del crédito.</p>
<p><b>Cobranza.</b> Se realiza en horarios permitidos, sin contactar a terceros ni referencias, conforme a las disposiciones de CONDUSEF.</p>
<p><b>Datos personales.</b> Se tratan conforme al aviso de privacidad de Norti. Consulta a Buró de Crédito solo con autorización expresa del Cliente.</p>
<p style="font-size:12px;color:var(--muted)">Resumen ilustrativo. El contrato completo lo redacta y revisa un abogado y se registra ante CONDUSEF.</p>
<div class="firma"><div>${cliente}<br>El Cliente</div><div>${ORG}<br>Representante legal</div></div>
</section>

<section class="hoja salto" id="pagare">
<h1>Pagaré</h1>
<div class="org">Bueno por ${fmt(sim.monto)} · Monterrey, Nuevo León, a ${fechaLarga(fecha)}</div>
<p>Debo y pagaré incondicionalmente a la orden de ${ORG}, en Monterrey, Nuevo León, la cantidad de <b>${fmt(sim.monto)}</b> (${esc(montoEnLetra(sim.monto))}), en ${sim.plazo} pagos ${periodo} y sucesivos conforme a la tabla de amortización que forma parte de este documento, el primero el ${fechaLarga(t[0].fecha)} y el último el ${fechaLarga(ultimo)}.</p>
<p>Esta cantidad causará intereses ordinarios a la tasa fija de ${pct(sim.tasaAnual)} anual más IVA sobre saldos insolutos. En caso de falta de pago oportuno se causarán intereses moratorios a razón de ${pct(prod.tasaMoratoriaAnual)} anual más IVA sobre el capital vencido, desde el día siguiente al vencimiento y hasta su pago total.</p>
<p>La falta de pago de cualquiera de las exhibiciones dará derecho al tenedor a dar por vencidas anticipadamente las que falten, conforme al contrato de crédito.</p>
<div class="firma"><div>${cliente}<br>Suscriptor</div><div>${d.cliente ? 'Domicilio registrado en el expediente' : PENDIENTE('Domicilio del suscriptor')}</div></div>
</section>
</body></html>`;
}

// --- Estado de cuenta mensual (v0.16) ---
export type DatosEstadoCuenta = {
  folio: string; cliente: Pick<Cliente, 'nombre'>; periodo: string; desde: string; corte: string; emision: string; parcial: boolean;
  tasaAnual: number; tasaMoratoriaAnual: number; cat: number; monto: number; plazo: number;
  saldoInicial: number; saldoFinal: number; exigibleAlCorte: number; diasAtraso: number;
  cargos: { interes: number; ivaInteres: number; moratorio: number; gastoCobranza: number };
  pagos: { fecha: string; metodo: string; monto: number; capital: number; interes: number; iva: number; moratorio: number; gastoCobranza: number; prepago: number; sobrante: number }[];
  proximoPago: { fecha: string; monto: number } | null;
};
const MET: Record<string, string> = { spei: 'SPEI', oxxo: 'OXXO', domiciliacion: 'Domiciliación' };

export function documentoEstadoCuenta(d: DatosEstadoCuenta): string {
  const [y, m] = d.periodo.split('-').map(Number);
  const pagado = d.pagos.reduce((a, p) => a + p.monto, 0);
  const sum = (k: keyof DatosEstadoCuenta['pagos'][number]) => d.pagos.reduce((a, p) => a + (p[k] as number), 0);
  const filas = d.pagos.map(p => `<tr><td class="l">${fechaLarga(p.fecha)}</td><td class="l">${MET[p.metodo] ?? esc(p.metodo)}</td><td><b>${fmt(p.monto)}</b></td><td>${fmt(p.capital + p.prepago)}</td><td>${fmt(p.interes)}</td><td>${fmt(p.iva)}</td><td>${fmt(p.moratorio + p.gastoCobranza)}</td></tr>`).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Estado de cuenta Norti ${MESES[m - 1]} ${y}</title><style>${CSS}</style></head><body>
<section class="hoja" id="estado">
<h1>Estado de cuenta · ${MESES[m - 1]} de ${y}</h1>
<div class="org">${ORG} · Emitido el ${fechaLarga(d.emision)} · Préstamo ${esc(d.folio)}</div>
${d.parcial ? `<div class="aviso">Periodo en curso: cifras al ${fechaLarga(d.corte)}. El estado de cuenta definitivo se emite al cierre del mes.</div>` : ''}
<div class="aviso">Formato de prototipo: la tasa es provisional y los textos legales están pendientes de revisión.</div>
<p><b>Acreditado:</b> ${esc(d.cliente.nombre)} · <b>Periodo:</b> del ${fechaLarga(d.desde)} al ${fechaLarga(d.corte)} · <b>Crédito:</b> ${fmt(d.monto)} a ${d.plazo} meses</p>
<div class="kv">
  <div><b>Saldo de capital al inicio</b><span class="big">${fmt(d.saldoInicial)}</span></div>
  <div><b>Pagos del periodo</b><span class="big">${fmt(pagado)}</span>${d.pagos.length} pago${d.pagos.length === 1 ? '' : 's'}</div>
  <div><b>Saldo de capital al corte</b><span class="big">${fmt(d.saldoFinal)}</span></div>
  <div class="${d.exigibleAlCorte > 0 && d.diasAtraso > 0 ? 'cat' : ''}"><b>${d.diasAtraso > 0 ? `Vencido al corte (${d.diasAtraso} días)` : 'Próximo pago'}</b><span class="big">${d.diasAtraso > 0 ? fmt(d.exigibleAlCorte) : d.proximoPago ? fmt(d.proximoPago.monto) : fmt(0)}</span>${d.proximoPago && !d.diasAtraso ? 'Fecha límite: ' + fechaLarga(d.proximoPago.fecha) : ''}</div>
</div>
<h2>Cargos del periodo</h2>
<table><tbody>
<tr><td class="l">Intereses ordinarios de los pagos que vencieron en el periodo</td><td>${fmt(d.cargos.interes)}</td></tr>
<tr><td class="l">IVA de intereses ordinarios</td><td>${fmt(d.cargos.ivaInteres)}</td></tr>
<tr><td class="l">Intereses moratorios (IVA incluido)</td><td>${fmt(d.cargos.moratorio)}</td></tr>
<tr><td class="l">Gastos de cobranza (IVA incluido)</td><td>${fmt(d.cargos.gastoCobranza)}</td></tr>
</tbody><tfoot><tr><td class="l">Total de cargos</td><td>${fmt(d.cargos.interes + d.cargos.ivaInteres + d.cargos.moratorio + d.cargos.gastoCobranza)}</td></tr></tfoot></table>
<h2>Pagos recibidos y cómo se aplicaron</h2>
<div class="tabla-wrap"><table><thead><tr><th class="l">Fecha</th><th class="l">Medio</th><th>Pago</th><th>A capital</th><th>A interés</th><th>IVA</th><th>Moratorios y cobranza</th></tr></thead>
<tbody>${filas || '<tr><td class="l" colspan="7">Sin pagos en el periodo.</td></tr>'}</tbody>
${d.pagos.length ? `<tfoot><tr><td class="l" colspan="2">Total</td><td>${fmt(pagado)}</td><td>${fmt(sum('capital') + sum('prepago'))}</td><td>${fmt(sum('interes'))}</td><td>${fmt(sum('iva'))}</td><td>${fmt(sum('moratorio') + sum('gastoCobranza'))}</td></tr></tfoot>` : ''}</table></div>
${sum('sobrante') > 0 ? `<p>Saldo a tu favor por pagos de más: <b>${fmt(sum('sobrante'))}</b>. Te lo devolvemos a tu cuenta de depósito.</p>` : ''}
<h2>Datos del crédito</h2>
<p>CAT ${pct(d.cat)} sin IVA, para fines informativos y de comparación. Tasa de interés anual ordinaria fija ${pct(d.tasaAnual)} sin IVA. Tasa moratoria anual ${pct(d.tasaMoratoriaAnual)} sin IVA sobre capital vencido. Los pagos se aplican en este orden: intereses moratorios, gastos de cobranza, IVA, intereses ordinarios y capital.</p>
<p>«Incumplir tus obligaciones te puede generar comisiones e intereses moratorios.»</p>
<h2>Aclaraciones y reclamaciones</h2>
<p>Puedes pedir una aclaración sobre este estado de cuenta (plazo: ${PENDIENTE('plazo para aclaraciones que fije el contrato')}). Unidad Especializada de Atención a Usuarios (UNE) de Norti: ${PENDIENTE('domicilio, teléfono y correo de la UNE')}. CONDUSEF: 55 5340 0999, www.condusef.gob.mx.</p>
</section></body></html>`;
}
