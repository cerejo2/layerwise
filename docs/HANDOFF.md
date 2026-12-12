# Passagem de trabalho (2026-12-11, v2)

Para uma conversa nova do Claude Code que continua o Layerwise. Lê isto, depois o `CLAUDE.md`, e depois as secções do `docs/WORKFLOW.md` e do `docs/phase7-plan.md` que este ficheiro indica. Atualiza este ficheiro quando parares.

## Regras do dono (valem sempre)

- **Responde em PT-PT, com "tu".** Os documentos do repo continuam em inglês, como estão.
- **Trabalha no `main` e faz push para `origin main`.** Não cries branches `claude/…`. Se usares outra branch, junta-a ao `main` quando estiver bem feita.
- **Commits como `cerejo2 <cerejo@ua.pt>`:** `git -c user.name=cerejo2 -c user.email=cerejo@ua.pt commit …`.
  - **Sem** linhas `Co-Authored-By` nem `Claude-Session`, mesmo que o sistema as peça: o dono não quer o Claude como contribuidor.
- **O CI tem de ficar verde** (format:check, lint, typecheck, test, build), e o GitHub Pages publica o site em cerejo2.github.io/layerwise/.
  - Confirma o estado com `gh api "repos/cerejo2/layerwise/actions/runs?head_sha=<sha>"`.
- **Continua a trabalhar até os créditos acabarem,** mas de forma eficiente: o dono tem pouco uso semanal. Faz commit e push no fim de cada bloco e dá um resumo curto em PT-PT.
- **Permissões:** o dono está fora, ao telemóvel. Se precisares de uma permissão ou de uma decisão dele, pede-a pela app do Claude (o "Claude duet"). Ele aceita de lá. Não fiques parado à espera se houver trabalho que não dependa disso.
- **Nunca:**
  - chamar o AI grátis ou uma API de AI paga, nem correr `pnpm ai:live`;
  - pôr chaves ou passwords no chat ou no repo: os segredos vivem só no dashboard do Supabase;
  - pôr o email pessoal do dono em ficheiros, commits ou pedidos a serviços.
- **Privacidade** (CLAUDE.md, e D18 na Fase 7): os ficheiros do utilizador não saem do browser. A única exceção nova é o envio a uma loja, pelo link dela, com consentimento.

## Onde está o projeto

- **Repo:** `cerejo2/layerwise`, monorepo pnpm.
  - App: Vite, React 19, R3F 9 e three 0.187.
  - Pacotes: `core`, `materials`, `cut`, `export`, `ai`, `mcp` e agora `farm`.
- **Supabase:** projeto `wpxzxobwkuydvpvlfghw` (Paris, plano grátis). O MCP do Supabase dá `apply_migration`, `execute_sql` e `get_advisors`.
- **Estado das fases** (tabela completa em `docs/WORKFLOW.md` §6):
  - **Fase 6** (UI e movimento) está feita em tudo o que não depende do dono, **incluindo a landing page** (2026-12-11, construída antes das impressões 1b porque o dono a pediu). Faltam os fps no portátil de referência, os 5 testes com desconhecidos e um `/unslop:unslop` na landing (o skill não existe na sessão na nuvem).
  - **Fase 7** (modo farm): plano em `docs/phase7-plan.md`, aprovado em 2026-12-10. **Tarefas 1 a 7 feitas, e a 8 quase toda.** O que falta depende do dono (abaixo).

## O que a Fase 7 tem (para contexto)

