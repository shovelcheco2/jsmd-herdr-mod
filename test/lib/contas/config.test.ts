// Configuração das contas (ordem, visibilidade, fonte, quotas manuais, linha), a migração do provedores.json antigo e
// o leitor único (fila sem repetição, descarte de resposta atrasada).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  adicionarProvedor, alternarLimiar, alternarVisivel, definirArquivoDaChave, limiaresLigados, definirFonte, definirLinha, moverProvedor, normalizarConfig, provedores, removerProvedor, removerQuota, salvarQuota,
} from "../../../mod/jsmd-herdr/lib/contas/config.js";
import { criarLeitorDeContas } from "../../../mod/jsmd-herdr/lib/contas/leitor.js";
import { migrar, origemDaMigracao } from "../../../mod/jsmd-herdr/lib/contas/migracao.js";

const ANTIGO = readFileSync(new URL("../../fixtures/contas/provedores.json", import.meta.url), "utf8");

describe("configuração", () => {
  it("avisos de limite: 80/90/95 ligados por padrão, cada um alterna, e só limiares válidos ficam", () => {
    const c = normalizarConfig({});
    expect(limiaresLigados(c)).toEqual([80, 90, 95]);
    expect(c).not.toHaveProperty("avisos");
    const sem90 = alternarLimiar(c, 90);
    expect(sem90.avisos).toEqual({ desligados: [90] });
    expect(limiaresLigados(sem90)).toEqual([80, 95]);
    expect(alternarLimiar(sem90, 90)).not.toHaveProperty("avisos");
    expect(normalizarConfig({ avisos: { desligados: [95, 85, "x", 80, 95] } }).avisos).toEqual({ desligados: [80, 95] });
    expect(normalizarConfig({ avisos: { desligados: [] } })).not.toHaveProperty("avisos");
    expect(alternarLimiar(c, 85)).toEqual(c);
  });

  it("normaliza: campos inválidos somem, o modo antigo vira fonte, ids desconhecidos e repetidos saem", () => {
    const c = normalizarConfig({
      itens: { codex: { modo: "assinatura", lixo: 1 }, kiro: { visivel: "sim", quotas: [{ nome: "", limite: 1 }, { nome: "A", usado: -1, limite: 2 }] }, fantasma: { visivel: false } },
      personalizados: [{ nome: "Claude" }, { nome: "Open Router" }, { nome: "open router" }, "x"],
      ordem: ["codex", "codex", "nada", 3],
      linha: { codex: ["5h", "7d", "3rd"], kiro: "x" },
      migrado: "sim",
    });
    expect(c).toEqual({ itens: { codex: { fonte: "auto" } }, personalizados: [{ id: "open-router", nome: "Open Router" }], ordem: ["codex"], linha: { codex: ["5h", "7d"] } });
    expect(normalizarConfig(null)).toEqual({ itens: {}, personalizados: [] });
    expect(normalizarConfig([1])).toEqual({ itens: {}, personalizados: [] });
  });

  it("provedores: catálogo com a DeepSeek (saldo, decisão de 2026-12-04), personalizados, ordem e o que cada um tem", () => {
    const lista = provedores({ ordem: ["kiro"], personalizados: [{ nome: "OpenRouter" }], itens: { cursor: { visivel: false }, claude: { fonte: "manual" }, fireworks: { fonte: "auto" } } });
    expect(lista.map((p) => p.id)).toEqual(["kiro", "claude", "codex", "agy", "grok", "deepseek", "cursor", "fireworks", "openrouter"]);
    expect(lista.find((p) => p.id === "claude")!.fonte).toBe("manual");
    expect(lista.find((p) => p.id === "fireworks")!.fonte).toBe("manual"); // sem leitor: sempre manual
    expect(lista.find((p) => p.id === "cursor")!.visivel).toBe(false);
    expect(lista.find((p) => p.id === "deepseek")).toMatchObject({ nome: "DeepSeek", leitor: true, saldo: true, fonte: "auto", visivel: true, arquivo: null });
  });

  it("DeepSeek: o arquivo da chave é só da DeepSeek, absoluto ou ~/; vazio volta ao padrão; a chave nunca mora na configuração", () => {
    let r: any = definirArquivoDaChave({}, "deepseek", " ~/chaves/ds.key ");
    expect(r).toEqual({ config: { itens: { deepseek: { arquivo: "~/chaves/ds.key" } }, personalizados: [] }, erro: null });
    expect(provedores(r.config).find((p) => p.id === "deepseek")!.arquivo).toBe("~/chaves/ds.key");
    expect(definirArquivoDaChave(r.config, "deepseek", "relativo.key").erro).toMatch(/absoluto/);
    expect(definirArquivoDaChave(r.config, "deepseek", "relativo.key").config).toEqual(r.config);
    r = definirArquivoDaChave(r.config, "deepseek", "");
    expect(r.config.itens).toEqual({});
    // normalizar: só a DeepSeek guarda arquivo, e só caminho válido
    expect(normalizarConfig({ itens: { deepseek: { arquivo: "x" }, codex: { arquivo: "/a" } } }).itens).toEqual({});
    expect(normalizarConfig({ itens: { deepseek: { arquivo: "/a/b.key", chave: "sk-x" } } }).itens).toEqual({ deepseek: { arquivo: "/a/b.key" } });
  });

  it("ações da engrenagem: mover, esconder, fonte, quota (unidade como digitada, D63), provedor e linha", () => {
    let c: any = moverProvedor({}, "codex", -1);
    expect(c.ordem!.slice(0, 2)).toEqual(["codex", "claude"]);
    expect(moverProvedor(c, "codex", -1)).toEqual(normalizarConfig(c)); // já é o primeiro
    c = alternarVisivel(c, "grok");
    expect(c.itens.grok.visivel).toBe(false);
    c = alternarVisivel(c, "grok");
    expect(c.itens.grok.visivel).toBe(true);
    c = definirFonte(c, "codex", "manual");
    expect((definirFonte(c, "cursor", "auto").itens as any).cursor).toBeUndefined();
    let r: any = salvarQuota(c, "codex", { nome: "Créditos", usado: "3,5", limite: "20", unidade: " créditos " });
    expect(r.erro).toBeNull();
    expect(r.config.itens.codex.quotas).toEqual([{ id: "creditos", nome: "Créditos", usado: 3.5, limite: 20, unidade: "créditos" }]);
    expect(salvarQuota(r.config, "codex", { nome: "x", limite: "0" }).erro).toMatch(/limite/);
    expect(salvarQuota(r.config, "codex", { nome: "x", usado: "-2", limite: "3" }).erro).toMatch(/usado/);
    r = salvarQuota(r.config, "codex", { id: "creditos", nome: "Créditos", usado: 4, limite: 20, unidade: "US$", renovaEm: "2027-01-01" });
    expect(r.config.itens.codex.quotas).toEqual([{ id: "creditos", nome: "Créditos", usado: 4, limite: 20, unidade: "US$", renovaEm: Date.parse("2027-01-01") }]);
    c = removerQuota(r.config, "codex", "creditos");
    expect(c.itens.codex).toEqual({ fonte: "manual" });
    const a = adicionarProvedor(c, "Open Router");
    expect(a.id).toBe("open-router");
    expect(adicionarProvedor(a.config, "open router").erro).toMatch(/Já existe/);
    expect(adicionarProvedor(a.config, "DeepSeek").erro).toMatch(/Já existe/);
    expect(adicionarProvedor(a.config, "  ").erro).toMatch(/Digite/);
    c = definirLinha(a.config, "open-router", ["a", "b", "c"]);
    expect(c.linha).toEqual({ "open-router": ["b", "c"] });
    c = removerProvedor(c, "open-router");
    expect(c.personalizados).toEqual([]);
    expect(c.linha).toBeUndefined();
    expect(removerProvedor(c, "claude")).toEqual(c); // do catálogo não sai
  });
});

