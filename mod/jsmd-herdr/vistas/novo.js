// Vista `novo`: o menu "+" (popup 340x520). Terminal aqui, iniciar agente, retomar sessão (Claude e Codex desta pasta),
// novo e abrir worktree, novo espaço. Teclas: 1-9 iniciam o agente do número, setas e Enter escolhem, Esc volta ou fecha.
// Porte do desenho do `over9k-new-menu` (MIT, ver THIRD_PARTY.md); o código de listar sessões é nosso (Node, sem sh/jq/sqlite3).
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, exec, focused, knownAgents, openOverlay, props, run, spaces, theme } from "herdr";
import { caminhoDoNode } from "../lib/node-do-mod.js";
import { argvDeRetomada, idade, lerSessoes, MAX_POR_PROGRAMA, PROGRAMAS, tituloCurto } from "../lib/sessoes.js";
import { registro } from "../lib/registro.js";
import { novoEspaco } from "./estado.js";
import { iconeDoPrograma, icone } from "./ui.js";

/** O programa tem plugin instalado (o Claude sempre tem): lido do registro, sem depender do plugin de gestor. */
const programaInstalado = (programa) => programa === "claude" || registro().equipe.some((e) => e.programa === programa);

/** Abre o menu "+" para um espaço `{ id, folder, machine }`. Quem liga o botão `+` chama isto. */
export function abrirMenuNovo(espaco) {
  const { id, folder, machine } = espaco ?? {};
  return openOverlay({ mod: "jsmd-herdr", kind: "popup", width: 340, height: 520, props: { view: "novo", espaco: { id, folder, machine } } });
}

const SCRIPT = "mods/jsmd-herdr/scripts/sessoes.mjs";

export class Novo {
  init(_p, cx) {
    this.tela = "menu";
    this.sel = 0;
    this.agentes = null; // null: verificando; [] : nenhum; "falha"
    this.sessoes = null; // null: ainda não pedidas; "carregando"; resultado de lerSessoes; { estado: "semNode" | "remoto" }
    if (checking()) return;
    this.foco = cx.focus_handle?.();
    this.foco?.focus();
    const e = this.espaco();
    cx.spawn(async (cx) => {
      try { this.agentes = (await knownAgents({ on: e.machine ?? null })).filter((a) => a.installed); } catch { this.agentes = "falha"; }
      cx.notify();
    });
  }

  close() {
    this.foco?.release?.();
  }

  espaco() {
    const e = props()?.espaco ?? {};
    const vivo = spaces().find((s) => s.id === e.id);
    return { id: e.id ?? null, folder: e.folder ?? vivo?.folder ?? null, machine: e.machine ?? vivo?.machine ?? null };
  }

  fechar() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  /** Fecha o menu e roda a ação. */
  faz(acao) {
    this.fechar();
    acao();
  }

  /** A pasta do terminal em foco, se ele é deste espaço (como o herdr); senão a do espaço. */
  pastaDeAbrir(e) {
    const f = focused();
    return f?.space === e.id && typeof f.cwd === "string" && f.cwd ? f.cwd : e.folder;
  }

  novaAba(argv) {
    const e = this.espaco();
    const folder = argv ? e.folder : this.pastaDeAbrir(e);
    run("tab.new", { ...(e.id ? { space: e.id } : {}), ...(folder ? { folder } : {}), ...(argv ? { argv } : {}) });
  }

  worktree(acao) {
    const e = this.espaco();
    openOverlay({ mod: "worktree", kind: "dialog", width: acao === "new" ? 460 : 560, height: acao === "new" ? 280 : 480, props: { space: e.id ?? undefined, folder: e.folder ?? undefined, action: acao } });
  }

  /** Abre a sublista e pede as sessões: o único lugar que roda o script (um clique, nunca o `init`). */
  abrirSessoes(cx) {
    this.tela = "sessoes";
    this.sel = 0;
    const e = this.espaco();
    if (this.sessoes !== null) return;
    if (e.machine) { this.sessoes = { estado: "remoto" }; return; }
    if (!e.folder) { this.sessoes = { estado: "vazio", claude: [], codex: [], cortado: false }; return; }
    this.sessoes = "carregando";
    cx.spawn(async (cx) => {
      try {
        // Sem o plugin do Codex (D79), o script nem olha as sessões dele.
        const semCodex = programaInstalado("codex") ? [] : ["--sem-codex"];
        const r = await exec(await caminhoDoNode(), [`${appHome()}/${SCRIPT}`, e.folder, "--max", String(MAX_POR_PROGRAMA), ...semCodex], { timeout: 15_000 });
        this.sessoes = r?.code === 127 ? { estado: "semNode" } : r?.code === 0 ? lerSessoes(r.stdout) : { estado: "invalido" };
      } catch {
        this.sessoes = { estado: "semNode" };
      }
      cx.notify();
    });
  }

