// Plugins embutidos no instalador (D81, D84; plano 4.2): `plugins/<id>/` não entra com o núcleo; cada plugin entra à
// parte, com dono e hash por arquivo no registro dos plugins; o índice é gerado; reinstalar o núcleo preserva
// `plugins/`; instalar e remover deixa o resto byte a byte igual; a migração traz os plugins dos provedores que a casa usa.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FONTE, desinstalar, instalar, instalarPlugins, listarPlugins, migrarNomeAntigo, pluginsDaFonte, pluginsUsados, removerPlugins } from "../instalar.ts";
import { gerarIndice } from "../mod/jsmd-herdr/lib/plugins.js";

const RAIZ = process.env.XDG_RUNTIME_DIR || tmpdir();
const REGISTRO_P = "data/jsmd-herdr-mod/plugins.json";
const INDICE = "mods/jsmd-herdr/plugins/indice.js";
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

let apagar: string[] = [];
const pasta = (nome: string) => {
  const p = mkdtempSync(join(RAIZ, `as-${nome}-`));
  apagar.push(p);
  return p;
};
/** O ambiente de quem roda o instalador, com HOME e XDG descartáveis (nada do skillshare da pessoa é conferido). */
const envDescartavel = () => {
  const home = pasta("home");
  return { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config"), SKILLSHARE_CONFIG: "" };
};
const escrever = (base: string, rel: string, texto: string) => {
  mkdirSync(dirname(join(base, rel)), { recursive: true });
  writeFileSync(join(base, rel), texto);
};
const ler = (base: string, rel: string) => readFileSync(join(base, rel), "utf8");
const arvore = (base: string): string[] =>
  existsSync(base) ? readdirSync(base, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => join(d.parentPath, d.name).slice(base.length + 1)).sort() : [];
/** Cada arquivo da casa com o sha256 dele: a "foto" byte a byte. */
const foto = (base: string) => Object.fromEntries(arvore(base).map((f) => [f, sha(readFileSync(join(base, f)))]));
const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();

const manifesto = (id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ id, nome: id.toUpperCase(), descricao: `o ${id}`, forma: "embutido", provedores: [id], programas: [], delegate: false, ...extra });

/** Uma fonte pequena, num repositório git: o núcleo, o índice vazio e dois plugins. */
function fonteComPlugins(): string {
  const f = pasta("fonte");
  escrever(f, "mod/jsmd-herdr/main.js", "main v1");
  escrever(f, "mod/jsmd-herdr/lib/util.js", "util v1");
  escrever(f, "mod/jsmd-herdr/lib/registro.js", "import '../plugins/indice.js';");
  escrever(f, "mod/jsmd-herdr/plugins/alfa/plugin.json", manifesto("alfa", { delegate: true }));
  escrever(f, "mod/jsmd-herdr/plugins/alfa/plugin.js", "export default { id: 'alfa' };\n");
  escrever(f, "mod/jsmd-herdr/plugins/alfa/uso.js", "export const x = 1;\n");
  escrever(f, "mod/jsmd-herdr/plugins/beta/plugin.json", manifesto("beta", { provedores: [], programas: ["beta"] }));
  escrever(f, "mod/jsmd-herdr/plugins/beta/plugin.js", "export default { id: 'beta' };\n");
  escrever(f, "mod/jsmd-herdr/plugins/esperas/plugin.json", manifesto("esperas", { provedores: [] }));
  escrever(f, "mod/jsmd-herdr/plugins/esperas/plugin.js", "export default { id: 'esperas' };\n");
  escrever(f, "layouts/jsmd-herdr-mod.json", '{"layout":1}');
  git(f, "init", "-q");
  git(f, "add", "-A");
  git(f, "commit", "-qm", "fonte");
  return f;
}

let fonte: string, casa: string;
beforeEach(() => {
  fonte = fonteComPlugins();
  casa = pasta("casa");
});
afterEach(() => {
  for (const p of apagar) rmSync(p, { recursive: true, force: true });
  apagar = [];
});

