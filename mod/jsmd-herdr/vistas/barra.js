import { Subagentes } from "../subagentes/barra.js";
import { assemble, ativos, countNodes, estados, metadataLabel } from "../subagentes/tree.js";
import { alternarFiltro, escolherFiltro, filtroAtual, modos } from "../lib/filtro.js";
// Barra lateral, de cima para baixo: cabeçalho (o logo jsmd, voltar e avançar, o que os plugins põem ali, como o dos
// pets, e a engrenagem das configurações), o escopo ("Mostrando: …" com o `+` que cria pasta ou espaço, e a lista das pastas), as pastas com os espaços,
// os agentes de cada espaço e os worktrees sob o principal, a faixa "Tirar da pasta" durante o arrasto, as sugestões de repositório (tudo isso rola) e, fixa embaixo,
// a área "Precisa de você" (só com item; altura máxima de 40% da barra, rola sozinha; sem divisa arrastável). Só lê o que o herdr mantém vivo e o `shared` (via `cena()`); nenhuma leitura de git nova. Dois
// timers: o relógio de 1 min das idades, que só desenha com a vista à mostra, e a vigia dos limites de 5 min
// (`lib/limites-do-mod.js`, HERDR-100), só na barra do layout (a Espiar não arma), que lê o uso mesmo escondida. Conta de regra mora em lib/ (arrasto,
// arvore, fila); as peças de desenho em pecas-barra.js.
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, exec, notify, openOverlay, panes, pickFolder, run, shared, spaces, terminals, theme } from "herdr";
import { CHAVE as HISTORICO, anterior, lerHistorico, seguinte } from "../lib/historico.js";
import { confiar } from "../lib/confianca-do-mod.js";
import { atribuir, dobrarEspaco, dobrarPasta, espacoEstaDobrado, moverPasta, removerGuardado } from "../lib/pastas.js";
import { efeitoDoArrasto, lerAlvo, passouLimiar, realceDoArrasto } from "../lib/arrasto.js";
import { agentesDoEscopo } from "../lib/escopo.js";
import { limparOrdem, ordemNoEspaco } from "../lib/ordem.js";
import { arvoreDoGrupo, ehPrincipal, estadoNosso, maisUrgente, nomeDoAgente as nomeDoAgenteEm } from "../lib/arvore.js";
import {
  agentesVisiveis, alternarDobrarFilhos, arvoreDeFilhos, estadoDoFilho, nomeDoFilho, origemDoFilho, paiDobrado, tipoDoFilho,
} from "../lib/filhos.js";
import { contar, corMaisUrgente, destino, idade, ordenar } from "../lib/fila.js";
import { tetoNotificacoesPx, tetoPadrao } from "../lib/interface.js";
import { esquecer as esquecerArquivada, secaoAberta, visiveisNoEspaco } from "../lib/arquivadas.js";
import { idade as idadeSessao } from "../lib/sessoes.js";
import { nomeComPrograma } from "../lib/nome.js";
import { programaDe } from "../lib/agentes-proprios-do-mod.js";
import { fixadosDe } from "../lib/fixar.js";
import { comRemotos } from "../lib/remoto.js";
import { dadosDaAba } from "../lib/arvore.js";
import { registro } from "../lib/registro.js";
import { criarPeriodico } from "../lib/periodico.js";
import { armarVigiaDosLimites } from "../lib/limites-do-mod.js";
import { gerarIdRepo, recusarSugestao, reassociar } from "../lib/repos.js";
import { abrirMenuNovo } from "./novo.js";
import {
  abrirConfiguracoes, abrirDialogoDaPasta, abrirMenuCriar, abrirMenuArquivada, abrirMenuDoAgente, abrirMenuDoEspaco, abrirMenuDoFilho, abrirMenuFilhosDoPai,
  alternarSubsecaoEspaco, cena, cumprirPedidosDeAba, fecharComPergunta, moverParaEspaco, filaDoEscopo, focarFilho, irParaEscopo, mudarArquivadas, mudarFilhos, mudarOrdem,
  agentesComConfianca, mudarPastas, mudarRepos, mudarUi, novoEspacoEm, pastaDoItem, promoverChatFilho, reabrirEspacoGuardado, restaurarAbaGuardada, retomarArquivada,
} from "./estado.js";
import { botao, comSelos, icone, iconeDoPrograma, setasDoHistorico } from "./ui.js";
import {
  areaNotificacoes, blocoFilhos, cabecalhoDaPasta, cabecalhoSubsecao, divisaNotificacoes, faixaTirar, itemDeEscopo, linhaAgente, linhaArquivada,
  linhaAbaGuardada, linhaEspaco, linhaEspacoVazio, linhaFilho, linhaPrecisa, seletorDeEscopo, sugestao,
} from "./pecas-barra.js";

const RECUO_NA_PASTA = 18;
const RECUO_FORA = 8;
const RECUO_AGENTE = 28; // do começo do espaço: o ícone do agente fica sob o nome do espaço
const RECUO_RAMO = 22; // o worktree começa com o `├─` um pouco para dentro do principal

// Aplica o efeito de `efeitoDoArrasto`. `cx`: o do soltar (mudar o chat de espaço espera o `hc`).
function aplicar(e, cx) {
  if (!e) return;
  if (e.acao === "moverParaEspaco") {
    // O nome da aba nova: o da aba em que ele estava (se tinha), senão o do terminal; o foco fica onde está.
    const a = (agents() ?? []).find((x) => x.address === e.terminal);
    const nome = a?.tab_name || (terminals() ?? []).find((x) => x?.address === e.terminal)?.name || null;
    cx.spawn(async () => {
      const r = await moverParaEspaco(e.terminal, e.espaco, { nome });
      if (!r.ok) notify({ title: "Mover para outro espaço", body: r.erro, level: "error" });
    });
    return;
  }
  if (e.acao === "moverPasta") mudarPastas((x) => moverPasta(x, e.id, e.indice));
  else if (e.acao === "atribuir") mudarPastas((x) => atribuir(x, e.chave, e.pasta));
  else if (e.acao === "moverEspaco") run("space.move", { id: e.id, index: e.index });
  // A faxina é só aqui, ao gravar: quem arrasta um agente tem a lista de agentes de verdade na mão. Limpar a cada
  // desenho apagaria a ordem guardada no instante em que `agents()` ainda vem vazio (subida do app, máquina que caiu).
  else if (e.acao === "moverAgente") {
    const vivos = new Set((agents() ?? []).map((a) => a.address));
    mudarOrdem((o) => ordemNoEspaco(limparOrdem(o, vivos), e.chave, e.ordem));
  }
}

