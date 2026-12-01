// `npm run demo:api`: arranca la API con la cliente de ejemplo para probar la app.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { server, ENVIO_AUTO, iniciarEnvioAuto } from './server.ts';
import { sembrarDemo, TELEFONO_DEMO } from './seed.ts';
import { usarStore } from './service.ts';
import { storeSqlite } from './store.ts';

// Los datos de prueba se guardan en data/demo.db (bórralo para empezar de cero). NORTI_DB cambia la ruta.
mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
const ruta = process.env.NORTI_DB ?? fileURLToPath(new URL('../data/demo.db', import.meta.url));
usarStore(storeSqlite(ruta));

const { prestamo } = sembrarDemo();
const port = Number(process.env.PORT ?? 3000);
server.listen(port, () => {
  console.log(`norti-core (demo) en http://localhost:${port} · datos en ${ruta}`);
  console.log(`Abre norti-app/prototipo.html?api=http://localhost:${port} y entra con el celular ${TELEFONO_DEMO}`);
  console.log(`Préstamo de ejemplo: saldo ${(prestamo.saldoInsoluto / 100).toFixed(2)}, próximo pago ${prestamo.proximoPago?.fecha}`);
});
if (ENVIO_AUTO) { iniciarEnvioAuto(); console.log('Envío automático de avisos de cobranza: diario a las 10:00 de Monterrey'); }
