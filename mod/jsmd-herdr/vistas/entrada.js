// A janela Entrada do painel (D58, D75): os itens avulsos da pasta em foco (em "Todas", agrupados por pasta), mais novos
// em cima, com idade. Editar e apagar (pede confirmação); as ações de plugin (`entrada.acoes`, como o "Virar ticket" do
// plugin fluxo) entram no rodapé e podem trocar a lista por uma tela própria (`abrirTela`). Lê o arquivo da pasta ao
// aparecer, ao trocar de escopo e quando a vigia da pasta `entrada/` avisa; parada, nenhuma leitura. Vigia caída (modo
// manual): o aviso e o botão Reler. O que espera um `await` depois de um clique (gravar, o de um plugin) corre numa
// tarefa (`tarefa`).
import { div, svg } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { appHome, checking, openOverlay, theme } from "herdr";
import { FORA, PASTA_DA_ENTRADA, apagar, arquivoDaPasta, editar, ler, marcarPromovido, mudar, ordenados, pastaDoArquivo } from "../lib/entrada.js";
import { vigias } from "../lib/vigias-do-mod.js";
import { criarDespertador } from "../lib/despertador.js";
import { criarPresenca } from "../lib/presenca.js";
import { registro } from "../lib/registro.js";
import { idade } from "../lib/sessoes.js";
import { abrirCaptura, cena } from "./estado.js";
import { ioDaEntrada, nomeDoDestino } from "./pecas-entrada.js";
import { blocoDePasta, botao, botaoDeTexto, icone, selo } from "./ui.js";

const chaveDe = (idPasta) => idPasta ?? FORA;
const idDeChave = (chave) => (chave === FORA ? null : chave);
const cortar = (t, n) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

export class Entrada {
  init(_p, cx) {
    // O `cx` de uma chamada morre com ela: o que chega depois (vigia, leitura, gravação) acorda pelo despertador.
    this.despertador = criarDespertador();
    this.fechado = false;
    this.lidos = new Map(); // chave -> { estado, bruto }
    this.erros = new Map(); // chave -> mensagem
    this.chaveDoEscopo = null; // os arquivos que a vista está lendo/mostrando (ids de pasta, juntos)
    this.vigia = null;
    this.pastaGarantida = false;
    this.edicao = null; // { chave, id, campo }
    this.telaDePlugin = null; // { render, soltar, estado, plugin }: a tela de um plugin no lugar da lista (entrada.acoes)
    this.erro = null;
    this.presenca = criarPresenca({ aoVoltar: () => this.iniciar(), aoEsconder: () => this.soltarVigia() });
    if (checking()) return;
    this.presenca.armar(cx);
    this.despertador.armar(cx);
  }

  close() {
    this.fechado = true;
    this.despertador.soltar();
    vigias.soltarDe(this);
    this.vigia = null;
    this.edicao?.campo.release();
    this.fecharTelaDePlugin();
  }

  soltarVigia() {
    this.vigia?.soltar();
    this.vigia = null;
  }

  /** Pede desenho: com o `cx` da chamada quando há um, senão pelo despertador. */
  desenhar(cx) {
    if (cx) cx.notify();
    else this.despertador.acordar();
  }

  /** As pastas (ids; null = fora de pasta) cujos itens a vista mostra agora. */
  idsDoEscopo(c) {
    return c.escopo ? [c.escopo] : [...c.estado.pastas.map((p) => p.id), null];
  }

  /** A vista voltou a aparecer: aloca a vigia da pasta `entrada/` e relê o que está em foco. */
  iniciar() {
    if (checking() || this.fechado) return;
    this.soltarVigia();
    this.despertador.rodar((cx) => cx.spawn(async () => {
      // A pasta `entrada/` vem do instalador; sem ela, a vigia falha e a vista fica em modo manual (botão Reler).
      if (this.fechado || !this.presenca.aMostra) return;
      this.soltarVigia();
      this.vigia = vigias.alocar(this, PASTA_DA_ENTRADA(appHome()), (caminhos) => this.aoMudar(caminhos), () => this.despertador.acordar());
    }));
    this.carregar(this.idsDoEscopo(cena()));
  }

  aoMudar(caminhos) {
    if (this.fechado) return;
    const meus = new Set(this.idsDoEscopo(cena()).map(chaveDe));
    const ids = [];
    for (const caminho of caminhos ?? []) {
      const id = pastaDoArquivo(caminho);
      if (id !== undefined && meus.has(chaveDe(id)) && !ids.includes(id)) ids.push(id);
    }
    if (ids.length) this.carregar(ids);
  }

