// Peças da barra lateral. Só desenho: o estado (arrasto, ponteiro, lista de escopo aberta) e as ações moram em
// barra.js. Cada coisa tem a sua cara, a mesma das outras vistas (ui.js): pasta = bloco colorido com o ícone de pasta;
// espaço = monograma na cor da pasta; agente = ícone do programa; "precisa de você" = seção com título em cor de alerta.
// Medidas do space-folders (cabeçalho e linha de 30 px, bloco de 18 px, `rounded(8)`; refs/herdr-space-folders,
// main.js:551-592 e 746-801). Cores sempre do theme() recebido.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { idade as idadeRelativa } from "../lib/sessoes.js";
import { corDoTipo } from "../lib/fila.js";
import { nomeComPrograma } from "../lib/nome.js";
import { programaDe } from "../lib/agentes-proprios-do-mod.js";
import { blocoDePasta, botao, contador, etiqueta, icone, iconeDoPrograma, marcaDeEstado, monograma, palavraDoEstado, segurar, selo, translucida } from "./ui.js";

/** Título de seção: 11 px, maiúsculas, apagado. */
export const tituloDeSecao = (t, texto, cor = null) =>
  div().flex_none().text_size(11).font_weight(600).text_color(cor ?? t.dim).child(String(texto).toUpperCase());

/** Botão com um sinal de texto no lugar do ícone (o `⋯`: não há ícone dele), com dica como o `botao`. */
export function botaoDeSinal(t, { id, sinal, dica, aoClicar, tamanho = 22 }) {
  return h_flex().id(id).size(tamanho).flex_none().items_center().justify_center().rounded(6).text_size(14).text_color(t.muted)
    .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(dica)
    .on_mouse_down("left", segurar).on_click((e, k) => aoClicar?.(e, k)).child(sinal);
}

/** A linha de 2 px onde o que se arrasta vai cair (horizontal, barra lateral). */
const linhaDeQueda = (t, id, lado) => div().id(id).absolute().left(0).right(0).h(2).rounded(1).bg(t.accent)
  .when(lado === "depois", (l) => l.bottom(0)).when(lado !== "depois", (l) => l.top(0));

/** A barra vertical de 2 px nas abas do topo. */
export const linhaDeQuedaVertical = (t, id, lado) => div().id(id).absolute().top(4).w(2).h(20).rounded(1).bg(t.accent)
  .when(lado === "depois", (l) => l.right(0)).when(lado !== "depois", (l) => l.left(0));

// Os tratadores do arrasto num elemento: `ev` = { descer?, mover, soltar }.
const comArrasto = (el, ev) => el
  .when(Boolean(ev.descer), (x) => x.on_mouse_down("left", ev.descer))
  .on_mouse_move(ev.mover).on_mouse_up("left", ev.soltar);

/**
 * Cabeçalho de pasta, da esquerda para a direita: bloco, contagem de espaços (selo neutro), nome, (dobrada: marca do
 * mais urgente e selo do que espera), `⋯`, `+` e o chevron POR ÚLTIMO. `p` null = "Fora de pasta": neutro, sem botões.
 * `realce`: { alvo (recebe o espaço), linha ("antes" | "depois" | null), origem (é ela que se arrasta) }.
 */