describe("o núcleo sem os plugins", () => {
  it("instalar o mod não copia plugins/<id>/ e gera o índice vazio; o registro grava o caminho e o commit da cópia (D84)", () => {
    const r = instalar({ casa, fonte });
    expect(arvore(join(casa, "mods/jsmd-herdr"))).toEqual(["lib/registro.js", "lib/util.js", "main.js", "plugins/indice.js"]);
    expect(ler(casa, INDICE)).toBe(gerarIndice([]));
    expect(r.instalados.some((f) => f.includes("/plugins/"))).toBe(false);
    expect(r.plugins).toEqual({ instalados: [], atualizados: [], preservados: [], removidos: [], indice: "gravado" });
    const reg = JSON.parse(ler(casa, REGISTRO_P));
    expect(reg.origem).toEqual({ tipo: "local", caminho: fonte, commit: git(fonte, "rev-parse", "HEAD"), alterada: false });
    expect(reg.plugins).toEqual({});
    expect(reg.arquivos).toEqual({ [INDICE]: { dono: ":indice", hash: sha(gerarIndice([])) } });
    // o instalado.json do núcleo não fala de plugins
    expect(Object.keys(JSON.parse(ler(casa, "data/jsmd-herdr-mod/instalado.json")).arquivos).some((k) => k.includes("/plugins/"))).toBe(false);
  });

  it("a cópia com mudança fora do commit fica marcada como alterada; fora do git, commit null", () => {
    escrever(fonte, "mod/jsmd-herdr/main.js", "main v2");
    instalar({ casa, fonte });
    expect(JSON.parse(ler(casa, REGISTRO_P)).origem).toMatchObject({ commit: git(fonte, "rev-parse", "HEAD"), alterada: true });
    rmSync(join(fonte, ".git"), { recursive: true });
    const outra = pasta("casa");
    instalar({ casa: outra, fonte });
    expect(JSON.parse(ler(outra, REGISTRO_P)).origem).toEqual({ tipo: "local", caminho: fonte, commit: null, alterada: false });
  });
});

describe("instalar e remover plugin", () => {
  it("instala os arquivos com dono e hash e o índice por último; o plugin entra no registro com a origem", () => {
    instalar({ casa, fonte });
    const r = instalarPlugins({ casa, nomes: ["alfa"], fonte });
    expect(r).toEqual({
      // o plugin.js por último: ele importa os outros
      instalados: ["mods/jsmd-herdr/plugins/alfa/plugin.json", "mods/jsmd-herdr/plugins/alfa/uso.js", "mods/jsmd-herdr/plugins/alfa/plugin.js"],
      atualizados: [], preservados: [], removidos: [], indice: "gravado",
    });
    expect(ler(casa, INDICE)).toBe(gerarIndice(["alfa"]));
    expect(ler(casa, INDICE)).toContain('import p_alfa from "./alfa/plugin.js";');
    const reg = JSON.parse(ler(casa, REGISTRO_P));
    expect(reg.plugins.alfa).toMatchObject({ nome: "ALFA", forma: "embutido", origem: { tipo: "local", caminho: fonte, commit: git(fonte, "rev-parse", "HEAD") } });
    expect(reg.arquivos["mods/jsmd-herdr/plugins/alfa/uso.js"]).toEqual({ dono: "alfa", hash: sha("export const x = 1;\n") });
    expect(reg.arquivos[INDICE]).toEqual({ dono: ":indice", hash: sha(gerarIndice(["alfa"])) });
  });

  it("instalar e remover num destino descartável deixa o resto da instalação byte a byte igual", () => {
    instalar({ casa, fonte });
    const antes = foto(casa);
    instalarPlugins({ casa, nomes: ["alfa", "beta"], fonte });
    expect(Object.keys(foto(casa)).filter((f) => !(f in antes)).sort()).toEqual([
      "mods/jsmd-herdr/plugins/alfa/plugin.js", "mods/jsmd-herdr/plugins/alfa/plugin.json", "mods/jsmd-herdr/plugins/alfa/uso.js",
      "mods/jsmd-herdr/plugins/beta/plugin.js", "mods/jsmd-herdr/plugins/beta/plugin.json",
    ]);
    const r = removerPlugins({ casa, nomes: ["alfa", "beta"] });
    expect(r.removidos).toHaveLength(5);
    expect(r.indice).toBe("gravado");
    expect(foto(casa)).toEqual(antes);
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/alfa"))).toBe(false);
  });

  it("remover um só deixa o outro e o índice só com ele", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa", "beta"], fonte });
    removerPlugins({ casa, nomes: ["alfa"] });
    expect(ler(casa, INDICE)).toBe(gerarIndice(["beta"]));
    expect(arvore(join(casa, "mods/jsmd-herdr/plugins"))).toEqual(["beta/plugin.js", "beta/plugin.json", "indice.js"]);
  });

  it("nome que a fonte não tem ou plugin não instalado: recusa com o motivo, sem gravar nada", () => {
    instalar({ casa, fonte });
    const antes = foto(casa);
    expect(() => instalarPlugins({ casa, nomes: ["alfa", "gama"], fonte })).toThrow(/gama/);
    expect(() => removerPlugins({ casa, nomes: ["alfa"] })).toThrow(/não está instalado/);
    expect(foto(casa)).toEqual(antes);
    // sem o mod na casa, nem tenta
    expect(() => instalarPlugins({ casa: pasta("vazia"), nomes: ["alfa"], fonte })).toThrow(/não está instalado/);
  });

  it("arquivo do plugin editado fica: ao atualizar (sem forcar) e ao remover, sem sair do disco", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa"], fonte });
    escrever(casa, "mods/jsmd-herdr/plugins/alfa/uso.js", "minha edição");
    escrever(fonte, "mod/jsmd-herdr/plugins/alfa/uso.js", "v2");
    expect(instalarPlugins({ casa, nomes: ["alfa"], fonte }).preservados).toEqual(["mods/jsmd-herdr/plugins/alfa/uso.js"]);
    expect(ler(casa, "mods/jsmd-herdr/plugins/alfa/uso.js")).toBe("minha edição");
    const r = removerPlugins({ casa, nomes: ["alfa"] });
    expect(r.preservados).toEqual(["mods/jsmd-herdr/plugins/alfa/uso.js"]);
    expect(ler(casa, "mods/jsmd-herdr/plugins/alfa/uso.js")).toBe("minha edição");
    expect(ler(casa, INDICE)).toBe(gerarIndice([]));
  });

  it("o que sai da fonte do plugin sai da casa (intacto) ao atualizar", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa"], fonte });
    rmSync(join(fonte, "mod/jsmd-herdr/plugins/alfa/uso.js"));
    expect(instalarPlugins({ casa, nomes: ["alfa"], fonte }).removidos).toEqual(["mods/jsmd-herdr/plugins/alfa/uso.js"]);
    expect(JSON.parse(ler(casa, REGISTRO_P)).arquivos["mods/jsmd-herdr/plugins/alfa/uso.js"]).toBeUndefined();
  });

  it("listar: o que a fonte oferece (com os arquivos) e o que está instalado", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["beta"], fonte });
    const l = listarPlugins({ casa, fonte, listaPermitida: [] });
    expect(l.disponiveis.map((p) => [p.id, p.instalado])).toEqual([["alfa", false], ["beta", true], ["esperas", false]]);
    expect(l.disponiveis[0].arquivos).toContain("mods/jsmd-herdr/plugins/alfa/uso.js");
    expect(l.instalados.map((p) => p.id)).toEqual(["beta"]);
    expect(l.origem.commit).toBe(git(fonte, "rev-parse", "HEAD"));
  });
});

