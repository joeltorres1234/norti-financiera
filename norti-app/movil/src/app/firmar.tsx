// Revisar y aceptar: muestra los documentos generados por la API con la simulación elegida
// y envía la solicitud con aceptaDocumentos. La API guarda la fecha y el SHA-256 de lo que se mostró.
import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { api } from '../lib/api';
import { pesos } from '../lib/formato';
import { useSesion } from '../lib/sesion';
import { Documento } from '../ui/Documento';
import { Boton, Cargando, Fila, MensajeError, Pantalla, Texto } from '../ui/componentes';
import { C } from '../ui/tema';

export default function Firmar() {
  const p = useLocalSearchParams<{ productoId: string; monto: string; plazo: string }>();
  const { cliente } = useSesion();
  const datos = { productoId: String(p.productoId), monto: Number(p.monto), plazo: Number(p.plazo) };
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acepto, setAcepto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  // Una llave por intento de envío: si se repite la llamada (red lenta), la API no duplica la solicitud.
  const [llave] = useState(() => Crypto.randomUUID());

  useEffect(() => {
    api.documentos(datos).then(setHtml).catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.productoId, p.monto, p.plazo]);

  async function enviar() {
    if (!cliente) return;
    setEnviando(true); setError(null);
    try {
      const s = await api.solicitar({ clienteId: cliente.id, ...datos }, llave);
      router.replace(`/solicitud/${s.id}`);
    } catch (e) { setError((e as Error).message); }
    finally { setEnviando(false); }
  }

  return (
    <Pantalla scroll={false}>
      <Fila>
        <Pressable accessibilityLabel="Regresar" onPress={() => router.back()}><Texto style={{ fontSize: 26 }}>‹</Texto></Pressable>
        <Texto style={{ fontSize: 20, fontWeight: '700' }}>Revisa tus documentos</Texto>
        <View style={{ width: 16 }} />
      </Fila>
      <Texto tipo="sub">{pesos(datos.monto, false)} a {datos.plazo} meses. Lee la carátula, la tabla de pagos, el contrato y el pagaré.</Texto>
      <View style={{ flex: 1, borderRadius: 14, overflow: 'hidden' }}>
        {html ? <Documento html={html} /> : error ? null : <Cargando />}
      </View>
      {error ? <MensajeError mensaje={error} /> : null}
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: acepto }} onPress={() => setAcepto(!acepto)}
        style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: acepto ? C.sol : C.borde,
          backgroundColor: acepto ? C.sol : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
          {acepto ? <Texto style={{ color: C.solTexto, fontSize: 14, lineHeight: 16 }}>✓</Texto> : null}
        </View>
        <Texto style={{ flex: 1, fontSize: 14 }}>Leí la carátula, la tabla de pagos, el contrato y el pagaré, y autorizo a Norti a consultar mi historial en Buró de Crédito.</Texto>
      </Pressable>
      <Boton titulo="Aceptar y enviar solicitud" onPress={enviar} deshabilitado={!acepto || !html} cargando={enviando} />
    </Pantalla>
  );
}