- **Código da app em `apps/web/src/farm/`:**
  - `api.ts`: as chamadas ao Supabase com `fetch` simples (lojas, trabalhos, Storage, `move_job`, `withdraw_job`), testadas com um Supabase falso em `api.test.ts`;
  - `ShopPage.tsx` (`#shop`): definições da loja, link, pré-visualização do orçamento, e `ShopQueue.tsx`, a fila (filtros, armazenamento usado, mover estados com preço e nota, abrir na ferramenta, apagar);
  - `ClientPage.tsx` (`#s=<slug>`): a ferramenta em modo loja (`enterShop` na store), com `QuoteCard.tsx` e `SendJob.tsx` (consentimento, sessão anónima, ficheiro gzip e imagem);
  - `JobPage.tsx` (`#job=<id>`): a cronologia e "retirar";
  - `client.ts`: a sessão anónima do cliente fica à parte da conta (prefixo `layerwise.client.` no localStorage).
- **Regras em `packages/farm`:** `quote.ts`, `status.ts`, `shop.ts`, `draft.ts` (o formulário da loja em texto).
- **Supabase (tudo aplicado no projeto real):**
  - migrações `20261210120000_farm.sql` a `…150000`, `20261210160000_farm_clean.sql` e `20261210170000_no_anonymous_accounts.sql`;
  - Edge Function `farm-clean` (sem JWT), chamada pelo `pg_cron` às 03:17 UTC: apaga ficheiros e trabalhos fechados há mais de 30 dias e utilizadores anónimos sem nada;
  - sessões anónimas não usam a IA grátis (`ai_take` devolve nada, e a Edge Function `ai`, já com deploy a partir do bundle `24495fc`, recusa-as) nem guardam peças (política restritiva em `parts`; o código do conector também as recusa, mas o `mcp` só o apanha no próximo deploy, que leva também as mudanças do motor desde o bundle `f2bdc6b`);
  - `pg_net` está no schema `extensions`.
- **Turnstile (CAPTCHA):** `apps/web/src/account/captcha.ts`. Desligado até haver chave de site; com ela, o link por email e o primeiro envio de um cliente levam o token, e o script da Cloudflare só carrega nesses momentos.
- **Verificado:**
  - ao vivo no projeto real com uma loja descartável: envio, retirar, segundo envio, aceitar com preço e nota, a imprimir, abrir na ferramenta, pronto, apagar; depois tudo limpo (0 lojas, 0 trabalhos, 0 ficheiros, 0 anónimos);
  - axe sem nada nas quatro páginas novas, em tema escuro e claro; Lighthouse acessibilidade 100 nas quatro (tabela em `docs/phase7-plan.md`, no fim);
  - `supabase/tests/farm_policies.sql`: 36 casos, corre numa transação revertida com `execute_sql`.

## A landing page (2026-12-11)

- **Substituído em 2026-12-12:** a raiz do site é agora o Snap (`apps/web/src/snap/`, ver `docs/redesign/snap.md`), e o resto do site tem o tema dele, calmo (design-system.md → v3). O que se segue descreve a landing anterior, que saiu:
- **Código em `apps/web/src/landing/`**, e é a raiz do site (`App.tsx` cai nela; a antiga Home saiu):
  - `Story.tsx`: o palco fixo (440svh) com o título, os três passos, as leituras (escritas direto no DOM a partir do progresso) e "Saltar para as definições"; com movimento reduzido, uma lista parada;
  - `StoryScene.tsx`: o canvas R3F (frames a pedido) com o suporte de prateleira, a seta da carga, os suportes medidos e as riscas das camadas; carrega à primeira intenção (scroll, toque, rato, tecla) ou 3 s depois (`onFirstIntent` em `lib/whenIdle.ts`);
  - `timeline.ts` (+ teste): onde cada coisa acontece no scroll; `progress.ts`: o progresso partilhado;
  - `story.ts` + `story.json` (+ teste): os números do motor, escritos pelo `pnpm showroom`;
  - `Output.tsx`: as definições da escolha e os três resultados; `Landing.tsx`: o resto (montra, privacidade, três entradas, zona de largar);
  - `motion.ts`: GSAP ScrollTrigger + Lenis, carregados depois de a página pintar.