describe("correções da revisão", () => {
  it("1: pasta de um plugin apagada à mão + --plugins outro: o índice não importa o que falta, e o resumo avisa", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa"], fonte });
    rmSync(join(casa, "mods/jsmd-herdr/plugins/alfa"), { recursive: true });
    const r = instalarPlugins({ casa, nomes: ["beta"], fonte });
    expect(ler(casa, INDICE)).toBe(gerarIndice(["beta"]));
    expect(r.foraDoIndice).toEqual(["alfa"]);
  });

  it("3: um plugin chamado indice não apaga o índice ao ser removido nem ao ser atualizado", () => {
    escrever(fonte, "mod/jsmd-herdr/plugins/indice/plugin.json", manifesto("indice"));
    escrever(fonte, "mod/jsmd-herdr/plugins/indice/plugin.js", "export default { id: 'indice' };\n");
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["indice", "alfa"], fonte });
    instalarPlugins({ casa, nomes: ["indice"], fonte });
    expect(ler(casa, INDICE)).toBe(gerarIndice(["alfa", "indice"]));
    removerPlugins({ casa, nomes: ["indice"] });
    expect(ler(casa, INDICE)).toBe(gerarIndice(["alfa"]));
    expect(JSON.parse(ler(casa, REGISTRO_P)).arquivos[INDICE].dono).toBe(":indice");
  });

  it("3: o registro antigo, com o índice de dono indice, é lido como do índice", () => {
    instalar({ casa, fonte });
    const reg = JSON.parse(ler(casa, REGISTRO_P));
    reg.arquivos[INDICE].dono = "indice";
    escrever(casa, REGISTRO_P, JSON.stringify(reg));
    instalarPlugins({ casa, nomes: ["alfa"], fonte });
    expect(JSON.parse(ler(casa, REGISTRO_P)).arquivos[INDICE].dono).toBe(":indice");
    expect(ler(casa, INDICE)).toBe(gerarIndice(["alfa"]));
  });

  it("4: arquivos órfãos (registro já sem o plugin, de uma remoção que caiu no meio): --remover-plugins aceita o dono, e a reinstalação os solta", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa", "beta"], fonte });
    // o estado de uma queda depois de gravar o registro e antes de apagar os arquivos
    const reg = JSON.parse(ler(casa, REGISTRO_P));
    delete reg.plugins.alfa;
    delete reg.plugins.beta;
    escrever(casa, REGISTRO_P, JSON.stringify(reg));
    escrever(casa, INDICE, gerarIndice([]));
    reg.arquivos[INDICE].hash = sha(gerarIndice([]));
    escrever(casa, REGISTRO_P, JSON.stringify(reg));
    expect(removerPlugins({ casa, nomes: ["alfa"] }).removidos).toHaveLength(3);
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/alfa"))).toBe(false);
    const r = instalar({ casa, fonte });
    expect(r.plugins.removidos.sort()).toEqual(["mods/jsmd-herdr/plugins/beta/plugin.js", "mods/jsmd-herdr/plugins/beta/plugin.json"]);
    expect(Object.values(JSON.parse(ler(casa, REGISTRO_P)).arquivos).map((a: any) => a.dono)).toEqual([":indice"]);
  });

  it("5: registro refeito e o índice no disco ainda importando o plugin: remover recusa sem apagar nada (salvo forcar)", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa", "beta"], fonte });
    writeFileSync(join(casa, REGISTRO_P), "{ lixo"); // ilegível: o próximo comando refaz o registro
    instalarPlugins({ casa, nomes: ["beta"], fonte });
    expect(ler(casa, INDICE)).toBe(gerarIndice(["alfa", "beta"])); // alheio para o registro novo: ficou
    const antes = foto(casa);
    expect(() => removerPlugins({ casa, nomes: ["beta"] })).toThrow(/índice/);
    expect(foto(casa)).toEqual(antes);
    removerPlugins({ casa, nomes: ["beta"], forcar: true });
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/beta"))).toBe(false);
    expect(ler(casa, INDICE)).not.toContain("./beta/plugin.js");
  });

  it("6: casa com o núcleo antigo (sem lib/registro.js): --plugins recusa e manda reinstalar o mod antes; a migração segue valendo", () => {
    escrever(casa, "mods/jsmd-herdr/main.js", "main v0");
    escrever(casa, "data/jsmd-herdr-mod/instalado.json", JSON.stringify({ versao: 1, arquivos: { "mods/jsmd-herdr/main.js": sha("main v0") } }));
    expect(() => instalarPlugins({ casa, nomes: ["alfa"], fonte })).toThrow(/reinstale o mod/);
    expect(existsSync(join(casa, REGISTRO_P))).toBe(false);
    escrever(fonte, "mod/jsmd-herdr/lib/registro.js", "registro");
    expect(instalar({ casa, fonte }).plugins.migrados).toEqual(["alfa", "esperas"]);
  });
});

