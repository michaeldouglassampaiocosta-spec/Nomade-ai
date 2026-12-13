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
  try {
    while (true) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.trim()) continue
        const chunk = JSON.parse(line) as { message?: { content?: string }; error?: string }
        if (chunk.error) throw new Error(chunk.error)
        if (chunk.message?.content) yield chunk.message.content
      }
      if (done) break
    }
    if (buffer.trim()) {
      const chunk = JSON.parse(buffer) as { message?: { content?: string }; error?: string }
      if (chunk.error) throw new Error(chunk.error)
      if (chunk.message?.content) yield chunk.message.content
    }
  } finally {
    reader.releaseLock()
  }
}
