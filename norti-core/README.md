# norti-core

Prototipo del sistema interno de préstamos de Norti: motor de crédito (amortización francesa con IVA, CAT Banxico,
moratorios, prelación de pagos, pagos anticipados), reglas de evaluación y una API REST para la app de clientes.

Requiere Node 22.18+ (ejecuta TypeScript sin compilar, sin dependencias).

```bash
npm test        # 53 pruebas: motor, sesión OTP, pagos, idempotencia, documentos, panel, almacenamiento y flujo por API
npm run demo:api  # API con clientes de ejemplo (app: celular 8100002290; panel: http://localhost:3000/panel, llaves dev-internal (admin), dev-analista, dev-cobranza o dev-cumplimiento); guarda en data/demo.db
npm run demo    # tabla de un préstamo de $20,000 a 12 meses
npm start       # API en http://localhost:3000 (abre ../norti-app/prototipo.html?api=http://localhost:3000 para verla en la app)
```

- `src/panel.html` panel interno de operadores (solicitudes, cartera, detalle), servido en `/panel`
- `src/documentos.ts` carátula, tabla de amortización, resumen del contrato y pagaré en HTML imprimible
- `src/store.ts` almacenamiento: memoria o SQLite (`NORTI_DB=ruta.db`); después PostgreSQL con la misma interfaz
- `src/auth.ts` inicio de sesión por OTP + token y llave de servicio para `/internal`
- `src/` motor (`amortization`, `cat`, `payments`, `delinquency`, `scoring`), `service.ts` (lógica de negocio) y `server.ts` (API)
- `src/types.ts` contrato compartido con la app · `docs/api.md` endpoints · `db/schema.sql` modelo PostgreSQL

Los parámetros de producto (`src/products.ts`) son provisionales.

Variables en producción: `NODE_ENV=production`, `NORTI_JWT_SECRET` y operadores en `NORTI_OPERADORES="usuario:rol:llave,..."` con al menos un admin (o `NORTI_INTERNAL_KEY` como admin). Sin ellas no arranca.

Bitácora diaria y backlog: [`BITACORA.md`](BITACORA.md).
