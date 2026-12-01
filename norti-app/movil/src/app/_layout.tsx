import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SesionProvider } from '../lib/sesion';
import { C } from '../ui/tema';

export default function Raiz() {
  return (
    <SafeAreaProvider>
      <SesionProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.noche } }}>
          <Stack.Screen name="firmar" options={{ presentation: 'card' }} />
        </Stack>
      </SesionProvider>
    </SafeAreaProvider>
  );
}
