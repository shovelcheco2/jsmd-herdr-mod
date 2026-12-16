// Copiada apenas para a janela de teste (G00). Publica os rótulos que o `terminals()` do mod traz, só quando mudam
// (publicar a cada desenho acordaria os mods de novo, num laço). Sem timer: um desenho só acontece quando a janela
// acorda o mod; `desenhos` diz quantos houve até a publicação.
import { div, View } from "gpui-kit";
import { terminals } from "herdr";
import { publicar } from "./publicar.js";

export default class Sonda extends View {
  init() {
    this.desenhos = 0;
    this.ultimo = null;
  }

  render() {
    this.desenhos += 1;
    const rotulos = (terminals() ?? []).map((t) => ({ terminal: t.address, labels: t.labels ?? null }));
    const chave = JSON.stringify(rotulos);
    if (chave !== this.ultimo) {
      this.ultimo = chave;
      publicar("g00.rotulos", { rotulos, desenhos: this.desenhos });
    }
    return div();
  }
}
