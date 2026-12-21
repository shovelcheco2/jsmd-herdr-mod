# Código de terceiros

Trechos copiados ou portados de outros projetos, com a licença de cada um. O resto do jsmd-herdr é MIT (ver `LICENSE`).
Tudo que vier das referências em `refs/` (fora do git) entra aqui com origem, licença e commit. Nada de `refs/` é
executado.

## Herdr (herdr-app)

- **Origem:** Herdr, o herdr-app (tipos da 0.1.21 desde 2026-12-08: só mudou o status de atualização do app, e o global `window` passou do
  `gpui-kit.d.ts` para o fim do `herdr.d.ts`),
  licença Apache-2.0 (texto em `tipos/LICENSE-herdr-app`, cópia do `LICENSE` que acompanha o binário; como o `tipos/`
  não é instalado, a cópia que vai com o mod é `mod/jsmd-herdr/licencas/herdr-app-LICENSE`).
- **O que veio (M0, 2026-12-02):**
  - `tipos/herdr.d.ts` e `tipos/gpui-kit.d.ts`: cópias sem mudança dos arquivos de tipos que o herdr-app grava na casa
    dele. Servem de referência da API; o mod não os importa.
  - `layouts/jsmd-herdr-mod.json`: escrito aqui, na forma dos layouts do herdr-app (`layouts/main.json`).
- **O que veio (M1, 2026-12-02):**
  - `mod/jsmd-herdr/vistas/aviso.js`: porte do `mods/toast/main.js` do herdr-app 0.1.18 (arquivo que o app grava na
    casa dele; não há commit público, por isso a versão). Mudou: nomes e comentários em português (`Toast` virou
    `Aviso`, `DOT` virou `BOLINHA`, ids `toast*` viraram `aviso*`); a classe é uma vista do mod, não uma `View`; o
    `init` reconcilia a fila de agentes e, com a janela fora de uso, manda o aviso ao `notify-send` e fecha o overlay.
    O desenho (clique roda a `action` e fecha, ícone ou bolinha pela `level`, `fitHeight`, caso de login com botão de
    copiar) é o mesmo.

## Flockbook (herdr-app)

- **Origem:** minchenlee/flockbook, pasta `herdr-app/`, licença MIT (Copyright 2026 Minchen Lee; texto em
  `mod/jsmd-herdr/licencas/flockbook-LICENSE`), commit 06de854 (`refs/flockbook/`, só leitura).
- **Ícones (refeitura da M1, 2026-12-02):** os 30 SVGs de `mods/flockbook/icons/` copiados sem mudança para
  `mod/jsmd-herdr/icones/` (os de `icones/arquivos/` são do próprio jsmd-herdr, da H2f, e o `remoto.svg` e o `fixado.svg` também).
- **Visão geral:** `mods/flockbook/overview.js`.
- **O que veio (M1, 2026-12-02):** só o desenho, reescrito em `mod/jsmd-herdr/vistas/geral.js`, sem copiar trechos: um
  cartão por aba, de altura fixa (64 px), em grade de colunas iguais calculada pela largura, agrupado por estado ou
  por pasta, com o agrupamento guardado em `shared`. Mudou: grupos, estado, textos e peças são do jsmd-herdr.

## herdr-cozy-office (cozy-accounts)

- **Origem:** herdr-cozy-office ("Cozy Office"), de lcalmsky, pasta `mods/cozy-accounts`, licença MIT (Copyright (c)
  2026 lcalmsky; texto em `mod/jsmd-herdr/licencas/cozy-LICENSE`), commit `672293e` (`refs/herdr-cozy-office/`, só
  leitura). O `as-contas` da `main` era derivado dele (H2b).
- **O que veio (vista Contas, M4, 2026-12-02):** porte do `as-contas` e do miolo de contas de `herdr/lib/equipe.js` da
  `main` para `mod/jsmd-herdr/lib/contas/apresentacao.js` (puro), `mod/jsmd-herdr/vistas/contas.js` e
  `vistas/pecas-contas.js`. Do cozy-accounts vêm: a janela que já passou da renovação conta como 0% e sem hora
  (`liveWindow`, aqui dentro de `barrasDoProvedor`), o rótulo da renovação (`resetLabel`: hora no mesmo dia, senão o
  dia da semana) e a cor do medidor por nível (70% e 90%, `meterColor`). As outras funções portadas
  (`barrasDoProvedor`, `formatarValorQuota`, `resumoDoCracha`, `barrasDaLinha`, `alternarNaLinha`, `ordenarPorIds`)
  são do próprio jsmd-herdr.