  voltar(cx) {
    this.tela = "menu";
    this.sel = 0;
    cx.notify();
  }

  /**
   * As linhas escolhíveis da tela atual, na ordem em que aparecem. `faz(cx)` recebe o `cx` de quem acionou (clique ou
   * tecla): o do render morre quando ele volta.
   */
  linhas() {
    if (this.tela === "sessoes") return this.linhasDeSessoes();
    const l = [{ id: "terminal", icone: "terminal", rotulo: "Terminal aqui", dica: "Abre um terminal novo na pasta do terminal em foco (ou do espaço)", faz: () => this.faz(() => this.novaAba(null)) }];
    const agentes = Array.isArray(this.agentes) ? this.agentes : [];
    agentes.forEach((a, i) => l.push({
      id: `agente-${a.key}`, programa: a, rotulo: a.name, tecla: i < 9 ? String(i + 1) : "",
      dica: `Inicia ${a.name} na pasta do espaço${i < 9 ? ` (${i + 1})` : ""}`, faz: () => this.faz(() => this.novaAba(a.run)),
    }));
    l.push({ id: "retomar", icone: "message", rotulo: "Retomar sessão", abre: true, dica: programaInstalado("codex") ? "Escolhe uma sessão antiga de Claude ou Codex desta pasta" : "Escolhe uma sessão antiga do Claude desta pasta", faz: (cx) => { this.abrirSessoes(cx); cx.notify(); } });
    l.push({ id: "worktree-novo", icone: "branch", rotulo: "Novo worktree…", dica: "Cria um worktree do repositório do espaço", faz: () => this.faz(() => this.worktree("new")) });
    l.push({ id: "worktree-abrir", icone: "branch", rotulo: "Abrir worktree…", dica: "Abre um worktree que já existe", faz: () => this.faz(() => this.worktree("open")) });
    l.push({ id: "novo-espaco", icone: "plus", rotulo: "Novo espaço", dica: "Cria um espaço novo (ctrl-shift-n)", faz: () => this.faz(() => novoEspaco()) });
    return l;
  }

  linhasDeSessoes() {
    const l = [{ id: "voltar", icone: "chevron-left", rotulo: "Voltar", dica: "Volta ao menu (Esc)", faz: (cx) => this.voltar(cx) }];
    const s = this.sessoes;
    if (!s || s === "carregando" || !Array.isArray(s.claude)) return l;
    const agora = Date.now();
    for (const p of PROGRAMAS) {
      for (const x of s[p.chave]) {
        const argv = argvDeRetomada(p.chave, x.id);
        if (!argv) continue;
        l.push({
          id: `sessao-${p.chave}-${x.id}`, programaChave: p.chave, rotulo: tituloCurto(x.titulo), meta: idade(x.quando, agora),
          dica: `Retoma esta sessão do ${p.nome} (${p.chave === "claude" ? "claude --resume" : "codex resume"}) numa aba nova`,
          faz: () => this.faz(() => this.novaAba(argv)),
        });
      }
    }
    return l;
  }

  tecla(e, cx) {
    if (e.modifiers?.control || e.modifiers?.platform || e.modifiers?.alt) return;
    const l = this.linhas();
    if (e.key === "escape") {
      if (this.tela === "sessoes") this.voltar(cx);
      else this.fechar();
    } else if (e.key === "down") this.sel = Math.min(l.length - 1, this.sel + 1);
    else if (e.key === "up") this.sel = Math.max(0, this.sel - 1);
    else if (e.key === "enter") l[this.sel]?.faz(cx);
    else if (this.tela === "menu" && /^[1-9]$/.test(e.key) && Array.isArray(this.agentes) && this.agentes[Number(e.key) - 1]) {
      const a = this.agentes[Number(e.key) - 1];
      this.faz(() => this.novaAba(a.run));
    } else return;
    cx.notify();
    cx.stop_propagation();
  }

