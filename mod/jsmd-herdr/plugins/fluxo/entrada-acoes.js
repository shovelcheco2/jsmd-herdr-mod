// "Virar ticket" e "ver no épico" na Entrada (G01b): saíram do núcleo para o plugin e entram pelo ponto `entrada.acoes`
// (G01a). A promoção troca a lista da Entrada por uma tela própria (`ctx.abrirTela`): mostra o texto inteiro, pede o
// épico e só depois do clique em "Criar ticket" chama o programa de tickets; a marca de promovido grava a Entrada
// (`ctx.marcarPromovido`). Mesmos ids e textos de quando moravam em `vistas/entrada.js`.
import { div } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { run } from "herdr";
import { tituloDoTexto } from "../../lib/entrada.js";
import { botaoDeTexto, itemDeMenu } from "../../vistas/ui.js";
import { novoEpico, novoTicket } from "./gestor-do-mod.js";
import { tickets } from "./tickets-do-mod.js";

/** Abre o painel na janela Épicos. */
export function verNoEpico() {
  run("layout.show", { id: "painel" });
  run("layout.select", { stack: "janelas", child: "epicos" });
}

/** A ação do cartão: "ver no épico" para o item promovido, "Virar ticket" para os outros. */
export function acaoDaEntrada(t, item, ctx) {
  const id = `${ctx.chave}-${item.id}`;
  if (item.promovido)
    return botaoDeTexto(t, { id: `ver-${id}`, rotulo: "ver no épico", dica: `Abrir a janela Épicos (ticket ${item.promovido.ticket})`, aoClicar: () => verNoEpico() });
  return botaoDeTexto(t, {
    id: `virar-${id}`, rotulo: "Virar ticket", ativo: ctx.pasta !== null,
    dica: ctx.pasta === null ? "Itens fora de pasta não viram ticket: nenhum épico os recebe" : "Ver o texto inteiro e escolher o épico (nada é criado ainda)",
    aoClicar: (_e, cx) => comecarPromocao(item, ctx, cx),
  });
}

function comecarPromocao(item, ctx, cx) {
  if (ctx.pasta === null) return;
  const p = { idPasta: ctx.pasta, item, epicos: null, escolhido: null, titulo: null, ocupado: false, erro: null, viva: true };
  ctx.abrirTela({
    estado: p,
    render: (t, tela, cx) => telaDePromocao(t, p, ctx, tela, cx),
    soltar: () => {
      p.viva = false;
      p.titulo?.release();
      p.titulo = null;
    },
  }, cx, "fluxo");
  cx.spawn(async (cx) => {
    const r = await tickets(["listar", "--pasta", p.idPasta]);
    if (!p.viva) return;
    if (r.ok) {
      p.epicos = (r.epicos ?? []).map((e) => ({ id: e.id, titulo: e.titulo }));
      p.escolhido = p.epicos[0]?.id ?? "novo";
    } else {
      p.epicos = [];
      p.escolhido = "novo";
      p.erro = `Não consegui listar os épicos: ${r.erro}`;
    }
    if (p.escolhido === "novo") abrirCampoDoEpico(p);
    cx.notify();
  });
}

function abrirCampoDoEpico(p) {
  if (p.titulo) return;
  p.titulo = InputState.new({ placeholder: "Título do épico novo", value: "" });
  p.titulo.focus();
}

/**
 * O clique em "Criar ticket", depois de a pessoa ver o texto: só aqui o programa de tickets é chamado (pelas mesmas
 * funções da janela Épicos: a descrição vai por um temporário, apagado depois do `ticket-novo`). Corre numa tarefa.
 */