export function cabecalhoDaPasta(t, { p, cor, n, urgente, espera, esperaCor, realce, ev, acoes }) {
  const id = p ? `pasta-${p.id}` : "pasta-fora";
  const dobrada = Boolean(p?.dobrada);
  return comArrasto(h_flex().id(id).relative().h(30).flex_none().pl(8).pr(4).gap(8).items_center().rounded(8)
    .text_color(t.foreground).cursor_pointer()
    .bg(realce.alvo ? t.selected : t.chrome)
    .when(realce.alvo, (el) => el.border(1).border_color(t.accent))
    .when(!realce.alvo, (el) => el.hover((s) => s.bg(t.hover)))
    .when(realce.origem, (el) => el.opacity(0.5)), ev)
    .when(Boolean(acoes), (el) => el
      .tooltip(`${p.nome}: clique para ${dobrada ? "expandir" : "recolher"}, arraste para reordenar`)
      .on_click(acoes.dobrar)
      .on_mouse_down("right", acoes.editar))
    .when(Boolean(realce.linha), (el) => el.child(linhaDeQueda(t, `queda-${id}`, realce.linha)))
    .child(blocoDePasta(t, cor))
    .child(div().id(`contagem-${p ? p.id : "fora"}`).h(16).min_w(16).px(5).flex_none().rounded(8).flex().items_center()
      .justify_center().bg(t.raised).text_color(t.muted).text_size(10.5).font_weight(600)
      .tooltip(n === 1 ? "1 espaço nesta pasta" : `${n} espaços nesta pasta`).child(String(n)))
    .child(div().flex_1().min_w(0).truncate().text_size(13).font_weight(600).text_color(p ? t.foreground : t.muted).child(p ? p.nome : "Fora de pasta"))
    .when(dobrada && Boolean(urgente), (el) => el.child(div().id(`urgente-${p.id}`).flex_none().child(marcaDeEstado(t, urgente, 7))))
    .when(dobrada && espera > 0, (el) => el.child(selo(t, espera, esperaCor)))
    .when(Boolean(acoes), (el) => el
      .child(botaoDeSinal(t, { id: `menu-${p.id}`, sinal: "⋯", dica: "Editar a pasta", aoClicar: acoes.editar }))
      .child(botao(t, { id: `mais-${p.id}`, icone: "plus", dica: "Novo espaço nesta pasta", tamanho: 22, aoClicar: acoes.mais })))
    .when(Boolean(acoes), (el) => el.child(botao(t, {
      id: `dobrar-${p.id}`, icone: dobrada ? "chevron-right" : "chevron-down", dica: dobrada ? "Expandir" : "Recolher", tamanho: 22, aoClicar: acoes.dobrar,
    })));
}

/**
 * Linha de espaço: (worktree: `├─`/`└─`), monograma na cor da pasta, nome e a branch apagada, se houver.
 * `recuo`: onde a linha começa; `ramo`: "├─" | "└─" | null.
 */
export function linhaEspaco(t, s, {
  cor, recuo, ramo, dica, realce, ev, aoClicar, aoDireito, mostrarMais = false, aoMais, aoPassar,
  dobrado = false, podeDobrar = false, urgente = null, nNotif = 0, nAgentes = 0, corSelo = null, dicaDobrar = null, aoDobrar = null,
}) {
  return comArrasto(h_flex().id(`espaco-${s.id}`).relative().h(ramo ? 28 : 30).flex_none().pl(recuo).pr(4).gap(8).items_center().rounded(8)
    .text_size(13).cursor_pointer()
    .bg(realce.alvo ? t.selected : s.active ? t.selected : t.chrome)
    .text_color(s.active ? t.foreground : t.muted)
    .when(s.active, (el) => el.font_weight(600))
    .when(realce.alvo, (el) => el.border(1).border_color(t.accent))
    .when(!realce.alvo && !s.active, (el) => el.hover((x) => x.bg(t.hover).text_color(t.foreground)))
    .when(realce.origem, (el) => el.opacity(0.5)), ev)
    .tooltip(dica)
    .on_mouse_down("right", aoDireito)
    .on_click(aoClicar)
    .when(Boolean(realce.linha), (el) => el.child(linhaDeQueda(t, `queda-espaco-${s.id}`, realce.linha)))
    .when(Boolean(ramo), (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(ramo)))
    .child(monograma(t, s.name, cor))
    .child(div().flex_1().min_w(0).truncate().child(s.name))
    .when(Boolean(s.branch), (el) => el.child(div().flex_none().max_w(80).truncate().text_size(11.5).font_weight(400).text_color(t.dim).child(s.branch)))
    .when(dobrado && Boolean(urgente), (el) => el.child(div().id(`urgente-espaco-${s.id}`).flex_none().child(marcaDeEstado(t, urgente, 7))))
    .when(dobrado && nNotif > 0, (el) => el.child(selo(t, nNotif, corSelo)))
    .when(dobrado && nNotif === 0 && nAgentes > 0, (el) => el.child(div().id(`ocultos-${s.id}`).flex_none().text_size(11.5).text_color(t.dim)
      .tooltip(nAgentes === 1 ? "1 agente oculto" : `${nAgentes} agentes ocultos`).child(String(nAgentes))))
    // o + do over9k: aparece com o ponteiro em cima (e no espaço à frente) e abre o menu de nova aba deste espaço
    .when(mostrarMais && Boolean(aoMais), (el) => el.child(botao(t, {
      id: `mais-espaco-${s.id}`, icone: "plus", tamanho: 22, dica: "Nova aba neste espaço: terminal, agente, retomar sessão ou worktree", aoClicar: aoMais,
    })))
    .when(podeDobrar && Boolean(aoDobrar), (el) => el.child(botao(t, {
      id: `dobrar-espaco-${s.id}`, icone: dobrado ? "chevron-right" : "chevron-down", tamanho: 22, dica: dicaDobrar ?? (dobrado ? "Expandir espaço" : "Recolher espaço"),
      aoClicar: aoDobrar,
    })))
    .when(Boolean(aoPassar), (el) => el.on_hover((dentro, cx) => aoPassar(dentro, cx)));
}

