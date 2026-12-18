// O que a vista Contas desenha a partir da configuração e das leituras: barras, esgotado, espera, linha e resumo.
import { describe, expect, it } from "vitest";
import {
  alternarNaLinha, barrasDaLinha, barrasDoProvedor, crachasVisiveis, dicaDoCracha, formatarValorQuota, idade, idsParaLer, montarCrachas, pilulas,
  agentesPorConta, anelDoUso, etiquetasDoTopo, limitesRecolhidos, ordenarPorUso, quandoRenova, resumoParaShared, rotuloDaRenovacao, textoDoSaldo,
} from "../../../mod/jsmd-herdr/lib/contas/apresentacao.js";

const AGORA = new Date(2026, 10, 30, 12, 0).getTime();
const H = 3_600_000;

describe("barras e textos", () => {
  it("janelas viram barras em %; a que já renovou volta a 0; quotas com valor na unidade", () => {
    const b = barrasDoProvedor(
      [{ nome: "five_hour", uso: 0.42, renovaEm: AGORA + H }, { nome: "seven_day", uso: 1, renovaEm: AGORA - 1 }, { nome: "x", uso: "?" }],
      [{ id: "q", nome: "Saldo", usado: 5, limite: 20, unidade: "US$" }, { id: "r", nome: "Ruim", usado: 1, limite: 0 }],
      AGORA,
    );
    expect(b).toEqual([
      { id: "5h", rotulo: "5h", uso: 42, renovaEm: AGORA + H, detalhe: null, extra: false, manual: false, origem: "janela" },
      { id: "7d", rotulo: "7d", uso: 0, renovaEm: null, detalhe: null, extra: false, manual: false, origem: "janela" },
      { id: "q", rotulo: "Saldo", uso: 25, renovaEm: null, detalhe: "US$ 5 / 20", extra: false, manual: true, origem: "quota" },
    ]);
  });

  it("valor da quota na unidade digitada (D63): moeda só em quota manual", () => {
    expect(formatarValorQuota(3.5, 20, "BRL")).toBe("R$ 3,50 / 20");
    expect(formatarValorQuota(120000, 1000000, "tokens")).toBe("120k / 1M tok");
    expect(formatarValorQuota(3, 10, "créditos")).toBe("3/10 créditos");
    expect(formatarValorQuota(20, 100, "%")).toBeNull();
    expect(formatarValorQuota(1, 2, undefined)).toBe("1/2");
  });

  it("renovação: hora no mesmo dia, dia da semana na semana, DD/MM depois; idade", () => {
    expect(rotuloDaRenovacao(new Date(2026, 10, 30, 18, 5).getTime(), AGORA)).toBe("18:05");
    expect(rotuloDaRenovacao(new Date(2026, 11, 2, 9, 0).getTime(), AGORA)).toBe("qua");
    expect(rotuloDaRenovacao(new Date(2026, 11, 25, 9, 0).getTime(), AGORA)).toBe("25/12");
    expect([idade(AGORA, AGORA), idade(AGORA - 5 * 60_000, AGORA), idade(AGORA - 3 * H, AGORA), idade(AGORA - 72 * H, AGORA)]).toEqual(["agora", "há 5 min", "há 3 h", "há 3 dias"]);
  });

  it("linha compacta: as escolhidas que existem; senão 5h e 7d; alfinete alterna com no máximo duas", () => {
    const c: any = { barras: [{ id: "5h", extra: false, uso: 1 }, { id: "7d", extra: false, uso: 2 }, { id: "fable", extra: true, uso: 100 }, { id: "x", extra: true, uso: 3 }] };
    expect(barrasDaLinha(c, undefined).map((b: any) => b.id)).toEqual(["5h", "7d"]);
    expect(barrasDaLinha(c, ["fable", "sumiu"]).map((b: any) => b.id)).toEqual(["fable"]);
    expect(barrasDaLinha({ barras: [c.barras[3], c.barras[2]] }, []).map((b: any) => b.id)).toEqual(["fable", "x"]);
    expect(alternarNaLinha(["5h", "7d"], "fable")).toEqual(["7d", "fable"]);
    expect(alternarNaLinha(["5h", "7d"], "5h")).toEqual(["7d"]);
  });
});

