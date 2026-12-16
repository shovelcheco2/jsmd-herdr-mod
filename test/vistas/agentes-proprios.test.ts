// Agentes próprios (HERDR-124): o empresa-claude (o claude com CLAUDE_CONFIG_DIR=~/.claude-empresa) aparece
// com o ícone do Claude e o selo da empresa no canto inferior esquerdo, e o nome dele na dica; o claude pessoal fica
// como está. A configuração mora na seção "Agentes próprios" das configurações.
import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { CHAVE, CHAVE_DOS_VISTOS } from "../../mod/jsmd-herdr/lib/agentes-proprios.js";
import { achar, clicar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const claude = { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, tile: null, color: null, shell: false, agent: true };
const SELO = "data/jsmd-herdr-mod/selos/empresa-1.svg";
const EMPRESA = { id: "empresa", nome: "Claude da Empresa", base: "claude", variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa", selo: SELO };
const ambiente = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `${k}=${v}`).join("\0") + "\0";

const painel = (tab: string) => ({ pane: `p-${tab}`, terminal: `term-${tab}`, tab, title: "", name: null, cwd: "/w/api", branch: null,
  status: null, app: null, program: claude, focused: false, zoomed: false, movable: false });
const term = (tab: string, pid: number) => ({ address: `term-${tab}`, state: "live", argv: ["bash"], program: claude, parent: null, name: null,
  labels: {}, foreground: { name: "claude", argv: ["claude"], pid } });
const agente = (tab: string, extra = {}) => ({ address: `term-${tab}`, pane: `p-${tab}`, space: "s1", space_name: "api", tab, tab_index: 1, tab_name: tab,
  status: "idle", app: "claude-code", program: claude, title: "", pane_name: null, seq: 1, pinned: false, focused: false, ...extra });
const ids = (el: any) => todos(el).map((e: any) => e.elId).filter(Boolean);
const leiturasDoProc = () => fx.chamadas.readTextFile.filter((c: any) => c.caminho.startsWith("/proc/"));

beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/w/api", tabs: [aba("t1", "empresa", { active: true }), aba("t2", "pessoal")] })];
  fx.paineis = ["t1", "t2"].map(painel);
  fx.terminais = [term("t1", 41), term("t2", 42)];
  fx.agentes = [agente("t1"), agente("t2")];
  fx.arquivos = {
    "/proc/41/environ": ambiente({ HOME: "/casa", CLAUDE_CONFIG_DIR: "/casa/.claude-empresa", PATH: "/bin" }),
    "/proc/42/environ": ambiente({ HOME: "/casa", PATH: "/bin" }),
  };
  fx.compartilhado[CHAVE] = { itens: [EMPRESA] };
});

describe("o selo na barra e nas abas", () => {
  it("lê o ambiente uma vez por pid, só dos claude, e desenha o selo só no da empresa", async () => {
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    expect(ids(m.render())).not.toContain("selo-empresa"); // ainda não sabe
    await m.assentar();
    expect(leiturasDoProc().map((c: any) => c.caminho).sort()).toEqual(["/proc/41/environ", "/proc/42/environ"]);
    expect(fx.compartilhado[CHAVE_DOS_VISTOS]["term-t1"]).toEqual({ pid: 41, vars: { HOME: "/casa", CLAUDE_CONFIG_DIR: "/casa/.claude-empresa" } });
    const a = m.render();
    expect(ids(achar(a, "agente-term-t1"))).toContain("selo-empresa");
    expect(ids(achar(a, "agente-term-t2"))).not.toContain("selo-empresa");
    const imagem = todos(achar(a, "selo-empresa")).find((e: any) => e.tipo === "image");
    expect(imagem?.arg).toBe(SELO);
    expect(estilo(achar(a, "agente-term-t1"), "tooltip")).toContain("Claude da Empresa");
    expect(estilo(achar(a, "agente-term-t2"), "tooltip")).toContain("Claude Code");
    // não relê: o visto vale para o pid
    m.render();
    await m.assentar();
    expect(leiturasDoProc()).toHaveLength(2);
  });

  it("nas abas do topo, o ícone com selo e o nome na dica", async () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await m.assentar();
    const a = m.render();
    expect(ids(achar(a, "aba-t1"))).toContain("selo-empresa");
    expect(estilo(achar(a, "aba-t1"), "tooltip")).toContain("Claude da Empresa");
    expect(ids(achar(a, "aba-t2"))).not.toContain("selo-empresa");
  });

  it("sem agente próprio configurado, nada lê o /proc", async () => {
    delete fx.compartilhado[CHAVE];
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    m.render();
    await m.assentar();
    expect(leiturasDoProc()).toEqual([]);
    expect(ids(m.render())).not.toContain("selo-empresa");
  });
});

