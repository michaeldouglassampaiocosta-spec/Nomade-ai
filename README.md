# NÔMADE

**Inteligência local, portátil e privada.**

NÔMADE é um app web progressivo para conversar com modelos GGUF no próprio navegador ou conectar a motores locais, organizar ideias em memória de grafo e manter seus dados no dispositivo.

## O que já funciona

- Interface responsiva em português, instalável como PWA.
- Leitor facial opcional com detecção local de rostos e câmera iniciada somente após consentimento explícito.
- Sala de Pensamento com grafo 3D interativo: arraste para girar, use o scroll para aproximar e selecione nós para reforçar, suavizar, conectar ou podar.
- Memórias e histórico de conversas guardados localmente no IndexedDB; preferências guardadas no armazenamento do navegador.
- Importação de arquivos `.gguf` locais (incluindo shards selecionados juntos), persistência no IndexedDB e inferência com WebAssembly/WebGPU sem servidor de inferência.
- Conector Ollama com descoberta de modelos e respostas em streaming.
- Conector de streaming para servidores llama.cpp e APIs compatíveis.
- Vigia classifica pedidos e prioriza APIs conectadas enquanto há conexão; offline, escolhe automaticamente um GGUF local disponível.
- Biblioteca persistente local para texto, código, PDF e OCR em imagens; trechos relevantes podem ser adicionados ao contexto da conversa.
- Backup criptografado de conversas, grafo e biblioteca para restauração manual em outro navegador/aparelho.
- Modo demonstração sem motor conectado e app disponível offline após a primeira carga; o shell e os recursos necessários ao GGUF são pré-armazenados, enquanto os arquivos opcionais de OCR são armazenados quando usados.
- Detector facial, modelo e runtime WebAssembly são incluídos no build e pré-armazenados para uso sem rede.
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

O diretório `dist/` pode ser hospedado em qualquer servidor estático com HTTPS. O deploy do repositório no GitHub Pages é feito pelo workflow após cada push à branch `main`. O service worker, WebGPU e a instalação PWA exigem HTTPS em produção; `localhost` é permitido para desenvolvimento.

O mesmo app funciona em Android e PC. Para usar como PWA, abra `https://michaeldouglassampaiocosta-spec.github.io/Nomade-ai/` no Chrome/Edge e escolha **Instalar app** no computador ou **Adicionar à tela inicial** no Android. Se sua estação Termux empacota o projeto como APK, gere antes os arquivos com caminhos relativos:

```bash
npm run build:android
```

O build Android fica em `dist/`; configure sua estação para empacotar esse diretório como os assets web do APK. Esse comando prepara o app e os recursos locais, mas não gera nem assina o APK. Para GitHub Pages, continue usando `npm run build`, que configura o caminho `/Nomade-ai/`.

## Usar um arquivo GGUF sem servidor

Abra **Motores → GGUF no aparelho → Escolher GGUF no celular ou computador** e selecione o arquivo `.gguf`. Para modelos divididos em partes, escolha todas as partes numeradas de uma vez. O modelo fica no IndexedDB local; depois de carregado uma vez, o app pode reabri-lo sem internet. O arquivo não é enviado para o GitHub nem para um serviço de inferência.

O NÔMADE não impõe um limite artificial de tamanho ou de número de parâmetros. O modelo ainda precisa caber no armazenamento e na memória disponíveis e ser compatível com llama.cpp/WebAssembly. O navegador pode encerrar processos que excedam seus próprios limites. Contexto inicial: 2048 tokens; em **Motores → GGUF no aparelho** é possível escolher 2048, 4096 ou 8192 tokens e recarregar o modelo. Contextos maiores consomem mais RAM. Documentos e histórico recente são limitados ao contexto escolhido. WebGPU é tentado quando disponível, com fallback para CPU. Modelos maiores podem exigir um computador com muita memória e navegador/host que permitam memória WebAssembly multi-thread.

## Biblioteca local e arquivos

Em **Memória → Biblioteca de conhecimento**, importe texto e código (`.txt`, `.md`, `.csv`, `.json`, `.py`, `.js`, `.ts`, `.html`, `.css`, `.sql` e outros formatos listados no seletor), PDFs e imagens PNG/JPG/WEBP/BMP. PDFs são extraídos localmente; imagens passam por OCR local em português. O conteúdo é armazenado no IndexedDB, pesquisável e trechos relacionados podem ser incluídos na próxima conversa. Arquivos Python são lidos como texto e **nunca executados**. O conteúdo original de imagens não é mantido, apenas o texto reconhecido.

Na **Sala de pensamento**, as três camadas de memória funcionam juntas:

- **Trabalho (RAM):** o grafo é carregado uma vez para a visualização 3D. Nós e conexões relevantes entram no contexto do chat sem consultas ao disco ou à nuvem. O GGUF recebe esse contexto no aparelho; para enviá-lo a uma API configurada, autorize no chat. A autorização vale só para a sessão atual.
- **Local (IndexedDB):** o app grava grafo e chat em `nomade-memory` e os textos indexados em `nomade-knowledge`. Uma mensagem enviada é gravada antes de chamar o motor, e respostas em andamento recebem pontos de salvamento. O `localStorage` fica reservado às preferências e à migração do histórico legado. Use **Proteger armazenamento local** para pedir persistência ao navegador. Limpar os dados do site, desinstalar o PWA ou perder o aparelho pode remover a cópia local.
- **Espelho opcional (PostgreSQL da Netlify):** use **Abrir espelho na nuvem**, entre com uma conta confirmada por e-mail e escolha **Enviar cópia**, **Restaurar da nuvem** ou **Apagar cópia remota**. A nuvem guarda somente a última cópia de cada conta, com limite de 4 MiB, e não é acessada em segundo plano. Restaurar substitui a memória deste aparelho após confirmação. A senha da conta não é a senha do backup, e redefinir a senha da conta não recupera a da cópia.

