// Vista `worktrees` (painel direito): as worktrees reais do Git do repositório atual ou de todos os espaços, com
// branch, mudanças, espaço aberto e agentes. Criar (diálogo nativo `worktree` do herdr), atualizar, limpar registros
// que sumiram do disco, ir ao espaço, abrir aba, copiar caminho e branch, remover. "Abrir no editor" fica para a
// onda C. A leitura (git) é do `periodico`: só à mostra, uma por vez, resposta atrasada descartada.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, exec, focused, home, notify, openOverlay, panes, run, spaces, theme, window } from "herdr";
import { janelaAtiva } from "../lib/janela.js";
import { programaDe } from "../lib/agentes-proprios-do-mod.js";
import { criarDespertador } from "../lib/despertador.js";
import { criarPeriodico } from "../lib/periodico.js";
import { criarPresenca } from "../lib/presenca.js";
import { vigias } from "../lib/vigias-do-mod.js";
import {
  agentesNaWorktree, ehMaisProfunda, espacoDaWorktree, itensDoMenu, lerWorktrees, limparPrunable,
  pastaCurta, pastasDosEspacos,
} from "../lib/worktrees.js";
import { cena, lugarDoPainel } from "./estado.js";
import { botao, botaoDeTexto, iconeDoPrograma, icone, monograma, palavraDoEstado, segurar, translucida } from "./ui.js";

// Com a vigia do `.git` ativa a vista relê por evento (parada, zero comando). O intervalo só liga no modo manual
// (vigia recusada, caída, acima do teto, ou repositório de outra máquina).
const INTERVALO_MS = 15_000;

export class Worktrees {
  init(_props, cx) {
    this.escopo = "atual";
    this.chave = null;
    this.alvo = [];
    this.menuDe = null; // caminho da worktree com as ações abertas
    this.limpando = null;
    this.despertador = criarDespertador(); // o aviso da vigia chega fora de uma chamada: acorda por ele
    this.vigiaChave = null;
    this.alocadas = [];
    this.relogio = null; // o timer do periódico, ligado só no modo manual
    this.p = criarPeriodico({ intervaloMs: INTERVALO_MS, ler: () => this.ler() });
    this.presenca = criarPresenca({
      aoVoltar: () => { this.vigiaChave = null; this.p.invalidar(); },
      aoEsconder: () => this.soltarVigias(),
    });
    if (checking()) return;
    this.presenca.armar(cx);
    this.despertador.armar(cx);
  }

  close() {
    this.despertador.soltar();
    this.soltarVigias();
    this.relogio?.cancel();
    this.relogio = null;
  }

  soltarVigias() {
    vigias.soltarDe(this);
    this.alocadas = [];
    this.vigiaChave = null;
  }

  // Vigia o `.git` (e o `.git/worktrees`) dos repositórios lidos; devolve se algum ficou em modo manual.
  sincronizarVigias(grupos) {
    const remoto = grupos.some((g) => g.on);
    const pastas = [...new Set(grupos.filter((g) => !g.on && g.repo.common).flatMap((g) => [g.repo.common, `${g.repo.common}/worktrees`]))];
    const chave = pastas.join("|");
    if (chave !== this.vigiaChave) {
      this.soltarVigias();
      this.vigiaChave = chave;
      this.alocadas = pastas.map((pasta) => vigias.alocar(this, pasta, () => { this.p.invalidar(); this.despertador.acordar(); },
        () => this.despertador.acordar())); // caiu: o desenho seguinte nota o modo manual e liga o periódico
    }
    return remoto || this.alocadas.some((h) => h.modo === "manual");
  }

  async ler() {
    const chave = this.chave;
    const r = await lerWorktrees(exec, this.alvo);
    return { ...r, chave };
  }

  trocarEscopo(novo, cx) {
    if (this.escopo === novo) return;
    this.escopo = novo;
    this.p.invalidar();
    cx.notify();
  }

  atualizar(cx) {
    this.p.invalidar();
    cx.notify();
  }

  novaWorktree(loc, grupos) {
    const folder = loc.cwd || grupos[0]?.repo?.main || "";
    if (!folder && !loc.space) return;
    openOverlay({
      mod: "worktree", kind: "dialog", width: 460, height: 280,
      props: { ...(loc.space ? { space: loc.space } : {}), folder, ...(loc.on ? { machine: loc.on } : {}), action: "new" },
    });
  }

  abrir(w, espaco) {
    if (w.prunable) return;
    if (espaco) run("space.select", { id: espaco.id });
    else run("space.new", { folder: w.path, machine: w.on ?? "" });
  }

