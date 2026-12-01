import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { Text, type ColorValue } from 'react-native';
import { useSesion } from '../../lib/sesion';
import { C } from '../../ui/tema';

const icono = (glifo: string) => ({ color }: { color: ColorValue }) =>
  <Text style={{ color, fontSize: 18 }} accessibilityElementsHidden>{glifo}</Text>;

export default function Pestanas() {
  const { cargando, token, cliente } = useSesion();
  if (!cargando && !token) return <Redirect href="/entrar" />;
  if (!cargando && !cliente) return <Redirect href="/registro" />;
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: C.texto,
      tabBarInactiveTintColor: C.tenue,
      tabBarStyle: { backgroundColor: 'rgba(7,26,36,0.96)', borderTopColor: C.linea },
      tabBarLabelStyle: { fontWeight: '600' },
      sceneStyle: { backgroundColor: C.noche },
    }}>
      <Tabs.Screen name="inicio" options={{ title: 'Inicio', tabBarIcon: icono('⌂') }} />
      <Tabs.Screen name="solicitar" options={{ title: 'Solicitar', tabBarIcon: icono('＋') }} />
      <Tabs.Screen name="pagar" options={{ title: 'Pagar', tabBarIcon: icono('$') }} />
      <Tabs.Screen name="historial" options={{ title: 'Historial', tabBarIcon: icono('↺') }} />
      <Tabs.Screen name="cuenta" options={{ title: 'Cuenta', tabBarIcon: icono('◉') }} />
    </Tabs>
  );
}
