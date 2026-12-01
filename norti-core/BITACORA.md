# Bitácora de desarrollo de Norti

Una tarea diaria (8:47 AM, hora de Monterrey) toma el primer pendiente del backlog que no dependa de Joel, lo hace,
corre `npm test` y anota aquí lo hecho. La tasa de interés sigue siendo PROVISIONAL (55% anual sin IVA en `src/products.ts`).

## Backlog priorizado

1. **Reporte a buró de crédito** (envío mensual de cartera en el formato del buró) y reporte regulatorio R04 de la CNBV, cuando se tenga el contrato con el buró y su layout.
2. **PostgreSQL**: implementar `Store` sobre `db/schema.sql` (tablas relacionales y movimientos contables inmutables) cuando se elija dónde hospedar.
3. **Acceso de operadores con usuario y contraseña + segundo factor** (o SSO de Google Workspace) en lugar de llaves, cuando haya hospedaje y dominio.

## Necesita a Joel

- Liquidación anticipada: ¿se cobra el interés devengado del mes en curso? Hoy el motor solo cobra lo vencido + el capital restante (más favorable al cliente).
- Tasa, comisiones y moratorios definitivos (hoy son provisionales).
- Crear el repo en GitHub (sugerido `norti-core`) para tener historial y revisiones.
- Dónde hospedar el sistema (AWS, Google Cloud o un servicio administrado como Railway/Render) para pasar de SQLite a PostgreSQL. Sin prisa: SQLite alcanza para pruebas y un piloto en un solo servidor.
- Datos de la UNE (domicilio, teléfono, correo, titular) y el plazo legal para responder aclaraciones (hoy 30 días naturales, provisional), y abogado que revise contrato y carátula antes de registrarlos en RECA (CONDUSEF).
- Nombrar al oficial de cumplimiento de PLD (obligatorio para la SOFOM) y que confirme umbral, criterios de alertas y layout de SITI PLD del reporte que ya está en el panel.
- Elegir proveedor de SMS/WhatsApp para el OTP (Twilio, Infobip, Meta WhatsApp Business) cuando se acerque el lanzamiento.

## Registro

### 2026-11-13 — Inicio de sesión y acceso por cliente (contrato API v0.2)
- Nuevo `src/auth.ts`: OTP de 6 dígitos al celular (vence en 5 min, 5 intentos, 3 envíos por 15 min, guardado como HMAC) y token firmado HS256 de 30 días, sin dependencias.
- La API ahora distingue rutas públicas (productos, simulador, login), de cliente (token) e internas (`X-Norti-Key`). Cada cliente solo ve sus solicitudes, préstamos y pagos (403 si no).
- `POST /api/clientes` toma el teléfono del token; CURP y teléfono únicos. Nuevo `GET /api/yo`.
- **Cambio de contrato** para la app: mandar `Authorization: Bearer` en `/api/*` privados. Documentado en `docs/api.md`.
- Tests: 14/14 pasan (nuevas pruebas de OTP, token alterado o vencido, acceso cruzado entre clientes y llave interna).

### 2026-11-13 (corrida diaria) — El simulador de la app usa la API real
- `norti-app/prototipo.html` ahora acepta `?api=http://localhost:3000`: el simulador, la hoja "Plan de pago" y la carátula/tabla para firmar usan `POST /api/simulaciones` de norti-core. Una etiqueta muestra "Datos en vivo" o "Modo demo"; si la API no responde, calcula localmente.
- Corregido: la app mostraba la comisión de apertura sin IVA ($400 en $20,000) y el motor la cobra con IVA ($464). Ahora ambos dan lo mismo: con $20,000 a 12 meses, pago $2,296.99, recibe $19,536.00, CAT 78.3% (tasa provisional 55%).
- Verificado en navegador (Playwright): modo demo, en vivo a 12 y 24 meses, plan de 24 cuotas y caída de la API.
- Sin cambios al contrato de API. Tests de norti-core: 14/14.
- Para probarlo: `cd norti-core && npm start`, luego abrir `norti-app/prototipo.html?api=http://localhost:3000#solicitar`.

