// Peças da vista Contas: o medidor (rótulo, trilho, %, renovação), a pílula de estado e o ícone do provedor. Cores só
// do `theme()`. O desenho do medidor segue o widget de uso do powertools (barra fina, % em mono, cor por nível).
import { div, svg } from "gpui-kit";
import { HoverCard, h_flex, v_flex } from "gpui-base";
import { anelDoUso, corDoProvedor, nivel, rotuloDaRenovacao } from "../lib/contas/apresentacao.js";
import { icone, iconeDoPrograma, monograma, temaEscuro, translucida } from "./ui.js";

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

const LARGURA_DA_BARRA = 36;

/** Barra sem rótulo: o trilho e o preenchimento na cor do nível. */
function barrinha(t, uso, cor, altura, largura = LARGURA_DA_BARRA) {
  const cheio = uso === null ? 0 : Math.max(1, Math.round((Math.min(uso, 100) / 100) * largura));
  return div().w(largura).h(altura).rounded(altura).bg(t.border).child(div().h(altura).rounded(altura).bg(cor).w(cheio));
}

/** O cartão do mouse em cima: a conta, uma linha por janela (nome, barra, %, quando renova) e quando foi lido. */
function cartaoDoLimite(t, e) {
  const corDa = (uso) => (uso === null ? t.dim : corDoNivel(t, uso, e.esgotada));
  const linha = (l) => h_flex().gap(8).items_center()
    .child(div().w(46).text_size(11.5).text_color(t.muted).child(l.rotulo))
    .child(barrinha(t, l.uso, corDa(l.uso), 4, 64))
    .child(mono(div().w(34).text_color(corDa(l.uso)).font_weight(600), 11.5).child(`${l.uso}%`))
    .when(Boolean(l.renova), (el) => el.child(div().text_size(11).text_color(t.dim).child(`↻ ${l.renova}`)));
  return v_flex().min_w(220).p(10).gap(7).rounded(10).bg(t.raised).border(1).border_color(t.border)
    .child(h_flex().gap(8).items_center()
      .child(iconeDoProvedor(t, e.icone, 18))
      .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(e.nome))
      .when(e.esgotada, (el) => el.child(div().text_size(11).text_color(t.blocked).child("esgotada"))))
    .when(e.linhas.length > 0, (el) => el.child(v_flex().gap(5).children(e.linhas.map(linha))))
    .when(e.linhas.length === 0, (el) => el.child(div().text_size(11.5).text_color(t.muted).child("Sem leitura ainda: use a conta uma vez")))
    .child(div().text_size(10.5).text_color(t.dim).child(`${e.lido ? `${e.lido} · ` : ""}clique para abrir Agentes`));
}

/** O gatilho com o cartão: abre com o mouse parado em cima, fecha ao sair. */
const comCartao = (t, e, gatilho) => HoverCard.new(`cartao-limite-${e.id}`).open_delay(250).close_delay(120).trigger(gatilho).content(cartaoDoLimite(t, e));

const linhaDaSessao = (e) => e.linhas.find((linha) => linha.rotulo === "5h");

/** Uma conta nos limites do topo: ícone, as duas janelas em barras (5h em cima, mais grossa; semana embaixo) e o uso da sessão. */
export function contaNoTopo(t, e, aoClicar, aoPairar = () => {}) {
  const corDa = (uso) => (uso === null ? t.dim : corDoNivel(t, uso));
  const semana = e.linhas.find((linha) => linha.rotulo === "Semana");
  const sessao = linhaDaSessao(e);
  const [cima, baixo] = sessao || semana ? [sessao, semana] : e.linhas;
  const uso = sessao || semana ? sessao?.uso ?? null : e.uso;
  return comCartao(t, e, h_flex().id(`limite-${e.id}`).h(26).px(6).gap(6).rounded(13).items_center().flex_none().cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_hover(aoPairar)
    .on_click(aoClicar)
    .child(iconeDoProvedor(t, e.icone, 15))
    .when(e.linhas.length > 0, (el) => el.child(v_flex().gap(2)
      .child(barrinha(t, cima?.uso ?? null, corDa(cima?.uso ?? null), 4))
      .child(barrinha(t, baixo?.uso ?? null, corDa(baixo?.uso ?? null), 2))))
    .child(mono(div().text_color(corDa(uso)).font_weight(600), 11).child(uso === null ? "–" : `${uso}%`))
    .when(Boolean(e.renova), (el) => el.child(mono(div().text_color(t.muted), 11).child(`· ${e.renova}`))));
}

export function anelNoTopo(t, e, aoClicar, { sobMouse = false, aoPairar = () => {} } = {}) {
  const uso = linhaDaSessao(e)?.uso ?? null;
  const cor = uso === null ? t.dim : corDoNivel(t, uso);
  const miolo = sobMouse
    ? mono(div().text_color(cor).font_weight(700), uso === 100 ? 8.5 : 10).child(uso === null ? "–" : String(uso))
    : iconeDoProvedor(t, e.icone, 13);
  return comCartao(t, e, div().id(`limite-${e.id}`).relative().size(26).flex_none().rounded(13).cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_hover(aoPairar)
    .on_click(aoClicar)
    .child(div().absolute().top(1).left(1).size(24).child(svg(icone("anel/trilho")).size(24).text_color(t.border)))
    .child(div().absolute().top(1).left(1).size(24).child(svg(icone(anelDoUso(uso))).size(24).text_color(cor)))
    .child(div().absolute().top(5).left(5).size(16).flex().items_center().justify_center().child(miolo)));
}
