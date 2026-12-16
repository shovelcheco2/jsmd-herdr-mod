// Plugin `fluxo` (G01b, decisão F6 da spec do fluxo): o gestor e os épicos saíram do núcleo para cá, sem mudar o
// comportamento. Sem ele, nada existe: nem a janela Épicos (aba, tecla ctrl-alt-8, bloco do layout), nem a seção
// "Gestor e equipe" da Config, nem o "Virar ticket" da Entrada. O bloco e a tecla estão no `plugin.json`; aqui vão a
// vista, a aba, a seção da Config e a ação da Entrada. Este arquivo não importa a plataforma: os que importam são os
// de tela (vista.js, config-gestor.js, entrada-acoes.js) e as pontes (*-do-mod.js).
import { corpoGestor, criarEstadoDoGestor, soltarEstadoDoGestor } from "./config-gestor.js";
import { acaoDaEntrada } from "./entrada-acoes.js";
import { Epicos } from "./vista.js";

export default {
  id: "fluxo",
  nome: "Fluxo",
  vistas: { epicos: Epicos },
  janelas: [{ id: "epicos", nome: "Épicos", icone: "quadro", vista: "epicos", tecla: "ctrl-alt-8", posicao: 60 }],
  config: {
    secoes: [{
      id: "gestor", nome: "Gestor e equipe", icone: "send", posicao: 70,
      dica: "Por pasta: provedores liberados, gestor, trabalhadores, limites, instruções e a prévia das orientações",
      criar: (cx) => criarEstadoDoGestor(cx),
      soltar: (estado) => soltarEstadoDoGestor(estado),
      render: (t, estado, cx, opcoes) => corpoGestor(t, estado, cx, opcoes),
    }],
  },
  entrada: { acoes: [acaoDaEntrada] },
};
