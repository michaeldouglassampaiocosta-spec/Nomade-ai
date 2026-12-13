import { LoggerWithoutDebug, Wllama } from '@wllama/wllama'
import type { ChatCompletionMessage } from '@wllama/wllama'

export type LocalChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string }

export class LocalGgufEngine {
  private runtime: Wllama
  private usingGpu = false

  constructor() {
    this.runtime = this.createRuntime()
  }

  private createRuntime(): Wllama {
    return new Wllama(
      { default: new URL('wllama.wasm', document.baseURI).href },
      { allowOffline: true, suppressNativeLog: true, logger: LoggerWithoutDebug },
    )
  }

  async load(files: Blob[], contextSize = 2048): Promise<void> {
    const gpuSupported = this.runtime.isSupportWebGPU()
    try {
      await this.runtime.loadModel(files, { n_ctx: contextSize, n_gpu_layers: gpuSupported ? 99 : 0 })
      this.usingGpu = gpuSupported
    } catch (gpuError) {
      if (!gpuSupported) throw gpuError
      await this.runtime.exit()
      this.runtime = this.createRuntime()
      try {
        await this.runtime.loadModel(files, { n_ctx: contextSize, n_gpu_layers: 0 })
        this.usingGpu = false
      } catch (cpuError) {
        const gpuReason = gpuError instanceof Error ? gpuError.message : String(gpuError)
        const cpuReason = cpuError instanceof Error ? cpuError.message : String(cpuError)
        throw new Error(`O modelo não carregou com WebGPU (${gpuReason}) nem em CPU (${cpuReason}).`)
      }
    }
  }

  async *chat(messages: LocalChatMessage[], maxTokens = 512): AsyncGenerator<string> {
    const stream = await this.runtime.createChatCompletion({
      messages: messages.map((message): ChatCompletionMessage =>
        message.role === 'user'
          ? { role: 'user', content: message.content }
          : message.role === 'assistant'
            ? { role: 'assistant', content: message.content }
            : { role: 'system', content: message.content },
      ),
      stream: true,
      max_tokens: maxTokens,
      temperature: 0.7,
    })
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content
      if (typeof content === 'string') yield content
    }
  }

  supportsWebGPU(): boolean {
    return this.usingGpu
  }

  async close(): Promise<void> {
    await this.runtime.exit()
  }
}