/** Selo `sub` ou `relato` na linha do filho. */
function seloTipoFilho(t, tipo, dica) {
  const relato = tipo === "relato";
  const cor = relato ? t.ansi6 : t.accent;
  const fundo = translucida(cor, "22", t.raised);
  return div().id(`selo-${tipo}`).h(15).px(5).flex_none().rounded(5).text_size(9.5).font_weight(600)
    .bg(fundo).text_color(cor).tooltip(dica).child(relato ? "relato" : "sub");
}

/**
 * Linha de agente sob o espaço: ícone do programa, nome, marca do estado NOSSO e, com o ponteiro em cima, o `×`.
 * Com `filhos` ({ n, dobrado, urgenteFilhos, dicaDobrar, aoDobrar }): o chevron dos chats filhos por último e, dobrado,
 * a marca do filho mais urgente e a contagem. `aoDireito`: o menu do botão direito, quando a linha tem um.
 * `ev`: o espaço de cima continua alvo do arrasto quando o ponteiro passa pelos agentes dele.
 */
export function linhaAgente(t, {
  a, nome, estado, recuo, sobre, realce, ev, dica, aoClicar, aoPassar, aoFechar, icone = null, filhos = null, aoDireito = null,
}) {
  const id = `agente-${a.address}`;
  const temFilhos = Boolean(filhos?.n);
  const internos = Boolean(filhos?.internos);
  const dobrar = el => el.child(botao(t, {
    id: `dobrar-filhos-${a.address}`, icone: filhos.dobrado ? "chevron-right" : "chevron-down", tamanho: 18,
    dica: filhos.dicaDobrar, aoClicar: filhos.aoDobrar,
  }));
  return comArrasto(h_flex().id(id).relative().h(filhos?.modelo ? 36 : 26).flex_none().pl(filhos?.internos ? Math.max(0, recuo - 24) : recuo).pr(temFilhos ? 4 : 6).gap(temFilhos ? 6 : 8).items_center().rounded(7).text_size(12)
    .text_color(a.focused ? t.foreground : t.muted).cursor_pointer()
    .when(Boolean(a.focused), (el) => el.bg(t.hover))
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .when(Boolean(realce?.origem), (el) => el.opacity(0.5)), ev)
    .tooltip(dica)
    .on_hover(aoPassar)
    .on_click(aoClicar)
    .when(Boolean(aoDireito), (el) => el.on_mouse_down("right", aoDireito))
    .when(Boolean(realce?.linha), (el) => el.child(linhaDeQueda(t, `queda-${id}`, realce.linha)))
    .when(internos, dobrar)
    .child(icone ?? iconeDoPrograma(t, programaDe(a.program, a.address), 14))
    .child(v_flex().flex_1().min_w(0).line_height(1.2)
      .child(div().w_full().min_w(0).truncate().child(nome))
      .when(Boolean(filhos?.modelo), el => el.child(div().w_full().truncate().text_size(11).text_color(t.muted).child(filhos.modelo))))
    .when(temFilhos && filhos.dobrado && Boolean(filhos.urgenteFilhos), (el) => el.child(div().id(`urgente-filhos-${a.address}`).flex_none()
      .child(marcaDeEstado(t, filhos.urgenteFilhos, 6))))
    .when(temFilhos && Boolean(filhos.internos || filhos.dobrado), (el) => el.child(div().id(`chip-filhos-${a.address}`).h(15).px(4).flex_none().rounded(6).bg(t.raised)
      .text_size(10).text_color(t.muted).tooltip(`${filhos.n} subagentes`).child(String(filhos.n))))
    // o Remote Control não informa estado: sem marca (um anel "parado" diria o que não se sabe)
    .when(!a.remoto, (el) => el.child(div().id(`estado-${a.address}`).flex_none().child(marcaDeEstado(t, estado, 7))))
    .when(sobre, (el) => el.child(botao(t, { id: `fechar-${a.address}`, icone: "close", dica: "Fechar o terminal", tamanho: 18, aoClicar: aoFechar })))
    .when(!internos && Boolean(filhos?.aoDobrar), dobrar);
}

