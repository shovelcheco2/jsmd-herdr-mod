import { alternarFiltro } from "../lib/filtro.js";
// Barra de topo (44 px): barra lateral (e, só com ela escondida, voltar e avançar, que moram no cabeçalho dela), o lugar
// onde você está (pasta, espaço), as abas do espaço em pílulas, nova aba, as ferramentas ("esperando em outras pastas",
// os adicionais, um separador, visão geral, plugins e mostrar/esconder o painel) e os botões da janela. Toda coisa
// clicável tem dica. É também quem atende as teclas (`comando`) e quem mantém a fila e o escopo coerentes a cada desenho.
// Só lê o que o herdr já mantém vivo: nenhuma leitura de arquivo. A exceção é o codex na subida (D77): enquanto um
// codex sem estado está aberto, o `topo` lê a tela dele (`hc read`) atrás do diálogo de confiança da pasta, a cada 2 s
// e por no máximo 30 s, só à mostra (`lib/confianca-do-mod.js`). A outra são os limites das contas em uso: com algum
// agente trabalhando e a janela ativa, o timer de 5 s marca e o desenho relê (o Codex a cada 5 s, quem abre processo
// ou usa a rede a cada 30 s). Parado, o timer não pede desenho e nenhum processo sai.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, checking, focused, keys, layout, openOverlay, panes, run, setAgentOrder, shared, terminals, theme, window } from "herdr";
import { blocoDePasta, botao, contador, icone, iconeDoPrograma, marcaDeEstado, monograma, segurar, setasDoHistorico, translucida } from "./ui.js";
import { barraEscondida } from "./borda.js";
import { anelNoTopo, contaNoTopo } from "./pecas-contas.js";
import { CHAVE_DOS_LIMITES_NO_TOPO, agentesPorConta, idsParaLer, etiquetasDoTopo, limitesRecolhidos, ordenarPorUso } from "../lib/contas/apresentacao.js";
import { catalogo } from "../lib/contas/config.js";
import { CHAVES_DAS_CONTAS, lerConfigDasContas, leitorDasContas, publicarResumoDasContas } from "../lib/contas-do-mod.js";
import { abrirMenuNovo } from "./novo.js";
import {
  abrirCaptura, abrirConfiguracoes, abrirDialogoDaPasta, abrirMenuDaAba, assentarEspacoNovo, cena, filaDoEscopo, focarTerminal, irParaEscopo,
  agentesComConfianca, manterChaves, manterEscopo, migrarSePreciso, pastaDoItem, novoEspaco, pedirRepos, reconciliarFila, sincronizarGuardados,
} from "./estado.js";
import { efeitoDoArrasto, lerAlvo, passouLimiar, realceDoArrasto } from "../lib/arrasto.js";
import { linhaDeQuedaVertical } from "./pecas-barra.js";
import { abrirTrocar } from "./trocar.js";
import { publicar } from "../lib/publicar.js";
import { CHAVE as HISTORICO, anterior, lerHistorico, observar, pedirIda, seguinte } from "../lib/historico.js";
import { agentesVisiveis, arvoreDeFilhos } from "../lib/filhos.js";
import { agentesDoEscopo, enesimo, itensFora, proximoAgente, proximoEscopo, vizinhoAberto } from "../lib/escopo.js";
import { contar, destino, ordenar } from "../lib/fila.js";
import { precisaConfirmar, textoDaConfirmacao } from "../lib/fechar.js";
import { agenteDaAba, dadosDaAba, estadoDaAba, nomeDaAba, painelDaAba } from "../lib/arvore.js";
import { fixadasPrimeiro, fixadosDe } from "../lib/fixar.js";
import { MAX_NOME, nomeComPrograma, nomeCurto } from "../lib/nome.js";
import { programaDe } from "../lib/agentes-proprios-do-mod.js";
import { colunasDoLado, filhoAtivo, modsForaDaArea, janelasDoLayout, janelasLigadas, lerDesligadas, CHAVE_DA_ORDEM, noDoLayout, todasAsJanelas, visivel } from "../lib/janela.js";
import { registro } from "../lib/registro.js";
import { vigiarConfianca } from "../lib/confianca-do-mod.js";