  executar(item, w, espaco, loc, cx) {
    if (item.id === "abrir-espaco") this.abrir(w, espaco);
    else if (item.id === "abrir-aba") run("tab.new", { space: loc.space ?? undefined, folder: w.path });
    else if (item.id === "copiar-caminho") {
      cx.write_to_clipboard(w.path);
      notify({ title: "Caminho copiado", body: w.path, level: "info", timeout: 2000 });
    } else if (item.id === "copiar-branch" && w.branch) {
      cx.write_to_clipboard(w.branch);
      notify({ title: "Branch copiada", body: w.branch, level: "info", timeout: 2000 });
    } else if (item.id === "prune") this.limpar(w.repoMain, w.repoName, w.on, cx);
    else if (item.id === "remover") {
      openOverlay({
        mod: "worktree", kind: "dialog", width: 460, height: 280,
        props: { ...(espaco ? { space: espaco.id } : {}), folder: w.path, machine: w.on ?? null, action: "remove" },
      });
    }
    this.menuDe = null;
    cx.notify();
  }

  limpar(repoMain, nome, on, cx) {
    if (this.limpando) return;
    this.limpando = repoMain;
    cx.notify();
    cx.spawn(async (c) => {
      const r = await limparPrunable(exec, repoMain, on ?? null);
      this.limpando = null;
      if (r.ok) {
        notify({ title: "Worktrees limpas", body: `Registros antigos removidos em ${nome}.`, level: "success" });
        this.p.invalidar();
      } else {
        notify({ title: "Erro ao limpar worktrees", body: r.erro, level: "error" });
      }
      c.notify();
    });
  }

