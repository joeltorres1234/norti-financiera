# Cómo probar la app de Norti

Necesitas una computadora (Windows o Mac) y tu teléfono conectados **a la misma red WiFi**.

## Una sola vez

1. Instala **Node.js** (versión 22.18 o más nueva) desde https://nodejs.org. Elige el botón "LTS".
2. En tu teléfono, instala **Expo Go** desde la App Store o Google Play.
3. Descarga el código: en https://github.com/joeltorres1234/norti-financiera, botón verde **Code → Download ZIP**, y descomprímelo.
   (Si usas Git: `git clone https://github.com/joeltorres1234/norti-financiera`.)
4. Abre la **Terminal** (Mac) o **PowerShell** (Windows) y entra a la carpeta de la app. Por ejemplo:

   ```bash
   cd Descargas/norti-financiera-main/norti-app/movil
   ```

5. Instala lo que necesita la app (tarda unos minutos):

   ```bash
   npm install
   ```

## Cada vez que quieras probar

1. En esa misma carpeta escribe:

   ```bash
   npm run probar
   ```

   Esto prende el sistema de Norti en modo de prueba y la app. Aparece un **código QR**.
2. Escanéalo:
   - **iPhone:** con la cámara normal; toca el aviso para abrir en Expo Go.
   - **Android:** desde Expo Go, con "Scan QR code".
3. En la app toca **Probar con la cliente de ejemplo** → **Enviar código**. El código aparece en pantalla como "Modo de prueba".
   Entras como Mariana González, que ya tiene un préstamo de $30,000 con 5 pagos. También puedes escribir cualquier otro
   número para registrarte como cliente nuevo y pedir un préstamo.
4. Para terminar, regresa a la terminal y presiona **Ctrl + C**.

**En la computadora:** con `npm run probar` corriendo, presiona la tecla **w** y se abre la app en el navegador.

## Si algo falla

- **El teléfono no abre la app o dice que no encuentra el servidor:** revisa que el teléfono y la computadora estén en la
  misma WiFi. Si no se puede (por ejemplo, en una red de oficina), usa `npm run probar -- --tunnel`.
  En ese modo la app abre, pero no alcanza el sistema de Norti, porque el túnel solo cubre la app.
- **"No hay conexión con Norti" dentro de la app:** el firewall de la computadora puede estar bloqueando el puerto 3000.
  Acepta el aviso de "permitir conexiones" que sale la primera vez.
- **Expo Go dice que la versión no es compatible:** actualiza Expo Go desde la tienda.
- **Para empezar con datos limpios:** borra el archivo `norti-core/data/demo.db`.

Los datos son de prueba y se quedan solo en tu computadora. Nada de esto está publicado todavía.
