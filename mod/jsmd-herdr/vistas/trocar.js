// Vista `trocar`: o seletor do Ctrl+Tab (o diálogo de 460 px do over9k-switcher), com os agentes do escopo do mais
// recente ao mais antigo (o histórico de foco; os nunca focados por último) e o segundo já escolhido: um toque volta
// ao agente de antes. Tab/Shift+Tab e as setas andam; Enter, clique ou soltar o Ctrl confirmam; Esc cancela.
// O mod não tem `focusable` (D46): o diálogo toma o teclado com o próprio foco, como a vista `confirmar`.
// Props: { overlay, passo } (passo -1: aberto pelo ctrl-shift-tab, escolhe o último).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, focused, openOverlay, panes, props, shared, theme } from "herdr";
import { criarDespertador } from "../lib/despertador.js";
import { programaDe } from "../lib/agentes-proprios-do-mod.js";
import { iconeDoPrograma, marcaDeEstado } from "./ui.js";
import { cena, focarTerminal } from "./estado.js";
import { agentesDoEscopo } from "../lib/escopo.js";
import { CHAVE, lerHistorico, porRecencia } from "../lib/historico.js";
import { estadoNosso, nomeDoAgente } from "../lib/arvore.js";

const LARGURA = 460;
// Tab e Shift+Tab: sem ligação própria, o Tab é do GPUI (passa o foco adiante) e o diálogo perde o teclado (medido na
// bancada). Ligadas uma vez por carga do módulo, só no contexto do seletor.
const CONTEXTO = "JsmdHerdrTrocar";
const ACAO_SEGUINTE = "jsmd-herdr.trocar-seguinte";
const ACAO_ANTERIOR = "jsmd-herdr.trocar-anterior";
export const LIGACOES = [
  { keystroke: "tab", action: ACAO_SEGUINTE, context: CONTEXTO },
  { keystroke: "shift-tab", action: ACAO_ANTERIOR, context: CONTEXTO },
];
let ligadas = false;
const ALTURA_DA_LINHA = 34;

// O seletor aberto agora (o módulo é um só para todas as cópias do mod): o Ctrl+Tab que chega ao `topo` com ele
// aberto anda nele em vez de abrir outro.
let aberto = null;

/** O seletor aberto, ou null. */
export const seletorAberto = () => aberto;

/** Abre o seletor (ação `trocar` do `topo`); com um já aberto, anda nele. `passo`: 1 (ctrl-tab) ou -1 (ctrl-shift-tab). */
export function abrirTrocar(passo = 1) {
  if (aberto) return void aberto.andarDeFora(passo);
  const n = agentesDoEscopo(agents() ?? [], cena().lista).length;
  openOverlay({
    mod: "jsmd-herdr", kind: "dialog", width: LARGURA, height: Math.min(520, 14 + ALTURA_DA_LINHA * Math.max(n, 1)),
    props: { view: "trocar", passo: passo < 0 ? -1 : 1 },
  });
}

/** Onde a seleção começa: o segundo (o primeiro é onde você está); sem estar num deles, o primeiro. Para trás, o último. */
export function selecaoInicial(itens, focado, passo = 1) {
  if (!itens.length) return 0;
  if (passo < 0) return itens.length - 1;
  return itens[0] === focado && itens.length > 1 ? 1 : 0;
}

export class Trocar {
  init(_dado, cx) {
    const p = props() ?? {};
    this.overlay = p.overlay;
    const c = cena();
    this.itens = porRecencia(agentesDoEscopo(agents() ?? [], c.lista), lerHistorico(shared(CHAVE))).map((a) => a.address);
    this.sel = selecaoInicial(this.itens, focused()?.terminal ?? null, p.passo);
    this.feito = false;
    // Aberto pelo Ctrl+Tab: o Ctrl está preso, e soltá-lo confirma.
    this.ctrl = true;
    if (checking()) return;
    aberto = this;
    if (!ligadas) {
      try {
        cx?.bind_keys?.(LIGACOES);
        ligadas = true;
      } catch (e) {
        console.log(`jsmd-herdr: Tab do seletor sem ligação: ${e}`);
      }
    }
    this.foco = cx?.focus_handle?.();
    this.foco?.focus();
    // O `topo` recebe o Ctrl+Tab repetido (a tecla do layout) e anda aqui, fora de uma chamada desta cópia: o
    // desenho vem pelo despertador.
    this.despertador = criarDespertador();
    if (cx?.spawn) this.despertador.armar(cx);
  }