describe("migração do provedores.json", () => {
  it("preserva ordem, visibilidade, fonte, nome e quotas manuais; ignora o legado (saldoApi, saldo da DeepSeek, chaves desconhecidas)", () => {
    const { config, mudou, aviso } = migrar(ANTIGO, undefined);
    expect(mudou).toBe(true);
    expect(aviso).toBeNull();
    expect(config).toEqual({
      itens: {
        cursor: { visivel: false },
        grok: { visivel: false, nome: "Grok (xAI)" },
        fireworks: { visivel: false, quotas: [{ id: "saldo", nome: "Saldo", usado: 3.5, limite: 20, unidade: "USD", renovaEm: 1798761600000 }] },
        codex: { fonte: "manual", quotas: [{ id: "tokens", nome: "Tokens", usado: 120000, limite: 1000000, unidade: "tokens" }] },
        claude: { fonte: "auto" },
      },
      personalizados: [{ id: "openrouter", nome: "OpenRouter" }],
      ordem: ["claude", "codex", "deepseek", "openrouter", "agy"],
      migrado: true,
    });
    expect(JSON.stringify(config)).not.toMatch(/saldoApi|campoVelho|versao|nao-existe/);
  });

  it("pode rodar duas vezes: a segunda não muda nada; o que a configuração nova já tem vale mais; a origem não muda", () => {
    const origem = ANTIGO;
    const um = migrar(origem, undefined).config;
    const dois = migrar(origem, um);
    expect(dois.config).toEqual(um);
    expect(dois.mudou).toBe(false);
    expect(origem).toBe(ANTIGO);
    const atual = { itens: { grok: { visivel: true } }, ordem: ["agy"] };
    const antes = JSON.stringify(atual);
    const m: any = migrar(origem, atual).config;
    expect(m.itens.grok).toEqual({ visivel: true, nome: "Grok (xAI)" });
    expect(m.ordem).toEqual(["agy"]);
    expect(JSON.stringify(atual)).toBe(antes);
  });

  it("origem ausente marca como migrado; inválida avisa e não muda o resto", () => {
    expect(migrar(null, undefined)).toEqual({ config: { itens: {}, personalizados: [], migrado: true }, mudou: true, aviso: null });
    const r = migrar("{lixo", { itens: { codex: { visivel: false } } });
    expect(r.config).toEqual({ itens: { codex: { visivel: false } }, personalizados: [], migrado: true });
    expect(r.aviso).toMatch(/não é JSON válido/);
    expect(origemDaMigracao("/home/x")).toBe("/home/x/.config/agentshift/provedores.json");
  });
});

