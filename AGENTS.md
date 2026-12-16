# jsmd-herdr: regras para agentes

O jsmd-herdr é um mod do herdr-app.

## Como trabalhar numa fatia

1. Leia a seção da fatia no plano. **Fatia com interface** (vista, barra, popup, janela): leia também, inteiros, as
   seções 3 e 4 do plano, o levantamento `docs/research/2026-12-01-agentshift-mod-unico.md` e os mods de referência em
   `refs/` do checkout principal (`../../refs`), e anote o que cada um faz com `arquivo:linha`. Copie o comportamento
   que o usuário já conhece (o `+` como o herdr faz, chevron por último, dica em todo ícone). O critério é dar para
   usar no dia a dia sem voltar ao layout antigo: a primeira M1 saiu só da linha da fatia, passou em 366 testes e
   levou 2/10.
2. Perguntas que o código e o plano não resolvem vão ao usuário no começo, com recomendação.
3. Testes primeiro (Vitest), com os calços de `test/calco` (`montar` cria a vista, avança o relógio e esconde a cópia).
4. Comportamento do herdr-app ou do `hc` que a pesquisa ainda não mediu: meça na bancada (`test/bancada`: core isolado
   e janela num display virtual) antes de escrever código que dependa dele, e grave o resultado na pesquisa.
5. `make check` verde: testes, tipos e a varredura do orçamento. O `herdr-app check` do mod roda dentro do teste de
   bancada, que é pulado sem `xvfb-run` ou sem o herdr-app: o `make check` avisa quando pulou, e aí não vale. O
   pre-commit (`.githooks/pre-commit`, ligado por `make hooks`) cobra só tipos e varredura; a bancada segue no
   `make check`.
6. Confira você mesmo na janela isolada (captura da bancada) como quem vai usar: dá para saber o que é cada coisa?
   Como fecha, abre e configura? O usuário confere só no fim da M1, da M3 e da fase.
7. Antes do commit: revisão do diff, correções com teste, e perguntar ao usuário.
8. Fim da fatia: tabela "critério de pronto → como foi verificado".

## Como o mod é escrito

O orçamento de desempenho é a seção 4.1 do plano. Escreva o código já assim:

- **Um mod, várias vistas.** `main.js` roteia `props().view`; cada vista mora em `vistas/`. Os props vêm de `props()`.
- **O `render` é o sinal de "à mostra".** Cópia escondida segue viva e com timer, mas não desenha. Leitura periódica
  usa `lib/periodico.js` (`armar` no `init`, `noRender` no `render`): o timer só marca que venceu e o `render`
  começa a leitura.
- **Exceção: a vigia dos limites** (`lib/limites-do-mod.js`, aviso de 80/90/95%). Armada só pela barra do layout,
  nunca pela Espiar, lê a cada 5 min mesmo escondida, só os provedores que podem avisar (sem esperas nem saldo) e só
  com algum limiar ligado; pula a leitura quando eles foram lidos há pouco. O custo dela é cobrado em
  `test/vistas/limites.test.ts`; o orçamento das vistas (`test/vistas.test.ts`) a desliga.
- **Vigia de pasta só com a vista à mostra.** A cópia escondida não recebe `close()`: quem percebe que ela sumiu é
  `lib/presenca.js` (duas batidas do timer sem `render` no meio). A vista aloca no `aoVoltar`, solta no `aoEsconder` e
  no `close()`, e relê ao voltar. O `modo` do que alocou é lido a cada `render`, porque uma vigia pode virar manual.
- **Estado que precisa durar vai em `shared` ou em arquivo.** Salvar um arquivo do mod reinicia todas as cópias, sem
  `close()` antes.
- **Comando do mod tem a forma `<vista>.<ação>[:texto]`.** Toda cópia à mostra recebe todo comando e ignora o que não
  é dela (`lib/roteador.js`). Argumento em JSON se perde.
- **`window()` é `null` no `init` das cópias do layout ao abrir o app e no `herdr-app check`**: leia com `?.`. Na cópia
  do `toast` (a vista `aviso`) ele já vem preenchido, e é ali que se decide o aviso pelo sistema (pesquisa 6.4).
