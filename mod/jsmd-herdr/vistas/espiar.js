// O espiar: a barra lateral de verdade (a classe `Barra`, por composição) num overlay sem moldura, aberto pela faixa
// da borda quando a barra está escondida. Fecha quando o ponteiro sai ou quando um espaço é escolhido; o botão de fixar,
// no cabeçalho da barra (embaixo fica só a área de Notificações, um rodapé só), mostra a barra no layout. Desliza com a mola nativa (`spring("left")`), sem timer de animação.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, props, run, spaces, theme } from "herdr";
import { Barra } from "./barra.js";

const MARGEM = 8;
const LARGURA = 260;
const MOLA = { response: 320, damping: 0.82 };

export class Espiar {
  init(p, cx) {
    this.overlay = p?.overlay ?? props()?.overlay ?? null;
    this.barra = new Barra();
    this.barra.init(p, cx, { vigiaDeLimites: false });
    this.barra.espiar = true; // depois do init, que o zera: no Espiar a divisa não arrasta e o teto é o padrão
    this.barra.aoFixar = () => {
      run("layout.show", { id: "sidebar" });
      this.fechar();
    };
    this.entrou = false; // primeiro quadro fora da tela, depois a mola leva à posição
    cx.timer.after(16, (k) => { // varredura: espera única (um quadro, para a mola sair da posição de fora)
      this.entrou = true;
      k?.notify?.();
    });
  }

  fechar() {
    if (this.overlay) closeOverlay(this.overlay);
  }

  render(cx) {
    const t = theme();
    // espaço escolhido = o ativo mudou desde o primeiro desenho (a barra roda o `space.select` por conta própria)
    const ativo = (spaces() ?? []).find((s) => s.active)?.id ?? null;
    if (this.ativo === undefined) this.ativo = ativo;
    else if (ativo !== this.ativo) {
      this.ativo = ativo;
      this.fechar();
    }
    return div().id("espiar").size_full().p(MARGEM)
      .on_hover((dentro) => !dentro && this.fechar())
      .child(v_flex().id("espiar-cartao").w(LARGURA).h_full().overflow_hidden().rounded(14).border(1).border_color(t.border).bg(t.chrome).shadow_lg()
        .relative().left(this.entrou ? 0 : -(LARGURA + MARGEM)).when(this.entrou, (el) => el.spring("left", MOLA))
        .child(div().flex_1().min_h(0).child(this.barra.render(cx))));
  }

  close(cx) {
    this.barra.close?.(cx);
  }
}
