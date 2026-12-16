// Janela isolada do herdr-app para os testes: casa nova em $XDG_RUNTIME_DIR (prefixo `as-casa-`), core isolado,
// display virtual (xvfb-run) e sem Wayland. Nada na tela nem na casa do usuário.
//
// CUIDADO: `herdr-app status|ls|do|shot|check` sem HERDR_APP_HOME fala com a janela de verdade do usuário. Todo
// comando daqui passa pelo `cli()`, que sempre põe a casa isolada no ambiente.
import { execFile, execFileSync, spawn, type ChildProcess } from "node:child_process";
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { NucleoIsolado, Resultado } from "./nucleo.ts";

/** Há `xvfb-run` e `herdr-app` na máquina? Os testes de janela usam `describe.skipIf(!temBancadaDeJanela())`. */
export function temBancadaDeJanela(): boolean {
  try {
    execFileSync("sh", ["-c", "command -v xvfb-run && command -v herdr-app"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

// Variáveis que ligariam a janela de teste à tela ou à sessão do usuário. Sem o barramento da sessão, nenhum
// `notify-send` de verdade alcança a área de trabalho do usuário (no Xvfb a janela nunca está ativa, então todo
// aviso do mod vai ao sistema).
// O JSMD_HERDR_HERDR_APP (o herdr-app falso do test/setup.ts) também fica fora: o instalador rodado pela janela acha o
// herdr-app de verdade pelo processo pai (pesquisa 6.15).
const DE_TELA = /^(WAYLAND_DISPLAY|WAYLAND_SOCKET|DISPLAY|XAUTHORITY|HERDR_APP_HOME|DBUS_SESSION_BUS_ADDRESS|JSMD_HERDR_HERDR_APP)$/;

// O `notify-send` falso: grava cada chamada no log da casa, uma por linha, com os argumentos separados por \x1f.
const NOTIFY_SEND_FALSO = `#!/bin/sh
for a in "$@"; do printf '%s\\037' "$a"; done >> "$AS_NOTIFY_LOG"
printf '\\n' >> "$AS_NOTIFY_LOG"
`;

export type Janela = {
  casa: string;
  /** `herdr-app status`, já em JSON. */
  status(): Promise<any>;
  /** `herdr-app do <comando> [args]` (args = um objeto JSON). Lança com a saída de erro se o comando falhar. */
  fazer(comando: string, args?: Record<string, unknown>): Promise<string>;
  /** `herdr-app ls`, já em JSON. */
  ls(): Promise<any>;
  /** `herdr-app shot <arquivo>`: grava o PNG da janela e devolve o caminho. */
  captura(arquivo: string): Promise<string>;
  /** O que o herdr-app escreveu no log até agora. */
  log(): string;
  /** As chamadas ao `notify-send` falso da bancada, em ordem (argv de cada uma). */
  avisosDoSistema(): string[][];
  /** Aperta uma combinação no display virtual por XTEST (`"ctrl-alt-down"`, `"alt-2"`), com o ponteiro no meio da janela. */
  teclar(combinacao: string): Promise<void>;
  /**
   * Como `teclar`, mas os modificadores ficam presos `ms` depois de a tecla subir (o Ctrl+Tab de quem segura o Ctrl
   * enquanto escolhe). Com `soltar: false` eles continuam presos: o próximo `soltarModificadores` solta.
   */
  teclarSegurando(combinacao: string, ms: number): Promise<void>;
  /** Clica no ponto (x, y) da janela por XTEST (botão 1 esquerdo, 3 direito). Sem gerenciador de janelas, a janela fica em (0, 0). */
  clicarEm(x: number, y: number, botao?: 1 | 3): Promise<void>;
  /**
   * Tira a janela do app do display (`XUnmapWindow`) ou a põe de volta (`XMapWindow`). Sem gerenciador de janelas o
   * `window.minimize` não faz nada; minimizar, no X11, é o gerenciador desmapear a janela, e é isso que aqui se imita.
   */
  desmapear(voltar?: boolean): Promise<void>;
  /** Fecha o herdr-app e o abre de novo na mesma casa (o que fica no disco: layout, `.state`, `shared.json`, janelas com `keep`). */
  reiniciar(): Promise<void>;
  /**
   * Arrasta do ponto (x0, y0) ao (x1, y1) com o botão esquerdo (XTEST), em 8 passos. `segurarMs`: quanto fica parado no
   * destino antes de soltar (para a captura pegar o arrasto no meio).
   */
  arrastarEm(x0: number, y0: number, x1: number, y1: number, segurarMs?: number): Promise<void>;
  /** `herdr-app check <pasta do mod>`. Não lança: devolve a saída e o código. */
  conferirMod(pasta: string): Promise<Resultado>;
  fechar(): Promise<void>;
};

export type OpcoesDaJanela = {
  nucleo: NucleoIsolado;
  /** Roda com a casa criada e antes de o app subir (para instalar o mod). */
  preparar?: (casa: string) => void | Promise<void>;
  /**
   * Sobe o herdr-app sob `strace -f` só de `execve` com sucesso, com a hora (`-ttt`) de cada um, neste arquivo: conta os
   * processos que ele e os filhos lançam (a medida da pesquisa 6.19). Ver `execsEntre`.
   */
  strace?: string;
};

/**
 * Os `execve` com sucesso que o `strace` da janela gravou entre `de` e `ate` (ms desde a época): o programa de cada um.
 * A primeira linha de cada processo traçado é o próprio herdr-app (fica de fora pela hora: ele sobe antes da janela).
 */
export function execsEntre(arquivo: string, de: number, ate: number): string[] {
  if (!existsSync(arquivo)) return [];
  const linhas = readFileSync(arquivo, "utf8").split("\n");
  const r: string[] = [];
  for (const l of linhas) {
    const m = /^\d+\s+(\d+\.\d+)\s+execve\("([^"]+)"/.exec(l);
    if (!m) continue;
    const t = Number(m[1]) * 1000;
    if (t >= de && t < ate) r.push(m[2].split("/").pop() ?? m[2]);
  }
  return r;
}

export async function abrirJanela({ nucleo, preparar, strace }: OpcoesDaJanela): Promise<Janela> {
  const casa = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-casa-"));
  const log = join(casa, "..", `${casa.split("/").pop()}.log`);
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(nucleo.env)) if (!DE_TELA.test(k)) env[k] = v;
  // A casa do usuário não entra: o `HOME` da janela é uma pasta nova dentro da casa isolada, e os leitores de uso das
  // contas (Codex, Grok) olham pastas vazias dela, não as de verdade.
  const casaDeTeste = join(casa, "home");
  mkdirSync(join(casaDeTeste, "codex"), { recursive: true });
  mkdirSync(join(casaDeTeste, "grok"), { recursive: true });
  Object.assign(env, {
    HERDR_APP_HOME: casa, HERDR_TELEMETRY: "0", HERDR_APP_NO_SOUND: "1",
    HOME: casaDeTeste, CODEX_HOME: join(casaDeTeste, "codex"), GROK_HOME: join(casaDeTeste, "grok"),
  });
  const binFalso = join(casa, "bin-falso");
  const logDoNotify = join(casa, "notify-send.log");
  mkdirSync(binFalso);
  writeFileSync(join(binFalso, "notify-send"), NOTIFY_SEND_FALSO);
  chmodSync(join(binFalso, "notify-send"), 0o755);
  // Os agentes de verdade só rodam em teste marcado: a vista Contas lê o uso ao aparecer, então aqui eles "não estão
  // instalados" (127), na frente do PATH.
  for (const programa of ["claude", "agy", "kiro-cli", "codex"]) {
    writeFileSync(join(binFalso, programa), "#!/bin/sh\nexit 127\n");
    chmodSync(join(binFalso, programa), 0o755);
  }
  env.PATH = `${binFalso}:${env.PATH ?? ""}`;
  env.AS_NOTIFY_LOG = logDoNotify;

  const cli = (args: string[], timeout = 30_000): Promise<Resultado> =>
    new Promise((ok) =>
      execFile("herdr-app", args, { env, timeout, encoding: "utf8" }, (e, stdout, stderr) =>
        ok({ stdout, stderr, code: e ? (typeof e.code === "number" ? e.code : 1) : 0 }),
      ),
    );
  const ou = async (args: string[]) => {
    const r = await cli(args);
    if (r.code !== 0) throw new Error(`herdr-app ${args.join(" ")} saiu com ${r.code}: ${(r.stderr || r.stdout).trim()}`);
    return r.stdout;
  };

  let filho: ChildProcess | undefined;
  // O app roda dentro do xvfb-run, em grupo próprio (setsid): `fechar` mata o grupo se ele não sair sozinho.
  const subir = async () => {
    const fd = openSync(log, "a");
    const app = strace ? ["strace", "-f", "-qq", "-ttt", "--seccomp-bpf", "-e", "trace=execve", "-e", "status=successful", "-o", strace, "herdr-app"] : ["herdr-app"];
    filho = spawn("xvfb-run", ["-a", "-s", "-screen 0 1600x1000x24", ...app], { env, detached: true, stdio: ["ignore", fd, fd], cwd: casa });
    closeSync(fd); // o filho já herdou
    let saiu: string | undefined;
    filho.once("exit", (c, s) => (saiu = `código ${c ?? s}`));
    const limite = Date.now() + 30_000;
    for (;;) {
      if (saiu) throw new Error(`herdr-app saiu antes de ficar pronto (${saiu}); log: ${log}`);
      if ((await cli(["status"], 3000)).code === 0) break;
      if (Date.now() > limite) throw new Error(`herdr-app não ficou pronto em 30 s; log: ${log}`);
      await new Promise((ok) => setTimeout(ok, 100));
    }
  };
  const apagar = () => {
    rmSync(casa, { recursive: true, force: true });
    rmSync(log, { force: true });
  };
  try {
    writeFileSync(join(casa, "settings.json"), JSON.stringify({ telemetry: false, sounds: { enabled: false } }));
    // As boas-vindas cobrem a janela na primeira abertura e o `overlay.close` não as fecha (medido): a casa já
    // nasce com elas dispensadas, do jeito que a própria tela grava ao ser pulada.
    writeFileSync(join(casa, "shared.json"), JSON.stringify({ "frame.welcomed": "skipped" }));
    // Versão "spotlight" (0.1.19) abre o "What's new" (`frame-whatsnew`) por cima na primeira abertura: a casa já
    // nasce com a versão instalada apresentada, no formato que o app grava em `update-notes.json`.
    const versao = execFileSync("herdr-app", ["--version"], { encoding: "utf8" }).trim().replace(/^herdr-app\s+/, "");
    writeFileSync(join(casa, "update-notes.json"), JSON.stringify({ last_run: versao, presented: [versao] }));
    await preparar?.(casa);
    mkdirSync(join(casa, "data"), { recursive: true });
    await subir();
  } catch (e) {
    await encerrar(filho, cli);
    apagar();
    throw e;
  }

  return {
    casa,
    async status() {
      return JSON.parse(await ou(["status"]));
    },
    async fazer(comando, args) {
      return ou(["do", comando, ...(args ? [JSON.stringify(args)] : [])]);
    },
    async ls() {
      return JSON.parse(await ou(["ls"]));
    },
    async captura(arquivo) {
      return (await ou(["shot", arquivo])).trim();
    },
    async reiniciar() {
      await encerrar(filho, cli);
      await subir();
    },
    conferirMod: (pasta) => cli(["check", pasta], 60_000),
    log: () => (existsSync(log) ? readFileSync(log, "utf8") : ""),
    avisosDoSistema: () => (existsSync(logDoNotify) ? readFileSync(logDoNotify, "utf8").split("\n").filter(Boolean).map((l) => l.split("\x1f").slice(0, -1)) : []),
    teclar: (combinacao) => xtest(casa, ["tecla", combinacao]),
    teclarSegurando: (combinacao, ms) => xtest(casa, ["segurar", combinacao, String(ms)]),
    desmapear: (voltar = false) => xtest(casa, [voltar ? "mapear" : "desmapear"]),
    clicarEm: (x, y, botao = 1) => xtest(casa, ["clique", String(x), String(y), String(botao)]),
    arrastarEm: (x0, y0, x1, y1, segurarMs = 0) => xtest(casa, ["arrastar", String(x0), String(y0), String(x1), String(y1), String(segurarMs)]),
    async fechar() {
      await encerrar(filho, cli);
      apagar();
    },
  };
}

async function xtest(casa: string, args: string[]): Promise<void> {
  const display = displayDa(casa);
  if (!display) throw new Error("não achei o DISPLAY do herdr-app da bancada");
  await new Promise<void>((ok, falha) =>
    execFile("python3", ["-I", "-c", XTEST, ...args], { env: { ...display, PATH: process.env.PATH ?? "" }, timeout: 10_000 }, (e, _o, err) =>
      e ? falha(new Error(`xtest ${args.join(" ")}: ${err || e.message}`)) : ok()),
  );
}

/** O DISPLAY e o XAUTHORITY do herdr-app desta casa (o `xvfb-run -a` escolhe o número e cria a autorização). */
function displayDa(casa: string): { DISPLAY: string; XAUTHORITY?: string } | null {
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const env = readFileSync(`/proc/${d}/environ`, "utf8").split("\0");
      if (!env.includes(`HERDR_APP_HOME=${casa}`)) continue;
      const v = env.find((x) => x.startsWith("DISPLAY="));
      const a = env.find((x) => x.startsWith("XAUTHORITY="));
      if (v) return { DISPLAY: v.slice(8), ...(a ? { XAUTHORITY: a.slice(11) } : {}) };
    } catch {
      // outro usuário ou já saiu
    }
  }
  return null;
}

