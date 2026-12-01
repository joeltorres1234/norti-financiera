-- Modelo de datos de Norti (PostgreSQL). Montos en centavos (BIGINT).
-- Regla de oro: los movimientos contables son inmutables (append-only); los saldos se derivan.

CREATE TABLE productos (
  id                TEXT PRIMARY KEY,
  nombre            TEXT NOT NULL,
  tasa_anual        NUMERIC(8,6) NOT NULL,      -- sin IVA
  tasa_moratoria    NUMERIC(8,6) NOT NULL,
  comision_apertura NUMERIC(6,4) NOT NULL,
  gasto_cobranza    BIGINT NOT NULL,
  monto_min         BIGINT NOT NULL,
  monto_max         BIGINT NOT NULL,
  plazos            JSONB NOT NULL,             -- {"mensual":[6,9,12],...}
  reca              TEXT,                       -- registro del contrato de adhesión ante CONDUSEF
  activo            BOOLEAN NOT NULL DEFAULT true,
  creado_en         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE clientes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre            TEXT NOT NULL,
  apellido_paterno  TEXT NOT NULL,
  apellido_materno  TEXT,
  curp              CHAR(18) NOT NULL UNIQUE,
  rfc               VARCHAR(13),
  fecha_nacimiento  DATE NOT NULL,
  telefono          TEXT NOT NULL,
  email             TEXT NOT NULL,
  domicilio         JSONB,
  ocupacion         TEXT,
  ingreso_mensual   BIGINT,
  estatus_kyc       TEXT NOT NULL DEFAULT 'pendiente' CHECK (estatus_kyc IN ('pendiente','en_revision','aprobado','rechazado')),
  grado_riesgo_pld  TEXT CHECK (grado_riesgo_pld IN ('bajo','medio','alto')),
  es_pep            BOOLEAN NOT NULL DEFAULT false,
  creado_en         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Expediente de identificación (PLD art. 115 LGOAAC / Disposiciones SOFOM): se conserva 10 años.
CREATE TABLE documentos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id    UUID NOT NULL REFERENCES clientes(id),
  solicitud_id  UUID,
  tipo          TEXT NOT NULL,      -- ine_frente, ine_reverso, selfie, comprobante_domicilio, comprobante_ingresos, contrato_firmado
  storage_key   TEXT NOT NULL,      -- ruta en S3/GCS cifrado
  sha256        TEXT NOT NULL,
  verificacion  JSONB,              -- resultado del proveedor (prueba de vida, validación INE/RENAPO)
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE solicitudes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id    UUID NOT NULL REFERENCES clientes(id),
  producto_id   TEXT NOT NULL REFERENCES productos(id),
  monto         BIGINT NOT NULL,
  plazo         INT NOT NULL,
  frecuencia    TEXT NOT NULL CHECK (frecuencia IN ('semanal','catorcenal','quincenal','mensual')),
  estatus       TEXT NOT NULL CHECK (estatus IN ('borrador','enviada','kyc_ok','en_revision','aprobada','rechazada','firmada','dispersada')),
  motivo        TEXT,
  evaluacion    JSONB,              -- snapshot de reglas, score de buró, relación pago/ingreso
  consulta_buro_folio TEXT,         -- requiere autorización firmada del cliente (vigencia y resguardo)
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE solicitud_eventos (
  id            BIGSERIAL PRIMARY KEY,
  solicitud_id  UUID NOT NULL REFERENCES solicitudes(id),
  estatus       TEXT NOT NULL,
  nota          TEXT,
  actor         TEXT NOT NULL,      -- sistema | usuario interno | cliente
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE prestamos (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitud_id      UUID NOT NULL UNIQUE REFERENCES solicitudes(id),
  cliente_id        UUID NOT NULL REFERENCES clientes(id),
  producto_id       TEXT NOT NULL REFERENCES productos(id),
  monto             BIGINT NOT NULL,
  monto_dispersado  BIGINT NOT NULL,
  tasa_anual        NUMERIC(8,6) NOT NULL,
  cat               NUMERIC(8,4) NOT NULL,
  frecuencia        TEXT NOT NULL,
  plazo             INT NOT NULL,
  fecha_dispersion  DATE NOT NULL,
  clabe_dispersion  CHAR(18) NOT NULL,
  clabe_pago        CHAR(18) UNIQUE,  -- CLABE referenciada para que el cliente pague por SPEI
  estatus           TEXT NOT NULL CHECK (estatus IN ('vigente','vencido','liquidado','castigado','reestructurado')),
  creado_en         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE amortizaciones (
  prestamo_id   UUID NOT NULL REFERENCES prestamos(id),
  version       INT NOT NULL DEFAULT 1,  -- sube con cada pago anticipado o reestructura
  numero        INT NOT NULL,
  fecha         DATE NOT NULL,
  capital       BIGINT NOT NULL,
  interes       BIGINT NOT NULL,
  iva           BIGINT NOT NULL,
  total         BIGINT NOT NULL,
  PRIMARY KEY (prestamo_id, version, numero)
);

CREATE TABLE pagos (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prestamo_id       UUID NOT NULL REFERENCES prestamos(id),
  monto             BIGINT NOT NULL CHECK (monto > 0),
  metodo            TEXT NOT NULL CHECK (metodo IN ('spei','oxxo','domiciliacion')),
  referencia        TEXT NOT NULL,
  clave_rastreo     TEXT UNIQUE,      -- idempotencia: el mismo SPEI no se aplica dos veces
  fecha_valor       DATE NOT NULL,
  aplicado          BOOLEAN NOT NULL DEFAULT false,
  creado_en         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Libro de movimientos (doble entrada simplificada). Todo cargo/abono al préstamo vive aquí.
CREATE TABLE movimientos (
  id            BIGSERIAL PRIMARY KEY,
  prestamo_id   UUID NOT NULL REFERENCES prestamos(id),
  pago_id       UUID REFERENCES pagos(id),
  fecha_valor   DATE NOT NULL,
  concepto      TEXT NOT NULL CHECK (concepto IN (
                  'dispersion','comision_apertura','iva_comision','interes','iva_interes',
                  'moratorio','iva_moratorio','gasto_cobranza','iva_gasto_cobranza',
                  'abono_capital','abono_interes','abono_iva','abono_moratorio','abono_gasto_cobranza',
                  'prepago_capital','bonificacion','castigo')),
  numero_cuota  INT,
  monto         BIGINT NOT NULL,      -- positivo = cargo al cliente, negativo = abono
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON movimientos (prestamo_id, fecha_valor);

-- Cobranza: gestiones con el cliente (respetando la Ley de Cobranza de CONDUSEF: horarios 7-22 h, registro REDECO).
CREATE TABLE gestiones_cobranza (
  id            BIGSERIAL PRIMARY KEY,
  prestamo_id   UUID NOT NULL REFERENCES prestamos(id),
  canal         TEXT NOT NULL,        -- whatsapp, sms, llamada, email, visita
  resultado     TEXT,                 -- promesa_pago, no_contesta, numero_erroneo, ...
  promesa_fecha DATE,
  promesa_monto BIGINT,
  agente        TEXT,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- PLD: alertas por operaciones relevantes, inusuales e internas preocupantes (reportes a la UIF vía CNBV).
CREATE TABLE alertas_pld (
  id            BIGSERIAL PRIMARY KEY,
  cliente_id    UUID NOT NULL REFERENCES clientes(id),
  tipo          TEXT NOT NULL CHECK (tipo IN ('relevante','inusual','interna_preocupante','listas')),
  detalle       JSONB NOT NULL,
  estatus       TEXT NOT NULL DEFAULT 'abierta' CHECK (estatus IN ('abierta','dictaminada','reportada','descartada')),
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bitácora de auditoría de usuarios internos (quién vio/cambió qué).
CREATE TABLE auditoria (
  id          BIGSERIAL PRIMARY KEY,
  actor       TEXT NOT NULL,
  accion      TEXT NOT NULL,
  entidad     TEXT NOT NULL,
  entidad_id  TEXT NOT NULL,
  antes       JSONB,
  despues     JSONB,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Avisos de cobranza enviados (v0.11): uno por préstamo, cuota y plantilla; los fallidos se reintentan.
CREATE TABLE avisos_cobranza (
  clave        text PRIMARY KEY,               -- prestamo:cuota:plantilla
  prestamo_id  uuid NOT NULL REFERENCES prestamos(id),
  plantilla    text NOT NULL,
  telefono     text NOT NULL,
  enviado_en   timestamptz NOT NULL,
  estatus      text NOT NULL CHECK (estatus IN ('enviado','simulado','fallido')),
  error        text
);

-- Gestiones de cobranza del equipo (v0.14): llamadas y mensajes, con promesa de pago opcional.
CREATE TABLE gestiones_cobranza (
  id             uuid PRIMARY KEY,
  prestamo_id    uuid NOT NULL REFERENCES prestamos(id),
  fecha          timestamptz NOT NULL,
  usuario        text NOT NULL,
  canal          text NOT NULL CHECK (canal IN ('llamada','mensaje','app')),
  resultado      text NOT NULL CHECK (resultado IN ('contactado','no_contesta','promesa_pago','numero_equivocado')),
  nota           text NOT NULL,
  promesa_fecha  date,
  promesa_monto  bigint CHECK (promesa_monto > 0)
);

-- Aclaraciones, quejas y consultas ante la UNE (v0.17). Plazo de respuesta provisional (30 días naturales).
CREATE TABLE aclaraciones_une (
  id            uuid PRIMARY KEY,
  folio         text NOT NULL UNIQUE,
  cliente_id    uuid NOT NULL REFERENCES clientes(id),
  prestamo_id   uuid REFERENCES prestamos(id),
  tipo          text NOT NULL CHECK (tipo IN ('aclaracion','queja','consulta')),
  motivo        text NOT NULL,
  descripcion   text NOT NULL CHECK (char_length(descripcion) BETWEEN 10 AND 2000),
  creada        timestamptz NOT NULL,
  fecha_limite  date NOT NULL,
  estatus       text NOT NULL CHECK (estatus IN ('recibida','en_atencion','respondida')),
  respuesta     text,
  procede       boolean,
  eventos       jsonb NOT NULL DEFAULT '[]'  -- {fecha, estatus, nota?, usuario?}
);
