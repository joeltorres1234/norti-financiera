// Barra deslizable para elegir un monto. Sin dependencias nativas: funciona en iOS, Android, web y Expo Go.
import { useMemo, useRef, useState } from 'react';
import { PanResponder, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { C } from './tema';

const PERILLA = 28;

type Props = {
  min: number; max: number; paso: number; valor: number;
  onCambio: (v: number) => void;
  etiqueta: string;
  /** Texto que lee el lector de pantalla, p. ej. "$20,000". */
  textoValor: string;
};

export function Deslizador({ min, max, paso, valor, onCambio, etiqueta, textoValor }: Props) {
  const [ancho, setAncho] = useState(0);
  const estado = useRef({ ancho: 0, min, max, paso, onCambio, ultimo: valor });
  estado.current = { ...estado.current, ancho, min, max, paso, onCambio };

  const desdeX = (x: number) => {
    const e = estado.current;
    const util = Math.max(1, e.ancho - PERILLA);
    const f = Math.min(1, Math.max(0, (x - PERILLA / 2) / util));
    const v = Math.round((e.min + f * (e.max - e.min)) / e.paso) * e.paso;
    const acotado = Math.min(e.max, Math.max(e.min, v));
    if (acotado !== e.ultimo) { e.ultimo = acotado; e.onCambio(acotado); }
  };

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (ev: GestureResponderEvent) => desdeX(ev.nativeEvent.locationX),
    onPanResponderMove: (ev: GestureResponderEvent) => desdeX(ev.nativeEvent.locationX),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  estado.current.ultimo = valor;
  const f = (valor - min) / (max - min);
  const x = f * Math.max(0, ancho - PERILLA);

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setAncho(e.nativeEvent.layout.width)}
      style={{ height: 44, justifyContent: 'center' }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={etiqueta}
      accessibilityValue={{ min, max, now: valor, text: textoValor }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const d = e.nativeEvent.actionName === 'increment' ? paso : -paso;
        onCambio(Math.min(max, Math.max(min, valor + d)));
      }}
      {...pan.panHandlers}
    >
      {/* Riel y parte llena; pointerEvents none para que locationX sea siempre relativo al contenedor. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: PERILLA / 2, right: PERILLA / 2, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.16)' }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: PERILLA / 2, width: x, height: 8, borderRadius: 4, backgroundColor: C.sol }} />
      <View pointerEvents="none" style={{
        position: 'absolute', left: x, width: PERILLA, height: PERILLA, borderRadius: PERILLA / 2,
        backgroundColor: '#FFFFFF', borderWidth: 4, borderColor: C.sol,
        shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4,
      }} />
    </View>
  );
}