- **O que mudou:** sem rostos, sem a fonte Nunito e sem cores fixas (tudo do `theme()`); o rótulo da renovação ganhou
  DD/MM depois de uma semana e textos em português; o crachá é a linha do painel direito com o crachá aberto no
  clique; os dados vêm dos leitores do próprio mod (sem daemon, sem `cca`, sem API) e não há troca de conta.

## herdr-cozy-office (escritório)

- **Origem:** herdr-cozy-office ("Cozy Office"), de lcalmsky, pasta `mods/cozy-office`, licença MIT (Copyright (c)
  2026 lcalmsky), commit `672293e` (`refs/herdr-cozy-office/`, só leitura). As fontes Nunito são SIL Open Font License
  1.1 (Copyright 2014 The Nunito Project Authors). É a mesma origem do `herdr/mods/as-office` da `main` (H2b): a arte e
  as fontes de lá são iguais às do commit, byte a byte.
- **O que veio (escritório antigo no plugin, 5.12b, 2026-12-05):** para `mod/jsmd-herdr-escritorio/`, junto com a
  licença MIT (`LICENSE-herdr-cozy-office`) e a OFL (`fonts/OFL.txt`):
  - `art/light/` e `art/dark/` inteiras: a sala, as seis ilhas e a cinza, as cadeiras, o monitor aceso, os enfeites e as
    pessoas (24 rostos × 6 poses em cada tom); de `art/fx/`, o halo, a sombra, as duas luzes do foco e as peças da fala
    (`say-*`). Única mudança: o tamanho próprio de cada SVG (`width`/`height`) passou a ser o do `viewBox` (era 1,5x na
    sala e 2x no resto; as luzes do foco ficaram como vieram, menores que o `viewBox`). O desenho é o mesmo; com o
    tamanho próprio a 1,5x e 2x, os dois tons juntos estouravam o atlas da GPU no display virtual (pesquisa 6.27). Ficaram de fora as bolhas de símbolo (`bubble-*`) e o `ring`, que a vista não desenha.
  - `fonts/`: Nunito SemiBold, Bold, ExtraBold e Black, sem mudança, e o `OFL.txt`.
  - `lib/cena-dados.js` ← `scene-data.js`, sem mudança além do cabeçalho.
  - `lib/cena.js` ← `place.js`: `world`, `depth`, `assign` (a mesa dura enquanto o agente vive; o mesmo espaço senta na
    mesma ilha), `layout`, `camera` e `signPlates`. Mudou: `layout` recebe o mapa de lugares pronto (feito sobre a sala
    sem a busca) e não põe a bolha de símbolo; cada desenho tem id estável; halo e sombra vão dentro da pessoa; a ilha
    com alguém ganha uma placa com o nome do espaço; os estados do jsmd-herdr viram os da cena (`ESTADO_DA_CENA`);
    `lerAssentos` e `assentar` (novos) leem e podam o mapa de lugares (só as mesas vão para
    `jsmd-herdr-escritorio.assentos`; a vaga do estado fica na vista).
  - `lib/olhar.js` ← `zoom.js`: `lookCamera`, `lookOf`, `zoomAt` e `panBy`. Saíram o pinça, o ⌘+roda e os comandos de
    passo (o escritório aproxima com Ctrl+roda e anda com a roda).
  - `lib/desenho.js` ← a parte pura de `office-view.js`: o andar (`stepWalk`), as falas (`sayBoxes`, `sayText`), as cores
    dos dois tons e a largura do cartão. Mudou: a fala diz o estado ("Espera você", "Confiar?", "Terminou", "Erro"),
    não a última frase da sessão; o tom vem da cor de fundo do tema.
  - `main.js`: o desenho da sala, das pessoas (duas vezes por pessoa, para a pose nova surgir depois de chegar), das
    falas, das placas, do foco e do cartão segue o `office-view.js`; o resto (os modos centro e janela, a faixa, o
    teclado, dispensar com desfazer, o fechar ao ser removido) é o do M6-e.