/**
 * Linha de chat filho, dentro do `blocoFilhos` do pai: ícone, nome, selo do tipo, marca de estado e, com o ponteiro em
 * cima, promover e ×. Não se arrasta. `promovido`: já foi promovido e segue aqui (sem aba ainda, ou não é agente).
 */
export function linhaFilho(t, {
  term, agente, nome, estado, tipo, nomePai, promovido, sobre, dica, aoClicar, aoPassar, aoFechar, aoPromover, aoDireito, focado,
}) {
  const id = `filho-${term.address}`;
  const seloDica = tipo === "relato"
    ? `Agente de relato — aberto por ${nomePai}`
    : `Subagente — aberto por ${nomePai}`;
  return h_flex().id(id).h(24).flex_none().pl(4).pr(4).gap(6).items_center().rounded(6).text_size(11.5)
    .text_color(focado ? t.foreground : t.muted).cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(dica)
    .on_hover(aoPassar)
    .on_click(aoClicar)
    .on_mouse_down("right", aoDireito)
    .child(iconeDoPrograma(t, programaDe(agente?.program ?? term.program, term.address), 12))
    .child(div().flex_1().min_w(0).truncate().child(nome))
    .child(seloTipoFilho(t, tipo, seloDica))
    .child(div().id(`estado-filho-${term.address}`).flex_none().child(marcaDeEstado(t, estado, 6)))
    .when(sobre && !promovido, (el) => el.child(botao(t, {
      id: `promover-${term.address}`, icone: "promover", tamanho: 18, dica: "Promover a chat principal (sobe para o nível do espaço)", aoClicar: aoPromover,
    })))
    .when(sobre, (el) => el.child(botao(t, { id: `fechar-filho-${term.address}`, icone: "close", tamanho: 18, dica: "Fechar este chat filho", aoClicar: aoFechar })));
}

/** Os chats filhos de um pai, com a linha guia à esquerda (sob o ícone do pai). */
export function blocoFilhos(t, paiAddress, recuo, linhas) {
  return v_flex().id(`filhos-${paiAddress}`).flex_none().ml(recuo + 6).pl(4).border_l(1).border_color(t.border).gap(1).children(linhas);
}