describe("crachás", () => {
  const leituras: Record<string, any> = {
    claude: {
      leitura: { janelas: [{ nome: "five_hour", uso: 0.3, renovaEm: AGORA + H }, { nome: "seven_day", uso: 0.7, renovaEm: AGORA + 50 * H }], porModelo: [{ nome: "Fable", uso: 1, renovaEm: AGORA + 50 * H }], lidoEm: AGORA },
      lidoEm: AGORA,
    },
    codex: { leitura: { janelas: [{ nome: "five_hour", uso: 1, renovaEm: AGORA + 2 * H }, { nome: "seven_day", uso: 0.5 }], lidoEm: AGORA - 3 * H }, lidoEm: AGORA },
    agy: { aviso: { tipo: "ausente", texto: "agy não encontrado" }, lidoEm: AGORA },
    kiro: { leitura: { janelas: [{ nome: "credit", rotulo: "créd", uso: 0.53, detalhe: "533/1000 créd" }], plano: "KIRO STUDENT", lidoEm: AGORA }, aviso: { tipo: "tempo", texto: "sem resposta em 20 s" }, lidoEm: AGORA },
    esperas: { esperas: { kiro: AGORA + H, cursor: AGORA - 1 }, lidoEm: AGORA },
  };
  const ver: any = (id: string) => leituras[id];
  const config = { itens: { fireworks: { visivel: false }, cursor: { quotas: [{ id: "s", nome: "Saldo", usado: 20, limite: 20, unidade: "R$" }] } }, personalizados: [{ nome: "OpenRouter" }] };

  it("cada estado: barras do leitor, esgotada, extra cheia, ausente, plano com aviso, espera, manual, sem fonte, sem leitura", () => {
    const cs = montarCrachas({ config, ver, lendo: ((id: string) => id === "grok") as any, agora: AGORA });
    const por = Object.fromEntries(cs.map((c) => [c.id, c]));
    expect(por.claude.barras.map((b: any) => [b.rotulo, b.uso, b.extra])).toEqual([["5h", 30, false], ["7d", 70, false], ["Fable", 100, true]]);
    expect(por.claude.esgotada).toBe(false);
    expect(pilulas(por.claude, AGORA)).toEqual([{ tipo: "cheia", texto: "Fable esgotado" }]);
    expect(por.codex.esgotada).toBe(true);
    expect(pilulas(por.codex, AGORA)[0]).toEqual({ tipo: "esgotada", texto: `esgotada até ${rotuloDaRenovacao(AGORA + 2 * H, AGORA)}` });
    expect(dicaDoCracha(por.codex, AGORA)).toContain("medido há 3 h");
    expect(por.agy).toMatchObject({ barras: [], linha: "agy não encontrado" });
    expect(por.kiro).toMatchObject({ plano: "KIRO STUDENT", linha: "KIRO STUDENT", esperaAte: AGORA + H });
    expect(dicaDoCracha(por.kiro, AGORA)).toContain("sem resposta em 20 s");
    expect(pilulas(por.kiro, AGORA).map((p: any) => p.tipo)).toEqual(["espera"]);
    expect(por.grok).toMatchObject({ linha: "lendo…", lendo: true });
    expect(por.cursor).toMatchObject({ fonte: "manual", esgotada: true, esperaAte: null, linha: "quotas manuais" });
    expect(por.cursor.barras[0].detalhe).toBe("R$ 20 / 20");
    expect(por.openrouter).toMatchObject({ linha: "sem fonte automática", barras: [] });
    expect(por.fireworks.visivel).toBe(false);
    expect(crachasVisiveis({ config, ver, agora: AGORA }).map((c) => c.id)).not.toContain("fireworks");
    expect(montarCrachas({ config: {}, agora: AGORA })[0]).toMatchObject({ id: "claude", linha: "ainda sem leitura" });
  });

  it("origem de cada barra: janela, teto por modelo ou quota (extra do CLI)", () => {
    const leit: any = {
      claude: { leitura: { janelas: [{ nome: "five_hour", uso: 0.3 }, { nome: "seven_day", uso: 0.7 }], porModelo: [{ nome: "Fable", uso: 0.2 }] }, lidoEm: AGORA },
      kiro: { leitura: { janelas: [{ nome: "credit", rotulo: "créd", uso: 0.5 }], quotasExtras: [{ id: "bonus", nome: "Bônus", usado: 1, limite: 10, auto: true }] }, lidoEm: AGORA },
    };
    const por = Object.fromEntries(montarCrachas({ config: {}, ver: ((id: string) => leit[id]) as any, agora: AGORA }).map((c) => [c.id, c]));
    expect(por.claude.barras.map((b: any) => b.origem)).toEqual(["janela", "janela", "modelo"]);
    expect(por.kiro.barras.map((b: any) => b.origem)).toEqual(["janela", "quota"]);
  });

  it("idsParaLer: só os visíveis com fonte automática, e as esperas se algum passa pelo delegate", () => {
    // na ordem de leitura: as baratas primeiro, as CLIs lentas no fim
    expect(idsParaLer({})).toEqual(["esperas", "grok", "codex", "deepseek", "claude", "kiro", "agy"]);
    expect(idsParaLer({ itens: { codex: { fonte: "manual" }, grok: { visivel: false }, deepseek: { visivel: false } } })).toEqual(["esperas", "claude", "kiro", "agy"]);
    const soClaude = { itens: Object.fromEntries(["codex", "agy", "kiro", "grok", "deepseek", "cursor", "fireworks"].map((id) => [id, { visivel: false }])) };
    expect(idsParaLer(soClaude)).toEqual(["claude"]);
  });

  it("DeepSeek: saldo em dinheiro na moeda da API, sem barra (não é limite, D63); sem chave, erro e permissão aberta", () => {
    const ds = (lido: any) => montarCrachas({ config: {}, ver: ((id: string) => (id === "deepseek" ? lido : undefined)) as any, agora: AGORA }).find((c) => c.id === "deepseek")!;
    const saldo = { saldos: [{ moeda: "CNY", total: 110, concedido: 10, recarregado: 100 }, { moeda: "USD", total: 0.5 }], disponivel: true, lidoEm: AGORA };
    let c: any = ds({ leitura: saldo, lidoEm: AGORA });
    expect(c).toMatchObject({ saldo: true, barras: [], esgotada: false, semChave: false, permissao: null, linha: "saldo 110,00 CNY · 0,50 USD" });
    expect(c.saldos).toEqual(saldo.saldos);
    expect(textoDoSaldo(c.saldos[0])).toBe("110,00 CNY (concedido 10,00 · recarregado 100,00)");
    expect(dicaDoCracha(c, AGORA)).toContain("saldo 110,00 CNY · 0,50 USD");
    expect(pilulas(c, AGORA)).toEqual([]);
    c = ds({ leitura: { ...saldo, disponivel: false }, permissao: "644", lidoEm: AGORA });
    expect(pilulas(c, AGORA)).toEqual([{ tipo: "sem-saldo", texto: "saldo insuficiente para a API" }, { tipo: "permissao", texto: "chave com permissão 644: use chmod 600" }]);
    c = ds({ aviso: { tipo: "sem-chave", texto: "sem chave da DeepSeek" }, lidoEm: AGORA });
    expect(c).toMatchObject({ semChave: true, saldos: [], linha: "sem chave da DeepSeek" });
    expect(c.disponivel).toBeNull(); // sem saldo, null (não 0)
    // o arquivo sumiu depois de um saldo bom: o saldo antigo sai (as duas coisas se contradiriam)
    c = ds({ leitura: saldo, aviso: { tipo: "sem-chave", texto: "sem chave da DeepSeek" }, lidoEm: AGORA });
    expect(c).toMatchObject({ semChave: true, saldos: [], disponivel: null, linha: "sem chave da DeepSeek", vistoEm: null });
    c = ds({ aviso: { tipo: "erro", texto: "a DeepSeek recusou a chave (401): confira o arquivo da chave" }, lidoEm: AGORA });
    expect(c).toMatchObject({ semChave: false, linha: "a DeepSeek recusou a chave (401): confira o arquivo da chave" });
    expect(ds(undefined)).toMatchObject({ linha: "ainda sem leitura", saldos: [] });
    // o resumo do shared leva só o estado, nunca o saldo
    expect(JSON.stringify(resumoParaShared([ds({ leitura: saldo, lidoEm: AGORA })], AGORA, AGORA))).not.toMatch(/110|CNY/);
  });

  it("resumo para o shared: pequeno, só os visíveis", () => {
    const r = resumoParaShared(montarCrachas({ config, ver, agora: AGORA }), AGORA, AGORA);
    expect(r.itens.find((i: any) => i.id === "codex")).toMatchObject({ id: "codex", nome: "Codex", uso: 100, esgotada: true, esperaAte: null, renova: AGORA + 2 * H });
    expect(r.itens.some((i: any) => i.id === "fireworks")).toBe(false);
    expect(JSON.stringify(r).length).toBeLessThan(2000);
  });
});