### 2026-11-14 — Inicio de sesión y "mi préstamo" en la app
- `norti-app/prototipo.html` con `?api=`: nueva pantalla "Entra con tu celular" (pide el código, lo valida y guarda la sesión). Inicio muestra nombre, saldo, avance de pagos, próximo pago y últimos movimientos reales; Cuenta muestra nombre, celular enmascarado y "Cerrar sesión". Sin `?api=` todo sigue igual que antes (modo demo).
- norti-core: `npm run demo:api` arranca la API con una cliente de ejemplo (celular 8100002290, préstamo de $30,000 a 12 meses con 5 pagos puntuales). Bloqueado en producción. Nuevo `src/seed.ts` y su prueba.
- Verificado en navegador: redirección a login, teléfono y código incorrectos, sesión tras recargar, cliente nuevo sin préstamos y cierre de sesión.
- Sin cambios al contrato de API. Tests: 15/15.

### 2026-11-15 — Pagar e Historial en la app (contrato API v0.3)
- App con `?api=`: Pagar muestra el pago del mes o el monto para liquidar, con su fecha, y genera las referencias SPEI y OXXO reales del préstamo (botón Copiar incluido). Historial lista los préstamos reales con avance, pagado, saldo y tasa (marcada como provisional). Reembolsos y "Tu línea Norti" siguen siendo de ejemplo.
- norti-core: `Prestamo.montoLiquidacion` (nuevo) y `POST /api/pagos/referencia` acepta `concepto: cuota|liquidacion`. La CLABE ahora es una CLABE STP válida (646180 + cuenta + dígito verificador) y la referencia OXXO es numérica de 14 dígitos; antes eran de relleno.
- **Cambio de contrato (aditivo)**: campos nuevos `montoLiquidacion` y `concepto`; nada existente cambió. Documentado en `docs/api.md`.
- Nueva prueba: pagar exactamente `montoLiquidacion` deja el préstamo liquidado sin saldo a favor. Tests: 18/18. Verificado en navegador (modo en vivo y modo demo).

### 2026-11-16 — Los datos ya se guardan (persistencia)
- Nuevo `src/store.ts`: una sola interfaz de almacenamiento con dos implementaciones, memoria (pruebas) y SQLite (`NORTI_DB=archivo.db`, usando `node:sqlite` de Node, sin dependencias). PostgreSQL será otra implementación de la misma interfaz.
- `service.ts` ya no usa Maps sueltos: guarda explícitamente cada cambio. Dispersar y registrar un pago son transacciones (todo o nada), para que un error a la mitad no deje un pago aplicado a medias.
- `npm run demo:api` guarda en `data/demo.db`: los préstamos, pagos y sesiones de la app sobreviven a reiniciar el servidor (probado: pago registrado, reinicio, el pago y el saldo siguen ahí). Borra `data/` para empezar de cero.
- En desarrollo el secreto de sesión es fijo para no sacar al usuario de la app en cada reinicio; en producción sigue siendo obligatorio `NORTI_JWT_SECRET`.
- Sin cambios al contrato de API. Tests: 21/21 (nuevas pruebas de copia, transacción y rollback en ambas implementaciones y de reinicio con SQLite).

### 2026-11-17 — Un pago repetido ya no se aplica dos veces (contrato API v0.4)
- `Idempotency-Key` en crear solicitud, registrar pago y dispersar: si el proveedor o la app reenvían la misma operación, se regresa la respuesta guardada sin volver a cobrar ni a dispersar. Llave reusada con otros datos → 409. La llave se guarda en la misma transacción que el pago.
- Segundo candado para pagos: `folio` (clave de rastreo SPEI / folio OXXO) es único por método; un webhook repetido sin llave tampoco duplica el pago.
- `registrarPago` ahora lee el préstamo dentro de la transacción.
- **Cambio de contrato (aditivo)**: encabezado `Idempotency-Key`, campo `folio` en pagos, `duplicado` en la respuesta y error 409. Documentado en `docs/api.md`.
- Tests: 24/24 (folio duplicado, llave repetida, conflicto, reintento tras falla y prueba por HTTP).

