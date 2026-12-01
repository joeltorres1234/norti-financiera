// Pagar: genera la referencia SPEI (CLABE) u OXXO para el pago del mes o para liquidar.
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../lib/api';
import { fecha, pesos } from '../../lib/formato';
import type { MetodoPago } from '../../lib/tipos-app';
import { useDatos } from '../../lib/useDatos';
import { Boton, Cargando, Chip, Fila, MensajeError, Pantalla, Texto, Vidrio } from '../../ui/componentes';

type Ref = { referencia: string; montoSugerido: number; vigencia: string };

export default function Pagar() {
  const { datos: prestamos, error, recargar } = useDatos(api.prestamos);
  const activo = prestamos?.find((p) => p.estatus !== 'liquidado');
  const [concepto, setConcepto] = useState<'cuota' | 'liquidacion'>('cuota');
  const [refs, setRefs] = useState<Partial<Record<MetodoPago, Ref>>>({});
  const [errRef, setErrRef] = useState<string | null>(null);
  const [pidiendo, setPidiendo] = useState<MetodoPago | null>(null);

  async function pedir(metodo: 'spei' | 'oxxo') {
    if (!activo) return;
    setPidiendo(metodo); setErrRef(null);
    try { const r = await api.referencia(activo.id, metodo, concepto); setRefs((x) => ({ ...x, [metodo]: r })); }
    catch (e) { setErrRef((e as Error).message); }
    finally { setPidiendo(null); }
  }

  if (error) return <Pantalla><MensajeError mensaje={error} reintentar={recargar} /></Pantalla>;
  if (!prestamos) return <Pantalla><Cargando /></Pantalla>;
  if (!activo) return (
    <Pantalla>
      <Texto tipo="titulo">Pagar</Texto>
      <Vidrio><Texto>No tienes pagos pendientes.</Texto></Vidrio>
    </Pantalla>
  );

  const monto = concepto === 'cuota' ? (activo.saldoExigible || activo.proximoPago?.monto || 0) : activo.montoLiquidacion;
  const cambiar = (c: 'cuota' | 'liquidacion') => { setConcepto(c); setRefs({}); };

  return (
    <Pantalla>
      <Texto tipo="titulo">Pagar</Texto>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip titulo="Pago del mes" activo={concepto === 'cuota'} onPress={() => cambiar('cuota')} />
        <Chip titulo="Liquidar" activo={concepto === 'liquidacion'} onPress={() => cambiar('liquidacion')} />
      </View>
      <Vidrio>
        <Texto tipo="sub">Vas a pagar</Texto>
        <Texto tipo="grande">{pesos(monto)}</Texto>
        {concepto === 'cuota' && activo.proximoPago ? <Texto tipo="sub">Fecha límite: {fecha(activo.proximoPago.fecha)}</Texto> : null}
        {concepto === 'liquidacion' ? <Texto tipo="sub">Sin comisión por pago anticipado.</Texto> : null}
      </Vidrio>
      {errRef ? <MensajeError mensaje={errRef} /> : null}
      {(['spei', 'oxxo'] as const).map((m) => (
        <Vidrio key={m}>
          <Texto style={{ fontWeight: '700' }}>{m === 'spei' ? 'Transferencia SPEI' : 'Efectivo en OXXO'}</Texto>
          <Texto tipo="sub">{m === 'spei' ? 'Desde la app de tu banco, a tu CLABE Norti.' : 'Muestra la referencia en la caja.'}</Texto>
          {refs[m] ? (
            <>
              <Texto selectable style={{ fontSize: 20, fontWeight: '700', letterSpacing: 1, fontVariant: ['tabular-nums'] }}>
                {refs[m]!.referencia.replace(/(\d{4})(?=\d)/g, '$1 ')}
              </Texto>
              <Fila><Texto tipo="sub">Monto sugerido {pesos(refs[m]!.montoSugerido)}</Texto><Texto tipo="sub">Vence {fecha(refs[m]!.vigencia)}</Texto></Fila>
              <Texto tipo="legal">Mantén presionado el número para copiarlo.</Texto>
            </>
          ) : (
            <Boton titulo={m === 'spei' ? 'Ver mi CLABE' : 'Generar referencia'} tipo="secundario" onPress={() => pedir(m)} cargando={pidiendo === m} />
          )}
        </Vidrio>
      ))}
    </Pantalla>
  );
}
