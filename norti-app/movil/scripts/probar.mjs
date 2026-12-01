// `npm run probar`: arranca la API de prueba (con la cliente de ejemplo) y la app al mismo tiempo.
// Escanea el código QR con Expo Go (Android) o con la cámara (iPhone). Ctrl+C cierra las dos.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const movil = fileURLToPath(new URL('..', import.meta.url));
const core = fileURLToPath(new URL('../../../norti-core', import.meta.url));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const shell = process.platform === 'win32';

const [mayor, menor] = process.versions.node.split('.').map(Number);
if (mayor < 22 || (mayor === 22 && menor < 18)) {
  console.error(`Necesitas Node 22.18 o más nuevo (tienes ${process.versions.node}). Descárgalo en https://nodejs.org`);
  process.exit(1);
}
if (!existsSync(new URL('../node_modules', import.meta.url))) {
  console.error('Primero instala las dependencias: npm install');
  process.exit(1);
}

const api = spawn(npm, ['run', 'demo:api'], { cwd: core, stdio: ['ignore', 'pipe', 'inherit'], shell });
api.stdout.on('data', (d) => process.stdout.write('[API] ' + d));
const app = spawn(npx, ['expo', 'start', ...process.argv.slice(2)], { cwd: movil, stdio: 'inherit', shell });

const cerrar = () => { api.kill(); app.kill(); };
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);
app.on('exit', (code) => { api.kill(); process.exit(code ?? 0); });
api.on('exit', (code) => { if (code) { console.error('La API se cerró con error. Revisa el mensaje de arriba.'); app.kill(); } });
