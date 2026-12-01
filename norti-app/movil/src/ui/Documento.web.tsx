// Versión web (para probar en el navegador): un iframe aislado con el HTML de los documentos.
import { createElement } from 'react';

export function Documento({ html }: { html: string }) {
  return createElement('iframe', {
    srcDoc: html,
    sandbox: '',
    title: 'Documentos del crédito',
    style: { flex: 1, width: '100%', minHeight: 360, border: 0, borderRadius: 14, background: '#FBFBF8' },
  });
}
