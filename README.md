# Norti Financiera

Código de Norti, SOFOM de préstamos personales en Monterrey y el norte de México.

## Estructura

- **`norti-core/`**: software interno de préstamos (motor de crédito, API, panel interno, PLD, cobranza, documentos). TypeScript sobre Node 22, sin dependencias externas. Ver [`norti-core/README.md`](norti-core/README.md) y la bitácora en [`norti-core/BITACORA.md`](norti-core/BITACORA.md).
- **`norti-app/`**: prototipo de la app para clientes (`prototipo.html`), capturas de pantalla y carátula de ejemplo.

## Cómo correr norti-core

```bash
cd norti-core
npm test     # pruebas
npm start    # servidor de la API y panel
```

En producción los secretos (por ejemplo `NORTI_JWT_SECRET`) se configuran por variables de entorno; nunca se suben al repositorio.
