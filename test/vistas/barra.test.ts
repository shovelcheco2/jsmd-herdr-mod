import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { achar, apertar, clicar, clicarDireito, entrar, estilo, passar, sair, soltar, texto, todos } from "../calco/gpui-kit.js";
import { contagem, fx, zerar } from "../calco/herdr.js";
import { zerarLimites } from "../../mod/jsmd-herdr/lib/limites-do-mod.js";
import { leitorDasContas } from "../../mod/jsmd-herdr/lib/contas-do-mod.js";
import { catalogo } from "../../mod/jsmd-herdr/lib/contas/config.js";
import { montar } from "../calco/montar.ts";
import { chaveDaPasta, chaveDoEspaco } from "../../mod/jsmd-herdr/lib/pastas.js";
import { icone } from "../../mod/jsmd-herdr/vistas/ui.js";
import { aba, espaco } from "./cena.ts";

const T0 = 1_000_000_000;
const pasta = (id: string, nome: string, extra = {}) => ({ id, nome, cor: "ansi4", dobrada: false, regras: [], ...extra });
const estadoPastas = (pastas: any[], atribuicoes = {}) => ({ v: 1, pastas, atribuicoes, migrados: [] });
const chave = (s: any) => chaveDoEspaco(s);
const pastasAgora = () => fx.compartilhado["jsmd-herdr.pastas"];
const programa = (name = "Claude Code", key = "claude") => ({ key, name, icon: null, tint: false, tile: null, color: null, shell: false, agent: true });
const agente = (address: string, space: string, extra = {}) => ({
  address, pane: `p-${address}`, space, space_name: space, tab: "t1", tab_index: 1, tab_name: "servidor", status: "idle", app: null,
  program: programa(), title: "", pane_name: null, seq: 1, pinned: false, focused: false, ...extra,
});
const fila = (itens: any[]) => (fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens, vistos: [] });

// api e site em "Web", cli em "Ferramentas", solto fora de pasta; outra é de outra máquina, em "Web" por arrasto.
function cenaDePastas() {
  fx.espacos = [
    espaco("s1", "api", { index: 1, folder: "/w/api", active: true, branch: "main", status: "working", tabs: [aba("t1", "servidor", { active: true }), aba("t9", "2", { named: false })] }),
    espaco("s2", "site", { index: 2, folder: "/w/site" }),
    espaco("s3", "cli", { index: 3, folder: "/f/cli" }),
    espaco("s4", "solto", { index: 4, folder: "/z/solto" }),
    espaco("s5", "outra", { index: 5, folder: "/w/outra", machine: "m2" }),
  ];
  fx.compartilhado["jsmd-herdr.pastas"] = estadoPastas(
    [pasta("p-web", "Web", { regras: [{ tipo: "caminho", caminho: "/w", maquina: null }] }), pasta("p-ferr", "Ferramentas", { cor: "ansi2", regras: [{ tipo: "caminho", caminho: "/f", maquina: null }] })],
    { [chave({ id: "s5", machine: "m2" })]: "p-web" },
  );
}

const montada = () => montar(JsmdHerdr, { props: { view: "barra" } });
const ids = (a: any, prefixo: string) => todos(a).map((e: any) => e.elId).filter((id: any) => typeof id === "string" && id.startsWith(prefixo));
const filhosComId = (el: any) => el.filhos.filter((f: any) => typeof f === "object" && f.elId).map((f: any) => f.elId);
const temBorda = (a: any, id: string) => achar(a, id).estilos.some(([n]: any) => n === "border_color");

beforeEach(() => {
  zerar();
  zerarLimites();
  leitorDasContas.zerar();
  fx.espacos = [espaco("s1", "api", { active: true, status: "working" }), espaco("s2", "site", { index: 2, status: "done" })];
});
afterEach(() => vi.useRealTimers());

describe("cabeçalho e rodapé", () => {
  it("cabeçalho: o logo jsmd, as setas de voltar e avançar e, na ponta direita, a engrenagem (2026-12-06); sem o nome, sem + de espaço", () => {
    const m = montada();
    const a = m.render();
    expect(texto(a)).not.toContain("jsmd-herdr");
    const logo = achar(a, "logo-jsmd");
    expect(todos(logo).filter((e: any) => e.tipo === "image").map((e: any) => e.arg)).toEqual([icone("jsmd")]);
    expect(estilo(logo, "tooltip")).toMatch(/jsmd/);
    expect(() => achar(a, "novo-espaco")).toThrow();
    const cab = a.filhos[0];
    expect(cab.filhos.map((f: any) => f.elId ?? null).slice(0, 2)).toEqual(["logo-jsmd", "historico"]);
    expect(cab.filhos.at(-1).elId).toBe("configuracoes");
    expect(estilo(achar(a, "voltar"), "tooltip")).toBe("Voltar ao terminal anterior (alt-←)");
    expect(estilo(achar(a, "avancar"), "tooltip")).toBe("Avançar (alt-→)");
  });

  it("as setas pedem ao topo (jsmd-herdr.topo.voltar/avancar) e ficam apagadas sem para onde ir", () => {
    fx.terminais = ["a", "b"].map((address) => ({ address, state: "live" }));
    fx.compartilhado["jsmd-herdr.historico"] = { v: 1, lista: ["a", "b"], cursor: 0 };
    const m = montada();
    let a = m.render();
    expect(estilo(achar(a, "voltar"), "opacity")).toBeUndefined();
    expect(estilo(achar(a, "avancar"), "opacity")).toBe(0.35);
    clicar(a, "avancar", m.cx);
    expect(fx.chamadas.run).toEqual([]);
    clicar(a, "voltar", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "jsmd-herdr.topo.voltar", args: undefined }]);
    fx.compartilhado["jsmd-herdr.historico"] = { v: 1, lista: ["a", "b"], cursor: 1 };
    a = m.render();
    expect(estilo(achar(a, "voltar"), "opacity")).toBe(0.35);
    clicar(a, "avancar", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "jsmd-herdr.topo.avancar", args: undefined });
  });

  it("o + ao lado de Todas as pastas abre o menu Criar: Nova pasta ou Novo espaço", () => {
    const m = montada();
    const a = m.render();
    expect(estilo(achar(a, "criar"), "tooltip")).toBe("Criar: nova pasta ou novo espaço");
    expect(() => achar(a, "nova-pasta")).toThrow();
    clicar(a, "criar", m.cx);
    expect(fx.overlays).toEqual([{ mod: "jsmd-herdr", kind: "popup", width: 220, height: 88, props: { view: "pasta", modo: "criar" } }]);
  });

  it("o menu Criar: Nova pasta abre o diálogo da pasta; Novo espaço cria na pasta do espaço à frente, sem perguntar", async () => {
    cenaDePastas();
    fx.pastaEscolhida = "/escolhida"; // se o seletor de pasta fosse aberto, viria isto
    const menu = () => montar(JsmdHerdr, { props: { view: "pasta", modo: "criar", overlay: "ov-1" } });
    let m = menu();
    let a = m.render();
    expect(texto(achar(a, "criar-pasta"))).toBe("Nova pasta");
    expect(estilo(achar(a, "criar-espaco"), "tooltip")).toBe("Novo espaço aqui (ctrl-shift-n)");
    clicar(a, "criar-pasta", m.cx);
    expect(fx.fechados).toEqual(["ov-1"]);
    expect(fx.overlays.at(-1)).toEqual({ mod: "jsmd-herdr", kind: "dialog", width: 420, height: 480, props: { view: "pasta", pasta: null } });
    m = menu();
    a = m.render();
    clicar(a, "criar-espaco", m.cx);
    await m.assentar();
    expect(fx.chamadas.run).toEqual([{ nome: "space.new", args: { folder: "/w" } }]);
  });

  it("todo elemento clicável tem dica, com tudo à mostra", () => {
    cenaDePastas();
    fx.agentes = [agente("a1", "s1", { status: "working" }), agente("a2", "s2"), agente("a3", "s4")];
    fila([{ terminal: "a1", espaco: "s1", tipo: "bloqueio", desde: T0 }, { terminal: "a3", espaco: "s4", tipo: "pronto", desde: T0 }]);
    fx.compartilhado["jsmd-herdr.repos"] = { v: 1, repos: { "r-a": { nome: "velho", comum: "/a/.git", maquina: null, raiz: "x" } }, pastas: {}, sugestoes: { "/b/.git": "r-a" } };
    const m = montada();
    let a = m.render();
    clicar(a, "escolher-escopo", m.cx);
    entrar(m.render(), "agente-a2", m.cx);
    a = m.render();
    expect(ids(a, "fechar-")).toEqual(["fechar-a2"]);
    expect(ids(a, "escopo-")).toHaveLength(3);
    const clicaveis = todos(a).filter((e: any) => e.tratadores.on_click);
    expect(clicaveis.length).toBeGreaterThan(20);
    const semDica = clicaveis.filter((e: any) => !(typeof estilo(e, "tooltip") === "string" && estilo(e, "tooltip").length > 0)).map((e: any) => e.elId);
    expect(semDica).toEqual([]);
    // dobrada, o chevron e o cabeçalho trocam a dica
    clicar(a, "dobrar-p-web", m.cx);
    const b = m.render();
    expect(estilo(achar(b, "dobrar-p-web"), "tooltip")).toBe("Expandir");
    expect(todos(b).filter((e: any) => e.tratadores.on_click && !estilo(e, "tooltip"))).toEqual([]);
  });
});