/**
 * Um item de "Precisa de você": ícone do programa, nome, a palavra do estado na cor dele; embaixo "espaço · pasta" e a
 * idade. `acao` ({ rotulo, dica, aoClicar }): um botão de texto na linha de baixo, que resolve ali mesmo (o "Confiar"
 * do codex no diálogo de confiança, D77); o clique no resto da linha continua levando ao terminal (`dica`). `erro`: o
 * que essa ação não conseguiu, numa linha a mais.
 */
export function linhaPrecisa(t, { terminal, programa: doHerdr, nome, tipo, origem, idade, aoClicar, dica = null, acao = null, erro = null }) {
  const programa = programaDe(doHerdr, terminal);
  const cor = corDoTipo(t, tipo);
  const estado = palavraDoEstado(tipo);
  const dicaLinha = dica ?? `${nomeComPrograma(nome, programa)} — ${estado}: ir para o agente`; // o nome inteiro mora na dica
  return v_flex().id(`precisa-${terminal}`).flex_none().px(8).py(5).gap(2).rounded(7).cursor_pointer()
    .hover((s) => s.bg(translucida(cor, "1f", t.hover)))
    .tooltip(dicaLinha)
    .on_click(aoClicar)
    .child(h_flex().gap(7).items_center().text_size(12.5)
      .child(iconeDoPrograma(t, programa, 14))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(nome))
      .child(etiqueta(t, estado, cor, `palavra-${terminal}`)))
    .child(h_flex().pl(21).gap(6).items_center().text_size(11).text_color(t.dim)
      .child(div().flex_1().min_w(0).truncate().child(origem))
      .when(Boolean(acao), (el) => el.child(acaoDaLinha(t, `${acao.id ?? "acao"}-${terminal}`, acao, tipo)))
      .child(div().flex_none().child(idade)))
    // o que a ação da linha não conseguiu (sem toast: o fechar dele larga as chamadas de outras cópias, pesquisa 6.10)
    .when(Boolean(erro), (el) => el.child(div().id(`erro-${terminal}`).pl(21).text_size(11).text_color(t.ansi1).child(String(erro))));
}

/** O botão de texto de um item da fila: pequeno, na cor de alerta, com dica; não deixa o clique ir à linha. */
function acaoDaLinha(t, id, { rotulo, rotuloCarregando = null, dica, aoClicar, carregando = false }, tipo = "confianca") {
  if (typeof dica !== "string" || !dica.trim()) throw new Error(`acao "${id}" sem dica`);
  const cor = corDoTipo(t, tipo);
  return h_flex().id(id).h(20).px(8).flex_none().items_center().rounded(5).text_size(11.5).font_weight(600)
    .bg(cor).text_color(t.background)
    .when(carregando, (el) => el.opacity(0.45).cursor_default())
    .when(!carregando, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)))
    .tooltip(dica)
    .on_mouse_down("left", segurar)
    .when(!carregando, (el) => el.on_click((e, k) => {
      k.stop_propagation();
      aoClicar?.(e, k);
    }))
    .child(carregando ? rotuloCarregando ?? rotulo : rotulo);
}

/** Contador do cabeçalho (badge) só se n > 0, com dica no plural. */
function seloContagem(t, id, n, cor, singular, plural) {
  if (!(n > 0)) return null;
  return contador(t, n, cor, id).tooltip(n === 1 ? singular : plural.replace("{n}", String(n)));
}

/** Divisa arrastável acima do cabeçalho de notificações. */
export function divisaNotificacoes(t, { arrastando = false, ev }) {
  return h_flex().id("notificacoes-divisa").h(5).flex_none().items_center().justify_center().cursor_row_resize()
    .tooltip("Arraste para ajustar a altura de Notificações (duplo clique restaura 40%)")
    .when(Boolean(ev?.descer), (el) => el.on_mouse_down("left", ev.descer))
    .when(Boolean(ev?.clique), (el) => el.on_click(ev.clique))
    .on_window_mouse_move(ev?.mover ?? (() => {}))
    .on_window_mouse_up("left", ev?.soltar ?? (() => {}))
    .child(div().w_full().h(arrastando ? 2 : 1).rounded(1).bg(arrastando ? t.accent : t.border)
      .hover((s) => s.h(2).bg(t.accent)));
}

