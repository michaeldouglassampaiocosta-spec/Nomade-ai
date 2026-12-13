function addPolicy(source: string, value: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${value}">`
  const doctype = source.match(/^\s*<!doctype[^>]*>/i)
  return doctype ? `${doctype[0]}${meta}${source.slice(doctype[0].length)}` : `${meta}${source}`
}

function sanitizeHtmlPreview(source: string): string {
  return source
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<form\b[\s\S]*?<\/form\s*>/gi, '')
    .replace(/<iframe\b[\s\S]*?<\/iframe\s*>/gi, '')
    .replace(/<(?:object|embed|base)\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*['"]?refresh['"]?[^>]*>/gi, '')
    .replace(/\s(?:on[a-z]+|href|src|srcset|action|formaction|poster|background)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
}

export function createSandboxDocument(filePath: string, source: string): string {
  if (/\.(?:html?)$/i.test(filePath)) {
    const preview = sanitizeHtmlPreview(source)
    const document = /<(?:html|head|body)\b/i.test(preview)
      ? preview
      : `<!doctype html><html><head></head><body>${preview}</body></html>`
    const policy = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
    return addPolicy(document, policy)
  }

  const safeSource = source.replace(/<\/script/gi, '<\\/script')
  const workerSource = `const log=(...values)=>postMessage(values.map((value)=>{try{return typeof value==='string'?value:JSON.stringify(value)}catch{return String(value)}}));
console.log=log;console.info=log;console.warn=log;console.error=log;
try {
${safeSource}
} catch (error) {
  postMessage([error instanceof Error ? error.stack || error.message : String(error)]);
}`
  const workerSourceLiteral = JSON.stringify(workerSource).replace(/<\/script/gi, '<\\/script')
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; worker-src blob:; object-src 'none'; base-uri 'none'; form-action 'none'"
  const document = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;padding:16px;background:#101419;color:#e5eee7;font:14px system-ui}pre{white-space:pre-wrap;overflow-wrap:anywhere}#nomade-output{color:#c6d4ca}</style></head><body><strong>Saída da execução isolada</strong><pre id="nomade-output"></pre><script>
const output = document.getElementById('nomade-output');
const write = (value) => { output.textContent += (Array.isArray(value) ? value : [value]).join(' ') + '\\n'; };
const workerUrl = URL.createObjectURL(new Blob([${workerSourceLiteral}], { type: 'text/javascript' }));
const worker = new Worker(workerUrl);
const timeout = setTimeout(() => { worker.terminate(); write('Execução encerrada após 10 segundos.'); }, 10000);
worker.onmessage = (event) => write(event.data);
worker.onerror = (event) => { clearTimeout(timeout); write(event.message || 'Falha ao executar JavaScript na sandbox.'); };
window.addEventListener('beforeunload', () => { clearTimeout(timeout); worker.terminate(); URL.revokeObjectURL(workerUrl); });
</script></body></html>`
  return addPolicy(document, policy)
}