describe("Notificações", () => {
  it("linha e notificação mostram o nome inteiro, cortado só pela largura (truncate), e o nome com o programa na dica", () => {
    cenaDePastas();
    const nome = "[JSMD-42] integração 🔧 das sessões";
    fx.agentes = [agente("t7", "s1", { title: "[ ! ] " + nome, tab: "t9", status: "blocked" })];
    fila([{ terminal: "t7", espaco: "s1", tipo: "bloqueio", desde: T0 }]);
    const a = montada().render();
    const rotulo = nome;
    const rotuloAgente = achar(a, "agente-t7");
    expect(estilo(rotuloAgente, "tooltip")).toBe(nome + " (Claude Code) — ir para o agente (arraste para reordenar ou para levá-lo a outro espaço)");
    const rotuloNotif = achar(a, "precisa-t7");
    expect(estilo(rotuloNotif, "tooltip")).toBe(nome + " (Claude Code) — espera você: ir para o agente");
    for (const linha of [rotuloAgente, rotuloNotif]) {
      const el = todos(linha).find((e: any) => e.filhos.includes(rotulo));
      expect(estilo(el, "min_w")).toBe(0);
      expect(el.estilos).toContainEqual(["truncate"]);
    }
  });

  it("só aparece com item; fundo de alerta, título com a contagem, e cada item com ícone, nome, palavra, origem e idade", () => {
    cenaDePastas();
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} }; // Todas: a fila inteira (com pasta em foco, só a dela: D73)
    fx.agentes = [agente("a1", "s1", { status: "blocked" }), agente("a2", "s2", { program: programa("Codex", "codex"), tab: "t0" }), agente("a3", "s4", { pane_name: "revisor" })];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0 + 5 * 60_000);
    const m = montada();
    expect(ids(m.render(), "notificacoes")).toEqual([]);
    fila([
      { terminal: "a3", espaco: "s4", tipo: "pronto", desde: T0 },
      { terminal: "a2", espaco: "s2", tipo: "erro", desde: T0 + 60_000 },
      { terminal: "a1", espaco: "s1", tipo: "bloqueio", desde: T0 + 120_000 },
    ]);
    const a = m.render();
    const bloco = achar(a, "notificacoes");
    expect(ids(a, "lista")).toEqual(["lista"]);
    expect(ids(achar(a, "lista"), "notificacoes")).toEqual([]);
    expect(achar(a, "notificacoes-lista")).toBeTruthy();
    expect(achar(a, "notificacoes-cabecalho")).toBeTruthy();
    expect(texto(achar(a, "notificacoes-cabecalho"))).toMatch(/^NOTIFICAÇÕES/);
    expect(estilo(achar(a, "notificacoes-cabecalho"), "bg")).toBe(fx.tema.raised);
    expect(() => achar(a, "notif-cont-erro")).not.toThrow();
    expect(() => achar(a, "notif-cont-espera")).not.toThrow();
    expect(() => achar(a, "notif-cont-pronto")).not.toThrow();
    expect(estilo(bloco, "max_h")).toBe("40%");
    expect(ids(a, "precisa-").filter((i: string) => !i.includes("lista"))).toEqual(["precisa-a2", "precisa-a1", "precisa-a3"]);
    expect(texto(achar(a, "precisa-a2"))).toBe("Codex erro site · Web 4 min");
    expect(texto(achar(a, "precisa-a1"))).toBe("servidor espera você api · Web 3 min");
    expect(texto(achar(a, "precisa-a3"))).toBe("revisor finalizado solto 5 min");
    expect(estilo(achar(a, "palavra-a1"), "text_color")).toBe(fx.tema.ansi3);
    expect(estilo(achar(a, "palavra-a2"), "text_color")).toBe(fx.tema.ansi1);
    expect(estilo(achar(a, "palavra-a3"), "text_color")).toBe(fx.tema.ansi4);
    // o estado é uma badge (2026-12-06): pílula com o fundo na cor dele, translúcido
    expect(estilo(achar(a, "palavra-a1"), "bg")).toBe(`${fx.tema.ansi3}26`);
    expect(estilo(achar(a, "palavra-a1"), "rounded")).toBe(9);
    // os contadores do cabeçalho também: pílula translúcida, o ponto e o número na cor do estado
    const cont = achar(a, "notif-cont-espera");
    expect(estilo(cont, "bg")).toBe(`${fx.tema.ansi3}26`);
    expect(estilo(cont, "text_color")).toBe(fx.tema.ansi3);
    expect(texto(cont)).toBe("1");
    expect(estilo(cont, "tooltip")).toBe("1 agente esperando você");
    expect(achar(a, "precisa-a1").filhos[0].filhos[0].tipo).toBe("svg");
    expect(estilo(achar(a, "precisa-a1"), "tooltip")).toBe("servidor (Claude Code) — espera você: ir para o agente");
    clicar(a, "precisa-a1", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "agent.focus", args: { terminal: "a1" } });
  });

  it("a idade anda com o relógio de 1 min só à mostra; escondida não desenha nada", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    fx.agentes = [agente("t1", "s1")];
    fila([{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: T0 }]);
    // os limiares desligados: a vigia dos limites (HERDR-100) não lê nada; o custo dela é o teste abaixo
    fx.compartilhado["jsmd-herdr.contas.config"] = { avisos: { desligados: [80, 90, 95] } };
    const m = montada();
    expect(texto(m.render())).toContain("agora");
    vi.setSystemTime(T0 + 3 * 60_000);
    await m.avancar(60_000);
    await m.avancar(60_000);
    expect(texto(m.ultimo())).toContain("3 min");
    m.esconder();
    const antes = m.renders();
    vi.setSystemTime(T0 + 13 * 60_000);
    await m.avancar(10 * 60_000);
    expect(m.renders()).toBe(antes);
    expect(m.cx.timers.filter((t: any) => t.tipo === "every").map((t: any) => t.ms)).toEqual([60_000, 300_000]);
    m.mostrar();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("13 min");
    expect(contagem("exec")).toBe(0);
  });

  it("vigia dos limites: só o Claude à mostra e os limiares no padrão, 10 min escondida dão 2 leituras do /usage", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    fx.compartilhado["jsmd-herdr.contas.config"] = { itens: Object.fromEntries(catalogo().filter((p) => p.id !== "claude").map((p) => [p.id, { visivel: false }])) };
    const m = montada();
    m.render();
    m.esconder();
    for (let i = 1; i <= 2; i++) {
      vi.setSystemTime(T0 + i * 300_000);
      await m.avancar(300_000);
    }
    const argv = fx.chamadas.exec.map((c: any) => c.args.slice(5));
    expect(argv).toHaveLength(2);
    for (const a of argv) expect([a[0], a[1], a.at(-1)]).toEqual(["claude", "-p", "/usage"]);
  });
});

