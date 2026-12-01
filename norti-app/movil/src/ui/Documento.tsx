// Muestra el HTML de los documentos (carátula, tabla, contrato y pagaré) dentro de la app.
import { WebView } from 'react-native-webview';

export function Documento({ html }: { html: string }) {
  return (
    <WebView
      originWhitelist={['about:blank']}
      source={{ html }}
      style={{ flex: 1, backgroundColor: '#FBFBF8', borderRadius: 14 }}
      setSupportMultipleWindows={false}
      javaScriptEnabled={false}
    />
  );
}