### 2026-11-18 — Carátula, tabla y resumen del contrato desde el sistema (contrato API v0.5)
- Nuevo `src/documentos.ts`: HTML imprimible (se guarda como PDF desde el navegador) con carátula (CAT, tasa, monto, total a pagar, plazo, comisiones, moratorios, advertencias, UNE, CONDUSEF, RECA), tabla de amortización con totales y resumen del contrato con firmas. Usa los mismos números del motor.
- Ahora la carátula también muestra el gasto de cobranza ($250 + IVA = $290 por pago vencido) que el motor ya cobraba y el prototipo no informaba.
- Lo pendiente sale marcado en rojo: número RECA, datos de la UNE y, en simulaciones, el nombre del cliente.
- Endpoints nuevos (aditivos): `POST /api/documentos/caratula` (público, desde una simulación) y `GET /api/prestamos/:id/caratula` (cliente, su préstamo). Documentado en `docs/api.md`.
- Ejemplo: `norti-app/caratula-ejemplo.pdf` (cliente de ejemplo, $30,000 a 12 meses, tasa provisional 55%).
- Tests: 27/27 (montos iguales al motor, 12 filas, escape de HTML, endpoints y permisos).

### 2026-11-19 — Panel interno para operadores (contrato API v0.6)
- `http://localhost:3000/panel` (con `npm run demo:api`): entra con la llave interna (`dev-internal` en desarrollo).
  - **Solicitudes**: las que el motor mandó a revisión, con relación pago/ingreso y motivo; el analista aprueba o rechaza escribiendo el motivo, que queda en el expediente. Filtro por estatus.
  - **Cartera**: saldo total y por días de atraso (al corriente, 1-29, 30-59, 60-89, 90+), lista con los más atrasados primero.
  - **Detalle**: datos del cliente, saldo, exigible, monto para liquidar, tabla de pagos con estatus, pagos recibidos y el historial de la solicitud.
- Reglas nuevas: aprobar a mano solo desde "en revisión" y siempre con motivo; nuevo rechazo manual. Antes se podía aprobar cualquier solicitud sin nota.
- Datos de ejemplo ampliados: Luis Treviño (solicitud en revisión) y Carlos Garza (préstamo con 31 días de atraso), además de Mariana.
- **Cambio de contrato**: endpoints internos nuevos y `aprobar` ahora exige `nota` y estatus `en_revision`. La app de clientes no cambia. Documentado en `docs/api.md`.
- Tests: 28/28. Probado en navegador: llave incorrecta, aprobar sin motivo (bloquea), aprobar con motivo, cartera, detalle y vista de celular sin desbordes.

### 2026-11-20 — La app firma con los documentos del sistema (contrato API v0.7)
- En el prototipo con `?api=`, "Revisa y firma" ya no arma sus propios textos: muestra los documentos que genera norti-core para la simulación del cliente (carátula, tabla, contrato y pagaré), cada uno en su pestaña, dentro de un marco aislado (sin scripts). Sin servidor sigue la versión local.
- Nuevo **pagaré** en `src/documentos.ts`, con la cantidad en letra (p. ej. "veinte mil pesos 00/100 M.N."), tasa ordinaria y moratoria, fechas del primer y último pago y vencimiento anticipado.
- `POST /api/documentos/caratula`: si llega con sesión, los documentos salen a nombre del cliente; un token inválido no rompe la oferta pública. Cada documento tiene su sección con id. Documentado en `docs/api.md`.
- Tests: 30/30 (cantidad con letra, secciones, nombre con sesión). Probado en navegador: modo demo, sesión de Mariana, 18 meses y las 4 pestañas.

