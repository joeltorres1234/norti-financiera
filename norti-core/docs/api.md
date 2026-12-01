# API de Norti (contrato v0.18)

Base: `/api` (app de clientes) e `/internal` (backoffice e integraciones, red privada).
Montos en **centavos** (enteros), fechas `YYYY-MM-DD` (o ISO 8601 en timestamps), moneda MXN.
Los tipos TypeScript están en [`src/types.ts`](../src/types.ts): la app puede copiarlos o importarlos.

## Sesión (v0.2, 2026-11-13)

La app inicia sesión con el celular: pide un código y lo verifica. Recibe un token que manda en cada llamada como
`Authorization: Bearer <token>` (vigencia 30 días). El código dura 5 minutos, 5 intentos, máximo 3 envíos cada 15 min.
Fuera de producción `/api/auth/otp` regresa `codigoDev` para probar sin SMS.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| POST | `/api/auth/otp` | `{telefono}` (10 dígitos, acepta +52 y espacios) | `{enviado, vigenciaSegundos, codigoDev?}` |
| POST | `/api/auth/verificar` | `{telefono, codigo}` | `{token, expiraEn, cliente: Cliente \| null}` |
| GET | `/api/yo` | | `{telefono, cliente: Cliente \| null}` |

Públicos (sin token): `GET /api/productos`, `POST /api/simulaciones`, `POST /api/documentos/caratula` (mismo cuerpo que la simulación; regresa HTML imprimible con carátula, tabla, resumen del contrato y pagaré en secciones `#caratula`, `#tabla`, `#contrato`, `#pagare`; si trae un token válido, los documentos llevan el nombre del cliente, v0.7) y los dos de arriba. Todo lo demás de `/api` requiere
token y solo deja ver recursos del cliente dueño de ese teléfono (si no, 403). `POST /api/clientes` toma el teléfono del
token e ignora el del cuerpo; CURP y teléfono son únicos. `GET /api/prestamos` sin `clienteId` regresa los propios.

## App de clientes

