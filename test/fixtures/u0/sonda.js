// Copiada apenas para a janela de teste. Registra os pares de títulos que o mod realmente recebe.
import { div, View } from "gpui-kit";
import { agents, panes } from "herdr";
import { publicar } from "./publicar.js";

export default class Sonda extends View {
  init() {
    this.ultima = new Map();
    this.amostras = [];
    // Marca desta cópia: depois de reiniciar a janela, `u0.vivos` com outra marca é leitura nova, não a que ficou no shared.
    this.instancia = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  render() {
    const paineis = panes();
    for (const a of agents()) {
      const painel = paineis.find((p) => p.terminal === a.address);
      const amostra = { terminal: a.address, estado: a.status, agente: a.title, painel: painel?.title ?? null };
      const chave = JSON.stringify(amostra);
      if (this.ultima.get(a.address) === chave) continue;
      this.ultima.set(a.address, chave);
      this.amostras.push(amostra);
      publicar("u0.titulos", this.amostras);
    }
    publicar("u0.vivos", { instancia: this.instancia, agentes: agents().map((a) => ({ terminal: a.address, espaco: a.space, agente: a.title })) });
    return div();
  }
}