### 2026-11-21 — "Firmar y enviar" crea la solicitud real (contrato API v0.8)
- App con `?api=`: al firmar, se crea la solicitud en norti-core con `Idempotency-Key` (si se corta la red y se reintenta, no se duplica). La pantalla de estado muestra folio, monto, plazo y el avance real (enviada, identidad, revisión, contrato, depósito) y se actualiza sola cada 10 s hasta aprobarse o rechazarse. Mensaje claro si ya hay una solicitud en proceso.
- norti-core: con `aceptaDocumentos: true` la solicitud guarda **evidencia de aceptación**: fecha y huella SHA-256 de los documentos exactos que se le mostraron (para la constancia de firma electrónica más adelante).
- Corregido: `crearSolicitud` copiaba cualquier campo que mandara la app; ahora solo toma los conocidos. Y un cliente ya no puede tener dos solicitudes en proceso.
- Nuevo `GET /api/solicitudes` (las propias). Cambio de contrato aditivo, documentado en `docs/api.md`.
- Tests: 31/31. Probado en navegador: firmar 4 documentos, enviar, estado en vivo, segundo intento bloqueado, ambas llamadas con llave de idempotencia.
- Pendiente detectado: un celular nuevo no puede enviar solicitud porque falta la pantalla de registro (queda como primer pendiente).

### 2026-11-22 — Registro del cliente nuevo en la app (contrato API v0.9)
- App con `?api=`: si el celular aún no tiene cuenta, después del código se abre "Cuéntanos quién eres" (nombre, CURP, correo, ingreso mensual y aceptación del aviso de privacidad). Al escribir la CURP se valida en el sistema y muestra la fecha de nacimiento. Si alguien intenta firmar sin registro, lo lleva al registro y luego lo regresa a firmar.
- norti-core: nuevo `src/curp.ts` (formato, entidad, fecha y dígito verificador de RENAPO) y ruta pública `POST /api/curp/validar`. `crearCliente` ahora valida nombre, CURP, fecha contra la CURP, mayoría de edad, correo, ingreso y RFC, y solo guarda campos conocidos.
- Corregido: las CURP de ejemplo del seed y de las pruebas tenían dígito verificador inventado; ahora son válidas.
- **Cambio de contrato**: `/api/clientes` rechaza datos que antes aceptaba (CURP inválida, menor de edad, fecha distinta a la CURP). Documentado en `docs/api.md`.
- Tests: 33/33. Probado en navegador: CURP con dígito mal, aviso sin aceptar, alta completa, firmar sin registro (redirige y regresa) y CURP repetida con otro celular.
- Pendiente: el aviso de privacidad es de ejemplo (necesita abogado) y la aceptación aún no se guarda con fecha en el sistema.

### 2026-11-23 — El panel valida identidad y evalúa solicitudes nuevas (contrato API v0.10)
- Panel interno: la vista "Pendientes" junta solicitudes nuevas y por revisar. Si el cliente no tiene identidad verificada, el analista la valida con una nota obligatoria (por ejemplo, INE y selfie por videollamada); después captura score de buró, otras deudas, antigüedad laboral y listas PLD, y el motor aprueba, rechaza o manda a revisión. Probado en navegador de punta a punta con un cliente creado desde la app: la app ve "identidad verificada" y luego "aprobada".
- norti-core: la verificación guarda evidencia (`Cliente.kyc` con fecha, método y nota). `evaluar` valida los datos, solo toma campos conocidos, corre en transacción y ya no deja reevaluar una solicitud aprobada o rechazada (antes sí).
- **Corregido (cumplimiento):** la app recibía el `motivo` y las notas internas, incluida "Coincidencia en listas PLD". Avisarle al cliente de una alerta PLD está prohibido; ahora la app solo recibe estatus y fechas. El panel sigue viendo todo.
- **Cambio de contrato:** `/internal/clientes/:id/kyc` pide `{nota}`; la app ya no recibe `motivo` ni notas. Documentado en `docs/api.md`.
- Tests: 35/35 (nueva `test/kyc.test.ts`).

