import { describe, expect, it } from "vitest";
import {
  ESPECIALIZACOES_PADRAO, garantirEspecializacoesPadrao, juntarPrompt, lerEspecializacao, lerEspecializacoes, escreverEspecializacao,
  resolverPerfilComEspecializacao,
} from "../../mod/jsmd-herdr/lib/especializacoes.js";

const PASTA = "/c/data/jsmd-herdr-mod/especializacoes";

/** Um io falso em memória: `arquivos` por nome, `existe` pela presença da pasta. */
function falso(arquivos: Record<string, string> | null) {
  const gravacoes: Array<[string, string]> = [];
  let tem = arquivos !== null;
  const guardado: Record<string, string> = { ...(arquivos ?? {}) };
  return {
    gravacoes,
    io: {
      existe: async (p: string) => (p === PASTA ? tem : false),
      listar: async () => Object.keys(guardado),
      ler: async (caminho: string) => {
        const nome = caminho.slice(caminho.lastIndexOf("/") + 1);
        if (!(nome in guardado)) throw new Error("não existe");
        return guardado[nome];
      },
      gravar: async (caminho: string, texto: string) => {
        gravacoes.push([caminho, texto]);
        guardado[caminho.slice(caminho.lastIndexOf("/") + 1)] = texto;
        tem = true;
      },
    },
  };
}

describe("especializações: os quatro padrões", () => {
  it("são dev, qa, pm e revisor, com nome, quando usar e prompt", () => {
    expect(ESPECIALIZACOES_PADRAO.map((e) => e.id)).toEqual(["dev", "qa", "pm", "revisor"]);
    for (const e of ESPECIALIZACOES_PADRAO) {
      expect(e.nome).not.toBe("");
      expect(e.quandoUsar).not.toBe("");
      expect(e.prompt.length).toBeGreaterThan(40);
      expect(["", "claude"]).toContain(e.programa);
      expect(e.modelo).toBe("");
      expect(e.esforco).toBe("");
    }
  });
  it("sem a pasta, a primeira leitura grava exatamente os quatro arquivos, que voltam iguais", async () => {
    const { io, gravacoes } = falso(null);
    await garantirEspecializacoesPadrao(io, PASTA);
    expect(gravacoes.map(([c]) => c).sort()).toEqual(["dev", "pm", "qa", "revisor"].map((i) => `${PASTA}/${i}.md`));
    for (const [caminho, texto] of gravacoes) {
      const id = caminho.slice(caminho.lastIndexOf("/") + 1, -3);
      const padrao = ESPECIALIZACOES_PADRAO.find((e) => e.id === id)!;
      expect(texto.startsWith("---\n")).toBe(true);
      expect(lerEspecializacao(texto, id)).toEqual(padrao);
    }
  });
  it("com a pasta vazia, nada é gravado", async () => {
    const { io, gravacoes } = falso({});
    await garantirEspecializacoesPadrao(io, PASTA);
    expect(gravacoes).toEqual([]);
  });
  it("com a pasta editada e sem o dev.md, nada é gravado: padrão apagado não volta", async () => {
    const { io, gravacoes } = falso({ "qa.md": "---\nid: qa\nnome: Meu QA\n---\nTexto meu." });
    await garantirEspecializacoesPadrao(io, PASTA);
    expect(gravacoes).toEqual([]);
    const lidas = await lerEspecializacoes(io, PASTA);
    expect(lidas.map((e: any) => e.id)).toEqual(["qa"]);
    expect(lidas[0].nome).toBe("Meu QA");
    expect(gravacoes).toEqual([]);
  });
  it("lerEspecializacoes grava os padrões na primeira leitura e devolve os quatro", async () => {
    const { io } = falso(null);
    const lidas = await lerEspecializacoes(io, PASTA);
    expect(lidas.map((e: any) => e.id).sort()).toEqual(["dev", "pm", "qa", "revisor"]);
  });
  it("arquivo ilegível ou com id proibido é pulado", async () => {
    const { io } = falso({ "dev.md": "---\nid: dev\n---\nx", "__proto__.md": "x", "constructor.md": "x", "prototype.md": "x", "notas.txt": "x" });
    const original = io.ler;
    io.ler = async (c: string) => {
      if (c.endsWith("dev.md")) throw new Error("sem acesso");
      return original(c);
    };
    expect(await lerEspecializacoes(io, PASTA)).toEqual([]);
  });
});

