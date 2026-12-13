# NÔMADE

**Inteligência local, portátil e privada.**

NÔMADE é um app web progressivo para conversar com motores locais, organizar ideias em memória de grafo e manter seus dados no navegador. O projeto está em fase inicial: o conector Ollama funciona; os outros motores e ferramentas ainda não estão implementados.

## O que já funciona

- Interface responsiva em português, instalável como PWA.
- Sala de Pensamento com grafo 3D interativo: arraste para girar, use o scroll para aproximar e selecione nós para reforçar, suavizar, conectar ou podar.
- Memórias guardadas localmente no IndexedDB; conversas e preferências guardadas no armazenamento local do navegador.
- Conector Ollama com descoberta de modelos e respostas em streaming.
- Modo demonstração sem motor conectado e shell do app disponível offline após a primeira carga.
- Indicador de conectividade e detecção básica de memória do dispositivo quando o navegador expõe essa informação.

## Executar localmente

Requisitos: Node.js 20+ e npm.

```bash
npm install
npm run dev
```

Abra `http://localhost:5173`. Para uma versão de produção:

```bash
npm run build
npm run preview
```

O diretório `dist/` pode ser hospedado em qualquer servidor estático com HTTPS. O deploy do repositório no GitHub Pages é feito pelo workflow após cada push à branch `main`. O service worker e a instalação PWA exigem HTTPS em produção; `localhost` é permitido para desenvolvimento.

Para instalar no celular, abra `https://michaeldouglassampaiocosta-spec.github.io/Nomade-ai/` no Chrome e escolha **Instalar app** ou **Adicionar à tela inicial** no menu do navegador.

## Conectar o Ollama

Instale e inicie o Ollama, baixe um modelo e permita a origem onde o app está aberto:

```bash
ollama pull qwen2.5
OLLAMA_ORIGINS="http://localhost:5173" ollama serve
```

No app, abra **Motores**, informe o endereço do Ollama e escolha **Procurar modelos disponíveis**. Em outro dispositivo, use o endereço de rede do computador e inclua a origem real do app em `OLLAMA_ORIGINS`. Reinicie o Ollama depois de alterar essa configuração. A configuração para expor um servidor na rede local deve ser feita conscientemente pelo usuário.

## Conectar llama.cpp ou API compatível

Na aba **Motores**, escolha **llama.cpp / API compatível** e informe a base da API, por exemplo `http://192.168.1.20:8080`. Depois clique em **Importar modelos da API**. O servidor precisa oferecer `GET /v1/models` e streaming em `POST /v1/chat/completions`.

## Privacidade e limites

O NÔMADE não inclui modelos e não usa uma API de nuvem. Sem motor conectado, o chat só registra a interação e apresenta uma resposta demonstrativa — não é geração de texto por IA. Com Ollama, as mensagens são enviadas diretamente ao endereço de motor configurado; use apenas um servidor em que confia. O app não sincroniza nem envia conversas para um servidor NÔMADE.

O app ainda não tem conector para llama.cpp, APIs OpenAI-compatíveis ou WebLLM; não executa ferramentas do sistema e não detecta automaticamente todos os recursos de hardware. A disponibilidade offline depende de os arquivos do app terem sido carregados e armazenados pelo service worker. Um PWA não consegue instalar ou executar o Ollama por conta própria.

## Desenvolvimento

```bash
npm run build
```

O comando compila e valida os tipos TypeScript antes de gerar o app de produção.