### 2026-11-24 — Cobranza: recordatorios y avisos de atraso (contrato API v0.11)
- Nuevo `src/cobranza.ts`: calendario de avisos por cuota (3 días antes, el día del vencimiento y a 1, 7, 15, 30 y 60 días de atraso), textos en español que identifican a Norti, no amenazan ni mencionan a terceros, y caben en 2 SMS. Un solo aviso por préstamo al día; con atraso no se manda el recordatorio de la siguiente cuota.
- Envío solo de 9:00 a 20:00 hora de Monterrey (la norma de CONDUSEF permite de 7:00 a 22:00; dejamos margen) y con el día de Monterrey, no de UTC. Cada aviso se guarda en la tabla `avisos` y no se repite aunque el operador presione dos veces; si el proveedor falla, se reintenta.
- Sin proveedor de SMS/WhatsApp los envíos quedan como "simulado". Al elegir proveedor basta con `configurarMensajeria`.
- Panel: nueva pestaña **Cobranza** con los avisos de hoy, el texto exacto y el estado del envío, y el botón "Enviar avisos pendientes".
- Nuevas rutas internas `GET /internal/cobranza/avisos` y `POST /internal/cobranza/enviar` (aditivo). Documentado en `docs/api.md`.
- Tests: 38/38 (nueva `test/cobranza.test.ts`: calendario, textos, horario y zona, envío único, fallo y reintento). Probado en el panel.
- Pendiente legal: revisar textos, horario y frecuencia de avisos con el abogado (Disposiciones de CONDUSEF sobre despachos de cobranza).

### 2026-11-25 — Reporte de PLD por trimestre (contrato API v0.12)
- Nuevo `src/pld.ts`: borrador del reporte trimestral de **operaciones relevantes** (pagos en efectivo iguales o mayores a 7,500 dólares al tipo de cambio que se capture) y **alertas para revisión**: efectivo fraccionado (varios pagos en efectivo de un cliente en el mes, cada uno bajo el umbral, que juntos lo alcanzan) y liquidación temprana (80% o más del préstamo pagado en los primeros 90 días).
- El tipo de cambio no se inventa: es obligatorio y debe ser el FIX de Banxico del periodo. OXXO se trata como efectivo. Exporta CSV de trabajo (el layout oficial de SITI PLD se arma cuando lo confirme el oficial de cumplimiento).
- Panel: nueva pestaña **PLD** con trimestre, tipo de cambio, resumen, operaciones relevantes, alertas y descarga del CSV.
- Nueva ruta interna `GET /internal/reportes/pld` (aditivo). Documentado en `docs/api.md`.
- Tests: 40/40 (nueva `test/pld.test.ts`: periodo, umbral, efectivo vs transferencia, fraccionado, liquidación temprana, CSV con comas y comillas). Probado en el panel.
- Con los montos del producto ($5,000 a $50,000) es raro llegar al umbral de operación relevante; lo útil hoy son las alertas.
- Pendiente con Joel: nombrar oficial de cumplimiento y confirmar umbral, qué cuenta como efectivo, criterios de alertas y layout de envío.

### 2026-11-26 — Roles de operador y auditoría (contrato API v0.13)
- Cada operador tiene su propia llave y un rol: **admin**, **analista** (identidad, evaluar, aprobar, rechazar), **cobranza** (avisos), **cumplimiento** (reporte PLD) y **sistema** (webhook de pagos, firma y dispersión). Cada ruta interna dice qué roles la usan; el admin puede todo. Se configuran con `NORTI_OPERADORES`; en producción las llaves deben tener 24+ caracteres, no puede haber llaves repetidas y debe existir un admin.
- Las decisiones guardan quién las tomó (en el expediente de la solicitud y en la verificación de identidad), y toda acción que cambia algo o consulta reportes queda en una **bitácora de auditoría**. La app del cliente no ve esos nombres.
- Panel: entra con la llave de cada persona, muestra usuario y rol, y solo las pestañas de su rol (cumplimiento ve solicitudes sin botones de decisión). Nueva pestaña **Auditoría** para el admin. Una llave de integración no puede entrar al panel.
- **Cambio de contrato:** `/internal/*` ahora distingue roles (403 "Tu rol no permite esta acción"). Nuevas rutas `GET /internal/yo` y `GET /internal/auditoria`. `NORTI_INTERNAL_KEY` sigue funcionando como admin. Documentado en `docs/api.md`.
- Tests: 42/42 (nueva `test/roles.test.ts`). Probado en el panel con los 5 roles.

