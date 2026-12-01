// Parámetros de producto. Los valores son PROVISIONALES: hay que definirlos con
// el modelo de negocio y registrarlos ante CONDUSEF (RECA) antes de operar.
export type Frecuencia = 'semanal' | 'catorcenal' | 'quincenal' | 'mensual';

export const PERIODOS_POR_ANIO: Record<Frecuencia, number> = {
  semanal: 52,
  catorcenal: 26,
  quincenal: 24,
  mensual: 12,
};

export type Producto = {
  id: string;
  nombre: string;
  tasaAnual: number;            // tasa ordinaria anual fija, sin IVA (0.55 = 55%)
  tasaMoratoriaAnual: number;   // sobre capital vencido, sin IVA
  comisionApertura: number;     // % del monto, sin IVA, descontada del desembolso
  gastoCobranza: number;        // centavos por cuota vencida (una vez por cuota)
  iva: number;                  // 0.16
  montoMin: number;             // centavos
  montoMax: number;
  plazos: Record<Frecuencia, number[]>;
  maxRelacionPagoIngreso: number; // capacidad de pago: cuota mensual / ingreso mensual
};

export const PRESTAMO_PERSONAL: Producto = {
  id: 'personal-v1',
  nombre: 'Préstamo Personal Norti',
  tasaAnual: 0.55,
  tasaMoratoriaAnual: 0.55 * 1.5,
  comisionApertura: 0.02,
  gastoCobranza: 250_00,
  iva: 0.16,
  montoMin: 5_000_00,
  montoMax: 50_000_00,
  plazos: {
    // Joel decidió (2026-11-04) ofrecer solo préstamo personal mensual. El motor soporta las otras frecuencias.
    semanal: [],
    catorcenal: [],
    quincenal: [],
    mensual: [6, 9, 12, 18, 24],
  },
  maxRelacionPagoIngreso: 0.30,
};

export const PRODUCTOS: Record<string, Producto> = { [PRESTAMO_PERSONAL.id]: PRESTAMO_PERSONAL };