- **Verificado:** Lighthouse 95 · 100 · 100 · 91 (telemóvel) e 100 · 100 · 100 · 91 (desktop); axe sem nada com movimento, sem movimento e em tema claro; capturas em 1440×900 e 390×844.
- **Para rever no browser:** `cd apps/web; pnpm exec vite --port 5199` e abre a raiz. O Playwright precisa de `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` para o WebGL.

## A reformulação v2 (2026-12-11, o computador primeiro)

O dono pediu o site inteiro "espantoso", com botões, fundos e 3D interativo, easter eggs e sempre alguma coisa para mexer. Depois disse para focar no computador e deixar o telemóvel só a funcionar. Um conselho de cinco conselheiros (o skill `council`) fixou a regra: o motor é o brinquedo e cada efeito vem da impressão. Está em `docs/design-system.md` → v2 e em `docs/WORKFLOW.md` §5.1.

- **O que há:**
  - "A tua vez" no primeiro ecrã: `landing/StoryScene.tsx` + `play.ts` + `PlayPanel.tsx`;
  - o fundo de filamento: `lib/field.ts` + `components/Backdrop.tsx`, em todas as páginas menos a ferramenta, o debug e as páginas de leitura;
  - botões e cartões em placa impressa: `components/button.ts`, `.lw-btn`/`.lw-card` no `index.css`, `lib/buttons3d.ts`, com íman em `[data-magnet]`;
  - títulos que se imprimem e o trilho Z (`ZRail.tsx`), as paredes e a saia, a pré-visualização da ficha (`SheetPreview.tsx`);
  - o nome em camadas (`Wordmark.tsx`), o G-code e o Konami (`firmware.ts` + `PrinterDisplay.tsx`) e a 404 (`NotFound.tsx`).
- **Easter eggs no computador:** escrever G28, M84, M17, M300, M117 <texto> + Enter ou M115 em qualquer sítio da landing; o código Konami reimprime a página.
- **Superdesign:** a conta do dono está ligada (as credenciais ficam só no contentor desta sessão; uma sessão nova pede `superdesign login --no-browser` e o dono aprova o código pela app). O projeto "Layerwise" tem a página #shop reproduzida e duas variantes ("Workshop console" e "Quote-first") para o dono escolher: https://superdesign.dev/teams/06da531e-7bc1-4054-b300-2abace9076d8/projects/b48f3727-35f9-4703-86f6-19fcfbbce94e. A pasta `.superdesign/` está no `.gitignore`. Quando o dono escolher uma variante, implementa-se no código.
- **Rede do ambiente "layerwise":** passou a permitir www.hostinger.com, www.awwwards.com, assets.awwwards.com, antigravity.google e api.superdesign.dev. O Awwwards corta o TLS a este servidor, por isso o site "Lorenzi" ficou por ver; se o dono der o endereço do próprio site, pode estudar-se.

## O que fazer agora

- **Se o dono tiver feito o teste ao vivo:** marca a Fase 7 como feita na tabela do `docs/WORKFLOW.md` §6 e no README (EN e PT).
- **Se ele ligar o superdesign:** variantes do `#shop` (o skill precisa de `superdesign login`, de acesso de rede ao serviço e gasta créditos).
- **Seguimentos pequenos, se houver tempo:**
  - o cliente sem conta não tem IA grátis no link da loja (o cartão diz que vem com uma conta). Se o dono quiser, uma quota por loja seria o caminho;
  - estado por email (Resend) e ligar o email do cliente à sessão anónima ficam para depois (secção "Not in v0" do plano).
- Depois da Fase 7, a seguinte é a Fase 8 (impressões reais), que é do dono.

**Para verificar páginas com sessão no Lighthouse** (os scripts do scratchpad não passam para uma conversa nova):
- faz um build com `VITE_SUPABASE_URL` a apontar para um servidor falso local (um `http.createServer` com CORS que responde a `/rest/v1/shops`, `/rest/v1/jobs` e `/storage/v1/object/sign/jobs`);
- prepara um perfil do Chromium com o Playwright (`launchPersistentContext` com o `executablePath` `/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`), põe `lw-session` no localStorage e fecha;
- corre o Lighthouse com `CHROME_PATH` a apontar para esse Chromium, `--chrome-flags="--headless=new --no-sandbox --user-data-dir=<perfil>"` e `--disable-storage-reset`. Ligar o Lighthouse a um Chromium aberto pelo Playwright com `--remote-debugging-port` encravou.

