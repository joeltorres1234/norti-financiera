// Inicio: saldo del préstamo vigente, próximo pago y solicitud en proceso.
import { router } from 'expo-router';
import { View } from 'react-native';
import { api } from '../../lib/api';
import { ESTATUS_SOLICITUD, fecha, pesos } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import { useDatos } from '../../lib/useDatos';
import { Boton, Cargando, Fila, MensajeError, Pantalla, Pastilla, Texto, Vidrio } from '../../ui/componentes';
import { C } from '../../ui/tema';

const EN_PROCESO = ['borrador', 'enviada', 'kyc_ok', 'en_revision', 'aprobada', 'firmada'];

export default function Inicio() {
  const { cliente } = useSesion();
  const { datos, error, cargando, recargar } = useDatos(async () => {
    const [prestamos, solicitudes] = await Promise.all([api.prestamos(), api.solicitudes()]);
    return { prestamos, solicitudes };
  });
  const nombre = cliente?.nombre.split(' ')[0] ?? '';
  const activo = datos?.prestamos.find((p) => p.estatus !== 'liquidado');
  const enProceso = datos?.solicitudes.find((s) => EN_PROCESO.includes(s.estatus));

  return (
    <Pantalla>
      <Fila>
        <Texto tipo="titulo">norti<Texto style={{ color: C.sol, fontSize: 26 }}>.</Texto></Texto>
      </Fila>
      <Texto tipo="sub">Hola, {nombre}</Texto>

      {cargando && !datos ? <Cargando /> : null}
      {error ? <MensajeError mensaje={error} reintentar={recargar} /> : null}

      {activo ? (
        <>
          <Vidrio>
            <Texto tipo="etiqueta">Saldo pendiente</Texto>
            <Texto tipo="grande">{pesos(activo.saldoInsoluto)}</Texto>
            <Fila>
              <Texto tipo="sub">Préstamo de {pesos(activo.monto, false)} a {activo.plazo} meses</Texto>
              {activo.diasAtraso > 0
                ? <Pastilla titulo={`${activo.diasAtraso} días de atraso`} tono="error" />
                : <Pastilla titulo="Al corriente" />}
            </Fila>
          </Vidrio>
          {activo.proximoPago ? (
            <Vidrio>
              <Fila>
                <View>
                  <Texto tipo="sub">Próximo pago</Texto>
                  <Texto style={{ fontSize: 20, fontWeight: '700' }}>{pesos(activo.proximoPago.monto)}</Texto>
                </View>
                <Pastilla titulo={fecha(activo.proximoPago.fecha, false)} tono="aviso" />
              </Fila>
              {activo.saldoExigible > 0
                ? <Texto style={{ color: C.error }}>Tienes {pesos(activo.saldoExigible)} vencidos. Paga hoy para evitar más intereses moratorios.</Texto>
                : null}
            </Vidrio>
          ) : null}
          <Boton titulo="Pagar" onPress={() => router.push('/pagar')} />
        </>
      ) : null}

      {enProceso ? (
        <Vidrio>
          <Fila>
            <View style={{ flexShrink: 1 }}>
              <Texto tipo="sub">Tu solicitud</Texto>
              <Texto style={{ fontWeight: '700' }}>{pesos(enProceso.monto, false)} a {enProceso.plazo} meses</Texto>
            </View>
            <Pastilla titulo={ESTATUS_SOLICITUD[enProceso.estatus] ?? enProceso.estatus} tono="aviso" />
          </Fila>
          <Boton titulo="Ver avance" tipo="secundario" onPress={() => router.push(`/solicitud/${enProceso.id}`)} />
        </Vidrio>
      ) : null}

      {datos && !activo && !enProceso ? (
        <Vidrio>
          <Texto style={{ fontSize: 20, fontWeight: '700' }}>Pide tu préstamo en minutos</Texto>
          <Texto tipo="sub">De $5,000 a $50,000, a 6 a 24 meses, con pagos fijos y sin comisión por pagar antes.</Texto>
          <Boton titulo="Simular mi préstamo" onPress={() => router.push('/solicitar')} />
        </Vidrio>
      ) : null}
    </Pantalla>
  );
}