  render(cx) {
    const t = theme();
    const c = cena();
    const espacos = spaces() ?? [];
    const paineis = panes() ?? [];
    const lugar = lugarDoPainel(c);
    const loc = { cwd: lugar.cwd, on: lugar.maquina, space: lugar.espaco };
    this.alvo = this.escopo === "atual"
      ? (loc.cwd ? [{ folder: loc.cwd, on: loc.on, ativo: true }] : [])
      : pastasDosEspacos(espacos, paineis, focused());
    const chave = `${this.escopo}|${this.alvo.map((a) => `${a.on ?? ""}:${a.folder}`).join("|")}`;
    if (chave !== this.chave) {
      this.chave = chave;
      this.p.invalidar();
    }
    if (!checking()) {
      this.presenca.noRender();
      const manual = this.sincronizarVigias(this.p.valor?.chave === chave ? this.p.valor.grupos : []);
      if (manual && !this.relogio) this.relogio = this.p.armar(cx);
      else if (!manual && this.relogio) { this.relogio.cancel(); this.relogio = null; }
      // Com vigia, toda leitura é de evento (aparecer, vigia, troca de pasta, clique) e sai sempre. Só no modo manual,
      // em que o relógio repete, a repetição espera a janela ativa; a primeira leitura sai mesmo assim.
      this.p.noRender(cx, !manual || janelaAtiva(window()));
    }

    const casa = home();
    const lista = agents() ?? [];
    const d = this.p.valor?.chave === chave ? this.p.valor : null;
    const grupos = d?.grupos ?? [];
    const temWt = grupos.some((g) => g.worktrees.length > 0);
    const carregando = !d && !this.p.erro;
    const podeCriar = Boolean(loc.cwd || loc.space || grupos.length);

    const aba = (id, rotulo, valor, dica) => {
      const ativo = this.escopo === valor;
      return h_flex().id(id).h(24).px(10).items_center().rounded(6).cursor_pointer().text_size(12)
        .text_color(ativo ? t.foreground : t.muted).font_weight(ativo ? 700 : 500)
        .when(ativo, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
        .tooltip(dica).on_mouse_down("left", segurar).on_click((_e, x) => this.trocarEscopo(valor, x)).child(rotulo);
    };
    const etiqueta = (txt, cor) => div().flex_none().px(5).py(1).rounded(4).bg(t.raised).text_size(10.5).font_weight(700).text_color(cor).child(txt);

    const cabecalho = h_flex().id("wt-cabecalho").h(38).flex_none().px(10).gap(6).items_center().justify_between()
      .border_b(1).border_color(t.border)
      .child(h_flex().gap(2).items_center()
        .child(aba("wt-escopo-atual", "Atual", "atual", "Só o repositório do terminal em foco"))
        .child(aba("wt-escopo-todos", "Todos", "todos", "Os repositórios de todos os espaços abertos")))
      .child(h_flex().gap(2).items_center()
        .child(botao(t, { id: "wt-nova", icone: "plus", dica: podeCriar ? "Nova worktree…" : "Nova worktree (abra uma pasta num espaço antes)", aoClicar: () => podeCriar && this.novaWorktree(loc, grupos) }))
        .child(botao(t, { id: "wt-atualizar", icone: "refresh", dica: "Atualizar a lista de worktrees", aoClicar: (_e, x) => this.atualizar(x) })));

    const linha = (w, gi, i, todas) => {
      const espaco = w.prunable ? null : espacoDaWorktree(w.path, todas, w.on, espacos, paineis);
      const aqui = !w.prunable && (w.on ?? null) === (loc.on ?? null) && Boolean(loc.cwd) && ehMaisProfunda(loc.cwd, w.path, todas);
      const ags = w.prunable ? [] : agentesNaWorktree(w.path, todas, w.on, lista, paineis, espacos);
      const sujo = Number.isFinite(w.dirty) && w.dirty > 0;
      const rotulo = w.branch ?? (w.detached ? `HEAD ${String(w.head ?? "").slice(0, 7) || "destacado"}` : "sem branch");
      const aberta = menuAberto(w);
      const dica = [
        w.prunable ? "Pasta ausente: limpe o registro nas ações" : espaco ? `Ir ao espaço ${espaco.name}` : "Abrir num espaço novo",
        w.main ? "checkout principal" : null,
        w.locked ? (w.lockReason ? `travada: ${w.lockReason}` : "travada") : null,
        sujo ? `${w.dirty} alteração(ões) não commitada(s)` : null,
        w.path,
      ].filter(Boolean).join(" · ");
      const itens = itensDoMenu({ espacoId: espaco?.id ?? null, prunable: w.prunable, main: w.main, branch: w.branch });
      const abrirMenu = (_e, x) => { x.stop_propagation(); this.menuDe = aberta ? null : w.path; x.notify(); };
      return v_flex().id(`wt-${gi}-${i}`).flex_none().mx(6).rounded(8)
        .when(aqui, (el) => el.bg(t.selected))
        .child(h_flex().id(`wt-linha-${gi}-${i}`).min_h(44).px(8).py(4).gap(8).items_center().rounded(8)
          .when(!w.prunable, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => this.abrir(w, espaco)))
          .role("row").tooltip(dica)
          .on_mouse_down("right", abrirMenu)
          .child(svg(icone("branch")).size(14).flex_none().text_color(w.prunable ? t.dim : aqui ? t.foreground : t.muted))
          .child(v_flex().flex_1().min_w(0).gap(2)
            .child(h_flex().min_w(0).gap(5).items_center()
              .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_weight(aqui ? 700 : 500).text_color(w.prunable ? t.dim : t.foreground).child(rotulo))
              .when(w.main, (el) => el.child(etiqueta("principal", t.muted)))
              .when(aqui, (el) => el.child(etiqueta("atual", t.accent)))
              .when(sujo, (el) => el.child(etiqueta(`${w.dirty} alt.`, t.working)))
              .when(w.locked, (el) => el.child(etiqueta("travada", t.muted)))
              .when(w.prunable, (el) => el.child(etiqueta("sumiu", t.blocked))))
            .child(div().min_w(0).truncate().text_size(10.5).font_family("Geist Mono").text_color(t.muted).child(pastaCurta(w.path, casa) ?? ""))
            .when(Boolean(espaco), (el) => el.child(h_flex().gap(5).items_center().text_size(11).text_color(t.muted)
              .child(monograma(t, espaco.name, t[c.info.get(espaco.id)?.pasta?.cor] ?? null, 14))
              .child(div().min_w(0).truncate().child(espaco.name))))
            .children(ags.map((a) => {
              const pede = a.status === "blocked";
              return h_flex().id(`wt-agente-${a.address}`).gap(5).items_center().px(pede ? 5 : 0).py(pede ? 1 : 0).rounded(4)
                .text_size(11).text_color(pede ? t.foreground : t.muted)
                .when(pede, (el) => el.bg(translucida(t.blocked, "26", t.raised)))
                .child(iconeDoPrograma(t, programaDe(a.program, a.address), 12))
                .child(div().min_w(0).truncate().child(a.pane_name || a.tab_name || a.program?.name || "agente"))
                .when(pede, (el) => el.child(div().flex_none().text_color(t.blocked).child(palavraDoEstado("blocked"))));
            })))
          .child(botao(t, { id: `wt-menu-${gi}-${i}`, icone: "chevron-down", dica: aberta ? "Fechar as ações da worktree" : "Ações da worktree", ativo: aberta, tamanho: 22, aoClicar: abrirMenu })))
        .when(aberta, (el) => el.child(h_flex().id(`wt-acoes-${gi}-${i}`).flex_wrap().gap(2).px(8).pb(6)
          .children(itens.map((it) => botao(t, { id: `wt-acao-${it.id}-${gi}-${i}`,
            icone: it.icone, dica: it.dica, rotulo: it.rotulo, perigo: Boolean(it.perigo), tamanho: 24,
            aoClicar: (_e, x) => { x.stop_propagation(); this.executar(it, w, espaco, loc, x); },
          })))));
    };
    const menuAberto = (w) => this.menuDe === w.path;