// Teclas por XTEST, só no display virtual da bancada (python3 do sistema e libXtst, sem pacote novo). Sem gerenciador
// de janelas o foco segue o ponteiro: o ponteiro vai ao meio da tela antes.
const XTEST = `
import ctypes, sys, time
x = ctypes.CDLL("libX11.so.6"); t = ctypes.CDLL("libXtst.so.6")
x.XOpenDisplay.restype = ctypes.c_void_p
x.XStringToKeysym.restype = ctypes.c_ulong
x.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
for f in (t.XTestFakeKeyEvent, t.XTestFakeMotionEvent, t.XTestFakeButtonEvent): f.argtypes = None
d = x.XOpenDisplay(None)
if not d: sys.exit("sem display")
NOMES = {"ctrl": "Control_L", "alt": "Alt_L", "shift": "Shift_L", "super": "Super_L", "up": "Up", "down": "Down",
         "left": "Left", "right": "Right", "space": "space", "comma": "comma", "enter": "Return", "tab": "Tab", "escape": "Escape"}
class Atributos(ctypes.Structure):
    _fields_ = [("x", ctypes.c_int), ("y", ctypes.c_int), ("width", ctypes.c_int), ("height", ctypes.c_int),
                ("border_width", ctypes.c_int), ("depth", ctypes.c_int), ("visual", ctypes.c_void_p), ("root", ctypes.c_ulong),
                ("class_", ctypes.c_int), ("bit_gravity", ctypes.c_int), ("win_gravity", ctypes.c_int), ("backing_store", ctypes.c_int),
                ("backing_planes", ctypes.c_ulong), ("backing_pixel", ctypes.c_ulong), ("save_under", ctypes.c_int),
                ("colormap", ctypes.c_ulong), ("map_installed", ctypes.c_int), ("map_state", ctypes.c_int),
                ("all_event_masks", ctypes.c_long), ("your_event_mask", ctypes.c_long), ("do_not_propagate_mask", ctypes.c_long),
                ("override_redirect", ctypes.c_int), ("screen", ctypes.c_void_p)]
def maior(estado):
    # a maior janela filha da raiz no estado pedido (2 visível, 0 desmapeada) é a do app
    x.XDefaultRootWindow.restype = ctypes.c_ulong
    raiz = x.XDefaultRootWindow(ctypes.c_void_p(d))
    r, p, filhos, n = ctypes.c_ulong(), ctypes.c_ulong(), ctypes.POINTER(ctypes.c_ulong)(), ctypes.c_uint()
    x.XQueryTree(ctypes.c_void_p(d), ctypes.c_ulong(raiz), ctypes.byref(r), ctypes.byref(p), ctypes.byref(filhos), ctypes.byref(n))
    melhor = (None, 0)
    for i in range(n.value):
        a = Atributos()
        x.XGetWindowAttributes(ctypes.c_void_p(d), ctypes.c_ulong(filhos[i]), ctypes.byref(a))
        if a.map_state == estado and not a.override_redirect and a.width * a.height > melhor[1]: melhor = (filhos[i], a.width * a.height)
    return melhor[0]
def origem():
    # a maior janela visível filha da raiz é a do app (sem gerenciador, não há moldura)
    x.XDefaultRootWindow.restype = ctypes.c_ulong
    raiz = x.XDefaultRootWindow(ctypes.c_void_p(d))
    r, p, filhos, n = ctypes.c_ulong(), ctypes.c_ulong(), ctypes.POINTER(ctypes.c_ulong)(), ctypes.c_uint()
    x.XQueryTree(ctypes.c_void_p(d), ctypes.c_ulong(raiz), ctypes.byref(r), ctypes.byref(p), ctypes.byref(filhos), ctypes.byref(n))
    melhor = (0, 0, 0)
    for i in range(n.value):
        a = Atributos()
        x.XGetWindowAttributes(ctypes.c_void_p(d), ctypes.c_ulong(filhos[i]), ctypes.byref(a))
        if a.map_state == 2 and a.width * a.height > melhor[2]: melhor = (a.x, a.y, a.width * a.height)
    return melhor[0], melhor[1]
if sys.argv[1] in ("desmapear", "mapear"):
    w = maior(2 if sys.argv[1] == "desmapear" else 0)
    if w is None: sys.exit("não achei a janela")
    (x.XUnmapWindow if sys.argv[1] == "desmapear" else x.XMapWindow)(ctypes.c_void_p(d), ctypes.c_ulong(w))
    x.XFlush(ctypes.c_void_p(d)); time.sleep(0.1)
    x.XCloseDisplay(ctypes.c_void_p(d)); sys.exit(0)
if sys.argv[1] == "clique":
    ox, oy = origem()
    px, py, b = ox + int(sys.argv[2]), oy + int(sys.argv[3]), int(sys.argv[4])
    t.XTestFakeMotionEvent(ctypes.c_void_p(d), -1, px, py, 0)
    x.XFlush(ctypes.c_void_p(d)); time.sleep(0.1)
    t.XTestFakeButtonEvent(ctypes.c_void_p(d), b, 1, 0); x.XFlush(ctypes.c_void_p(d)); time.sleep(0.05)
    t.XTestFakeButtonEvent(ctypes.c_void_p(d), b, 0, 0); x.XFlush(ctypes.c_void_p(d)); time.sleep(0.05)
    x.XCloseDisplay(ctypes.c_void_p(d)); sys.exit(0)
if sys.argv[1] == "arrastar":
    ox, oy = origem()
    x0, y0, x1, y1 = ox + int(sys.argv[2]), oy + int(sys.argv[3]), ox + int(sys.argv[4]), oy + int(sys.argv[5])
    t.XTestFakeMotionEvent(ctypes.c_void_p(d), -1, x0, y0, 0)
    x.XFlush(ctypes.c_void_p(d)); time.sleep(0.08)
    t.XTestFakeButtonEvent(ctypes.c_void_p(d), 1, 1, 0); x.XFlush(ctypes.c_void_p(d)); time.sleep(0.05)
    for step in range(1, 9):
        fx = x0 + (x1 - x0) * step // 8
        fy = y0 + (y1 - y0) * step // 8
        t.XTestFakeMotionEvent(ctypes.c_void_p(d), -1, fx, fy, 0)
        x.XFlush(ctypes.c_void_p(d)); time.sleep(0.04)
    time.sleep(int(sys.argv[6]) / 1000)
    t.XTestFakeButtonEvent(ctypes.c_void_p(d), 1, 0, 0); x.XFlush(ctypes.c_void_p(d)); time.sleep(0.05)
    x.XCloseDisplay(ctypes.c_void_p(d)); sys.exit(0)
partes = sys.argv[2].split("-")
codigos = []
for p in partes:
    ks = x.XStringToKeysym(NOMES.get(p, p).encode())
    if not ks: sys.exit("tecla desconhecida: " + p)
    codigos.append(x.XKeysymToKeycode(ctypes.c_void_p(d), ks))
t.XTestFakeMotionEvent(ctypes.c_void_p(d), -1, 800, 500, 0)
x.XFlush(ctypes.c_void_p(d)); time.sleep(0.05)
if sys.argv[1] == "segurar":
    # modificadores presos, a tecla desce e sobe, e só depois de argv[3] ms os modificadores sobem
    for c in codigos: t.XTestFakeKeyEvent(ctypes.c_void_p(d), c, 1, 0)
    t.XTestFakeKeyEvent(ctypes.c_void_p(d), codigos[-1], 0, 0)
    x.XFlush(ctypes.c_void_p(d)); time.sleep(int(sys.argv[3]) / 1000)
    for c in reversed(codigos[:-1]): t.XTestFakeKeyEvent(ctypes.c_void_p(d), c, 0, 0)
else:
    for c in codigos: t.XTestFakeKeyEvent(ctypes.c_void_p(d), c, 1, 0)
    for c in reversed(codigos): t.XTestFakeKeyEvent(ctypes.c_void_p(d), c, 0, 0)
x.XFlush(ctypes.c_void_p(d)); time.sleep(0.05)
x.XCloseDisplay(ctypes.c_void_p(d))
`;

/** Fecha a janela, espera o xvfb-run sair e, passados 5 s, mata o grupo de processos pelo pid. */
async function encerrar(filho: ChildProcess | undefined, cli: (a: string[], t?: number) => Promise<Resultado>): Promise<void> {
  if (!filho || filho.pid === undefined) return;
  const pid = filho.pid;
  const saiu = new Promise<void>((ok) => (filho.exitCode !== null || filho.signalCode !== null ? ok() : filho.once("exit", () => ok())));
  await cli(["do", "window.close"], 5000);
  const cedo = await Promise.race([saiu.then(() => true), new Promise<boolean>((ok) => setTimeout(() => ok(false), 5000))]);
  if (!cedo) {
    // grupo inteiro (xvfb-run, Xvfb, herdr-app): -pid; o `setsid` do spawn deixou o grupo só nosso
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      // já saiu
    }
    await saiu;
  }
  // O xvfb-run pode sair antes de o Xvfb morrer: derruba o que sobrar no grupo.
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // grupo vazio
  }
}