- **O que mudou no comportamento:** parado, nada anima. Saíram o pulo de quem precisa de você e o balanço de cada passo
  de quem anda (dois `.loop`); a caminhada até o lugar novo segue, só com `.transition`, que anda quando o lugar muda
  e para. Não vieram o PiP próprio (`pip.js`; a janela flutuante é a do herdr-app), o `hangul.js`, o `scan.sh`, o
  `demo.js`, o `site.js`, os ícones, as páginas a ler, os links e o tamanho de fonte dos terminais.
- **Substitui** a sala desenhada à mão da M6-e (ilhas planas por espaço, de formas e cores do tema, `lib/planta.js`,
  apagado); ficaram dela só os três ícones de `icones/` (soltar, prender e fechar), do próprio jsmd-herdr.

## herdr-over9k

- **Origem:** herunan/herdr-over9k, licença MIT (Copyright (c) 2026 the Over9k authors; texto em
  `mod/jsmd-herdr/licencas/over9k-LICENSE`), commit `7adbe2c` (2026-12-01, `refs/herdr-over9k/`, só leitura).
- **O que veio (refeitura da M1, 2026-12-02):** serviu de molde, sem cópia de trechos, para três peças:
  - `mod/jsmd-herdr/vistas/novo.js`: o desenho do menu `+` (`over9k-new-menu`): terminal aqui, iniciar agente,
    retomar sessão, worktree, novo espaço, teclas numeradas. A listagem de sessões é nossa (Node, sem sh, jq ou
    sqlite3).
  - `mod/jsmd-herdr/vistas/confirmar.js`: o diálogo de dois botões (`over9k-close`), com Enter e Esc.
  - `mod/jsmd-herdr/lib/fechar.js`: a regra de quando perguntar antes de fechar (`close-plan`): agente que trabalha
    ou espera, ou espaço inteiro.
- **O que veio (M2, 2026-12-02):** `mod/jsmd-herdr/vistas/trocar.js`, porte do `over9k-switcher/main.js`: o diálogo de
  460 px com linhas de 34 px (ícone do programa, nome, espaço, estado), a ordem do mais recente com os nunca focados
  por último, o segundo já escolhido, Tab/setas/Enter/clique/Esc e soltar o Ctrl para confirmar. A ordem vem do nosso
  histórico de foco (`lib/historico.js`, alimentado por evento, sem o tique de 500 ms do over9k) e o seletor é uma
  vista do mod (sem `focusable`), com o Ctrl+Tab repetido chegando pelo `topo`.
- **O que mudou:** textos em português, cores pelo `theme()`, vistas do mod em vez de overlays de mods separados, e a
  lógica reescrita em JavaScript puro e testável.

## Orca for Herdr (herdr-orca)

- **Origem:** VladTemp27/herdr-orca, licença Apache-2.0 (Copyright 2026 VladTemp27), commit `4e3c9ea`. A licença e o
  `NOTICE` (com a nota de modificação) vão junto do mod: `mod/jsmd-herdr/licencas/orca-LICENSE` e `orca-NOTICE`.
- **O que veio (refeitura da M1, 2026-12-02):** porte do `as-portas` da `main`, que já era derivado dos mods
  `live-ports` (`scan.js`, `main.js`) e `resources` (`measure.js`, `main.js`) do orca, para
  `mod/jsmd-herdr/plugins/portas/portas.js` (puro) e `mod/jsmd-herdr/plugins/portas/vista.js` (plugin Portas desde a MP-b). Mudou: vista do painel direito, lê só à
  mostra e com a janela ativa, sem a máquina `jsmd-herdr` nem o rótulo `jsmd-herdr.projeto`, comando que falta vira
  aviso. O cabeçalho de `plugins/portas/portas.js` diz o que mudou.

## Herdr Power Tools

- **Origem:** Herdr Power Tools (Copyright 2026 Stefano Ginella), licença Apache-2.0, commit 8e61753
  (`refs/herdr-powertools/`, só leitura), pacote `packages/file-editor/`. A licença e o `NOTICE` (com a nota de
  modificação) vão junto do mod do editor: `mod/jsmd-herdr-editor/licencas/powertools-LICENSE` e `powertools-NOTICE`.