/**
 * A área "Notificações" embaixo da lista: cabeçalho fixo, lista rolável, altura até o teto (`maxH`).
 * `contagens`: `{ erro, espera, pronto }` de `contar()` na fila do escopo.
 */
export function areaNotificacoes(t, { elementos, contagens, maxH, divisa = null }) {
  const selos = [
    seloContagem(t, "notif-cont-erro", contagens.erro, t.ansi1, "1 erro", "{n} erros"),
    seloContagem(t, "notif-cont-espera", contagens.espera, t.ansi3, "1 agente esperando você", "{n} agentes esperando você"),
    seloContagem(t, "notif-cont-pronto", contagens.pronto, t.ansi4, "1 agente finalizado", "{n} agentes finalizados"),
  ].filter(Boolean);
  const cab = h_flex().id("notificacoes-cabecalho").h(30).flex_none().px(10).gap(6).items_center()
    .bg(t.raised).border_t(1).border_color(t.border).border_b(1).border_color(t.border)
    .child(svg(icone("bell")).size(12).flex_none().text_color(t.muted))
    .child(div().text_size(11).font_weight(600).text_color(t.muted).truncate().flex_1().min_w(0).child("NOTIFICAÇÕES"))
    .when(selos.length > 0, (el) => el.child(h_flex().gap(4).flex_none().children(selos)));
  const lista = v_flex().id("notificacoes-lista").flex_1().min_h(0).overflow_y_scrollbar().px(6).py(6).gap(2).bg(t.chrome).children(elementos);
  const corpo = v_flex().id("notificacoes").flex_none().min_h(0)
    .when(maxH !== null && maxH !== undefined, (el) => el.max_h(maxH))
    .child(cab)
    .child(lista);
  if (!divisa) return corpo;
  return v_flex().flex_none().min_h(0).child(divisa).child(corpo);
}

/** O escopo ([Todas as pastas ▸], que ocupa a largura; "Mostrando" fica na dica) e o `+` à direita (Criar: pasta ou espaço). */
export function seletorDeEscopo(t, { nome, cor, aberto, filtro, aoFiltrar, aoEscolherFiltro, aoClicar, aoCriar }) {
  return h_flex().flex_none().h(28).px(8).gap(6).items_center()
    .child(h_flex().id("escolher-escopo").h(24).flex_1().min_w(0).px(8).gap(6).items_center().rounded(6).text_size(12.5)
      .bg(aberto ? t.selected : t.raised).border(1).border_color(aberto ? t.accent : t.border).text_color(t.foreground).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip("Mostrando esta pasta: escolher outra (ctrl-alt-s)")
      .on_mouse_down("left", segurar)
      .on_click(aoClicar)
      .when(Boolean(cor), (el) => el.child(blocoDePasta(t, cor, 14)))
      .child(div().flex_1().min_w(0).truncate().child(nome))
      .child(svg(icone(aberto ? "chevron-down" : "chevron-right")).size(11).flex_none().text_color(t.dim)))
    .child(h_flex().id("filtro-sessoes").size(22).flex_none().items_center().justify_center().rounded(6)
      .cursor_pointer().hover((s) => s.bg(t.hover)).text_color(filtro ? t.accent : t.muted)
      .when(Boolean(filtro), (el) => el.bg(t.selected))
      .tooltip(`Sessões: ${filtro ?? "Todas"} · Alternar (Ctrl+Alt+F) · Botão direito para escolher`)
      .on_mouse_down("left", segurar).on_mouse_down("right", aoEscolherFiltro).on_click(aoFiltrar)
      .child(svg(icone("filtro")).size(15)))
    .child(botao(t, { id: "criar", icone: "plus", dica: "Criar: nova pasta ou novo espaço", tamanho: 22, aoClicar: aoCriar }));
}

