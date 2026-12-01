// Demo: simula un préstamo de $20,000 a 12 meses y muestra la tabla.
import { simular } from './service.ts';
import { fmt } from './money.ts';

const s = simular({ productoId: 'personal-v1', monto: 20_000_00, plazo: 12, frecuencia: 'mensual', fecha: '2026-11-15' });
console.log(`Monto ${fmt(s.monto)} | Pago mensual ${fmt(s.pago)} | Recibes ${fmt(s.montoDispersado)} | CAT ${(s.cat * 100).toFixed(1)}% sin IVA`);
console.table(s.tabla.map(c => ({ '#': c.numero, fecha: c.fecha, capital: fmt(c.capital), interes: fmt(c.interes), iva: fmt(c.iva), total: fmt(c.total) })));
console.log(`Total a pagar: ${fmt(s.totalAPagar)}`);