describe("escopo", () => {
  it("Mostrando: Todas as pastas; a lista abre com Todas e cada pasta, com o que espera nela; escolher troca e fecha", () => {
    cenaDePastas();
    fila([
      { terminal: "a1", espaco: "s1", tipo: "bloqueio", desde: T0 },
      { terminal: "a2", espaco: "s2", tipo: "pronto", desde: T0 },
      { terminal: "a3", espaco: "s4", tipo: "erro", desde: T0 },
    ]);
    const m = montada();
    const a = m.render();
    expect(texto(a)).toContain("Todas as pastas");
    expect(estilo(achar(a, "escolher-escopo"), "tooltip")).toBe("Mostrando esta pasta: escolher outra (ctrl-alt-s)");
    expect(ids(a, "escopo-")).toEqual([]);
    clicar(a, "escolher-escopo", m.cx);
    const b = m.render();
    expect(ids(b, "escopo-")).toEqual(["escopo-todas", "escopo-p-web", "escopo-p-ferr"]);
    expect(texto(achar(b, "escopo-todas"))).toBe("Todas as pastas 3");
    expect(texto(achar(b, "escopo-p-web"))).toBe("Web 2");
    expect(texto(achar(b, "escopo-p-ferr"))).toBe("Ferramentas");
    expect(estilo(achar(b, "escopo-p-web").filhos[0], "bg")).toBe(fx.tema.ansi4); // o bloco da pasta
    clicar(b, "escopo-p-ferr", m.cx);
    expect(fx.compartilhado["jsmd-herdr.escopo"].escopo).toBe("p-ferr");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.select", args: { id: "s3" } });
    const c = m.render();
    expect(ids(c, "escopo-")).toEqual([]);
    expect(texto(achar(c, "escolher-escopo"))).toBe("Ferramentas");
    clicar(c, "escolher-escopo", m.cx);
    clicar(m.render(), "escopo-todas", m.cx);
    expect(fx.compartilhado["jsmd-herdr.escopo"].escopo).toBeNull();
  });

  it("com uma pasta em foco, só o grupo dela, sem Fora de pasta", () => {
    cenaDePastas();
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-ferr", ultimo: {} };
    const a = montada().render();
    expect(ids(a, "pasta-")).toEqual(["pasta-p-ferr"]);
    expect(ids(a, "espaco-")).toEqual(["espaco-s3"]);
  });
});

