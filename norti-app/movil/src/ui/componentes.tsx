// Piezas visuales compartidas: fondo, vidrio, textos, botones, chips y campos.
import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, ESP, R } from './tema';

/** Fondo de atardecer regio detrás de todas las pantallas. */
export function Fondo({ children }: { children: ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.noche }}>
      <LinearGradient colors={[C.azul, C.noche]} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(242,154,59,0.75)', 'rgba(242,154,59,0)']} start={{ x: 1, y: 0 }} end={{ x: 0.3, y: 0.45 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(31,138,138,0.45)', 'rgba(31,138,138,0)']} start={{ x: 0, y: 0.45 }} end={{ x: 0.75, y: 0.6 }} style={StyleSheet.absoluteFill} />
      {children}
    </View>
  );
}

/** Pantalla con fondo, área segura y scroll. */
export function Pantalla({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  return (
    <Fondo>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        {scroll ? (
          <ScrollView contentContainerStyle={s.contenido} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        ) : (
          <View style={[s.contenido, { flex: 1 }]}>{children}</View>
        )}
      </SafeAreaView>
    </Fondo>
  );
}

/** Panel de vidrio esmerilado. */
export function Vidrio({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.vidrio, style]}>
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={{ padding: ESP.bloque, gap: 8 }}>{children}</View>
    </View>
  );
}

type TextoProps = { children: ReactNode; style?: StyleProp<TextStyle>; selectable?: boolean; tipo?: 'titulo' | 'grande' | 'normal' | 'sub' | 'etiqueta' | 'legal' };
export function Texto({ children, style, selectable, tipo = 'normal' }: TextoProps) {
  return <RNText selectable={selectable} style={[s.texto, s[tipo], style]}>{children}</RNText>;
}

export function Fila({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }, style]}>{children}</View>;
}

export function Boton({ titulo, onPress, tipo = 'principal', deshabilitado, cargando }: {
  titulo: string; onPress: () => void; tipo?: 'principal' | 'secundario'; deshabilitado?: boolean; cargando?: boolean;
}) {
  const off = deshabilitado || cargando;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [s.boton, tipo === 'principal' ? s.btnPrincipal : s.btnSecundario, off && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}
    >
      {cargando
        ? <ActivityIndicator color={tipo === 'principal' ? C.solTexto : C.texto} />
        : <RNText style={[s.btnTexto, { color: tipo === 'principal' ? C.solTexto : C.texto }]}>{titulo}</RNText>}
    </Pressable>
  );
}

export function Chip({ titulo, activo, onPress }: { titulo: string; activo: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: activo }} onPress={onPress}
      style={[s.chip, activo && { backgroundColor: C.texto, borderColor: C.texto }]}>
      <RNText style={{ color: activo ? C.noche : C.texto, fontWeight: '600', fontSize: 14 }}>{titulo}</RNText>
    </Pressable>
  );
}

export function Pastilla({ titulo, tono = 'ok' }: { titulo: string; tono?: 'ok' | 'aviso' | 'error' | 'tenue' }) {
  const color = { ok: C.ok, aviso: C.aviso, error: C.error, tenue: C.tenue }[tono];
  return <RNText style={[s.pastilla, { color, borderColor: color }]}>{titulo}</RNText>;
}

export function Campo({ etiqueta, error, ...props }: TextInputProps & { etiqueta: string; error?: string | null }) {
  return (
    <View style={{ gap: 4 }}>
      <Texto tipo="etiqueta">{etiqueta}</Texto>
      <TextInput placeholderTextColor="rgba(232,242,246,0.4)" {...props}
        style={[s.campo, error ? { borderColor: C.error } : null, props.style]} />
      {error ? <Texto style={{ color: C.error, fontSize: 12 }}>{error}</Texto> : null}
    </View>
  );
}

export function Cargando() {
  return <View style={{ padding: 32, alignItems: 'center' }}><ActivityIndicator color={C.sol} /></View>;
}

export function MensajeError({ mensaje, reintentar }: { mensaje: string; reintentar?: () => void }) {
  return (
    <Vidrio>
      <Texto style={{ color: C.error }}>{mensaje}</Texto>
      {reintentar ? <Boton titulo="Reintentar" tipo="secundario" onPress={reintentar} /> : null}
    </Vidrio>
  );
}

const s = StyleSheet.create({
  // En pantallas anchas (web en computadora) la app no se estira: queda en una columna como en el teléfono.
  contenido: { padding: ESP.pantalla, paddingBottom: 32, gap: ESP.bloque, width: '100%', maxWidth: 520, alignSelf: 'center' },
  vidrio: { borderRadius: R.tarjeta, borderWidth: 1, borderColor: C.borde, backgroundColor: C.vidrio, overflow: 'hidden' },
  texto: { color: C.texto, fontSize: 15, lineHeight: 21 },
  titulo: { fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.3 },
  grande: { fontSize: 32, lineHeight: 38, fontWeight: '800', fontVariant: ['tabular-nums'] },
  normal: {},
  sub: { fontSize: 13, lineHeight: 18, color: C.tenue },
  etiqueta: { fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: C.tenue, fontWeight: '600' },
  legal: { fontSize: 11, lineHeight: 16, color: C.tenue },
  boton: { borderRadius: R.boton, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
  btnPrincipal: { backgroundColor: C.sol },
  btnSecundario: { backgroundColor: C.vidrio, borderWidth: 1, borderColor: C.borde },
  btnTexto: { fontSize: 16, fontWeight: '700' },
  chip: { borderWidth: 1, borderColor: C.borde, backgroundColor: C.vidrio, borderRadius: R.chip, paddingVertical: 8, paddingHorizontal: 14 },
  pastilla: { fontSize: 11, fontWeight: '700', borderWidth: 1, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 9, overflow: 'hidden' },
  campo: { borderWidth: 1, borderColor: C.borde, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12, color: C.texto, fontSize: 17 },
});
