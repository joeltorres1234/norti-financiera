// Entrar con el celular: pide un código por SMS y lo verifica.
import { useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { api } from '../lib/api';
import { limpiarTelefono } from '../lib/formato';
import { useSesion } from '../lib/sesion';
import { Boton, Campo, Pantalla, Texto, Vidrio } from '../ui/componentes';
import { C } from '../ui/tema';

export default function Entrar() {
  const { entrar } = useSesion();
  const [telefono, setTelefono] = useState('');
  const [codigo, setCodigo] = useState('');
  const [paso, setPaso] = useState<'telefono' | 'codigo'>('telefono');
  const [codigoDev, setCodigoDev] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const tel = limpiarTelefono(telefono);

  async function pedirCodigo() {
    if (tel.length !== 10) { setError('Escribe tu celular a 10 dígitos.'); return; }
    setEnviando(true); setError(null);
    try {
      const r = await api.pedirCodigo(tel);
      setCodigoDev(r.codigoDev ?? null); setPaso('codigo');
    } catch (e) { setError((e as Error).message); }
    finally { setEnviando(false); }
  }

  async function verificar() {
    if (!/^\d{6}$/.test(codigo)) { setError('El código tiene 6 dígitos.'); return; }
    setEnviando(true); setError(null);
    try {
      const r = await api.verificar(tel, codigo);
      await entrar(r.token, tel, r.cliente);
      router.replace(r.cliente ? '/inicio' : '/registro');
    } catch (e) { setError((e as Error).message); }
    finally { setEnviando(false); }
  }

  return (
    <Pantalla>
      <View style={{ height: 40 }} />
      <Texto tipo="titulo" style={{ fontSize: 40, lineHeight: 44 }}>norti<Texto style={{ color: C.sol, fontSize: 40 }}>.</Texto></Texto>
      <Texto tipo="sub">Tu préstamo sin vueltas.</Texto>
      <Vidrio>
        {paso === 'telefono' ? (
          <>
            <Campo etiqueta="Tu celular" value={telefono} onChangeText={setTelefono} keyboardType="phone-pad"
              placeholder="81 1234 5678" autoComplete="tel" textContentType="telephoneNumber" error={error} maxLength={16} />
            <Boton titulo="Enviar código" onPress={pedirCodigo} cargando={enviando} />
            <Texto tipo="legal">Te mandamos un código por SMS para confirmar que el número es tuyo.</Texto>
            {__DEV__ ? (
              <Boton titulo="Probar con la cliente de ejemplo" tipo="secundario" onPress={() => setTelefono('8100002290')} />
            ) : null}
          </>
        ) : (
          <>
            <Texto>Escribe el código que enviamos al {tel.slice(0, 2)} •••• {tel.slice(6)}.</Texto>
            <Campo etiqueta="Código" value={codigo} onChangeText={(v) => setCodigo(v.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad" placeholder="000000" autoComplete="one-time-code" textContentType="oneTimeCode" error={error} />
            {codigoDev ? <Texto tipo="legal">Modo de prueba: tu código es {codigoDev}.</Texto> : null}
            <Boton titulo="Entrar" onPress={verificar} cargando={enviando} />
            <Boton titulo="Cambiar número" tipo="secundario" onPress={() => { setPaso('telefono'); setCodigo(''); setError(null); }} />
          </>
        )}
      </Vidrio>
    </Pantalla>
  );
}