- **O que veio (M2, 2026-12-02), em `mod/jsmd-herdr-editor/`:**
  - `lib/edit.js`: cópia de `mods/file-editor/edit.js`. Mudou: o cabeçalho de origem e o rótulo "this computer" virou
    "este computador".
  - `lib/diff.js`: cópia de `mods/file-editor/diff.js`. Mudou: o cabeçalho e `say()` em português.
  - `main.js`: adaptado de `mods/file-editor/main.js` (a faixa de abas temporárias e fixas, o fechamento com
    pergunta, o carregamento com rascunho, a releitura que vira pergunta, salvar com o texto esperado, busca e troca,
    as marcas do HEAD e a ida a elas, a prévia de Markdown com os achados acesos, a tabela do CSV, o desenho da faixa,
    da barra de busca, da régua e da barra de estado). Mudou: abre como aba central (`tab.new` com `props`, um id
    nosso por editor) em vez de painel ao lado; o rascunho vai para `<casa>/data/jsmd-herdr-editor/<id>.json` com
    `writeTextFile` e o esperado, não para o `localStorage`; o tique de 1 s (`poll`) saiu: relê pela vigia da pasta
    (alocador do mod, teto 4), ao focar o texto e ao mostrar a aba, e nada lê com a aba escondida; saíram a prévia de
    HTML e SVG por servidor HTTP local e Chrome (`html-preview.py`), a gravação em outra máquina (`remote.js`: lá o
    arquivo abre só para leitura), a edição de célula do CSV e a largura de coluna arrastável, o menu de aba em overlay
    (clique direito fixa, botão do meio fecha), a ligação com os painéis Files e Search do powertools e o
    `fieldkeys.js` (as teclas vêm de `lib/teclas.js`, instaladas pelo mod nos dois contextos); arquivo acima de 1 MiB
    vira aviso; a aba e o painel levam o nome do arquivo; textos e comandos em português.
  - `lib/previa.js`: `format`, `csv`, `csvValue`, `textInfo` e `fileSize` vêm de `mods/file-editor/preview.js` (com
    nomes e textos em português). A leitura de imagem e PDF foi reescrita: imagem que o app lê é copiada sem
    conversão, o resto e o PDF só com `magick` e Poppler presentes, e a falta vira mensagem.
  - `lib/links.js` e `link.js`: `place()` e `where()` vêm de `mods/editor-links/link.js` (como `lugar()` e `onde()`).
    Mudou: o pedido vai ao editor do espaço do terminal pela chave `jsmd-herdr-editor.pedido` e a aba é selecionada;
    sem editor, nasce uma aba nova com o arquivo nos props.
  - `test/editor/abas.test.ts`: porte dos testes de `mods/file-editor/tabs.test.mjs` para o Vitest com os calços.

## skillshare (painel para o herdr-app)

- **Origem:** runkids/skillshare, pasta `herdr/skillshare-mod/mods/skillshare` (o `skillshare-mod` oficial), licença
  MIT (Copyright (c) 2025 runkids; texto em `test/fixtures/skillshare-LICENSE`), commit
  `abd93af287c95e0ef39d7352bc5bcb645b72d435` (release v0.37.1, 2026-12-04), repositório público
  `https://github.com/runkids/skillshare`. A cópia em `refs/skillshare/` (só leitura) está na v0.36.1 (`aae7f4b`) e
  serviu só para ler; nada dela é executado.
- **Como entra (M5, 2026-12-04):** não entra no mod. É um plugin de terceiros da lista permitida do `instalar.ts`
  (`LISTA_PERMITIDA`, D82, D83): o gerenciador busca a subpasta no commit fixado com `git`, confere o sha256 de cada um
  dos 26 arquivos e o da subpasta, roda o `herdr-app check` dele numa casa descartável e o copia sem mudança para
  `<casa>/mods/skillshare/`. O encaixe no layout (`skillshare-toggle` e a coluna `skillshare-panel`) segue a receita
  deles (`RECIPE.md`, "Add to the existing window"), escrito por nós na entrada da lista.
