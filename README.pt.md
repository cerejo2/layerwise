<div align="center">

# Layerwise

**«Diz-me para que serve a peça. Eu encontro a orientação, as definições e os cortes para lá chegar, e explico-te porquê.»**

**[Experimentar](https://cerejo2.github.io/layerwise/)** · [English](README.md) · [Workflow](docs/WORKFLOW.md) · Estado: fase 1, o motor (v0.2)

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
- **Funciona com qualquer slicer.** Exporta um 3MF já orientado com definições para o Bambu Studio, o OrcaSlicer e o PrusaSlicer, ou um STL orientado com uma folha de definições para o Cura e os outros.
- **Modo para serviços de impressão.** A loja define uma vez a impressora, os filamentos e os preços, e partilha o seu link. Os clientes abrem lá a peça, respondem às mesmas perguntas, recebem um orçamento em intervalo e enviam o trabalho, sem conta. A loja recebe-o numa fila (aceitar com um preço, imprimir, pronto, levantado) e abre cada trabalho na ferramenta com as respostas do cliente.
- **Conta num clique, ficheiros privados.** Entras com o Google, o GitHub ou um link por email, sem palavra-passe. Um ficheiro que abres corre no browser e não sai do teu computador, a não ser que escolhas uma IA na cloud ou o envies a uma loja pelo link dela, depois de um passo de consentimento que diz o que vai e por quanto tempo.
- **Português e inglês.**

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
| **IA** | Claude, Gemini, Ollama (local) ou nenhuma |

## Roadmap

- [x] Fase 0: fundações
- [ ] Fase 1: motor de orientação v0 (+ teste real logo no início). *Motor, reparação de malhas, STL/OBJ/3MF e vista de depuração feitos. A comparação das 20 peças e o teste de resistência estão, para já, simulados ([comparação](docs/benchmark.md), [resistência](docs/validation-simulated.md), em inglês); seguem-se o OrcaSlicer a sério e impressões reais.*
- [ ] Fase 2: perguntas do objetivo + reconhecimento com IA. *O ecrã das perguntas está feito: clica numa face para lhe pôr uma força, marca as faces que se veem, ou deixa o Claude, o Gemini ou o Ollama preencher as respostas para tu confirmares. O teste de reconhecimento passa com respostas simuladas ([teste](packages/ai/src/doneWhen.test.ts)). Não foi corrido contra um modelo a sério, porque isso gasta créditos de API.*
- [x] Fase 3: materiais e definições. *Dez filamentos, o «escolhe por mim» a partir do objetivo, do sítio onde a peça vai ficar e da tua impressora, e as definições de slicer para começar, cada uma com o motivo em português e inglês. O filamento também muda a procura: o limite de saliência, o empeno e o TPU a fugir dos suportes. Os valores vêm das fichas técnicas; as impressões reais da fase 8 confirmam-nos.*
- [x] Fase 4: comparação e divisão. *As três opções e a posição como a carregaste lado a lado, com tempo, filamento e custo em intervalos ao teu preço por kg. Uma peça maior do que a mesa é cortada onde é mais estreita, longe das faces e forças que marcaste, em 2 ou 3 pedaços unidos por cavilhas (ou cola, onde a parede é fina demais); cada pedaço tem a sua posição, definições e estimativa, e a vista 3D mostra-os afastados. O teste passa em três peças grandes e três mesas ([teste da divisão](docs/split-check.md), em inglês): são as minhas medidas, não um slicer. As caudas de andorinha ficam para depois.*
- [ ] Fase 5: exportação
- [ ] Fase 5b: um servidor MCP local, para o teu próprio chat do Claude usar o motor em qualquer plano, mesmo o gratuito
- [ ] Fase 6: interface, animações, montra e landing page
- [ ] Fase 7: modo para serviços de impressão. *Feito: a página da loja (`#shop`) com as definições, o link, a pré-visualização do orçamento e a fila; o link da loja (`#s=<loja>`), onde a ferramenta usa a impressora e os filamentos da loja e dá o orçamento; o envio de um trabalho (o ficheiro comprimido, uma imagem, depois de um passo de consentimento) e a página de estado; uma limpeza diária 30 dias depois de o trabalho fechar. Testado ao vivo com uma loja descartável. A seguir: o teste do dono do link até "pronto", as verificações de acessibilidade e o CAPTCHA antes de um link ser público.*
- [ ] Fase 8: validação com impressões reais
- [ ] Fase 9: lançamento da v1.0

## Tecnologia

React + TypeScript (Vite), three.js (React Three Fiber), Manifold (WASM), Web Workers, Zustand, i18next e Tailwind. GSAP para as animações, React Bits para alguns componentes e Lenis para o scroll suave, só na landing page. Supabase opcional para o modo de serviços (contas e fila). Publicado como PWA estática.

## Desenvolvimento

Precisa do Node 24+ e do pnpm 12. Para já tens dois ecrãs. `http://localhost:5173/#ask` é o ecrã das perguntas: abre uma peça de teste ou o teu STL, OBJ ou 3MF, diz para que serve a peça (ou liga uma IA) e recebe as três melhores orientações, com as definições para as imprimir. Se a peça não couber na tua mesa, mostra onde a cortar e como juntar os pedaços. `#debug` é a vista de depuração do motor: o que foi reparado, todas as posições testadas e porque ficaram as três melhores.

```bash
pnpm install
pnpm dev          # app em http://localhost:5173
pnpm test         # Vitest (motor + app)
pnpm lint         # ESLint
pnpm typecheck    # TypeScript
pnpm build        # build de produção
pnpm bench        # comparação simulada e teste da divisão → docs/benchmark.md,
                  # docs/validation-simulated.md, docs/split-check.md
```

Os testes de fluxo (Playwright, `pnpm e2e`) chegam com o primeiro fluxo a sério, na Fase 2. As notas para quem contribui e para assistentes de IA estão no [CLAUDE.md](CLAUDE.md); os design tokens em [docs/design-system.md](docs/design-system.md).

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
