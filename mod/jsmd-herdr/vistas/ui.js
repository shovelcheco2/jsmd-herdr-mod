// Peças de interface comuns a todas as vistas (refeitura da M1, D70). Regras que valem para tudo que se desenha:
// - todo botão de ícone tem dica (`dica`), e o texto dela diz a ação e a tecla, se houver;
// - cada tipo de coisa tem a sua cara: pasta (bloco colorido com ícone de pasta), espaço (monograma na cor da pasta),
//   aba e agente (ícone do programa), "precisa de você" (bloco com fundo de alerta e a palavra do estado);
// - cores só do `theme()`; ícones em `mods/jsmd-herdr/icones/` (do flockbook, MIT).
import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";

const MOD = "mods/jsmd-herdr";
/** Caminho de um ícone nosso, para `svg()`. */
export const icone = (nome) => `${MOD}/icones/${nome}.svg`;

// O bloco do topo arrasta a janela: o que é clicável segura o clique para não começar um arrasto.
export const segurar = (_e, cx) => cx.stop_propagation();

/**
 * Botão de ícone, sempre com dica. `opcoes`: { id, icone, imagem, dica, aoClicar, ativo, tamanho, perigo, rotulo }.
 * Com `rotulo`, mostra o texto ao lado do ícone. `imagem`: o caminho (na casa) de um ícone colorido de outro mod, que
 * vai por `image()` no lugar do nosso `icone`.
 */
export function botao(t, { id, icone: nome, imagem = null, dica, aoClicar, ativo = false, tamanho = 26, perigo = false, rotulo = null }) {
  exigirDica("botao", id, dica);
  const cor = perigo ? t.blocked : ativo ? t.foreground : t.muted;
  return h_flex().id(id).h(tamanho).when(!rotulo, (el) => el.w(tamanho)).when(Boolean(rotulo), (el) => el.px(8).gap(6))
    .flex_none().items_center().justify_center().rounded(6).text_color(cor).cursor_pointer()
    .when(ativo, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover).text_color(perigo ? t.blocked : t.foreground))
    .tooltip(dica)
    .on_mouse_down("left", segurar)
    .on_click((e, cx) => aoClicar?.(e, cx))
    .child(imagem ? image(imagem).size(Math.round(tamanho * 0.6)).flex_none() : svg(icone(nome)).size(Math.round(tamanho * 0.55)).text_color(cor))
    .when(Boolean(rotulo), (el) => el.child(div().text_size(12.5).child(rotulo)));
}

/**
 * Voltar e avançar no histórico de foco (as setas `‹ ›`), apagadas quando não há para onde ir. Moram no cabeçalho da
 * barra lateral; o topo as mostra só com a barra escondida (ajustes de 2026-12-05). `aoIr(direcao)`: -1 volta, +1 avança.
 */
export function setasDoHistorico(t, { podeVoltar, podeAvancar, aoIr }) {
  const seta = (id, nome, dica, pode, direcao) => botao(t, { id, icone: nome, dica, aoClicar: () => pode && aoIr(direcao) })
    .when(!pode, (el) => el.opacity(0.35));
  return h_flex().id("historico").gap(0).items_center().flex_none()
    .child(seta("voltar", "chevron-left", "Voltar ao terminal anterior (alt-←)", podeVoltar, -1))
    .child(seta("avancar", "chevron-right", "Avançar (alt-→)", podeAvancar, 1));
}

/**
 * O ícone do programa de um terminal (o `Program` do herdr), ou o de terminal genérico. Com `selo` (o Program de um
 * agente próprio, `lib/agentes-proprios-do-mod.js`), o logo da empresa vai pequeno no canto inferior esquerdo; abaixo
 * de 12 px não cabe e fica só o ícone.
 */
