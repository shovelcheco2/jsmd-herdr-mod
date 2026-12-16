import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { InputState } from "../calco/gpui-base.js";
import { achar, clicar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { contagem, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { chaveDoEspaco } from "../../mod/jsmd-herdr/lib/pastas.js";
import { chaveDaPasta } from "../../mod/jsmd-herdr/lib/repos.js";
import { espaco } from "./cena.ts";

const PASTAS = "jsmd-herdr.pastas";
const REPOS = "jsmd-herdr.repos";
const pasta = (id: string, nome: string, extra = {}) => ({ id, nome, cor: "ansi4", dobrada: false, regras: [], ...extra });
const guardar = (pastas: any[], atribuicoes = {}) => (fx.compartilhado[PASTAS] = { v: 1, pastas, atribuicoes, migrados: [] });
const estado = () => fx.compartilhado[PASTAS];
const dialogo = (p: string | null, extra = {}) => montar(JsmdHerdr, { props: { view: "pasta", pasta: p, overlay: "ov1", ...extra } });
const entrada = (m: any) => m.vista.vista.nome;
const clicavel = (e: any) => Object.keys(e.tratadores ?? {}).some((k) => /^on_(click|mouse_down_left)/.test(k));
const temDica = (e: any) => e.estilos.some(([n, v]: any[]) => n === "tooltip" && typeof v === "string" && v.length > 3);
const semDica = (arv: any) => todos(arv).filter((e: any) => clicavel(e) && !temDica(e)).map((e: any) => e.elId ?? "?");

beforeEach(() => {
  zerar();
  fx.espacos = [];
});

describe("pasta: criar", () => {
  it("cria com nome e cor escolhida e fecha o overlay", () => {
    const m = dialogo(null);
    let a = m.render();
    expect(texto(a)).toContain("Nova pasta");
    entrada(m).digitar("Trabalho", m.cx);
    clicar(a, "cor-ansi2", m.cx);
    a = m.render();
    clicar(a, "criar", m.cx);
    expect(estado().pastas).toMatchObject([{ nome: "Trabalho", cor: "ansi2" }]);
    expect(fx.fechados).toEqual(["ov1"]);
  });

  it("nome repetido mostra o erro e não fecha", () => {
    guardar([pasta("p-aaaa", "Trabalho")]);
    const m = dialogo(null);
    entrada(m).digitar("trabalho", m.cx);
    clicar(m.render(), "criar", m.cx);
    expect(texto(m.render())).toContain("Já existe");
    expect(fx.fechados).toEqual([]);
    expect(estado().pastas).toHaveLength(1);
  });

  it("nome vazio mostra o erro", () => {
    const m = dialogo(null);
    clicar(m.render(), "criar", m.cx);
    expect(texto(m.render())).toContain("Dê um nome");
  });

  it("Enter no campo (submit) cria", () => {
    // o calço do InputState guarda os tratadores sem expô-los: intercepta o `on` para disparar o submit
    const original = InputState.new;
    const submits: any[] = [];
    InputState.new = (o: any) => {
      const s = original(o);
      const on = s.on;
      s.on = (ev: string, f: any) => (ev === "submit" && submits.push(f), on(ev, f));
      return s;
    };
    try {
      const m = dialogo(null);
      entrada(m).digitar("Casa", m.cx);
      submits[0]({}, m.cx);
    } finally {
      InputState.new = original;
    }
    expect(estado().pastas).toMatchObject([{ nome: "Casa" }]);
    expect(fx.fechados).toEqual(["ov1"]);
  });

  it("a marca da cor escolhida muda", () => {
    const m = dialogo(null);
    const a = m.render();
    clicar(a, "cor-ansi9", m.cx);
    expect(achar(m.render(), "cor-ansi9").estilos.some(([n, v]: any[]) => n === "border_color" && v === fx.tema.foreground)).toBe(true);
  });
});

describe("pasta: editar", () => {
  beforeEach(() => guardar([pasta("p-aaaa", "Trabalho"), pasta("p-bbbb", "Casa")]));

  it("mostra o nome atual; Salvar renomeia e fecha", () => {
    const m = dialogo("p-aaaa");
    expect(entrada(m).value()).toBe("Trabalho");
    entrada(m).digitar("Escritório", m.cx);
    clicar(m.render(), "salvar", m.cx);
    expect(estado().pastas[0].nome).toBe("Escritório");
    expect(fx.fechados).toEqual(["ov1"]);
  });

  it("renomear para nome de outra pasta dá erro e não fecha", () => {
    const m = dialogo("p-aaaa");
    entrada(m).digitar("Casa", m.cx);
    clicar(m.render(), "salvar", m.cx);
    expect(texto(m.render())).toContain("Já existe");
    expect(fx.fechados).toEqual([]);
  });

  it("a cor muda na hora", () => {
    const m = dialogo("p-aaaa");
    clicar(m.render(), "cor-ansi13", m.cx);
    expect(estado().pastas[0].cor).toBe("ansi13");
    expect(fx.fechados).toEqual([]);
  });

  it("lista as regras com descrição legível e remove", () => {
    guardar([pasta("p-aaaa", "Trabalho", { regras: [
      { tipo: "caminho", caminho: "/casa/repos/x", maquina: null },
      { tipo: "repo", repo: "r-1" },
      { tipo: "maquina", maquina: null },
      { tipo: "maquina", maquina: "nuvem" },
    ] })]);
    fx.compartilhado[REPOS] = { v: 1, repos: { "r-1": { nome: "jsmd-herdr", comum: "/c/.git", maquina: null, raiz: "" } }, pastas: {}, sugestoes: {} };
    const m = dialogo("p-aaaa");
    const t = texto(m.render());
    expect(t).toContain("Caminho ~/repos/x");
    expect(t).toContain("Repositório jsmd-herdr");
    expect(t).toContain("Máquina: esta");
    expect(t).toContain("Máquina: nuvem");
    clicar(m.render(), "remover-regra-1", m.cx);
    expect(estado().pastas[0].regras).toHaveLength(3);
    expect(texto(m.render())).not.toContain("Repositório jsmd-herdr");
  });

  it("Caminho… usa a pasta escolhida; cancelado não faz nada", async () => {
    const m = dialogo("p-aaaa");
    fx.pastaEscolhida = null;
    clicar(m.render(), "regra-caminho", m.cx);
    await m.assentar();
    expect(estado().pastas[0].regras).toEqual([]);
    fx.pastaEscolhida = "/casa/repos/novo";
    clicar(m.render(), "regra-caminho", m.cx);
    await m.assentar();
    expect(estado().pastas[0].regras).toEqual([{ tipo: "caminho", caminho: "/casa/repos/novo", maquina: null }]);
    expect(texto(m.render())).toContain("Caminho ~/repos/novo");
  });

  it("Máquina… oferece as máquinas e cria a regra", () => {
    const m = dialogo("p-aaaa");
    clicar(m.render(), "regra-maquina", m.cx);
    const a = m.render();
    expect(texto(achar(a, "maquinas"))).toContain("Esta máquina");
    clicar(a, "maquina-0", m.cx);
    expect(estado().pastas[0].regras).toEqual([{ tipo: "maquina", maquina: null }]);
  });

  it("apagar pede confirmação no diálogo", () => {
    guardar([pasta("p-aaaa", "Trabalho"), pasta("p-bbbb", "Casa")], { '["x"]': "p-aaaa" });
    const m = dialogo("p-aaaa");
    clicar(m.render(), "apagar", m.cx);
    expect(estado().pastas).toHaveLength(2);
    const a = m.render();
    expect(texto(a)).toContain("Confirmar: apagar");
    expect(texto(a)).toContain("voltam às regras");
    clicar(a, "apagar", m.cx);
    expect(estado().pastas.map((p: any) => p.id)).toEqual(["p-bbbb"]);
    expect(estado().atribuicoes).toEqual({});
    expect(fx.fechados).toEqual(["ov1"]);
  });

  it("cancelar a confirmação volta ao botão normal", () => {
    const m = dialogo("p-aaaa");
    clicar(m.render(), "apagar", m.cx);
    clicar(m.render(), "cancelar-apagar", m.cx);
    expect(texto(m.render())).toContain("Apagar pasta");
  });

  it("pasta que sumiu: diz isso e só oferece fechar", () => {
    const m = dialogo("p-sumiu");
    const a = m.render();
    expect(texto(a)).toContain("não existe mais");
    expect(() => achar(a, "salvar")).toThrow();
    clicar(a, "fechar", m.cx);
    expect(fx.fechados).toEqual(["ov1"]);
  });
});

describe("pasta: menu do espaço", () => {
  const esp = { id: "s1", name: "api", folder: "/x/repo", machine: null };
  const chave = chaveDoEspaco(esp);
  const menu = () => montar(JsmdHerdr, { props: { view: "pasta", modo: "espaco", espaco: esp, overlay: "ov2" } });
  beforeEach(() => {
    fx.espacos = [espaco("s1", "api", { folder: "/x/repo", active: true })];
    guardar([pasta("p-aaaa", "Trabalho", { regras: [{ tipo: "caminho", caminho: "/x", maquina: null }] }), pasta("p-bbbb", "Casa")]);
  });

  it("mover um de dois espaços da mesma pasta não leva o outro (HERDR-77)", () => {
    const outro = espaco("s2", "site", { index: 2, folder: "/x/repo" });
    fx.espacos = [...fx.espacos, outro];
    const m = menu();
    clicar(m.render(), "mover-p-bbbb", m.cx);
    expect(estado().atribuicoes[chave]).toBe("p-bbbb");
    expect(estado().atribuicoes[chaveDoEspaco(outro)]).toBeUndefined();
    expect(Object.keys(estado().atribuicoes)).toEqual([chave]);
  });

  it("mover para uma pasta fecha o popup", () => {
    const m = menu();
    clicar(m.render(), "mover-p-bbbb", m.cx);
    expect(estado().atribuicoes[chave]).toBe("p-bbbb");
    expect(fx.fechados).toEqual(["ov2"]);
  });

  it("fora de pasta e seguir as regras", () => {
    let m = menu();
    clicar(m.render(), "fora", m.cx);
    expect(estado().atribuicoes[chave]).toBeNull();
    m = menu();
    clicar(m.render(), "seguir", m.cx);
    expect(chave in estado().atribuicoes).toBe(false);
    expect(fx.fechados).toEqual(["ov2", "ov2"]);
  });

  it("marca onde o espaço está hoje", () => {
    // pela regra de caminho: Trabalho e "Seguir as regras"
    let t = texto(menu().render());
    expect(t).toContain("✓ Trabalho");
    expect(t).toContain("✓ Seguir as regras");
    expect(t).not.toContain("✓ Fora de pasta");
    guardar(estado().pastas, { [chave]: null });
    t = texto(menu().render());
    expect(t).toContain("✓ Fora de pasta");
    expect(t).not.toContain("✓ Trabalho");
    expect(t).not.toContain("✓ Seguir");
    guardar(estado().pastas, { [chave]: "p-bbbb" });
    t = texto(menu().render());
    expect(t).toContain("✓ Casa");
    expect(t).not.toContain("✓ Seguir");
  });

  it("repositório conhecido: escolher a pasta cria a regra", () => {
    fx.compartilhado[REPOS] = { v: 1, repos: { "r-1": { nome: "repo", comum: "/x/repo/.git", maquina: null, raiz: "" } },
      pastas: { [chaveDaPasta(null, "/x/repo")]: { comum: "/x/repo/.git", topo: "/x/repo" } }, sugestoes: {} };
    const m = menu();
    clicar(m.render(), "repo-abrir", m.cx);
    expect(contagem("exec")).toBe(0);
    clicar(m.render(), "repo-pasta-p-bbbb", m.cx);
    expect(estado().pastas[1].regras).toEqual([{ tipo: "repo", repo: "r-1" }]);
    expect(fx.fechados).toEqual(["ov2"]);
  });

  it("repositório desconhecido: pede a leitura, mostra 'lendo' e depois lista as pastas", async () => {
    fx.responder = (_c: string, args: string[]) => (args.includes("rev-parse")
      ? { code: 0, stdout: "/x/repo/.git\n/x/repo\n", stderr: "" }
      : { code: 0, stdout: "abc123\n", stderr: "" });
    fx.espacos.push({ ...fx.espacos[1], id: "s9", name: "outro", folder: "/y/outro" }); // não é lido: só o espaço do menu
    const m = menu();
    clicar(m.render(), "repo-abrir", m.cx);
    expect(texto(m.render())).toContain("lendo o repositório");
    await m.assentar();
    expect(contagem("exec")).toBe(2);
    const a = m.render();
    expect(texto(a)).not.toContain("lendo");
    clicar(a, "repo-pasta-p-aaaa", m.cx);
    expect(estado().pastas[0].regras).toContainEqual({ tipo: "repo", repo: expect.stringMatching(/^r-/) });
    expect(fx.fechados).toEqual(["ov2"]);
  });

  it("Reler repositório: esquece o que o cache guardou da pasta (\"não é repositório\", lido antes do `git init`) e lê de novo", async () => {
    // lida antes de virar repositório (ou com a máquina fora do ar): ficou "não é repositório" no cache
    fx.compartilhado[REPOS] = { v: 1, repos: {}, pastas: { [chaveDaPasta(null, "/x/repo")]: { nao: true }, [chaveDaPasta(null, "/y/outro")]: { nao: true } }, sugestoes: {} };
    fx.responder = (_c: string, args: string[]) => (args.includes("rev-parse")
      ? { code: 0, stdout: "/x/repo/.git\n/x/repo\n", stderr: "" }
      : { code: 0, stdout: "abc123\n", stderr: "" });
    const m = menu();
    const a = m.render();
    expect(estilo(achar(a, "reler-repo"), "tooltip")).toMatch(/ler de novo/);
    clicar(a, "reler-repo", m.cx);
    expect(fx.fechados).toEqual(["ov2"]);
    await m.assentar();
    expect(contagem("exec")).toBe(2);
    const cache = fx.compartilhado[REPOS];
    expect(cache.pastas[chaveDaPasta(null, "/x/repo")]).toEqual({ comum: "/x/repo/.git", topo: "/x/repo" });
    expect(cache.pastas[chaveDaPasta(null, "/y/outro")]).toEqual({ nao: true }); // só a pasta deste espaço
  });

  it("pasta que não é repositório: diz isso", async () => {
    fx.responder = () => ({ code: 128, stdout: "", stderr: "fatal: not a git repository" });
    const m = menu();
    clicar(m.render(), "repo-abrir", m.cx);
    await m.assentar();
    expect(texto(m.render())).toContain("não é um repositório");
  });
});

describe("pasta: dicas", () => {
  it("todo clicável do diálogo tem dica: criar, editar com regras e máquinas, confirmar o apagar", () => {
    guardar([pasta("p-aaaa", "Trabalho", { regras: [{ tipo: "caminho", caminho: "/casa/x", maquina: null }] })]);
    expect(semDica(dialogo(null).render())).toEqual([]);
    const m = dialogo("p-aaaa");
    clicar(m.render(), "regra-maquina", m.cx);
    clicar(m.render(), "apagar", m.cx);
    const a = m.render();
    achar(a, "maquina-0");
    achar(a, "cancelar-apagar");
    expect(semDica(a)).toEqual([]);
    expect(semDica(dialogo("p-sumiu").render())).toEqual([]);
  });

  it("a amostra de cor diz o nome da cor", () => {
    const a = dialogo(null).render();
    expect(estilo(achar(a, "cor-ansi2"), "tooltip")).toBe("Cor verde");
    expect(estilo(achar(a, "cor-ansi4"), "tooltip")).toBe("Cor azul (a escolhida)");
  });

  it("todo clicável do menu do espaço tem dica, com o repositório aberto", () => {
    fx.espacos = [espaco("s1", "api", { folder: "/x/repo", active: true })];
    guardar([pasta("p-aaaa", "Trabalho"), pasta("p-bbbb", "Casa")]);
    fx.compartilhado[REPOS] = { v: 1, repos: { "r-1": { nome: "repo", comum: "/x/repo/.git", maquina: null, raiz: "" } },
      pastas: { [chaveDaPasta(null, "/x/repo")]: { comum: "/x/repo/.git", topo: "/x/repo" } }, sugestoes: {} };
    const m = montar(JsmdHerdr, { props: { view: "pasta", modo: "espaco", espaco: { id: "s1", name: "api", folder: "/x/repo", machine: null }, overlay: "ov2" } });
    clicar(m.render(), "repo-abrir", m.cx);
    const a = m.render();
    achar(a, "repo-pasta-p-aaaa");
    expect(semDica(a)).toEqual([]);
  });
});

describe("pasta: menu do espaço, ações do espaço", () => {
  const esp = { id: "s1", name: "api", folder: "/x/repo", machine: "nuvem" };
  const menu = () => montar(JsmdHerdr, { props: { view: "pasta", modo: "espaco", espaco: esp, overlay: "ov2" } });
  beforeEach(() => {
    fx.espacos = [espaco("s1", "api", { folder: "/x/repo", machine: "nuvem", active: true })];
    guardar([pasta("p-aaaa", "Trabalho")]);
  });

  it("Nova aba… no topo, Renomear… em seguida e Fechar o espaço no fim", () => {
    const a = menu().render();
    const ids = todos(a).map((e: any) => e.elId).filter((id: any) => ["nova-aba", "renomear", "mover-p-aaaa", "fora", "seguir", "repo-abrir", "reler-repo", "fechar-espaco"].includes(id));
    expect(ids).toEqual(["nova-aba", "renomear", "mover-p-aaaa", "fora", "seguir", "repo-abrir", "reler-repo", "fechar-espaco"]);
  });

  it("Nova aba… fecha o menu e abre o menu + do espaço", () => {
    const m = menu();
    clicar(m.render(), "nova-aba", m.cx);
    expect(fx.fechados).toEqual(["ov2"]);
    expect(fx.overlays.at(-1)).toMatchObject({ mod: "jsmd-herdr", kind: "popup", props: { view: "novo", espaco: { id: "s1", folder: "/x/repo", machine: "nuvem" } } });
  });

  it("Renomear… pede ao herdr sem nome (ele pergunta)", () => {
    const m = menu();
    clicar(m.render(), "renomear", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "space.rename", args: { id: "s1" } }]);
    expect(fx.fechados).toEqual(["ov2"]);
  });

  it("Fechar o espaço sempre pergunta antes (a vista confirmar), mesmo sem agente", () => {
    const m = menu();
    clicar(m.render(), "fechar-espaco", m.cx);
    expect(fx.chamadas.run).toEqual([]);
    expect(fx.fechados).toEqual(["ov2"]);
    expect(fx.overlays.at(-1)).toMatchObject({ mod: "jsmd-herdr", kind: "dialog",
      props: { view: "confirmar", acao: "space.close", args: { id: "s1", confirmed: true } } });
    expect(fx.overlays.at(-1).props.texto).toContain('Fechar o espaço "api"?');
    expect(estilo(achar(menu().render(), "fechar-espaco"), "text_color")).toBe(fx.tema.blocked);
  });
});
