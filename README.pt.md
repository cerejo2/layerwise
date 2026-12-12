<div align="center">

# Layerwise

**«Diz-me para que serve a peça. Eu encontro a orientação, as definições e os cortes para lá chegar, e explico-te porquê.»**

**[Experimentar](https://cerejo2.github.io/layerwise/)** · [English](README.md) · [Workflow](docs/WORKFLOW.md) · Estado: feito até à fase 7; seguem-se as impressões reais

![A landing page: um suporte de bobine impresso como foi desenhado parte-se por uma camada, em câmara lenta](docs/media/pt/film.gif)

</div>

---

## Porquê

O teu slicer até orienta a peça sozinho. Só não sabe *para que é que ela serve*.

Um gancho para pendurar um saco, um clip que tem de dobrar e uma figura que tem de ficar perfeita pedem, cada um, uma posição diferente na cama. Se a escolha falha, a peça parte pelas camadas, as faces ficam marcadas pelos suportes e vão horas de plástico para o lixo.

O Layerwise começa por uma pergunta, **para que serve a peça?**, e trabalha a partir da resposta.

## O que faz

- **Orientação por objetivo.** Resistência, acabamento, rapidez, menos material ou equilíbrio. Cada objetivo é avaliado em centenas de orientações possíveis.
- **Explica cada escolha.** *"Virada ao contrário: a face plana maior fica na cama e os suportes descem 38%."*
- **Mostra o que está a pensar.** A peça imprime-se no ecrã, camada a camada. Cópias-fantasma passam por centenas de orientações enquanto uma esfera se acende com as pontuações de cada uma. Depois a peça roda para o melhor lado, os suportes desaparecem e o contador corre até *−38%*.
- **Experimenta sem ficheiro.** Uma montra de peças de exemplo (um gancho, um suporte de parede, um clip, uma engrenagem) que podes rodar e testar logo.
- **Reconhece a peça (IA opcional).** Percebe o que é, para onde vai a força e que lado tem de ficar bonito. Tens uma IA gratuita com a tua conta (20 análises por dia), ou usas a tua chave (Claude, Gemini), ou corres tudo localmente com o Ollama. Sem IA, respondes a umas perguntas e pronto.
- **Escolhe o material, ou deixa-te escolher.** PLA, PETG, ABS, ASA, TPU, nylon, PC e misturas com fibra de carbono, conforme o objetivo e o sítio onde a peça vai ficar.
- **Recomenda definições.** Altura de camada, paredes, densidade e padrão de enchimento, suportes, brim e temperaturas, cada uma com o motivo numa linha.
- **Compara lado a lado.** As 3 melhores opções com tempo, gramas, custo, suportes, resistência e acabamento.
- **Divide peças grandes ou com muito desperdício.** Planos de corte com pinos ou cauda de andorinha, mas só quando dividir poupa mesmo tempo ou plástico.
- **Faz a peça no teu chat.** Junta o Layerwise como conector ao Claude, ao ChatGPT, ao Gemini ou ao Grok, entra na tua conta e pede uma peça por palavras: *"um gancho para uma mochila, parafuso M4, 8 cm"*. O chat faz a peça, encontra com o motor a melhor orientação, e um link abre-a aqui, pronta para imprimir. Corre no teu próprio plano, com um só endereço e sem chave: a página "A Layerwise no teu chat" da app (`#chat`) tem os passos para cada um. As mesmas ferramentas também correm no teu computador, para o Claude Desktop, o Claude Code, o Codex, o Gemini CLI, o Cursor e o VS Code ([configuração](packages/mcp/README.md), em inglês).
- **Funciona com qualquer slicer.** Exporta um 3MF já orientado com definições para o Bambu Studio, o OrcaSlicer e o PrusaSlicer, ou um STL orientado com uma folha de definições para o Cura e os outros.
- **Modo para serviços de impressão.** A loja define uma vez a impressora, os filamentos e os preços, e partilha o seu link. Os clientes abrem lá a peça, respondem às mesmas perguntas, recebem um orçamento em intervalo e enviam o trabalho, sem conta. A loja recebe-o numa fila (aceitar com um preço, imprimir, pronto, levantado) e abre cada trabalho na ferramenta com as respostas do cliente.
- **Conta num clique, ficheiros privados.** Entras com o Google, o GitHub ou um link por email, sem palavra-passe. Um ficheiro que abres corre no browser e não sai do teu computador, a não ser que escolhas uma IA na cloud ou o envies a uma loja pelo link dela, depois de um passo de consentimento que diz o que vai e por quanto tempo; a tua conta guarda só as peças que fazes no teu chat e a tua impressora.
- **Português e inglês.**

## Como usar

### 1. Diz-me para que serve

Abre o teu STL, 3MF ou OBJ, ou uma das minhas peças de exemplo. Escolhe o que importa mais e clica na face que leva a força; eu testo cerca de 200 posições e ponho a melhor na cama, com as minhas razões.

![Escolher resistência, clicar na face que leva o peso da prateleira e encontrar a melhor orientação: de lado, sem suporte](docs/media/pt/ask.gif)

### 2. Compara e leva-a para o teu slicer

Clica numa coluna para pôr essa posição na cama. O 3MF abre no PrusaSlicer, no OrcaSlicer ou no Bambu Studio com a peça já virada e as minhas definições; um STL com uma folha de definições serve para qualquer outro slicer.

![Pôr as opções 2 e 3 e a posição como foi carregada na cama, depois as minhas escolhas e as razões, depois guardar o 3MF](docs/media/pt/compare.gif)

### 3. Grande demais para a tua cama

Corto-a onde é estreita e longe das forças que marcaste, com furos para cavilhas, e dou a cada pedaço a sua melhor posição.

![Uma calha de prateleira de 360 mm que não cabe numa cama de 220 mm, cortada em duas com cavilhas](docs/media/pt/split.gif)

### 4. Ou faz a peça no teu chat

Junta o conector ao Claude, ao ChatGPT, ao Gemini ou ao Grok com um só endereço e pede uma peça por palavras. As peças que fizeres lá abrem aqui, como a calha acima.

![A página A Layerwise no teu chat: os passos para o ChatGPT, o Gemini e o Grok, e o endereço para copiar](docs/media/pt/chat.gif)

## Como funciona

```mermaid
flowchart LR
  A[O teu ficheiro] --> B[Reparar]
  B --> C[Para que serve?]
  C --> D[Avaliar orientações]
  D --> E[Dividir se compensar]
  E --> F[Definições]
  F --> G[Comparar top 3]
  G --> H[Exportar para o teu slicer]
```

O motor avalia cada orientação pelas saliências, pelo volume de suportes, pela forma como a força corre face às camadas, pela altura, pelo contacto com a cama, pela estabilidade e pelas faces que acabam em cima de suportes. O teu objetivo decide quanto pesa cada critério. A IA só *reconhece e pergunta*; quem decide é a geometria.

O desenho completo está em [WORKFLOW.md](docs/WORKFLOW.md) (em inglês).

## Design

O Layerwise tem de ser tão bom a olhar como a funcionar. Três regras seguram isto:

- **Na app, o movimento explica.** Cada animação diz alguma coisa sobre a tua peça: para onde vai a força, quanto custam os suportes, porque é que este lado fica para baixo. É na landing page que o movimento se pode exibir.
- **Um só canvas 3D.** A app desenha tudo num único canvas WebGL, para que uma peça com 500 mil triângulos continue fluida num portátil normal.
- **Tudo tem uma versão parada.** Com o movimento reduzido ligado, cada animação mostra só o frame final.
- **Sossego à volta da peça.** Cinzentos quentes e um só laranja para o que importa; a cor fica para a peça e para o mapa de pontuação. E fala contigo com simplicidade, na primeira pessoa.

Catálogo de animações, página de entrada e limites de performance: [WORKFLOW.md §5](docs/WORKFLOW.md) (em inglês).

## Suporte (previsto na v1)

| | |
|---|---|
| **Ficheiros** | STL, 3MF, OBJ (STEP mais tarde) |
| **Materiais** | PLA, PETG, ABS, ASA, TPU, PA, PC, misturas com fibra de carbono |
| **Exportação** | 3MF (Bambu Studio, OrcaSlicer, PrusaSlicer), STL + folha de definições (Cura e outros), relatório PDF |
| **IA** | A IA gratuita (Gemini, Groq ou OpenRouter, através do Layerwise), o Claude ou o Gemini com a tua chave, o Ollama (local) ou nenhuma |

## Roadmap

- [x] Fase 0: fundações
- [ ] Fase 1: motor de orientação v0 (+ teste real logo no início). *Motor, reparação de malhas, STL/OBJ/3MF e vista de depuração feitos. A comparação das 20 peças e o teste de resistência estão, para já, simulados ([comparação](docs/benchmark.md), [resistência](docs/validation-simulated.md), em inglês); seguem-se o OrcaSlicer a sério e impressões reais.*
- [ ] Fase 2: perguntas do objetivo + reconhecimento com IA. *O ecrã das perguntas está feito: clica numa face para lhe pôr uma força, marca as faces que se veem, ou deixa uma IA preencher as respostas para tu confirmares: a IA gratuita que vem com a conta, ou o Claude, o Gemini ou o Ollama. O teste de reconhecimento passa com respostas simuladas ([teste](packages/ai/src/doneWhen.test.ts)). Não foi corrido contra um modelo a sério, porque isso gasta créditos de API.*
- [x] Fase 3: materiais e definições. *Dez filamentos, o «escolhe por mim» a partir do objetivo, do sítio onde a peça vai ficar e da tua impressora, e as definições de slicer para começar, cada uma com o motivo em português e inglês. O filamento também muda a procura: o limite de saliência, o empeno e o TPU a fugir dos suportes. Os valores vêm das fichas técnicas; as impressões reais da fase 8 confirmam-nos.*
- [x] Fase 4: comparação e divisão. *As três opções e a posição como a carregaste lado a lado, com tempo, filamento e custo em intervalos ao teu preço por kg. Uma peça maior do que a mesa é cortada onde é mais estreita, longe das faces e forças que marcaste, em 2 ou 3 pedaços unidos por cavilhas (ou cola, onde a parede é fina demais); cada pedaço tem a sua posição, definições e estimativa, e a vista 3D mostra-os afastados. O teste passa em três peças grandes e três mesas ([teste da divisão](docs/split-check.md), em inglês): são as minhas medidas, não um slicer. As caudas de andorinha ficam para depois.*
- [x] Fase 5: exportação. *Um 3MF que abre no PrusaSlicer, no OrcaSlicer e no Bambu Studio já rodado e com as definições na peça; um STL com uma folha de definições que diz onde o Cura guarda cada uma; um relatório PDF para guardar ou enviar. Uma peça dividida vem num ZIP, um ficheiro por pedaço e um para as cavilhas. Os 43 ficheiros exportados são lidos corretamente ([teste da exportação](docs/export-check.md), em inglês) e fatiam nos três slicers com as definições que levam ([teste nos slicers](docs/slicer-check.md)): corridas reais pelas linhas de comando deles, ainda não uma impressão.*
- [ ] Fase 5b: um servidor MCP local, para a tua própria app de chat (Claude Desktop, Claude Code, Codex, Gemini CLI) usar o motor em qualquer plano, mesmo o gratuito. *Feito e testado: a app de chat arranca-o no teu computador, ele lê a peça do disco, dá as 3 melhores orientações com os motivos, as definições, a divisão, e escreve o 3MF ao lado da peça ([instalação](packages/mcp/README.md), em inglês). Falta perguntar a um chat real do Claude Desktop. Ainda não está no npm.*
- [ ] Fase 5c: o Layerwise nos conectores do Claude. *O Claude faz a peça a partir das tuas palavras, mostra-a na conversa na melhor orientação e abre-a na app para imprimir. Feito e no ar: o Claude escreve uma receita, o servidor constrói a peça e dá um link, e a app abre a peça a partir desse link; o servidor remoto com a verificação da conta, a entrada num clique (Google, GitHub ou um link por email), o passo de consentimento e "As minhas peças"; o cartão na conversa (a peça em 3D, as três melhores posições, "Abrir no Layerwise"), testado numa app de chat simulada. A seguir: ver o cartão no próprio Claude, o link por email para toda a gente e a entrada no diretório.*
- [ ] Fase 6: interface, animações, montra e landing page. *Feito: todas as animações do catálogo (a peça a imprimir-se, o enxame da procura com cópias-fantasma sobre uma esfera de pontuações, o antes → depois com o suporte poupado a contar, o pulso da reparação, a divisão a afastar os pedaços, a troca de objetivo), cada uma com uma versão parada para movimento reduzido; a montra de peças de exemplo; a página de entrada em 3D; um clip de 5 segundos para partilhar. A landing page (desde 2026-12-12): em filme, um suporte de bobine impresso como foi desenhado parte-se por uma camada; o scroll mostra porquê e imprime-o outra vez de lado; depois é a tua vez de o pôr em qualquer das 206 posições que o motor testou, e vês se cada uma aguenta. Os números são do motor e a quebra diz que é uma simulação. Os testes de acessibilidade e do Lighthouse passam ([limites](docs/phase6-budgets.md), em inglês). A seguir: os fps num portátil de referência e cinco pessoas que nunca o viram.*
- [ ] Fase 7: modo para serviços de impressão. *Feito: a página da loja (`#shop`) com as definições, o link, a pré-visualização do orçamento e a fila; o link da loja (`#s=<loja>`), onde a ferramenta usa a impressora e os filamentos da loja e dá o orçamento; o envio de um trabalho (o ficheiro comprimido, uma imagem, depois de um passo de consentimento) e a página de estado; uma limpeza diária 30 dias depois de o trabalho fechar. Testado ao vivo com uma loja descartável, e com o axe e o Lighthouse (acessibilidade 100 em todas as páginas novas). O CAPTCHA (Cloudflare Turnstile) está ligado no código, desligado até haver chave. A seguir: o teste do dono do link até "pronto", e o CAPTCHA ligado antes de um link ser público.*
- [ ] Fase 8: validação com impressões reais
- [ ] Fase 9: lançamento da v1.0

## Tecnologia

React + TypeScript (Vite), three.js (React Three Fiber), Manifold (WASM), Web Workers, Zustand, i18next e Tailwind. GSAP para as animações, React Bits para alguns componentes e Lenis para o scroll suave, só na landing page. Supabase para as contas (entrada num clique) e para o modo de serviços. Publicado como PWA estática.

## Desenvolvimento

Precisa do Node 24+ e do pnpm 12. O `pnpm dev` abre a app em `http://localhost:5173`:

- o primeiro ecrã, a landing: o filme, a história e a tua vez; larga uma peça em qualquer sítio para a abrir na ferramenta;
- `#ask`, a ferramenta: as perguntas, o cartão da IA, as três melhores orientações, as definições, a comparação, a divisão e a exportação;
- `#debug`, a vista de depuração do motor: o que foi reparado, todas as posições testadas e porque ficaram as três melhores;
- `#parts` (as peças que o teu chat fez para ti), `#chat` (o endereço do conector e os passos para cada chat), `#shop`, `#s=<loja>` e `#job=<id>` (o modo para serviços), `#privacy`.

As páginas da conta falam com o Supabase do projeto; `VITE_ACCOUNTS=off pnpm dev` abre a ferramenta sem conta, para trabalhar offline.

```bash
pnpm install
pnpm dev          # app em http://localhost:5173
pnpm test         # Vitest (motor + app)
pnpm lint         # ESLint
pnpm typecheck    # TypeScript
pnpm build        # build de produção
pnpm bench        # comparação simulada, teste da divisão e da exportação → docs/benchmark.md,
                  # docs/validation-simulated.md, docs/split-check.md, docs/export-check.md
pnpm showroom     # as posições da montra, calculadas pelo motor
pnpm slicer-check # abre os 3MF exportados no PrusaSlicer, no OrcaSlicer e no Bambu Studio reais
pnpm --filter layerwise-mcp build   # o servidor MCP local e o bundle do conector
```

Os testes de fluxo (Playwright, `pnpm e2e`) ainda não estão no repo; os ecrãs são verificados no browser com scripts do Playwright e à mão. As notas para quem contribui e para assistentes de IA estão no [CLAUDE.md](CLAUDE.md); os design tokens em [docs/design-system.md](docs/design-system.md).

## Atenção

O Layerwise sugere, não certifica. Não confies nele para peças em contacto com alimentos, peças médicas ou peças de segurança.

## Contribuir

Ideias, impressões de teste e peças partidas são todas bem-vindas. Abre uma issue com o modelo, o material, o que esperavas e o que aconteceu. Fotos ajudam muito.

## Licença

[Apache 2.0](LICENSE). Podes usar, alterar, construir em cima e até vender, desde que mantenhas o crédito: o ficheiro [NOTICE](NOTICE) tem de acompanhar cada cópia e cada versão modificada, e os ficheiros alterados têm de dizer que o foram.

---

<div align="center">
Feito por <a href="https://cerejo2.github.io/cv">Rodrigo Cerejo</a> · Cerejo
</div>
