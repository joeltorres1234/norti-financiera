// Carga datos de la API y los vuelve a pedir cada vez que la pantalla toma el foco.
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

export function useDatos<T>(cargar: () => Promise<T>) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const fn = useRef(cargar);
  fn.current = cargar;

  const recargar = useCallback(async () => {
    setCargando(true); setError(null);
    try { setDatos(await fn.current()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Algo salió mal.'); }
    finally { setCargando(false); }
  }, []);

  useFocusEffect(useCallback(() => { recargar(); }, [recargar]));
  return { datos, error, cargando, recargar };
}