/** Um item da lista de escopos: bloco da pasta (ou nada, em "Todas as pastas"), nome, o que espera nela e a marca do atual. */
export function itemDeEscopo(t, { id, nome, cor, atual, espera, dica, aoClicar }) {
  return h_flex().id(id).h(28).flex_none().px(8).gap(8).items_center().rounded(7).text_size(12.5).cursor_pointer()
    .bg(atual ? t.selected : t.raised).text_color(atual ? t.foreground : t.muted)
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(dica)
    .on_mouse_down("left", segurar)
    .on_click(aoClicar)
    .when(Boolean(cor), (el) => el.child(blocoDePasta(t, cor, 16)))
    .when(!cor, (el) => el.child(div().size(16).flex_none())) // "Todas as pastas": sem bloco, alinhada às outras
    .child(div().flex_1().min_w(0).truncate().child(nome))
    .when(espera > 0, (el) => el.child(selo(t, espera)))
    .when(atual, (el) => el.child(svg(icone("check")).size(12).flex_none().text_color(t.accent)));
}

/** A faixa tracejada do fim da lista, enquanto um espaço de pasta é arrastado: soltar ali tira da pasta. */
export function faixaTirar(t, { alvo, ev }) {
  return comArrasto(h_flex().id("tirar-da-pasta").mt(4).h(34).flex_none().items_center().justify_center().rounded(8)
    .border(1).border_dashed().border_color(alvo ? t.accent : t.border)
    .bg(alvo ? t.selected : t.chrome)
    .text_size(12).text_color(alvo ? t.foreground : t.dim), ev)
    .child("Tirar da pasta");
}

/**
 * Linha de espaço guardado: o herdr o fechou com a última aba e o mod o guarda (`jsmd-herdr.pastas.guardados`). Monograma
 * calmo e o rótulo "vazio"; com o ponteiro em cima, reabrir e tirar da barra.
 */
export function linhaEspacoVazio(t, {
  id, nome, cor, recuo, dica, dicaMais, aoClicar, mostrarAcoes, aoMais, aoRemover, aoPassar,
}) {
  return h_flex().id(id).h(30).flex_none().pl(recuo).pr(4).gap(8).items_center().rounded(8)
    .text_size(13).text_color(t.dim).cursor_pointer().bg(t.chrome)
    .hover((s) => s.bg(t.hover))
    .tooltip(dica)
    .on_click(aoClicar)
    .on_hover(aoPassar)
    .child(monograma(t, nome, cor, 18).opacity(0.65))
    .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.dim).child(nome))
    .when(!mostrarAcoes, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child("vazio")))
    .when(mostrarAcoes, (el) => el
      .child(botao(t, { id: `mais-${id}`, icone: "plus", tamanho: 22, dica: dicaMais, aoClicar: aoMais }))
      .child(botao(t, { id: `remover-${id}`, icone: "close", tamanho: 22, dica: "Remover este espaço vazio da barra", aoClicar: aoRemover })));
}

/** O cabeçalho de "Arquivadas (n)" ou "Guardadas (n)" sob o espaço; o clique recolhe ou expande, chevron por último. */
export function cabecalhoSubsecao(t, { id, iconeNome, rotulo, aberta, recuo, dicaAberta, dicaFechada, aoClicar }) {
  return h_flex().id(id).h(24).flex_none().pl(recuo + 28).pr(6).gap(6).items_center().rounded(6).text_size(11.5)
    .text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover))
    .tooltip(aberta ? dicaFechada : dicaAberta)
    .on_click(aoClicar)
    .child(svg(icone(iconeNome)).size(12).flex_none().text_color(t.dim))
    .child(div().flex_none().child(rotulo))
    .child(div().flex_1())
    .child(botao(t, { id: `chev-${id}`, icone: aberta ? "chevron-down" : "chevron-right", tamanho: 18,
      dica: aberta ? dicaFechada : dicaAberta, aoClicar }));
}

