# Norti, app para clientes

**¿Solo quieres probarla?** Sigue [COMO-PROBAR.md](COMO-PROBAR.md) (`npm install` y luego `npm run probar`).

App de iOS, Android y web hecha con Expo (SDK 58), Expo Router y TypeScript. Consume la API de [`norti-core`](../../norti-core/docs/api.md).

## Pantallas

| Ruta | Qué hace | API |
|---|---|---|
| `/entrar` | Entrar con el celular y un código por SMS | `POST /api/auth/otp`, `POST /api/auth/verificar` |
| `/registro` | Alta del cliente (nombre, CURP, correo, ingreso) | `POST /api/curp/validar`, `POST /api/clientes` |
| `/inicio` | Saldo, próximo pago, atraso y solicitud en proceso | `GET /api/prestamos`, `GET /api/solicitudes` |
| `/solicitar` | Simulador (monto, plazo, pago, CAT) y plan de pago | `GET /api/productos`, `POST /api/simulaciones` |
| `/firmar` | Carátula, tabla, contrato y pagaré; aceptar y enviar | `POST /api/documentos/caratula`, `POST /api/solicitudes` (con `Idempotency-Key`) |
| `/solicitud/[id]` | Avance de la solicitud | `GET /api/solicitudes/:id` |
| `/pagar` | CLABE SPEI o referencia OXXO, para el pago del mes o para liquidar | `POST /api/pagos/referencia` |
| `/historial` | Préstamos con sus pagos, solicitudes y aclaraciones | `GET /api/prestamos`, `GET /api/pagos`, `GET /api/aclaraciones` |
| `/cuenta` | Datos, recordatorios de pago, ayuda, cerrar sesión | `POST /api/yo/avisos` |

El token de sesión se guarda en el almacenamiento seguro del teléfono (`expo-secure-store`). En web solo vive en memoria.

## Correr en desarrollo

```bash
# 1. La API
cd norti-core && npm start            # http://localhost:3000

# 2. La app
cd norti-app/movil
npm install
cp .env.example .env                  # opcional: por omisión usa la API de esta computadora
npx expo start                        # i = iOS, a = Android, w = web
```

Fuera de producción la API regresa el código SMS en la respuesta y la app lo muestra como "Modo de prueba".
Si `EXPO_PUBLIC_API_URL` está vacía, la app busca la API en la misma computadora que la sirve (puerto 3000), también desde el teléfono.

Como la app usa módulos nativos (`expo-secure-store`, `expo-blur`, `react-native-webview`), en teléfono se prueba con un
*development build* (`npx eas-cli@latest build --profile development`) o con Expo Go si incluye esas versiones.

## Revisar antes de subir cambios

```bash
npm run typecheck
```

## Tipos

`src/lib/tipos.ts` es una copia de `norti-core/src/types.ts` (contrato v0.18). Si el contrato cambia, copia el archivo
otra vez. Tipos que la API regresa y todavía no están en el contrato van en `src/lib/tipos-app.ts`.

## Pendiente

- Verificación de identidad con proveedor (foto de INE y selfie).
- Firma autógrafa en pantalla, tarjeta para domiciliar y reembolsos (la API aún no los tiene).
- Levantar aclaraciones desde la app (`POST /api/aclaraciones`) y promesa de pago.
- Íconos, pantalla de inicio y nombre de las cuentas de Apple y Google.
- Publicar con EAS (`eas build` y `eas submit`) cuando existan las cuentas de la empresa.