- **Módulos de `lib/` sem dependência da plataforma** recebem o que precisam por parâmetro e são testados sem calço.
  As pontes (`*-do-mod.js` e `publicar.js`) são a exceção: ligam o módulo puro à API de verdade. Programas de fora
  em Node (`scripts/`) rodam com o Node que o instalador gravou (`node-do-mod.js`); o épico só se grava pelo
  programa de tickets do plugin `fluxo` (`plugins/fluxo/tickets-do-mod.js` → `plugins/fluxo/tickets.mjs`, D56).
- **A cola das vistas é `vistas/estado.js`**: monta a cena (pastas, escopo, repositórios, fila) e concentra as ações
  que gravam. Conta de regra não mora numa vista: vai para um módulo de `lib/`.
- **Provedor que não é o Claude mora num plugin embutido** (`plugins/<id>/`, contrato em `lib/plugins.js`, D79 a
  D81): o núcleo não cita provedor, lê o registro (`lib/registro.js`). O índice do repositório vem vazio; os testes
  ligam todos os plugins (`test/setup.ts`) e o "sem plugin" chama `usarPlugins([])`. Plugin não importa a plataforma:
  recebe o que precisa pelo `ctx` da fonte. **Exceção, o plugin com tela** (Portas, os pets; D81 revisado): o arquivo de
  vista dele (`plugins/<id>/vista.js`) importa `gpui-kit`, `gpui-base`, `herdr` e as peças do núcleo
  (`../../vistas/ui.js`, `../../vistas/estado.js`, `../../lib/*`), como qualquer vista; o `plugin.js` continua sem a
  plataforma. O bloco do layout e a tecla vão no `plugin.json`: o instalador gera o layout e junta a tecla. O `fluxo`
  (gestor e épicos) tem mais telas e pontes: `pecas-epicos.js`, `config-gestor.js`, `entrada-acoes.js` e os
  `*-do-mod.js` dele também importam a plataforma; os módulos puros dele (`epico`, `equipe`, `gestor`, `orientacoes`,
  `rotulos-do-epico`) não. A seção da Config e a ação da Entrada entram pelos pontos `config.secoes` e `entrada.acoes`.
- **Sem um plugin, nada dele existe** (L14): nem aba, nem tecla, nem bloco no layout, nem item de menu. O editor é
  plugin de pasta própria: pergunte a `editorInstalado()` (`vistas/estado.js`) antes de oferecer "Abrir no editor".
- **O que espera um `await` depois de um clique vai numa tarefa** (`cx.spawn(async (cx) => …)`), cujo `cx` vale
  enquanto ela vive.

Estas a janela não perdoa e quase nunca mostra o erro; o calço ou a varredura (`npm run varredura`) recusam, e o
achado sai com a correção:

- `shared` só por `publicar()` (`lib/publicar.js`); vigia de pasta só pelo alocador (`lib/vigias-do-mod.js`).
- Timer de 1 s ou mais, escrito `cx.timer.every(` ou `cx.timer.after(`; animação é nativa.
- Filho de elemento é elemento ou texto (`.when(...)` para o condicional).
- `cx.focus_handle()` só no `init` ou num tratador.
- O `cx` só vale na chamada que o entregou; para acordar a vista de fora, `lib/despertador.js`.
- Sem `structuredClone`.

Erro de desenho só aparece na captura: confira cada vista nova na bancada.

## Limites

- **Casa e core isolados em todo teste e toda prova** (prefixo `as-` em `$XDG_RUNTIME_DIR`). `herdr-app status`, `ls`,
  `do` e `shot` sem `HERDR_APP_HOME` falam com a janela do usuário, e o `hc` sem o ambiente da bancada fala com o
  core dele. Na casa de verdade (`~/.config/herdr-app`) só com aprovação do usuário, por `make instalar-usuario`
  (backup e instalação num comando; a regra `ask` em `.claude/settings.local.json` pede a aprovação).
- **Máquina corporativa**: o mod não pede pacote de sistema novo. Dependência externa é opcional e a falta dela vira
  mensagem na vista, nunca erro.
- **Claude, Codex e agy de verdade só em teste marcado**, com o modelo mais barato, esforço baixo e pasta descartável.
  Claude só pelo binário não modificado, com o login do usuário.
- **Commit e push só quando o usuário pedir.** Pergunte antes de `apt`, `cargo install` e `npm -g`.
- **Esta branch vive num worktree** (`.worktrees/mod`). O checkout principal fica na `main`: o serviço `agentshiftd`
  roda o código de lá.
