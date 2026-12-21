// jsmd-herdr: um mod, várias vistas. O layout põe uma cópia por bloco e `view` no props diz qual vista ela desenha.
// Uma vista é um objeto simples: { init?(props, cx), render(cx), close?(cx), comando?({ acao, arg }, cx) }.
import { View } from "gpui-kit";
import { props, nextCommand, checking, shared } from "herdr";
import { migrarChavesAntigas } from "./lib/nome-antigo.js";
import { publicar } from "./lib/publicar.js";
import { escolherVista, lerComando, ehPara } from "./lib/roteador.js";
import { registro } from "./lib/registro.js";
import { Topo } from "./vistas/topo.js";
import { HelperDetails } from "./subagentes/leitura.js";
import { Barra } from "./vistas/barra.js";
import { Borda } from "./vistas/borda.js";
import { Espiar } from "./vistas/espiar.js";
import { Geral } from "./vistas/geral.js";
import { Aviso } from "./vistas/aviso.js";
import { Pasta } from "./vistas/pasta.js";
import { Painel } from "./vistas/painel.js";
import { Config } from "./vistas/config.js";
import { Git } from "./vistas/git.js";
import { Branches } from "./vistas/branches.js";
import { Worktrees } from "./vistas/worktrees.js";
import { Arquivos } from "./vistas/arquivos.js";
import { Contas } from "./vistas/contas.js";
import { Novo } from "./vistas/novo.js";
import { Confirmar } from "./vistas/confirmar.js";
import { Trocar } from "./vistas/trocar.js";
import { Desconhecida } from "./vistas/desconhecida.js";

import { Entrada } from "./vistas/entrada.js";
import { Capturar } from "./vistas/capturar.js";

export const VISTAS = {
  entrada: Entrada, capturar: Capturar,
  topo: Topo, barra: Barra, borda: Borda, espiar: Espiar, geral: Geral, aviso: Aviso, pasta: Pasta,
  painel: Painel,
  config: Config,
  git: Git,
  branches: Branches,
  worktrees: Worktrees,
  arquivos: Arquivos,
  contas: Contas,
  novo: Novo,
  confirmar: Confirmar,
  trocar: Trocar,
};

/** As vistas que valem agora: as do núcleo e as dos plugins instalados (o núcleo ganha num nome repetido). */
export const vistasInstaladas = () => ({ ...registro().vistas, ...VISTAS });

export default class JsmdHerdr extends View {
  init(_dado, cx) {
    // o primeiro argumento do init vem vazio: os props do bloco estão em props()
    const p = props() ?? {};
    if (p.helper) {
      this.vista = new HelperDetails();
      this.vista.init(p, cx);
      return;
    }
    // A casa que vinha do nome antigo (agentshift): o estado passa ao nome novo antes de a vista ler. Depois da
    // primeira vez, são só leituras sem efeito.
    if (!checking()) migrarChavesAntigas({ ler: shared, publicar });
    // O layout faz deste mod o `toast`: a cópia do aviso não traz `view`, traz `title` (pesquisa 6.1.8).
    const vistas = vistasInstaladas();
    this.nome = p.view === undefined && typeof p.title === "string" ? "aviso" : escolherVista(p, Object.keys(vistas));
    this.vista = new (vistas[this.nome] ?? Desconhecida)();
    this.vista.init?.(p, cx);
    if (checking() || !this.vista.comando) return;
    // todo comando do mod chega a toda cópia à mostra: cada uma só atende os da sua vista
    cx.spawn(async (cx) => {
      for (;;) {
        const c = lerComando(await nextCommand());
        if (!ehPara(c, this.nome)) continue;
        this.vista.comando(c, cx);
        cx.notify();
      }
    });
  }

  render(cx) {
    return this.vista.render(cx);
  }

  close(cx) {
    this.vista.close?.(cx);
  }
}
