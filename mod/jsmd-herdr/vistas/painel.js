// A faixa de abas do painel direito (36 px no alto da coluna `painel`): uma aba por janela do `stack` `janelas`, a
// mostrada marcada. O herdr lembra sozinho, por layout, o filho do stack: a faixa só lê o layout e pede `layout.select`.
// A ordem é a padrão (`lib/janela.js`) ou a que o usuário escolheu arrastando as abas (`jsmd-herdr.ordemJanelas`, em
// shared). Esconder o painel é pelo botão do topo ou pela tecla: a faixa não tem botão para isso (usuário, 2026-12-06).
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run, shared, theme } from "herdr";
import { CHAVE_DA_ORDEM, filhoAtivo, janelasDoLayout, janelasLigadas, lerDesligadas, lerOrdemDasJanelas, ordenarJanelas, todasAsJanelas, valorDasJanelas } from "../lib/janela.js";
import { efeitoDoArrasto, lerAlvo, passouLimiar, realceDoArrasto } from "../lib/arrasto.js";
import { publicar } from "../lib/publicar.js";
import { registro } from "../lib/registro.js";
import { teclaDaJanela } from "../lib/teclas.js";
import { linhaDeQuedaVertical } from "./pecas-barra.js";
import { icone, segurar } from "./ui.js";

/** A dica de uma aba da faixa: o que faz, a tecla (a mesma tecla, com ela à mostra, esconde o painel) e o arrasto. */
export const dicaDaJanela = (j) => `Mostrar ${j.nome} (${teclaDaJanela(j.id)}; arraste para reordenar)`;

export class Painel {
  init() {
    this.arrasto = null; // { tipo: "janela", id, alvo, movendo, origem }
  }

  render() {
    const t = theme();
    const l = layout();
    // As do núcleo e as dos plugins instalados (MP-b), só as que o layout tem: sem o plugin, a aba não existe.
    const guardado = shared(CHAVE_DA_ORDEM);
    const janelas = ordenarJanelas(janelasLigadas(janelasDoLayout(l, todasAsJanelas(registro().janelas)), lerDesligadas(guardado)), lerOrdemDasJanelas(guardado));
    // A janela que o stack mostra agora (não confundir com a janela do sistema); sem layout, a primeira.
    const mostrada = filhoAtivo(l, "janelas") ?? janelas[0]?.id;
    const cena = { janelas: janelas.map((j) => j.id) };
    const realce = this.arrasto?.alvo ? realceDoArrasto(this.arrasto, lerAlvo(this.arrasto.alvo), cena) : null;
    const cancelar = (_e, k) => {
      if (!this.arrasto) return;
      this.arrasto = null;
      k.notify();
    };
    const aba = (j) => {
      const on = j.id === mostrada;
      const chave = `janela:${j.id}`;
      const arrastando = Boolean(this.arrasto?.movendo) && this.arrasto?.id === j.id;
      const linha = realce?.tipo === "linha" && realce.alvo === chave ? realce.lado : null;
      // No painel de 380 px as oito com nome não cabem: só a mostrada mostra o nome; as outras são o ícone com dica.
      return h_flex().id(`janela-${j.id}`).relative().h(26).px(on ? 8 : 7).gap(6).flex_none().items_center().rounded(6).cursor_pointer()
        .text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .when(arrastando, (el) => el.opacity(0.45))
        .when(!this.arrasto?.movendo, (el) => el.tooltip(dicaDaJanela(j)))
        .on_mouse_down("left", (e, k) => {
          segurar(e, k);
          this.arrasto = { tipo: "janela", id: j.id, alvo: null, movendo: false, origem: { x: e?.position?.x ?? 0, y: e?.position?.y ?? 0 } };
        })
        .on_mouse_move((e, k) => {
          const a = this.arrasto;
          if (!a || !passouLimiar(a, e)) return;
          const alvo = efeitoDoArrasto(a, lerAlvo(chave), cena) ? chave : null;
          if (a.alvo !== alvo) {
            a.alvo = alvo;
            k.notify();
          }
        })
        .on_mouse_up("left", (_e, k) => {
          const a = this.arrasto;
          this.arrasto = null;
          const efeito = a?.movendo && a.alvo === chave ? efeitoDoArrasto(a, lerAlvo(chave), cena) : null;
          if (efeito?.acao === "moverJanela") publicar(CHAVE_DA_ORDEM, valorDasJanelas(shared(CHAVE_DA_ORDEM), { ordem: efeito.ordem }));
          if (a) k.notify();
        })
        .on_click(() => run("layout.select", { stack: "janelas", child: j.id }))
        .when(Boolean(linha), (el) => el.child(linhaDeQuedaVertical(t, `queda-janela-${j.id}`, linha)))
        .child(svg(icone(j.icone)).size(14).flex_none().text_color(on ? t.foreground : t.muted))
        .when(on, (el) => el.child(div().text_size(12).child(j.nome)));
    };
    return h_flex().id("painel-abas").size_full().px(6).gap(2).items_center().bg(t.chrome).text_color(t.muted)
      .on_hover((dentro, k) => !dentro && cancelar(null, k))
      .child(h_flex().id("janelas-abas").flex_1().min_w(0).gap(2).items_center().overflow_x_hidden().children(janelas.map(aba))
        .on_window_mouse_move((e, k) => {
          if (!this.arrasto) return;
          if (!e.pressed_button) return cancelar(e, k);
          if (passouLimiar(this.arrasto, e) && this.arrasto.movendo) k.notify();
        }));
  }
}
