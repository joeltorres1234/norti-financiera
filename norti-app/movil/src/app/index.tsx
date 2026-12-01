// Decide a dónde va el cliente al abrir la app.
import { Redirect } from 'expo-router';
import { Cargando, Fondo } from '../ui/componentes';
import { useSesion } from '../lib/sesion';

export default function Inicio() {
  const { cargando, token, cliente } = useSesion();
  if (cargando) return <Fondo><Cargando /></Fondo>;
  if (!token) return <Redirect href="/entrar" />;
  if (!cliente) return <Redirect href="/registro" />;
  return <Redirect href="/inicio" />;
}