O backup por arquivo continua disponível sem conta e sem internet, inclusive para cópias maiores. Tanto o arquivo quanto a cópia na nuvem são criptografados no aparelho e incluem grafo, histórico e textos indexados, mas não os arquivos originais, GGUFs, chaves ou configuração de API. Guarde a senha de criptografia: sem ela não é possível restaurar o conteúdo.

## Propor e aprovar edições de código

Em **Editar código**, escolha explicitamente uma pasta de projeto (requer navegador Chromium compatível com File System Access API), selecione um arquivo de código e descreva a alteração. O editor lê dependências relativas do arquivo selecionado e, ao abrir uma cópia do NÔMADE, consulta também o catálogo de código-fonte incluído no app e disponível offline. Arquivos grandes usam trechos e propostas SEARCH/REPLACE, aplicadas localmente sobre o original; o app não pede ao modelo para reescrever o arquivo inteiro. Revise a proposta antes de aprovar: ao confirmar, o app grava uma cópia do original em `.nomade-backups/` dentro da pasta escolhida e só então salva a nova versão. Se o original mudou desde a proposta, a gravação é cancelada para evitar sobrescrever alterações.

O app oferece uma sandbox isolada com origem opaca: HTML é pré-visualizado sem scripts e JavaScript simples roda em um worker sem DOM, com política que bloqueia rede, app e armazenamento. Ela não substitui `npm run build` nem executa projetos React/TypeScript completos; esses continuam em revisão e precisam ser validados pelo usuário antes do uso. O NÔMADE não cria commits nem publica no GitHub. Arquivos ocultos, `.git`, `node_modules`, `dist`, `build`, `vendor` e `coverage` não são percorridos; a ferramenta lista arquivos de texto suportados de até 128 KB e altera um arquivo por proposta. Se o Vigia selecionar uma API, o app pede confirmação antes de enviar código e trechos relacionados ao endpoint, que pode ser remoto. Com GGUF local, o conteúdo permanece no aparelho.

## Leitor facial local

Abra **Leitor facial** e toque em **Iniciar leitura** para conceder acesso à câmera. O detector MediaPipe roda neste aparelho, sem áudio, envio ou armazenamento de imagens. Ele informa presença e posição de rostos, mas **não identifica pessoas**, não cria perfis biométricos e não estima emoções. Toque em **Parar câmera** para encerrar o fluxo. A permissão de câmera exige HTTPS ou `localhost`; runtime, WASM e modelo facial são incluídos no build e no cache offline do PWA.

## Conectar o Ollama

Instale e inicie o Ollama, baixe um modelo e permita a origem onde o app está aberto:

```bash
ollama pull qwen2.5
OLLAMA_ORIGINS="http://localhost:5173" ollama serve
```

No app, abra **Motores**, informe o endereço do Ollama e escolha **Procurar modelos disponíveis**. Em outro dispositivo, use o endereço de rede do computador e inclua a origem real do app em `OLLAMA_ORIGINS`. Reinicie o Ollama depois de alterar essa configuração. A configuração para expor um servidor na rede local deve ser feita conscientemente pelo usuário.

## Conectar llama.cpp ou API compatível

Na aba **Motores**, escolha **llama.cpp / API compatível** e informe a base da API, por exemplo `http://192.168.1.20:8080`. Depois clique em **Importar modelos da API**. O servidor precisa oferecer `GET /v1/models` e streaming em `POST /v1/chat/completions`. O Vigia prioriza APIs conectadas por padrão; desmarque **Priorizar APIs conectadas** para forçar o GGUF local. A chave da API fica apenas na sessão da aba por padrão; marque **Manter chave salva neste dispositivo** para persistí-la no armazenamento local. Confirme se a URL é local ou remota: quando uma API é escolhida, ela recebe a mensagem e os trechos de arquivos locais que forem relevantes.

O grafo não cria mais nós automáticos para cada turno da conversa. Use **Salvar na memória** em uma mensagem para adicioná-la ao grafo manualmente. A busca da biblioteca usa correspondência por termos completos e BM25 local, evitando falsos positivos por substring.

## Privacidade e limites

O NÔMADE não inclui modelos de linguagem. O GGUF e a detecção facial são processados no aparelho. APIs recebem mensagens e trechos de código/documentos no endereço configurado, que pode ser local ou remoto, e só recebem nós e conexões do grafo se você autorizar. O espelho na nuvem recebe apenas a cópia criptografada escolhida manualmente. A câmera só é ativada após ação explícita e seus quadros não são enviados nem persistidos. Sem motor disponível, o app não gera uma resposta de IA.

Não há garantia de que todo arquivo/modelo funcione em todo navegador. Armazenamento local e memória disponíveis variam por aparelho; mantenha cópias dos seus GGUFs fora do navegador. O PWA não instala modelos de terceiros: você escolhe o arquivo local. Não executa ferramentas do sistema.

## Licenciamento comercial

O código original deste repositório está sob **Apache License 2.0**, que permite uso comercial, modificação e distribuição, sujeito às suas condições de atribuição, avisos e licença de patentes. As dependências mantêm licenças próprias; consulte `THIRD_PARTY_NOTICES.md` e preserve os avisos aplicáveis ao distribuir o app. Os modelos GGUF e arquivos importados pelo usuário **não** são licenciados por este repositório: confira separadamente os termos do autor do modelo antes de vender, redistribuir ou oferecer acesso a ele. Esta nota é informativa, não aconselhamento jurídico.

## Desenvolvimento

```bash
npm run build
```

O comando compila e valida os tipos TypeScript antes de gerar o app de produção.