export function iconeDoPrograma(t, programa, tamanho = 14) {
  const p = programa ?? {};
  const base = p.icon && !p.tint
    ? image(p.icon).size(tamanho).flex_none()
    : svg(p.icon || icone("terminal")).size(tamanho).flex_none().text_color(p.tint && p.color ? (t[p.color] ?? p.color) : t.muted);
  if (!p.selo || tamanho < 12) return base;
  const lado = Math.round(tamanho * 0.6);
  // sem fundo (como os selos da direita, `comSelos`): o da linha muda com o foco e o hover
  return div().relative().size(tamanho).flex_none()
    .child(base)
    .child(div().id(`selo-${p.proprio ?? "agente"}`).absolute().left(-Math.round(lado / 3)).bottom(-Math.round(lado / 3)).size(lado)
      .child(image(p.selo).size(lado)));
}

/**
 * O ícone de uma linha com selos pequenos nos cantos da direita: `remoto` (a antena do Remote Control, embaixo) e
 * `fixado` (o alfinete do pin, em cima). Cada selo é o id do elemento (para os testes), ou null para não ter.
 */
export function comSelos(t, base, { remoto = null, fixado = null }, tamanho = 14) {
  // sem fundo: o da linha muda com o foco e o hover, e um círculo fixo vira mancha
  const selo = (id, nome) => div().id(id).absolute().right(-6).size(10).child(svg(icone(nome)).size(10).text_color(t.accent));
  return div().relative().size(tamanho).flex_none()
    .child(base)
    .when(Boolean(remoto), (el) => el.child(selo(remoto, "remoto").bottom(-5)))
    .when(Boolean(fixado), (el) => el.child(selo(fixado, "fixado").top(-5)));
}

/**
 * A marca do estado de um agente: trabalhando gira; espera você é um ponto cheio de alerta; terminou (não lido) é um
 * ponto cheio de "pronto"; ocioso é um anel apagado. Sempre devolve um elemento.
 */
export function marcaDeEstado(t, estado, tamanho = 8) {
  // Gira por escolha do usuário (2026-12-05), sabendo do custo: um `.spin` à mostra redesenha a janela inteira (~180
  // ticks a mais em 12,5 s com a visão geral à mostra, pesquisa 6.24). Parado, nada gira.
  if (estado === "working") return svg(icone("spinner")).size(tamanho + 4).flex_none().text_color(t.working).spin(900);
  if (estado === "blocked" || estado === "erro") return div().size(tamanho).flex_none().rounded(tamanho / 2).bg(t.blocked);
  if (estado === "done") return div().size(tamanho).flex_none().rounded(tamanho / 2).bg(t.done);
  return div().size(tamanho).flex_none().rounded(tamanho / 2).border(1).border_color(t.dim);
}

/**
 * A palavra do estado, para quem lê: "espera você", "confiar na pasta?" (o codex parado no diálogo de confiança, D77),
 * "erro", "terminou", "trabalhando", "parado".
 */
export function palavraDoEstado(estado) {
  return { blocked: "espera você", bloqueio: "espera você", confianca: "confiar na pasta?", erro: "erro", done: "finalizado", pronto: "finalizado", working: "trabalhando" }[estado] ?? "parado";
}

/** Monograma de espaço: quadrado com a inicial, na cor da pasta (ou neutro fora de pasta). */
export function monograma(t, nome, cor = null, tamanho = 18) {
  const letra = String(nome ?? "?").trim().charAt(0).toUpperCase() || "?";
  return div().size(tamanho).flex_none().rounded(5).flex().items_center().justify_center()
    .bg(cor ?? t.raised).text_color(cor ? t.background : t.muted).text_size(Math.round(tamanho * 0.6)).font_weight(700).child(letra);
}

/** Selo numérico (contagens de "precisa de você"). */
/**
 * Badge: pílula com o fundo translúcido na cor e o texto na cor (o estado de um item, "espera você", "finalizado").
 * Num tema sem cor `#rrggbb`, o fundo cai no `raised`.
 */
