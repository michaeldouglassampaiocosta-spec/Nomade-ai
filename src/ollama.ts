export interface OllamaModel {
  name: string
  size: number
}

export async function listOllamaModels(url: string): Promise<OllamaModel[]> {
  const response = await fetch(`${url.replace(/\/$/, '')}/api/tags`, { signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw new Error(`Ollama respondeu com status ${response.status}.`)
  const payload = (await response.json()) as { models?: OllamaModel[] }
  return payload.models ?? []
}

export async function* streamOllama(
  url: string,
  model: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  maxTokens?: number,
): AsyncGenerator<string> {
  const response = await fetch(`${url.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      ...(maxTokens === undefined ? {} : { options: { num_predict: maxTokens } }),
    }),
  })
  if (!response.ok) throw new Error(`Ollama respondeu com status ${response.status}.`)
  if (!response.body) throw new Error('O motor não iniciou o fluxo de resposta.')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const parseLine = (line: string): string => {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith(':')) return ''
    let chunk: { message?: { content?: string }; error?: string }
    try {
      chunk = JSON.parse(trimmed) as typeof chunk
    } catch {
      console.warn('Ignorando uma linha JSON inválida do Ollama.')
      return ''
    }
    if (chunk.error) throw new Error(chunk.error)
    return chunk.message?.content ?? ''
  }
  try {
    while (true) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const content = parseLine(line)
        if (content) yield content
      }
      if (done) break
    }
    const content = parseLine(buffer)
    if (content) yield content
  } finally {
    reader.releaseLock()
  }
}
