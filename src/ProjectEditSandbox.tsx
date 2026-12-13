import { useMemo } from 'react'
import { createSandboxDocument } from './projectSandbox'

interface ProjectEditSandboxProps {
  filePath: string
  source: string
}

export default function ProjectEditSandbox({ filePath, source }: ProjectEditSandboxProps) {
  const preview = useMemo(() => createSandboxDocument(filePath, source), [filePath, source])
  const isHtml = /\.(?:html?)$/i.test(filePath)
  const sandboxMode = isHtml ? 'HTML estático' : 'JavaScript em worker isolado'

  return (
    <section className="sandbox-panel" aria-label="Sandbox isolada">
      <div className="sandbox-heading">
        <div>
          <strong>Sandbox isolada · {sandboxMode}</strong>
          <p>HTML não executa scripts; JavaScript não tem DOM. Sem acesso ao app, arquivos, armazenamento ou rede externa. Nada é salvo.</p>
        </div>
      </div>
      <iframe
        className="sandbox-frame"
        title={`Pré-visualização isolada de ${filePath}`}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={preview}
      />
    </section>
  )
}