describe("a seção Agentes próprios", () => {
  const abrir = () => montar(JsmdHerdr, { props: { view: "config", overlay: "o1", secao: "proprios" } });
  const sec = (m: any) => m.vista.vista.proprios;

  it("acrescenta: copia o SVG para a casa (com tamanho próprio pequeno) e grava a configuração", async () => {
    delete fx.compartilhado[CHAVE];
    fx.arquivos["/casa/logos/empresa.svg"] = '<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1000" viewBox="0 0 2000 1000"><path d="M0 0"/></svg>';
    const m = abrir();
    expect(texto(m.render())).toContain("Nenhum ainda");
    const e = sec(m);
    e.inNome.digitar("Claude da Empresa", m.cx);
    e.inRegra.digitar("CLAUDE_CONFIG_DIR=~/.claude-empresa", m.cx);
    fx.arquivosEscolhidos = ["/casa/logos/empresa.svg"];
    clicar(m.render(), "escolher-selo", m.cx);
    await m.assentar();
    expect(e.inSelo.value()).toBe("/casa/logos/empresa.svg");
    clicar(m.render(), "salvar-proprio", m.cx);
    await m.assentar();
    const gravado = fx.chamadas.writeTextFile.find((c: any) => c.caminho.includes("/selos/"));
    expect(gravado.caminho).toMatch(/^\/casa\/\.config\/herdr-app\/data\/jsmd-herdr-mod\/selos\/claude-da-empresa-\d+\.svg$/);
    expect(gravado.texto).toContain('width="64" height="32"');
    const cfg = fx.compartilhado[CHAVE];
    expect(cfg.itens).toEqual([{ id: "claude-da-empresa", nome: "Claude da Empresa", base: "claude", variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa",
      selo: gravado.caminho.replace("/casa/.config/herdr-app/", "") }]);
    const a = m.render();
    expect(texto(achar(a, "proprio-claude-da-empresa"))).toContain("claude com CLAUDE_CONFIG_DIR=~/.claude-empresa");
    expect(ids(achar(a, "proprio-claude-da-empresa"))).toContain("selo-claude-da-empresa"); // a prévia do ícone
    expect(texto(a)).toContain("Claude da Empresa salvo.");
  });

  it("recusa com o motivo, sem gravar: regra sem '=', imagem de formato que não desenha", async () => {
    delete fx.compartilhado[CHAVE];
    const m = abrir();
    const e = sec(m);
    e.inNome.digitar("X", m.cx);
    e.inRegra.digitar("CLAUDE_CONFIG_DIR", m.cx);
    clicar(m.render(), "salvar-proprio", m.cx);
    await m.assentar();
    expect(texto(achar(m.render(), "erro-proprios"))).toContain("VARIÁVEL=valor");
    e.inRegra.digitar("A=1", m.cx);
    e.inSelo.digitar("/casa/logo.gif", m.cx);
    clicar(m.render(), "salvar-proprio", m.cx);
    await m.assentar();
    expect(texto(achar(m.render(), "erro-proprios"))).toContain("SVG, PNG, JPG ou WebP");
    expect(fx.compartilhado[CHAVE]).toBeUndefined();
  });

  it("editar sem trocar a imagem não copia nada; remover apaga o selo da casa", async () => {
    const m = abrir();
    clicar(m.render(), "editar-proprio-empresa", m.cx);
    const e = sec(m);
    expect(e.inSelo.value()).toBe(SELO);
    e.inNome.digitar("Empresa", m.cx);
    clicar(m.render(), "salvar-proprio", m.cx);
    await m.assentar();
    expect(fx.chamadas.exec).toEqual([]);
    expect(fx.compartilhado[CHAVE].itens[0]).toMatchObject({ id: "empresa", nome: "Empresa", selo: SELO });
    clicar(m.render(), "remover-proprio-empresa", m.cx);
    await m.assentar();
    expect(fx.compartilhado[CHAVE].itens).toEqual([]);
    expect(fx.chamadas.exec).toEqual([expect.objectContaining({ comando: "rm", args: ["-f", `/casa/.config/herdr-app/${SELO}`] })]);
  });
});

describe("selo em PNG", () => {
  it("copia o arquivo como está (cp), criando a pasta quando ela falta", async () => {
    delete fx.compartilhado[CHAVE];
    let primeira = true;
    fx.responder = (comando: string) => {
      if (comando === "cp" && primeira) {
        primeira = false;
        return { code: 1, stdout: "", stderr: "No such file or directory" };
      }
      return { code: 0, stdout: "", stderr: "" };
    };
    const m = montar(JsmdHerdr, { props: { view: "config", overlay: "o1", secao: "proprios" } });
    const e = (m.vista.vista as any).proprios;
    e.inNome.digitar("Empresa", m.cx);
    e.inRegra.digitar("CLAUDE_CONFIG_DIR=~/.claude-empresa", m.cx);
    e.inSelo.digitar("~/logos/empresa.png", m.cx);
    clicar(m.render(), "salvar-proprio", m.cx);
    await m.assentar();
    const chamadas = fx.chamadas.exec.map((c: any) => [c.comando, ...c.args]);
    expect(chamadas[0]).toEqual(["cp", "--", "/casa/logos/empresa.png", expect.stringMatching(/\/selos\/empresa-\d+\.png$/)]);
    expect(chamadas[1]).toEqual(["mkdir", "-p", "--", "/casa/.config/herdr-app/data/jsmd-herdr-mod/selos"]);
    expect(chamadas[2][0]).toBe("cp");
    expect(fx.compartilhado[CHAVE].itens[0].selo).toMatch(/^data\/jsmd-herdr-mod\/selos\/empresa-\d+\.png$/);
  });
});

describe("na vista Agentes", () => {
  it("o agente próprio é um provedor: na seção Agentes das configurações, com o ícone da base e o selo", () => {
    const m = montar(JsmdHerdr, { props: { view: "config", overlay: "o1", secao: "contas" } });
    const a = m.render();
    expect(texto(achar(a, "prov-proprio-empresa"))).toContain("Claude da Empresa");
    expect(ids(achar(a, "prov-proprio-empresa"))).toContain("selo-proprio-empresa");
    expect(ids(achar(a, "prov-claude"))).not.toContain("selo-proprio-empresa");
  });

  it("sem o agente próprio, ele some da lista", () => {
    delete fx.compartilhado[CHAVE];
    const a = montar(JsmdHerdr, { props: { view: "config", overlay: "o1", secao: "contas" } }).render();
    expect(ids(a)).not.toContain("prov-proprio-empresa");
  });
});
