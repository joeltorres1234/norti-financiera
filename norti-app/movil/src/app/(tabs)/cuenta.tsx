// Cuenta: datos del cliente, recordatorios de pago, ayuda y cerrar sesión.
import { useState } from 'react';
import { router } from 'expo-router';
import { Switch, View } from 'react-native';
import { api } from '../../lib/api';
import { useSesion } from '../../lib/sesion';
import { Boton, Fila, Pantalla, Pastilla, Texto, Vidrio } from '../../ui/componentes';
import { C } from '../../ui/tema';

export default function Cuenta() {
  const { cliente, telefono, setCliente, salir } = useSesion();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!cliente) return null;
  const recordatorios = cliente.avisos?.recordatorios ?? true;

  async function cambiarAvisos(v: boolean) {
    setGuardando(true); setError(null);
    try { setCliente(await api.avisos(v)); } catch (e) { setError((e as Error).message); }
    finally { setGuardando(false); }
  }

  return (
    <Pantalla>
      <Texto tipo="titulo">Mi cuenta</Texto>
      <Vidrio>
        <Fila>
          <Texto style={{ fontWeight: '700', flexShrink: 1 }}>{cliente.nombre}</Texto>
          <Pastilla titulo={cliente.estatusKyc === 'aprobado' ? 'Verificada' : 'Por verificar'} tono={cliente.estatusKyc === 'aprobado' ? 'ok' : 'aviso'} />
        </Fila>
        <Fila><Texto tipo="sub">Celular</Texto><Texto>{telefono ? `${telefono.slice(0, 2)} •••• ${telefono.slice(6)}` : ''}</Texto></Fila>
        <Fila><Texto tipo="sub">Correo</Texto><Texto style={{ flexShrink: 1 }}>{cliente.email}</Texto></Fila>
      </Vidrio>
      <Vidrio>
        <Fila>
          <View style={{ flex: 1 }}>
            <Texto style={{ fontWeight: '700' }}>Recordatorios de pago</Texto>
            <Texto tipo="sub">Te avisamos unos días antes de cada fecha. Los avisos de atraso siempre se envían.</Texto>
          </View>
          <Switch value={recordatorios} onValueChange={cambiarAvisos} disabled={guardando} trackColor={{ true: C.sol, false: C.vidrio2 }} />
        </Fila>
        {error ? <Texto style={{ color: C.error }}>{error}</Texto> : null}
      </Vidrio>
      <Vidrio>
        <Texto style={{ fontWeight: '700' }}>¿Necesitas ayuda?</Texto>
        <Texto tipo="sub" >Unidad Especializada de Atención (UNE) de Norti: une@norti.mx (por confirmar).</Texto>
        <Texto tipo="sub">CONDUSEF: 55 5340 0999 · condusef.gob.mx</Texto>
      </Vidrio>
      <Boton titulo="Cerrar sesión" tipo="secundario" onPress={async () => { await salir(); router.replace('/entrar'); }} />
    </Pantalla>
  );
}