describe("etiquetas do topo", () => {
  const resumo = {
    v: 1,
    lidoEm: AGORA - H,
    itens: [
      { id: "claude", nome: "Claude", uso: 96, esgotada: false, esperaAte: null, renova: AGORA + 2 * H,
        barras: [{ rotulo: "5h", uso: 96, renova: AGORA + 2 * H }, { rotulo: "7d", uso: 55, renova: AGORA + 3 * 24 * H }] },
      { id: "jsmd", nome: "Claude JSMD", uso: 27, esgotada: false, esperaAte: null, renova: AGORA + 4 * H, barras: [{ rotulo: "5h", uso: 27, renova: AGORA + 4 * H }] },
      { id: "codex", nome: "Codex", uso: null, esgotada: false, esperaAte: null, renova: null },
    ],
  };

  it("uma etiqueta por conta; alerta e renovação só a partir de 90% ou esgotada", () => {
    const e = etiquetasDoTopo(resumo, AGORA);
    expect(e.map((x: any) => [x.nome, x.texto, x.alerta, x.renova])).toEqual([["Claude", "96%", true, "14:00"], ["Claude JSMD", "27%", false, null], ["Codex", "–", false, null]]);
    const esgotada = etiquetasDoTopo({ itens: [{ id: "x", nome: "X", uso: 40, esgotada: true, renova: AGORA + H }] }, AGORA)[0];
    expect([esgotada.alerta, esgotada.renova]).toEqual([true, "13:00"]);
  });

  it("recolhido só com a forma certa", () => {
    expect(limitesRecolhidos({ v: 1, recolhido: true })).toBe(true);
    expect([limitesRecolhidos(undefined), limitesRecolhidos({ recolhido: true }), limitesRecolhidos({ v: 1, recolhido: "sim" })]).toEqual([false, false, false]);
  });

  it("as duas janelas principais viram linhas; sem barras, nenhuma", () => {
    const [claude, , codex] = etiquetasDoTopo(resumo, AGORA);
    expect(claude.linhas).toEqual([{ rotulo: "5h", uso: 96, renova: "em 2 h" }, { rotulo: "Semana", uso: 55, renova: "qui, 12:00" }]);
    expect(claude.lido).toBe("lido às 11:00");
    expect(codex.linhas).toEqual([]);
  });

  it("a dica traz cada janela, a renovação e quando foi lido", () => {
    const [claude, , codex] = etiquetasDoTopo(resumo, AGORA);
    expect(claude.dica).toBe("Claude: 5h 96% (renova 14:00) · 7d 55% (renova qui) · lido às 11:00. Clique para abrir Agentes.");
    expect(codex.dica).toBe("Codex: sem leitura ainda · lido às 11:00. Clique para abrir Agentes.");
  });

  it("resumo vazio ou antigo, sem barras, não quebra", () => {
    expect(etiquetasDoTopo(null, AGORA)).toEqual([]);
    expect(etiquetasDoTopo({ itens: [{ id: "x", nome: "X", uso: 40, esgotada: false, renova: null }] }, AGORA)[0].dica).toBe("X: 40%. Clique para abrir Agentes.");
  });
});

