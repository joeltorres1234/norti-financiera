// Sesión del cliente: token en el almacenamiento seguro del teléfono y datos del cliente.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { api, usarToken, ErrorApi } from './api';
import type { Cliente } from './tipos-app';

const LLAVE = 'norti.token';

// SecureStore no existe en web; ahí la sesión vive solo en memoria (la web es para pruebas).
const guardar = (v: string | null) => {
  if (Platform.OS === 'web') return Promise.resolve();
  return v ? SecureStore.setItemAsync(LLAVE, v) : SecureStore.deleteItemAsync(LLAVE);
};
const leer = () => (Platform.OS === 'web' ? Promise.resolve(null) : SecureStore.getItemAsync(LLAVE));

type Estado = {
  cargando: boolean;
  token: string | null;
  telefono: string | null;
  cliente: Cliente | null;
  entrar: (token: string, telefono: string, cliente: Cliente | null) => Promise<void>;
  salir: () => Promise<void>;
  setCliente: (c: Cliente) => void;
  recargar: () => Promise<void>;
};

const Ctx = createContext<Estado | null>(null);

export function SesionProvider({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [telefono, setTelefono] = useState<string | null>(null);
  const [cliente, setCliente] = useState<Cliente | null>(null);

  const salir = useCallback(async () => {
    usarToken(null); setToken(null); setTelefono(null); setCliente(null);
    await guardar(null);
  }, []);

  const recargar = useCallback(async () => {
    try {
      const yo = await api.yo();
      setTelefono(yo.telefono); setCliente(yo.cliente);
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 401) await salir();
    }
  }, [salir]);

  useEffect(() => {
    (async () => {
      const t = await leer();
      if (t) { usarToken(t); setToken(t); await recargar(); }
      setCargando(false);
    })();
  }, [recargar]);

  const entrar = useCallback(async (t: string, tel: string, c: Cliente | null) => {
    usarToken(t); setToken(t); setTelefono(tel); setCliente(c);
    await guardar(t);
  }, []);

  const valor = useMemo(() => ({ cargando, token, telefono, cliente, entrar, salir, setCliente, recargar }),
    [cargando, token, telefono, cliente, entrar, salir, recargar]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useSesion(): Estado {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSesion fuera de SesionProvider');
  return v;
}
