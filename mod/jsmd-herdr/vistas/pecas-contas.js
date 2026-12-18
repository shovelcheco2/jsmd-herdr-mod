// Peças da vista Contas: o medidor (rótulo, trilho, %, renovação), a pílula de estado e o ícone do provedor. Cores só
// do `theme()`. O desenho do medidor segue o widget de uso do powertools (barra fina, % em mono, cor por nível).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { corDoProvedor, nivel, rotuloDaRenovacao } from "../lib/contas/apresentacao.js";
import { iconeDoPrograma, monograma, temaEscuro, translucida } from "./ui.js";

export const MONO = "Geist Mono";
const mono = (el, tamanho) => el.text_size(tamanho).font_family(MONO);

/** A cor do nível de uso: verde, amarelo a 70%, a de alerta (`blocked`, a de erro em todo o mod) a 90% e na esgotada. */
export const corDoNivel = (t, uso, esgotada = false) => (esgotada ? t.blocked : { ok: t.ansi2, alto: t.ansi3, cheio: t.blocked }[nivel(uso ?? 0)]);
export const corDe = (t, id) => t[corDoProvedor(id)] ?? t.accent;

/**
 * Uma barra: rótulo, trilho com o preenchimento, % e quando renova. `rotuloW`: largura do rótulo; `alturaTrilho`: 4
 * na linha compacta, 6 no crachá.
 */
export function medidor(t, b, { agora, esgotada = false, rotuloW = 30, alturaTrilho = 4 } = {}) {
  const uso = b.uso === null || b.uso === undefined ? null : Math.max(0, Math.min(100, b.uso));
  const cor = corDoNivel(t, uso, esgotada && !b.extra);
  return h_flex().h(14).w_full().min_w(0).items_center().gap(6)
    .child(div().w(rotuloW).flex_none().truncate().text_size(10.5).font_weight(600).text_color(b.extra ? t.dim : t.muted).child(String(b.rotulo)))
    .child(div().flex_1().min_w(0).h(alturaTrilho).rounded(alturaTrilho / 2).bg(t.hover).overflow_hidden()
      .child(div().h_full().w(`${uso ?? 0}%`).rounded(alturaTrilho / 2).bg(cor)))
    .child(mono(div().w(34).flex_none().text_right().text_color(uso !== null && uso >= 90 ? t.blocked : t.muted), 10.5).child(uso === null ? "–" : `${uso}%`))
    .child(mono(div().w(38).flex_none().text_right().text_color(t.dim), 10)
      .child(b.renovaEm && b.renovaEm > agora ? rotuloDaRenovacao(b.renovaEm, agora) : ""));
}

/**
 * A pílula de estado: "esgotada até …", "Claude/GPT: semana esgotada", "em espera até …". Fundo translúcido e texto de
 * alerta, sem cortar (quem a põe deixa quebrar de linha); a dica repete o texto inteiro.
 */
export function pilula(t, p, id = "pilula") {
  const alerta = ["espera", "esgotada", "cheia", "sem-saldo", "permissao"].includes(p.tipo);
  const cor = alerta ? t.blocked : t.muted;
  return div().id(`${id}-${p.tipo}`).flex_none().px(6).h(16).flex().items_center().rounded(5).bg(translucida(cor, "26", t.raised))
    .text_size(10).font_weight(700).text_color(cor).tooltip(p.texto).child(p.texto);
}

/**
 * O ícone do provedor: o do programa no herdr-app (Claude, Codex…), senão o monograma na cor do provedor. O ícone escuro
 * (`fundo`: Grok, Cursor, Fireworks) vai num ladrilho claro no tema escuro, do mesmo tamanho, para não sumir no fundo.
 */
export function iconeDoProvedor(t, c, tamanho = 16) {
  if (c.programa && c.fundo && temaEscuro(t)) {
    return div().size(tamanho).flex_none().rounded(Math.round(tamanho / 4)).flex().items_center().justify_center().bg(t.foreground)
      .child(iconeDoPrograma(t, { icon: c.programa, tint: false }, Math.round(tamanho * 0.75)));
  }
  // o agente próprio (HERDR-124): o ícone da base com o selo da empresa
  if (c.programa) return iconeDoPrograma(t, { icon: c.programa, tint: false, ...(c.selo ? { selo: c.selo, proprio: c.id } : {}) }, tamanho);
  return monograma(t, c.nome, corDe(t, c.id), tamanho);
}

export { mono };

/** Uma conta nos limites do topo: o nome e, por janela (5h e 7d), uma linha com barra e % na cor do nível. */
export function etiquetaDeLimite(t, e, aoClicar) {
  const corDa = (uso) => (uso === null ? t.dim : corDoNivel(t, uso, e.esgotada));
  const linha = (l) => h_flex().gap(4).items_center()
    .child(mono(div().w(13).text_color(t.dim), 9.5).child(l.rotulo))
    .child(div().w(26).h(3).rounded(2).bg(t.border)
      .child(div().h(3).rounded(2).bg(corDa(l.uso)).w(Math.max(1, Math.round((Math.min(l.uso, 100) / 100) * 26)))))
    .child(mono(div().w(26).text_color(corDa(l.uso)).font_weight(600), 9.5).child(l.texto));
  return h_flex().id(`limite-${e.id}`).h(30).px(8).gap(7).rounded(9).items_center().flex_none()
    .bg(t.raised).border(1).border_color(t.border).cursor_pointer().hover((s) => s.bg(t.hover))
    .tooltip(e.dica)
    .on_click(aoClicar)
    .child(div().text_size(11.5).text_color(t.muted).child(e.nome))
    .when(e.linhas.length > 0, (el) => el.child(v_flex().gap(1).children(e.linhas.map(linha))))
    .when(e.linhas.length === 0, (el) => el.child(mono(div().text_color(corDa(e.uso)).font_weight(600), 11).child(e.texto)))
    .when(Boolean(e.renova), (el) => el.child(mono(div().text_color(t.dim), 9.5).child(e.renova)));
}