describe("reinstalar o mod preserva plugins/", () => {
  it("os plugins instalados ficam (e seguem a fonte), o índice continua com eles; um arquivo editado fica", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa"], fonte });
    escrever(casa, "mods/jsmd-herdr/plugins/alfa/plugin.json", "editado");
    escrever(fonte, "mod/jsmd-herdr/main.js", "main v2");
    escrever(fonte, "mod/jsmd-herdr/plugins/alfa/plugin.js", "export default { id: 'alfa', v: 2 };\n");
    const r = instalar({ casa, fonte });
    expect(r.atualizados).toEqual(["mods/jsmd-herdr/main.js"]);
    expect(r.plugins.atualizados).toEqual(["mods/jsmd-herdr/plugins/alfa/plugin.js"]);
    expect(r.plugins.preservados).toEqual(["mods/jsmd-herdr/plugins/alfa/plugin.json"]);
    expect(r.plugins.indice).toBe("igual");
    expect(ler(casa, "mods/jsmd-herdr/plugins/alfa/uso.js")).toBe("export const x = 1;\n");
    expect(ler(casa, "mods/jsmd-herdr/plugins/alfa/plugin.json")).toBe("editado");
    expect(ler(casa, INDICE)).toBe(gerarIndice(["alfa"]));
    // e rodar de novo não mexe em nada
    const r2 = instalar({ casa, fonte });
    expect(r2.plugins).toEqual({ instalados: [], atualizados: [], preservados: ["mods/jsmd-herdr/plugins/alfa/plugin.json"], removidos: [], indice: "igual" });
  });

  it("índice editado à mão fica (aviso); com forcar volta a ser o gerado, com a cópia antiga ao lado", () => {
    instalar({ casa, fonte });
    escrever(casa, INDICE, "// meu índice\nexport const PLUGINS = [];\n");
    expect(instalar({ casa, fonte }).plugins.indice).toBe("preservado");
    expect(instalar({ casa, fonte, forcar: true }).plugins.indice).toBe("gravado");
    expect(ler(casa, INDICE)).toBe(gerarIndice([]));
    expect(arvore(join(casa, "mods/jsmd-herdr/plugins")).some((f) => f.startsWith("indice.js.antes-"))).toBe(true);
  });

  it("remover com o índice editado à mão: recusa sem tirar nada (o import ficaria pendente); com forcar, remove", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa"], fonte });
    escrever(casa, INDICE, `${gerarIndice(["alfa"])}// minha nota\n`);
    const antes = foto(casa);
    expect(() => removerPlugins({ casa, nomes: ["alfa"] })).toThrow(/editado/);
    expect(foto(casa)).toEqual(antes);
    expect(removerPlugins({ casa, nomes: ["alfa"], forcar: true }).removidos).toHaveLength(3);
    expect(ler(casa, INDICE)).toBe(gerarIndice([]));
  });

  it("desinstalar o mod tira os plugins (índice primeiro), o registro dos plugins e deixa só o editado", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa", "beta"], fonte });
    escrever(casa, "mods/jsmd-herdr/plugins/beta/plugin.js", "editado");
    const d = desinstalar({ casa });
    expect(d.removidos).toContain(INDICE);
    expect(d.removidos).toContain("mods/jsmd-herdr/plugins/alfa/uso.js");
    expect(d.ficaram).toEqual(["mods/jsmd-herdr/plugins/beta/plugin.js"]);
    expect(arvore(casa)).toEqual(["mods/jsmd-herdr/plugins/beta/plugin.js"]);
  });
});