/** O texto do diálogo de fechar um terminal ocupado. */
const perguntaDeFechar = (nome, estado) =>
  estado === "blocked" ? `${nome} está esperando você. Fechar mesmo assim?` : `${nome} ainda está trabalhando. Fechar mesmo assim?`;

// O pickFolder do herdr não deixa escolher onde o seletor abre; o zenity abre na pasta da regra de caminho.
async function escolherPastaDoEspaco(p) {
  const raiz = (p.regras ?? []).find((r) => r.tipo === "caminho" && (r.maquina ?? null) === null)?.caminho;
  if (raiz) {
    const r = await exec("zenity", ["--file-selection", "--directory", "--title=Criar espaço", `--filename=${raiz.replace(/\/*$/, "/")}`], { timeout: 600_000 }).catch(() => null);
    if (r?.code === 0) return r.stdout.replace(/\n$/, "") || null;
    if (r?.code === 1) return null;
  }
  return pickFolder({ prompt: "Criar espaço" });
}

export class Barra {
  /** `vigiaDeLimites`: a barra do layout arma a vigia dos limites; a Espiar passa false. */
  init(_p, cx, { vigiaDeLimites = true } = {}) {
    this.subagentes = new Subagentes();
    this.relogio = criarPeriodico({ intervaloMs: 60_000, ler: async () => Date.now() });
    this.relogio.armar(cx);
    if (vigiaDeLimites) armarVigiaDosLimites(cx, this);
    this.menuFiltro = false;
    this.recolhidos = new Set();
    this.arrasto = null; // { tipo: "espaco" | "pasta", id, alvo, movendo }
    this.sobre = null; // o endereço do agente com o ponteiro em cima (mostra o ×)
    this.sobreFilho = null; // o endereço do chat filho com o ponteiro em cima (mostra promover e ×)
    this.escolhendo = false; // a lista de escopos está aberta
    this.espiar = false; // no overlay Espiar: sem divisa arrastável, teto fixo em 40%
    this.aoFixar = null; // no overlay Espiar: o botão de fixar a barra, no cabeçalho
    this.alturaBarra = 0;
    this.arrastoTeto = null; // { y, tetoPx }
    this.confiando = null; // terminal com "Confiar" em voo
    this.sobreVazio = null; // a chave do espaço guardado com o ponteiro em cima (mostra reabrir e ×)
    this.sobreArquivada = null; // a sessão arquivada com o ponteiro em cima (mostra Retomar e Esquecer)
    this.sobreGuardada = null; // a aba guardada com o ponteiro em cima (mostra o ×)
  }

  /** "Guardadas (n)" e "Arquivadas (n)" sob um espaço vivo, recolhidas por padrão; nada quando o espaço está recolhido. */
  subsecoes(t, c, s, recuo, chave, dobradoEspaco, agora, itemDe) {
    const passar = (campo, id) => (dentro, k) => {
      const novo = dentro ? id : this[campo] === id ? null : this[campo];
      if (novo !== this[campo]) {
        this[campo] = novo;
        k.notify();
      }
    };
    if (!chave || dobradoEspaco) return [];
    const el = [];
    const tabsGuardadas = (s.tabs ?? []).filter((tab) => tab.settled);
    const arquivadas = visiveisNoEspaco(c.arquivadas, chave);
    if (tabsGuardadas.length) {
      const abertaG = secaoAberta(c.arquivadas, chave, "guardadas");
      const nG = tabsGuardadas.length;
      el.push(cabecalhoSubsecao(t, {
        id: `guardadas-${s.id}`, iconeNome: "eye-off", rotulo: `Guardadas (${nG})`, aberta: abertaG, recuo,
        dicaAberta: "Abas escondidas com o programa ainda rodando — clique para expandir",
        dicaFechada: "Abas escondidas com o programa ainda rodando — clique para recolher",
        aoClicar: () => alternarSubsecaoEspaco(chave, "guardadas"),
      }));
      if (abertaG) {
        const paineis = panes() ?? [];
        const ags = comRemotos(agents() ?? [], terminals() ?? [], paineis, spaces() ?? []); // o Remote Control guardado
        for (const tab of tabsGuardadas) {
          const d = dadosDaAba(tab, s, paineis, ags, itemDe);
          el.push(linhaAbaGuardada(t, {
            id: `guardada-${tab.id}`, nome: d.nome, programa: d.programa, terminal: d.terminal, estado: d.estado, recuo,
            sobre: this.sobreGuardada === tab.id, aoPassar: passar("sobreGuardada", tab.id),
            dica: `${nomeComPrograma(d.nome, programaDe(d.programa, d.terminal))} — clique para voltar a mostrar a aba`,
            aoClicar: () => restaurarAbaGuardada(tab.id),
            aoFechar: (_e, k) => {
              k.stop_propagation();
              fecharComPergunta({ tab: tab.id }, "tab.close", { id: tab.id }, d.nome);
            },
          }));
        }
      }
    }
    const todasArq = c.arquivadas.porEspaco[chave] ?? [];
    if (todasArq.length) {
      const abertaA = secaoAberta(c.arquivadas, chave, "arquivadas");
      el.push(cabecalhoSubsecao(t, {
        id: `arquivadas-${s.id}`, iconeNome: "arquivo", rotulo: `Arquivadas (${todasArq.length})`, aberta: abertaA, recuo,
        dicaAberta: "Sessões encerradas e guardadas para retomar depois — clique para expandir",
        dicaFechada: "Sessões encerradas e guardadas para retomar depois — clique para recolher",
        aoClicar: () => alternarSubsecaoEspaco(chave, "arquivadas"),
      }));
      if (abertaA) {
        for (const entrada of arquivadas) {
          const kid = `${chave}-${entrada.id}`;
          const prog = { key: entrada.programa, name: entrada.programa === "claude" ? "Claude Code" : "Codex" };
          el.push(linhaArquivada(t, {
            id: `arq-${kid}`, entrada, programa: prog, recuo, agora,
            sobre: this.sobreArquivada === kid, aoPassar: passar("sobreArquivada", kid),
            dica: `${nomeComPrograma(entrada.titulo || "(sem título)", prog)} — arquivada há ${idadeSessao(entrada.quando, agora)}; clique para retomar`,
            aoClicar: () => retomarArquivada(entrada, { espacoId: s.id, chaveEspaco: chave }),
            aoRetomar: (_e, k) => { k.stop_propagation(); retomarArquivada(entrada, { espacoId: s.id, chaveEspaco: chave }); },
            aoEsquecer: (_e, k) => { k.stop_propagation(); mudarArquivadas((st) => esquecerArquivada(st, chave, entrada.id)); },
            aoDireito: (_e, k) => {
              k.stop_propagation();
              abrirMenuArquivada({ entrada, chaveEspaco: chave, espacoId: s.id, nomeEspaco: s.name });
            },
          }));
        }
      }
    }
    return el;
  }

