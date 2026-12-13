export interface CompatibleModel {
  id: string
}

export async function listCompatibleModels(
  url: string,
  apiKey = '',
): Promise<CompatibleModel[]> {
  const headers: Record<string, string> = {}
  if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`
  const response = await fetch(`${url.replace(/\/$/, '')}/v1/models`, {
    headers,
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error(`O servidor respondeu com status ${response.status}.`)
  const payload = (await response.json()) as { data?: CompatibleModel[] }
  return payload.data ?? []
}

export async function* streamCompatible(
  url: string,
  model: string,
  apiKey: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  maxTokens?: number,
): AsyncGenerator<string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`
  const response = await fetch(`${url.replace(/\/$/, '')}/v1/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      ...(maxTokens === undefined ? {} : { max_tokens: maxTokens }),
    }),
  })
  if (!response.ok) throw new Error(`O servidor respondeu com status ${response.status}.`)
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
        if (line.startsWith(':') || !line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (!payload || payload === '[DONE]') continue
        let chunk: {
          choices?: Array<{ delta?: { content?: string } }>
          error?: { message?: string }
        }
        try {
          chunk = JSON.parse(payload) as typeof chunk
        } catch {
          console.warn('Ignorando uma linha SSE inválida do servidor compatível.')
          continue
        }
        if (chunk.error?.message) throw new Error(chunk.error.message)
        const content = chunk.choices?.[0]?.delta?.content
        if (content) yield content
      }
      if (done) {
        const finalLine = buffer.trim()
        if (finalLine.startsWith('data:')) {
          const payload = finalLine.slice(5).trim()
          if (payload && payload !== '[DONE]') {
            let chunk: { choices?: Array<{ delta?: { content?: string } }>; error?: { message?: string } }
            try {
              chunk = JSON.parse(payload) as typeof chunk
            } catch {
              console.warn('Ignorando a última linha SSE inválida do servidor compatível.')
              break
            }
            if (chunk.error?.message) throw new Error(chunk.error.message)
            const content = chunk.choices?.[0]?.delta?.content
            if (content) yield content
          }
        }
        break
      }
    }
  } finally {
    reader.releaseLock()
  }
}