  /** Lê os arquivos dessas pastas (só os que estão em foco são pedidos por quem chama). */
  carregar(ids) {
    this.despertador.rodar((cx) => cx.spawn(async (cx) => {
      for (const id of ids) {
        const chave = chaveDe(id);
        try {
          const r = await ler(ioDaEntrada, arquivoDaPasta(appHome(), id));
          this.lidos.set(chave, r);
          this.erros.delete(chave);
        } catch (e) {
          this.erros.set(chave, e instanceof Error ? e.message : String(e));
        }
      }
      if (!this.fechado) cx.notify();
    }));
  }

  /**
   * Corre `f(cx)` numa tarefa: o `cx` de um clique morre no primeiro `await`, o da tarefa vale até ela acabar. Pelo
   * despertador, vale de qualquer lugar (clique, comando, Enter); no fim, um desenho.
   */
  tarefa(f) {
    this.despertador.rodar((cx) => cx.spawn(async (cx) => {
      try {
        await f(cx);
      } finally {
        if (!this.fechado) cx.notify();
      }
    }));
  }

  /** Grava uma edição no arquivo da pasta (relendo e tentando de novo uma vez se mudou por fora). Devolve true se gravou. */
  async gravar(chave, f) {
    try {
      const r = await mudar(ioDaEntrada, arquivoDaPasta(appHome(), idDeChave(chave)), f);
      this.lidos.set(chave, { estado: r.estado, bruto: r.bruto });
      this.erro = null;
      return true;
    } catch (e) {
      this.erro = `Não gravei: ${e instanceof Error ? e.message : String(e)}`;
      return false;
    }
  }

  /** Aplica uma edição numa tarefa. */
  aplicar(chave, f) {
    this.tarefa(() => this.gravar(chave, f));
  }

  /** Os comandos `entrada.apagar:<chave>|<idDoItem>`, vindos da confirmação. */
  comando({ acao, arg }) {
    if (acao !== "apagar" || typeof arg !== "string") return;
    const corte = arg.indexOf("|");
    if (corte < 1) return;
    const chave = arg.slice(0, corte);
    const id = arg.slice(corte + 1);
    if (!this.lidos.has(chave)) return;
    this.aplicar(chave, (e) => apagar(e, id));
  }

  // --- editar ---

  comecarEdicao(chave, item, cx) {
    this.edicao?.campo.release();
    const campo = InputState.new({ placeholder: "Texto do item", value: item.texto });
    campo.on("submit", () => this.salvarEdicao());
    campo.focus();
    this.edicao = { chave, id: item.id, campo };
    this.desenhar(cx);
  }

  cancelarEdicao(cx) {
    this.edicao?.campo.release();
    this.edicao = null;
    this.desenhar(cx);
  }

  salvarEdicao() {
    const e = this.edicao;
    if (!e) return;
    const texto = e.campo.value();
    this.tarefa(async () => {
      const ok = await this.gravar(e.chave, (est) => editar(est, e.id, texto));
      if (ok && this.edicao === e) {
        e.campo.release();
        this.edicao = null;
      }
    });
  }

  pedirApagar(chave, item) {
    openOverlay({
      mod: "jsmd-herdr", kind: "dialog", width: 380, height: 160,
      props: { view: "confirmar", acao: `jsmd-herdr.entrada.apagar:${chave}|${item.id}`, texto: `Apagar este item de Tickets? "${cortar(item.texto, 120)}"` },
    });
  }

  // --- tela de plugin (entrada.acoes: abrirTela) ---

  fecharTelaDePlugin() {
    const tela = this.telaDePlugin;
    this.telaDePlugin = null;
    try {
      tela?.soltar?.();
    } catch {
      // erro ao soltar a tela de um plugin não impede a Entrada de voltar à lista
    }
  }

  /** O que a tela do plugin recebe no `render`: fechar, rodar uma tarefa e o nome de uma pasta. */
  ctxDaTela(tela) {
    return {
      fechar: (cx) => {
        if (this.telaDePlugin !== tela) return;
        this.fecharTelaDePlugin();
        this.desenhar(cx);
      },
      tarefa: (f) => this.tarefa(f),
      nomeDaPasta: (id) => nomeDoDestino(cena(), id),
    };
  }