describe("pastas", () => {
  it("agrupa na ordem, Fora de pasta por último e neutro", () => {
    cenaDePastas();
    const a = montada().render();
    expect(ids(a, "pasta-")).toEqual(["pasta-p-web", "pasta-p-ferr", "pasta-fora"]);
    expect(ids(a, "espaco-")).toEqual(["espaco-s1", "espaco-s2", "espaco-s5", "espaco-s3", "espaco-s4"]);
    const fora = achar(a, "pasta-fora");
    expect(texto(fora)).toBe("1 Fora de pasta"); // a contagem é o selo antes do nome
    expect(fora.tratadores.on_click).toBeUndefined();
    expect(estilo(fora.filhos[0], "bg")).toBe(fx.tema.raised);
  });

  it("cabeçalho: bloco colorido com o ícone de pasta, a contagem como selo antes do nome, ⋯, + e o chevron por último", () => {
    cenaDePastas();
    const a = montada().render();
    const cab = achar(a, "pasta-p-web");
    const bloco = cab.filhos[0];
    expect(estilo(bloco, "size")).toBe(18);
    expect(estilo(bloco, "bg")).toBe(fx.tema.ansi4);
    expect(bloco.filhos[0].arg).toBe(icone("folder"));
    expect(cab.filhos[1].elId).toBe("contagem-p-web");
    expect(estilo(cab.filhos[1], "rounded")).toBe(8);
    expect(estilo(cab.filhos[1], "bg")).toBe(fx.tema.raised);
    expect(estilo(cab.filhos[1], "tooltip")).toBe("3 espaços nesta pasta");
    expect(estilo(cab.filhos[2], "text_size")).toBe(13);
    expect(estilo(cab.filhos[2], "font_weight")).toBe(600);
    expect(filhosComId(cab)).toEqual(["contagem-p-web", "menu-p-web", "mais-p-web", "dobrar-p-web"]);
    expect(cab.filhos.at(-1).elId).toBe("dobrar-p-web");
    expect(texto(achar(a, "contagem-p-web"))).toBe("3");
    expect(estilo(achar(a, "mais-p-web"), "tooltip")).toBe("Novo espaço nesta pasta");
    expect(estilo(achar(a, "menu-p-web"), "tooltip")).toBe("Editar a pasta");
    expect(estilo(achar(a, "dobrar-p-web"), "tooltip")).toBe("Recolher");
  });

  it("o + da pasta com regra de caminho abre o zenity na pasta da regra; sem zenity, o seletor do herdr", async () => {
    cenaDePastas();
    fx.pastaEscolhida = "/do-herdr";
    fx.responder = (cmd: string) => (cmd === "zenity" ? { code: 0, stdout: "/f/unveil\n", stderr: "" } : { code: 0, stdout: "", stderr: "" });
    const m = montada();
    const a = m.render();
    clicar(a, "mais-p-ferr", m.cx);
    await m.assentar();
    expect(fx.chamadas.exec.at(-1)).toMatchObject({ comando: "zenity", args: ["--file-selection", "--directory", "--title=Criar espaço", "--filename=/f/"] });
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.new", args: { folder: "/f/unveil" } });
    fx.responder = (cmd: string) => (cmd === "zenity" ? { code: 1, stdout: "", stderr: "" } : { code: 0, stdout: "", stderr: "" });
    const n = fx.chamadas.run.length;
    clicar(a, "mais-p-ferr", m.cx);
    await m.assentar();
    expect(fx.chamadas.run.length).toBe(n);
    fx.responder = (cmd: string) => { if (cmd === "zenity") throw new Error("não instalado"); return { code: 0, stdout: "", stderr: "" }; };
    clicar(a, "mais-p-ferr", m.cx);
    await m.assentar();
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.new", args: { folder: "/do-herdr" } });
  });

  it("o + da pasta sem regra de caminho abre o seletor do herdr; cancelar não cria nada", async () => {
    cenaDePastas();
    fx.compartilhado["jsmd-herdr.pastas"].pastas.push(pasta("p-vazia", "Vazia"));
    fx.pastaEscolhida = null;
    const m = montada();
    const a = m.render();
    clicar(a, "mais-p-vazia", m.cx);
    await m.assentar();
    expect(fx.chamadas.run ?? []).toEqual([]);
    fx.pastaEscolhida = "/escolhida";
    clicar(a, "mais-p-vazia", m.cx);
    await m.assentar();
    expect(fx.chamadas.run).toEqual([{ nome: "space.new", args: { folder: "/escolhida" } }]);
  });

  it("o ⋯ e o botão direito no cabeçalho abrem o diálogo da pasta", () => {
    cenaDePastas();
    const m = montada();
    const a = m.render();
    clicar(a, "menu-p-ferr", m.cx);
    clicarDireito(a, "pasta-p-ferr", m.cx);
    const dialogo = { mod: "jsmd-herdr", kind: "dialog", width: 420, height: 480, props: { view: "pasta", pasta: "p-ferr" } };
    expect(fx.overlays).toEqual([dialogo, dialogo]);
  });

  it("dobrar (chevron ou cabeçalho) grava e esconde os espaços; dobrada mostra a marca mais urgente e o selo", () => {
    cenaDePastas();
    fx.agentes = [agente("a1", "s1", { status: "working" }), agente("a2", "s2")];
    const m = montada();
    clicar(m.render(), "dobrar-p-web", m.cx);
    expect(pastasAgora().pastas[0].dobrada).toBe(true);
    let b = m.render();
    expect(ids(b, "espaco-")).toEqual(["espaco-s3", "espaco-s4"]);
    expect(achar(b, "urgente-p-web").filhos[0].tipo).toBe("svg"); // trabalhando: gira
    expect(achar(b, "pasta-p-web").filhos.at(-1).elId).toBe("dobrar-p-web");
    fila([{ terminal: "a2", espaco: "s2", tipo: "pronto", desde: 1 }]);
    b = m.render();
    expect(estilo(achar(b, "urgente-p-web").filhos[0], "bg")).toBe(fx.tema.done);
    fila([{ terminal: "a2", espaco: "s2", tipo: "pronto", desde: 1 }, { terminal: "a1", espaco: "s1", tipo: "bloqueio", desde: 1 }]);
    b = m.render();
    expect(estilo(achar(b, "urgente-p-web").filhos[0], "bg")).toBe(fx.tema.blocked);
    expect(texto(achar(b, "pasta-p-web"))).toBe("3 Web 2 ⋯");
    expect(ids(b, "urgente-")).toEqual(["urgente-p-web"]); // aberta, a pasta não repete a marca dos espaços
    clicar(b, "pasta-p-web", m.cx); // o cabeçalho também dobra
    expect(pastasAgora().pastas[0].dobrada).toBe(false);
  });
});

