// A ponte do aviso de limite (HERDR-100, `lib/limites-do-mod.js`) montada pela barra: a vigia de 5 min lê só os
// provedores que podem avisar, avisa pelo `notify()` ao cruzar 80/90/95%, guarda o "já avisado" em arquivo e não
// repete depois de reiniciar. É também o teste do custo da vigia que o orçamento das vistas desliga (test/vistas.test.ts).
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { leitorDasContas } from "../../mod/jsmd-herdr/lib/contas-do-mod.js";
import { catalogo } from "../../mod/jsmd-herdr/lib/contas/config.js";
import { caminhosDe } from "../../mod/jsmd-herdr/lib/caminhos.js";
import { INTERVALO_MS, avaliarLimitesDoMod, zerarLimites } from "../../mod/jsmd-herdr/lib/limites-do-mod.js";
import { contagem, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";

const USAGE = readFileSync(new URL("../fixtures/contas/claude/usage.json", import.meta.url), "utf8");
const AGORA = Date.parse("2026-11-12T20:00:00Z");
const ARQUIVO = caminhosDe("/casa/.config/herdr-app").avisosDeLimite;
const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });
/** O argv que o `sh` limpo vai rodar (depois de -c, script, $0, pasta e segundos). */
const argvDe = (args: string[]) => args.slice(5);
const programaDe = (c: any) => {
  const a = argvDe(c.args);
  return String(a[0] === "node" ? a[1] : a[0]);
};
const execsDoClaude = () => fx.chamadas.exec.filter((c: any) => argvDe(c.args)[0] === "claude");
const sessao = (pct: number) => USAGE.replace("Current session: 14% used", `Current session: ${pct}% used`);
const soClaude = () => ({ itens: Object.fromEntries(catalogo().filter((p) => p.id !== "claude").map((p) => [p.id, { visivel: false }])) });

/** O claude responde cada leitura com o próximo percentual da lista (o último se repete). */
function claudeEm(...pcts: number[]) {
  let n = 0;
  fx.responder = (comando: string, args: string[]) => {
    if (comando === "sh" && argvDe(args)[0] === "claude") return ok(sessao(pcts[Math.min(n++, pcts.length - 1)]));
    return ok("");
  };
}

const barra = () => montar(JsmdHerdr, { props: { view: "barra" } });
let relogio = AGORA;
/** Um tique da vigia: o Date anda junto (a vigia compara a hora da última leitura). */
async function tique(m: ReturnType<typeof barra>, ms = INTERVALO_MS) {
  relogio += ms;
  vi.setSystemTime(relogio);
  await m.avancar(ms);
}
const estadoGravado = () => JSON.parse(fx.arquivos[ARQUIVO]);

beforeEach(() => {
  zerar();
  leitorDasContas.zerar();
  zerarLimites();
  vi.useFakeTimers({ toFake: ["Date"] });
  relogio = AGORA;
  vi.setSystemTime(AGORA);
  fx.compartilhado["jsmd-herdr.contas.config"] = soClaude();
});
afterEach(() => vi.useRealTimers());

