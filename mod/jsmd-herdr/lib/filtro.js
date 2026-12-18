import { shared } from "herdr";
import { publicar } from "./publicar.js";

const chave = "jsmd-herdr.filtro";
export const modos = { todas: "Todas", abertas: "Abertas", trabalhando: "Trabalhando" };

export function filtroAtual() {
  const salvo = shared(chave);
  const ultimo = salvo?.ultimo === "trabalhando" ? "trabalhando" : "abertas";
  return { ultimo, modo: salvo?.ativo === true ? ultimo : "todas" };
}

export function escolherFiltro(modo) {
  const ativo = modo !== "todas";
  publicar(chave, { ativo, ultimo: ativo ? modo : filtroAtual().ultimo });
}

export function alternarFiltro() {
  const { modo, ultimo } = filtroAtual();
  escolherFiltro(modo === "todas" ? ultimo : "todas");
}