// O filho que o `stack` `centro` mostra agora; sem layout vale "main".
const centroAtivo = () => filhoAtivo(layout(), "centro") ?? "main";

const alternarGeral = () => run("layout.select", { stack: "centro", child: centroAtivo() === "geral" ? "main" : "geral" });

/** O escritório (M6-e) é plugin de pasta própria: o núcleo só sabe que ele está instalado pelo `MODS` do índice gerado. */
const ESCRITORIO = "jsmd-herdr-escritorio";
/** O botão só existe com o plugin no `MODS` e o bloco dele no `centro` do layout (o layout pode ter sido editado à mão). */
const escritorioNoCentro = () => registro().mods.includes(ESCRITORIO) && (noDoLayout(layout(), "centro")?.children ?? []).some((f) => f?.id === "escritorio");
/** A tecla que a pessoa tem para abrir o escritório (`keys()` do herdr); sem ela, a dica não promete tecla. */
const teclaDoEscritorio = () => (keys() ?? []).find((k) => k?.action === "jsmd-herdr.topo.centro:escritorio")?.keys ?? null;

/**
 * Alterna a pilha `centro` entre o filho `id` e o `main` (a tecla de um plugin com bloco no centro, como a
 * do escritório: um plugin de pasta própria escondido não recebe comando). Filho que não está na pilha não faz nada.
 */
export function alternarCentro(id) {
  const filhos = noDoLayout(layout(), "centro")?.children;
  if (!Array.isArray(filhos) || !filhos.some((f) => f?.id === id)) return;
  run("layout.select", { stack: "centro", child: centroAtivo() === id ? "main" : id });
}

/**
 * Mostra ou esconde uma coluna do lado (`topo.lado:<id>`, o botão de um plugin de pasta própria nas ferramentas): só uma que existe
 * na área de trabalho, fora do centro e do painel. O mod dela sabe que está escondido pelo `hidden` do nó (pesquisa 6.19).
 */
export function alternarLado(id) {
  if (typeof id !== "string" || !colunasDoLado(layout()).includes(id)) return;
  run("layout.toggle", { id });
}

/**
 * Os botões dos plugins de pasta própria (do índice) cuja coluna está no lado do layout (o layout pode ter sido editado à mão). Se o
 * layout ainda tem um bloco do mesmo mod fora da área de trabalho (o botão antigo dele num layout editado), o nosso fica
 * de fora: seriam dois botões para a mesma coluna (o instalador avisa para tirá-lo).
 */
const botoesDoLado = () => {
  const l = layout();
  const lado = colunasDoLado(l);
  const fora = modsForaDaArea(l);
  return registro().botoes.filter((b) => lado.includes(b.coluna) && !fora.has(b.mod));
};

/**
 * A tecla de uma janela do painel: mostra o painel nela; se ela já está à mostra com o painel visível, esconde o
 * painel (a mesma tecla abre e fecha). Janela que o mod não conhece não faz nada.
 */
export function mostrarJanela(id) {
  const l = layout();
  // A tecla de uma janela de plugin que saiu (ficou no keys.json) ou de uma janela desligada não faz nada.
  if (!janelasLigadas(janelasDoLayout(l, todasAsJanelas(registro().janelas)), lerDesligadas(shared(CHAVE_DA_ORDEM))).some((j) => j.id === id)) return;
  if (visivel(l, "painel") && filhoAtivo(l, "janelas") === id) return run("layout.hide", { id: "painel" });
  run("layout.show", { id: "painel" });
  run("layout.select", { stack: "janelas", child: id });
}