| Método | Ruta | Cuerpo / query | Respuesta |
|---|---|---|---|
| GET | `/api/productos` | | `Producto[]` (incluye `catInformativo`) |
| POST | `/api/simulaciones` | `{productoId, monto, plazo, frecuencia}` | `Simulacion` (pago, CAT, tabla) |
| POST | `/api/clientes` | `{nombre, curp, email, ingresoMensual, fechaNacimiento?, rfc?}` | `Cliente` con `estatusKyc: pendiente`. Valida (v0.9): nombre con al menos 2 palabras, CURP con dígito verificador de RENAPO, fecha de nacimiento igual a la de la CURP (si no se manda, se toma de la CURP), mayor de edad, correo, ingreso en centavos > 0, RFC opcional. Solo se guardan los campos conocidos; el teléfono sale del token |
| POST | `/api/curp/validar` | `{curp}` (público, no guarda nada) | `{ok: true, fechaNacimiento, sexo, entidad}` o `{ok: false, error}` (v0.9) |
| POST | `/api/solicitudes` | `{clienteId, productoId, monto, plazo, frecuencia, aceptaDocumentos?}` + `Idempotency-Key` | `Solicitud`. Con `aceptaDocumentos: true` guarda `aceptacion {fecha, documentosSha256}`. 400 si el cliente ya tiene una solicitud en proceso. Campos extra se ignoran (v0.8) |
| GET | `/api/solicitudes` | | Solicitudes propias, la más reciente primero (v0.8) |
| POST | `/api/aclaraciones` | `{tipo: "aclaracion"\|"queja"\|"consulta", motivo, descripcion (10 a 2,000), prestamoId?}` + `Idempotency-Key` | Folio de la UNE `{id, folio: "UNE-AAMM-XXXXXX", tipo, motivo, motivoTexto, descripcion, creada, fechaLimite, estatus: "recibida", respuesta: null, procede: null, eventos[{fecha, estatus}]}`. Motivos: `cargo_no_reconocido`, `pago_no_aplicado`, `cobranza_indebida`, `datos_personales`, `contrato`, `otro`. Máximo 5 folios abiertos. Una aclaración abierta sobre un préstamo pausa sus avisos de atraso. Plazo provisional de 30 días naturales (v0.17) |
| GET | `/api/aclaraciones` | | Folios propios, el más reciente primero, sin notas internas ni nombres del equipo (v0.17) |
| POST | `/api/yo/avisos` | `{recordatorios: boolean}` | `Cliente` con `avisos`. Apaga o prende los recordatorios previos al vencimiento; los avisos de atraso siempre se mandan (v0.14) |
| GET | `/api/prestamos/:id/estados-cuenta` | | `{periodo: "AAAA-MM", parcial}[]`, del mes en curso hacia atrás hasta el de la dispersión (v0.16) |
| GET | `/api/prestamos/:id/estado-cuenta?periodo=AAAA-MM` | | HTML imprimible del estado de cuenta: saldo de capital al inicio y al corte, cargos del periodo (interés, IVA, moratorios, gastos de cobranza), pagos con su aplicación, vencido o próximo pago, CAT y tasas. El mes en curso sale como parcial. También `GET /internal/prestamos/:id/estado-cuenta` para analista, cobranza y cumplimiento (v0.16) |
| GET | `/api/prestamos/:id/cobranza` | | `{promesaVigente: {fecha, monto} \| null, avisos: {fecha, plantilla, mensaje}[], recordatorios, diasPromesa}`: los avisos que Norti le mandó y su promesa vigente, sin notas del equipo (v0.15) |
| POST | `/api/prestamos/:id/promesa` | `{fecha, monto}` | El cliente promete pagar: solo si tiene saldo vencido, sin otra promesa vigente, fecha de hoy a 7 días y monto hasta el de liquidación. Queda como gestión con canal `app` y pausa los avisos de atraso hasta esa fecha (v0.15) |
| GET | `/api/solicitudes/:id` | | `Solicitud` con `timeline`. Desde v0.10 la app no recibe notas internas: `motivo` siempre es `null` y el `timeline` solo trae `{estatus, fecha}` (lo mismo en `GET /api/solicitudes` y al crearla). `Cliente.kyc` llega sin la nota del analista |
| POST | `/api/solicitudes/:id/documentos` | `{tipo}` + archivo (pendiente: subida directa a S3 con URL firmada) | `{recibido}` |
| GET | `/api/prestamos?clienteId=` | | `Prestamo[]` |
| GET | `/api/prestamos/:id` | | `Prestamo` (saldo, próximo pago, días de atraso, `montoLiquidacion`) |
| GET | `/api/prestamos/:id/amortizacion` | | `Amortizacion[]` |
| GET | `/api/prestamos/:id/caratula` | | HTML imprimible: carátula, tabla de amortización y resumen del contrato del préstamo (v0.5) |
| POST | `/api/pagos/referencia` | `{prestamoId, metodo: spei\|oxxo\|domiciliacion, concepto?: cuota\|liquidacion}` | `{referencia, concepto, montoSugerido, vigencia}`. SPEI: CLABE STP de 18 dígitos con dígito verificador; OXXO: 14 dígitos. |
| GET | `/api/pagos?prestamoId=` | | `Pago[]` |

`frecuencia`: `semanal | catorcenal | quincenal | mensual` (la app puede fijar `mensual` y usar `plazo` como meses).

Estatus de solicitud: `borrador → enviada → kyc_ok → (en_revision) → aprobada | rechazada → firmada → dispersada`.
Estatus de préstamo: `vigente | vencido | liquidado`. Estatus de cuota: `pendiente | parcial | pagada | vencida`.

Errores: HTTP 400/401/403/404/409/429 con `{ "error": "mensaje" }`.

## Internos

Requieren el encabezado `X-Norti-Key` con la llave **del operador** (v0.13). Sin llave válida: 403 `No autorizado`; con llave de un rol sin permiso: 403 `Tu rol no permite esta acción`.

