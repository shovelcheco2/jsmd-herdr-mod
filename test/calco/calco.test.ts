// Os calços não inventam API (nomes conferidos nos .d.ts) e se comportam como o herdr-app (relógio virtual, vigias,
// janela, comandos, registro de chamadas). Usam os calços pelo caminho, sem o alias: o alias é o mesmo arquivo.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import * as base from "./gpui-base.js";
import * as kit from "./gpui-kit.js";
import * as herdr from "./herdr.js";
import { CORES_DO_TEMA, fx, zerar } from "./herdr.js";
import { novoCx } from "./cx.js";
import { montar } from "./montar.ts";

const lerTipos = (n: string) => readFileSync(new URL(`../../tipos/${n}.d.ts`, import.meta.url), "utf8");

/** Os nomes exportados dentro de um `declare module "<nome>" { ... }` (até o próximo `declare module` de coluna 0). */
function exportadosDe(tipos: string, modulo: string): Set<string> {
  const ini = tipos.indexOf(`declare module "${modulo}" {`);
  const fim = tipos.indexOf("\ndeclare module", ini + 1);
  const corpo = tipos.slice(ini, fim < 0 ? undefined : fim);
  return new Set([...corpo.matchAll(/^\s*export (?:declare )?(?:abstract )?(?:function|const|class|let|var|namespace|interface|type) (\w+)/gm)].map((m) => m[1]));
}

describe("nomes do calço existem nos .d.ts", () => {
  const SO_DO_CALCO_HERDR = new Set([
    "fx", "zerar", "CORES_DO_TEMA", "contagem", "definirJanela", "definirProps", "definirLayout", "definirTema",
    "definirChecando", "comandar", "vigiasPendentes", "dispararVigia", "recusarVigia",
  ]);
  it("herdr", () => {
    const daApi = new Set([...lerTipos("herdr").matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => m[1]));
    expect(Object.keys(herdr).filter((k) => !SO_DO_CALCO_HERDR.has(k) && !daApi.has(k))).toEqual([]);
  });
  const AJUDAS_DO_TESTE = new Set(["Elemento", "textos", "texto", "achar", "estilo", "comTexto", "clicar", "clicarDireito", "apertar", "passar", "soltar", "sair", "entrar", "todos", "filhoValido", "novo"]);
  it("gpui-kit", () => {
    const daApi = exportadosDe(lerTipos("gpui-kit"), "gpui-kit");
    expect(Object.keys(kit).filter((k) => !AJUDAS_DO_TESTE.has(k) && !daApi.has(k))).toEqual([]);
  });
  it("gpui-base", () => {
    const daApi = exportadosDe(lerTipos("gpui-kit"), "gpui-base");
    expect(Object.keys(base).filter((k) => !daApi.has(k))).toEqual([]);
  });
  it("as cores nomeadas do tema são as do d.ts", () => {
    const doc = lerTipos("herdr").match(/Every theme color by name:([\s\S]*?)\*\/\s*export function theme/)![1].replace(/[\s*]+/g, " ");
    for (const c of CORES_DO_TEMA.filter((c) => !c.startsWith("ansi"))) expect(doc, c).toContain(c);
  });
});

beforeEach(() => zerar());

describe("relógio virtual", () => {
  it("every não usa timer de verdade e dispara em ordem de vencimento", () => {
    const cx = novoCx();
    const log: string[] = [];
    cx.timer.every(100, () => log.push("a"));
    cx.timer.every(250, () => log.push("b"));
    cx.timer.after(150, () => log.push("c"));
    expect(cx.timers.map((t: any) => [t.tipo, t.ms])).toEqual([["every", 100], ["every", 250], ["after", 150]]);
    cx.avancar(99);
    expect(log).toEqual([]);
    cx.avancar(1);
    expect(log).toEqual(["a"]);
    cx.avancar(400); // até 500: a@200,300,400,500 b@250,500 c@150
    expect(log).toEqual(["a", "c", "a", "b", "a", "a", "a", "b"]);
    expect(cx.agora).toBe(500);
    expect(cx.timers[0].disparos).toBe(5);
    expect(cx.timers[2].disparos).toBe(1);
  });
  it("timer cancelado não dispara e o cx.sleep anda com o relógio", async () => {
    const cx = novoCx();
    let n = 0;
    const t = cx.timer.every(10, () => n++);
    cx.avancar(25);
    t.cancel();
    cx.avancar(100);
    expect(n).toBe(2);
    let acordou = false;
    void cx.sleep(50).then(() => (acordou = true));
    cx.avancar(49);
    await cx.assentar();
    expect(acordou).toBe(false);
    cx.avancar(1);
    await cx.assentar();
    expect(acordou).toBe(true);
  });
});