### 2026-11-27 — Cobranza: gestiones, promesas de pago y recordatorios opcionales (contrato API v0.14)
- Panel (rol cobranza): en el detalle del préstamo se registran llamadas y mensajes con su resultado (contactado, no contesta, promesa de pago, número equivocado) y una nota. Cada gestión guarda quién la hizo. Reglas: solo de 9:00 a 20:00 de Monterrey y máximo 3 gestiones por préstamo al día, para no hostigar al cliente.
- **Promesa de pago:** fecha de hoy a 30 días y monto no mayor al de liquidación. Mientras está vigente, el sistema no genera avisos automáticos de atraso para ese cliente; al vencer la fecha, vuelven.
- App: en "Mi cuenta" el cliente puede apagar los recordatorios antes del vencimiento (3 días antes y el día). Los avisos de atraso no se pueden apagar.
- Nuevas rutas `POST /internal/prestamos/:id/gestiones` y `POST /api/yo/avisos`; el detalle interno del préstamo trae `gestiones` y `promesaVigente`. Cambio aditivo, documentado en `docs/api.md`. Nueva tabla `gestiones_cobranza` en `db/schema.sql`.
- Tests: 44/44 (nueva `test/gestiones.test.ts`). Probado en navegador: el interruptor de la app se guarda y sobrevive a recargar; la gestión con promesa se registra en el panel (fuera de horario el sistema la rechaza, como debe).

### 2026-11-27 (pedido de Joel) — Las mejoras de cobranza llegan a la app (contrato API v0.15)
- Joel pidió llevar a la app las mejoras recientes. En Inicio, si el cliente tiene un pago vencido, aparece una tarjeta con el monto, los días de atraso y dos botones: **Pagar ahora** y **No puedo hoy**. "No puedo hoy" abre una hoja para elegir un día de los próximos 7 y el monto; la promesa queda registrada (la ve cobranza en el panel como "Desde la app") y pausa los avisos de atraso hasta esa fecha. Se aclara que los moratorios siguen corriendo.
- Nueva sección **Mensajes de Norti** en Inicio con los avisos que se le mandaron (texto exacto y fecha) y el recordatorio de que Norti nunca pide contraseñas ni contacta a terceros.
- "Mi cuenta" ya tenía el interruptor de recordatorios (del mismo día).
- norti-core: rutas `GET /api/prestamos/:id/cobranza` y `POST /api/prestamos/:id/promesa`; los avisos guardan su texto. Cambio aditivo, documentado en `docs/api.md`. El cliente nunca ve las notas del equipo de cobranza.
- Tests: 45/45. Probado en navegador con el cliente de ejemplo atrasado (celular 8100002292): tarjeta de atraso, hoja de promesa, monto vacío rechazado, promesa registrada y mensajes.
- Lo interno (roles, auditoría, PLD, KYC del analista) no se lleva a la app a propósito: es del equipo de Norti.