  /**
   * O programa parado no diálogo de confiança da pasta (D77; o codex, que o herdr não vê como agente, e o claude, que
   * informa `blocked` nele): nome e origem vêm do
   * terminal (`terminals()`): num espaço, "espaço · pasta"; lançado pelo gestor em segundo plano, "ticket · épico".
   * "Confiar" responde ao diálogo com a tecla que a tela pede; o resto da linha leva ao terminal. O que ele não
   * conseguiu aparece numa linha a mais, até o desenho seguinte.
   */
  linhaDeConfianca(t, it, term, { porId, pastaPorId, pastaDoEspaco, agora, falha }) {
    const s = it.espaco ? porId.get(it.espaco) : null;
    const rot = term?.labels ?? {};
    const pasta = pastaPorId.get(it.espaco ? pastaDoEspaco(it.espaco) : it.pasta);
    const pastaDoDisco = String(term?.cwd ?? "").split("/").filter(Boolean).pop() ?? "";
    const origem = s ? [s.name, pasta?.nome].filter(Boolean).join(" · ")
      : rot["jsmd-herdr.ticket"] ? `ticket ${rot["jsmd-herdr.ticket"]} · épico ${rot["jsmd-herdr.epico"] ?? "?"}`
        : pastaDoDisco ? `${pastaDoDisco} · em segundo plano` : "em segundo plano";
    const d = destino(it);
    const quem = String(term?.program?.name || term?.program?.key || "programa").toLowerCase();
    return linhaPrecisa(t, {
      terminal: it.terminal,
      programa: term?.program ?? null,
      nome: term?.name || term?.program?.name || "codex",
      tipo: it.tipo,
      origem,
      idade: idade(it.desde, agora),
      dica: `Ver o terminal: o ${quem} espera você confiar na pasta ${term?.cwd ?? ""}`.trim(),
      aoClicar: () => run(d.name, d.args),
      erro: falha?.terminal === it.terminal ? falha.erro : null,
      acao: {
        id: "confiar",
        rotulo: "Confiar",
        carregando: this.confiando === it.terminal,
        rotuloCarregando: "Confiando…",
        dica: `Confiar na pasta ${term?.cwd ?? ""} e seguir: aperta no ${quem} a opção de confiar do diálogo (ele grava a decisão)`.replace("  ", " "),
        aoClicar: (_e, k) => k.spawn(async (k) => {
          this.confiando = it.terminal;
          k.notify();
          const r = await confiar(it.terminal);
          this.confiando = null;
          this.falhaDoConfiar = r.ok ? null : { terminal: it.terminal, erro: r.erro };
          k.notify();
        }),
      },
    });
  }