describe("ordem por uso e anel", () => {
  const contas = [{ id: "claude" }, { id: "codex", agente: "codex" }, { id: "proprio-jsmd", proprio: { id: "jsmd", base: "claude" } }];

  it("conta os agentes abertos por conta; o próprio vai para a dele, não para a base", () => {
    const n = agentesPorConta([
      { programa: "claude", proprio: "jsmd" }, { programa: "claude", proprio: "jsmd" }, { programa: "codex" }, { programa: "claude" }, { programa: "nvim" },
    ], contas);
    expect([...n]).toEqual([["proprio-jsmd", 2], ["codex", 1], ["claude", 1]]);
  });

  it("mais agentes primeiro; empate fica na ordem de antes", () => {
    const e = [{ id: "claude" }, { id: "codex" }, { id: "proprio-jsmd" }] as any;
    expect(ordenarPorUso(e, new Map([["proprio-jsmd", 3], ["codex", 1]])).map((x: any) => x.id)).toEqual(["proprio-jsmd", "codex", "claude"]);
    expect(ordenarPorUso(e, new Map()).map((x: any) => x.id)).toEqual(["claude", "codex", "proprio-jsmd"]);
  });

  it("o anel arredonda para 5% e fica entre 0 e 100", () => {
    expect([anelDoUso(96), anelDoUso(12), anelDoUso(null), anelDoUso(130), anelDoUso(2)]).toEqual(["anel/095", "anel/010", "anel/000", "anel/100", "anel/000"]);
  });
});

describe("quando renova", () => {
  it("relativo dentro de um dia; dia e hora depois", () => {
    expect([quandoRenova(AGORA + 89 * 60_000, AGORA), quandoRenova(AGORA + 2 * H, AGORA), quandoRenova(AGORA + 5 * 60_000, AGORA)]).toEqual(["em 1 h 29 min", "em 2 h", "em 5 min"]);
    expect(quandoRenova(AGORA + 3 * 24 * H + 6 * H, AGORA)).toBe("qui, 18:00");
  });
});