describe("espaços e agentes", () => {
  it("espaço: monograma na cor da pasta (neutro fora), nome, branch só quando há, ativo destacado, dica com a pasta", () => {
    cenaDePastas();
    const m = montada();
    const a = m.render();
    const s1 = achar(a, "espaco-s1");
    expect(estilo(s1.filhos[0], "bg")).toBe(fx.tema.ansi4);
    expect(estilo(achar(a, "espaco-s3").filhos[0], "bg")).toBe(fx.tema.ansi2);
    expect(estilo(achar(a, "espaco-s4").filhos[0], "bg")).toBe(fx.tema.raised);
    expect(texto(s1)).toBe("A api main");
    expect(texto(achar(a, "espaco-s2"))).toBe("S site");
    expect(estilo(s1, "bg")).toBe(fx.tema.selected);
    expect(estilo(achar(a, "espaco-s2"), "bg")).toBe(fx.tema.chrome);
    expect(estilo(s1, "text_size")).toBe(13);
    expect(estilo(s1, "tooltip")).toBe("Web · /w/api — arraste para reordenar ou mover de pasta");
    expect(estilo(achar(a, "espaco-s5"), "tooltip")).toBe("Web · /w/outra (em m2) — arraste para reordenar ou mover de pasta");
    clicar(a, "espaco-s2", m.cx);
    clicarDireito(a, "espaco-s2", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "space.select", args: { id: "s2" } }]);
    expect(fx.overlays).toEqual([{
      mod: "jsmd-herdr", kind: "popup", width: 260, height: 420,
      props: { view: "pasta", modo: "espaco", espaco: { id: "s2", name: "site", folder: "/w/site", machine: null }, dobrado: false, podeDobrar: false },
    }]);
  });

  it("cada agente fica sob o seu espaço, com ícone, nome (painel, aba nomeada ou programa) e a marca do estado nosso", () => {
    cenaDePastas();
    fx.agentes = [
      agente("a1", "s1", { status: "working" }),
      agente("a2", "s1", { tab: "t9", tab_name: "2", status: "blocked" }),
      agente("a3", "s1", { pane_name: "revisor", status: "done" }),
      agente("a4", "s3", { status: "idle" }),
    ];
    fila([{ terminal: "a2", espaco: "s1", tipo: "bloqueio", desde: 1 }, { terminal: "a3", espaco: "s1", tipo: "pronto", desde: 1 }]);
    const a = montada().render();
    const ordem = todos(a).map((e: any) => e.elId).filter((id: any) => /^(espaco|agente)-/.test(id ?? ""));
    expect(ordem).toEqual(["espaco-s1", "agente-a1", "agente-a2", "agente-a3", "espaco-s2", "espaco-s5", "espaco-s3", "agente-a4", "espaco-s4"]);
    expect(texto(achar(a, "agente-a1"))).toBe("servidor");
    expect(texto(achar(a, "agente-a2"))).toBe("Claude Code"); // a aba sem nome não vira "2"
    expect(texto(achar(a, "agente-a3"))).toBe("revisor");
    const marca = (id: string) => achar(a, `estado-${id}`).filhos[0];
    expect(marca("a1").tipo).toBe("svg");
    expect(estilo(marca("a2"), "bg")).toBe(fx.tema.blocked);
    expect(estilo(marca("a3"), "bg")).toBe(fx.tema.done);
    expect(estilo(marca("a4"), "border_color")).toBe(fx.tema.dim);
    const linha = achar(a, "agente-a1");
    expect(estilo(linha, "text_size")).toBe(12);
    expect(estilo(linha, "pl")).toBe(18 + 28);
    expect(estilo(achar(a, "agente-a4"), "pl")).toBe(18 + 28);
    expect(linha.filhos[0].tipo).toBe("svg");
  });

  it("o clique no agente o foca", () => {
    fx.agentes = [agente("a1", "s1")];
    const m = montada();
    clicar(m.render(), "agente-a1", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "agent.focus", args: { terminal: "a1" } }]);
  });

  it("o × só aparece com o ponteiro em cima; parado fecha direto", () => {
    fx.agentes = [agente("a1", "s1"), agente("a2", "s2")];
    const m = montada();
    expect(ids(m.render(), "fechar-")).toEqual([]);
    const antes = m.cx.pendentes;
    entrar(m.ultimo(), "agente-a1", m.cx);
    entrar(m.ultimo(), "agente-a1", m.cx); // de novo: nada muda, nada a desenhar
    expect(m.cx.pendentes).toBe(antes + 1);
    const a = m.render();
    expect(ids(a, "fechar-")).toEqual(["fechar-a1"]);
    expect(estilo(achar(a, "fechar-a1"), "tooltip")).toBe("Fechar o terminal");
    clicar(a, "fechar-a1", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "terminal.kill", args: { terminal: "a1" } }]);
    expect(fx.overlays).toEqual([]);
    sair(a, "agente-a1", m.cx);
    expect(ids(m.render(), "fechar-")).toEqual([]);
  });

  it("trabalhando ou esperando você, fechar pede confirmação", () => {
    fx.agentes = [agente("a1", "s1", { status: "working" }), agente("a2", "s1", { status: "blocked", pane_name: "revisor" }), agente("a3", "s1", { status: "done" })];
    fila([{ terminal: "a2", espaco: "s1", tipo: "bloqueio", desde: 1 }, { terminal: "a3", espaco: "s1", tipo: "pronto", desde: 1 }]);
    const m = montada();
    for (const id of ["a1", "a2", "a3"]) {
      entrar(m.render(), `agente-${id}`, m.cx);
      clicar(m.render(), `fechar-${id}`, m.cx);
    }
    const confirmar = (terminal: string, texto: string) => ({ mod: "jsmd-herdr", kind: "dialog", width: 380, height: 160, props: { view: "confirmar", acao: "terminal.kill", args: { terminal }, texto } });
    expect(fx.overlays).toEqual([
      confirmar("a1", "Claude Code ainda está trabalhando. Fechar mesmo assim?"),
      confirmar("a2", "revisor está esperando você. Fechar mesmo assim?"),
    ]);
    expect(fx.chamadas.run).toEqual([{ nome: "terminal.kill", args: { terminal: "a3" } }]); // pronto não é ocupado
  });
});

describe("worktrees", () => {
  // Web tem regra por repositório: a cena lê o repositório das pastas no cache (sem git novo).
  function comRepo(cache = true) {
    cenaDePastas();
    fx.espacos.push(
      espaco("s6", "api-wt", { index: 6, folder: "/w/api-wt", branch: "fix" }),
      espaco("s7", "api-wt2", { index: 7, folder: "/w/api-wt2" }),
    );
    fx.compartilhado["jsmd-herdr.pastas"].pastas[0].regras.push({ tipo: "repo", repo: "r-api" });
    const topo = (t: string) => ({ comum: "/w/api/.git", topo: t });
    fx.compartilhado["jsmd-herdr.repos"] = {
      v: 1, repos: { "r-api": { nome: "api", comum: "/w/api/.git", maquina: null, raiz: "x" } }, sugestoes: {},
      pastas: cache ? { [chaveDaPasta(null, "/w/api")]: topo("/w/api"), [chaveDaPasta(null, "/w/api-wt")]: topo("/w/api-wt"), [chaveDaPasta(null, "/w/api-wt2")]: topo("/w/api-wt2") } : {},
    };
  }

  it("ficam sob o espaço principal do repositório, com ├─ e └─", () => {
    comRepo();
    fx.agentes = [agente("a6", "s6")];
    const a = montada().render();
    const ordem = todos(a).map((e: any) => e.elId).filter((id: any) => /^(espaco|agente)-/.test(id ?? ""));
    expect(ordem).toEqual(["espaco-s1", "espaco-s6", "agente-a6", "espaco-s7", "espaco-s2", "espaco-s5", "espaco-s3", "espaco-s4"]);
    expect(texto(achar(a, "espaco-s6"))).toBe("├─ A api-wt fix");
    expect(texto(achar(a, "espaco-s7"))).toBe("└─ A api-wt2");
    expect(estilo(achar(a, "agente-a6"), "pl")).toBe(18 + 22 + 28);
    expect(contagem("exec")).toBe(0);
  });

  it("sem o repositório no cache, ficam soltos na ordem", () => {
    comRepo(false);
    const a = montada().render();
    expect(ids(a, "espaco-")).toEqual(["espaco-s1", "espaco-s2", "espaco-s5", "espaco-s6", "espaco-s7", "espaco-s3", "espaco-s4"]);
    expect(texto(achar(a, "espaco-s6"))).toBe("A api-wt fix");
  });
});

