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
        const payload = line.replace(/^data:\s*/, '').trim()
        if (!payload || payload === '[DONE]') continue
        const chunk = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>
          error?: { message?: string }
        }
        if (chunk.error?.message) throw new Error(chunk.error.message)
        const content = chunk.choices?.[0]?.delta?.content
        if (content) yield content
      }
      if (done) break
    }
  } finally {
    reader.releaseLock()
  }
}
