import { describe, expect, it } from "vitest";
import {
  arquivoDoSelo, casar, comSelo, idDoProvedor, provedoresProprios, valorExpandido, criarReconhecedor, extensaoDoSelo, lerAmbiente, lerRegra, normalizarConfig, normalizarSvg, podarVistos,
  removerAgente, salvarAgente, variaveisDe,
} from "../../mod/jsmd-herdr/lib/agentes-proprios.js";

const claude = { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, tile: null, color: null, shell: false, agent: true };
const empresa = { id: "empresa", nome: "Claude da Empresa", base: "claude", variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa", selo: "data/jsmd-herdr-mod/selos/empresa-1.svg" };
const ambiente = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `${k}=${v}`).join("\0") + "\0";

describe("configuração", () => {
  it("normaliza: descarta o inválido e o repetido, aceita só selo relativo dentro da casa", () => {
    const cfg = normalizarConfig({ itens: [
      empresa,
      { ...empresa }, // id repetido
      { id: "x", nome: "", base: "claude", variavel: "A", valor: "1" }, // sem nome
      { id: "y", nome: "Y", base: "Claude!", variavel: "A", valor: "1" }, // base inválida
      { id: "z", nome: "Z", base: "codex", variavel: "1A", valor: "1" }, // variável inválida
      { id: "w", nome: "W", base: "codex", variavel: "A", valor: "" }, // sem valor
      { id: "v", nome: "V", base: "codex", variavel: "CODEX_HOME", valor: "/w", selo: "../fora.svg" },
      { id: "u", nome: "U", base: "codex", variavel: "CODEX_HOME", valor: "/u", selo: "/abs/u.png" },
    ] });
    expect(cfg.itens.map((i) => i.id)).toEqual(["empresa", "v", "u"]);
    expect(cfg.itens[1].selo).toBeNull();
    expect(cfg.itens[2].selo).toBeNull();
    expect(normalizarConfig(null)).toEqual({ itens: [] });
    expect(normalizarConfig({ itens: "x" })).toEqual({ itens: [] });
  });

  it("lê a regra VARIÁVEL=valor", () => {
    expect(lerRegra("CLAUDE_CONFIG_DIR=~/.claude-empresa")).toEqual({ variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa" });
    expect(lerRegra("  X=a=b ")).toEqual({ variavel: "X", valor: "a=b" });
    expect(lerRegra("X=")).toHaveProperty("erro");
    expect(lerRegra("sem igual")).toHaveProperty("erro");
    expect(lerRegra("1X=a")).toHaveProperty("erro");
  });

  it("salva um novo (id pelo nome), edita pelo id e remove", () => {
    let r = salvarAgente(normalizarConfig(null), { nome: "Claude da Empresa", base: "claude", regra: "CLAUDE_CONFIG_DIR=~/.claude-empresa", selo: null });
    expect(r.erro).toBeNull();
    expect(r.id).toBe("claude-da-empresa");
    expect(r.config.itens).toEqual([{ id: "claude-da-empresa", nome: "Claude da Empresa", base: "claude", variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa", selo: null }]);
    // outro com o mesmo nome ganha id próprio
    const r2 = salvarAgente(r.config, { nome: "Claude da Empresa", base: "claude", regra: "X=1", selo: null });
    expect(r2.id).toBe("claude-da-empresa-2");
    r = salvarAgente(r2.config, { id: "claude-da-empresa", nome: "Empresa", base: "claude", regra: "CLAUDE_CONFIG_DIR=/g", selo: "data/jsmd-herdr-mod/selos/claude-da-empresa-1.png" });
    expect(r.config.itens[0]).toMatchObject({ id: "claude-da-empresa", nome: "Empresa", valor: "/g", selo: "data/jsmd-herdr-mod/selos/claude-da-empresa-1.png" });
    expect(removerAgente(r.config, "claude-da-empresa").itens.map((i) => i.id)).toEqual(["claude-da-empresa-2"]);
  });

  it("recusa com motivo: sem nome, programa inválido, regra inválida", () => {
    const vazio = normalizarConfig(null);
    expect(salvarAgente(vazio, { nome: " ", base: "claude", regra: "A=1" }).erro).toMatch(/nome/i);
    expect(salvarAgente(vazio, { nome: "A", base: "", regra: "A=1" }).erro).toMatch(/programa/i);
    expect(salvarAgente(vazio, { nome: "A", base: "claude", regra: "A" }).erro).toMatch(/VARIÁVEL=valor/);
  });
});

describe("reconhecer pelo ambiente", () => {
  it("lê do environ só as variáveis pedidas e o HOME", () => {
    const vars = lerAmbiente(ambiente({ HOME: "/home/eu", CLAUDE_CONFIG_DIR: "/home/eu/.claude-empresa", SEGREDO: "x" }), ["CLAUDE_CONFIG_DIR", "FALTA"]);
    expect(vars).toEqual({ HOME: "/home/eu", CLAUDE_CONFIG_DIR: "/home/eu/.claude-empresa", FALTA: null });
  });

  it("casa o ~/ com o HOME do próprio processo (vale em outra máquina) e ignora a barra do fim", () => {
    expect(casar([empresa], "claude", { HOME: "/home/eu", CLAUDE_CONFIG_DIR: "/home/eu/.claude-empresa/" })).toBe(empresa);
    expect(casar([empresa], "claude", { HOME: "/Users/outro", CLAUDE_CONFIG_DIR: "/Users/outro/.claude-empresa" })).toBe(empresa);
    expect(casar([empresa], "claude", { HOME: "/home/eu", CLAUDE_CONFIG_DIR: "/home/eu/.claude" })).toBeNull();
    expect(casar([empresa], "claude", { HOME: "/home/eu", CLAUDE_CONFIG_DIR: null })).toBeNull();
    expect(casar([empresa], "codex", { HOME: "/home/eu", CLAUDE_CONFIG_DIR: "/home/eu/.claude-empresa" })).toBeNull();
    expect(casar([{ ...empresa, valor: "/abs" }], "claude", { HOME: "/h", CLAUDE_CONFIG_DIR: "/abs" })).not.toBeNull();
  });

  it("o programa com selo leva o nome e o selo; o resto do Program fica", () => {
    expect(comSelo(claude, empresa)).toEqual({ ...claude, name: "Claude da Empresa", selo: empresa.selo, proprio: "empresa" });
    expect(comSelo(claude, { ...empresa, selo: null })).toEqual({ ...claude, name: "Claude da Empresa", selo: null, proprio: "empresa" });
  });

  it("variaveisDe junta as variáveis das regras, sem repetir", () => {
    expect(variaveisDe([empresa, { ...empresa, id: "b" }, { ...empresa, id: "c", variavel: "OUTRA" }])).toEqual(["CLAUDE_CONFIG_DIR", "OUTRA"]);
  });

  it("poda os vistos de terminais que não vivem mais", () => {
    expect(podarVistos({ t1: { pid: 1, vars: {} }, t2: { pid: 2, vars: {} } }, ["t2", "t3"])).toEqual({ t2: { pid: 2, vars: {} } });
  });
});

describe("reconhecedor", () => {
  const montar = (extra: Record<string, unknown> = {}) => {
    const estado = {
      config: normalizarConfig({ itens: [empresa] }),
      vistos: {} as Record<string, any>,
      lidos: [] as unknown[],
      terminais: [{ address: "t1", foreground: { name: "claude", pid: 41 } }, { address: "maq/t2", foreground: { name: "claude", pid: 42 } }],
      ambientes: { 41: ambiente({ HOME: "/home/eu", CLAUDE_CONFIG_DIR: "/home/eu/.claude-empresa" }), 42: ambiente({ HOME: "/home/x" }) } as Record<number, string | null>,
      checando: false,
      ...extra,
    };
    const r = criarReconhecedor({
      config: () => estado.config,
      vistos: () => estado.vistos,
      gravarVisto: (endereco: string, visto: unknown) => {
        estado.vistos = { ...estado.vistos, [endereco]: visto };
      },
      lerAmbienteDe: async (pid: number, maquina: string | null) => {
        estado.lidos.push([pid, maquina]);
        return estado.ambientes[pid] ?? null;
      },
      terminais: () => estado.terminais,
      checando: () => estado.checando,
    });
    return { r, estado };
  };
  const esperar = () => new Promise((ok) => setTimeout(ok, 0));

  it("sem configuração não lê nada e devolve o mesmo Program", () => {
    const { r, estado } = montar({ config: normalizarConfig(null) });
    expect(r.programa(claude, "t1")).toBe(claude);
    expect(estado.lidos).toEqual([]);
  });

  it("programa de outra base não lê nada", () => {
    const { r, estado } = montar();
    const codex = { ...claude, key: "codex", name: "Codex" };
    expect(r.programa(codex, "t1")).toBe(codex);
    expect(estado.lidos).toEqual([]);
  });

  it("lê o ambiente uma vez por pid, grava o visto e então devolve o Program com selo", async () => {
    const { r, estado } = montar();
    expect(r.programa(claude, "t1")).toBe(claude); // ainda lendo
    expect(r.programa(claude, "t1")).toBe(claude); // não lê de novo enquanto lê
    await esperar();
    expect(estado.lidos).toEqual([[41, null]]);
    expect(estado.vistos.t1).toEqual({ pid: 41, vars: { HOME: "/home/eu", CLAUDE_CONFIG_DIR: "/home/eu/.claude-empresa" } });
    expect(r.programa(claude, "t1")).toMatchObject({ key: "claude", name: "Claude da Empresa", selo: empresa.selo });
    expect(estado.lidos).toHaveLength(1);
  });

  it("o terminal de outra máquina lê lá (on: a máquina do endereço); sem a variável, fica o claude comum", async () => {
    const { r, estado } = montar();
    r.programa(claude, "maq/t2");
    await esperar();
    expect(estado.lidos).toEqual([[42, "maq"]]);
    expect(r.programa(claude, "maq/t2")).toBe(claude);
  });

  it("pid novo (o claude saiu e outro entrou) lê de novo", async () => {
    const { r, estado } = montar();
    r.programa(claude, "t1");
    await esperar();
    estado.terminais = [{ address: "t1", foreground: { name: "claude", pid: 50 } }];
    estado.ambientes[50] = ambiente({ HOME: "/home/eu" });
    expect(r.programa(claude, "t1")).toBe(claude);
    await esperar();
    expect(estado.lidos).toEqual([[41, null], [50, null]]);
    expect(r.programa(claude, "t1")).toBe(claude);
  });

  it("regra nova com outra variável relê; leitura que falha não insiste", async () => {
    const { r, estado } = montar();
    r.programa(claude, "t1");
    await esperar();
    estado.config = normalizarConfig({ itens: [{ ...empresa, variavel: "OUTRA", valor: "1" }] });
    r.programa(claude, "t1");
    await esperar();
    expect(estado.lidos).toHaveLength(2);
    estado.ambientes[41] = null; // a leitura falha (processo saiu, sem permissão)
    estado.config = normalizarConfig({ itens: [{ ...empresa, variavel: "TERCEIRA", valor: "1" }] });
    r.programa(claude, "t1");
    await esperar();
    r.programa(claude, "t1");
    await esperar();
    expect(estado.lidos).toHaveLength(3);
    expect(estado.vistos.t1.vars).toMatchObject({ TERCEIRA: null });
  });

  it("no herdr-app check não lê; sem pid no foreground, também não", () => {
    const { r, estado } = montar({ checando: true });
    expect(r.programa(claude, "t1")).toBe(claude);
    estado.checando = false;
    estado.terminais = [{ address: "t1", foreground: null }] as any;
    expect(r.programa(claude, "t1")).toBe(claude);
    expect(estado.lidos).toEqual([]);
  });
});

describe("arquivo do selo", () => {
  it("aceita SVG, PNG, JPG e WebP pela extensão", () => {
    expect(extensaoDoSelo("/x/Logo.SVG")).toBe("svg");
    expect(extensaoDoSelo("/x/l.png")).toBe("png");
    expect(extensaoDoSelo("/x/l.jpeg")).toBe("jpg");
    expect(extensaoDoSelo("/x/l.webp")).toBe("webp");
    expect(extensaoDoSelo("/x/l.gif")).toBeNull();
    expect(extensaoDoSelo("/x/semext")).toBeNull();
  });

  it("o caminho na casa leva o id e um número (a plataforma guarda a imagem pelo caminho)", () => {
    expect(arquivoDoSelo("empresa", "svg", 1765000000000)).toBe("data/jsmd-herdr-mod/selos/empresa-1765000000000.svg");
  });

  it("o SVG ganha tamanho próprio pequeno, com o viewBox do original (o atlas da GPU guarda o tamanho próprio)", () => {
    const grande = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="512" viewBox="0 0 2048 1024"><rect/></svg>';
    const s = normalizarSvg(grande);
    expect(s).toContain('viewBox="0 0 2048 1024"');
    expect(s).toMatch(/<svg[^>]* width="64" height="32"/);
    expect(s).not.toContain('width="1024"');
    // sem viewBox: vem do width/height
    expect(normalizarSvg('<svg width="200px" height="100px"><g/></svg>')).toMatch(/<svg[^>]*viewBox="0 0 200 100"[^>]* width="64" height="32"/);
    // só viewBox
    expect(normalizarSvg('<svg viewBox="0 0 10 20"><g/></svg>')).toMatch(/ width="32" height="64"/);
    expect(normalizarSvg("não é svg")).toBeNull();
    expect(normalizarSvg('<svg><g/></svg>')).toBeNull(); // sem tamanho nenhum: não dá para saber a proporção
  });
});

describe("provedores da vista Agentes", () => {
  const base = [
    { id: "claude", nome: "Claude", leitor: true, agente: null, programa: "icons/claude.svg", cor: "ansi9" },
    { id: "deepseek", nome: "DeepSeek", leitor: true, agente: "deepseek", programa: "x.svg", saldo: true, chave: { arquivo: "deepseek.key" }, nota: "n" },
  ];
  it("cada agente próprio copia a base (ícone, cor, leitor) e ganha nome, selo e a regra; sem base, não entra", () => {
    const itens = [empresa, { ...empresa, id: "ds", nome: "DS da empresa", base: "deepseek" }, { ...empresa, id: "x", base: "nvim" }];
    expect(provedoresProprios(base, itens)).toEqual([
      { id: "proprio-empresa", nome: "Claude da Empresa", leitor: true, agente: null, programa: "icons/claude.svg", cor: "ansi9", selo: empresa.selo,
        proprio: { id: "empresa", base: "claude", variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa" } },
      // a chave e a nota são da base: não vêm junto
      { id: "proprio-ds", nome: "DS da empresa", leitor: true, agente: null, programa: "x.svg", saldo: true, selo: empresa.selo,
        proprio: { id: "ds", base: "deepseek", variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa" } },
    ]);
    expect(idDoProvedor("a")).toBe("proprio-a");
  });
  it("valorExpandido troca o ~ pela casa", () => {
    expect(valorExpandido("~/.claude-empresa", "/casa/")).toBe("/casa/.claude-empresa");
    expect(valorExpandido("~", "/casa")).toBe("/casa");
    expect(valorExpandido("/abs", "/casa")).toBe("/abs");
  });
});