describe("migração: a casa que já tinha o mod", () => {
  /** Uma casa com o mod de antes dos plugins: instalado.json, sem plugins.json, e o shared.json do herdr-app. */
  function casaAntiga(shared: Record<string, unknown> | null) {
    escrever(casa, "mods/jsmd-herdr/main.js", "main v0");
    escrever(casa, "data/jsmd-herdr-mod/instalado.json", JSON.stringify({ versao: 1, arquivos: { "mods/jsmd-herdr/main.js": sha("main v0") } }));
    if (shared) escrever(casa, "shared.json", JSON.stringify(shared));
  }

  it("sem configuração (tudo aparecia por padrão): todos os plugins de provedor, e as esperas", () => {
    casaAntiga(null);
    const r = instalar({ casa, fonte });
    expect(r.plugins.migrados).toEqual(["alfa", "esperas"]);
    expect(ler(casa, INDICE)).toBe(gerarIndice(["alfa", "esperas"]));
  });

  it("provedor escondido fica fora; programa na equipe entra; o shared.json não muda; rodar de novo não migra outra vez", () => {
    const shared = {
      "frame.welcomed": "skipped",
      "jsmd-herdr.contas.config": { migrado: true, itens: { alfa: { visivel: false, quotas: [{ id: "q", nome: "Q", usado: 1, limite: 2 }] } }, personalizados: [] },
      "jsmd-herdr.equipe": { v: 1, pastas: { p1: { provedores: ["claude", "beta"], trabalhadores: [{ programa: "beta", modelo: "m" }] } } },
    };
    casaAntiga(shared);
    const antes = readFileSync(join(casa, "shared.json"));
    const r = instalar({ casa, fonte });
    expect(r.plugins.migrados).toEqual(["beta"]);
    expect(readFileSync(join(casa, "shared.json")).equals(antes)).toBe(true);
    const r2 = instalar({ casa, fonte });
    expect(r2.plugins.migrados).toBeUndefined();
    expect(r2.plugins).toEqual({ instalados: [], atualizados: [], preservados: [], removidos: [], indice: "igual" });
    expect(readFileSync(join(casa, "shared.json")).equals(antes)).toBe(true);
  });

  it("casa nova (sem o mod antes) não migra: só o núcleo", () => {
    escrever(casa, "shared.json", "{}");
    expect(instalar({ casa, fonte }).plugins.migrados).toBeUndefined();
    expect(ler(casa, INDICE)).toBe(gerarIndice([]));
  });

  it("pluginsUsados: shared.json ilegível conta como sem configuração (nada se perde)", () => {
    escrever(casa, "shared.json", "{ lixo");
    expect(pluginsUsados(casa, [...pluginsDaFonte(fonte).values()].map((p) => p.manifesto))).toEqual(["alfa", "esperas"]);
  });
});

