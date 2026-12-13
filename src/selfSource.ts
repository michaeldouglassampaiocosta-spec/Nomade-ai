import type { SourceContextFile } from './projectEditor'

export async function loadNomadeSourceCatalog(): Promise<SourceContextFile[]> {
  const response = await fetch(new URL('nomade-source.json', document.baseURI))
  if (!response.ok) {
    throw new Error('Não foi possível carregar o catálogo offline do código-fonte do NÔMADE.')
  }
  const payload: unknown = await response.json()
  if (!Array.isArray(payload)) {
    throw new Error('O catálogo offline do código-fonte do NÔMADE está inválido.')
  }
  return payload.map((item, index) => {
    if (
      typeof item !== 'object'
      || item === null
      || !('path' in item)
      || !('content' in item)
      || typeof item.path !== 'string'
      || typeof item.content !== 'string'
      || item.path.startsWith('/')
      || item.path.split('/').includes('..')
    ) {
      throw new Error(`O catálogo offline contém uma entrada inválida na posição ${index + 1}.`)
    }
    return { path: item.path, content: item.content }
  })
}