export function etiqueta(t, texto, cor, id = null) {
  const el = h_flex().h(18).px(7).flex_none().items_center().rounded(9).bg(translucida(cor, "26", t.raised))
    .text_color(cor).text_size(10.5).font_weight(600).child(String(texto));
  return id ? el.id(id) : el;
}

/** Contador em badge: o ponto e o número na cor, sobre a pílula translúcida (os do cabeçalho de Notificações). */
export function contador(t, n, cor, id = null) {
  const el = h_flex().h(18).min_w(18).pl(6).pr(7).gap(4).flex_none().items_center().justify_center().rounded(9)
    .bg(translucida(cor, "26", t.raised)).text_color(cor).text_size(10.5).font_weight(700)
    .child(div().size(5).flex_none().rounded(3).bg(cor))
    .child(String(n));
  return id ? el.id(id) : el;
}

export function selo(t, n, cor = null) {
  return div().h(16).min_w(16).px(5).flex_none().rounded(8).flex().items_center().justify_center()
    .bg(cor ?? t.blocked).text_color(t.background).text_size(10.5).font_weight(700).child(String(n));
}

/**
 * O tema é escuro? O `theme()` do herdr não diz: decide pela luz do `background` (`#rrggbb`); cor em outro formato conta
 * como escuro, o tema padrão.
 */
export function temaEscuro(t) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(t?.background ?? "");
  if (!m) return true;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