describe("migração condicional por dados (migrarComDados)", () => {
  beforeEach(() => {
    escrever(fonte, "mod/jsmd-herdr/plugins/gama/plugin.json", manifesto("gama", {
      provedores: [], programas: [], substitui: ["mods/jsmd-herdr/vistas/antigo.js"], migrarComDados: ["epicos"],
    }));
    escrever(fonte, "mod/jsmd-herdr/plugins/gama/plugin.js", "export default { id: 'gama' };\n");
  });

  function casaComSubstitui() {
    escrever(casa, "mods/jsmd-herdr/main.js", "main v0");
    escrever(casa, "mods/jsmd-herdr/vistas/antigo.js", "antigo v0");
    escrever(casa, "data/jsmd-herdr-mod/instalado.json", JSON.stringify({
      versao: 1,
      arquivos: {
        "mods/jsmd-herdr/main.js": sha("main v0"),
        "mods/jsmd-herdr/vistas/antigo.js": sha("antigo v0"),
      },
    }));
    escrever(casa, REGISTRO_P, JSON.stringify({ versao: 1, origem: null, plugins: {}, arquivos: {} }));
  }

  it("casa nova (sem instalação anterior e sem épicos) não liga o plugin", () => {
    const r = instalar({ casa, fonte });
    expect(r.plugins.migrados).toBeUndefined();
    expect(ler(casa, INDICE)).toBe(gerarIndice([]));
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/gama"))).toBe(false);
  });

  it("casa existente com arquivos de substitui e ao menos um .md em data/jsmd-herdr-mod/epicos/<pasta>/ liga o plugin na reinstalação", () => {
    casaComSubstitui();
    escrever(casa, "data/jsmd-herdr-mod/epicos/p-web/site.md", "# Site novo\n");
    const r = instalar({ casa, fonte });
    expect(r.plugins.migrados).toEqual(["gama"]);
    expect(r.removidos).toContain("mods/jsmd-herdr/vistas/antigo.js");
    expect(ler(casa, INDICE)).toBe(gerarIndice(["gama"]));
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/gama/plugin.js"))).toBe(true);
  });

  it("casa existente com arquivos de substitui, mas sem nenhum .md em epicos/, não liga o plugin", () => {
    casaComSubstitui();
    mkdirSync(join(casa, "data/jsmd-herdr-mod/epicos/p-web"), { recursive: true });
    escrever(casa, "data/jsmd-herdr-mod/epicos/p-web/site.lock", "123");
    escrever(casa, "data/jsmd-herdr-mod/epicos/p-web/nota.txt", "nao e epico");
    const r = instalar({ casa, fonte });
    expect(r.plugins.migrados).toBeUndefined();
    expect(ler(casa, INDICE)).toBe(gerarIndice([]));
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/gama"))).toBe(false);
  });

  it("após a migração, se o usuário remover o plugin, uma reinstalação seguinte do núcleo não o liga de novo", () => {
    casaComSubstitui();
    escrever(casa, "data/jsmd-herdr-mod/epicos/p-web/site.md", "# Site novo\n");
    expect(instalar({ casa, fonte }).plugins.migrados).toEqual(["gama"]);
    removerPlugins({ casa, nomes: ["gama"], fonte });
    expect(ler(casa, INDICE)).toBe(gerarIndice([]));
    expect(existsSync(join(casa, "data/jsmd-herdr-mod/epicos/p-web/site.md"))).toBe(true);

    const r2 = instalar({ casa, fonte });
    expect(r2.plugins.migrados).toBeUndefined();
    expect(ler(casa, INDICE)).toBe(gerarIndice([]));
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/gama"))).toBe(false);
  });

  it("plugin com substitui sem migrarComDados continua migrando sem dados; migrarComDados inválido não dispara", () => {
    escrever(fonte, "mod/jsmd-herdr/plugins/delta/plugin.json", manifesto("delta", {
      provedores: [], programas: [], substitui: ["mods/jsmd-herdr/vistas/antigo.js"],
    }));
    escrever(fonte, "mod/jsmd-herdr/plugins/delta/plugin.js", "export default { id: 'delta' };\n");
    escrever(fonte, "mod/jsmd-herdr/plugins/torto/plugin.json", manifesto("torto", {
      provedores: [], programas: [], substitui: ["mods/jsmd-herdr/vistas/antigo.js"], migrarComDados: ["../fora"],
    }));
    escrever(fonte, "mod/jsmd-herdr/plugins/torto/plugin.js", "export default { id: 'torto' };\n");
    casaComSubstitui();
    const r = instalar({ casa, fonte });
    expect(r.plugins.migrados).toEqual(["delta"]);
    expect(ler(casa, INDICE)).toBe(gerarIndice(["delta"]));
  });
});

