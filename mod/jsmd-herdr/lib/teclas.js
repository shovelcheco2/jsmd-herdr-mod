// Teclas do jsmd-herdr (seção do layout no keys.json) e a mescla que não pisa nas do usuário.
import { igual } from "./igual.js";
import { JANELAS, todasAsJanelas } from "./janela.js";
import { registro } from "./registro.js";

const topo = (acao) => `jsmd-herdr.topo.${acao}`;

/** O layout do mod e a seção dele no keys.json. Nome próprio para conviver com a instalação antiga (`jsmd-herdr`). */
export const LAYOUT = "jsmd-herdr-mod";
export const SECAO = `layout:${LAYOUT}`;

/** A tecla de uma janela do painel (do núcleo, ou de um plugin instalado), ou null. */
export const teclaDaJanela = (id) => todasAsJanelas(registro().janelas).find((j) => j.id === id)?.tecla ?? null;

export const TECLAS = {
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`alt-${i + 1}`, topo(`espaco:${i + 1}`)])),
  "ctrl-alt-up": topo("espaco-anterior"),
  "ctrl-alt-down": topo("espaco-seguinte"),
  "alt-up": topo("agente-anterior"),
  "alt-down": topo("agente-seguinte"),
  "alt-left": topo("voltar"),
  "alt-right": topo("avancar"),
  "ctrl-tab": topo("trocar:1"),
  "ctrl-shift-tab": topo("trocar:-1"),
  "ctrl-space": topo("precisa"),
  "ctrl-alt-s": topo("escopo-seguinte"),
  "ctrl-alt-f": topo("filtro"),
  "ctrl-alt-a": topo("todas"),
  "ctrl-alt-g": topo("geral"),
  "ctrl-alt-e": topo("capturar"),
  "ctrl-shift-n": topo("novo-espaco"),
  "ctrl-alt-b": topo("painel"),
  "ctrl-,": topo("config"),
  // As do núcleo; a de uma janela de plugin vem no `plugin.json` dele, e o instalador a junta ao keys.json (MP-b).
  ...Object.fromEntries(JANELAS.map((j) => [j.tecla, topo(`janela:${j.id}`)])),
};

/** Ações do `topo` sem tecla (só pela paleta). */
export const SEM_TECLA = ["nova-pasta"];

/** Ações que o `topo` tem de atender (sem argumento, sem repetir): as das teclas e as sem tecla. */
export const ACOES = [...new Set([...Object.values(TECLAS).map((c) => String(typeof c === "string" ? c : c.command)
  .replace(/^jsmd-herdr\.topo\./, "").split(":")[0]), ...SEM_TECLA])];

const objeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function mesclarTeclas(texto, secao, nome = SECAO) {
  const raiz = texto === null || texto === undefined ? {} : JSON.parse(texto);
  if (!objeto(raiz)) throw new Error("keys.json: a raiz não é um objeto");
  if (raiz[nome] !== undefined && !objeto(raiz[nome])) throw new Error(`keys.json: "${nome}" não é um objeto`);
  const atual = raiz[nome] ?? {};
  const nova = { ...atual };
  const adicionadas = [];
  const conflitos = [];
  for (const [tecla, comando] of Object.entries(secao)) {
    if (!(tecla in atual)) { nova[tecla] = comando; adicionadas.push(tecla); }
    else if (!igual(atual[tecla], comando)) conflitos.push({ tecla, atual: atual[tecla], nosso: comando });
  }
  raiz[nome] = nova; // chave existente mantém a posição; ausente vai para o fim
  return { texto: JSON.stringify(raiz, null, 2) + "\n", adicionadas, conflitos };
}
