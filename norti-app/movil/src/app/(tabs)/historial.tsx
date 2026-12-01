// Historial: préstamos (vigentes y liquidados) con sus pagos, y folios de aclaraciones.
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../../lib/api';
import { ESTATUS_SOLICITUD, fecha, pesos } from '../../lib/formato';
import type { Pago, Prestamo } from '../../lib/tipos-app';
import { useDatos } from '../../lib/useDatos';
import { Cargando, Chip, Fila, MensajeError, Pantalla, Pastilla, Texto, Vidrio } from '../../ui/componentes';
import { C } from '../../ui/tema';

const METODO: Record<string, string> = { spei: 'SPEI', oxxo: 'OXXO', domiciliacion: 'Domiciliación' };

function TarjetaPrestamo({ p }: { p: Prestamo }) {
  const [abierto, setAbierto] = useState(false);
  const [pagos, setPagos] = useState<Pago[] | null>(null);
  const abrir = async () => {
    setAbierto(!abierto);
    if (!pagos) { try { setPagos(await api.pagos(p.id)); } catch { setPagos([]); } }
  };
  const tono = p.estatus === 'liquidado' ? 'ok' : p.estatus === 'vencido' ? 'error' : 'aviso';
  return (
    <Vidrio>
      <Pressable onPress={abrir} accessibilityRole="button" accessibilityState={{ expanded: abierto }}>
        <Fila>
          <View>
            <Texto style={{ fontSize: 17, fontWeight: '700' }}>{pesos(p.monto, false)} · {p.plazo} meses</Texto>
            <Texto tipo="sub">Desde {fecha(p.fechaDispersion)}</Texto>
          </View>
          <Pastilla titulo={p.estatus === 'liquidado' ? 'Liquidado' : p.estatus === 'vencido' ? 'Vencido' : 'Vigente'} tono={tono} />
        </Fila>
      </Pressable>
      {abierto ? (
        <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.linea, paddingTop: 8 }}>
          <Fila><Texto tipo="sub">Saldo</Texto><Texto>{pesos(p.saldoInsoluto)}</Texto></Fila>
          <Fila><Texto tipo="sub">Depositado</Texto><Texto>{pesos(p.montoDispersado)}</Texto></Fila>
          <Texto tipo="etiqueta" style={{ marginTop: 6 }}>Pagos</Texto>
          {!pagos ? <Cargando /> : pagos.length === 0 ? <Texto tipo="sub">Aún no hay pagos.</Texto> : pagos.map((g) => (
            <Fila key={g.id}>
              <Texto tipo="sub">{fecha(g.fecha)} · {METODO[g.metodo] ?? g.metodo}</Texto>
              <Texto>{pesos(g.monto)}</Texto>
            </Fila>
          ))}
        </View>
      ) : null}
    </Vidrio>
  );
}

export default function Historial() {
  const [vista, setVista] = useState<'prestamos' | 'solicitudes' | 'aclaraciones'>('prestamos');
  const { datos, error, recargar } = useDatos(async () => {
    const [prestamos, solicitudes, aclaraciones] = await Promise.all([api.prestamos(), api.solicitudes(), api.aclaraciones()]);
    return { prestamos, solicitudes, aclaraciones };
  });

  return (
    <Pantalla>
      <Texto tipo="titulo">Historial</Texto>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip titulo="Préstamos" activo={vista === 'prestamos'} onPress={() => setVista('prestamos')} />
        <Chip titulo="Solicitudes" activo={vista === 'solicitudes'} onPress={() => setVista('solicitudes')} />
        <Chip titulo="Aclaraciones" activo={vista === 'aclaraciones'} onPress={() => setVista('aclaraciones')} />
      </View>
      {error ? <MensajeError mensaje={error} reintentar={recargar} /> : null}
      {!datos ? <Cargando /> : null}

      {datos && vista === 'prestamos' ? (
        datos.prestamos.length ? datos.prestamos.map((p) => <TarjetaPrestamo key={p.id} p={p} />)
          : <Vidrio><Texto tipo="sub">Todavía no tienes préstamos.</Texto></Vidrio>
      ) : null}

      {datos && vista === 'solicitudes' ? (
        datos.solicitudes.length ? datos.solicitudes.map((s) => (
          <Vidrio key={s.id}>
            <Fila>
              <View>
                <Texto style={{ fontWeight: '700' }}>{pesos(s.monto, false)} · {s.plazo} meses</Texto>
                <Texto tipo="sub">{s.timeline[0] ? fecha(s.timeline[0].fecha) : s.id}</Texto>
              </View>
              <Pastilla titulo={ESTATUS_SOLICITUD[s.estatus] ?? s.estatus} tono={s.estatus === 'rechazada' ? 'error' : 'tenue'} />
            </Fila>
          </Vidrio>
        )) : <Vidrio><Texto tipo="sub">Todavía no tienes solicitudes.</Texto></Vidrio>
      ) : null}

      {datos && vista === 'aclaraciones' ? (
        datos.aclaraciones.length ? datos.aclaraciones.map((a) => (
          <Vidrio key={a.id}>
            <Fila>
              <Texto style={{ fontWeight: '700' }}>{a.folio}</Texto>
              <Pastilla titulo={a.estatus === 'respondida' ? 'Respondida' : a.estatus === 'en_atencion' ? 'En atención' : 'Recibida'}
                tono={a.estatus === 'respondida' ? 'ok' : 'aviso'} />
            </Fila>
            <Texto tipo="sub">{a.motivoTexto} · respuesta a más tardar el {fecha(a.fechaLimite)}</Texto>
            {a.respuesta ? <Texto>{a.respuesta}</Texto> : null}
          </Vidrio>
        )) : <Vidrio><Texto tipo="sub">No tienes aclaraciones. Si no reconoces un cargo o un pago no se aplicó, escríbenos desde Cuenta.</Texto></Vidrio>
      ) : null}
    </Pantalla>
  );
}