describe("arrasto", () => {
  const p0 = { position: { x: 10, y: 10 } };
  const p1 = { position: { x: 50, y: 10 } };
  const arrastar = (m: any, de: string, para: string) => {
    const a = m.render();
    apertar(a, de, m.cx, "left", p0);
    passar(a, para, m.cx, p1);
    const b = m.render();
    soltar(b, para, m.cx, p1);
    return b;
  };

  it("espaço sobre cabeçalho de pasta atribui, e o alvo fica realçado durante o arrasto", () => {
    cenaDePastas();
    const m = montada();
    const a = m.render();
    apertar(a, "espaco-s4", m.cx, "left", p0);
    const antes = m.cx.pendentes;
    passar(a, "pasta-p-ferr", m.cx, p1);
    expect(m.cx.pendentes).toBe(antes + 1);
    passar(a, "pasta-p-ferr", m.cx, p1); // mesmo alvo: não pede desenho de novo
    expect(m.cx.pendentes).toBe(antes + 1);
    const durante = m.render();
    expect(temBorda(durante, "pasta-p-ferr")).toBe(true);
    expect(temBorda(durante, "pasta-p-web")).toBe(false);
    expect(estilo(achar(durante, "espaco-s4"), "opacity")).toBe(0.5);
    soltar(durante, "pasta-p-ferr", m.cx, p1);
    expect(pastasAgora().atribuicoes[chave({ id: "s4", machine: null })]).toBe("p-ferr");
  });

  it("espaço sobre espaço do mesmo grupo: linha accent de 2 px do lado onde cai, e move pelo índice do alvo", () => {
    cenaDePastas();
    const m = montada();
    const a = m.render();
    apertar(a, "espaco-s1", m.cx, "left", p0);
    passar(a, "espaco-s2", m.cx, p1);
    const b = m.render();
    const linha = achar(b, "queda-espaco-s2");
    expect([estilo(linha, "h"), estilo(linha, "bg"), estilo(linha, "bottom")]).toEqual([2, fx.tema.accent, 0]);
    soltar(b, "espaco-s2", m.cx, p1);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.move", args: { id: "s1", index: 2 } });
    expect(pastasAgora().atribuicoes[chave({ id: "s1", machine: null })]).toBeUndefined();
    // subindo, a linha fica em cima
    const c = m.render();
    apertar(c, "espaco-s2", m.cx, "left", p0);
    passar(c, "espaco-s1", m.cx, p1);
    expect(estilo(achar(m.render(), "queda-espaco-s1"), "top")).toBe(0);
  });

  it("espaço sobre espaço de outro grupo realça a pasta que o recebe e vai para ela", () => {
    cenaDePastas();
    const m = montada();
    const a = m.render();
    apertar(a, "espaco-s4", m.cx, "left", p0);
    passar(a, "espaco-s3", m.cx, p1);
    const b = m.render();
    expect(temBorda(b, "pasta-p-ferr")).toBe(true);
    expect(ids(b, "queda-")).toEqual([]);
    soltar(b, "espaco-s3", m.cx, p1);
    expect(pastasAgora().atribuicoes[chave({ id: "s4", machine: null })]).toBe("p-ferr");
    cenaDePastas();
    arrastar(montada(), "espaco-s3", "espaco-s4");
    expect(pastasAgora().atribuicoes[chave({ id: "s3", machine: null })]).toBeNull();
  });

  it("passar pelos agentes de um espaço vale como passar pelo espaço", () => {
    cenaDePastas();
    fx.agentes = [agente("a2", "s2")];
    const m = montada();
    const a = m.render();
    apertar(a, "espaco-s1", m.cx, "left", p0);
    passar(a, "agente-a2", m.cx, p1);
    soltar(m.render(), "agente-a2", m.cx, p1);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.move", args: { id: "s1", index: 2 } });
  });

  it("HERDR-115: agente sobre outro espaço (ou sobre um agente dele) muda o chat para lá, com o espaço realçado; o foco fica", async () => {
    cenaDePastas();
    const hcs: string[][] = [];
    fx.responder = (cmd: string, args: string[]) => {
      if (cmd === "hc") hcs.push(args);
      return { code: 0, stdout: "{}", stderr: "" };
    };
    fx.agentes = [agente("a1", "s1"), agente("a2", "s2", { tab_name: null })];
    fx.terminais = [{ address: "a1", name: "api-claude", state: "live" }, { address: "a2", name: "site-claude", state: "live" }];
    fx.paineis = [{ id: "p-a1", terminal: "a1", tab: "t1" }, { id: "p-a2", terminal: "a2", tab: "tx" }];
    const m = montada();
    const a = m.render();
    apertar(a, "agente-a1", m.cx, "left", p0);
    passar(a, "espaco-s2", m.cx, p1);
    const b = m.render();
    expect(temBorda(b, "espaco-s2")).toBe(true);
    expect(ids(b, "queda-")).toEqual([]);
    soltar(b, "espaco-s2", m.cx, p1);
    await m.assentar();
    // com painel: sai de lá (park) e ganha os rótulos de s2
    expect(fx.chamadas.run.filter((r: any) => r.nome === "terminal.park")).toEqual([{ nome: "terminal.park", args: { terminal: "a1" } }]);
    expect(hcs).toEqual([["label", "a1", "herdr.space=s2", expect.stringMatching(/^herdr\.tab=tbjh/)]]);
    // a aba nova leva o nome da aba de antes ("servidor"), sem tirar o foco de onde ele está
    const idDaAba = hcs[0][3].slice("herdr.tab=".length);
    fx.paineis = [{ id: "p-a1b", terminal: "a1", tab: idDaAba }, { id: "p-a2", terminal: "a2", tab: "tx" }];
    m.render();
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.rename", args: { id: idDaAba, name: "servidor" } });
    // sobre um agente de outro espaço também; sem nome de aba, o do terminal
    hcs.length = 0;
    arrastar(m, "agente-a2", "agente-a1");
    await m.assentar();
    expect(hcs).toEqual([["label", "a2", "herdr.space=s1", expect.stringMatching(/^herdr\.tab=tbjh/)]]);
  });

  it("HERDR-115: agente sobre espaço de outra máquina não é alvo; o hc falhando avisa", async () => {
    cenaDePastas();
    fx.agentes = [agente("a1", "s1")];
    fx.responder = (cmd: string) => (cmd === "hc" ? { code: 3, stdout: "", stderr: "no such terminal" } : { code: 0, stdout: "", stderr: "" });
    const m = montada();
    const a = m.render();
    apertar(a, "agente-a1", m.cx, "left", p0);
    passar(a, "espaco-s5", m.cx, p1);
    expect(temBorda(m.render(), "espaco-s5")).toBe(false);
    soltar(m.render(), "espaco-s5", m.cx, p1);
    await m.assentar();
    expect(fx.chamadas.notify).toEqual([]);
    arrastar(m, "agente-a1", "espaco-s2");
    await m.assentar();
    expect(fx.chamadas.notify.at(-1)).toMatchObject({ title: "Mover para outro espaço", level: "error" });
  });

  it("a faixa Tirar da pasta só aparece enquanto se arrasta espaço de pasta, e soltar nela tira", () => {
    cenaDePastas();
    const m = montada();
    let a = m.render();
    apertar(a, "espaco-s3", m.cx, "left", p0);
    expect(ids(m.render(), "tirar-da-pasta")).toEqual([]); // só apertar ainda não é arrasto
    passar(a, "espaco-s2", m.cx, p1);
    a = m.render();
    expect(texto(achar(a, "tirar-da-pasta"))).toBe("Tirar da pasta");
    expect(achar(a, "tirar-da-pasta").estilos.some(([n]: any) => n === "border_dashed")).toBe(true);
    passar(a, "tirar-da-pasta", m.cx, p1);
    a = m.render();
    expect(estilo(achar(a, "tirar-da-pasta"), "border_color")).toBe(fx.tema.accent);
    expect(temBorda(a, "pasta-fora")).toBe(true);
    soltar(a, "tirar-da-pasta", m.cx, p1);
    expect(pastasAgora().atribuicoes[chave({ id: "s3", machine: null })]).toBeNull();
    expect(ids(m.render(), "tirar-da-pasta")).toEqual([]);
    // espaço que já está fora: sem faixa
    const b = m.render();
    apertar(b, "espaco-s4", m.cx, "left", p0);
    passar(b, "espaco-s3", m.cx, p1);
    expect(ids(m.render(), "tirar-da-pasta")).toEqual([]);
  });

  it("espaço sobre Fora de pasta atribui null (vence a regra)", () => {
    cenaDePastas();
    arrastar(montada(), "espaco-s3", "pasta-fora");
    expect(pastasAgora().atribuicoes[chave({ id: "s3", machine: null })]).toBeNull();
  });

  it("de máquina diferente no mesmo grupo não move nem realça", () => {
    cenaDePastas();
    const m = montada();
    const a = m.render();
    apertar(a, "espaco-s1", m.cx, "left", p0);
    passar(a, "espaco-s5", m.cx, p1);
    const b = m.render();
    expect(ids(b, "queda-")).toEqual([]);
    soltar(b, "espaco-s5", m.cx, p1);
    expect(fx.chamadas.run).toEqual([]);
  });

  it("cabeçalho sobre cabeçalho reordena as pastas, com a linha; sobre Fora de pasta não faz nada", () => {
    cenaDePastas();
    const m0 = montada();
    const a0 = m0.render();
    apertar(a0, "pasta-p-web", m0.cx, "left", p0);
    passar(a0, "pasta-p-ferr", m0.cx, p1);
    expect(estilo(achar(m0.render(), "queda-pasta-p-ferr"), "bottom")).toBe(0);
    soltar(m0.render(), "pasta-p-ferr", m0.cx, p1);
    expect(pastasAgora().pastas.map((p: any) => p.id)).toEqual(["p-ferr", "p-web"]);
    cenaDePastas();
    const m = montada();
    const a = m.render();
    apertar(a, "pasta-p-web", m.cx, "left", p0);
    passar(a, "pasta-fora", m.cx, p1);
    soltar(m.render(), "pasta-fora", m.cx, p1);
    expect(pastasAgora().pastas.map((p: any) => p.id)).toEqual(["p-web", "p-ferr"]);
  });

  it("soltar no mesmo lugar é clique", () => {
    cenaDePastas();
    const m = montada();
    const a = m.render();
    apertar(a, "espaco-s2", m.cx);
    soltar(a, "espaco-s2", m.cx);
    clicar(a, "espaco-s2", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "space.select", args: { id: "s2" } }]);
  });

  it("sair da barra no meio do arrasto cancela e soltar depois não grava", () => {
    cenaDePastas();
    const m = montada();
    const a = m.render();
    apertar(a, "espaco-s4", m.cx, "left", p0);
    passar(a, "pasta-p-ferr", m.cx, p1);
    sair(m.ultimo(), "barra", m.cx);
    soltar(m.render(), "pasta-p-ferr", m.cx, p1);
    expect(pastasAgora().atribuicoes[chave({ id: "s4", machine: null })]).toBeUndefined();
  });

  it("soltar fora de qualquer alvo (na raiz) cancela", () => {
    cenaDePastas();
    const m = montada();
    const a = m.render();
    apertar(a, "espaco-s4", m.cx, "left", p0);
    passar(a, "pasta-p-ferr", m.cx, p1);
    soltar(a, "barra", m.cx, p1);
    soltar(m.render(), "pasta-p-ferr", m.cx, p1);
    expect(pastasAgora().atribuicoes[chave({ id: "s4", machine: null })]).toBeUndefined();
  });

  it("agente sobre agente no mesmo espaço grava ordem e não atravessa espaço", () => {
    cenaDePastas();
    fx.agentes = [agente("a1", "s1", { title: "um" }), agente("a2", "s1", { title: "dois" }), agente("a3", "s2", { title: "outro" })];
    const m = montada();
    arrastar(m, "agente-a1", "agente-a2");
    const ch = chave(fx.espacos[0]);
    expect(fx.compartilhado["jsmd-herdr.ordemAgentes"].porEspaco[ch]).toEqual(["a2", "a1"]);
    const a = m.render();
    apertar(a, "agente-a1", m.cx, "left", p0);
    passar(a, "agente-a3", m.cx, p1);
    soltar(m.render(), "agente-a3", m.cx, p1);
    expect(fx.compartilhado["jsmd-herdr.ordemAgentes"].porEspaco[ch]).toEqual(["a2", "a1"]);
  });
});