describe("vigia dos limites", () => {
  it("o intervalo é de 5 min", () => {
    expect(INTERVALO_MS).toBe(300_000);
  });

  it("79% e depois 85%: um aviso só (Claude, 5 h, 80%, warning); 86% depois não repete; o arquivo guarda 80", async () => {
    claudeEm(79, 85, 86);
    const m = barra();
    await tique(m);
    await tique(m);
    expect(fx.chamadas.notify).toHaveLength(1);
    const n = fx.chamadas.notify[0];
    expect(n.title).toContain("Claude");
    expect(n.title).toContain("5 h");
    expect(n.body).toContain("80");
    expect(n.level).toBe("warning");
    await tique(m);
    expect(execsDoClaude()).toHaveLength(3);
    expect(fx.chamadas.notify).toHaveLength(1);
    expect(estadoGravado().itens["claude/5h"].limiar).toBe(80);
    expect(m.cx.erros).toEqual([]);
  });

  it("reiniciar: o arquivo com 80 já avisado e uma leitura a 92% avisa o 90 (sem o arquivo, só marcaria)", async () => {
    fx.arquivos[ARQUIVO] = JSON.stringify({ v: 1, itens: { "claude/5h": { limiar: 80, renovaEm: null } } });
    zerarLimites();
    claudeEm(92);
    const m = barra();
    await tique(m);
    expect(fx.chamadas.notify.map((n: any) => n.body)).toEqual([expect.stringContaining("passou de 90%")]);
    expect(estadoGravado().itens["claude/5h"].limiar).toBe(90);
  });

  it("reiniciar com o arquivo em 0 e uma leitura a 85% avisa o 80", async () => {
    fx.arquivos[ARQUIVO] = JSON.stringify({ v: 1, itens: { "claude/5h": { limiar: 0, renovaEm: null } } });
    claudeEm(85);
    const m = barra();
    await tique(m);
    expect(fx.chamadas.notify.map((n: any) => n.body)).toEqual([expect.stringContaining("passou de 80%")]);
  });

  it("primeira leitura já a 81%, sem arquivo: só marca", async () => {
    claudeEm(81);
    const m = barra();
    await tique(m);
    expect(execsDoClaude()).toHaveLength(1);
    expect(contagem("notify")).toBe(0);
    expect(estadoGravado().itens["claude/5h"].limiar).toBe(80);
  });

  it("agente oculto não avisa: o Claude lido a 85% e depois escondido não dá aviso", async () => {
    fx.arquivos[ARQUIVO] = JSON.stringify({ v: 1, itens: { "claude/5h": { limiar: 0, renovaEm: null } } });
    claudeEm(85);
    await leitorDasContas.pedir(["claude"]);
    fx.compartilhado["jsmd-herdr.contas.config"] = { itens: { ...soClaude().itens, claude: { visivel: false } } };
    await avaliarLimitesDoMod();
    expect(contagem("notify")).toBe(0);
    fx.compartilhado["jsmd-herdr.contas.config"] = soClaude();
    await avaliarLimitesDoMod();
    expect(contagem("notify")).toBe(1); // à mostra, a mesma leitura avisa
  });

  it("com os três limiares desligados, nada lê em 10 min", async () => {
    fx.compartilhado["jsmd-herdr.contas.config"] = { ...soClaude(), avisos: { desligados: [80, 90, 95] } };
    claudeEm(85);
    const m = barra();
    await tique(m);
    await tique(m);
    expect(contagem("exec")).toBe(0);
  });

  it("religar com tudo desligado não avisa atrasado (HERDR-143): 70, tudo desligado, 96 sem ler, o 95 religado só marca", async () => {
    const config = (desligados: number[]) => ({ ...soClaude(), avisos: { desligados } });
    claudeEm(70, 96);
    const m = barra();
    await tique(m); // 70 com o 95 ligado: marca 0
    expect(estadoGravado().itens["claude/5h"].limiar).toBe(0);
    fx.compartilhado["jsmd-herdr.contas.config"] = config([80, 90, 95]);
    await tique(m); // tudo desligado: não lê (a barra vai a 96 sem ninguém ver)
    expect(execsDoClaude()).toHaveLength(1);
    fx.compartilhado["jsmd-herdr.contas.config"] = config([80, 90]);
    await tique(m); // o 95 religado, ainda a 96: só marca
    expect(execsDoClaude()).toHaveLength(2);
    expect(contagem("notify")).toBe(0);
    expect(estadoGravado().itens["claude/5h"].limiar).toBe(95);
    await tique(m); // 96 de novo: nada
    expect(contagem("notify")).toBe(0);
  });

  it("religar depois de tudo desligado: a primeira avaliação só marca, e o cruzamento seguinte avisa (HERDR-143)", async () => {
    claudeEm(70, 85, 91);
    const m = barra();
    await tique(m);
    fx.compartilhado["jsmd-herdr.contas.config"] = { ...soClaude(), avisos: { desligados: [80, 90, 95] } };
    await tique(m);
    fx.compartilhado["jsmd-herdr.contas.config"] = soClaude();
    await tique(m); // 85, passou o 80 sem ninguém ver: só marca
    expect(contagem("notify")).toBe(0);
    await tique(m); // 91: avisa o 90
    expect(fx.chamadas.notify.map((n: any) => n.body)).toEqual([expect.stringContaining("passou de 90%")]);
  });

  it("tudo desligado com a vista Agentes lendo: o estado segue em dia e o cruzamento depois de religar avisa", async () => {
    claudeEm(70, 70, 85);
    const m = barra();
    await tique(m);
    fx.compartilhado["jsmd-herdr.contas.config"] = { ...soClaude(), avisos: { desligados: [80, 90, 95] } };
    await tique(m); // a vigia não lê
    await leitorDasContas.pedir(["claude"]); // a vista Agentes lê a 70 e avalia com tudo desligado
    await avaliarLimitesDoMod();
    fx.compartilhado["jsmd-herdr.contas.config"] = soClaude();
    await tique(m); // 85: cruzamento visto, avisa
    expect(fx.chamadas.notify.map((n: any) => n.body)).toEqual([expect.stringContaining("passou de 80%")]);
  });

  it("duas barras montadas: uma leitura do claude por tique", async () => {
    claudeEm(50);
    const a = barra();
    const b = barra();
    relogio += INTERVALO_MS;
    vi.setSystemTime(relogio);
    await a.avancar(INTERVALO_MS);
    await b.avancar(INTERVALO_MS);
    expect(execsDoClaude()).toHaveLength(1);
    relogio += INTERVALO_MS;
    vi.setSystemTime(relogio);
    await b.avancar(INTERVALO_MS);
    await a.avancar(INTERVALO_MS);
    expect(execsDoClaude()).toHaveLength(2);
  });

  it("com todos os plugins à mostra, o tique não lê a DeepSeek (saldo) nem as esperas", async () => {
    fx.compartilhado["jsmd-herdr.contas.config"] = {};
    fx.responder = () => ok("");
    const m = barra();
    await tique(m);
    const lidos = fx.chamadas.exec.map(programaDe);
    expect(lidos.length).toBeGreaterThan(0);
    expect(lidos.some((p: string) => /claude/.test(p))).toBe(true);
    expect(fx.chamadas.exec.some((c: any) => String(argvDe(c.args)[2] ?? "").includes("jsmd-herdr-deepseek"))).toBe(false);
    // as esperas leem os arquivos do delegate.sh
    expect(fx.chamadas.readTextFile.some((c: any) => /orchestration\/state/.test(c.caminho))).toBe(false);
  });

  it("cadência: a leitura leva 10 s e mesmo assim dois tiques dão duas leituras", async () => {
    let n = 0;
    fx.responder = (comando: string, args: string[]) => {
      if (comando === "sh" && argvDe(args)[0] === "claude") {
        relogio += 10_000;
        vi.setSystemTime(relogio);
        return ok(sessao(50 + n++));
      }
      return ok("");
    };
    const m = barra();
    await tique(m);
    await tique(m);
    expect(execsDoClaude()).toHaveLength(2);
  });

  it("uma leitura recente da vista Agentes faz o tique só avaliar, sem ler de novo", async () => {
    claudeEm(79, 85);
    const m = barra();
    vi.setSystemTime(AGORA + INTERVALO_MS - 60_000);
    await leitorDasContas.pedir(["claude"]);
    expect(execsDoClaude()).toHaveLength(1);
    await tique(m); // o tique chega 1 min depois da leitura: só avalia
    expect(execsDoClaude()).toHaveLength(1);
  });
});
