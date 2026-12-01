// Simulador: monto y plazo, calculados por la API (pago, CAT, tabla). Lleva a revisar y firmar.
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { api } from '../../lib/api';
import { fecha, pesos, porcentaje } from '../../lib/formato';
import type { Producto, Simulacion } from '../../lib/tipos-app';
import { useDatos } from '../../lib/useDatos';
import { Boton, Cargando, Chip, Fila, Fondo, MensajeError, Pantalla, Texto, Vidrio } from '../../ui/componentes';
import { Deslizador } from '../../ui/Deslizador';
import { C } from '../../ui/tema';

const PASO = 500_00;

export default function Solicitar() {
  const { datos: productos, error, recargar } = useDatos(api.productos);
  const producto: Producto | undefined = productos?.[0];
  const [monto, setMonto] = useState(20_000_00);
  const [plazo, setPlazo] = useState(12);
  const [sim, setSim] = useState<Simulacion | null>(null);
  const [errSim, setErrSim] = useState<string | null>(null);
  const [plan, setPlan] = useState(false);

  useEffect(() => {
    if (!producto) return;
    let vivo = true;
    const t = setTimeout(async () => {
      try { const s = await api.simular({ productoId: producto.id, monto, plazo }); if (vivo) { setSim(s); setErrSim(null); } }
      catch (e) { if (vivo) setErrSim((e as Error).message); }
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [producto, monto, plazo]);

  if (error) return <Pantalla><MensajeError mensaje={error} reintentar={recargar} /></Pantalla>;
  if (!producto) return <Pantalla><Cargando /></Pantalla>;

  const plazos = producto.plazos.mensual;

  return (
    <Pantalla>
      <Texto tipo="titulo">¿Cuánto necesitas?</Texto>
      <Vidrio>
        <Texto tipo="etiqueta">Monto</Texto>
        <Texto tipo="grande" style={{ textAlign: 'center', fontSize: 40, lineHeight: 46 }}>{pesos(monto, false)}</Texto>
        <Deslizador min={producto.montoMin} max={producto.montoMax} paso={PASO} valor={monto} onCambio={setMonto}
          etiqueta="Monto del préstamo" textoValor={pesos(monto, false)} />
        <Fila><Texto tipo="sub">{pesos(producto.montoMin, false)}</Texto><Texto tipo="sub">{pesos(producto.montoMax, false)}</Texto></Fila>
      </Vidrio>

      <Texto tipo="etiqueta">Plazo en meses</Texto>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {plazos.map((p) => <Chip key={p} titulo={`${p}`} activo={p === plazo} onPress={() => setPlazo(p)} />)}
      </View>

      {errSim ? <MensajeError mensaje={errSim} /> : null}
      {sim ? (
        <>
          <Vidrio>
            <Fila><Texto>Pago mensual</Texto><Texto style={{ fontSize: 20, fontWeight: '700' }}>{pesos(sim.pago)}</Texto></Fila>
            <Fila><Texto tipo="sub">Comisión por apertura</Texto><Texto tipo="sub">{pesos(sim.comisionApertura)}</Texto></Fila>
            <Fila><Texto tipo="sub">Recibes en tu cuenta</Texto><Texto tipo="sub">{pesos(sim.montoDispersado)}</Texto></Fila>
            <Fila><Texto tipo="sub">Total a pagar</Texto><Texto tipo="sub">{pesos(sim.totalAPagar)}</Texto></Fila>
            <Pressable onPress={() => setPlan(true)} accessibilityRole="button">
              <Fila style={{ paddingTop: 8, borderTopWidth: 1, borderTopColor: C.linea }}>
                <Texto>Plan de pago</Texto><Texto style={{ color: C.sol, fontWeight: '700' }}>Ver fechas ›</Texto>
              </Fila>
            </Pressable>
          </Vidrio>
          <Texto tipo="legal">
            CAT promedio {porcentaje(sim.cat)} sin IVA. Para fines informativos y de comparación. Tasa de interés fija anual {porcentaje(sim.tasaAnual)} sin IVA.
            Cálculo con los datos que elegiste; sujeto a aprobación.
          </Texto>
          <Boton titulo="Siguiente: revisar y firmar"
            onPress={() => router.push({ pathname: '/firmar', params: { productoId: producto.id, monto: String(monto), plazo: String(plazo) } })} />
        </>
      ) : <Cargando />}

      <Modal visible={plan} animationType="slide" transparent onRequestClose={() => setPlan(false)}>
        <Fondo>
          <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 56, gap: 10 }}>
            <Fila>
              <Texto tipo="titulo">Plan de pago</Texto>
              <Pressable accessibilityLabel="Cerrar" onPress={() => setPlan(false)}><Texto style={{ fontSize: 22 }}>✕</Texto></Pressable>
            </Fila>
            {sim?.tabla.map((r) => (
              <Vidrio key={r.numero}>
                <Fila>
                  <View>
                    <Texto tipo="sub">Pago {r.numero} · vence el {fecha(r.fecha)}</Texto>
                    <Texto tipo="legal">Capital {pesos(r.capital)} · interés {pesos(r.interes)} · IVA {pesos(r.iva)}</Texto>
                  </View>
                  <Texto style={{ fontWeight: '700' }}>{pesos(r.total)}</Texto>
                </Fila>
              </Vidrio>
            ))}
          </ScrollView>
        </Fondo>
      </Modal>
    </Pantalla>
  );
}
