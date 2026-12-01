// Tipos que usa la app: los del contrato (tipos.ts, copia de norti-core) más los que la API
// regresa pero no están en norti-core/src/types.ts todavía.
export * from './tipos';

export type Aclaracion = {
  id: string; folio: string; tipo: 'aclaracion' | 'queja' | 'consulta';
  motivo: string; motivoTexto: string; descripcion: string;
  creada: string; fechaLimite: string;
  estatus: 'recibida' | 'en_atencion' | 'respondida';
  respuesta: string | null; procede: boolean | null;
};