- **Código de terceiros** entra no `THIRD_PARTY.md` com origem, licença e commit. Nada de `refs/` é executado.

## Pegadinhas

- `pkill -f` acerta o próprio shell: pare processos pelo pid.
- Teste que estoura o tempo pode deixar `herdr-core serve`, `herdr-app` ou `Xvfb` de pé. Confira em
  `/proc/<pid>/environ` que o `HC_SESSION` começa com `as-` (ou que o `HERDR_APP_HOME` é da bancada) e pare pelo pid.
- Rodar `claude` de dentro do Claude Code herda `CLAUDECODE` e `CLAUDE_CODE_*`: use o ambiente limpo da bancada. O
  terminal herda o ambiente do core, não o de quem chama o `hc run` (pesquisa 6.20): o que vale é o core subir limpo.
- A casa do herdr-app guarda o socket dele: o caminho precisa ser curto (`$XDG_RUNTIME_DIR/as-…`).
- `herdr-app check` só carrega o mod sem props: cada vista precisa do seu teste de montagem.
- Agente lançado por argv: o `hc wait` volta no `idle` da subida. Espere o `turn` passar do que o `hc send` devolveu.
- O `codex` não informa estado no diálogo de confiança da pasta: o `hc wait` fica até o tempo esgotar. A tela dele só
  se lê aí, na subida (D77, `lib/confianca.js` e o plugin `codex`); depois o relato é por arquivo. Ao confiar, ele anda
  um turno sozinho (`working` → `idle` com `turn: 1`): conte o turno a partir do que o `hc send` devolve.
- O `claude` informa `blocked` no diálogo de confiança (`kind: permission`, `msg: "trust this folder"`, `turn: 0`). O mod
  lê a tela dele também (D77, fatia P): só o claude `blocked` sem turno, à mostra, a cada 2 s, por no máximo 30 s e nunca
  5 min depois de ele nascer, e só aceita o formato medido (opções sem número, `lerDialogoDoClaude`). O "Confiar" confere
  no `hc get` que o bloqueio é o da confiança: um pedido de permissão de ferramenta também é `permission`. O Esc sai do
  diálogo; o Ctrl+C não.
- Codex de verdade em teste: `CODEX_HOME` descartável com link para o `~/.codex/auth.json` (a confiança vai para o
  `config.toml` descartável); até o `codex --version` grava em `$CODEX_HOME/tmp`.
- Agente lançado pela janela (`space.new`/`tab.new` com `argv`) roda por `bash -ic`, que lê o `~/.bashrc` de quem roda o
  teste: `argv: ["claude"]` acha o claude DE VERDADE. Na bancada, o falso vai pelo caminho absoluto.
- Animação nativa não é de graça: um `.loop` à mostra redesenha a janela a ~30 qps (pesquisa 6.21.8). Parado, nada anima.
- Imagem de plugin vai para o atlas da GPU no tamanho próprio do SVG (`width`/`height`), não no desenhado: SVG maior que
  o `viewBox` (1,5x, 2x) nos dois tons estourou o atlas no display virtual, e depois disso todo quadro e todo `shot`
  falham (pesquisa 6.27). Tamanho próprio igual ao `viewBox`; o teste do escritório recusa o maior.
- `hc run --name` com um nome já vivo sai com 1 e `name_taken`, sem criar nada (pesquisa 6.28): o clique que chega
  antes de a janela ver o vivo trata isso como "já está vivo" e vai a ele.
- Os testes de bancada rodam em sequência (`fileParallelism: false`): cada um sobe um core e uma janela.
- O instalador confere um plugin embutido novo com o `herdr-app check`; nos testes, o `test/setup.ts` aponta um falso
  (`JSMD_HERDR_HERDR_APP`) e a bancada passa o de verdade (`herdrApp`). Pela janela, ele acha o herdr-app pelo pai.
- O herdr-app escreve sozinho no layout `jsmd-herdr-mod` (põe no `link_handlers` um mod que trata link, ao vê-lo pela
  primeira vez) e deixa `gpui-kit.d.ts` e `jsconfig.json` nas pastas com vista (pesquisa 6.15): o instalador tolera os
  dois.