- **O ícone do botão (ajustes de 2026-12-05):** o botão que abre a coluna mora nas ferramentas do nosso topo e mostra o
  `mark.svg` deles. Não é copiado: o índice gerado aponta para `mods/skillshare/mark.svg`, o arquivo que o próprio
  plugin instala (do commit fixado, conferido pelo hash), e o botão só existe com ele instalado. A licença MIT
  permitiria a cópia; apontar evita uma segunda cópia que ficaria velha.
- **O que está no repositório:** `test/fixtures/skillshare-mod/`, cópia sem mudança da subpasta no commit fixado, para
  os testes instalarem sem rede a partir de um repositório git local (os hashes por arquivo são conferidos contra ela).
  A licença MIT permite copiar com o aviso, que vai em `test/fixtures/skillshare-LICENSE`.

## Herdr Pets

- **Origem:** giuliocapecchi/herdr-pets (Copyright (c) 2026 Giulio Capecchi), commit
  `d5ab3592485ce92407e7db6084458ca10c367443`, em `refs/herdr-pets/mods/pets/`. A licença MIT acompanha o
  plugin em `mod/jsmd-herdr/plugins/pets/LICENCA-MIT`.
- **O que veio (M6-p):** `arte.js` adapta as grades de 24 px de `sprites.js:6` (18 espécies, olhos, chapéus,
  raridades e ovo). Os sprites têm uma pose estática, com nomes e falas em português. Os painéis usam cores do tema.
  `figuras.js` adapta o SVG por trechos de cor de `runs.js:2` e a gravação condicional de `store.js:12` e
  `store.js:43`; as silhuetas pontilhadas recebem a cor do tema. `colecao.js` adapta o sorteio de `roll.js:13` e a
  leitura, agrupamento e gravação de encontros de `collection.js:23`. A identificação pela sessão evita duplicatas
  quando duas barras chocam o mesmo ovo.
- **Interface:** a carta (`card.js:78`) e a coleção (`collection-view.js:20`) serviram de referência visual.
  O plugin desenha as duas vistas e contribui para as linhas de agente do jsmd-herdr. O ovo choca numa etapa de 1 s.

## LobeHub icons (lobe-icons)

- **Origem:** lobehub/lobe-icons (`https://github.com/lobehub/lobe-icons`), licença MIT (Copyright (c) 2023 LobeHub),
  pacote npm `@lobehub/icons-static-svg` 1.107.0 (gitHead `979a584b5e04a0354532c3ec296092ce57d9a9c9`). É a mesma
  coleção de onde vêm os ícones de provedor do herdr-app (o `THIRD-PARTY-NOTICES` dele cita a LobeHub). As marcas são
  das donas delas.
- **O que veio (ajustes de 2026-12-05):** `icons/deepseek-color.svg`, sem mudança, como
  `mod/jsmd-herdr/plugins/deepseek/deepseek.svg` (o herdr-app não tem ícone da DeepSeek). A licença vai junto do
  plugin em `mod/jsmd-herdr/plugins/deepseek/LICENCA-MIT`. Depois, `icons/fireworks-color.svg`, sem mudança, como
  `mod/jsmd-herdr/plugins/fireworks/fireworks.svg`, com a licença em `mod/jsmd-herdr/plugins/fireworks/LICENCA-MIT`.

## Logo jsmd

- `mod/jsmd-herdr/icones/jsmd.svg` é o símbolo da marca do próprio autor (joaosm.dev), copiado de
  `jsmd-docs/src/assets/brand/simbolo.svg` (commit `7a61efc`) só com o título trocado. Não é de terceiros; fica aqui
  para a origem ficar escrita.

## Agents View

A pasta `mod/jsmd-herdr/subagentes/` adapta a árvore, a descoberta de sessões e o leitor do
[Agents View](https://github.com/abduncan/herdr-mods/tree/232ee863b7e33c2650dd8535b3fd699cd64350de/agents-view/mods/agent-tree)
de abduncan, commit `232ee863b7e33c2650dd8535b3fd699cd64350de`. O fork integra a árvore à barra do jsmd-herdr,
identifica conversas reabertas do Codex e exibe a saída em uma aba de leitura.

[Apache-2.0](mod/jsmd-herdr/licencas/herdr-app-LICENSE) e [avisos de atribuição](mod/jsmd-herdr/licencas/agents-view-NOTICE).