describe("a fonte deste repositório", () => {
  it("oferece os plugins locais, inclusive os pets opcionais, cada um com plugin.json e plugin.js; o índice do repositório vem vazio", () => {
    const f = pluginsDaFonte(FONTE);
    expect([...f.keys()]).toEqual(["agy", "codex", "cursor", "deepseek", "editor", "escritorio", "esperas", "fireworks", "fluxo", "grok", "kiro", "pets", "portas"]);
    for (const [id, p] of f) if (p.manifesto.forma === "embutido") expect([...p.arquivos!.keys()]).toContain(`mods/jsmd-herdr/plugins/${id}/plugin.js`);
    expect(ler(FONTE, "mod/jsmd-herdr/plugins/indice.js")).toBe(gerarIndice([]));
  });

  // O mod como estava antes da MP (o pai do primeiro commit com plugins, ou HEAD enquanto a MP não foi commitada). O
  // repositório público começa num commit só, sem esse passado (scripts/publicar.ts): lá, o ensaio é pulado.
  // O caminho no histórico: antes do renome (D88) o mod se chamava agentshift.
  const ARQ = "mod/agentshift/lib/contas/codex.js";
  let base = spawnSync("git", ["-C", FONTE, "log", "--format=%H", "-1", "--", ARQ], { encoding: "utf8" }).stdout.trim();
  // depois do commit da MP, o último commit que mexe nele é o que o tira: o de antes é o pai
  if (base && spawnSync("git", ["-C", FONTE, "cat-file", "-e", `${base}:${ARQ}`]).status !== 0) base = `${base}^`;
  it.skipIf(!base)("ensaio da migração numa cópia, duas vezes: o mod do commit de antes dos plugins, a configuração de hoje, e a reinstalação", () => {
    const antigo = pasta("antigo");
    execFileSync("sh", ["-c", `git -C "${FONTE}" archive ${base} instalar.ts mod layouts | tar -x -C "${antigo}"`]);
    expect(existsSync(join(antigo, "mod/agentshift/lib/contas/codex.js"))).toBe(true);
    // instalado pelo instalador de então, como na casa de quem já usa
    execFileSync(process.execPath, [join(antigo, "instalar.ts"), "--casa", casa], { encoding: "utf8" });
    expect(existsSync(join(casa, "mods/agentshift/plugins"))).toBe(false);
    // o shared com o nome antigo: a casa ainda não subiu o mod com o nome novo
    const shared = {
      "agentshift.contas.config": { migrado: true, ordem: ["codex", "claude"], itens: { grok: { visivel: false }, fireworks: { visivel: false }, cursor: { visivel: false }, deepseek: { arquivo: "~/ds.key" } }, personalizados: [{ id: "openrouter", nome: "OpenRouter" }] },
      "agentshift.equipe": { v: 1, pastas: { p1: { provedores: ["claude", "cursor"], gestor: { programa: "cursor", modelo: "composer-2.5" } } } },
    };
    escrever(casa, "shared.json", JSON.stringify(shared));
    const antes = readFileSync(join(casa, "shared.json"));

    // como o CLI faz antes de instalar: a casa passa ao nome novo
    migrarNomeAntigo(casa);
    const r = instalar({ casa, fonte: FONTE });
    // grok e fireworks estavam escondidos; o cursor também, mas a equipe usa: entra. Portas e o editor eram do núcleo
    // antes da MP-b: viram plugins já instalados (os arquivos do editor ficam, agora do plugin).
    expect(r.plugins.migrados).toEqual(["agy", "codex", "cursor", "deepseek", "editor", "esperas", "kiro", "portas"]);
    // os leitores que viraram plugin saíram do núcleo da casa
    expect(r.removidos).toContain("mods/jsmd-herdr/lib/contas/codex.js");
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/codex/uso.mjs"))).toBe(true);
    expect(ler(casa, INDICE)).toBe(gerarIndice(["agy", "codex", "cursor", "deepseek", "esperas", "kiro", "portas"], ["jsmd-herdr-editor"]));
    expect(readFileSync(join(casa, "shared.json")).equals(antes)).toBe(true);

    const depois = foto(casa);
    const r2 = instalar({ casa, fonte: FONTE });
    expect(r2.plugins.migrados).toBeUndefined();
    expect([...r2.instalados, ...r2.atualizados, ...r2.removidos, ...r2.plugins.instalados, ...r2.plugins.atualizados, ...r2.plugins.removidos]).toEqual([]);
    expect(foto(casa)).toEqual(depois);
  });

  // G01b: o gestor e os épicos saíram do núcleo para o plugin `fluxo`. A casa de antes (o último commit com a vista
  // Épicos no núcleo) só ganha o plugin se tem épico gravado (`migrarComDados`, G01a); sem épico, ele fica de fora.
  const EPICOS_NO_NUCLEO = "mod/jsmd-herdr/vistas/epicos.js";
  let antesDoFluxo = spawnSync("git", ["-C", FONTE, "log", "--format=%H", "-1", "--", EPICOS_NO_NUCLEO], { encoding: "utf8" }).stdout.trim();
  if (antesDoFluxo && spawnSync("git", ["-C", FONTE, "cat-file", "-e", `${antesDoFluxo}:${EPICOS_NO_NUCLEO}`]).status !== 0) antesDoFluxo = `${antesDoFluxo}^`;
  const casaDeAntesDoFluxo = (comEpico: boolean) => {
    const antigo = pasta(`antes-do-fluxo-${comEpico}`);
    execFileSync("sh", ["-c", `git -C "${FONTE}" archive ${antesDoFluxo} instalar.ts mod layouts | tar -x -C "${antigo}"`]);
    const c = pasta(`casa-fluxo-${comEpico}`);
    execFileSync(process.execPath, [join(antigo, "instalar.ts"), "--casa", c], { encoding: "utf8" });
    expect(existsSync(join(c, "mods/jsmd-herdr/vistas/epicos.js"))).toBe(true);
    if (comEpico) escrever(c, "data/jsmd-herdr-mod/epicos/p1/loja.md", "---\nid: loja\ntitulo: Loja\n---\n");
    return c;
  };

  it.skipIf(!antesDoFluxo)("casa de antes do fluxo com épico gravado: o fluxo vira plugin instalado e os arquivos saem do núcleo", () => {
    const c = casaDeAntesDoFluxo(true);
    const r = instalar({ casa: c, fonte: FONTE });
    expect(r.plugins.migrados).toContain("fluxo");
    expect(r.removidos).toContain("mods/jsmd-herdr/vistas/epicos.js");
    expect(r.removidos).toContain("mods/jsmd-herdr/scripts/tickets.mjs");
    expect(existsSync(join(c, "mods/jsmd-herdr/plugins/fluxo/vista.js"))).toBe(true);
    expect(existsSync(join(c, "mods/jsmd-herdr/plugins/fluxo/tickets.mjs"))).toBe(true);
    expect(ler(c, INDICE)).toContain('import p_fluxo from "./fluxo/plugin.js";');
    expect(ler(c, "layouts/jsmd-herdr-mod.json")).toMatch(/"view":\s*"epicos"/);
    expect(ler(c, "data/jsmd-herdr-mod/epicos/p1/loja.md")).toContain("titulo: Loja");
  });

  it.skipIf(!antesDoFluxo)("casa de antes do fluxo sem épico: o fluxo fica de fora e nada dele sobra no núcleo", () => {
    const c = casaDeAntesDoFluxo(false);
    const r = instalar({ casa: c, fonte: FONTE });
    expect(r.plugins.migrados ?? []).not.toContain("fluxo");
    expect(existsSync(join(c, "mods/jsmd-herdr/vistas/epicos.js"))).toBe(false);
    expect(existsSync(join(c, "mods/jsmd-herdr/plugins/fluxo"))).toBe(false);
    expect(ler(c, "layouts/jsmd-herdr-mod.json")).not.toMatch(/"view":\s*"epicos"/);
  });
});