Roles: `admin` (todo), `analista` (identidad, evaluar, aprobar y rechazar; ve cartera), `cobranza` (avisos; ve cartera), `cumplimiento` (reporte PLD y aclaraciones UNE; ve solicitudes y cartera); `analista` también atiende aclaraciones (v0.17), `sistema` (integraciones: webhook de pagos, firma y dispersión). Operadores en `NORTI_OPERADORES="usuario:rol:llave,..."` (llaves de 24+ caracteres en producción); `NORTI_INTERNAL_KEY` sigue valiendo como usuario `admin`. En desarrollo: `dev-internal` (admin), `dev-analista`, `dev-cobranza`, `dev-cumplimiento`, `dev-sistema`.

Las decisiones guardan quién las tomó (`timeline[].usuario`, `Cliente.kyc.usuario`; la app no los recibe). Toda acción que cambia algo y toda consulta de reportes queda en la auditoría.

| Método | Ruta | Uso |
|---|---|---|
| GET | `/internal/yo` | `{usuario, rol, puede}` (`puede`: pestañas del panel para ese rol) (v0.13) |
| GET | `/internal/aclaraciones?estatus=abiertas\|recibida\|en_atencion\|respondida` | Analista y cumplimiento. Folios con `clienteNombre`, `telefono`, `diasRestantes` y `eventos` con notas y usuario; abiertos primero, por fecha límite (v0.17) |
| POST | `/internal/aclaraciones/:id/atender` | `{nota}`: de `recibida` a `en_atencion` (v0.17) |
| POST | `/internal/aclaraciones/:id/responder` | `{respuesta (20+), procede: boolean (no aplica a consultas), nota?}`: cierra el folio; el cliente ve `respuesta` y `procede` (v0.17) |
| GET | `/internal/auditoria?limite=` | Solo admin. `{id, fecha, usuario, rol, metodo, ruta}[]`, lo más reciente primero (v0.13) |