describe("tarefas e assentar", () => {
  it("assentar espera chamadas do calço e não trava com tarefa em laço", async () => {
    const cx = novoCx();
    fx.responder = async () => {
      await new Promise((ok) => setTimeout(ok, 20));
      return { code: 0, stdout: "ok", stderr: "" };
    };
    let saida = "";
    cx.spawn(async () => void (saida = (await herdr.exec("echo", ["a"])).stdout));
    cx.spawn(async () => { for (;;) await herdr.nextCommand(); });
    await cx.assentar();
    expect(saida).toBe("ok");
  });
  it("erro de tarefa vai para assentar", async () => {
    const cx = novoCx();
    cx.spawn(async () => { throw new Error("quebrou"); });
    await expect(cx.assentar()).rejects.toThrow("quebrou");
  });
  it("conta notify", () => {
    const cx = novoCx();
    cx.notify();
    cx.notify();
    expect(cx.notificacoes).toBe(2);
    expect(cx.consumirNotificacoes()).toBe(2);
    expect(cx.consumirNotificacoes()).toBe(0);
  });
});

describe("cena do herdr", () => {
  it("janela, props, layout, shared, tema e checking configuráveis", () => {
    expect(herdr.window()).toMatchObject({ visible: true, active: true });
    herdr.definirJanela({ visible: false });
    expect(herdr.window()).toMatchObject({ visible: false, active: true });
    herdr.definirJanela(null);
    expect(herdr.window()).toBeNull();
    herdr.definirJanela({ visible: true });
    expect(herdr.window()?.visible).toBe(true);
    herdr.definirProps({ a: 1 });
    expect(herdr.props()).toEqual({ a: 1 });
    expect(herdr.layout()).toBeNull();
    herdr.definirLayout({ name: "x" });
    expect(herdr.layout()).toEqual({ name: "x" });
    expect(herdr.shared("k")).toBeUndefined();
    herdr.setShared("k", 3);
    expect(herdr.shared("k")).toBe(3);
    expect(herdr.checking()).toBe(false);
    herdr.definirChecando(true);
    expect(herdr.checking()).toBe(true);
    for (const c of CORES_DO_TEMA) expect(herdr.theme()[c], c).toMatch(/^#/);
    herdr.definirTema({ accent: "#ff0000" });
    expect(herdr.theme().accent).toBe("#ff0000");
  });
  it("registra e conta exec, hc, leituras, escritas, setShared, notify e run", async () => {
    fx.responder = (c: string, a: string[]) => ({ code: 0, stdout: `${c} ${a.join(" ")}`, stderr: "" });
    fx.arquivos["/a"] = "dentro";
    expect((await herdr.exec("git", ["status"], { cwd: "/r" })).stdout).toBe("git status");
    expect((await herdr.hc(["ls"])).stdout).toBe("hc ls");
    expect(await herdr.readTextFile("/a")).toBe("dentro");
    expect(await herdr.readTextFile("/nada")).toBeNull();
    fx.responderLeitura = (p: string) => `lido ${p}`;
    expect(await herdr.readTextFile("/b")).toBe("lido /b");
    await herdr.writeTextFile("/c", "x", null);
    herdr.setShared("k", 1);
    herdr.notify({ title: "t" } as any);
    herdr.run("space.new", { name: "n" });
    herdr.watchFolder("/p");
    expect(fx.chamadas.exec).toEqual([{ comando: "git", args: ["status"], opcoes: { cwd: "/r" } }]);
    expect(fx.chamadas.hc).toEqual([{ args: ["ls"] }]);
    expect(herdr.contagem("readTextFile")).toBe(3);
    expect(herdr.contagem("writeTextFile")).toBe(1);
    expect(fx.arquivos["/c"]).toBe("x");
    expect(fx.chamadas.setShared).toEqual([{ chave: "k", valor: 1 }]);
    expect(herdr.contagem("notify")).toBe(1);
    expect(fx.chamadas.run).toEqual([{ nome: "space.new", args: { name: "n" } }]);
    expect(herdr.contagem("watchFolder")).toBe(1);
  });
  it("writeTextFile recusa arquivo que mudou, quando pedido", async () => {
    fx.conferirEsperado = true;
    fx.arquivos["/a"] = "novo";
    await expect(herdr.writeTextFile("/a", "x", "velho")).rejects.toThrow("stale snapshot");
    await herdr.writeTextFile("/a", "x", "novo");
    expect(fx.arquivos["/a"]).toBe("x");
  });
  it("zerar volta tudo ao começo", () => {
    herdr.definirJanela(null);
    herdr.setShared("k", 1);
    herdr.run("a");
    herdr.watchFolder("/p");
    zerar();
    expect(herdr.window()).not.toBeNull();
    expect(herdr.shared("k")).toBeUndefined();
    expect(herdr.contagem("run")).toBe(0);
    expect(herdr.vigiasPendentes()).toEqual([]);
  });
});

describe("vigias de pasta", () => {
  it("dispara, cancela com [] e recusa", async () => {
    const a = herdr.watchFolder("/p");
    const b = herdr.watchFolder("/q");
    const c = herdr.watchFolder("/p");
    expect(herdr.vigiasPendentes()).toEqual(["/p", "/q", "/p"]);
    expect(herdr.dispararVigia("/p", ["/p/x"])).toBe(2);
    expect(await a).toEqual(["/p/x"]);
    expect(await c).toEqual(["/p/x"]);
    expect(herdr.vigiasPendentes()).toEqual(["/q"]);
    // cancel: resolve com [], sai da lista e é seguro de novo
    (b as any).cancel();
    (b as any).cancel();
    expect(await b).toEqual([]);
    expect(herdr.vigiasPendentes()).toEqual([]);
    const d = herdr.watchFolder("/r");
    const visto = d.then(() => "ok", (e: Error) => e.message);
    herdr.recusarVigia("/r", new Error("grande demais"));
    expect(await visto).toBe("grande demais");
    expect(herdr.vigiasPendentes()).toEqual([]);
  });
});

describe("nextCommand e comandar", () => {
  it("entrega ao que espera e guarda o que veio antes", async () => {
    const espera = herdr.nextCommand();
    herdr.comandar("a");
    expect(await espera).toBe("a");
    herdr.comandar("b");
    herdr.comandar("c");
    expect(await herdr.nextCommand()).toBe("b");
    expect(await herdr.nextCommand()).toBe("c");
  });
  it("o comando chega a todas as cópias que esperam, como na plataforma", async () => {
    const a = herdr.nextCommand();
    const b = herdr.nextCommand();
    herdr.comandar("git.atualizar");
    expect(await Promise.all([a, b])).toEqual(["git.atualizar", "git.atualizar"]);
  });
});

describe("montar", () => {
  class Relogio extends kit.View {
    init(_p: unknown, cx: any) {
      this.n = 0;
      this.t = cx.timer.every(1000, (cx: any) => {
        this.n++;
        cx.notify();
      });
      cx.spawn(async (cx: any) => {
        this.cmd = await herdr.nextCommand();
        cx.notify();
      });
    }
    n = 0;
    t: any;
    cmd = "";
    render() {
      return (kit.div() as any).child(`n=${this.n} cmd=${this.cmd}`).child(String(herdr.props().rotulo ?? ""));
    }
  }
  it("renderiza depois de cada notify quando está à vista", async () => {
    const m = montar(Relogio, { props: { rotulo: "R" } });
    expect(kit.texto(m.render())).toBe("n=0 cmd= R");
    expect(m.renders()).toBe(1);
    await m.avancar(2500);
    expect(m.vista.n).toBe(2);
    expect(kit.texto(m.ultimo())).toBe("n=2 cmd= R");
    herdr.comandar("alt-x");
    await m.assentar();
    expect(kit.texto(m.ultimo())).toContain("cmd=alt-x");
    await m.fechar();
    await m.avancar(5000);
    expect(m.vista.n).toBe(2);
  });
  it("cópia escondida não recebe render; ao mostrar, o que se acumulou aparece", async () => {
    const m = montar(Relogio, { aMostra: false });
    expect(herdr.window()?.visible).toBe(true); // painel oculto: a janela continua à vista
    await m.avancar(3000);
    expect(m.vista.n).toBe(3);
    expect(m.cx.notificacoes).toBe(3);
    expect(m.renders()).toBe(0);
    m.mostrar();
    expect(m.renders()).toBe(1);
    m.esconder("janela");
    expect(herdr.window()?.visible).toBe(false); // só a janela minimizada muda o `visible`
    await m.avancar(1000);
    expect(m.renders()).toBe(1);
    expect(kit.texto(m.render())).toContain("n=4");
  });
  it("ao reaparecer a plataforma desenha sempre, mesmo sem notify pendente", () => {
    const m = montar(Relogio);
    m.esconder("aba");
    m.mostrar();
    expect(m.renders()).toBe(1);
    expect(herdr.window()?.visible).toBe(true);
  });
});

describe("vida do cx (como a janela: o de uma chamada morre com ela; o de uma tarefa vive com ela)", () => {
  const VENCIDO = /cx is no longer valid: it was captured during an earlier call/;
  class Guarda extends kit.View {
    guardado: any;
    doRender: any;
    doClique: any;
    daTarefa: any;
    tarefaViva = false;
    init(_p: unknown, cx: any) {
      this.guardado = cx;
      cx.spawn(async (cx: any) => {
        this.daTarefa = cx;
        this.tarefaViva = true;
        await herdr.nextCommand();
        cx.notify(); // vale: a tarefa ainda vive
        this.tarefaViva = false;
      });
    }
    render(cx: any) {
      this.doRender = cx;
      return (kit.div() as any).id("raiz").on_click((_e: unknown, c: any) => (this.doClique = c, c.notify())).child("x");
    }
  }
  it("o cx do init, do render e do clique valem só durante a chamada", async () => {
    const m = montar(Guarda);
    expect(() => m.vista.guardado.notify()).toThrow(VENCIDO);
    const arvore = m.render();
    expect(() => m.vista.doRender.spawn(async () => {})).toThrow(VENCIDO);
    kit.clicar(arvore, "raiz", m.cx);
    expect(m.cx.notificacoes).toBe(1); // o notify dentro do clique valeu
    expect(() => m.vista.doClique.notify()).toThrow(VENCIDO);
    expect(() => m.vista.doClique.timer.after(1000, () => {})).toThrow(VENCIDO);
    // o erro também vai para `erros`, para não sumir quando quem chamou engole (como o alocador de vigias)
    await expect(m.cx.assentar()).rejects.toThrow(VENCIDO);
    m.cx.erros.length = 0;
  });
  it("o cx da tarefa vale depois do await, enquanto ela vive, e morre quando ela acaba", async () => {
    const m = montar(Guarda);
    await m.assentar();
    expect(m.vista.tarefaViva).toBe(true);
    herdr.comandar("x");
    await m.assentar();
    expect(m.vista.tarefaViva).toBe(false);
    expect(m.cx.notificacoes).toBe(1);
    expect(() => m.vista.daTarefa.notify()).toThrow(VENCIDO);
    m.cx.erros.length = 0;
  });
  it("o cx do timer vale no disparo (e até a promessa que ele devolve acabar)", async () => {
    const cx = novoCx();
    let doTimer: any;
    cx.timer.after(1000, async (c: any) => {
      doTimer = c;
      await herdr.nextCommand();
      c.notify();
    });
    cx.avancar(1000);
    herdr.comandar("y");
    await cx.assentar();
    expect(cx.notificacoes).toBe(1);
    expect(() => doTimer.notify()).toThrow(VENCIDO);
    cx.erros.length = 0;
  });
  it("um objeto montado à mão pelo teste (não o dono) passa como está", () => {
    let recebido: any;
    const el: any = (kit.div() as any).id("a").on_click((_e: unknown, c: any) => (recebido = c));
    const meu = { stop_propagation() {} };
    kit.clicar(el, "a", meu);
    expect(recebido).toBe(meu);
  });
});