  corpoDaTela(t, cx) {
    const tela = this.telaDePlugin;
    try {
      return tela.render(t, this.ctxDaTela(tela), cx);
    } catch (e) {
      return v_flex().id("entrada-tela-erro").p(10).gap(8)
        .child(div().text_size(12).text_color(t.blocked).child(`Erro na tela do plugin ${tela.plugin ?? ""}: ${e instanceof Error ? e.message : String(e)}`))
        .child(botaoDeTexto(t, { id: "entrada-tela-voltar", rotulo: "Voltar", dica: "Voltar à lista", aoClicar: (_e, c) => this.ctxDaTela(tela).fechar(c) }));
    }
  }

  // --- desenho ---

  render(cx) {
    this.presenca.noRender();
    const t = theme();
    const c = cena();
    // Trocou de escopo (ou de pastas): lê os arquivos do novo foco.
    const ids = this.idsDoEscopo(c);
    const chave = ids.map(chaveDe).join(",");
    if (chave !== this.chaveDoEscopo) {
      const primeira = this.chaveDoEscopo === null;
      this.chaveDoEscopo = chave;
      if (!primeira && !checking()) this.carregar(ids);
    }
    const corpo = this.telaDePlugin ? this.corpoDaTela(t, cx) : this.lista(t, c, ids, cx);
    return v_flex().id("entrada").size_full().min_h(0).bg(t.chrome).text_color(t.foreground).text_size(12.5).child(corpo);
  }

  cabeca(t, c, total) {
    return h_flex().id("entrada-cabeca").h(36).px(10).gap(8).flex_none().items_center().border_b(1).border_color(t.border)
      .child(svg(icone("bandeja")).size(14).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_weight(600).child(c.escopo ? `Tickets · ${nomeDoDestino(c, c.escopo)}` : "Tickets · todas as pastas"))
      .when(total > 0, (el) => el.child(selo(t, total, t.muted)))
      .child(botao(t, { id: "entrada-reler", icone: "refresh", dica: "Reler os itens de Tickets", aoClicar: () => this.carregar(this.idsDoEscopo(cena())) }))
      .child(botao(t, { id: "entrada-anotar", icone: "plus", dica: "Anotar em Tickets (ctrl-alt-e)", aoClicar: () => abrirCaptura() }));
  }