### 2026-11-28 — Estado de cuenta mensual (contrato API v0.16)
- norti-core: el estado de cuenta de cada mes se **reconstruye desde el contrato y los pagos** con el mismo motor que cobra, así cualquier mes se puede volver a emitir igual. Trae saldo de capital al inicio y al corte, cargos del periodo (interés ordinario e IVA de lo que venció, moratorios y gastos de cobranza), cada pago con cómo se aplicó, lo vencido al corte o el próximo pago, CAT y tasas (provisionales). El mes en curso sale como "parcial".
- Pruebas de cuadre: en cada mes, saldo inicial − capital pagado = saldo final; el saldo final de un mes es el inicial del siguiente; el último corte coincide con el saldo del sistema; cada pago se reparte completo. Un préstamo atrasado muestra moratorios y gastos de cobranza.
- App: en "Mi cuenta > Documentos" ya funcionan **Estados de cuenta** (un botón por mes, se ve dentro de la app) y **Contrato y tabla de pagos** (antes eran de ejemplo).
- Nuevas rutas `GET /api/prestamos/:id/estados-cuenta`, `GET /api/prestamos/:id/estado-cuenta` y la interna equivalente. Aditivo, documentado en `docs/api.md`.
- Tests: 47/47 (nueva `test/estado-cuenta.test.ts`). Probado en navegador con la cliente de ejemplo.
- Pendiente legal: el plazo para pedir aclaraciones y los datos de la UNE quedan marcados en rojo en el documento hasta que los defina el abogado.

### 2026-11-29 — Aclaraciones y quejas ante la UNE (contrato API v0.17)
- norti-core: el cliente abre un **folio** (aclaración, queja o consulta) con motivo y descripción, opcionalmente ligado a su préstamo. Recibe folio `UNE-AAMM-XXXXXX` y fecha límite de respuesta (30 días naturales, **provisional** hasta que lo confirme el abogado). Máximo 5 folios abiertos por cliente.
- Una **aclaración abierta sobre un préstamo pausa los avisos de atraso** de ese préstamo hasta que se responde (no se cobra lo que el cliente está disputando). Las quejas y consultas no pausan la cobranza.
- Panel: pestaña **Aclaraciones** para analista y cumplimiento (y admin). Lista los folios abiertos por fecha límite con los días que quedan (rojo si se venció), permite pasar a atención con nota interna y responder indicando si procede. Todo queda en la auditoría.
- App: en "Mi cuenta > ¿Necesitas ayuda?" el botón **Abrir aclaración o queja** y la lista **Mis folios** con estatus, fecha límite y respuesta. El cliente nunca ve notas internas ni quién atendió.
- Nuevas rutas `GET/POST /api/aclaraciones`, `GET /internal/aclaraciones`, `POST /internal/aclaraciones/:id/atender` y `/responder`. `GET /internal/yo` ahora incluye `une` en `puede` de analista, cumplimiento y admin. Aditivo, documentado en `docs/api.md`. Tabla `aclaraciones_une` en `db/schema.sql`.
- Tests: 50/50 (nueva `test/une.test.ts`). Probado en navegador: el cliente abre el folio, el analista lo atiende y responde, y la respuesta aparece en la app.
- Pendiente legal: plazo de respuesta, si se cuenta en días hábiles, datos de la UNE y el registro de folios ante CONDUSEF (REUNE).

### 2026-11-30 — Cobranza: envío automático y seguimiento de promesas (contrato API v0.18)
- norti-core: **envío automático diario** de los avisos de cobranza, una vez al día a partir de las 10:00 de Monterrey y nunca después de las 20:00. Se prende con `NORTI_COBRANZA_AUTO=1` (apagado por omisión hasta tener proveedor de SMS/WhatsApp). Si el servidor se reinicia y corre otra vez, no repite mensajes ya mandados. Cada corrida queda en la auditoría.
- **Reporte de promesas de pago** por periodo: cumplida (pagó lo prometido a tiempo), parcial, incumplida, vigente o reemplazada (la cambió por otra antes de la fecha, no cuenta en la tasa). Tasa de cumplimiento general y por gestor o "Desde la app", monto prometido contra pagado.
- Panel (pestaña Cobranza): estado del envío automático y sección **Promesas de pago** por mes con indicadores y tabla.
- Nuevas rutas `GET /internal/cobranza/auto` y `GET /internal/cobranza/promesas` (solo cobranza y admin). Aditivo, documentado en `docs/api.md`.
- Tests: 53/53 (nueva `test/cobranza-auto.test.ts`). Probado en el panel con promesas de ejemplo.
- Para producción: el reloj corre dentro del servidor; con más de un servidor habrá que moverlo a un job programado único (cron del hosting).