| Método | Ruta | Uso |
|---|---|---|
| POST | `/internal/clientes/:id/kyc` | `{nota}` obligatoria (v0.10): cómo se verificó la identidad. Guarda `Cliente.kyc {fecha, metodo: manual, nota}` y pasa a `kyc_ok` las solicitudes del cliente que estaban en `enviada`. Regresa `{ok, cliente}`. En producción lo hará el proveedor de identidad |
| POST | `/internal/solicitudes/:id/evaluar` | `{deudaMensualActual, scoreBuro, antiguedadEmpleoMeses, enListasPLD}`. v0.10: solo desde `enviada` o `kyc_ok` (no se reevalúa); valida deuda (centavos ≥ 0), score 300 a 850 o `null` (sin historial), antigüedad en meses y PLD booleano; todo o nada |
| POST | `/internal/solicitudes/:id/aprobar` | `{nota}` obligatoria. Solo desde `en_revision` (v0.6) |
| POST | `/internal/solicitudes/:id/rechazar` | `{nota}` obligatoria. Desde `enviada`, `kyc_ok` o `en_revision` (v0.6) |
| GET | `/internal/cobranza/avisos?fecha=` | Avisos que tocan ese día (por omisión, hoy en Monterrey): `{clave, prestamoId, nombre, telefono, plantilla, cuota, fechaCuota, monto, mensaje, envio: {estatus: enviado\|simulado\|fallido, enviadoEn, error?} \| null}[]` (v0.11) |
| POST | `/internal/cobranza/enviar` | Manda los avisos de hoy que falten. Solo de 9:00 a 20:00 hora de Monterrey (si no, 400). Cada aviso se manda una vez; los fallidos se reintentan. Regresa `{fecha, enviados, simulados, yaEnviados, fallidos}` (v0.11) |
| GET | `/internal/cobranza/auto` | Cobranza. `{activo, hora: 10, zona, ultimaCorrida: {fecha, en, resultado, error?} \| null}`. El envío automático diario (una vez al día desde las 10:00 de Monterrey, dentro del horario) se prende con `NORTI_COBRANZA_AUTO=1`; apagado por omisión. Cada corrida queda en la auditoría como `reloj-cobranza` (v0.18) |
| GET | `/internal/cobranza/promesas?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` | Cobranza. Promesas con fecha prometida en el periodo: `{resumen: {promesas, cumplidas, parciales, incumplidas, vigentes, reemplazadas, tasaCumplimiento (% o null), montoPrometido, montoPagado}, porOrigen: [{grupo, promesas, tasaCumplimiento}], promesas: [{prestamoId, clienteNombre, telefono, hecha, canal, usuario, fecha, monto, pagado, estado}]}`. Cumplida = pagó el monto entre el día que prometió y la fecha prometida; reemplazada = la cambió por otra antes de esa fecha (no cuenta en la tasa) (v0.18) |
| POST | `/internal/prestamos/:id/gestiones` | Rol cobranza (v0.14). `{canal: llamada\|mensaje, resultado: contactado\|no_contesta\|promesa_pago\|numero_equivocado, nota, promesa?: {fecha, monto}}`. Solo de 9:00 a 20:00 de Monterrey, máximo 3 por préstamo al día; la promesa es de hoy a 30 días y no mayor al monto para liquidar. Con promesa vigente no se generan avisos de atraso. `GET /internal/prestamos/:id` ahora incluye `gestiones` y `promesaVigente` |
| GET | `/internal/reportes/pld?trimestre=AAAA-T1..T4&tipoCambio=` | Borrador del reporte trimestral de PLD (v0.12). `tipoCambio` obligatorio (FIX de Banxico, pesos por dólar; no hay valor por omisión). Regresa `{trimestre, desde, hasta, tipoCambio, umbralUsd, umbralMxn, resumen, relevantes: OperacionPLD[], alertas: {tipo: efectivo_fraccionado\|liquidacion_temprana, clienteId, nombre, detalle, pagos}[], nota, csv}` |
| GET | `/internal/solicitudes?estatus=` | Lista con `clienteNombre`, `ingresoMensual`, `pagoEstimado`, `relacionPagoIngreso` (v0.6) |
| GET | `/internal/prestamos?fecha=` | Cartera: préstamos con `clienteNombre`, `telefono` y `bucket` de atraso, los más atrasados primero (v0.6) |
| GET | `/internal/prestamos/:id?fecha=` | Detalle: `{prestamo, cliente, solicitud, amortizacion, pagos}` (v0.6) |
| POST | `/internal/solicitudes/:id/firmar` | Contrato firmado (firma electrónica) |
| POST | `/internal/solicitudes/:id/dispersar` | Crea el préstamo y envía SPEI |
| POST | `/internal/pagos` | Webhook de pago conciliado `{prestamoId, monto, metodo, referencia, folio?, fecha, modo?}`. `folio` = clave de rastreo SPEI o folio OXXO: si ya se aplicó, responde el pago existente con `duplicado: true` (409 si cambia préstamo o monto). |
| GET | `/internal/cartera?fecha=` | Saldos por bucket de mora |

## Panel interno (v0.6)

`GET /panel` sirve el panel de operadores (HTML). La página es pública pero todos sus datos piden la llave `X-Norti-Key`.

## Idempotencia (v0.4)

`POST /api/solicitudes`, `POST /internal/pagos` y `POST /internal/solicitudes/:id/dispersar` aceptan el encabezado
`Idempotency-Key` (8 a 200 caracteres). Si la misma llave llega otra vez con el mismo cuerpo, se responde lo mismo sin
volver a ejecutar y con el encabezado `Idempotent-Replayed: true`. Misma llave con otro cuerpo: 409. Si la operación
falla, la llave no se guarda y se puede reintentar. La app debe generar una llave por intento de envío (p. ej. un UUID).

## Pendiente para producción
Envío real del OTP (SMS/WhatsApp), revocar sesiones, usuarios de operador con roles para `/internal`, paginación, y webhooks firmados de los proveedores.