/** Fecha a aba; fixada, ou com agente trabalhando ou bloqueado, pergunta antes (a vista `confirmar`). */
export function fecharAba(aba) {
  const ags = agents() ?? [];
  const alvo = { tab: aba.id };
  if (!aba.fixada && !precisaConfirmar(ags, alvo)) return run("tab.close", { id: aba.id });
  const texto = aba.fixada ? `"${aba.nome}" está fixada. ${textoDaConfirmacao(ags, alvo)}` : textoDaConfirmacao(ags, alvo, aba.nome);
  openOverlay({
    mod: "jsmd-herdr", kind: "dialog", width: 380, height: 160,
    props: { view: "confirmar", acao: "tab.close", args: { id: aba.id, confirmed: true }, texto },
  });
}

// Terminal que ainda existe (voltar e avançar pulam os que fecharam).
function vivos() {
  const s = new Set((terminals() ?? []).filter((t) => t && (t.state === undefined || t.state === "live")).map((t) => t.address));
  return (t) => s.has(t);
}

export class Topo {
  init(_props, cx) {
    this.memoria = {};
    this.snapshotsEspacos = [];
    this.indo = null; // voltar/avançar pedido, até o foco chegar (lib/historico.js `pedirIda`)
    this.ordem = null;
    this.sob = null; // a aba sob o mouse (mostra o ×)
    this.arrasto = null; // { tipo: "aba", id, alvo, movendo, origem }
    migrarSePreciso();
    this.relerLimites = !checking();
    if (!checking()) cx.timer.every(5_000, (k) => {
      if (!this.trabalhando || !window()?.visible || !window()?.active) return;
      this.relerLimites = true;
      k.notify();
    });
  }

  atualizarLimites(cx, emUso) {
    if (!this.relerLimites || !emUso.size || !window()?.visible || !window()?.active) return;
    this.relerLimites = false;
    const agora = Date.now();
    const contas = catalogo();
    const ids = new Set(idsParaLer(lerConfigDasContas()));
    const pendentes = [];
    for (const conta of contas) {
      const { id } = conta;
      if (!ids.has(id) || leitorDasContas.lendo(id)) continue;
      const anterior = leitorDasContas.ver(id);
      // Leitores que abrem um processo ou usam a rede precisam de um intervalo maior.
      const local = (conta.proprio?.base ?? id) === "codex";
      const intervalo = anterior?.aviso || !emUso.has(id) ? 120_000 : local ? 5_000 : 30_000;
      if (!anterior || agora - anterior.lidoEm >= intervalo) pendentes.push(id);
    }
    if (!pendentes.length) return;
    cx.spawn(async (k) => {
      await leitorDasContas.pedir(pendentes, () => {
        // Na primeira rodada, preserve o resumo salvo até todas as contas terem uma leitura.
        if (pendentes.some((id) => !leitorDasContas.ver(id))) return;
        publicarResumoDasContas();
        k.notify();
      });
    });
  }

  // Tudo o que o desenho precisa manter em dia: fila, repositórios, escopo, espaço novo e a ordem dos agentes do herdr.
  manter(c) {
    const fila = reconciliarFila();
    pedirRepos(c);
    manterEscopo(c, this.memoria);
    assentarEspacoNovo(c);
    this.snapshotsEspacos = sincronizarGuardados(c, this.snapshotsEspacos ?? []);
    manterChaves(c); // depois dos guardados: relê o que eles gravaram
    this.seguirFoco();
    const ags = agents() ?? [];
    const abasGuardadas = new Set();
    for (const s of c.espacos) for (const tab of s.tabs ?? []) if (tab.settled) abasGuardadas.add(tab.id);
    // a navegação anda pelas linhas principais da barra: o filho sob um pai fica de fora; abas guardadas ficam de fora
    const { aninhados } = arvoreDeFilhos(terminals() ?? [], ags, c.filhos);
    const ordem = agentesDoEscopo(agentesVisiveis(ags, aninhados), c.lista, c.ordem)
      .filter((a) => !abasGuardadas.has(a.tab)).map((a) => a.address);
    const chave = JSON.stringify(ordem);
    if (chave !== this.ordem) {
      this.ordem = chave;
      setAgentOrder(ordem);
    }
    return fila;
  }

