// Plugin `kiro` (D79): o Kiro fora do núcleo. O leitor de uso (`kiro-cli acp`, 0 tokens, pelo `uso.mjs` daqui), o selo
// e a entrada na equipe do gestor.
import { SEGUNDOS_DO_KIRO, lerSaidaDoKiro } from "./uso.js";

export default {
  id: "kiro",
  nome: "Kiro",
  provedores: [{
    id: "kiro",
    nome: "Kiro",
    programa: "icons/kiro.svg",
    cor: "ansi5",
    agente: "kiro",
    posicao: 3,
    leitura: 50,
    fonte: (ctx) => async () => {
      // Na pasta vazia do Kiro: o `kiro-cli` pode ser o embrulho de uma jaula, que recusa rodar na HOME (onde o herdr
      // costuma estar) e sai com 2.
      const s = await ctx.rodarNode(`${ctx.pastaDoPlugin("kiro")}/uso.mjs`, [String(SEGUNDOS_DO_KIRO * 1000)], SEGUNDOS_DO_KIRO, ctx.pastaDeUso("kiro"));
      if (s.aviso) return s;
      return lerSaidaDoKiro(s.stdout, ctx.agora());
    },
  }],
  equipe: [{
    programa: "kiro",
    nome: "Kiro",
    padrao: { modelo: "auto", esforco: "medium", quandoUsar: "Tarefa pequena e barata (cobra créditos do plano)." },
    argv: (m) => ["kiro-cli", "chat", "--model", m.modelo],
  }],
};
