// Peças da vista Contas: o medidor (rótulo, trilho, %, renovação), a pílula de estado e o ícone do provedor. Cores só
// do `theme()`. O desenho do medidor segue o widget de uso do powertools (barra fina, % em mono, cor por nível).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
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
