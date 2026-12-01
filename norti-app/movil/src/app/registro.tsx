// Alta del cliente: nombre, CURP, correo e ingreso mensual. El teléfono sale de la sesión.
import { useState } from 'react';
import { router } from 'expo-router';
import { api } from '../lib/api';
import { useSesion } from '../lib/sesion';
import { Boton, Campo, Pantalla, Texto, Vidrio } from '../ui/componentes';

export default function Registro() {
  const { setCliente, salir } = useSesion();
  const [nombre, setNombre] = useState('');
  const [curp, setCurp] = useState('');
  const [email, setEmail] = useState('');
  const [ingreso, setIngreso] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function guardar() {
    const e: Record<string, string> = {};
    const ing = Math.round(Number(ingreso.replace(/[^\d.]/g, '')) * 100);
    if (nombre.trim().split(/\s+/).length < 2) e.nombre = 'Escribe tu nombre y apellidos.';
    if (!/^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z\d]\d$/.test(curp)) e.curp = 'Revisa tu CURP: son 18 caracteres.';
    if (!/^\S+@\S+\.\S+$/.test(email)) e.email = 'Escribe un correo válido.';
    if (!(ing > 0)) e.ingreso = 'Escribe cuánto ganas al mes.';
    setErrores(e); setGeneral(null);
    if (Object.keys(e).length) return;
    setEnviando(true);
    try {
      const v = await api.validarCurp(curp);
      if (!v.ok) { setErrores({ curp: v.error }); return; }
      const c = await api.registrar({ nombre: nombre.trim(), curp, email: email.trim(), ingresoMensual: ing });
      setCliente(c);
      router.replace('/inicio');
    } catch (err) { setGeneral((err as Error).message); }
    finally { setEnviando(false); }
  }

  return (
    <Pantalla>
      <Texto tipo="titulo">Cuéntanos de ti</Texto>
      <Texto tipo="sub">Lo usamos para revisar tu solicitud. Tus datos están protegidos por nuestro aviso de privacidad.</Texto>
      <Vidrio>
        <Campo etiqueta="Nombre completo" value={nombre} onChangeText={setNombre} placeholder="Como aparece en tu INE"
          autoComplete="name" error={errores.nombre} />
        <Campo etiqueta="CURP" value={curp} onChangeText={(v) => setCurp(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 18))}
          autoCapitalize="characters" placeholder="18 caracteres" error={errores.curp} />
        <Campo etiqueta="Correo" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"
          autoComplete="email" placeholder="tu@correo.com" error={errores.email} />
        <Campo etiqueta="Ingreso mensual (pesos)" value={ingreso} onChangeText={setIngreso} keyboardType="decimal-pad"
          placeholder="15,000" error={errores.ingreso} />
        {general ? <Texto style={{ color: '#FF9C8A' }}>{general}</Texto> : null}
        <Boton titulo="Continuar" onPress={guardar} cargando={enviando} />
      </Vidrio>
      <Boton titulo="Usar otro número" tipo="secundario" onPress={async () => { await salir(); router.replace('/entrar'); }} />
    </Pantalla>
  );
}