  /**
   * O histórico de foco: o foco mudando é evento (o herdr redesenha), e cada desenho compara o terminal focado com o
   * de agora no histórico. Publica só quando muda. Devolve o histórico em dia.
   */
  seguirFoco() {
    const antes = lerHistorico(shared(HISTORICO));
    const { historico, indo } = observar(antes, focused()?.terminal ?? null, this.indo);
    this.indo = indo;
    if (historico !== antes) publicar(HISTORICO, historico);
    return historico;
  }

  pairarNoLimite(id, dentro, cx) {
    const agora = dentro ? id : this.limiteSobMouse === id ? null : this.limiteSobMouse;
    if (agora === this.limiteSobMouse) return;
    this.limiteSobMouse = agora;
    cx.notify();
    if (!dentro || checking() || leitorDasContas.lendo(id)) return;
    const conta = catalogo().find((p) => p.id === id);
    if ((conta?.proprio?.base ?? id) !== "claude") return;
    const ultima = leitorDasContas.ver(id)?.lidoEm;
    if (ultima != null && Date.now() - ultima < 15_000) return;
    cx.spawn(async (cx) => {
      await leitorDasContas.pedir([id]);
      publicarResumoDasContas();
      cx.notify();
    });
  }

  /** Voltar (-1) ou avançar (+1) no histórico de foco. */
  navegar(direcao) {
    const h = this.seguirFoco();
    const ida = pedirIda(h, direcao, vivos(), this.indo);
    if (!ida) return;
    this.indo = ida;
    focarTerminal(ida.terminal);
  }

  comando({ acao, arg }) {
    const c = cena();
    const selecionar = (id) => id && run("space.select", { id });
    const doEscopo = () => agentesDoEscopo(agents() ?? [], c.lista);
    const agente = (delta) => {
      const terminal = proximoAgente(doEscopo(), focused()?.terminal ?? null, delta);
      if (terminal) run("agent.focus", { terminal });
    };
    const dobrado = (s) => Boolean(c.estado.pastas.find((p) => p.id === c.pastaDe(s))?.dobrada);
    switch (acao) {
      case "espaco": return selecionar(enesimo(c.lista, Number(arg)));
      case "espaco-anterior": return selecionar(vizinhoAberto(c.lista, c.ativo?.id, -1, dobrado));
      case "espaco-seguinte": return selecionar(vizinhoAberto(c.lista, c.ativo?.id, 1, dobrado));
      case "agente-anterior": return agente(-1);
      case "agente-seguinte": return agente(1);
      case "voltar": return this.navegar(-1);
      case "avancar": return this.navegar(1);
      case "trocar": return abrirTrocar(Number(arg) < 0 ? -1 : 1);
      case "precisa": {
        // o primeiro da pasta em foco; sem nenhum nela, o primeiro de qualquer pasta (o escopo segue o espaço)
        const primeiro = ordenar(filaDoEscopo(c))[0] ?? ordenar(c.fila.itens)[0];
        if (!primeiro) return;
        const d = destino(primeiro);
        run(d.name, d.args);
        return;
      }
      case "escopo-seguinte": return irParaEscopo(proximoEscopo(c.estado, c.escopo));
      case "filtro": return alternarFiltro();
      case "todas": return irParaEscopo(null);
      case "geral": return alternarGeral();
      case "novo-espaco": return novoEspaco();
      case "nova-pasta": return void abrirDialogoDaPasta(null);
      case "capturar": return void abrirCaptura();
      case "painel": return run("layout.toggle", { id: "painel" });
      case "config": return void abrirConfiguracoes(arg || null); // `topo.config:contas` abre na seção
      case "janela": return mostrarJanela(arg);
      case "centro": return alternarCentro(arg);
      case "lado": return alternarLado(arg);
      default: return;
    }
  }