describe("CLI dos plugins", () => {
  const CLI = fileURLToPath(new URL("../instalar.ts", import.meta.url));
  // HOME e XDG descartáveis: o --listar-plugins confere o CLI e a configuração do skillshare (só stat), nunca os da pessoa
  const rodar = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", env: envDescartavel() });

  it("--plugins, --listar-plugins e --remover-plugins; nome desconhecido sai com 2 e o motivo", () => {
    expect(rodar("--casa", casa, "--fonte", fonte).status).toBe(0);
    const i = rodar("--casa", casa, "--fonte", fonte, "--plugins", "alfa,beta");
    expect(i.status, i.stderr).toBe(0);
    expect(i.stdout).toContain("5 instalados");
    const l = rodar("--casa", casa, "--fonte", fonte, "--listar-plugins");
    expect(JSON.parse(l.stdout).instalados.map((p: any) => p.id)).toEqual(["alfa", "beta"]);
    const x = rodar("--casa", casa, "--fonte", fonte, "--plugins", "zeta");
    expect(x.status).toBe(2);
    expect(x.stderr).toContain("zeta");
    const d = rodar("--casa", casa, "--remover-plugins", "alfa,beta");
    expect(d.status, d.stderr).toBe(0);
    expect(d.stdout).toContain("5 removidos");
    expect(rodar("--casa", casa, "--plugins", "alfa", "--desinstalar").status).toBe(2);
  });
});