describe("arrasto: ordem de dois espaços na mesma pasta (HERDR-77)", () => {
  it("reordenar os agentes de um espaço não grava ordem para o outro da mesma pasta", () => {
    fx.espacos = [espaco("s1", "api", { index: 1, folder: "/x", active: true }), espaco("s2", "site", { index: 2, folder: "/x" })];
    fx.agentes = [agente("a1", "s1"), agente("a2", "s1"), agente("a3", "s2"), agente("a4", "s2")];
    const m = montada();
    const a = m.render();
    apertar(a, "agente-a1", m.cx, "left", { position: { x: 10, y: 10 } });
    passar(a, "agente-a2", m.cx, { position: { x: 50, y: 10 } });
    soltar(m.render(), "agente-a2", m.cx, { position: { x: 50, y: 10 } });
    const porEspaco = fx.compartilhado["jsmd-herdr.ordemAgentes"].porEspaco;
    expect(porEspaco[chaveDoEspaco(fx.espacos[0])]).toEqual(["a2", "a1"]);
    expect(Object.keys(porEspaco)).toEqual([chaveDoEspaco(fx.espacos[0])]);
    expect(porEspaco[chaveDoEspaco(fx.espacos[1])]).toBeUndefined();
  });
});

describe("sugestão de reassociação", () => {
  const comSugestao = () => {
    fx.compartilhado["jsmd-herdr.repos"] = { v: 1, repos: { "r-a": { nome: "velho", comum: "/a/.git", maquina: null, raiz: "x" } }, pastas: {}, sugestoes: { "/b/.git": "r-a" } };
  };

  it("tem cara de aviso, mostra o nome do repositório antigo e reassocia", () => {
    comSugestao();
    const m = montada();
    const a = m.render();
    expect(estilo(achar(a, "sugestao-r-a"), "border_color")).toBe(fx.tema.accent);
    expect(texto(a)).toContain("velho mudou de lugar?");
    clicar(a, "reassociar-r-a", m.cx);
    const r = fx.compartilhado["jsmd-herdr.repos"];
    expect(r.repos["r-a"].comum).toBe("/b/.git");
    expect(r.sugestoes).toEqual({});
    expect(texto(m.render())).not.toContain("mudou de lugar");
  });

  it("É outro vira repositório novo", () => {
    comSugestao();
    const m = montada();
    clicar(m.render(), "recusar-r-a", m.cx);
    const r = fx.compartilhado["jsmd-herdr.repos"];
    expect(Object.keys(r.repos)).toHaveLength(2);
    expect(r.repos["r-a"].comum).toBe("/a/.git");
    expect(r.sugestoes).toEqual({});
  });
});