  render(cx) {
    const t = theme();
    const c = cena();
    vigiarConfianca(cx, { dono: this }); // antes da fila: quem saiu do diálogo de confiança já sai dela neste desenho
    const fila = this.manter(c); // a fila já reconciliada: o contador não espera o próximo desenho
    const espaco = c.ativo;
    const itemDe = new Map(fila.itens.map((i) => [i.terminal, i]));
    const tabsVivos = (espaco?.tabs ?? []).filter((a) => !a.settled);
    const paineisAgora = panes() ?? [];
    const termsAgora = terminals() ?? [];
    const fixados = fixadosDe(termsAgora);
    const ags = agentesComConfianca(agents(), fila.itens, paineisAgora, termsAgora);
    // as fixadas à esquerda, como no navegador; o `index` do arrasto segue o do herdr (só reordena dentro do grupo)
    const abas = fixadasPrimeiro(tabsVivos.map((a) => dadosDaAba(a, espaco, paineisAgora, ags, itemDe, fixados)));
    const cenaAbas = {
      // o `index` é a posição do herdr (conta as abas guardadas), que é a que o `tab.move` entende
      aba: (id) => {
        const i = tabsVivos.findIndex((t) => t.id === id);
        if (i < 0) return null;
        const index = Number.isInteger(tabsVivos[i].index) ? tabsVivos[i].index : i + 1;
        return { index, fixada: Boolean(abas.find((x) => x.id === id)?.fixada) };
      },
    };
    const realceAba = this.arrasto?.alvo ? realceDoArrasto(this.arrasto, lerAlvo(this.arrasto.alvo), cenaAbas) : null;
    const cancelarArrasto = (_e, k) => {
      if (!this.arrasto) return;
      this.arrasto = null;
      k.notify();
    };
    const eventosAba = (chaveAlvo) => ({
      descer: (e, k) => {
        k.stop_propagation();
        const al = lerAlvo(chaveAlvo);
        if (!al || al.tipo !== "aba") return;
        this.arrasto = {
          tipo: "aba", id: al.id, alvo: null, movendo: false, origem: { x: e?.position?.x ?? 0, y: e?.position?.y ?? 0 },
        };
      },
      mover: (e, k) => {
        const a = this.arrasto;
        if (!a) return;
        if (!passouLimiar(a, e)) return;
        const alvo = efeitoDoArrasto(a, lerAlvo(chaveAlvo), cenaAbas) ? chaveAlvo : null;
        if (a.alvo !== alvo) {
          a.alvo = alvo;
          k.notify();
        }
      },
      soltar: (_e, k) => {
        const a = this.arrasto;
        this.arrasto = null;
        // o hover não andou durante o arrasto: passa à aba onde soltou (senão a fixada arrastada segue expandida)
        if (a?.movendo) this.sob = lerAlvo(chaveAlvo)?.id ?? null;
        const efeito = a?.movendo && a.alvo === chaveAlvo ? efeitoDoArrasto(a, lerAlvo(chaveAlvo), cenaAbas) : null;
        if (efeito?.acao === "moverAba") run("tab.move", { id: efeito.id, index: efeito.index });
        if (a) k.notify();
      },
    });
    const j = window(); // null no init e no `herdr-app check`
    const pasta = espaco ? c.estado.pastas.find((p) => p.id === c.pastaDe(espaco)) ?? null : null;
    const corDaPasta = pasta ? t[pasta.cor] ?? t.accent : null; // o monograma do espaço na cor da pasta
    const deFora = itensFora(fila.itens, c.escopo, (_id, it) => pastaDoItem(c, it));
    const fora = deFora.length;
    const emUso = agentesPorConta(ags.map((a) => ({ programa: a.program?.key, proprio: programaDe(a.program, a.address)?.proprio ?? null })), catalogo());
    const trabalhando = ags.some((a) => a.status === "working");
    if (trabalhando !== this.trabalhando && !checking()) this.relerLimites = true;
    this.trabalhando = trabalhando;
    this.atualizarLimites(cx, emUso);
    const limites = ordenarPorUso(etiquetasDoTopo(shared(CHAVES_DAS_CONTAS.resumo), Date.now()), emUso);
    const recolhidos = limitesRecolhidos(shared(CHAVE_DOS_LIMITES_NO_TOPO));
    const foraCont = contar(deFora);
    const detalheFora = [
      foraCont.erro > 0 ? `${foraCont.erro} erro${foraCont.erro === 1 ? "" : "s"}` : null,
      foraCont.espera > 0 ? `${foraCont.espera} espera` : null,
      foraCont.pronto > 0 ? `${foraCont.pronto} finalizado${foraCont.pronto === 1 ? "" : "s"}` : null,
    ].filter(Boolean).join(", ");
    const geralAberto = centroAtivo() === "geral";
    const h = lerHistorico(shared(HISTORICO)); // já em dia: `manter` acabou de seguir o foco
    const vivo = vivos();
    const base = this.indo ? { ...h, cursor: this.indo.indice } : h;
    const podeVoltar = Boolean(anterior(base, vivo));
    const podeAvancar = Boolean(seguinte(base, vivo));

    const pilula = (a) => {
      const chave = `aba:${a.id}`;
      const ev = eventosAba(chave);
      const arrastando = Boolean(this.arrasto?.movendo) && this.arrasto?.id === a.id;
      // A fixada fica só com o ícone (e a marca de estado) e expande com o mouse em cima: nome e ×.
      const compacta = a.fixada && (this.sob !== a.id || arrastando);
      const mostraX = (a.ativa || this.sob === a.id) && !arrastando;
      const programa = programaDe(a.programa, a.terminal);
      const base = nomeComPrograma(a.nome, programa, a.fixada ? "fixada" : null);
      const dica = a.pasta ? `${base} — ${a.pasta} (arraste para reordenar)` : `${base} (arraste para reordenar)`;
      const linha = realceAba?.tipo === "linha" && realceAba.alvo === chave ? realceAba.lado : null;
      const el = h_flex().id(`aba-${a.id}`).relative().h(28).px(9).gap(6).rounded(14).items_center().flex_none().text_size(12.8).cursor_pointer()
        .border(1).border_color(a.ativa ? t.border : t.surface).font_weight(400)
        .text_color(a.ativa ? t.foreground : t.muted)
        .bg(a.ativa ? t.raised : t.surface)
        .when(!a.ativa, (e) => e.hover((s) => s.bg(t.hover)))
        .when(arrastando, (e) => e.opacity(0.45))
        .when(!this.arrasto?.movendo, (e) => e.tooltip(dica))
        .on_hover((sobre, cx) => {
          if (this.arrasto?.movendo) return;
          const novo = sobre ? a.id : this.sob === a.id ? null : this.sob;
          if (novo === this.sob) return;
          this.sob = novo;
          cx.notify();
        })
        .on_mouse_down("left", (e, k) => {
          segurar(e, k);
          ev.descer(e, k);
        })
        .on_mouse_move(ev.mover)
        .on_mouse_up("left", ev.soltar)
        .on_click((e) => {
          run("tab.select", { id: a.id });
          // Como a barra de abas do herdr (e a bettr-tabs): o duplo clique renomeia, e o herdr pergunta o nome.
          if ((e?.click_count ?? 1) === 2) run("tab.rename", { id: a.id });
        })
        .on_mouse_down("right", (e, k) => {
          k.stop_propagation();
          abrirMenuDaAba({ id: a.id, nome: a.nome, espaco: espaco?.id, folder: espaco?.folder, machine: espaco?.machine ?? null, settled: false });
        })
        .when(Boolean(linha), (e) => e.child(linhaDeQuedaVertical(t, `queda-aba-${a.id}`, linha)))
        .when(Boolean(a.estado), (e) => e.child(marcaDeEstado(t, a.estado)))
        .child(iconeDoPrograma(t, programa, 14));
      if (compacta) return el;
      el.child(div().max_w(160).truncate().child(nomeCurto(a.nome, MAX_NOME.aba)));
      // Reserva o lugar do × para o hover e a seleção não moverem as abas vizinhas.
      return el.child(mostraX ? botao(t, {
        id: `fechar-aba-${a.id}`, icone: "close", dica: "Fechar a aba (ctrl-shift-w)", tamanho: 18, perigo: false,
        aoClicar: () => fecharAba(a),
      }) : div().size(18).flex_none());
    };

    const pilulas = abas.flatMap((a, i) => {
      if (!i) return [pilula(a)];
      const anterior = abas[i - 1];
      const separar = !anterior.ativa && !a.ativa && this.sob !== anterior.id && this.sob !== a.id;
      const divisoria = div().w(1).h(14).flex_none().when(separar, (el) => el.bg(t.border));
      return [divisoria, pilula(a)];
    });

    const janela = (id, glifo, dica, nome) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6)
      .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(dica)
      .on_mouse_down("left", segurar).on_click(() => run(nome)).child(glifo);