describe("leitor único", () => {
  const adiado = () => {
    let ok!: (v: any) => void;
    const p = new Promise((r) => (ok = r));
    return { p, ok };
  };

  it("um de cada vez, na ordem; pedir o que já está na fila ou em voo não repete; cada um avisa ao chegar", async () => {
    const chamadas: string[] = [];
    const espera: Record<string, ReturnType<typeof adiado>> = { a: adiado(), b: adiado() };
    const l = criarLeitorDeContas({ fontes: { a: () => (chamadas.push("a"), espera.a.p), b: () => (chamadas.push("b"), espera.b.p) } as any, agora: () => 5 });
    const avisos: string[] = [];
    const p1 = l.pedir(["a", "b", "nao-tem"], (id: string) => avisos.push(`1:${id}`));
    const p2 = l.pedir(["b", "a"], (id: string) => avisos.push(`2:${id}`));
    expect(l.lendo("a") && l.lendo("b")).toBe(true);
    await Promise.resolve();
    expect(chamadas).toEqual(["a"]);
    espera.a.ok({ leitura: { janelas: [] } });
    await new Promise((r) => setImmediate(r));
    expect(chamadas).toEqual(["a", "b"]);
    espera.b.ok({ aviso: { tipo: "ausente", texto: "b não encontrado" } });
    await Promise.all([p1, p2]);
    expect(avisos).toEqual(["1:a", "2:a", "1:b", "2:b"]);
    expect(l.ver("a")).toEqual({ leitura: { janelas: [] }, lidoEm: 5 });
    expect(l.ver("b")?.aviso?.tipo).toBe("ausente");
    expect(l.ocupado()).toBe(false);
    expect(l.ultimaLeitura()).toBe(5);
  });

  it("descartar larga a fila; a resposta atrasada é ignorada; leitura que falha guarda a boa anterior; fonte que lança vira aviso", async () => {
    let n = 0;
    const lenta = adiado();
    const l = criarLeitorDeContas({
      fontes: {
        a: () => (++n === 1 ? lenta.p : Promise.resolve({ leitura: { n } })),
        b: async () => {
          throw new Error("boom");
        },
      } as any,
    });
    const p = l.pedir(["a"]);
    await Promise.resolve();
    l.descartar();
    await p; // quem esperava foi liberado
    await l.pedir(["a"]); // o laço novo lê de novo
    expect(l.ver("a")?.leitura).toEqual({ n: 2 });
    lenta.ok({ leitura: { n: 1 } }); // chega atrasada
    await new Promise((r) => setImmediate(r));
    expect(l.ver("a")?.leitura).toEqual({ n: 2 });
    await l.pedir(["b"]);
    expect(l.ver("b")?.aviso).toEqual({ tipo: "erro", texto: "falhou: boom" });
    const c = criarLeitorDeContas({ fontes: { a: async () => (++n % 2 ? { leitura: { ok: n } } : { aviso: { tipo: "tempo", texto: "sem resposta" } }) } as any });
    n = 0;
    await c.pedir(["a"]);
    await c.pedir(["a"]);
    expect(c.ver("a")).toMatchObject({ leitura: { ok: 1 }, aviso: { tipo: "tempo" } });
  });

  it("ocupadoHa mede a leitura presa; zerar esquece tudo", async () => {
    let t = 1000;
    const l = criarLeitorDeContas({ fontes: { a: () => new Promise(() => {}) } as any, agora: () => t });
    void l.pedir(["a"]);
    await Promise.resolve();
    t = 200_000;
    expect(l.ocupadoHa()).toBe(199_000);
    l.zerar();
    expect(l.ocupadoHa()).toBe(0);
    expect(l.ver("a")).toBeUndefined();
  });
});