describe("barra: + do espaço", () => {
  it("o espaço à frente mostra o +, os outros só com o ponteiro em cima; abre o menu de nova aba daquele espaço", async () => {
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    let a = m.render();
    expect(() => achar(a, "mais-espaco-s1")).not.toThrow(); // s1 é o ativo da cena
    expect(() => achar(a, "mais-espaco-s2")).toThrow();
    entrar(a, "espaco-s2", m.cx);
    await m.assentar();
    a = m.render();
    clicar(a, "mais-espaco-s2", m.cx);
    expect(fx.overlays.at(-1)).toMatchObject({ kind: "popup", props: { view: "novo", espaco: { id: "s2" } } });
    expect(fx.chamadas.run.filter((c: any) => c.nome === "space.select")).toEqual([]);
  });
});

describe("barra: recolher espaço", () => {
  it("chevron por último esconde agentes sem trocar o espaço ativo", () => {
    fx.agentes = [agente("a1", "s1", { status: "blocked" })];
    const m = montada();
    const a = m.render();
    expect(() => achar(a, "dobrar-espaco-s1")).not.toThrow();
    clicar(a, "dobrar-espaco-s1", m.cx);
    const b = m.render();
    expect(() => achar(b, "agente-a1")).toThrow();
    expect(fx.chamadas.run.filter((c: any) => c.nome === "space.select")).toEqual([]);
    const chave = chaveDoEspaco(fx.espacos[0]);
    expect(pastasAgora().espacosDobrados).toEqual([chave]);
    clicar(b, "espaco-s1", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.select", args: { id: "s1" } });
  });
});

// HERDR-121: recolher um espaço recolhia todos os da mesma pasta (a chave era a pasta de criação).
describe("barra: recolher um espaço não recolhe os outros (HERDR-121)", () => {
  const recolherS1 = (pastaDeS2: string) => {
    fx.espacos = [espaco("s1", "api", { index: 1, folder: "/x", active: true }), espaco("s2", "site", { index: 2, folder: pastaDeS2 })];
    fx.agentes = [agente("a1", "s1"), agente("a2", "s2")];
    const m = montada();
    clicar(m.render(), "dobrar-espaco-s1", m.cx);
    return m.render();
  };

  it("dois espaços na mesma pasta: recolher um deixa o outro aberto, e só a chave dele fica gravada", () => {
    const b = recolherS1("/x");
    expect(() => achar(b, "agente-a1")).toThrow();
    expect(() => achar(b, "agente-a2")).not.toThrow();
    expect(pastasAgora().espacosDobrados).toEqual([chaveDoEspaco(fx.espacos[0])]);
  });

  it("dois espaços em pastas diferentes: igual (recolher um deixa o outro aberto)", () => {
    const b = recolherS1("/y");
    expect(() => achar(b, "agente-a1")).toThrow();
    expect(() => achar(b, "agente-a2")).not.toThrow();
    expect(pastasAgora().espacosDobrados).toEqual([chaveDoEspaco(fx.espacos[0])]);
  });
});

describe("barra: fila do escopo (D73)", () => {
  it("com uma pasta em foco, \"Precisa de você\" mostra só os itens dela; em Todas, todos", () => {
    fx.espacos = [espaco("s1", "a", { index: 1, folder: "/p/a", active: true }), espaco("s2", "b", { index: 2, folder: "/q/b" })];
    fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, atribuicoes: {}, migrados: [], pastas: [
      { id: "p-p", nome: "P", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: "/p", maquina: null }] },
    ] };
    fx.agentes = [{ address: "t1", space: "s1", status: "blocked", program: { name: "um" } }, { address: "t2", space: "s2", status: "blocked", program: { name: "dois" } }];
    fx.compartilhado["jsmd-herdr.fila"] = { v: 1, vistos: [], itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: 1 }, { terminal: "t2", espaco: "s2", tipo: "bloqueio", desde: 2 }] };
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-p", ultimo: {} };
    const a = montar(JsmdHerdr, { props: { view: "barra" } }).render();
    expect(() => achar(a, "precisa-t1")).not.toThrow();
    expect(() => achar(a, "precisa-t2")).toThrow();
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
    const b = montar(JsmdHerdr, { props: { view: "barra" } }).render();
    expect(() => achar(b, "precisa-t2")).not.toThrow();
  });
});

describe("barra: a engrenagem das configurações (usuário, 2026-12-06)", () => {
  it("mora no cabeçalho, à direita das setas, com dica e tecla, e abre as configurações", () => {
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    const a = m.render();
    expect(estilo(achar(a, "configuracoes"), "tooltip")).toBe("Configurações (ctrl-,)");
    clicar(a, "configuracoes", m.cx);
    expect(fx.overlays.at(-1).props.view).toBe("config");
  });
});

describe("filtro lateral", () => {
  it("mantém sessões ociosas em Abertas e lembra o último filtro ao remontar", () => {
    cenaDePastas();
    fx.agentes = [agente("a1", "s1", { status: "working" }), agente("a2", "s2")];
    const m = montada();
    const alternar = () => clicar(m.render(), "filtro-sessoes", m.cx);
    alternar();
    expect(ids(m.render(), "espaco-")).toEqual(["espaco-s1", "espaco-s2"]);
    expect(ids(m.render(), "grupo-")).toEqual(["grupo-p-web"]);
    clicarDireito(m.render(), "filtro-sessoes", m.cx);
    clicar(m.render(), "filtro-trabalhando", m.cx);
    expect(ids(m.render(), "espaco-")).toEqual(["espaco-s1"]);
    alternar();
    expect(ids(m.render(), "espaco-")).toHaveLength(5);
    alternar();
    expect(ids(montada().render(), "espaco-")).toEqual(["espaco-s1"]);
    fx.agentes = [];
    expect(texto(m.render())).toContain("Nenhuma sessão trabalhando");
  });
});

it("expande pastas filtradas sem gravar mudanças na organização", () => {
  cenaDePastas();
  fx.agentes = [agente("a1", "s1")];
  const m = montada();
  clicar(m.render(), "pasta-p-web", m.cx);
  const antes = structuredClone(pastasAgora());
  clicar(m.render(), "filtro-sessoes", m.cx);
  expect(ids(m.render(), "espaco-")).toEqual(["espaco-s1"]);
  clicar(m.render(), "dobrar-espaco-s1", m.cx);
  clicar(m.render(), "pasta-p-web", m.cx);
  expect(ids(m.render(), "espaco-")).toEqual([]);
  clicar(m.render(), "filtro-sessoes", m.cx);
  expect(ids(m.render(), "espaco-")).not.toContain("espaco-s1");
  expect(pastasAgora()).toEqual(antes);
});
