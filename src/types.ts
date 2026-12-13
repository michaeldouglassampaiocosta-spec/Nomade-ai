export type NodeKind = 'conceito' | 'memória' | 'raciocínio' | 'ferramenta' | 'interação'

export interface MemoryNode {
  id: string
  label: string
  kind: NodeKind
  weight: number
  createdAt: number
}

export interface MemoryEdge {
  id: string
  source: string
  target: string
  weight: number
}

export interface MemoryGraph {
  nodes: MemoryNode[]
  edges: MemoryEdge[]
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
}
