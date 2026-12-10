# Passagem de trabalho (2026-12-10)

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
  - **Fase 6** (UI e movimento) está feita em tudo o que não depende do dono: Showroom, página de login em 3D, orçamentos da §5.6, o catálogo de animações da §5.2 completo (incluindo o cartão de partilha), e a passagem de unslop.
  - O que falta na Fase 6 é do dono: a landing page (espera pelas impressões 1b na NERD), os fps no portátil de referência, e os 5 testes com desconhecidos.
  - **Fase 7** (modo farm): plano em `docs/phase7-plan.md`, **aprovado** pelo dono em 2026-12-10 com as seis recomendações.
    - Tarefa 1 feita (2da03ac).
    - Tarefa 2 feita (50f4db2).
    - **A seguir: a tarefa 3.**

## Trabalho feito nesta conversa (para contexto)

- **Commits:**
  - Amostras do Showroom com as forças para que foram desenhadas (a501d0e). `pnpm showroom` regenera `shelf.json`, e a legenda do gancho fala das camadas ao longo da força.
  - Antes → depois: as colunas de suporte da pose original encolhem enquanto a peça roda (ab74efd). Feito no `BedScene` de `apps/web/src/debug/PartView.tsx`, com o `opened` da store.
  - Cartão de partilha (610be0c): um clip MP4/WebM de 5 s, ou um PNG com movimento reduzido. Ficheiros: `apps/web/src/tool/ShareCard.tsx`, `shareClip.ts` e `files.ts`.
    - O canvas WebGL não guarda a imagem depois de mostrada, por isso cada frame é copiado com `addAfterEffect` do R3F.
  - `packages/farm` (2da03ac):
    - `quote.ts`: o orçamento em intervalo;
    - `status.ts`: os estados e quem os move;
    - `shop.ts`: `checkShop`, `slugFrom`, `parseShop`, `DEFAULT_SHOP`;
    - 21 testes.
  - Base de dados da farm (50f4db2), já aplicada no projeto real:
    - `supabase/migrations/20261210120000_farm.sql` e três correções seguintes (`…130000`, `…140000`, `…150000`);
    - tabelas `shops` (uma por conta; `slug` único; dono não anónimo) e `jobs` (cliente = `auth.uid()`, anónimo);
    - a coluna `file_name` é `part.(stl|obj|3mf).gz`, e o caminho no bucket é `jobs/<shop_id>/<job_id>/<file_name>` mais `picture.jpg`;
    - RPCs: `move_job(p_job, p_status, p_price, p_note)` para a loja e `withdraw_job(p_job)` para o cliente;
    - os limites (10 trabalhos por dia por cliente, 100 por loja) dão erro com hint `client_limit` ou `shop_limit`;
    - bucket privado `jobs`, 50 MB, só `application/gzip` e `image/jpeg`.
- **Verificação da BD:** `supabase/tests/farm_policies.sql` tem 36 casos e corre numa transação revertida. Os resultados vêm no erro final, por isso nada fica na base de dados. Corre-o com `execute_sql` depois de mexeres nas regras.
  - Lição: uma regra de `shops` que consulta `jobs`, e uma de `jobs` que consulta `shops`, dão recursão infinita. As funções `security definer` `farm_owns_shop` e `farm_shop_open` evitam isso.

## O que fazer agora: a Fase 7, tarefas 3 a 8 (pormenor em `docs/phase7-plan.md`)

**Pergunta em aberto ao dono:** antes da tarefa 3, variantes no superdesign, ou construir já com os componentes existentes? Pergunta-lhe pela app. Se não responder, avança com os componentes existentes (`panel`, chips, o formulário da impressora) e deixa o superdesign para o polimento da tarefa 8.

**As tarefas:**
- **Tarefa 3, `#shop`** (dono com sessão):
  - abrir a loja: nome, link sugerido por `slugFrom`, nota, moeda, impressora, filamentos com €/kg, €/h, manuseamento, margem e mínimo;
  - os erros de `checkShop` aparecem campo a campo, e um slug já usado (erro 23505) diz "esse link já existe";
  - mostrar o link para copiar, a pré-visualização do orçamento de uma peça de exemplo, e o interruptor aberta/fechada.
- **Tarefa 4, `#s=<slug>`:**
  - a ferramenta em modo loja, sem página de login, com a impressora da loja e só os filamentos dela;
  - um cartão de orçamento com `quote()` sobre as estimativas: soma das peças e cavilhas, como o total do `ExportCard`, com quantidade.
- **Tarefa 5, envio e estado:**
  - o passo de consentimento (o que vai, para quem, por quanto tempo, como apagar);
  - sessão anónima só ao carregar em "Enviar": `POST /auth/v1/signup` com corpo `{}`;
  - inserir o trabalho e depois enviar o ficheiro comprimido com o `CompressionStream('gzip')` nativo (não há fflate no repo) e uma imagem de 512 px (`renderViews` em `tool/capture.ts`);
  - página `#job=<id>` com a cronologia e "retirar" enquanto o trabalho é novo.
- **Tarefa 6, a fila no `#shop`:** atualiza a cada 30 s e ao voltar à janela. Mover estados por `move_job`, com preço ao aceitar; abrir o trabalho na ferramenta (descarregar, descomprimir, as mesmas respostas e pose); apagar (ficheiros primeiro, depois a linha).
- **Tarefa 7, limpeza e privacidade:**
  - Edge Function `farm-clean` com `pg_cron`: ficheiros 30 dias depois de fechados, e utilizadores anónimos sem trabalhos;
  - página de privacidade, a regra de privacidade do `CLAUDE.md`, README.
- **Tarefa 8, verificação final:**
  - axe e Lighthouse nas páginas novas, e `/unslop:unslop`;
  - o teste ao vivo: o lado do cliente consegues fazê-lo tu, com sessão anónima; o lado da loja precisa do login real do dono.

**Como fazer as chamadas ao Supabase:**
- Na app, usa `fetch` simples como em `apps/web/src/account/`: `createAuth` e `useSession` em `index.ts`, e o padrão de `connect.ts` (`listParts`, `deletePart`) para PostgREST.
- Põe o código novo em `apps/web/src/farm/`.
- Rotas novas em `apps/web/src/App.tsx`: `#shop`, `#s=`, `#job=`.
- Tudo em EN e PT; `locales.test.ts` falha se as chaves diferirem.

**Do lado do dono, antes da tarefa 5:**
- ligar o **login anónimo** no Supabase (Authentication → Sign In / Providers → Anonymous sign-ins). Sem isso o cliente não consegue enviar; pede-lho pela app quando lá chegares;
- antes de um link ser público, ativar o **CAPTCHA** (Turnstile).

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

## Tarefas que só o dono pode fazer

- As impressões 1b na NERD, que abrem a landing page.
- O portátil de referência (`?fps` com um STL de 500k triângulos) e os 5 desconhecidos.
- O template de email no Supabase; testar o cartão no Claude real; submeter o conector ao diretório.
- Apagar as branches remotas `claude/…` e preencher o campo Website do repo.
- Na Fase 7: o login anónimo, o CAPTCHA, e o lado da loja no teste final.