    const grupo = (g, gi) => {
      const proc = g.worktrees.filter((w) => w.prunable);
      const extras = g.worktrees.filter((w) => !w.main);
      return [
        h_flex().id(`wt-repo-${gi}`).h(26).flex_none().px(12).mt(6).gap(6).items_center().justify_between()
          .child(h_flex().flex_1().min_w(0).gap(6).items_center()
            .child(div().min_w(0).truncate().text_size(12).font_weight(700).text_color(t.foreground).child(g.repo.name))
            .when(Boolean(g.on), (el) => el.child(etiqueta(g.on, t.muted)))
            .child(div().flex_none().text_size(10.5).font_family("Geist Mono").text_color(t.muted).child(String(g.worktrees.length))))
          .when(proc.length > 0, (el) => el.child(botao(t, { id: `wt-prune-${gi}`,
            icone: "close", perigo: true, tamanho: 22, rotulo: this.limpando === g.repo.main ? "Limpando…" : `Limpar ${proc.length}`,
            dica: "Limpar os registros de worktrees que sumiram do disco (git worktree prune)",
            aoClicar: (_e, x) => this.limpar(g.repo.main, g.repo.name, g.on, x),
          }))),
        ...(g.erro ? [div().id(`wt-erro-${gi}`).mx(12).my(2).px(10).py(6).rounded(6).bg(translucida(t.blocked, "26", t.raised)).text_size(12).text_color(t.foreground).child(g.erro)] : []),
        ...g.worktrees.map((w, i) => linha(w, gi, i, g.worktrees)),
        ...(!g.erro && extras.length === 0 && this.escopo === "atual" ? [
          h_flex().id(`wt-sem-extra-${gi}`).mx(12).mt(4).mb(2).px(8).py(6).rounded(7).bg(t.raised).items_center().justify_between().gap(8)
            .child(div().flex_1().min_w(0).text_size(12).text_color(t.muted).child("Nenhuma worktree extra"))
            .child(botao(t, { id: `wt-criar-inline-${gi}`, icone: "plus", rotulo: "Nova", dica: "Nova worktree…", tamanho: 24, aoClicar: () => this.novaWorktree(loc, grupos) })),
        ] : []),
      ];
    };

    const msgVazio = this.escopo === "atual" ? "A pasta atual não é um repositório Git" : "Nenhum repositório Git nos espaços abertos";
    const erro = this.p.erro?.message ?? (this.p.erro ? String(this.p.erro) : null);
    return v_flex().id("worktrees").size_full().min_h(0).bg(t.chrome).text_color(t.muted)
      .child(cabecalho)
      .child(v_flex().id("wt-lista").flex_1().min_h(0).pt(4).pb(8).overflow_y_scrollbar()
        .when(Boolean(erro), (el) => el.child(div().id("wt-erro-leitura").mx(12).my(4).px(10).py(6).rounded(6).bg(translucida(t.blocked, "26", t.raised)).text_size(12).text_color(t.foreground).child(erro)))
        .when(carregando, (el) => el.child(div().px(14).py(10).text_size(12).child("Lendo worktrees…")))
        .when(Boolean(d) && !temWt && !grupos.some((g) => g.erro), (el) => el.child(v_flex().px(14).py(10).gap(8)
          .child(div().text_size(12.5).child(d.semGit ? msgVazio : "Nenhuma worktree encontrada"))
          .when(this.escopo === "atual" && espacos.length > 1, (b) => b.child(h_flex().child(botaoDeTexto(t, { id: "wt-ver-todos",
            rotulo: "Ver todos os espaços", dica: "Listar os repositórios de todos os espaços abertos",
            aoClicar: (_e, x) => this.trocarEscopo("todos", x),
          }))))))
        .children(grupos.flatMap(grupo)));
  }
}
