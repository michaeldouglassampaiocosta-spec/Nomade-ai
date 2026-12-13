# Guia de primeiros passos do NÔMADE

Este guia explica como encontrar o projeto no GitHub, abrir o aplicativo e preparar o primeiro motor de IA. Não é preciso ter uma conta do GitHub para abrir o app público.

## 1. Entrar no GitHub e encontrar o projeto

1. Abra o navegador do celular ou do computador.
2. Acesse [github.com](https://github.com).
3. Para apenas consultar o projeto, não precisa entrar em uma conta. Se já tiver uma conta e quiser usá-la, toque em **Sign in / Entrar** e informe seus dados.
4. Abra a página do repositório: [NÔMADE no GitHub](https://github.com/michaeldouglassampaiocosta-spec/Nomade-ai).
5. Essa página mostra os arquivos e as alterações do projeto. Ela não é a tela de conversa do NÔMADE.

## 2. Abrir o aplicativo

1. No navegador, abra este endereço: [Abrir o NÔMADE](https://michaeldouglassampaiocosta-spec.github.io/Nomade-ai/).
2. Na primeira vez, conecte-se à internet e espere a página terminar de carregar.
3. Você verá a tela **Conversas**. O app pode abrir sem um motor conectado, mas nesse caso ainda não consegue gerar respostas de IA.

## 3. Instalar no celular Android

1. Abra o link do aplicativo no **Google Chrome**.
2. Toque no menu **⋮** do Chrome.
3. Escolha **Instalar app** ou **Adicionar à tela inicial**. O nome da opção pode variar conforme o celular.
4. Confirme a instalação.
5. Depois, toque no ícone **NÔMADE** na tela inicial do celular para abrir o app.

Se a opção de instalação não aparecer, atualize a página uma vez e procure **Adicionar à tela inicial** no menu do navegador.

## 4. Abrir ou instalar no computador

1. Abra o link do aplicativo no Chrome ou Edge.
2. Para instalar, clique em **Instalar app** na tela do NÔMADE ou use a opção de instalação do navegador.
3. Para apenas experimentar, deixe o app aberto nessa aba. Não é necessário instalar.

## 5. Carregar seu primeiro modelo GGUF

O NÔMADE não vem com modelos de IA incluídos. Você precisa escolher um arquivo GGUF que já tenha no aparelho.

1. No aplicativo, abra **Motores**.
2. Escolha **GGUF no aparelho**.
3. Toque em **Escolher GGUF no celular ou computador**.
4. Selecione o arquivo `.gguf`. Se o modelo estiver dividido em várias partes, selecione todas as partes juntas.
5. Aguarde até aparecer que o modelo está carregado e pronto.
6. Volte para **Conversas**, escreva uma mensagem e toque em enviar.

O arquivo é lido e guardado pelo navegador neste aparelho; não é enviado ao GitHub. Modelos grandes precisam caber no armazenamento e na memória disponíveis. Se o navegador não conseguir carregar o modelo, tente uma quantização menor ou um aparelho mais potente.

## 6. Usar sem internet depois

Depois que a página carregar pelo menos uma vez e o GGUF estiver salvo e carregado, você pode abrir o NÔMADE novamente sem internet. O funcionamento depende do espaço livre e dos limites do navegador. Não desinstale o app nem apague os dados do site antes de fazer um backup, pois isso pode apagar a memória local e o modelo salvo.

## Se o aplicativo mostrar “Nenhum motor pronto”

Isso significa que nenhum modelo GGUF está carregado e nenhuma API foi conectada. Volte à etapa 5 para escolher um GGUF. A opção **Priorizar APIs conectadas** só usa APIs que você mesmo configurou em **Motores**.

Se a página do aplicativo não abrir ou mostrar uma versão antiga, confira o estado do deploy em **Actions** no repositório do GitHub e tente novamente depois que o deploy terminar.