  close() {
    if (aberto === this) aberto = null;
    this.feito = true;
    this.despertador?.soltar();
    this.foco?.release?.();
  }

  andar(passo) {
    const n = this.itens.length;
    if (n) this.sel = (((this.sel + passo) % n) + n) % n;
  }

  andarDeFora(passo) {
    this.andar(passo);
    this.ctrl = true;
    this.despertador?.acordar();
  }

  fechar() {
    this.feito = true;
    if (aberto === this) aberto = null;
    const id = this.overlay ?? props()?.overlay;
    if (id) closeOverlay(id);
  }

  confirmar() {
    if (this.feito) return;
    const terminal = this.itens[this.sel];
    this.fechar();
    if (terminal) focarTerminal(terminal);
  }

  tecla(e, cx) {
    const m = e.modifiers ?? {};
    if (e.key === "enter") this.confirmar();
    else if (e.key === "escape") this.fechar();
    else if (e.key === "tab") {
      this.ctrl = Boolean(m.control);
      this.andar(m.shift ? -1 : 1);
    } else if (e.key === "down") this.andar(1);
    else if (e.key === "up") this.andar(-1);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  // Soltar o Ctrl (preso desde o Ctrl+Tab) confirma; com outro modificador ainda preso, espera soltar tudo. MEDIDO na
  // bancada (X11, XTEST): nem `on_modifiers_changed` nem `on_key_up` chegam à vista ao soltar o Ctrl, então ali o
  // seletor fica aberto até Enter, clique ou Esc, e o Ctrl+Tab de novo anda. Fica para onde o evento chegar.
  modificadores(e) {
    const m = e.modifiers ?? {};
    if (m.control) return void (this.ctrl = true);
    if (!this.ctrl || m.shift || m.alt || m.platform) return;
    this.confirmar();
  }

  render() {
    const t = theme();
    const c = cena();
    const ags = agents() ?? [];
    const porEndereco = new Map(ags.map((a) => [a.address, a]));
    const itemDe = new Map(c.fila.itens.map((i) => [i.terminal, i]));
    const paineis = panes() ?? [];
    const linhas = this.itens.map((endereco, i) => ({ a: porEndereco.get(endereco), i })).filter((x) => x.a);

    const linha = ({ a, i }) => {
      const espaco = c.espacos.find((s) => s.id === a.space || (s.tabs ?? []).some((x) => x.id === a.tab));
      const nome = nomeDoAgente(a, espaco?.tabs ?? [], paineis, ags);
      const lugar = espaco ? (espaco.machine ? `${espaco.name} · ${espaco.machine}` : espaco.name) : "";
      return h_flex().id(`trocar-${a.address}`).h(ALTURA_DA_LINHA).flex_none().px(10).gap(10).items_center().rounded(7).cursor_pointer()
        .when(i === this.sel, (el) => el.bg(t.selected), (el) => el.hover((s) => s.bg(t.hover)))
        .tooltip(`Ir para ${nome}${lugar ? ` (${lugar})` : ""}`)
        .on_click(() => {
          this.sel = i;
          this.confirmar();
        })
        .child(iconeDoPrograma(t, programaDe(a.program, a.address), 15))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(nome))
        .child(div().flex_none().max_w(140).truncate().text_size(11.5).text_color(t.dim).child(lugar))
        .child(marcaDeEstado(t, estadoNosso(itemDe.get(a.address), a)));
    };

    return v_flex().id("trocar").size_full().min_h(0).p(6).gap(1).bg(t.popover).text_size(13)
      .when(Boolean(this.foco), (el) => el.track_focus(this.foco))
      .key_context(CONTEXTO)
      .on_action(ACAO_SEGUINTE, (_e, cx) => (this.andar(1), cx.notify()))
      .on_action(ACAO_ANTERIOR, (_e, cx) => (this.andar(-1), cx.notify()))
      .on_key_down((e, cx) => this.tecla(e, cx))
      .on_modifiers_changed((e) => this.modificadores(e))
      .when(!linhas.length, (el) => el.child(div().p(10).text_color(t.muted).child("Nenhum agente neste escopo")))
      .children(linhas.map(linha));
  }
}
