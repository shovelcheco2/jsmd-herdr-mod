// Peças da janela Épicos (M3). Cada coisa com a sua cara (desenho-v2): o ÉPICO é o ícone `quadro` com o título; o TICKET
// é um selo de id em fonte fixa com a borda na cor do estado dele (nunca um ponto de agente); o AGENTE (gestor e quem
// está no ticket) é o ícone do programa + o nome + a marca do estado nosso; "precisa de você" tem o fundo de alerta.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { ROTULOS } from "./epico.js";
import { programaDe } from "../../lib/agentes-proprios-do-mod.js";
import { botaoDeTexto, icone, iconeDoPrograma, marcaDeEstado, palavraDoEstado, segurar, translucida } from "../../vistas/ui.js";

/** A cor de cada estado de ticket (chave do tema). */
export const COR_DO_ESTADO = { "a-fazer": "muted", andando: "working", revisao: "accent", pronto: "done", bloqueado: "blocked" };
const corDe = (t, estado) => t[COR_DO_ESTADO[estado] ?? "muted"];

/** O selo do ticket: o id em fonte fixa, borda na cor do estado. */
export const seloDoTicket = (t, ticket) => div().flex_none().px(5).py(1).rounded(4).border(1).border_color(corDe(t, ticket.estado))
  .text_size(10.5).font_family("Geist Mono").text_color(t.foreground).child(ticket.id);

/**
 * O resumo do épico: "2 de 5 prontos", uma barra fina do quanto está pronto e um selo por estado que tem ticket (o
 * estado vazio não vira selo). Só aparece com ticket.
 */
export function contagens(t, id, grupos) {
  const total = grupos.reduce((n, g) => n + g.tickets.length, 0);
  const prontos = grupos.find((g) => g.estado === "pronto")?.tickets.length ?? 0;
  return v_flex().id(`contagens-${id}`).gap(5).flex_none()
    .child(h_flex().gap(8).items_center()
      .child(div().id(`ep-resumo-${id}`).flex_none().text_size(11).text_color(t.muted).child(`${prontos} de ${total} ${prontos === 1 ? "pronto" : "prontos"}`))
      .child(div().flex_1().min_w(0).h(4).rounded(2).bg(t.hover).overflow_hidden()
        .child(div().h_full().w(`${total ? Math.round((prontos / total) * 100) : 0}%`).rounded(2).bg(t.done))))
    .child(h_flex().flex_wrap().gap(3).children(grupos.filter((g) => g.tickets.length).map((g) => {
    const n = g.tickets.length;
    return h_flex().id(`conta-${id}-${g.estado}`).h(20).px(5).gap(3).flex_none().items_center().rounded(5)
      .bg(translucida(corDe(t, g.estado), "26", t.raised)).border(1).border_color(corDe(t, g.estado))
      .text_size(10.5).text_color(t.foreground)
      .tooltip(`${n} ${n === 1 ? "ticket" : "tickets"} em "${ROTULOS[g.estado]}"`)
      .child(div().font_weight(700).child(String(n)))
      .child(div().child(ROTULOS[g.estado]));
  })));
}

/**
 * Um agente (o gestor ou quem está no ticket): ícone do programa, nome, marca e palavra do estado nosso. Clicável:
 * foca o terminal; `aoDireito`, o botão direito (o menu "Mover para o espaço…"). `estado`: "blocked" | "done" | "working" | null. A palavra do estado não se repete quando o rótulo já
 * a diz ("gestor espera você"). `largo`: ocupa a linha (o gestor e o planejador no cartão do épico).
 */
export function linhaDoAgente(t, { id, terminal, rotulo, estado, dica, aoClicar, aoDireito = null, largo = false }) {
  const pede = estado === "blocked";
  const palavra = estado === "blocked" || estado === "working" ? palavraDoEstado(estado) : null;
  return h_flex().id(id).h(largo ? 26 : 22).px(5).gap(5).items_center().rounded(5).cursor_pointer()
    .when(largo, (el) => el.flex_1().min_w(0)).when(!largo, (el) => el.flex_none())
    .text_size(11.5).text_color(pede ? t.foreground : t.muted)
    .when(pede, (el) => el.bg(translucida(t.blocked, "26", t.raised)))
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(dica)
    .on_mouse_down("left", segurar)
    .on_click((e, cx) => aoClicar?.(e, cx))
    .when(Boolean(aoDireito), (el) => el.on_mouse_down("right", (e, cx) => aoDireito?.(e, cx)))
    .child(iconeDoPrograma(t, programaDe(terminal?.program, terminal?.address), largo ? 14 : 12))
    .child(div().min_w(0).truncate().when(largo, (el) => el.font_weight(600).text_color(t.foreground)).child(rotulo))
    .child(marcaDeEstado(t, estado, 6))
    .when(Boolean(palavra) && !String(rotulo).includes(palavra ?? ""), (el) => el.child(div().flex_none().text_color(pede ? t.blocked : t.muted).child(palavra ?? "")));
}

/** O cabeçalho de uma seção de estado dentro do épico. */
export const cabecaDoEstado = (t, id, estado, n) => h_flex().id(id).h(20).mt(4).gap(6).items_center()
  .child(div().size(6).flex_none().rounded(1).bg(corDe(t, estado)))
  .child(div().text_size(10.5).font_weight(700).text_color(t.dim).child(`${ROTULOS[estado].toUpperCase()} · ${n}`));

/** O cartão do épico: o ícone `quadro`, o título e o id. */
export const tituloDoEpico = (t, epico) => h_flex().min_w(0).flex_1().gap(6).items_center()
  .child(svg(icone("quadro")).size(14).flex_none().text_color(t.accent))
  .child(div().min_w(0).truncate().text_size(13).font_weight(700).text_color(t.foreground).child(epico.titulo || epico.id))
  .child(div().flex_none().text_size(10.5).font_family("Geist Mono").text_color(t.dim).child(epico.id));

/** Os botões do menu "mover" de um ticket, um por estado de destino. */
export const botoesDeMover = (t, id, destinos, aoMover) => h_flex().id(`mover-${id}`).flex_wrap().gap(4).pl(6).pb(4)
  .children(destinos.length
    ? destinos.map((para) => botaoDeTexto(t, { id: `mover-${id}-${para}`, rotulo: ROTULOS[para], dica: `Mover o ticket para "${ROTULOS[para]}" (pelo programa de tickets)`, aoClicar: (e, cx) => aoMover(para, cx), perigo: para === "bloqueado" }))
    : [div().text_size(11).text_color(t.muted).child("Nada a mover daqui: o gestor move os que andam.")]);

/** Uma faixa de aviso (erro de leitura ou de ação) com o botão de dispensar. */
export const faixa = (t, id, texto, erro, aoFechar) => h_flex().id(id).mx(8).my(4).px(10).py(6).gap(8).items_center().rounded(6)
  .bg(erro ? translucida(t.blocked, "26", t.raised) : t.raised).text_size(12).text_color(t.foreground)
  .child(div().flex_1().min_w(0).child(texto))
  .when(Boolean(aoFechar), (el) => el.child(h_flex().id(`${id}-x`).size(20).flex_none().items_center().justify_center().rounded(5)
    .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Dispensar o aviso").on_mouse_down("left", segurar).on_click((e, cx) => aoFechar(cx))
    .child(svg(icone("close")).size(12).text_color(t.muted))));

/** O formulário dos diálogos (novo épico, novo ticket): rótulo e campo. */
export const campoDoFormulario = (t, rotulo, campo) => v_flex().gap(3).flex_none()
  .child(div().text_size(11.5).text_color(t.muted).child(rotulo))
  .child(campo);
