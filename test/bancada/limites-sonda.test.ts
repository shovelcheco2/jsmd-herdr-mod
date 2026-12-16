// Sonda da HERDR-100 (o aviso de limite): uma cópia que não desenha consegue, por um `cx.timer`, rodar um `exec` e
// chamar `notify()` até o `notify-send`? Mede três condições na janela da bancada: o bloco à mostra, o bloco escondido
// (`layout.hide` da coluna) e a janela minimizada (`window.minimize`). Cada batida da sonda grava uma linha num arquivo
// da casa com a condição, quantos `render` houve e o `window()` da hora; o resultado vai para o ESTADO.md.
//
// A bancada roda o herdr-app sozinho no Xvfb, sem gerenciador de janelas: a janela nunca está ativa (todo aviso vai ao
// sistema) e o `window.minimize` pode não fazer nada. Por isso o caso minimizado só conta como medido se a janela
// mostrar que minimizou (`window().visible` false ou o `render` parado); senão o teste grava "não medível".
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const SONDA = `import { div, View } from "gpui-kit";
import { appHome, checking, exec, notify, readTextFile, window, writeTextFile } from "herdr";

export default class Sonda extends View {
  init(_p, cx) {
    this.renders = 0;
    this.texto = null;
    if (checking()) return;
    const arq = appHome() + "/sonda-batidas.log";
    cx.timer.every(2000, (cx) => {
      cx.notify(); // à mostra o render roda a cada batida; escondida ou minimizada, não
      cx.spawn(async () => {
        const cond = ((await readTextFile(appHome() + "/sonda-cond")) ?? "").trim() || "?";
        const w = window();
        const linha = JSON.stringify({ cond, renders: this.renders, visible: w?.visible ?? null, active: w?.active ?? null }) + "\\n";
        const novo = (this.texto ?? "") + linha;
        await writeTextFile(arq, novo, this.texto);
        this.texto = novo;
        await exec("true", []);
        notify({ title: "sonda-limite-" + cond, body: "x", level: "warning" });
      });
    });
  }

  render() {
    this.renders++;
    return div();
  }
}
`;

type Batida = { cond: string; renders: number; visible: boolean | null; active: boolean | null };

it.skipIf(!temBancadaDeJanela())("sonda: timer, exec e notify de uma cópia escondida e com a janela minimizada", async () => {
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar: (casa) => {
      instalar({ casa });
      const pasta = join(casa, "mods/sonda-limite");
      mkdirSync(pasta);
      writeFileSync(join(pasta, "mod.json"), JSON.stringify({ place: "none", title: "Sonda" }));
      writeFileSync(join(pasta, "main.js"), SONDA);
      writeFileSync(join(casa, "sonda-cond"), "amostra");
      const layout = join(casa, "layouts/jsmd-herdr-mod.json");
      const arvore = JSON.parse(readFileSync(layout, "utf8"));
      const barra = arvore.children.find((c: { id: string }) => c.id === "sidebar");
      barra.children.push({ id: "sonda-limite", type: "block", size: { px: 1 }, content: { mod: "sonda-limite" } });
      writeFileSync(layout, JSON.stringify(arvore));
    } });
    const casa = j.casa;
    const batidas = (): Batida[] => {
      try {
        return readFileSync(join(casa, "sonda-batidas.log"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
      } catch {
        return [];
      }
    };
    const avisos = (cond: string) => j!.avisosDoSistema().filter((a) => a.join(" ").includes(`sonda-limite-${cond}`)).length;
    const condicao = async (cond: string) => {
      writeFileSync(join(casa, "sonda-cond"), cond);
      // a batida que já leu a condição anterior pode chegar depois da troca: espera duas batidas da nova
      await expect.poll(() => batidas().filter((b) => b.cond === cond).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
      await expect.poll(() => avisos(cond), { timeout: 15_000 }).toBeGreaterThan(0);
      return batidas().filter((b) => b.cond === cond);
    };

    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j!.status()).layout).toBe("jsmd-herdr-mod");

    // (a) à mostra: o render roda
    const mostra = await condicao("amostra");
    expect(mostra.at(-1)!.renders).toBeGreaterThan(0);

    // (b) escondido: a coluna some; a cópia segue viva, o timer corre e o aviso sai
    await j.fazer("layout.hide", { id: "sidebar" });
    await new Promise((ok) => setTimeout(ok, 1000));
    const escondida = await condicao("escondida");
    // o render parou: as duas últimas batidas contam o mesmo número de desenhos
    await expect.poll(() => {
      const b = batidas().filter((x) => x.cond === "escondida");
      return b.length >= 2 && b.at(-1)!.renders === b.at(-2)!.renders;
    }, { timeout: 15_000 }).toBe(true);
    expect(escondida.length).toBeGreaterThanOrEqual(3);

    // Medida sem afirmar: escreve a condição, espera 10 s (cinco batidas) e conta batidas, desenhos e avisos dela.
    const medir = async (cond: string) => {
      writeFileSync(join(casa, "sonda-cond"), cond);
      await new Promise((ok) => setTimeout(ok, 10_000));
      const b = batidas().filter((x) => x.cond === cond);
      const parado = b.length >= 2 && b.at(-1)!.renders === b.at(-2)!.renders;
      return { batidas: b.length, avisos: avisos(cond), visible: b.at(-1)?.visible ?? null, renderParado: parado };
    };

    // (c) minimizada: volta a coluna (para o render voltar a contar) e pede o `window.minimize`. Só vale como medida se
    // a janela minimizou de fato (`visible` false ou o render parado).
    await j.fazer("layout.show", { id: "sidebar" });
    await new Promise((ok) => setTimeout(ok, 2500));
    await j.fazer("window.minimize");
    const minimizada = await medir("minimizada");
    const minimizou = minimizada.visible === false || minimizada.renderParado;

    // (d) desmapeada: o que um gerenciador de janelas faz ao minimizar no X11 (XUnmapWindow), feito à mão no Xvfb.
    await j.desmapear();
    const desmapeada = await medir("desmapeada");
    await j.desmapear(true);

    const resultado = {
      amostra: { batidas: mostra.length, avisos: avisos("amostra"), visible: mostra.at(-1)!.visible, active: mostra.at(-1)!.active },
      escondida: { batidas: escondida.length, avisos: avisos("escondida"), renderParado: true },
      minimizada: { ...minimizada, minimizou },
      desmapeada,
    };
    // O resultado vai ao log do teste e ao ESTADO.md.
    console.log(`SONDA-LIMITE ${JSON.stringify(resultado)}`);
    // O bloco escondido mede o que o aviso precisa: timer, exec e notify sem desenho.
    expect(resultado.escondida.avisos).toBeGreaterThan(0);
    // A janela desmapeada, quando o X11 diz que ela sumiu, segue com o timer correndo.
    if (desmapeada.visible === false) expect(desmapeada.batidas).toBeGreaterThan(0);
    expect((await j.status()).errors).toEqual([]);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
  }
}, 120_000);