describe("especializações: ler e escrever", () => {
  it("lê o frontmatter e o corpo como prompt", () => {
    const e = lerEspecializacao("---\nid: qa\nnome: QA\nprograma: codex\nmodelo: gpt-5\nesforco: high\nquandoUsar: Testar\n---\n\nFaça isto.\n\nE aquilo.\n", "x");
    expect(e).toEqual({ id: "qa", nome: "QA", programa: "codex", modelo: "gpt-5", esforco: "high", quandoUsar: "Testar", prompt: "Faça isto.\n\nE aquilo." });
  });
  it("tolera texto sem frontmatter, campo estranho, '---' sem fechamento e lixo", () => {
    expect(lerEspecializacao("Só o prompt.", "dev")).toMatchObject({ id: "dev", prompt: "Só o prompt." });
    expect(lerEspecializacao("---\nid: pm\nfoo: bar\nlinha solta\n---\nCorpo", "x")).toMatchObject({ id: "pm", prompt: "Corpo" });
    expect(() => lerEspecializacao("---\nid: pm\nsem fim", "x")).not.toThrow();
    for (const lixo of [null, undefined, 42, {}, "", "\0\0", "---\n---\n---"]) expect(() => lerEspecializacao(lixo as any, "x")).not.toThrow();
    expect(lerEspecializacao(undefined as any, "dev")).toMatchObject({ id: "dev", prompt: "" });
  });
  it("id inválido ou proibido no frontmatter cai no id do arquivo", () => {
    expect(lerEspecializacao("---\nid: __proto__\n---\nx", "dev").id).toBe("dev");
    expect(lerEspecializacao("---\nid: A B\n---\nx", "dev").id).toBe("dev");
  });
  it("escrever e ler de novo devolve a mesma definição, inclusive com ':' e quebra de linha", () => {
    const esp = { id: "x1", nome: "Um: nome", programa: "claude", modelo: "opus", esforco: "high", quandoUsar: 'Com "aspas"\ne linha dois', prompt: "Linha 1\n\n---\n\nLinha 2" };
    expect(lerEspecializacao(escreverEspecializacao(esp), "x1")).toEqual(esp);
  });
});

describe("especializações: perfil e prompt", () => {
  const padrao = { programa: "claude", modelo: "sonnet", esforco: "medium" };
  it("pet > especialização > padrão da equipe, campo a campo", () => {
    const qa = { programa: "codex", modelo: "gpt-5", esforco: "" };
    expect(resolverPerfilComEspecializacao({ padrao, especializacao: qa, pet: { modelo: "o3" } })).toEqual({ programa: "codex", modelo: "o3", esforco: "medium" });
    expect(resolverPerfilComEspecializacao({ padrao, especializacao: qa })).toEqual({ programa: "codex", modelo: "gpt-5", esforco: "medium" });
    expect(resolverPerfilComEspecializacao({ padrao })).toEqual(padrao);
    expect(resolverPerfilComEspecializacao({ padrao, pet: { programa: " ", modelo: "" } })).toEqual(padrao);
  });
  it("o prompt junta especialização, pet e paraTrabalhadores, nessa ordem, sem partes vazias", () => {
    expect(juntarPrompt({ especializacao: { prompt: "ESP" }, pet: { prompt: "PET" }, paraTrabalhadores: "PARA" })).toBe("ESP\n\nPET\n\nPARA");
    expect(juntarPrompt({ especializacao: { prompt: "ESP" }, pet: { prompt: "  " }, paraTrabalhadores: "PARA" })).toBe("ESP\n\nPARA");
    expect(juntarPrompt({})).toBe("");
  });
  it("especialização qa, pet com modelo e prompt e paraTrabalhadores: o modelo é do pet e o prompt sai na ordem", () => {
    const qa = ESPECIALIZACOES_PADRAO.find((e: any) => e.id === "qa")!;
    const pet = { modelo: "haiku", prompt: "Fale como pirata." };
    expect(resolverPerfilComEspecializacao({ padrao, especializacao: qa, pet })).toEqual({ programa: "claude", modelo: "haiku", esforco: "medium" });
    expect(juntarPrompt({ especializacao: qa, pet, paraTrabalhadores: "Use TDD." })).toBe(`${qa.prompt}\n\nFale como pirata.\n\nUse TDD.`);
  });
});