    const adicionais = [
      ...botoesDoLado().map((b) => botao(t, {
        id: `lado-${b.coluna}`, imagem: b.icone, dica: b.dica, ativo: visivel(layout(), b.coluna), aoClicar: () => alternarLado(b.coluna),
      })),
      ...(escritorioNoCentro() ? [botao(t, {
        id: "alternar-escritorio", icone: "escritorio", dica: `Abrir ou fechar o escritório${teclaDoEscritorio() ? ` (${teclaDoEscritorio()})` : ""}`, ativo: centroAtivo() === "escritorio",
        aoClicar: () => alternarCentro("escritorio"),
      })] : []),
    ];

    return h_flex().size_full().min_w(0).px(10).gap(8).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .child(botao(t, { id: "alternar-barra", icone: "sidebar", dica: "Mostrar/esconder a barra lateral (ctrl-shift-b)", aoClicar: () => run("layout.toggle", { id: "sidebar" }) }))
      // as setas moram no cabeçalho da barra; com ela escondida, ficam aqui para não sumirem
      .when(barraEscondida(), (el) => el.child(setasDoHistorico(t, { podeVoltar, podeAvancar, aoIr: (d) => this.navegar(d) })))
      .child(h_flex().gap(7).items_center().flex_none()
        .when(Boolean(pasta), (el) => el.child(h_flex().id("pasta-atual").gap(6).items_center().flex_none().tooltip(`Pasta: ${pasta.nome}`)
          .child(blocoDePasta(t, pasta.cor, 22))
          .child(div().max_w(140).truncate().text_size(12.5).text_color(t.muted).child(pasta.nome))
          .child(svg(icone("chevron-right")).size(12).text_color(t.dim))))
        .child(h_flex().id("espaco-atual").gap(7).items_center().flex_none().max_w(260)
          .tooltip(`Espaço: ${espaco?.name ?? "jsmd-herdr"}${espaco?.folder ? ` — ${espaco.folder}` : ""}`)
          .child(monograma(t, espaco?.name ?? "jsmd-herdr", corDaPasta, 20))
          .child(div().max_w(220).truncate().text_size(13).font_semibold().text_color(t.foreground).child(espaco?.name ?? "jsmd-herdr"))))
      .child(h_flex().id("abas").h(34).px(3).gap(2).rounded(17).items_center().min_w(0).bg(t.surface).border(1).border_color(t.border)
        .child(h_flex().id("abas-lista").gap(2).items_center().min_w(0).overflow_x_scrollbar().children(pilulas)
          .on_window_mouse_move((e, k) => {
            if (!this.arrasto) return;
            if (!e.pressed_button) {
              cancelarArrasto(e, k);
              return;
            }
            if (passouLimiar(this.arrasto, e) && this.arrasto.movendo) k.notify();
          }))
        .child(botao(t, { id: "nova-aba", icone: "plus", dica: "Nova aba: terminal, agente, retomar sessão ou worktree (ctrl-shift-t abre um terminal)", tamanho: 26,
          aoClicar: () => (espaco ? abrirMenuNovo({ id: espaco.id, folder: espaco.folder, machine: espaco.machine ?? null }) : run("tab.new")) })))
      .child(div().flex_1().min_w(0))
      .when(limites.length > 0, (el) => el.child(h_flex().id("limites").h(34).pl(4).pr(2).mr(6).gap(recolhidos ? 2 : 0).rounded(17).items_center().flex_none()
        .bg(t.surface).border(1).border_color(t.border)
        .children(limites.map((e, i) => (recolhidos && i > 0
          ? anelNoTopo(t, e, () => mostrarJanela("contas"), { sobMouse: this.limiteSobMouse === e.id, aoPairar: (dentro, k) => this.pairarNoLimite(e.id, dentro, k) })
          : contaNoTopo(t, e, () => mostrarJanela("contas"), (dentro, k) => this.pairarNoLimite(e.id, dentro, k)))))
        .child(botao(t, { id: "recolher-limites", icone: recolhidos ? "chevron-left" : "chevron-right", tamanho: 22,
          dica: recolhidos ? "Mostrar os limites em detalhe" : "Recolher: só a conta mais usada agora fica em detalhe, as outras viram ícones com anel",
          aoClicar: () => publicar(CHAVE_DOS_LIMITES_NO_TOPO, { v: 1, recolhido: !recolhidos }) }))))
      .child(h_flex().id("ferramentas").h(34).px(3).gap(2).rounded(17).items_center().flex_none().bg(t.surface).border(1).border_color(t.border)
        .when(fora > 0, (el) => el.child(h_flex().id("fora-do-escopo").h(26).px(8).gap(6).rounded(13).items_center().flex_none().text_size(12)
          .text_color(t.muted).bg(t.raised).border(1).border_color(t.border).cursor_pointer().hover((s) => s.bg(t.hover))
          .tooltip(`${fora === 1 ? "1 notificação" : `${fora} notificações`} em outras pastas (${detalheFora}): ir para Todas e para a primeira`)
          .on_mouse_down("left", segurar)
          .on_click(() => {
            irParaEscopo(null);
            const primeiro = ordenar(fila.itens)[0];
            if (primeiro) {
              const d = destino(primeiro);
              run(d.name, d.args);
            }
          })
          .when(foraCont.erro > 0, (x) => x.child(contador(t, foraCont.erro, t.ansi1)))
          .when(foraCont.espera > 0, (x) => x.child(contador(t, foraCont.espera, t.ansi3)))
          .when(foraCont.pronto > 0, (x) => x.child(contador(t, foraCont.pronto, t.ansi4)))
          .child(div().child("em outras pastas"))))
        // Primeiro os adicionais (o botão de cada plugin de pasta própria com coluna do lado e o escritório), um separador, e as do mod: visão geral, plugins e mostrar/esconder o painel (usuário, 2026-12-06).
        // As configurações moram no cabeçalho da barra lateral.
        .children(adicionais)
        .when(adicionais.length > 0, (el) => el.child(div().id("separador-ferramentas").w(1).h(16).mx(3).flex_none().bg(t.border)))
        .child(botao(t, { id: "alternar-geral", icone: "grid", dica: "Visão geral (ctrl-alt-g)", ativo: geralAberto, aoClicar: alternarGeral }))
        .child(botao(t, { id: "plugins", icone: "plugins", dica: "Plugins: instalar, atualizar e remover", aoClicar: () => void abrirConfiguracoes("plugins") }))
        .child(botao(t, { id: "alternar-painel", icone: "split", dica: "Mostrar/esconder o painel (ctrl-alt-b)", aoClicar: () => run("layout.toggle", { id: "painel" }) })))
      .when(Boolean(j?.buttons), (el) => el
        .child(janela("minimizar", "−", "Minimizar a janela", "window.minimize"))
        .child(janela("maximizar", "□", "Maximizar ou restaurar a janela", "window.maximize"))
        .child(janela("fechar-janela", "×", "Fechar a janela", "window.close")));
  }
}
