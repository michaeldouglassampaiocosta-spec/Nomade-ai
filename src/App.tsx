import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Activity, ArrowDown, ArrowLeftRight, ArrowUpRight, Brain, Check, ChevronDown, CircleHelp,
  Command, Cpu, Database, Globe2, Layers3, LoaderCircle, LockKeyhole, MessageSquare, Minus,
  Network, Plus, Radio, Send, Settings2, ShieldCheck, Sparkles, Trash2, Wifi, WifiOff, X,
} from 'lucide-react'
import { listOllamaModels, streamOllama } from './ollama'
import { listCompatibleModels, streamCompatible } from './compatible'
import { loadGraph, saveGraph } from './storage'
import type { ChatMessage, MemoryGraph, MemoryNode, NodeKind } from './types'

const GraphCanvas = lazy(() => import('./GraphCanvas'))
type View = 'chat' | 'memory' | 'engines'
type EngineKind = 'ollama' | 'compatible'
type InstallPrompt = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const newId = () => crypto.randomUUID()
const localMessage = (): ChatMessage => ({
  id: newId(),
  role: 'assistant',
  content: 'Olá. Sou o NÔMADE, sua inteligência local. Posso organizar ideias e aprender com o que importa para você. Para conversar com um modelo real, conecte um motor Ollama em Motores.',
  timestamp: Date.now(),
})

function readMessages(): ChatMessage[] {
  try {
    const saved = localStorage.getItem('nomade-chat')
    return saved ? JSON.parse(saved) as ChatMessage[] : [localMessage()]
  } catch {
    return [localMessage()]
  }
}

function getDeviceLabel() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  if (!memory) return 'Dispositivo local'
  return memory >= 8 ? `Dispositivo · ${memory} GB` : `Dispositivo · ${memory} GB RAM`
}

