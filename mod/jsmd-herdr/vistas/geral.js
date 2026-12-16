// Visão geral: cada aba do escopo é um cartão, todos da mesma altura, agrupados por estado ou por pasta (estrutura da
// overview do flockbook, ver THIRD_PARTY.md). Por estado e com largura, as quatro raias ficam lado a lado (um quadro,
// sempre na mesma ordem); estreito ou por pasta, as seções empilham em grade de colunas iguais. Ocupa o `stack` `centro`
// no lugar dos terminais. Só lê o que o herdr já mantém vivo; o relógio da idade anda de 60 s em 60 s e só à mostra.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, panes, run, shared, spaces, terminals, theme } from "herdr";
import { comRemotos } from "../lib/remoto.js";
import { programaDe } from "../lib/agentes-proprios-do-mod.js";
import { nomeDaAba, painelDaAba } from "../lib/arvore.js";
import { criarPeriodico } from "../lib/periodico.js";
import { publicar } from "../lib/publicar.js";
import { idade } from "../lib/fila.js";
import { cena } from "./estado.js";
import { blocoDePasta, botao, icone, iconeDoPrograma, marcaDeEstado, monograma, palavraDoEstado, translucida } from "./ui.js";

export const CHAVE_GERAL = "jsmd-herdr.geral";
export const ALTURA = 80;
const FOLGA = 12;
const COLUNA_MIN = 260;
const MAX_COLUNAS = 4;
const RAIA_MIN = 200;
// [estado, título, id da raia, frase da raia vazia]
const ESTADOS = [
  ["blocked", "Espera você", "blocked", "Ninguém espera você"],
  ["done", "Terminou", "done", "Nada terminou sem você ver"],
  ["working", "Trabalhando", "working", "Ninguém trabalhando"],
  [null, "Parado", "parado", "Nada parado"],
];

/** O que a vista guarda em `shared`: como agrupar. Valor estranho vale "estado". */
export function lerGeral(raw) {
  return { v: 1, por: raw && typeof raw === "object" && raw.por === "pasta" ? "pasta" : "estado" };
}

/** Colunas que cabem na largura (a da área, em px). */
export function colunas(largura) {
  return Math.max(1, Math.min(MAX_COLUNAS, Math.floor((largura - 32 + FOLGA) / (COLUNA_MIN + FOLGA))));
}

/** As quatro raias cabem lado a lado? */
export function cabeQuadro(largura) {
  return largura - 32 >= ESTADOS.length * RAIA_MIN + (ESTADOS.length - 1) * FOLGA;
}

/**
 * As abas à mostra do escopo, cada uma com o estado NOSSO: o item da fila manda (bloqueio e erro = "blocked", pronto =
 * "done"); sem item, "working" se algum agente da aba trabalha, senão parado (null). O `done` do herdr não serve: ele
 * fica `done` depois de visto enquanto a janela não está ativa (6.3.5).
 */
export function abasDoEscopo(c, agentes) {
  const porAba = new Map();
  for (const a of agentes) {
    if (!porAba.has(a.tab)) porAba.set(a.tab, []);
    porAba.get(a.tab).push(a);
  }
  const itemDe = new Map(c.fila.itens.map((i) => [i.terminal, i]));
  const saida = [];
  for (const s of c.lista) {
    for (const tab of s.tabs ?? []) {
      if (tab.settled) continue;
      const ags = porAba.get(tab.id) ?? [];
      const itens = ags.map((a) => itemDe.get(a.address)).filter(Boolean);
      const pedem = itens.filter((i) => i.tipo !== "pronto");
      const prontos = itens.filter((i) => i.tipo === "pronto");
      const velho = (l) => Math.min(...l.map((i) => i.desde));
      let estado = null;
      let desde = null;
      if (pedem.length) [estado, desde] = ["blocked", velho(pedem)];
      else if (prontos.length) [estado, desde] = ["done", velho(prontos)];
      else if (ags.some((a) => a.status === "working") || tab.status === "working") estado = "working";
      const agente = ags.find((a) => itemDe.get(a.address)?.tipo !== "pronto" && itemDe.has(a.address))
        ?? ags.find((a) => itemDe.has(a.address)) ?? ags.find((a) => a.status === "working") ?? ags[0] ?? null;
      saida.push({ espaco: s, tab, agente, agentes: ags.length, estado, desde });
    }
  }
  return saida;
}

export class Geral {
  init(_p, cx) {
    this.relogio = criarPeriodico({ intervaloMs: 60_000, ler: async () => Date.now() });
    this.relogio.armar(cx);
    this.largura = 900;
  }

