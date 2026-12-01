// Almacenamiento de Norti. Dos implementaciones con la misma interfaz:
//  - memoria (por defecto, pruebas): Map por tabla.
//  - SQLite (NORTI_DB=ruta/archivo.db): node:sqlite, sin dependencias; los datos sobreviven reinicios.
// Paso siguiente: implementación PostgreSQL sobre db/schema.sql con esta misma interfaz.
// Regla: lo que regresa get() es una copia; quien lo modifique debe llamar set() para guardarlo.

export interface Tabla<T> {
  get(id: string): T | undefined;
  set(id: string, valor: T): void;
  values(): T[];
}

export interface Store {
  tabla<T>(nombre: string): Tabla<T>;
  /** Ejecuta fn de forma atómica (todo o nada). */
  transaccion<R>(fn: () => R): R;
  cerrar(): void;
}

const copia = <T>(x: T): T => structuredClone(x);

export function storeMemoria(): Store {
  const tablas = new Map<string, Map<string, unknown>>();
  return {
    tabla<T>(nombre: string): Tabla<T> {
      if (!tablas.has(nombre)) tablas.set(nombre, new Map());
      const m = tablas.get(nombre)! as Map<string, T>;
      return { get: id => (m.has(id) ? copia(m.get(id)!) : undefined), set: (id, v) => void m.set(id, copia(v)), values: () => [...m.values()].map(copia) };
    },
    transaccion<R>(fn: () => R): R {
      // Respaldo para poder deshacer si fn falla, igual que un ROLLBACK.
      const antes = new Map([...tablas].map(([k, v]) => [k, new Map(v)]));
      try { return fn(); } catch (e) {
        for (const [k, m] of tablas) { m.clear(); for (const [id, v] of antes.get(k) ?? []) m.set(id, v); }
        throw e;
      }
    },
    cerrar() {},
  };
}

export function storeSqlite(ruta: string): Store {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
  const db = new DatabaseSync(ruta);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  let profundidad = 0;
  return {
    tabla<T>(nombre: string): Tabla<T> {
      if (!/^[a-z_]+$/.test(nombre)) throw new Error('Nombre de tabla inválido');
      db.exec(`CREATE TABLE IF NOT EXISTS ${nombre} (id TEXT PRIMARY KEY, datos TEXT NOT NULL, actualizado TEXT NOT NULL DEFAULT (datetime('now')))`);
      const qGet = db.prepare(`SELECT datos FROM ${nombre} WHERE id = ?`);
      const qSet = db.prepare(`INSERT INTO ${nombre} (id, datos) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET datos = excluded.datos, actualizado = datetime('now')`);
      const qAll = db.prepare(`SELECT datos FROM ${nombre} ORDER BY rowid`);
      return {
        get: id => { const r = qGet.get(id) as { datos: string } | undefined; return r ? JSON.parse(r.datos) : undefined; },
        set: (id, v) => void qSet.run(id, JSON.stringify(v)),
        values: () => (qAll.all() as { datos: string }[]).map(r => JSON.parse(r.datos)),
      };
    },
    transaccion<R>(fn: () => R): R {
      if (profundidad > 0) return fn();
      profundidad++; db.exec('BEGIN IMMEDIATE');
      try { const r = fn(); db.exec('COMMIT'); return r; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
      finally { profundidad--; }
    },
    cerrar: () => db.close(),
  };
}

export const crearStore = (ruta = process.env.NORTI_DB): Store => (ruta ? storeSqlite(ruta) : storeMemoria());