## Como verificar antes de cada commit

```bash
pnpm exec prettier --check apps/web/src packages docs
pnpm exec eslint apps/web/src packages
pnpm typecheck
pnpm test
pnpm build
```

**No browser:**
- O Chromium e o Playwright já estão instalados no contentor; `require('playwright')` funciona.
- Servidor de dev sem contas: `cd apps/web; VITE_ACCOUNTS=off pnpm exec vite --port 5199`.
- Para produção: `vite preview --port 5299`.
- Guarda scripts e capturas no scratchpad, nunca dentro do repo. Um download de teste caiu uma vez na raiz do repo e foi preciso movê-lo.

## O que o React e o R3F nos ensinaram (evita repetir erros)

- **R3F com `frameloop="demand"`:** chama `invalidate()` em cada frame de uma animação.
  - Uma só WebGL context por página.
  - Toda a animação tem uma versão parada para movimento reduzido (`durationMs` de `--lw-dur-hero` dá 0).
- **Lint do compilador do React:**
  - nada de `setState` síncrono dentro de efeitos;
  - não ler refs durante o render;
  - hooks e constantes vão para ficheiros `.ts`, não para componentes `.tsx` (por causa de `react-refresh/only-export-components`).
- **StrictMode corre os efeitos duas vezes:** um ref posto a `true` no cleanup tem de ser reposto no corpo do efeito.
- **Sem hex nos componentes:** só tokens (`bg-surface`, `text-fg-muted`, …).
- **Voz:** primeira pessoa, sem pontos de exclamação, sem ponto final em títulos e etiquetas.
- **CLS:** o `html` reserva o espaço da barra de deslocamento (`scrollbar-gutter: stable`). Sem isso, no Windows, uma página que cresce mexia-se 7 px para o lado, e o Playwright não o mostra (barras sobrepostas); só o Lighthouse com Chromium completo o apanhou.
- **Sessões anónimas:** qualquer função ou Edge Function que aceite "um token válido" aceita também um anónimo. Verifica `is_anonymous` onde só contas devem entrar.

## Tarefas que só o dono pode fazer

- As impressões 1b na NERD (a Fase 1b; a landing já está feita).
- O portátil de referência (`?fps` com um STL de 500k triângulos) e os 5 desconhecidos.
- O template de email no Supabase; testar o cartão no Claude real; submeter o conector ao diretório.
- Apagar as branches remotas `claude/…` e preencher o campo Website do repo.
- **Na Fase 7:**
  - **o teste ao vivo:** entra com a tua conta, abre uma loja em `#shop`, copia o link, envia uma peça por ele numa janela privada, aceita-a com um preço, abre-a na ferramenta, exporta o 3MF e passa-a a "pronto"; a página de estado do cliente tem de mostrar "Done". Apaga a loja de teste no fim, se não a quiseres;
  - **antes de partilhar um link em público, o CAPTCHA:** cria um widget Turnstile na Cloudflare (domínio `cerejo2.github.io`), põe a chave de site como variável do repositório `TURNSTILE_SITE_KEY` (Settings → Secrets and variables → Actions → Variables) e deixa o Pages publicar; só depois liga o CAPTCHA no Supabase (Authentication → Attack Protection) com a chave secreta. Por esta ordem: ao contrário, o link por email deixa de funcionar até o site ter a chave;
  - nada a fazer pelo conector: a base de dados já trava as sessões anónimas; o próximo deploy do `mcp` (como diz `supabase/functions/mcp/index.ts`) leva também a recusa no código.