function confirmarPromocao(p, ctx, tela, cx) {
  if (p.ocupado || p.epicos === null || !p.escolhido) return;
  const novo = p.escolhido === "novo";
  const tituloDoEpico = novo ? (p.titulo?.value() ?? "").trim() : "";
  if (novo && !tituloDoEpico) {
    p.erro = "Dê um título ao épico novo.";
    return cx.notify();
  }
  p.ocupado = true;
  p.erro = null;
  cx.notify();
  tela.tarefa(async () => {
    try {
      let epico = p.escolhido;
      if (novo) {
        const e = await novoEpico({ idDaPasta: p.idPasta, titulo: tituloDoEpico });
        if (!e.ok) throw new Error(`o épico não foi criado: ${e.erro}`);
        epico = e.epico.id;
      }
      const r = await novoTicket({ idDoEpico: epico, idDaPasta: p.idPasta, titulo: tituloDoTexto(p.item.texto), descricao: `${p.item.texto}\n`, origem: "entrada" });
      if (!r.ok) throw new Error(`o ticket não foi criado: ${r.erro}`);
      const marca = { epico, ticket: r.ticket?.id ?? "", em: Date.now() };
      const m = await ctx.marcarPromovido(marca);
      if (!m.ok) throw new Error(`o ticket ${marca.ticket} foi criado, mas não consegui marcar o item (${m.erro})`);
      if (p.viva) tela.fechar();
    } catch (e) {
      p.ocupado = false;
      p.erro = e instanceof Error ? e.message : String(e);
    }
  });
}

function telaDePromocao(t, p, ctx, tela, _cx) {
  const lista = v_flex().id("promocao-epicos").gap(2);
  if (p.epicos === null) lista.child(div().text_color(t.muted).child("Lendo os épicos da pasta…"));
  else {
    for (const e of p.epicos) {
      lista.child(itemDeMenu(t, {
        id: `epico-${e.id}`, rotulo: e.titulo || e.id, dica: `Pôr o ticket no épico ${e.titulo || e.id}`, marcado: p.escolhido === e.id,
        aoClicar: (_e, cx) => {
          p.escolhido = e.id;
          cx.notify();
        },
      }));
    }
    lista.child(itemDeMenu(t, {
      id: "epico-novo", rotulo: p.epicos.length ? "Novo épico…" : "Criar um épico para esta pasta", dica: "Criar um épico novo e pôr o ticket nele", icone: "plus", marcado: p.escolhido === "novo",
      aoClicar: (_e, cx) => {
        p.escolhido = "novo";
        abrirCampoDoEpico(p);
        cx.notify();
      },
    }));
    if (p.escolhido === "novo" && p.titulo) lista.child(div().w_full().px(4).child(Input.new(p.titulo)));
  }
  const pronto = p.epicos !== null && Boolean(p.escolhido) && !p.ocupado;
  return v_flex().id("promocao").size_full().min_h(0).p(10).gap(10)
    .child(div().text_size(13).font_weight(600).child("Virar ticket"))
    .child(div().text_size(11).text_color(t.muted).child("Este é o texto que vira a descrição do ticket:"))
    .child(div().id("promocao-texto").max_h(180).flex_none().overflow_y_scrollbar().p(8).rounded(8).bg(t.surface).border(1).border_color(t.border).child(p.item.texto))
    .child(div().text_size(11).text_color(t.muted).child(`Título: ${tituloDoTexto(p.item.texto)}`))
    .child(div().text_size(11).text_color(t.muted).child(`Épico (pasta ${tela.nomeDaPasta(p.idPasta)}):`))
    .child(lista)
    .when(Boolean(p.erro), (el) => el.child(div().text_size(12).text_color(t.blocked).child(p.erro)))
    .child(h_flex().gap(6).justify_end().mt(4)
      .child(botaoDeTexto(t, { id: "promocao-cancelar", rotulo: "Cancelar", dica: "Voltar sem criar nada", aoClicar: (_e, cx) => tela.fechar(cx) }))
      .child(botaoDeTexto(t, {
        id: "promocao-criar", rotulo: p.ocupado ? "Criando…" : "Criar ticket", primario: true, ativo: pronto,
        dica: pronto ? "Criar o ticket neste épico e marcar o item como promovido" : "Escolha o épico primeiro",
        aoClicar: (_e, cx) => confirmarPromocao(p, ctx, tela, cx),
      })));
}