  linha(t, l, i) {
    const marca = l.programa ? iconeDoPrograma(t, l.programa)
      : l.programaChave ? iconeDoPrograma(t, (Array.isArray(this.agentes) ? this.agentes.find((a) => a.key === l.programaChave) : null) ?? null)
        : svg(icone(l.icone)).size(14).flex_none().text_color(t.foreground);
    return h_flex().id(l.id).h(31).px(9).gap(10).rounded(7).items_center().flex_none().cursor_pointer()
      .when(i === this.sel, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.selected))
      .tooltip(l.dica)
      .on_click((_e, cx) => l.faz(cx))
      .child(marca)
      .child(div().flex_1().min_w(0).truncate().child(l.rotulo))
      .when(Boolean(l.meta), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(l.meta)))
      .when(Boolean(l.tecla), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(l.tecla)))
      .when(Boolean(l.abre), (el) => el.child(svg(icone("chevron-right")).size(11).flex_none().text_color(t.dim)));
  }

  aviso(t, texto) {
    return div().px(9).py(6).text_size(12).text_color(t.dim).child(texto);
  }

  titulo(t, texto) {
    return div().px(9).pt(8).pb(4).text_size(11).text_color(t.dim).child(texto);
  }

  render(cx) {
    const t = theme();
    const l = this.linhas();
    const corpo = this.tela === "sessoes" ? this.corpoDeSessoes(t, l) : this.corpoDoMenu(t, l);
    return v_flex().id("novo").size_full().min_h(0).p(5).bg(t.popover).text_color(t.foreground).text_size(12.8)
      .when(Boolean(this.foco), (el) => el.track_focus(this.foco))
      .on_key_down((e, cx) => this.tecla(e, cx))
      .children(corpo);
  }

  corpoDoMenu(t, l) {
    const o = [];
    const posicao = new Map(l.map((x, i) => [x.id, i]));
    const add = (id) => o.push(this.linha(t, l[posicao.get(id)], posicao.get(id)));
    add("terminal");
    o.push(this.titulo(t, "Iniciar agente"));
    if (this.agentes === null) o.push(this.aviso(t, "Verificando agentes…"));
    else if (this.agentes === "falha") o.push(this.aviso(t, "Não deu para checar os agentes instalados."));
    else if (!this.agentes.length) o.push(this.aviso(t, "Nenhum agente instalado."));
    else for (const a of this.agentes) add(`agente-${a.key}`);
    o.push(this.titulo(t, "Sessões"));
    add("retomar");
    o.push(div().h(1).mx(4).my(5).bg(t.border));
    add("worktree-novo");
    add("worktree-abrir");
    add("novo-espaco");
    return o;
  }

  corpoDeSessoes(t, l) {
    const o = [this.linha(t, l[0], 0), this.titulo(t, "Retomar sessão desta pasta")];
    const s = this.sessoes;
    if (s === "carregando" || s === null) return [...o, this.aviso(t, "Procurando sessões…")];
    if (s.estado === "semNode") return [...o, this.aviso(t, "Para listar as sessões é preciso o Node.js (18 ou mais), e ele não foi encontrado nesta máquina: instale o Node 18+ ou reinstale o jsmd-herdr.")];
    if (s.estado === "remoto") return [...o, this.aviso(t, "Retomar sessão só funciona em espaço desta máquina.")];
    if (s.estado === "invalido") return [...o, this.aviso(t, "Não consegui ler a lista de sessões.")];
    if (s.estado === "vazio") return [...o, this.aviso(t, programaInstalado("codex") ? "Nenhuma sessão de Claude ou Codex nesta pasta." : "Nenhuma sessão do Claude nesta pasta.")];
    let i = 1;
    for (const p of PROGRAMAS) {
      if (!s[p.chave].length) continue;
      o.push(this.titulo(t, p.nome));
      for (; l[i]?.programaChave === p.chave; i++) o.push(this.linha(t, l[i], i));
    }
    if (s.cortado) o.push(this.aviso(t, `Só as ${MAX_POR_PROGRAMA} mais recentes de cada programa.`));
    return o;
  }
}
