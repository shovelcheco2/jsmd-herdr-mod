# jsmd-herdr

[![Versão](https://img.shields.io/github/v/release/shovelcheco2/jsmd-herdr-mod?include_prereleases&label=vers%C3%A3o)](https://github.com/shovelcheco2/jsmd-herdr-mod/releases)
[![Plataforma](https://img.shields.io/badge/plataforma-Herdr-informational)](#requisitos)
[![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-green)](LICENSE)

O jsmd-herdr organiza sessões de trabalho no [Herdr](https://herdr.dev). Você pode agrupar espaços em pastas, acompanhar agentes e subagentes e ver o consumo das contas na mesma janela.

![Janela do herdr-app com o mod: barra lateral com pastas e sessões, abas no topo e o uso do Claude e do Codex no canto direito](docs/janela.png)

## O que muda neste fork

A branch `limites-no-topo` parte da [v0.4.0 do jsmd-herdr original](https://github.com/JoaoMiranda11/jsmd-herdr-mod/tree/685512e). As mudanças saem como [pré-releases](https://github.com/shovelcheco2/jsmd-herdr-mod/releases).

- **Subagentes na barra lateral.** Expanda a seta da conversa para ver os subagentes do Codex e do Claude Code, com contador, estado e modelo quando disponível. Clique em um deles para acompanhar a saída em uma aba de leitura. O agente principal continua no controle
- **Limites no topo.** Veja o uso de 5 horas e da semana, com a conta mais usada em destaque. Recolha as barras em anéis para economizar espaço. O anel e o percentual mostram o uso de 5 horas
- **Atualização do consumo.** Passe o mouse para ver os detalhes e atualizar os dados. Enquanto um agente trabalha com a janela ativa, o topo consulta o Codex a cada 5 segundos e os provedores que usam rede ou processos externos a cada 30 segundos
- **Filtro de sessões.** Clique no funil ou use `Ctrl+Alt+F` para alternar entre todas as sessões e o último filtro. Com o botão direito, escolha **Abertas** ou **Trabalhando**. Ao desligar o filtro, as pastas voltam à organização anterior
- **Escolha da pasta.** O botão `+` de uma pasta pergunta onde criar o espaço. Com Zenity e uma regra de caminho local, o seletor abre nesse diretório

<table>
  <tr><th colspan="2">Subagentes na barra lateral</th></tr>
  <tr><td colspan="2" align="center"><img src="docs/subagentes.png" alt="Dois subagentes em execução, com ícones de estado e o modelo abaixo de cada nome"></td></tr>
  <tr><th>Limites no topo</th><th>Recolhidos em anéis</th></tr>
  <tr>
    <td><img src="docs/limites.png" alt="Uso de 5 h e da semana do Claude e do Codex em barras no topo"></td>
    <td><img src="docs/limites-recolhidos.png" alt="Claude em barra e Codex num anel ao lado da seta"></td>
  </tr>
  <tr><th>Filtro de sessões</th><th>Só sessões abertas</th></tr>
  <tr>
    <td align="center"><img src="docs/filtro-menu.png" alt="Menu do funil com Todas, Abertas e Trabalhando"></td>
    <td align="center"><img src="docs/filtro.png" alt="Barra lateral com o funil ligado, sem os espaços sem sessão"></td>
  </tr>
</table>

## O que faz

- **Pastas e escopo.** A barra lateral junta os espaços do herdr-app em pastas (com regras, inclusive por
  repositório) e escolhe o escopo do resto da janela. O topo mostra as abas com o nome da sessão e o estado de cada
  agente; dois cliques numa aba (ou Renomear… no botão direito) dão outro nome a ela. Uma sessão fixada (Fixar no
  botão direito, o pin do herdr) vai para a esquerda do topo só com o ícone, abre o nome com o mouse em cima, pergunta
  antes de fechar pelo × e ganha um alfinete na barra. O Remote Control do Claude (`claude rc`) aparece na barra com
  uma antena. Cada espaço guarda o seu: dois espaços da mesma pasta recolhem, ordenam e arquivam em separado. No botão
  direito de um agente, Copiar ID da sessão copia o id da sessão do Claude Code ou do Codex.
- **Agentes próprios.** Um programa com outra conta ou outra configuração (o claude da empresa, por exemplo) ganha
  nome e o logo da empresa num selo no canto do ícone. Ele é reconhecido por uma variável de ambiente do processo
  (`CLAUDE_CONFIG_DIR=~/.claude-empresa`), então vale também para um alias digitado em qualquer terminal. Na vista
  Agentes ele tem linha própria, com o uso da conta dele (o mesmo leitor da base, com a variável no ambiente).
  Configura-se em Configurações → Agentes próprios.
- **Notificações.** Uma fila do que precisa de você (pedido de permissão, confiar na pasta, turno que terminou), com
  o estado de cada item numa badge, aviso pelo sistema, e uma visão geral dos agentes em raias por estado.
- **Painel da direita.** Arquivos, Git, Worktrees, Branches, Tickets e Agentes, e por plugin Épicos e Portas; arraste
  uma aba para mudar a ordem (ela fica guardada) e escolha em Configurações → Painel quais aparecem (Arquivos e Git
  sempre).
- **Ferramentas do topo.** Os botões dos plugins (como o do skillshare e o do escritório), um separador, e as do mod:
  visão geral, plugins e mostrar/esconder o painel. As configurações ficam na engrenagem do cabeçalho da barra lateral.
- **Agentes.** Uso e limites do Claude (pelo `/usage`) e, por plugin, de Codex, Antigravity (agy), Kiro, Grok, Cursor
  e Fireworks; o saldo da DeepSeek, com a chave num arquivo só dela. Tokens e % do limite, nunca dinheiro estimado.
  Quando uma janela de uso (5 h, semana ou o teto de um modelo) passa de 80, 90 ou 95%, um aviso, uma vez por janela;
  cada limiar liga e desliga em Configurações → Agentes.
- **Orquestração** (plugin `fluxo`). Épicos e tickets por pasta; um épico pode cobrir vários repositórios e ter um
  contexto próprio; um gestor por épico que delega a trabalhadores em worktrees pelo `hc`; um planejador que lê as
  instruções e o código e propõe tickets para você aprovar.
- **Plugins.** Um gerenciador nas configurações instala, atualiza e remove, mostrando antes o que muda: os provedores,
  Portas, o editor de arquivos, o escritório isométrico, os pets e, de terceiros, o painel do skillshare.

Sem daemon e sem processo residente: o que está escondido não lê nem anima nada, salvo o uso dos agentes que podem
avisar de limite, lido a cada 5 min enquanto algum limiar está ligado.

## Instalação

Baixe o código da [pré-release](https://github.com/shovelcheco2/jsmd-herdr-mod/releases) ou clone o fork. Na pasta do projeto, execute o instalador com `--teclas` para incluir os atalhos.

```sh
node instalar.ts --casa "$HOME/.config/herdr-app" --casa-do-usuario --teclas
```

Selecione o layout `jsmd-herdr-mod` no Herdr. Em um layout personalizado, a tecla precisa estar na seção correspondente de `keys.json`. A ação de `ctrl-alt-f` é `jsmd-herdr.topo.filtro` e depende da vista `topo` do jsmd-herdr.

### Subagentes e privacidade

A leitura usa Python 3.9 ou superior com a biblioteca padrão. O mod consulta os registros locais do Herdr e as sessões em `~/.claude` e `~/.codex`. A saída pode conter caminhos, comandos e trechos de arquivos. O leitor não envia esses dados pela rede.

A aba mostra o trecho recente da saída. Role para cima para pausar o acompanhamento e clique em **Ir ao fim** ou **Nova saída** para retomá-lo. O botão direito copia um bloco. Fechar a aba mantém o subagente em execução.

A descoberta depende dos formatos locais dos aplicativos. Sessões remotas e conversas que o mod não consegue identificar podem ficar de fora. Os chats filhos com terminal próprio mantêm os controles originais do jsmd-herdr.

### Requisitos

Precisa de Node 24 ou mais novo e do herdr-app 0.1.21. As versões da plataforma com que tudo foi provado estão em
[`versoes.env`](versoes.env).

```sh
npm install
make check                          # testes, tipos e a varredura do orçamento de desempenho
python3 -B test/subagentes.py       # valida as sessões locais do Codex e do Claude
make captura ARQ=/tmp/janela.png    # abre o mod numa janela isolada e grava a imagem
make instalar CASA=<pasta>          # instala numa casa do herdr-app (pergunta antes)
```

Os testes de janela sobem um herdr-core e um herdr-app isolados, num display virtual (`xvfb-run`), e não tocam a
sua instalação; sem `xvfb-run` ou sem o herdr-app, eles são pulados.

O instalador registra o sha256 de cada arquivo que pôs na casa. Ao reinstalar, atualiza só o que continua igual ao
que ele instalou: arquivo que você editou fica como está (`--forcar` sobrescreve e guarda a sua versão ao lado), e
arquivo que não é dele nunca é apagado. `node instalar.ts --casa <pasta> --desinstalar` tira só o que ele pôs.

### Plugins

O jeito do dia a dia é a seção **Plugins** das configurações (botão nas ferramentas do topo): ela mostra a
origem (esta cópia e o commit), os instalados e os disponíveis, e cada instalar, atualizar ou remover passa por uma
tela com os arquivos e o que muda no layout, no índice e no `keys.json`. Nada é gravado antes dessa tela; se a cópia
mudar entre a tela e o clique, o gerenciador refaz a lista e pede de novo.

Três formas:

- **Embutido** (`mod/jsmd-herdr/plugins/<id>/`: um `plugin.json` que diz o que ele traz, inclusive o bloco do layout e
  a tecla de um plugin com tela, e um `plugin.js` com o contrato de `mod/jsmd-herdr/lib/plugins.js`). Instalar ou
  remover recarrega o mod (uns 90 ms). Antes de gravar o índice com um embutido novo, o instalador roda o
  `herdr-app check` do mod com ele numa casa descartável; se falhar, não instala.
- **Plugin de pasta própria nosso** (`mod/<nome>/plugin.json` com `"forma": "plugin"`): o editor e o escritório. Os arquivos vão
  para `<casa>/mods/<nome>/` e o índice só lista o nome (`MODS`): é por ali que o núcleo sabe que ele está instalado.
- **De terceiros**: só da lista permitida que mora no `instalar.ts` (`LISTA_PERMITIDA`: hoje, só o painel do
  skillshare), com repositório público, commit, o hash de cada arquivo e o da subpasta fixos. O único que usa `git` e
  rede; fora da lista, commit que não existe ou arquivo diferente do fixado: recusa com o motivo, sem gravar nada. Antes
  de gravar, o mod de fora passa pelo `herdr-app check` numa casa descartável.

Pela linha de comando, o mesmo:

```sh
node instalar.ts --casa <pasta> --listar-plugins                      # catálogo, instalados e o estado de cada um
node instalar.ts --casa <pasta> --planejar --plugins portas --json    # o plano (só leitura)
node instalar.ts --casa <pasta> --plugins codex,deepseek              # instala ou atualiza
node instalar.ts --casa <pasta> --remover-plugins codex               # remove (arquivo editado fica)
```

Plugins: `codex`, `agy`, `kiro`, `grok`, `deepseek`, `cursor`, `fireworks`, `esperas` (as esperas do
`~/.claude/orchestration/delegate.sh`), `portas` (a janela Portas), `editor` e `escritorio`. O registro dos plugins, com dono e hash
por arquivo, fica em `<casa>/data/jsmd-herdr-mod/plugins.json`; o índice de imports
(`mods/jsmd-herdr/plugins/indice.js`) e o layout `jsmd-herdr-mod` são gerados a partir dele. A tecla de um plugin com
tela entra na seção `layout:jsmd-herdr-mod` do `keys.json` só se você já a tem (`make instalar ... TECLAS=1`), e sai com
ele. Reinstalar o mod preserva os plugins e os atualiza desta cópia; para atualizar, `git pull` aqui e Atualizar… no
gerenciador (ou reinstale). A configuração de um provedor cujo plugin você tirou fica guardada e volta com ele.

### Painel do skillshare

**Ligar:** Configurações › Plugins › **Painel do skillshare** › Instalar… A tela mostra o repositório
(`https://github.com/runkids/skillshare` ✓ permitido), o commit, o hash e os 26 arquivos; Confirmar busca no commit
fixado (precisa de `git` e rede), confere cada arquivo e grava `<casa>/mods/skillshare/`, o botão e a coluna no layout.
O painel começa escondido: o botão com o ícone do skillshare nas ferramentas da barra de cima, entre os adicionais, o
abre e fecha (o `×` dele também fecha; a ação é `jsmd-herdr.topo.lado:skillshare-panel`, que também serve para tecla).
Pela linha de comando: `node instalar.ts --casa <pasta> --plugins skillshare`.

**Desligar:** Configurações › Plugins › Painel do skillshare › Remover… (ou `--remover-plugins skillshare`). Saem os
arquivos dele, o botão e a coluna; o layout volta byte a byte ao que era. As skills e a configuração do skillshare
(`~/.config/skillshare` e os alvos) não são tocadas: são do CLI, não do plugin.

**Precisa do CLI `skillshare`** (no PATH ou em `~/.local/bin`, `~/go/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, onde
o painel procura). Com o CLI e sem configuração (o `skillshare init` nunca rodou), o painel diz "config not found" e o
cartão manda rodar `skillshare init` num terminal. Sem ele, o cartão do gerenciador avisa, e o painel abre mas só mostra "skillshare could not be read"
com as linhas "skillshare: not found". Escondido, o painel não lança nada; à mostra, relê a cada 20 s (uns 40
processos por leitura, quase todos `git` e o CLI) e consulta o GitHub pela release mais nova a cada hora.

**Atualizar:** quando a lista permitida do jsmd-herdr passar a outro commit, `git pull` nesta cópia e Atualizar… no
gerenciador. O botão "Update panel" do próprio painel troca os arquivos por fora do gerenciador: o cartão passa a dizer
"alterado", e um Atualizar… recusa até você confirmar com `--forcar` (de terceiros, só vale o fixado). Não use o
`skillshare plugin add … --place` nesta casa: ele edita o layout `jsmd-herdr-mod`, que o instalador então trata como
editado à mão. Se o painel já estiver na casa por outro meio (a pasta `mods/skillshare/` fora do registro, ou o
marcador `.skillshare-skillshare.json` do gerenciador do skillshare), o Instalar… recusa dizendo "já instalado por outro
meio"; e, com o layout editado à mão ainda citando o painel, o Remover… recusa sem apagar nada.

### Escritório

**Ligar:** Configurações › Plugins › **Escritório** › Instalar… A tela mostra os arquivos (`mods/jsmd-herdr-escritorio/`),
o bloco no centro do layout, o índice e a tecla; Confirmar grava. Pela linha de comando: `node instalar.ts --casa
<pasta> --plugins escritorio`. Não precisa de nada de fora.

**Usar:** o botão de pessoa e mesa no topo, ao lado da visão geral, ou `ctrl-alt-o` (quando a casa tem a seção de
teclas do jsmd-herdr no keys.json) abrem e fecham a sala no centro. A sala é a do escritório antigo, em tons claro e
escuro (segue o tema), com a letra Nunito: seis ilhas de quatro mesas, o balcão e o descanso. Mostra os agentes dos
espaços do escopo da barra (escolher uma pasta lá filtra aqui). Cada agente ganha uma mesa, que guarda enquanto vive, na
ilha de quem é do mesmo espaço (a placa da ilha diz o espaço); o estado diz onde ele está: trabalhando, sentado à mesa
com o monitor aceso; esperando você (ou com erro), acenando no balcão com a fala "Espera você" (ou "Erro") e um halo no
chão; pedindo para confiar na pasta, no balcão com "Confiar?"; terminou, em pé no descanso com "Terminou"; parado, de
café na mão no sofá. Quando o estado muda, a pessoa anda até o lugar novo e para. Com mais gente do que mesas e vagas,
o resto aparece no selo "+N no corredor".
Um clique numa pessoa a enquadra (um foco de luz nela) e mostra o cartão (nome, espaço, programa, estado e há quanto
tempo); o segundo clique, ou "Abrir terminal", foca o terminal dela e devolve o centro ao terminal. "Dispensar" tira do
"Terminou" só no escritório (a fila do núcleo não muda), com "Desfazer" por 6 s. Os chips "Espera N" e "Terminou N" vão
ao próximo daquele estado. Com o escritório focado (clique na sala): ←/→ escolhe, Enter abre, Espaço vai a quem espera,
Shift+Espaço a quem terminou, ⌫ dispensa, letras filtram, Esc limpa a busca, sai do enquadramento e volta, `?` mostra as
teclas; Ctrl+roda aproxima e afasta em volta do ponteiro, a roda anda pela sala e o duplo clique no chão volta à sala
inteira. ⇱ solta a sala numa janela flutuante (arraste pela faixa de cima; P/M/G muda o tamanho, ⇲ prende de volta,
× fecha); a janela some quando outro layout é mostrado e volta com o `jsmd-herdr-mod`. Abrir a sala no centro com a
janela aberta prende a sala de volta.

**Desligar:** Configurações › Plugins › Escritório › Remover… (ou `--remover-plugins escritorio`). Saem os arquivos, o
bloco do centro, a tecla e o botão do topo; o layout volta byte a byte ao que era. O estado próprio no `shared`
(`jsmd-herdr-escritorio.*`: lugares lembrados, dispensados, modo e tamanho da janela) fica, inerte, para uma reinstalação.
O plugin tem 393 arquivos (2,3 MB: a arte nos dois tons e as quatro Nunito); a tela do plano lista todos, numa caixa
com rolagem.

O escritório lê do núcleo só o que já existe no `shared` (`jsmd-herdr.pastas`, `jsmd-herdr.escopo`, `jsmd-herdr.fila`;
e, na janela flutuante, o aviso do gerenciador de que vai removê-lo, para fechar antes) e não grava nada dele. O botão
do topo só aparece com o bloco no centro do layout, e as dicas mostram a tecla que o seu keys.json tem para ele. A regra de pasta por repositório não vale no escritório (ela pede o cache `jsmd-herdr.repos`):
um espaço que só cai numa pasta por essa regra aparece em "Todas", mas não ao filtrar a pasta. A arte, a letra e a
colocação vêm do herdr-cozy-office (MIT; a Nunito, OFL): ver `THIRD_PARTY.md`.

## Como está organizado

| Pasta | O que tem |
|---|---|
| `mod/jsmd-herdr/` | O mod: `main.js` (roteador), `vistas/` (uma por arquivo), `lib/` (módulos sem dependência da plataforma, mais as pontes para a API) e `plugins/` (os plugins embutidos, instalados à parte, e o índice gerado) |
| `mod/jsmd-herdr-editor/`, `mod/jsmd-herdr-escritorio/` | Os plugins nossos que são de pasta própria (o editor e o escritório), cada um com o `plugin.json` |
| `layouts/` | O layout base `jsmd-herdr-mod` (nome próprio para conviver com a instalação antiga, cujo layout é `jsmd-herdr`); o instalado é este mais os blocos dos plugins |
| `test/` | Vitest. `calco/` troca os módulos do herdr-app por falsos com relógio virtual; `bancada/` sobe o core e a janela isolados |
| `scripts/` | `core.sh` (baixa o herdr-core da versão fixa) e `varredura.ts` (regras do orçamento lidas no código) |
| `tipos/` | Cópia dos tipos da API do herdr-app, para consulta |

## Créditos

Desenvolvido com auxílio de ferramentas de IA.

O projeto original é de [JoaoMiranda11](https://github.com/JoaoMiranda11/jsmd-herdr-mod). A árvore e o leitor de subagentes adaptam o [Agents View de abduncan](https://github.com/abduncan/herdr-mods/tree/232ee863b7e33c2650dd8535b3fd699cd64350de/agents-view). As capturas mostram o Herdr em execução.

## Licença

[MIT](LICENSE). Os componentes de terceiros mantêm as [licenças de origem](THIRD_PARTY.md).