/** `#rrggbb` + alfa (`"26"`), para os fundos translúcidos; cor fora desse formato devolve `reserva`. */
export const translucida = (cor, alfa, reserva) => (/^#[0-9a-f]{6}$/i.test(cor ?? "") ? cor + alfa : reserva);

// Toda coisa clicável tem dica: as peças recusam montar sem ela (o teste da vista acha o esquecido).
function exigirDica(peca, id, dica) {
  if (typeof dica !== "string" || !dica.trim()) throw new Error(`${peca} "${id}" sem dica`);
}

/**
 * Botão de texto, sempre com dica. `opcoes`: { id, rotulo, dica, aoClicar, perigo, ativo, marcado, primario, flex }.
 * `primario` pinta de destaque (com `perigo`, de alerta); `perigo` sozinho põe a letra na cor de alerta; `marcado` é o
 * escolhido de um grupo; `ativo: false` fica apagado e parado, com a dica dizendo por quê; `flex` ocupa a largura.
 * @param {any} t
 * @param {{ id: string, rotulo: any, dica: string, aoClicar?: Function, perigo?: boolean, ativo?: boolean, marcado?: boolean, primario?: boolean, flex?: boolean }} opcoes
 */
export function botaoDeTexto(t, { id, rotulo, dica, aoClicar, perigo = false, ativo = true, marcado = false, primario = false, flex = false }) {
  exigirDica("botaoDeTexto", id, dica);
  const fundo = primario ? (perigo ? t.blocked : t.solid) : marcado ? t.selected : t.raised;
  const letra = primario ? (perigo ? t.background : t.solid_foreground) : perigo ? t.blocked : t.foreground;
  return h_flex().id(id).h(28).px(12).flex_none().items_center().justify_center().rounded(6).text_size(12.5).font_weight(600)
    .bg(fundo).text_color(letra)
    .when(!primario, (el) => el.border(1).border_color(marcado ? t.accent : t.border))
    .when(flex, (el) => el.flex_1())
    .tooltip(dica)
    .when(!ativo, (el) => el.opacity(0.45))
    .when(ativo, (el) => el.cursor_pointer().hover((s) => (primario ? s.opacity(0.85) : s.bg(t.hover)))
      .on_mouse_down("left", segurar).on_click((e, cx) => aoClicar?.(e, cx)))
    .child(rotulo);
}

/**
 * Linha de menu, sempre com dica: ocupa a largura. `opcoes`: { id, rotulo, dica, aoClicar, ativo, perigo, marcado,
 * realce, icone, ponto }. `marcado` mostra o "✓" de onde a coisa está hoje; `realce` pinta o fundo (a linha do
 * teclado); `icone` é um arquivo de `icones/`; `ponto` é a cor (chave do tema) de uma bolinha à esquerda; `ativo: false`
 * fica apagado e a dica diz por quê.
 * @param {any} t
 * @param {{ id: string, rotulo: string, dica: string, aoClicar?: Function, ativo?: boolean, perigo?: boolean, marcado?: boolean, realce?: boolean, icone?: string | null, ponto?: string | null }} opcoes
 */
export function itemDeMenu(t, { id, rotulo, dica, aoClicar, ativo = true, perigo = false, marcado = false, realce = false, icone: nome = null, ponto = null }) {
  exigirDica("itemDeMenu", id, dica);
  const cor = !ativo ? t.dim : perigo ? t.blocked : t.foreground;
  return h_flex().id(id).h(28).px(10).gap(8).flex_none().items_center().rounded(6).text_size(12.5).text_color(cor)
    .when(marcado || realce, (el) => el.bg(t.selected))
    .tooltip(dica)
    .when(ativo, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_mouse_down("left", segurar).on_click((e, cx) => aoClicar?.(e, cx)))
    .when(Boolean(nome), (el) => el.child(svg(icone(nome)).size(13).flex_none().text_color(perigo && ativo ? t.blocked : t.muted)))
    .when(Boolean(ponto), (el) => el.child(div().size(10).flex_none().rounded(5).bg(t[ponto] ?? t.muted)))
    .child(div().flex_1().min_w(0).truncate().child(`${marcado ? "✓ " : ""}${rotulo}`));
}

/**
 * A cara da pasta, a mesma em toda vista: bloco no fundo da cor dela com o ícone `folder` na cor do fundo da janela.
 * `cor`: a chave do tema (`"ansi4"`) ou a cor já resolvida; sem cor, neutro com borda ("Fora de pasta").
 * @param {any} t @param {string | null | undefined} cor @param {number} [tamanho]
 */
export function blocoDePasta(t, cor, tamanho = 18) {
  const fundo = cor ? t[cor] ?? cor : null;
  return h_flex().size(tamanho).flex_none().rounded(Math.max(4, Math.round(tamanho * 0.28))).items_center().justify_center()
    .bg(fundo ?? t.raised)
    .when(!fundo, (el) => el.border(1).border_color(t.border))
    .child(svg(icone("folder")).size(Math.round(tamanho * 0.68)).text_color(fundo ? t.background : t.dim));
}

/** O nome das cores das pastas (as de `lib/pastas.js` CORES), para quem lê a dica. */
export const NOMES_DAS_CORES = {
  ansi1: "vermelho", ansi2: "verde", ansi3: "amarelo", ansi4: "azul", ansi5: "roxo", ansi6: "ciano",
  ansi9: "vermelho claro", ansi10: "verde claro", ansi11: "amarelo claro", ansi12: "azul claro", ansi13: "rosa", ansi14: "ciano claro",
};

/**
 * Amostra de cor clicável (a escolha da cor da pasta), com a dica "Cor <nome>". `cor`: a chave do tema.
 * @param {any} t
 * @param {{ id: string, cor: string, marcada?: boolean, aoClicar?: Function }} opcoes
 */
export function amostraDeCor(t, { id, cor, marcada = false, aoClicar }) {
  return h_flex().id(id).size(22).flex_none().items_center().justify_center().rounded(11).cursor_pointer()
    .border(2).border_color(marcada ? t.foreground : t.chrome)
    .tooltip(`Cor ${NOMES_DAS_CORES[cor] ?? cor}${marcada ? " (a escolhida)" : ""}`)
    .on_mouse_down("left", segurar).on_click((e, cx) => aoClicar?.(e, cx))
    .child(div().size(14).rounded(7).bg(t[cor] ?? t.muted));
}
