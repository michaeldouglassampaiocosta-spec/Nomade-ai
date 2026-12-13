export type TaskKind = 'programação' | 'raciocínio' | 'escrita' | 'conversa'
export type EngineSource = 'gguf' | 'ollama' | 'compatible'

export interface RouterCandidate {
  source: EngineSource
  model: string
  id?: string
}

export interface RouteDecision {
  task: TaskKind
  candidate: RouterCandidate | null
  reason: string
}

const taskPatterns: Array<{ kind: TaskKind; pattern: RegExp }> = [
  { kind: 'programação', pattern: /\b(c[oó]digo|programa(?:r|ção)?|script|bug|debug|função|compilar|typescript|javascript|python|html|css|sql|api|software|aplicativo|algoritmo|refator)\b/i },
  { kind: 'raciocínio', pattern: /\b(analisa(?:r|e)?|raciocin(?:a|ar)|planej(?:a|ar)|compara(?:r|e)?|investiga(?:r|e)?|explica(?:r|e)?|resolver|problema complexo|passo a passo)\b/i },
  { kind: 'escrita', pattern: /\b(escrev(?:a|er|e)|redig(?:a|ir)|resum(?:a|ir)|traduz(?:a|ir)|revis(?:a|ar)|texto|email|e-mail|relat[oó]rio|documento|roteiro)\b/i },
]

const specializationPatterns: Record<TaskKind, RegExp | null> = {
  programação: /\b(coder|coding|code|starcoder|codellama|codestral|deepseek-coder|qwen.*coder|codegemma)\b/i,
  raciocínio: /\b(reason|reasoning|think|thinking|qwq|deepseek-r1|qwen.*r1)\b/i,
  escrita: /\b(instruct|writing|writer|creative)\b/i,
  conversa: null,
}

export function classifyTask(prompt: string): TaskKind {
  if (/\b(?:script|roteiro)\s+(?:de|para)\s+(?:vendas?|marketing|atendimento|liga[cç][aã]o|publicidade|an[uú]ncio)\b/i.test(prompt)) {
    return 'escrita'
  }
  return taskPatterns.find(({ pattern }) => pattern.test(prompt))?.kind ?? 'conversa'
}

export function routeTask(
  prompt: string,
  candidates: RouterCandidate[],
  apisEnabled: boolean,
  isOnline = true,
): RouteDecision {
  const task = classifyTask(prompt)
  const apiCandidates = candidates.filter(({ source }) => source !== 'gguf')
  const localCandidates = candidates.filter(({ source }) => source === 'gguf')
  const eligible = !isOnline
    ? localCandidates
    : apisEnabled && apiCandidates.length > 0
      ? apiCandidates
      : localCandidates

  if (eligible.length === 0) {
    return {
      task,
      candidate: null,
      reason: !isOnline
        ? 'Sem conexão e nenhum GGUF está disponível neste aparelho.'
        : 'Nenhum motor está carregado ou conectado.',
    }
  }

  const specialization = specializationPatterns[task]
  const sorted = [...eligible].sort((a, b) => {
    const aSpecialized = specialization?.test(a.model) ?? false
    const bSpecialized = specialization?.test(b.model) ?? false
    return Number(bSpecialized) - Number(aSpecialized)
  })
  const candidate = sorted[0]
  const isSpecialized = specialization?.test(candidate.model) ?? false
  const isApi = candidate.source !== 'gguf'
  const reason = isApi
    ? `Pedido de ${task}; APIs habilitadas têm prioridade${isSpecialized ? ` e ${candidate.model} é especializado` : ''}.`
    : !isOnline
      ? `Sem conexão; usando o GGUF local ${candidate.model}.`
    : apisEnabled && apiCandidates.length === 0
      ? `Nenhuma API está conectada; usando o GGUF local ${candidate.model}.`
      : `APIs desativadas; usando o GGUF local ${candidate.model}.`
  return { task, candidate, reason }
}