export default function App() {
  const [view, setView] = useState<View>('chat')
  const [graph, setGraph] = useState<MemoryGraph>({ nodes: [], edges: [] })
  const [messages, setMessages] = useState<ChatMessage[]>(readMessages)
  const [input, setInput] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [connectionSource, setConnectionSource] = useState<string | null>(null)
  const [ollamaUrl, setOllamaUrl] = useState(() => localStorage.getItem('nomade-ollama-url') ?? 'http://localhost:11434')
  const [engineKind, setEngineKind] = useState<EngineKind>(() => (localStorage.getItem('nomade-engine-kind') as EngineKind) ?? 'ollama')
  const [compatibleUrl, setCompatibleUrl] = useState(() => localStorage.getItem('nomade-compatible-url') ?? 'http://localhost:8080')
  const [compatibleModel, setCompatibleModel] = useState(() => localStorage.getItem('nomade-compatible-model') ?? '')
  const [compatibleModels, setCompatibleModels] = useState<Array<{ id: string }>>([])
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('nomade-api-key') ?? '')
  const [models, setModels] = useState<Array<{ name: string; size: number }>>([])
  const [model, setModel] = useState(() => localStorage.getItem('nomade-model') ?? '')
  const [isLoading, setIsLoading] = useState(false)
  const [isDiscovering, setIsDiscovering] = useState(false)
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null)
  const [error, setError] = useState('')
  const [storageReady, setStorageReady] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const selectedNode = graph.nodes.find((node) => node.id === selectedId) ?? null
  const engineConnected = engineKind === 'ollama'
    ? models.length > 0 && models.some((item) => item.name === model)
    : compatibleModels.length > 0 && compatibleModels.some((item) => item.id === compatibleModel)

  useEffect(() => {
    let active = true
    loadGraph().then((loaded) => {
      if (!active) return
      setGraph(loaded)
      setStorageReady(true)
    }).catch((cause: unknown) => {
      if (!active) return
      setError(cause instanceof Error ? cause.message : 'Não foi possível carregar a memória local.')
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const online = () => setIsOnline(true)
    const offline = () => setIsOnline(false)
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    }
  }, [])

  useEffect(() => {
    const handlePrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPrompt)
    }
    const handleInstalled = () => setInstallPrompt(null)
    window.addEventListener('beforeinstallprompt', handlePrompt)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  useEffect(() => {
    if (storageReady) {
      saveGraph(graph).catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a memória.')
      })
    }
  }, [graph, storageReady])

  useEffect(() => {
    localStorage.setItem('nomade-chat', JSON.stringify(messages))
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  useEffect(() => {
    localStorage.setItem('nomade-ollama-url', ollamaUrl)
  }, [ollamaUrl])

  useEffect(() => {
    localStorage.setItem('nomade-engine-kind', engineKind)
  }, [engineKind])

  useEffect(() => {
    localStorage.setItem('nomade-compatible-url', compatibleUrl)
  }, [compatibleUrl])

  useEffect(() => {
    localStorage.setItem('nomade-compatible-model', compatibleModel)
  }, [compatibleModel])

  useEffect(() => {
    if (apiKey) localStorage.setItem('nomade-api-key', apiKey)
  }, [apiKey])

  useEffect(() => {
    if (model) localStorage.setItem('nomade-model', model)
  }, [model])

  const discoverModels = useCallback(async () => {
    setIsDiscovering(true)
    setError('')
    try {
      const found = await listOllamaModels(ollamaUrl)
      setModels(found)
      if (found.length === 0) setError('Ollama respondeu, mas nenhum modelo está instalado ainda.')
      else if (!found.some((item) => item.name === model)) setModel(found[0].name)
    } catch (cause) {
      setModels([])
      setError(cause instanceof Error
        ? `${cause.message} Confira a URL e permita o acesso do navegador nas origens do Ollama.`
        : 'Não foi possível conectar ao Ollama.')
    } finally {
      setIsDiscovering(false)
    }
  }, [model, ollamaUrl])

  const discoverCompatibleModels = useCallback(async () => {
    setIsDiscovering(true)
    setError('')
    try {
      const found = await listCompatibleModels(compatibleUrl, apiKey)
      setCompatibleModels(found)
      if (found.length === 0) setError('O servidor respondeu, mas não informou modelos disponíveis.')
      else if (!found.some((item) => item.id === compatibleModel)) setCompatibleModel(found[0].id)
    } catch (cause) {
      setCompatibleModels([])
      setError(cause instanceof Error
        ? `${cause.message} Confira a URL, CORS e a chave, se o servidor exigir.`
        : 'Não foi possível conectar ao servidor compatível.')
    } finally {
      setIsDiscovering(false)
    }
  }, [apiKey, compatibleModel, compatibleUrl])

  const addMemory = useCallback((label: string, kind: NodeKind, connectTo?: string) => {
    const cleaned = label.trim().replace(/\s+/g, ' ')
    if (!cleaned) return
    const node: MemoryNode = { id: newId(), label: cleaned.slice(0, 48), kind, weight: 0.62, createdAt: Date.now() }
    setGraph((current) => {
      const existing = current.nodes.find((item) => item.label.toLocaleLowerCase() === node.label.toLocaleLowerCase())
      if (existing) {
        return {
          ...current,
          nodes: current.nodes.map((item) => item.id === existing.id ? { ...item, weight: Math.min(1, item.weight + 0.08) } : item),
        }
      }
      const target = connectTo && current.nodes.some((item) => item.id === connectTo)
        ? connectTo
        : current.nodes.find((item) => item.id === 'nomade')?.id
      return {
        nodes: [...current.nodes, node],
        edges: target ? [...current.edges, { id: newId(), source: target, target: node.id, weight: 0.55 }] : current.edges,
      }
    })
    return node
  }, [])

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault()
    const text = input.trim()
    if (!text || isLoading) return
    setInput('')
    setError('')
    const userMessage: ChatMessage = { id: newId(), role: 'user', content: text, timestamp: Date.now() }
    const assistantMessage: ChatMessage = { id: newId(), role: 'assistant', content: '', timestamp: Date.now() }
    const history = [...messages, userMessage]
    setMessages([...history, assistantMessage])
    addMemory(text, 'interação')
    setIsLoading(true)

    try {
      if (engineConnected) {
        let response = ''
        const chatHistory = history.map(({ role, content }) => ({ role, content }))
        const stream = engineKind === 'ollama'
          ? streamOllama(ollamaUrl, model, chatHistory)
          : streamCompatible(compatibleUrl, compatibleModel, apiKey, chatHistory)
        for await (const chunk of stream) {
          response += chunk
          const currentResponse = response
          setMessages((current) => current.map((message) =>
            message.id === assistantMessage.id ? { ...message, content: currentResponse } : message,
          ))
        }
        addMemory(response.slice(0, 48), 'raciocínio')
      } else {
        const response = 'Entendi. Registrei essa ideia na sua memória local — ela fica neste dispositivo e pode ser explorada na Sala de Pensamento. Para uma resposta gerada por IA, conecte um modelo Ollama na aba Motores.'
        await new Promise((resolve) => window.setTimeout(resolve, 550))
        setMessages((current) => current.map((message) =>
          message.id === assistantMessage.id ? { ...message, content: response } : message,
        ))
        addMemory('Memória local', 'memória')
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : 'Falha ao conversar com o motor.'
      setError(reason)
      setMessages((current) => current.map((message) =>
        message.id === assistantMessage.id ? { ...message, content: 'Não consegui concluir a resposta do motor. Verifique a conexão e tente novamente.' } : message,
      ))
    } finally {
      setIsLoading(false)
    }
  }

  const updateNodeWeight = (nodeId: string, amount: number) => {
    setGraph((current) => ({
      ...current,
      nodes: current.nodes.map((node) => node.id === nodeId
        ? { ...node, weight: Math.max(0.05, Math.min(1, node.weight + amount)) }
        : node),
    }))
  }

  const removeNode = (nodeId: string) => {
    setGraph((current) => ({
      nodes: current.nodes.filter((node) => node.id !== nodeId),
      edges: current.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
    }))
    setSelectedId(null)
  }

  const selectMemoryNode = (nodeId: string) => {
    if (connectionSource && connectionSource !== nodeId) {
      setGraph((current) => {
        const alreadyConnected = current.edges.some((edge) =>
          (edge.source === connectionSource && edge.target === nodeId) ||
          (edge.source === nodeId && edge.target === connectionSource),
        )
        return alreadyConnected ? current : {
          ...current,
          edges: [...current.edges, { id: newId(), source: connectionSource, target: nodeId, weight: 0.55 }],
        }
      })
      setConnectionSource(null)
    }
    setSelectedId(nodeId)
  }

  const beginConnection = (nodeId: string) => {
    setConnectionSource((current) => current === nodeId ? null : nodeId)
  }

  const installApp = async () => {
    if (!installPrompt) {
      setError('Para instalar, abra o menu do navegador e escolha “Instalar app” ou “Adicionar à tela inicial”.')
      return
    }
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setView('chat') }}>
          <span className="brand-mark">N<span>.</span></span>
          <span className="brand-copy"><strong>NÔMADE</strong><small>INTELIGÊNCIA LOCAL</small></span>
        </a>
        <div className="sidebar-label">ESPAÇO PESSOAL</div>
        <nav className="main-nav" aria-label="Navegação principal">
          <button className={`nav-item ${view === 'chat' ? 'active' : ''}`} onClick={() => setView('chat')}>
            <MessageSquare size={17} /><span>Conversas</span><span className="nav-shortcut">⌘ 1</span>
          </button>
          <button className={`nav-item ${view === 'memory' ? 'active' : ''}`} onClick={() => setView('memory')}>
            <Network size={17} /><span>Sala de pensamento</span><span className="nav-count">{graph.nodes.length || '—'}</span>
          </button>
          <button className={`nav-item ${view === 'engines' ? 'active' : ''}`} onClick={() => setView('engines')}>
            <Cpu size={17} /><span>Motores</span><span className={`nav-dot ${engineConnected ? 'connected' : ''}`} />
          </button>
        </nav>

        <div className="sidebar-rule" />
        <div className="sidebar-label sidebar-section-label">MEMÓRIA RECENTE <button aria-label="Adicionar memória" onClick={() => { setView('memory'); setSelectedId(null) }}><Plus size={14} /></button></div>
        <div className="recent-list">
          {graph.nodes.slice().reverse().slice(0, 5).map((node) => (
            <button key={node.id} className="recent-item" onClick={() => { setView('memory'); setSelectedId(node.id) }}>
              <span className={`memory-bullet ${node.kind.replace('ó', 'o').replace('é', 'e')}`} />
              <span>{node.label}</span>
            </button>
          ))}
          {!graph.nodes.length && <span className="sidebar-empty">Preparando sua memória...</span>}
        </div>

        <div className="sidebar-bottom">
          <div className="privacy-chip"><ShieldCheck size={14} /><span>Seus dados ficam aqui</span><span className="privacy-light" /></div>
          <button className="profile-button" onClick={() => setView('engines')}>
            <span className="avatar">N</span><span className="profile-copy"><strong>Seu espaço</strong><small>{getDeviceLabel()}</small></span><Settings2 size={16} className="profile-settings" />
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Meu espaço</span><span className="crumb-slash">/</span>
            <strong>{view === 'chat' ? 'Conversas' : view === 'memory' ? 'Sala de pensamento' : 'Motores'}</strong>
          </div>
          <div className="topbar-right">
            <div className={`connection-status ${isOnline ? '' : 'offline'}`}>
              {isOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
              <span>{isOnline ? 'No dispositivo' : 'Offline'}</span>
            </div>
            <span className="topbar-divider" />
            <button className="icon-button help-button" aria-label="Ajuda" onClick={() => setView('engines')}><CircleHelp size={17} /></button>
            <button className="install-button" onClick={installApp}>
              <ArrowDown size={14} /> Instalar app
            </button>
          </div>
        </header>

        {error && <div className="toast-error" role="alert"><span>{error}</span><button aria-label="Fechar aviso" onClick={() => setError('')}><X size={15} /></button></div>}

        {view === 'chat' && (
          <section className="chat-view">
            <div className="conversation-head">
              <div><div className="conversation-kicker"><span className="live-dot" /> SEU ESPAÇO PRIVADO</div><h1>Um lugar para pensar.</h1></div>
              <button className="conversation-menu" aria-label="Opções da conversa" onClick={() => setMessages([localMessage()])}><Layers3 size={16} /><span>Nova conversa</span><ChevronDown size={14} /></button>
            </div>
            <div className="chat-scroll">
              {messages.length === 1 && messages[0].role === 'assistant' && (
                <div className="welcome-card">
                  <div className="welcome-icon"><Sparkles size={20} /></div>
                  <div className="welcome-label">INTELIGÊNCIA QUE VAI COM VOCÊ</div>
                  <h2>As boas ideias merecem<br />um lugar só delas.</h2>
                  <p>Converse, explore o que está na sua cabeça e deixe o NÔMADE conectar os pontos. Tudo fica neste dispositivo.</p>
                  <div className="suggestion-row">
                    <button onClick={() => setInput('Quero organizar minhas ideias')}><span>↗</span> Organizar minhas ideias</button>
                    <button onClick={() => { setView('memory') }}><Network size={13} /> Explorar minha memória</button>
                  </div>
                </div>
              )}
              <div className="messages">
                {messages.map((message) => (
                  <article className={`message ${message.role}`} key={message.id}>
                    {message.role === 'assistant' && <span className="message-avatar"><span>N</span></span>}
                    <div className="message-body">
                      <div className="message-meta">{message.role === 'user' ? 'Você' : 'NÔMADE'}<span>{new Date(message.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></div>
                      <div className="message-content">{message.content || (isLoading && <span className="typing-indicator"><i /><i /><i /></span>)}</div>
                    </div>
                  </article>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </div>
            <div className="composer-wrap">
              <form className="composer" onSubmit={sendMessage}>
                <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit() }
                }} placeholder="O que está na sua cabeça?" rows={1} aria-label="Sua mensagem" />
                <div className="composer-footer">
                  <div className="composer-tools">
                    <button type="button" className="composer-tool" onClick={() => setView('memory')}><Plus size={15} /><span>Adicionar contexto</span></button>
                    <span className="composer-separator" />
                    <span className="model-indicator"><span className={`model-dot ${engineConnected ? 'on' : ''}`} />{engineConnected ? model : 'Modo local'}</span>
                  </div>
                  <div className="send-area"><span>↵ enviar</span><button type="submit" className="send-button" disabled={!input.trim() || isLoading} aria-label="Enviar mensagem">{isLoading ? <LoaderCircle size={16} className="spin" /> : <Send size={15} />}</button></div>
                </div>
              </form>
              <div className="composer-note"><LockKeyhole size={11} /> Suas conversas são privadas e ficam no seu dispositivo.</div>
            </div>
          </section>
        )}

        {view === 'memory' && (
          <section className="memory-view">
            <div className="view-heading">
              <div><div className="eyebrow"><span className="live-dot" /> MEMÓRIA VIVA</div><h1>Sala de pensamento</h1><p>Suas ideias, conectadas. Puxe para girar, aproxime para explorar.</p></div>
              <div className="graph-stats"><span><strong>{graph.nodes.length}</strong> nós</span><i /><span><strong>{graph.edges.length}</strong> conexões</span></div>
            </div>
            <div className="graph-card">
              <div className="graph-topline"><span><span className="graph-live-dot" /> MAPA DA SUA MEMÓRIA</span><span>ARMAZENADO NESTE DISPOSITIVO <LockKeyhole size={11} /></span></div>
              <Suspense fallback={<div className="graph-loading">Preparando visualização 3D...</div>}>
                <GraphCanvas graph={graph} selectedId={selectedId} onSelect={selectMemoryNode} />
              </Suspense>
              <div className="graph-center-label"><span>NÔMADE</span><small>seu espaço de ideias</small></div>
              <div className="graph-legend">
                {[['conceito', 'Conceitos'], ['memória', 'Memórias'], ['interação', 'Interações'], ['ferramenta', 'Ferramentas']].map(([kind, label]) => (
                  <span key={kind}><i className={`legend-dot ${kind}`} />{label}</span>
                ))}
              </div>
              <div className={`graph-hint ${connectionSource ? 'pending' : ''}`}>{connectionSource ? 'ESCOLHA OUTRO NÓ PARA CONECTAR' : <>ARRASTE PARA GIRAR <span>·</span> SCROLL PARA APROXIMAR</>}</div>
            </div>
            <div className="memory-lower">
              <div className="memory-list-card">
                <div className="card-title-row"><div><h3>O que vive na sua memória</h3><p>Ideias que você compartilhou recentemente</p></div><button className="text-button" onClick={() => setSelectedId(null)}>Ver todos <ArrowUpRight size={13} /></button></div>
                <div className="memory-table">
                  {graph.nodes.slice().reverse().slice(0, 5).map((node) => (
                    <button className={`memory-row ${selectedId === node.id ? 'chosen' : ''}`} key={node.id} onClick={() => selectMemoryNode(node.id)}>
                      <span className={`memory-bullet ${node.kind.replace('ó', 'o').replace('é', 'e')}`} /><span className="memory-row-name">{node.label}</span><span className="memory-row-type">{node.kind}</span><span className="weight-meter"><i style={{ width: `${Math.round(node.weight * 100)}%` }} /></span><span className="weight-value">{Math.round(node.weight * 100)}%</span>
                    </button>
                  ))}
                  {graph.nodes.length === 0 && <div className="empty-memory">Sua memória vai tomando forma conforme você conversa.</div>}
                </div>
              </div>
              <aside className="memory-detail-card">
                {selectedNode ? (
                  <>
                    <div className="detail-eyebrow">IDEIA SELECIONADA</div><h3>{selectedNode.label}</h3>
                    <div className="detail-meta"><span className={`memory-bullet ${selectedNode.kind.replace('ó', 'o').replace('é', 'e')}`} />{selectedNode.kind}<span>·</span>{new Date(selectedNode.createdAt).toLocaleDateString('pt-BR')}</div>
                    <div className="strength-label"><span>Força da memória</span><strong>{Math.round(selectedNode.weight * 100)}%</strong></div>
                    <div className="strength-track"><i style={{ width: `${selectedNode.weight * 100}%` }} /></div>
                    <div className="detail-actions"><button title="Reforçar memória" onClick={() => updateNodeWeight(selectedNode.id, 0.12)}><Plus size={14} /> Reforçar</button><button title="Enfraquecer memória" onClick={() => updateNodeWeight(selectedNode.id, -0.12)}><Minus size={14} /> Suavizar</button><button className={connectionSource === selectedNode.id ? 'connection-active' : ''} title="Conectar com outro nó" onClick={() => beginConnection(selectedNode.id)}><ArrowLeftRight size={14} />{connectionSource === selectedNode.id ? 'Cancelar' : 'Conectar'}</button><button className="delete-action" title="Podar memória" onClick={() => removeNode(selectedNode.id)}><Trash2 size={14} /></button></div>
                  </>
                ) : (
                  <><div className="detail-spark"><Brain size={17} /></div><h3>Memória com significado.</h3><p>Selecione um ponto no grafo para ajustar sua força, criar conexões ou podar o que já não importa.</p><div className="detail-privacy"><ShieldCheck size={13} /> Só você tem acesso a isso.</div></>
                )}
              </aside>
            </div>
          </section>
        )}

        {view === 'engines' && (
          <section className="engines-view">
            <div className="view-heading">
              <div><div className="eyebrow"><span className="live-dot" /> ROTEADOR DE MOTORES</div><h1>Seu raciocínio, suas regras.</h1><p>Conecte um modelo local. Suas conversas não passam por servidores na nuvem.</p></div>
              <div className="privacy-badge"><LockKeyhole size={14} /> PRIVADO POR PADRÃO</div>
            </div>
            <div className="engine-layout">
              <div className="engine-main-card">
                <div className="engine-card-heading"><div className="ollama-mark">{engineKind === 'ollama' ? '◉' : '≋'}</div><div><h2>{engineKind === 'ollama' ? 'Ollama' : 'llama.cpp / OpenAI compatível'}</h2><p>{engineKind === 'ollama' ? 'Modelos locais no seu computador ou rede' : 'Servidor local compatível com /v1/chat/completions'}</p></div><span className={`engine-status ${engineConnected ? 'active' : ''}`}><i />{engineConnected ? 'Conectado' : 'Desconectado'}</span></div>
                <div className="engine-tabs" role="tablist" aria-label="Tipo de motor">
                  <button type="button" role="tab" aria-selected={engineKind === 'ollama'} className={engineKind === 'ollama' ? 'active' : ''} onClick={() => setEngineKind('ollama')}>Ollama</button>
                  <button type="button" role="tab" aria-selected={engineKind === 'compatible'} className={engineKind === 'compatible' ? 'active' : ''} onClick={() => setEngineKind('compatible')}>llama.cpp / API compatível</button>
                </div>
                {engineKind === 'ollama' ? (
                  <div className="engine-form">
                    <label htmlFor="ollama-url">ENDEREÇO DO MOTOR</label>
                    <div className="url-input-wrap"><Globe2 size={15} /><input id="ollama-url" value={ollamaUrl} onChange={(event) => setOllamaUrl(event.target.value)} placeholder="http://localhost:11434" /><span className="url-secure"><LockKeyhole size={12} /> LOCAL</span></div>
                    <p className="field-note">No celular, use o mesmo motor pelo endereço IP de rede. O Ollama precisa aceitar CORS e a conexão precisa ser HTTP ou HTTPS confiável.</p>
                    <button className="discover-button" onClick={discoverModels} disabled={isDiscovering || !ollamaUrl.trim()}>
                      {isDiscovering ? <><LoaderCircle size={15} className="spin" /> Procurando motores...</> : <><Radio size={15} /> Importar modelos instalados no Ollama</>}
                    </button>
                    {models.length > 0 && (
                      <div className="model-picker"><label htmlFor="model-select">MODELO ATIVO</label><div className="select-wrap"><select id="model-select" value={model} onChange={(event) => setModel(event.target.value)}>{models.map((item) => <option value={item.name} key={item.name}>{item.name}</option>)}</select><ChevronDown size={15} /></div><p className="field-note">{models.length} {models.length === 1 ? 'modelo encontrado' : 'modelos encontrados'} · O modelo instalado é importado automaticamente.</p></div>
                    )}
                    {models.length === 0 && <div className="model-empty"><Cpu size={16} /><span>Nenhum motor instalado detectado.</span><span>Termux: <code>ollama pull qwen2.5:1.5b</code></span></div>}
                  </div>
                ) : (
                  <div className="engine-form">
                    <label htmlFor="compatible-url">ENDEREÇO DA API COMPATÍVEL</label>
                    <div className="url-input-wrap"><Globe2 size={15} /><input id="compatible-url" value={compatibleUrl} onChange={(event) => setCompatibleUrl(event.target.value)} placeholder="http://localhost:8080" /><span className="url-secure"><LockKeyhole size={12} /> LOCAL</span></div>
                    <label htmlFor="api-key" className="secondary-label">CHAVE OPCIONAL</label>
                    <div className="url-input-wrap"><LockKeyhole size={15} /><input id="api-key" type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Deixe vazio se não houver autenticação" /></div>
                    <p className="field-note">Funciona com llama.cpp server e servidores que implementem <code>/v1/models</code> e <code>/v1/chat/completions</code>.</p>
                    <button className="discover-button" onClick={discoverCompatibleModels} disabled={isDiscovering || !compatibleUrl.trim()}>
                      {isDiscovering ? <><LoaderCircle size={15} className="spin" /> Testando servidor...</> : <><Radio size={15} /> Importar modelos da API</>}
                    </button>
                    {compatibleModels.length > 0 && (
                      <div className="model-picker"><label htmlFor="compatible-model">MODELO ATIVO</label><div className="select-wrap"><select id="compatible-model" value={compatibleModel} onChange={(event) => setCompatibleModel(event.target.value)}>{compatibleModels.map((item) => <option value={item.id} key={item.id}>{item.id}</option>)}</select><ChevronDown size={15} /></div><p className="field-note">{compatibleModels.length} {compatibleModels.length === 1 ? 'modelo encontrado' : 'modelos encontrados'} · Configure o modelo carregado pelo servidor.</p></div>
                    )}
                    {compatibleModels.length === 0 && <div className="model-empty"><Cpu size={16} /><span>Nenhum servidor compatível conectado.</span><span>llama.cpp: <code>--host 0.0.0.0 --port 8080</code></span></div>}
                  </div>
                )}
                <div className="engine-card-footer"><div><Check size={14} /> O motor roda no seu dispositivo</div><div><Check size={14} /> Sem chaves de API ou assinatura</div></div>
              </div>
              <aside className="router-card">
                <div className="router-head"><Activity size={16} /><span>ROTEADOR</span><span className="router-auto">AUTO</span></div>
                <p>O NÔMADE escolhe um motor disponível para esta conversa.</p>
                <div className="route-visual"><span className="route-node"><Command size={17} /></span><i /><span className={`route-node ${engineConnected ? 'route-active' : ''}`}><Cpu size={17} /></span></div>
                <div className="route-labels"><span>Seu pedido</span><span>{engineConnected ? (engineKind === 'ollama' ? model : compatibleModel) : 'Motor local'}</span></div>
                <div className="router-rule" />
                <div className="router-privacy"><ShieldCheck size={15} /><span><strong>Seus dados não saem daqui.</strong>As mensagens vão direto do navegador ao seu motor.</span></div>
                <button className="router-help" onClick={() => setError('Dica: em computadores conecte localhost. Em celular e outra rede, informe o IP local do computador e configure as origens permitidas do Ollama.')}><CircleHelp size={14} /> Como funciona a conexão?</button>
              </aside>
            </div>
            <div className="engine-roadmap"><div className="roadmap-icon"><Layers3 size={16} /></div><div><strong>Como testar no celular agora</strong><p>Instale Ollama ou llama.cpp no Termux/servidor local, abra o endereço da rede no navegador e clique em importar modelos.</p></div><span>TESTE REAL</span></div>
            <div className="engine-capabilities"><span><Database size={14} /> Memória local ativa</span><span><WifiOff size={14} /> Modo demonstração disponível offline</span><span><ShieldCheck size={14} /> Sem telemetria</span></div>
          </section>
        )}
      </main>
    </div>
  )
}