  lista(t, c, ids, cx) {
    const secoes = ids.map((id) => ({ id, chave: chaveDe(id), itens: ordenados(this.lidos.get(chaveDe(id))?.estado ?? { itens: [] }) }));
    const total = secoes.reduce((n, s) => n + s.itens.filter((i) => !i.promovido).length, 0);
    const vazia = secoes.every((s) => s.itens.length === 0);
    const corpo = v_flex().id("entrada-lista").flex_1().min_h(0).overflow_y_scrollbar().p(8).gap(8);
    if (this.erro) corpo.child(div().text_size(12).text_color(t.blocked).child(this.erro));
    // A vigia pode cair depois de alocada (o `modo` muda): lido a cada desenho.
    if (this.vigia?.modo === "manual") {
      corpo.child(h_flex().id("entrada-manual").gap(8).items_center().p(6).rounded(6).bg(t.raised)
        .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.muted).child("A pasta de Tickets não está sendo vigiada: o que mudar por fora só aparece ao reler."))
        .child(botaoDeTexto(t, { id: "entrada-manual-reler", rotulo: "Reler", dica: "Ler os itens de Tickets de novo", aoClicar: () => this.carregar(this.idsDoEscopo(cena())) })));
    }
    for (const s of secoes) {
      const erroDaPasta = this.erros.get(s.chave);
      if (erroDaPasta) corpo.child(div().text_size(12).text_color(t.blocked).child(`Não consegui ler Tickets: ${erroDaPasta}`));
      if (c.escopo === null && s.itens.length > 0) corpo.child(this.cabecaDaPasta(t, c, s));
      for (const item of s.itens) corpo.child(this.cartao(t, s, item, cx));
    }
    if (vazia) {
      corpo.child(div().id("entrada-vazia").p(8).text_color(t.muted)
        .child(`Nada em Tickets${c.escopo ? ` de ${nomeDoDestino(c, c.escopo)}` : ""}. Anote com ctrl-alt-e: o item fica aqui até você transformá-lo em ticket.`));
    }
    return v_flex().size_full().min_h(0).child(this.cabeca(t, c, total)).child(corpo);
  }

  cabecaDaPasta(t, c, s) {
    const pasta = c.estado.pastas.find((p) => p.id === s.id);
    return h_flex().id(`entrada-pasta-${s.chave}`).h(22).gap(6).items_center().tooltip(`Tickets de ${nomeDoDestino(c, s.id)}`)
      .child(blocoDePasta(t, pasta?.cor ?? null, 14))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_weight(600).text_color(t.muted).child(nomeDoDestino(c, s.id)))
      .child(selo(t, s.itens.length, t.muted));
  }

  cartao(t, s, item, cx) {
    const id = `${s.chave}-${item.id}`;
    const editando = this.edicao && this.edicao.chave === s.chave && this.edicao.id === item.id;
    // A cara da Entrada: o ícone de bandeja num quadrado tracejado de borda, nunca monograma nem ícone de programa.
    const marca = h_flex().size(18).flex_none().rounded(5).items_center().justify_center().bg(t.raised).border(1).border_color(t.border)
      .child(svg(icone("bandeja")).size(11).text_color(item.promovido ? t.done : t.muted));
    const el = v_flex().id(`item-${id}`).p(8).gap(6).rounded(8).bg(t.surface).border(1).border_color(t.border);
    if (editando) {
      return el
        .child(div().w_full().child(Input.new(this.edicao.campo)))
        .child(h_flex().gap(6).justify_end()
          .child(botaoDeTexto(t, { id: `cancelar-${id}`, rotulo: "Cancelar", dica: "Descartar a edição", aoClicar: (_e, cx) => this.cancelarEdicao(cx) }))
          .child(botaoDeTexto(t, { id: `salvar-${id}`, rotulo: "Salvar", dica: "Guardar o texto novo (Enter)", primario: true, aoClicar: () => this.salvarEdicao() })));
    }
    const rodape = h_flex().gap(4).items_center()
      .child(div().flex_1().min_w(0).text_size(11).text_color(t.dim).tooltip(item.criado ? new Date(item.criado).toLocaleString("pt-BR") : "sem data").child(item.criado ? idade(item.criado) : ""));
    if (!item.promovido) {
      rodape
        .child(botao(t, { id: `editar-${id}`, icone: "doc", dica: "Editar o texto do item", aoClicar: (_e, cx) => this.comecarEdicao(s.chave, item, cx) }))
        .child(botao(t, { id: `apagar-${id}`, icone: "close", dica: "Apagar o item (pede confirmação)", perigo: true, aoClicar: () => this.pedirApagar(s.chave, item) }));
    }
    const acoesDePlugin = registro().entrada.acoes;
    if (acoesDePlugin.length) {
      const ctx = {
        pasta: s.id,
        chave: s.chave,
        cx,
        recarregar: () => this.carregar([s.id]),
        avisar: (msg, c) => {
          this.erro = msg ? String(msg) : null;
          this.desenhar(c);
        },
        /** Troca a lista por uma tela do plugin (`{ render(t, tela, cx), soltar?(), estado? }`) até ela se fechar. */
        abrirTela: (tela, c, plugin = null) => {
          this.fecharTelaDePlugin();
          this.telaDePlugin = { render: tela.render, soltar: tela.soltar, estado: tela.estado ?? null, plugin };
          this.desenhar(c);
        },
        /** Marca o item como promovido (`{ epico, ticket, em }`) e grava a Entrada. */
        marcarPromovido: async (marca) => {
          const ok = await this.gravar(s.chave, (e) => marcarPromovido(e, item.id, marca));
          return ok ? { ok: true } : { ok: false, erro: this.erro };
        },
      };
      for (const { f } of acoesDePlugin) {
        try {
          const res = f(t, item, ctx);
          if (res == null || res === false) continue;
          for (const filho of Array.isArray(res) ? res : [res]) {
            if (filho != null && filho !== false) rodape.child(filho);
          }
        } catch {
          // erro numa ação de plugin fica isolado e não quebra o cartão
        }
      }
    }
    const texto = div().flex_1().min_w(0).text_color(item.promovido ? t.dim : t.foreground).when(Boolean(item.promovido), (e) => e.line_through()).child(cortar(item.texto, 300));
    return el.child(h_flex().gap(8).items_start().child(marca).child(texto)).child(rodape);
  }
}
