// Avance de una solicitud: los pasos que ya pasaron y los que faltan.
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { api } from '../../lib/api';
import { ESTATUS_SOLICITUD, fecha, pesos } from '../../lib/formato';
import { useDatos } from '../../lib/useDatos';
import { Boton, Cargando, Fila, MensajeError, Pantalla, Pastilla, Texto, Vidrio } from '../../ui/componentes';
import { C } from '../../ui/tema';

const PASOS = ['enviada', 'kyc_ok', 'en_revision', 'aprobada', 'firmada', 'dispersada'] as const;
const AYUDA: Record<string, string> = {
  enviada: 'Recibimos tu solicitud.',
  kyc_ok: 'Confirmamos que eres tú.',
  en_revision: 'Revisamos tu historial y capacidad de pago.',
  aprobada: 'Tu crédito fue aprobado.',
  firmada: 'Firmaste tu contrato.',
  dispersada: 'Depositamos el dinero por SPEI.',
};

export default function Avance() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { datos: s, error, recargar } = useDatos(() => api.solicitud(String(id)));

  return (
    <Pantalla>
      <Fila>
        <Pressable accessibilityLabel="Regresar" onPress={() => router.canGoBack() ? router.back() : router.replace('/inicio')}><Texto style={{ fontSize: 26 }}>‹</Texto></Pressable>
        <Texto style={{ fontSize: 20, fontWeight: '700' }}>Tu solicitud</Texto>
        <View style={{ width: 16 }} />
      </Fila>
      {error ? <MensajeError mensaje={error} reintentar={recargar} /> : null}
      {!s ? <Cargando /> : (
        <>
          <Vidrio>
            <Fila>
              <Texto style={{ fontSize: 20, fontWeight: '700' }}>{pesos(s.monto, false)} a {s.plazo} meses</Texto>
              <Pastilla titulo={ESTATUS_SOLICITUD[s.estatus] ?? s.estatus} tono={s.estatus === 'rechazada' ? 'error' : s.estatus === 'dispersada' ? 'ok' : 'aviso'} />
            </Fila>
            <Texto tipo="sub">Folio {s.id}</Texto>
          </Vidrio>
          {s.estatus === 'rechazada' ? (
            <Vidrio>
              <Texto>Por ahora no pudimos aprobar tu solicitud. Puedes volver a intentarlo más adelante.</Texto>
            </Vidrio>
          ) : (
            <Vidrio>
              {PASOS.map((paso, i) => {
                const ev = s.timeline.find((e) => e.estatus === paso);
                const actual = PASOS.indexOf(s.estatus as (typeof PASOS)[number]);
                const hecho = !!ev || i <= actual;
                const siguiente = i === actual + 1;
                return (
                  <View key={paso} style={{ flexDirection: 'row', gap: 12, paddingVertical: 6 }}>
                    <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
                      backgroundColor: hecho ? C.ok : 'transparent', borderWidth: 1, borderColor: hecho ? C.ok : siguiente ? C.sol : C.borde }}>
                      <Texto style={{ fontSize: 12, color: hecho ? '#06281A' : siguiente ? C.sol : C.tenue, fontWeight: '700' }}>{hecho ? '✓' : String(i + 1)}</Texto>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Texto style={{ fontWeight: '700' }}>{ESTATUS_SOLICITUD[paso]}</Texto>
                      <Texto tipo="sub">{ev ? fecha(ev.fecha) : AYUDA[paso]}</Texto>
                    </View>
                  </View>
                );
              })}
            </Vidrio>
          )}
          <Boton titulo="Volver al inicio" tipo="secundario" onPress={() => router.replace('/inicio')} />
        </>
      )}
    </Pantalla>
  );
}