/** Linha de sessão arquivada sob o espaço. */
export function linhaArquivada(t, { id, entrada, programa, recuo, agora, sobre, dica, aoClicar, aoPassar, aoRetomar, aoEsquecer, aoDireito }) {
  const idadeTxt = idadeRelativa(entrada.quando, agora);
  return h_flex().id(id).h(26).flex_none().pl(recuo + 38).pr(6).gap(7).items_center().rounded(6).text_size(12)
    .text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover))
    .tooltip(dica)
    .on_click(aoClicar)
    .on_hover(aoPassar)
    .when(Boolean(aoDireito), (el) => el.on_mouse_down("right", aoDireito))
    .child(iconeDoPrograma(t, programa, 14).opacity(0.75))
    .child(div().flex_1().min_w(0).truncate().child(entrada.titulo || "(sem título)"))
    .when(!sobre, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(idadeTxt)))
    .when(sobre, (el) => el
      .child(botao(t, { id: `retomar-${id}`, icone: "refresh", rotulo: "Retomar", tamanho: 20,
        dica: `Reabrir esta sessão (${entrada.programa === "claude" ? "claude --resume" : "codex resume"}) numa aba nova`, aoClicar: aoRetomar }))
      .child(botao(t, { id: `esquecer-${id}`, icone: "close", tamanho: 18,
        dica: "Tirar das arquivadas (o histórico continua disponível em + › Retomar sessão)", aoClicar: aoEsquecer })));
}

/** Linha de aba guardada (`tab.settle`): programa, nome e estado; clique restaura. */
export function linhaAbaGuardada(t, { id, nome, programa, terminal = null, estado, recuo, sobre, dica, aoClicar, aoPassar, aoFechar }) {
  return h_flex().id(id).h(26).flex_none().pl(recuo + 38).pr(6).gap(7).items_center().rounded(6).text_size(12)
    .text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover))
    .tooltip(dica)
    .on_click(aoClicar)
    .on_hover(aoPassar)
    .child(iconeDoPrograma(t, programaDe(programa, terminal), 14))
    .child(div().flex_1().min_w(0).truncate().child(nome))
    .child(marcaDeEstado(t, estado, 7))
    .when(sobre, (el) => el.child(botao(t, { id: `fechar-guardada-${id}`, icone: "close", tamanho: 18, dica: "Fechar a aba guardada", aoClicar: aoFechar })));
}

/** Sugestão de reassociação, com cara de aviso: este repositório mudou de lugar? */
export function sugestao(t, { idAntigo, nome, aoReassociar, aoRecusar }) {
  const acao = (id, rotulo, dica, forte, f) => h_flex().id(id).h(24).px(8).items_center().rounded(6).cursor_pointer()
    .bg(forte ? t.solid : t.hover).text_color(forte ? t.solid_foreground : t.foreground)
    .hover((s) => s.opacity(0.88)).tooltip(dica).on_mouse_down("left", segurar).on_click(f).child(rotulo);
  return v_flex().id(`sugestao-${idAntigo}`).flex_none().p(8).gap(6).rounded(8).text_size(11.5)
    .bg(t.raised).border(1).border_color(t.accent)
    .child(h_flex().gap(6).items_center()
      .child(svg(icone("refresh")).size(12).flex_none().text_color(t.accent))
      .child(div().flex_1().min_w(0).text_color(t.foreground).child(`${nome} mudou de lugar?`)))
    .child(h_flex().gap(6)
      .child(acao(`reassociar-${idAntigo}`, "Reassociar", "É o mesmo repositório, num lugar novo", true, aoReassociar))
      .child(acao(`recusar-${idAntigo}`, "É outro", "Tratar como outro repositório", false, aoRecusar)));
}