  render(cx) {
    this.relogio.noRender(cx);
    // A aba que um chat ganhou ao mudar de espaço (`moverParaEspaco`): nome e foco quando ela aparece. A barra está
    // sempre à mostra; a janela que pediu pode já não estar.
    cumprirPedidosDeAba();
    this.primeiro ??= Date.now();
    const agora = this.relogio.valor ?? this.primeiro;
    const t = theme();
    const contribuicoes = registro().barra;
    // As setas do histórico: o topo publica o histórico em `shared` a cada foco; aqui só se lê (sem a ida a caminho).
    const historico = lerHistorico(shared(HISTORICO));
    const vivosAgora = new Set((terminals() ?? []).filter((x) => x && (x.state === undefined || x.state === "live")).map((x) => x.address));
    const vivo = (x) => vivosAgora.has(x);
    const setas = { podeVoltar: Boolean(anterior(historico, vivo)), podeAvancar: Boolean(seguinte(historico, vivo)) };
    const c = cena();
    const lista = spaces() ?? [];
    const paineis = panes() ?? [];
    // O codex no diálogo de confiança num painel ganha linha (o item da fila é a fonte; para o herdr não é agente).
    const terms = terminals() ?? [];
    const agentes = agentesComConfianca(agents(), c.fila.itens, paineis, terms);
    const fixados = fixadosDe(terms);
    // O nome de um agente é o da aba dele (o mesmo do topo e da visão geral); na aba com dois, o do painel distingue.
    const nomeDoAgente = (a, abas) => nomeDoAgenteEm(a, abas, paineis, agentes);
    const pastaPorId = new Map(c.estado.pastas.map((p) => [p.id, p]));
    const corDe = (p) => (p ? t[p.cor] ?? t.accent : null);
    const itemDe = new Map(c.fila.itens.map((i) => [i.terminal, i]));
    const pastaDoEspaco = (id) => c.info.get(id)?.pasta ?? null;

    // O que espera em cada pasta ("*": fora de pasta) e se é só "pronto" (o selo fica na cor de pronto).
    const espera = { total: c.fila.itens.length, porPasta: {}, soPronto: {} };
    for (const it of c.fila.itens) {
      const k = pastaDoItem(c, it) ?? "*";
      espera.porPasta[k] = (espera.porPasta[k] ?? 0) + 1;
      espera.soPronto[k] = (espera.soPronto[k] ?? true) && it.tipo === "pronto";
    }

    // --- arrasto (a regra mora em lib/arrasto.js) ---
    const porId = new Map(lista.map((s) => [s.id, s]));
    const arvoreFilhos = arvoreDeFilhos(terms, agentes, c.filhos);
    const { filhosPorPai, aninhados, paiDe } = arvoreFilhos;
    const agentesPrincipais = agentesVisiveis(agentes, aninhados);
    const agentesOrdenados = agentesDoEscopo(agentesPrincipais, lista, c.ordem);
    const agentePorEndereco = new Map(agentes.map((a) => [a.address, a]));
    const enderecosPorEspaco = new Map();
    for (const a of agentesOrdenados) {
      if (!enderecosPorEspaco.has(a.space)) enderecosPorEspaco.set(a.space, []);
      enderecosPorEspaco.get(a.space).push(a.address);
    }
    const daCena = {
      pastas: c.estado.pastas,
      espaco: (id) => {
        const s = porId.get(id);
        const i = c.info.get(id);
        return s && i ? { chave: i.chave, pasta: i.pasta, por: i.por, maquina: s.machine ?? null, index: s.index } : null;
      },
      agente: (endereco) => {
        const a = agentes.find((x) => x.address === endereco);
        if (!a) return null;
        const ord = enderecosPorEspaco.get(a.space) ?? [];
        const indice = ord.indexOf(endereco);
        if (indice < 0) return null;
        const inf = c.info.get(a.space);
        return inf ? { espaco: a.space, chave: inf.chave, indice } : null;
      },
      agentesNoEspaco: (idEspaco) => enderecosPorEspaco.get(idEspaco) ?? [],
    };
    const realce = this.arrasto?.alvo ? realceDoArrasto(this.arrasto, lerAlvo(this.arrasto.alvo), daCena) : null;
    const eventos = (chaveAlvo, { arrastavel = true } = {}) => ({
      descer: arrastavel
        ? (e, k) => {
          k.stop_propagation();
          const al = lerAlvo(chaveAlvo);
          if (!al || al.tipo === "fora") return;
          this.arrasto = {
            tipo: al.tipo, id: al.id, alvo: null, movendo: false, origem: { x: e?.position?.x ?? 0, y: e?.position?.y ?? 0 },
          };
        }
        : null,
      mover: (e, k) => {
        const a = this.arrasto;
        if (!a) return;
        if (!passouLimiar(a, e)) return;
        const alvo = efeitoDoArrasto(a, lerAlvo(chaveAlvo), daCena) ? chaveAlvo : null;
        if (a.alvo !== alvo) {
          a.alvo = alvo;
          k.notify();
        }
      },
      soltar: (_e, k) => {
        const a = this.arrasto;
        this.arrasto = null;
        if (a?.movendo && a.alvo === chaveAlvo) aplicar(efeitoDoArrasto(a, lerAlvo(chaveAlvo), daCena), k);
        if (a) k.notify();
      },
    });
    const cancelar = (_e, k) => {
      if (this.arrasto) {
        this.arrasto = null;
        k.notify();
      }
    };
    const movendo = (tipo, id) => Boolean(this.arrasto?.movendo) && this.arrasto.tipo === tipo && this.arrasto.id === id;
    const realceDe = (chaveAlvo, tipo, id, pastaId) => ({
      alvo: (realce?.tipo === "pasta" && pastaId !== undefined && realce.pasta === pastaId)
        || (realce?.tipo === "espaco" && tipo === "espaco" && realce.espaco === id),
      linha: realce?.tipo === "linha" && realce.alvo === chaveAlvo ? realce.lado : null,
      origem: movendo(tipo, id),
    });

    // --- 2. Precisa de você ---
    // O erro do último "Confiar" fica só neste desenho.
    const falha = this.falhaDoConfiar ?? null;
    this.falhaDoConfiar = null;
    const precisa = ordenar(filaDoEscopo(c)).map((it) => {
      if (it.tipo === "confianca") return this.linhaDeConfianca(t, it, terms.find((x) => x?.address === it.terminal), { porId, pastaPorId, pastaDoEspaco, agora, falha });
      const a = agentes.find((x) => x.address === it.terminal);
      const s = porId.get(it.espaco) ?? (a ? porId.get(a.space) : undefined);
      const nomeEspaco = s?.name ?? a?.space_name ?? "";
      const pasta = pastaPorId.get(pastaDoEspaco(it.espaco));
      const d = destino(it);
      // O item de um chat filho diz de quem ele é ("subagente de {pai} · {espaço}").
      const filho = aninhados.has(it.terminal) ? arvoreFilhos.porEndereco.get(it.terminal) : null;
      const pai = filho ? agentePorEndereco.get(paiDe.get(it.terminal)) : null;
      return linhaPrecisa(t, {
        terminal: it.terminal,
        programa: a?.program ?? filho?.program ?? null,
        nome: filho ? nomeDoFilho(filho, a) : a ? nomeDoAgente(a, s?.tabs) : "terminal",
        tipo: it.tipo,
        origem: filho && pai ? origemDoFilho(filho, nomeDoAgente(pai, porId.get(pai.space)?.tabs), nomeEspaco)
          : [nomeEspaco, pasta?.nome].filter(Boolean).join(" · "),
        idade: idade(it.desde, agora),
        aoClicar: () => run(d.name, d.args),
      });
    });

    // --- 3. escopo ---
    const pastaDoEscopo = c.escopo ? pastaPorId.get(c.escopo) : null;
    const escolher = (id) => {
      this.escolhendo = false;
      irParaEscopo(id);
    };
    const { modo } = filtroAtual();
    const filtrando = modo !== "todas";
    const recolher = (evento, id, fechado, gravar) => {
      if (!filtrando) return gravar();
      if (fechado) this.recolhidos.add(id);
      else this.recolhidos.delete(id);
      evento.notify();
    };
    const fechado = (chave) => filtrando ? this.recolhidos.has(chave) : espacoEstaDobrado(c.estado, chave);
    const seletor = seletorDeEscopo(t, {
      filtro: filtrando ? modos[modo] : null,
      aoFiltrar: () => {
        this.menuFiltro = false;
        alternarFiltro();
      },
      aoEscolherFiltro: (_e, k) => {
        k.stop_propagation();
        this.escolhendo = false;
        this.menuFiltro = !this.menuFiltro;
        k.notify();
      },
      nome: pastaDoEscopo ? pastaDoEscopo.nome : "Todas as pastas", cor: corDe(pastaDoEscopo), aberto: this.escolhendo,
      aoClicar: (_e, k) => {
        this.menuFiltro = false;
        this.escolhendo = !this.escolhendo;
        k.notify();
      },
      aoCriar: () => abrirMenuCriar(),
    });
    const escopos = [itemDeEscopo(t, {
      id: "escopo-todas", nome: "Todas as pastas", cor: null, atual: c.escopo == null, espera: espera.total,
      dica: "Mostrar todas as pastas (ctrl-alt-a)", aoClicar: () => escolher(null),
    })].concat(c.estado.pastas.map((p) => itemDeEscopo(t, {
      id: `escopo-${p.id}`, nome: p.nome, cor: corDe(p), atual: c.escopo === p.id, espera: espera.porPasta[p.id] ?? 0,
      dica: `Mostrar só a pasta ${p.nome}`, aoClicar: () => escolher(p.id),
    })));

    // --- 4 a 6. pastas, espaços, agentes e worktrees ---
    const abasGuardadasDe = (s) => new Set((s?.tabs ?? []).filter((tab) => tab.settled).map((tab) => tab.id));
    if (modo === "trabalhando") {
      for (const [pai, filhos] of filhosPorPai) {
        filhosPorPai.set(pai, filhos.filter(({ term }) =>
          estadoDoFilho(term, agentePorEndereco.get(term.address), itemDe.get(term.address), estadoNosso) === "working"));
      }
    }
    const metadados = this.subagentes.metadata(terms, cx);
    const internos = new Map(assemble(agentesPrincipais, terms, metadados).map(no =>
      [no.address, modo === "trabalhando" ? ativos(no.children) : no.children]));
    const agentesDe = (idEspaco, s = porId.get(idEspaco)) => {
      const ocultas = s ? abasGuardadasDe(s) : new Set();
      return agentesOrdenados.filter((a) => a.space === idEspaco && !ocultas.has(a.tab)
        && (modo !== "trabalhando" || estadoNosso(itemDe.get(a.address), a) === "working" || internos.get(a.address)?.length || filhosPorPai.get(a.address)?.length));
    };
    const repoDe = (s) => {
      const r = c.info.get(s.id)?.repo;
      const comum = r ? c.repos.repos[r.id]?.comum : null;
      return r && comum ? { id: r.id, principal: ehPrincipal(r.topo, comum) } : null;
    };
    const estadosDosFilhos = (listaFilhos) => listaFilhos.map(({ term }) => {
      const agFilho = agentePorEndereco.get(term.address);
      return estadoDoFilho(term, agFilho, itemDe.get(term.address), estadoNosso);
    });
    const linhasDeAgentes = (s, recuo) => agentesDe(s.id, s).flatMap((a) => {
      const nome = nomeDoAgente(a, s.tabs);
      const estado = estadoNosso(itemDe.get(a.address), a);
      const chaveAlvo = `agente:${a.address}`;
      const evEspaco = eventos(`espaco:${s.id}`, { arrastavel: false });
      const evAgente = eventos(chaveAlvo, { arrastavel: !a.confianca && !a.remoto }); // quem não é agente não entra na ordem do herdr
      const filhos = filhosPorPai.get(a.address) ?? [];
      const subagentes = internos.get(a.address) ?? [];
      const total = filhos.length + countNodes(subagentes);
      const temFilhos = total > 0;
      // O filho promovido tem linha de agente; o botão direito dela oferece voltar para baixo do pai, se ele vive.
      const paiTerm = c.filhos.promovidos.includes(a.address) ? arvoreFilhos.porEndereco.get(arvoreFilhos.porEndereco.get(a.address)?.parent) : null;
      const promovidoDe = paiTerm ? nomeDoFilho(paiTerm, agentePorEndereco.get(paiTerm.address)) : null;
      const dobrado = temFilhos && paiDobrado(c.filhos, a.address);
      const urgenteFilhos = temFilhos && dobrado ? maisUrgente(estadosDosFilhos(filhos).concat(estados(subagentes))) : null;
      const dicaDobrar = dobrado
        ? `Expandir ${subagentes.length ? "subagentes" : "chats filhos"} (${total})`
        : `Recolher ${subagentes.length ? "subagentes" : "chats filhos"} (${total})`;
      // A linha tem um só ícone. O primeiro plugin que o desenhar ocupa o lugar do programa.
      let icone;
      for (const { f } of a.remoto ? [] : contribuicoes.iconeDoAgente) {
        icone = f(t, a, cx, { dono: this, nome, terminal: arvoreFilhos.porEndereco.get(a.address) });
        if (icone != null) break;
      }
      const fixado = fixados.has(a.address);
      // Selos no ícone: a antena do Remote Control e o alfinete de fixado (o pin do herdr, lib/fixar.js).
      if (a.remoto || fixado) {
        icone = comSelos(t, icone ?? iconeDoPrograma(t, programaDe(a.program, a.address), 14),
          { remoto: a.remoto ? `remoto-${a.address}` : null, fixado: fixado ? `fixado-${a.address}` : null });
      }
      const rotulo = nomeComPrograma(nome, programaDe(a.program, a.address), fixado ? "fixado" : null);
      const linha = linhaAgente(t, {
        icone,
        a, nome, estado, recuo, sobre: this.sobre === a.address && !this.arrasto?.movendo, // arrastando, nenhuma linha oferece o ×
        realce: realceDe(chaveAlvo, "agente", a.address, undefined),
        ev: {
          descer: evAgente.descer,
          mover: (e, k) => (this.arrasto?.tipo === "espaco" ? evEspaco.mover(e, k) : evAgente.mover(e, k)),
          soltar: (e, k) => (this.arrasto?.tipo === "espaco" ? evEspaco.soltar(e, k) : evAgente.soltar(e, k)),
        },
        // o nome inteiro mora na dica; quem está no diálogo de confiança não se arrasta (não entra na ordem do herdr)
        dica: a.confianca ? `${rotulo} — espera você confiar na pasta: ir ao terminal (o Confiar está nas Notificações)`
          : a.remoto ? `${rotulo} — sessões do Claude comandadas do celular ou do claude.ai: ir ao terminal`
            : `${rotulo} — ir para o agente (arraste para reordenar ou para levá-lo a outro espaço)`,
        aoClicar: () => run(a.confianca || a.remoto ? "pane.focus" : "agent.focus", { terminal: a.address }),
        aoPassar: (dentro, k) => {
          const novo = dentro ? a.address : this.sobre === a.address ? null : this.sobre;
          if (novo !== this.sobre) {
            this.sobre = novo;
            k.notify();
          }
        },
        aoFechar: (_e, k) => {
          k.stop_propagation();
          if (estado === "working" || estado === "blocked") {
            openOverlay({ mod: "jsmd-herdr", kind: "dialog", width: 380, height: 160,
              props: { view: "confirmar", acao: "terminal.kill", args: { terminal: a.address }, texto: perguntaDeFechar(nome, estado) } });
          } else run("terminal.kill", { terminal: a.address });
        },
        filhos: temFilhos ? {
          n: total,
          internos: subagentes.length,
          modelo: subagentes.length ? metadataLabel(metadados[a.address] ?? {}) : "",
          dobrado,
          urgenteFilhos,
          dicaDobrar,
          aoDobrar: (_e, k) => {
            k.stop_propagation();
            mudarFilhos((e) => alternarDobrarFilhos(e, a.address));
          },
        } : null,
        aoDireito: filhos.length
          ? (_e, k) => {
            k.stop_propagation();
            abrirMenuFilhosDoPai({ address: a.address, n: filhos.length, dobrado, nome, tab: a.tab });
          }
          : promovidoDe ? (_e, k) => {
            k.stop_propagation();
            abrirMenuDoFilho({ address: a.address, nome, nomePai: promovidoDe, promovido: true });
          }
            : (_e, k) => {
              k.stop_propagation();
              abrirMenuDoAgente({
                address: a.address, nome, tab: a.tab, espaco: s.id, folder: s.folder, machine: s.machine ?? null, programa: a.program, estado,
                ...(a.remoto ? { remoto: true } : {}),
              });
            },
      });
      if (!temFilhos || dobrado) return [linha];
      const linhasF = filhos.map(({ term, promovido }) => {
        const agFilho = agentePorEndereco.get(term.address);
        const nomeF = nomeDoFilho(term, agFilho);
        const estadoF = estadoDoFilho(term, agFilho, itemDe.get(term.address), estadoNosso);
        const tipo = tipoDoFilho(term);
        const ocupado = estadoF === "working" || estadoF === "blocked";
        return linhaFilho(t, {
          term, agente: agFilho, nome: nomeF, estado: estadoF, tipo, nomePai: nome, promovido,
          focado: agFilho?.focused ?? false,
          sobre: this.sobreFilho === term.address && !this.arrasto?.movendo,
          dica: `${nomeComPrograma(nomeF, programaDe(agFilho?.program ?? term.program, term.address))} — focar este chat filho`,
          aoClicar: () => focarFilho(term.address),
          aoPassar: (dentro, k) => {
            const novo = dentro ? term.address : this.sobreFilho === term.address ? null : this.sobreFilho;
            if (novo !== this.sobreFilho) {
              this.sobreFilho = novo;
              k.notify();
            }
          },
          aoPromover: (_e, k) => {
            k.stop_propagation();
            promoverChatFilho(term.address, k);
          },
          aoDireito: (_e, k) => {
            k.stop_propagation();
            abrirMenuDoFilho({ address: term.address, nome: nomeF, nomePai: nome, promovido });
          },
          aoFechar: (_e, k) => {
            k.stop_propagation();
            if (ocupado) {
              openOverlay({ mod: "jsmd-herdr", kind: "dialog", width: 380, height: 160,
                props: { view: "confirmar", acao: "terminal.kill", args: { terminal: term.address }, texto: perguntaDeFechar(nomeF, estadoF) } });
            } else run("terminal.kill", { terminal: term.address });
          },
        });
      });
      const linhas = [linha, ...subagentes.flatMap(no => this.subagentes.row(no, 1, recuo, t, s.id))];
      if (linhasF.length) linhas.push(blocoFilhos(t, a.address, recuo, linhasF));
      return linhas;
    });
    const filaNoEspaco = (idEspaco, idsExtra = []) => {
      const ids = new Set([idEspaco, ...idsExtra]);
      return c.fila.itens.filter((i) => ids.has(i.espaco));
    };
    const linhaDe = (s, p, recuo, ramo, { worktrees = [] } = {}) => {
      const chaveAlvo = `espaco:${s.id}`;
      const chave = c.info.get(s.id)?.chave;
      const ags = agentesDe(s.id, s);
      const wtIds = worktrees.map((w) => w.id);
      const nFilhos = ags.reduce((n, ag) => n + countNodes(internos.get(ag.address) ?? []) + (filhosPorPai.get(ag.address)?.length ?? 0), 0);
      const agsOcultos = ags.length + nFilhos + wtIds.reduce((n, id) => n + agentesDe(id).length, 0);
      // guardadas e arquivadas também somem com o espaço recolhido
      const podeDobrar = agsOcultos > 0 || worktrees.length > 0 || (s.tabs ?? []).some((tab) => tab.settled)
        || Boolean(chave && (c.arquivadas.porEspaco[chave] ?? []).length);
      const dobrado = podeDobrar && chave && fechado(chave);
      const itensEsp = filaNoEspaco(s.id, wtIds);
      const estadosFilhosEsp = ags.flatMap(ag => estadosDosFilhos(filhosPorPai.get(ag.address) ?? [])
        .concat(estados(internos.get(ag.address) ?? [])));
      const urgente = dobrado ? maisUrgente(ags.concat(wtIds.flatMap((id) => agentesDe(id)))
        .map((a) => estadoNosso(itemDe.get(a.address), a)).concat(estadosFilhosEsp)) : null;
      const nNotif = itensEsp.length;
      const corSelo = corMaisUrgente(t, itensEsp);
      const nWt = worktrees.length;
      const dicaDobrar = dobrado
        ? (nWt > 0 ? `Expandir espaço (${agsOcultos} ${agsOcultos === 1 ? "agente" : "agentes"}, ${nWt} worktree${nWt === 1 ? "" : "s"})`
          : `Expandir espaço (${agsOcultos} ${agsOcultos === 1 ? "agente" : "agentes"})`)
        : (nWt > 0 ? "Recolher espaço (esconde agentes e worktrees)" : "Recolher espaço (esconde os agentes)");
      const prefixoPasta = p ? `${p.nome} · ` : "";
      const maquinaTxt = s.machine ? ` (em ${s.machine})` : "";
      return linhaEspaco(t, s, {
        cor: corDe(p), recuo, ramo,
        dica: `${prefixoPasta}${s.folder || "~"}${maquinaTxt} — arraste para reordenar ou mover de pasta`,
        realce: realceDe(chaveAlvo, "espaco", s.id, undefined),
        ev: eventos(chaveAlvo, { arrastavel: !ramo }),
        aoClicar: () => run("space.select", { id: s.id }),
        aoDireito: (_e, k) => {
          k.stop_propagation();
          abrirMenuDoEspaco(s, { dobrado: Boolean(dobrado), podeDobrar });
        },
        mostrarMais: !this.arrasto?.movendo && (s.active || this.sobreEspaco === s.id),
        aoMais: (_e, k) => {
          k?.stop_propagation?.();
          if (dobrado && chave) recolher(k, chave, false, () => mudarPastas((e) => dobrarEspaco(e, chave, false)));
          abrirMenuNovo({ id: s.id, folder: s.folder, machine: s.machine ?? null });
        },
        aoPassar: (dentro, k) => {
          const novo = dentro ? s.id : this.sobreEspaco === s.id ? null : this.sobreEspaco;
          if (novo !== this.sobreEspaco) {
            this.sobreEspaco = novo;
            k.notify();
          }
        },
        dobrado: Boolean(dobrado),
        podeDobrar,
        urgente,
        nNotif,
        nAgentes: agsOcultos,
        corSelo,
        dicaDobrar,
        aoDobrar: podeDobrar ? (_e, k) => {
          k.stop_propagation();
          if (chave) recolher(k, chave, !dobrado, () => mudarPastas((e) => dobrarEspaco(e, chave, !dobrado)));
        } : null,
      });
    };

    // Um espaço guardado fora de pasta precisa do grupo "Fora de pasta" mesmo sem espaço vivo nele (o herdr sem espaço
    // nenhum, por exemplo); o de pasta que não existe mais também cai ali.
    const idsDePasta = new Set(c.estado.pastas.map((p) => p.id));
    const temForaGuardado = (c.estado.guardados ?? []).some((gd) => gd.pastaId == null || !idsDePasta.has(gd.pastaId));
    const gruposComGuardados = temForaGuardado && !c.grupos.some((g) => !g.pasta) ? [...c.grupos, { pasta: null, espacos: [] }] : c.grupos;
    const visiveis = gruposComGuardados.filter((g) => (c.escopo == null ? true : g.pasta?.id === c.escopo));
    const blocos = visiveis.flatMap((g) => {
      const arvore = arvoreDoGrupo(g.espacos, repoDe);
      const ramos = filtrando ? arvore.map(({ espaco, worktrees }) => ({
        espaco, worktrees: worktrees.filter((w) => agentesDe(w.id).length),
      })).filter(({ espaco, worktrees }) => agentesDe(espaco.id).length || worktrees.length) : arvore;
      if (filtrando && !ramos.length) return [];
      const p = filtrando && g.pasta ? { ...g.pasta, dobrada: this.recolhidos.has("pasta:" + g.pasta.id) } : g.pasta;
      const chaveAlvo = p ? `pasta:${p.id}` : "fora";
      const k = p ? p.id : "*";
      const urgente = p?.dobrada ? maisUrgente(g.espacos.flatMap((s) => agentesDe(s.id).map((a) => estadoNosso(itemDe.get(a.address), a)))) : null;
      const cab = cabecalhoDaPasta(t, {
        p, cor: corDe(p), n: filtrando ? ramos.reduce((n, r) => n + 1 + r.worktrees.length, 0) : g.espacos.length, urgente,
        espera: espera.porPasta[k] ?? 0, esperaCor: espera.soPronto[k] ? t.done : null,
        realce: realceDe(chaveAlvo, "pasta", p?.id ?? null, p ? p.id : null),
        ev: eventos(chaveAlvo, { arrastavel: Boolean(p) }),
        acoes: p ? {
          dobrar: (_e, kx) => {
            kx.stop_propagation();
            recolher(kx, chaveAlvo, !p.dobrada, () => mudarPastas((e) => dobrarPasta(e, p.id, !p.dobrada)));
          },
          mais: (_e, kx) => {
            kx.stop_propagation();
            kx.spawn(async () => {
              const folder = await escolherPastaDoEspaco(p);
              if (folder) novoEspacoEm(p.id, folder);
            });
          },
          editar: (_e, kx) => {
            kx.stop_propagation();
            abrirDialogoDaPasta(p.id);
          },
        } : null,
      });
      const recuo = p ? RECUO_NA_PASTA : RECUO_FORA;
      const pastaId = p?.id ?? null;
      const chavesVivas = new Set(g.espacos.map((s) => c.info.get(s.id)?.chave).filter(Boolean));
      const pastaDoGuardado = (gd) => (gd.pastaId != null && idsDePasta.has(gd.pastaId) ? gd.pastaId : null);
      const guardadosOrfaos = filtrando ? [] : (c.estado.guardados ?? []).filter((gd) => pastaDoGuardado(gd) === pastaId && !chavesVivas.has(gd.chave));
      const linhaGuardado = (gd) => {
        const prefixo = p ? `${p.nome} · ` : "";
        const pastaTxt = gd.pasta || "~";
        return linhaEspacoVazio(t, {
          id: `guardado-${gd.chave}`, nome: gd.nome, cor: corDe(p), recuo,
          dica: `${prefixo}${pastaTxt} — sem chat aberto; clique para reabrir este espaço`,
          mostrarAcoes: !this.arrasto?.movendo && this.sobreVazio === gd.chave,
          aoClicar: () => reabrirEspacoGuardado(gd),
          dicaMais: "Reabrir este espaço",
          aoMais: (_e, k) => {
            k?.stop_propagation?.();
            reabrirEspacoGuardado(gd);
          },
          aoRemover: (_e, k) => {
            k.stop_propagation();
            mudarPastas((e) => removerGuardado(e, gd.chave));
          },
          aoPassar: (dentro, k) => {
            const novo = dentro ? gd.chave : this.sobreVazio === gd.chave ? null : this.sobreVazio;
            if (novo !== this.sobreVazio) {
              this.sobreVazio = novo;
              k.notify();
            }
          },
        });
      };
      const linhasVivas = p?.dobrada ? [] : ramos.flatMap(({ espaco: s, worktrees }) => {
        const chave = c.info.get(s.id)?.chave;
        const dobrado = chave && fechado(chave);
        // o espaço vivo tem sempre a linha de sempre; "vazio" é só o que o herdr fechou e o mod guardou
        const linha = linhaDe(s, p, recuo, null, { worktrees });
        const subs = filtrando ? [] : this.subsecoes(t, c, s, recuo, chave, Boolean(dobrado), agora, itemDe);
        if (dobrado) return [linha, ...subs];
        return [
          linha,
          ...linhasDeAgentes(s, recuo + RECUO_AGENTE),
          ...worktrees.flatMap((w, i) => {
            const chW = c.info.get(w.id)?.chave;
            const dobW = chW && fechado(chW);
            const l = linhaDe(w, p, recuo + RECUO_RAMO, i === worktrees.length - 1 ? "└─" : "├─");
            if (dobW) return [l];
            return [l, ...linhasDeAgentes(w, recuo + RECUO_RAMO + RECUO_AGENTE)];
          }),
          ...subs,
        ];
      });
      const linhas = p?.dobrada ? [] : linhasVivas.concat(guardadosOrfaos.map((gd) => linhaGuardado(gd)));
      const vazia = p && !p.dobrada && g.espacos.length === 0 && guardadosOrfaos.length === 0;
      const evVazia = eventos(chaveAlvo, { arrastavel: false });
      return v_flex().id(`grupo-${k}`).flex_none().gap(1).child(cab).children(linhas)
        .when(Boolean(vazia), (el) => el.child(div().id(`vazia-${p.id}`).h(26).flex_none().pl(recuo + RECUO_AGENTE).flex().items_center()
          .text_size(12).text_color(t.dim).on_mouse_move(evVazia.mover).on_mouse_up("left", evVazia.soltar).child("Nenhum espaço")));
    });

    // A faixa "Tirar da pasta": só enquanto se arrasta um espaço que está numa pasta.
    const arrastandoDePasta = Boolean(this.arrasto?.movendo) && this.arrasto.tipo === "espaco"
      && (daCena.espaco(this.arrasto.id)?.pasta ?? null) !== null;
    const evFora = eventos("fora", { arrastavel: false });

    // --- 9. sugestões ---
    const sugestoes = Object.entries(c.repos.sugestoes ?? {}).map(([comumNovo, idAntigo]) => sugestao(t, {
      idAntigo, nome: c.repos.repos[idAntigo]?.nome ?? "O repositório",
      aoReassociar: () => mudarRepos((r) => reassociar(r, comumNovo)),
      aoRecusar: () => mudarRepos((r) => recusarSugestao(r, comumNovo, gerarIdRepo)),
    }));

    const filaEscopo = filaDoEscopo(c);
    const contagens = contar(filaEscopo);
    // Durante o arrasto o teto vive só nesta cópia; o `shared` só recebe ao soltar (publicar a cada pixel redesenha tudo).
    const tetoAgora = this.espiar ? tetoPadrao() : this.arrastoTeto?.atual ? { px: this.arrastoTeto.atual } : c.ui.tetoNotificacoes;
    const { maxH } = tetoNotificacoesPx(this.alturaBarra, tetoAgora);
    const evTeto = this.espiar || precisa.length === 0 ? null : {
      descer: (e, k) => {
        k.stop_propagation();
        if ((e?.click_count ?? 1) >= 2) {
          mudarUi((u) => ({ ...u, tetoNotificacoes: tetoPadrao() }));
          return;
        }
        this.arrastoTeto = { y: e.position.y, tetoPx: typeof maxH === "number" ? maxH : Math.round(this.alturaBarra * 0.4), atual: null };
      },
      mover: (e, k) => {
        if (!this.arrastoTeto || !this.alturaBarra) return;
        const dy = this.arrastoTeto.y - e.position.y;
        const novo = Math.round(this.arrastoTeto.tetoPx + dy);
        const minTeto = 84;
        const maxPx = Math.max(minTeto, Math.floor(this.alturaBarra * 0.7));
        const px = Math.max(minTeto, Math.min(maxPx, novo));
        if (px === this.arrastoTeto.atual) return;
        this.arrastoTeto.atual = px;
        k.notify();
      },
      soltar: (_e, k) => {
        if (!this.arrastoTeto) return;
        const px = this.arrastoTeto.atual;
        this.arrastoTeto = null;
        if (px) mudarUi((u) => ({ ...u, tetoNotificacoes: { px } }));
        k.notify();
      },
    };
    const divisa = evTeto ? divisaNotificacoes(t, { arrastando: Boolean(this.arrastoTeto), ev: evTeto }) : null;

    return v_flex().id("barra").size_full().min_h(0).bg(t.chrome).text_color(t.foreground)
      .on_size_change((tam, k) => {
        const h = tam?.height ?? tam?.h ?? 0;
        if (h && h !== this.alturaBarra) {
          this.alturaBarra = h;
          k.notify();
        }
      })
      .on_hover((dentro, k) => !dentro && cancelar(null, k))
      .on_mouse_up("left", cancelar)
      // 1. cabeçalho: o logo, voltar e avançar (o topo atende: o histórico e a ida a caminho moram lá), e os dos plugins
      .child(h_flex().h(44).flex_none().pl(12).pr(8).gap(6).items_center().border_b(1).border_color(t.border)
        .child(div().id("logo-jsmd").size(26).flex_none().flex().items_center().justify_center().tooltip("jsmd · jsmd-herdr")
          .child(image(icone("jsmd")).size(20).flex_none()))
        .child(setasDoHistorico(t, { ...setas, aoIr: (d) => run(d < 0 ? "jsmd-herdr.topo.voltar" : "jsmd-herdr.topo.avancar") }))
        .child(div().flex_1().min_w(0))
        .children(contribuicoes.botaoDoCabecalho.map(({ f }) => f(t, cx)).filter((el) => el != null))
        // as configurações moram aqui (usuário, 2026-12-06); com a barra escondida, só pelo ctrl-, e pela paleta
        .child(botao(t, { id: "configuracoes", icone: "gear", dica: "Configurações (ctrl-,)", aoClicar: () => void abrirConfiguracoes() }))
        .when(Boolean(this.aoFixar), (el) => el.child(botao(t, { id: "fixar-barra", icone: "sidebar", dica: "Fixar a barra (ctrl-shift-b)", aoClicar: () => this.aoFixar?.() }))))
      .child(v_flex().id("lista").flex_1().min_h(0).px(6).py(8).gap(8).overflow_y_scrollbar()
        .on_window_mouse_move((e, k) => {
          if (!this.arrasto) return;
          if (!e.pressed_button) {
            cancelar(e, k);
            return;
          }
          if (passouLimiar(this.arrasto, e) && this.arrasto.movendo) k.notify();
        })
        .child(v_flex().flex_none().gap(2)
          .child(seletor)
          .when(this.menuFiltro, (el) => el.child(v_flex().flex_none().p(4).gap(2).rounded(8).bg(t.raised)
            .border(1).border_color(t.border).children(Object.entries(modos).map(([id, nome]) => itemDeEscopo(t, {
              id: `filtro-${id}`, nome, cor: null, atual: id === modo, espera: 0, dica: nome,
              aoClicar: (_e, k) => {
                this.menuFiltro = false;
                escolherFiltro(id);
                k.notify();
              },
            })))))
          .when(filtrando && !blocos.length, (el) => el.child(div().p(8).text_size(12).text_color(t.dim)
            .child(modo === "abertas" ? "Nenhuma sessão aberta" : "Nenhuma sessão trabalhando")))
          .when(this.escolhendo, (el) => el.child(v_flex().id("escopos").flex_none().p(4).gap(2).rounded(8).bg(t.raised)
            .border(1).border_color(t.border).children(escopos))))
        .child(v_flex().flex_none().gap(6).children(blocos))
        .when(arrastandoDePasta, (el) => el.child(faixaTirar(t, { alvo: realce?.tipo === "pasta" && realce.pasta === null, ev: evFora })))
        .when(!filtrando && sugestoes.length > 0, (el) => el.child(v_flex().flex_none().gap(6).children(sugestoes))))
      // 7. Notificações: área própria embaixo, só com item
      .when(precisa.length > 0, (el) => el.child(areaNotificacoes(t, { elementos: precisa, contagens, maxH, divisa })));
  }
}