  render(cx) {
    this.relogio.noRender(cx);
    this.primeiro ??= Date.now();
    const agora = this.relogio.valor ?? this.primeiro;
    const t = theme();
    const c = cena();
    const { por } = lerGeral(shared(CHAVE_GERAL));
    const paineis = panes() ?? [];
    const agentes = comRemotos(agents() ?? [], terminals() ?? [], paineis, spaces() ?? []); // o Remote Control também tem cartão
    const abas = abasDoEscopo(c, agentes);
    const n = colunas(this.largura);
    const corDe = (pasta) => (pasta ? t[pasta.cor] ?? t.accent : null);

    const quadro = por === "estado" && cabeQuadro(this.largura);

    const abrir = (it) => {
      run("space.select", { id: it.espaco.id });
      run("tab.select", { id: it.tab.id });
      run("layout.select", { stack: "centro", child: "main" });
    };

    // Três linhas: o nome (e a idade de quem espera ou terminou), onde (espaço · pasta e o ramo do git) e o estado na cor
    // dele. A marca do estado fica no canto, como na barra.
    const cartao = (it) => {
      const { espaco, tab, agente, agentes: qtd, estado, desde } = it;
      const pasta = c.pastaDe(espaco);
      const dePasta = c.estado.pastas.find((p) => p.id === pasta) ?? null;
      const nome = nomeDaAba(tab, paineis, agentes);
      const alerta = estado === "blocked";
      const quando = (estado === "blocked" || estado === "done") && desde != null ? idade(desde, agora) : null;
      const fundo = alerta ? translucida(t.blocked, "26", t.raised) : t.raised;
      const painel = (agente && paineis.find((p) => p?.terminal === agente.address)) ?? painelDaAba(tab, paineis);
      const ramo = painel?.branch ?? null;
      const corDoEstado = alerta ? t.blocked : estado === "done" ? t.done : estado === "working" ? t.working : t.dim;
      const palavra = [palavraDoEstado(estado), quando, qtd > 1 ? `${qtd} agentes` : null].filter(Boolean).join(" · ");
      // Na grade, `flex_1` reparte a linha; na raia (vertical), ocupa a largura sem esticar a altura.
      return h_flex().id(`cartao-${tab.id}`).h(ALTURA).w_full().flex_none().when(!quadro, (el) => el.flex_1()).min_w(0).px(12).gap(10).items_start().pt(10).rounded(10)
        .bg(fundo).border(1).border_color(alerta ? t.blocked : espaco.active && tab.active ? t.accent : t.border)
        .cursor_pointer().hover((st) => st.bg(t.hover)).tooltip(`Abrir ${nome}`).on_click(() => abrir(it))
        .child(iconeDoPrograma(t, programaDe(agente?.program ?? painel?.program, agente?.address ?? painel?.terminal), 20))
        .child(v_flex().flex_1().min_w(0).gap(3)
          .child(h_flex().gap(8).items_center().min_w(0)
            .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_weight(600).text_color(t.foreground).child(nome))
            .child(marcaDeEstado(t, estado)))
          .child(h_flex().gap(6).items_center().min_w(0)
            .child(monograma(t, espaco.name, corDe(dePasta), 14))
            .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted)
              .child(dePasta ? `${espaco.name} · ${dePasta.nome}` : espaco.name))
            .when(Boolean(ramo), (el) => el.child(h_flex().flex_none().max_w(140).gap(3).items_center()
              .child(svg(icone("branch")).size(11).flex_none().text_color(t.dim))
              .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(String(ramo))))))
          .child(div().truncate().text_size(11.5).text_color(corDoEstado).child(palavra)));
    };

    // A grade: linhas de `n` cartões iguais; as vagas do fim da última linha são vazias, para as colunas ficarem alinhadas.
    const grade = (lista) => {
      const linhas = [];
      for (let i = 0; i < lista.length; i += n) {
        const fatia = lista.slice(i, i + n).map(cartao);
        while (fatia.length < n) fatia.push(div().flex_1().min_w(0));
        linhas.push(h_flex().gap(FOLGA).items_start().flex_none().children(fatia));
      }
      return v_flex().gap(FOLGA).flex_none().children(linhas);
    };

    const titulo = (pasta, texto, qtd) => h_flex().gap(8).items_center().flex_none()
      .when(por === "pasta", (el) => el.child(blocoDePasta(t, pasta?.cor ?? null, 18)))
      .child(div().text_size(13.5).font_weight(600).text_color(t.foreground).child(texto))
      .child(div().text_size(12).text_color(t.dim).child(String(qtd)));
    const secao = (cabeca, lista) => v_flex().gap(10).flex_none().child(cabeca).child(grade(lista));

    // O quadro: uma raia por estado, lado a lado e na ordem de sempre; a vazia diz que está vazia.
    const raia = ([estado, nome, id, vazia]) => {
      const lista = abas.filter((a) => a.estado === estado);
      return v_flex().id(`raia-${id}`).flex_1().min_w(0).gap(10).p(10).rounded(12).bg(t.surface).border(1).border_color(t.border)
        .child(h_flex().gap(8).items_center().flex_none().px(2)
          // no título, a marca não gira: um `.spin` à mostra redesenha a janela inteira (pesquisa 6.24)
          .child(estado === "working" ? div().size(8).flex_none().rounded(4).bg(t.working) : marcaDeEstado(t, estado))
          .child(div().text_size(13).font_weight(600).text_color(t.foreground).child(nome))
          .child(div().text_size(12).text_color(t.dim).child(String(lista.length))))
        .child(lista.length
          ? v_flex().gap(8).flex_none().children(lista.map(cartao))
          : div().px(2).py(6).text_size(12).text_color(t.dim).child(vazia));
    };

    let secoes;
    if (quadro) {
      secoes = [h_flex().id("quadro").gap(FOLGA).items_start().flex_none().children(ESTADOS.map(raia))];
    } else if (por === "pasta") {
      secoes = c.grupos
        .map((g) => ({ g, lista: abas.filter((a) => g.espacos.some((s) => s.id === a.espaco.id)) }))
        .filter((x) => x.lista.length)
        .map(({ g, lista }) => secao(titulo(g.pasta, g.pasta?.nome ?? "Fora de pasta", lista.length), lista));
    } else {
      secoes = ESTADOS.map(([estado, nome]) => ({ nome, lista: abas.filter((a) => a.estado === estado) }))
        .filter((x) => x.lista.length)
        .map(({ nome, lista }) => secao(titulo(null, nome, lista.length), lista));
    }

    const escolha = (chave, rotulo, dica) => {
      const ativo = por === chave;
      return div().id(`por-${chave}`).h(26).px(12).flex().items_center().rounded(7).text_size(12.5).cursor_pointer()
        .text_color(ativo ? t.foreground : t.muted).when(ativo, (el) => el.bg(t.selected))
        .when(!ativo, (el) => el.hover((s) => s.text_color(t.foreground)))
        .tooltip(dica)
        .on_click((_e, k) => {
          publicar(CHAVE_GERAL, { v: 1, por: chave });
          k?.notify?.();
        }).child(rotulo);
    };
    const esperam = abas.filter((a) => a.estado === "blocked").length;
    const cabecalho = h_flex().gap(12).items_center().flex_none()
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(20).font_weight(600).text_color(t.foreground).child("Visão geral"))
        .child(div().text_size(12.5).text_color(t.muted)
          .child(`${abas.length} ${abas.length === 1 ? "aba" : "abas"} · ${esperam} ${esperam === 1 ? "espera" : "esperam"} você`)))
      .child(h_flex().p(2).gap(2).rounded(9).bg(t.chrome).border(1).border_color(t.border)
        .child(escolha("estado", "Por estado", "Agrupar por estado"))
        .child(escolha("pasta", "Por pasta", "Agrupar por pasta")))
      .child(botao(t, { id: "voltar", icone: "terminal", dica: "Voltar aos terminais (ctrl-alt-g)", rotulo: "Terminais",
        aoClicar: () => run("layout.select", { stack: "centro", child: "main" }) }));

    return v_flex().id("geral").size_full().min_h(0).bg(t.chrome).text_color(t.muted)
      .on_size_change((tam, k) => {
        const nova = Math.round(tam?.width ?? this.largura);
        if (colunas(nova) !== colunas(this.largura) || cabeQuadro(nova) !== cabeQuadro(this.largura)) {
          this.largura = nova;
          k?.notify?.();
        } else this.largura = nova;
      })
      .child(v_flex().id("cartoes").flex_1().min_h(0).p(16).gap(20).overflow_y_scrollbar()
        .child(cabecalho)
        .when(abas.length === 0, (el) => el.child(div().text_size(13).child("Nenhuma aba neste escopo.")))
        .when(abas.length > 0, (el) => el.children(secoes)));
  }
}
