// Equipe por pasta (M3, D50/D64/D76): quem o gestor pode chamar, com que modelo e esforço, e os limites.
// Funções puras sobre `{ v: 1, pastas: { [idDaPasta]: pasta } }`. A pasta guardada já vem normalizada; pasta sem
// registro vale os padrões do D76. Mudar a equipe muda o texto que o PRÓXIMO gestor recebe (ver orientacoes.js).
//
// Os programas são o Claude (núcleo) e os dos plugins instalados (D79): cada plugin traz o padrão e o argv do seu. O
// que a equipe guarda de um programa cujo plugin saiu NÃO se perde (fica dormente em `lerEquipe`/`equipeGuardada`);
// o gestor, as orientações e a escolha de provedores só veem os instalados (`equipeDaPasta`).
import { igual } from "../../lib/igual.js";
import { IDS_DOS_PLUGINS_NOSSOS } from "../../lib/plugins.js";
import { registro } from "../../lib/registro.js";

const CLAUDE = {
  programa: "claude", nome: "Claude",
  padrao: { programa: "claude", modelo: "sonnet", esforco: "medium", quandoUsar: "Padrão: código, testes e revisão do dia a dia." },
  argv: (m) => ["claude", "--model", m.modelo, "--effort", m.esforco],
};

/** Os programas instalados (o Claude primeiro): `{ programa, nome, padrao, argv }`. */
const instalados = () => [CLAUDE, ...registro().equipe];
const doPrograma = (programa) => instalados().find((p) => p.programa === programa) ?? null;
/** Os programas que a equipe pode usar agora: o Claude e os dos plugins instalados. */
export const programas = () => instalados().map((p) => p.programa);
/** O programa tem plugin instalado (o Claude sempre tem). */
export const programaInstalado = (programa) => Boolean(doPrograma(programa));
/** O nome para pessoa ("agy (Gemini)"); sem plugin, o id. */
export const nomeDoPrograma = (programa) => doPrograma(programa)?.nome ?? String(programa);

export const PADROES = {
  simultaneos: 2,
  worktree: "nova",
  pr: "com-clique",
  tetoUso5h: 80,
};

export const ERRO_DE_ID = new Set(["__proto__", "constructor", "prototype"]);
export const RE_MODELO = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,79}$/;
export const RE_ESFORCO = /^[A-Za-z0-9_-]{1,16}$/;
const MAX_QUANDO = 300;
const MAX_INSTRUCOES = 4000;

const ehObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const texto = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const inteiro = (v, min, max, padrao) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : padrao);

/** O padrão do programa: o do plugin, ou um genérico (programa dormente, sem plugin). */
export const padraoDoPrograma = (programa) => padraoDe(programa);
const padraoDe = (programa) => ({ ...(doPrograma(programa)?.padrao ?? { programa, modelo: "auto", esforco: "medium", quandoUsar: "" }) });

// Quem a normalização aceita: `guardavel` (o que se grava: os instalados e os dos plugins nossos, para não perder o de
// um plugin que saiu) ou `instalado` (o que se usa).
const guardavel = (programa) => programaInstalado(programa) || IDS_DOS_PLUGINS_NOSSOS.includes(programa);
/** O programa se guarda (instalado, ou de um plugin nosso que saiu): o que o catálogo também aceita. */
export const programaGuardavel = guardavel;
const instalado = (programa) => programaInstalado(programa);

function membro(bruto, programaPadrao, aceita = guardavel) {
  const programa = ehObjeto(bruto) && typeof bruto.programa === "string" ? bruto.programa : programaPadrao;
  if (!aceita(programa)) return null;
  const base = padraoDe(programa);
  const b = ehObjeto(bruto) ? bruto : {};
  return {
    programa,
    modelo: typeof b.modelo === "string" && RE_MODELO.test(b.modelo) ? b.modelo : base.modelo,
    esforco: typeof b.esforco === "string" && RE_ESFORCO.test(b.esforco) ? b.esforco : base.esforco,
    quandoUsar: texto(b.quandoUsar, MAX_QUANDO) || base.quandoUsar,
  };
}

/** @returns {any} a pasta normalizada (com `gestor: null` e `falta` quando indisponível) */
function pasta(bruta, aceita = guardavel) {
  const b = ehObjeto(bruta) ? bruta : {};
  const provedores = [];
  for (const p of Array.isArray(b.provedores) ? b.provedores : []) if (aceita(p) && !provedores.includes(p)) provedores.push(p);
  if (!provedores.length) {
    // A pessoa liberou só provedores cujo plugin saiu: a equipe fica indisponível (sem gestor), e não vira Claude, que
    // ela não liberou. Pasta sem provedor guardado nenhum é pasta nova: só o Claude (D64).
    const guardados = [...new Set((Array.isArray(b.provedores) ? b.provedores : []).filter(guardavel))];
    if (aceita !== guardavel && guardados.length) return { ...limitesDe(b), gestor: null, trabalhadores: [], provedores: [], falta: guardados };
    provedores.push("claude");
  }
  const liberado = (m) => m && provedores.includes(m.programa);
  const primeiro = provedores[0];
  const gestor = [membro(b.gestor, undefined, aceita)].find(liberado) ?? padraoDe(primeiro);
  const trabalhadores = (Array.isArray(b.trabalhadores) ? b.trabalhadores : []).map((m) => membro(m, undefined, aceita)).filter(liberado);
  if (!trabalhadores.length) trabalhadores.push(padraoDe(primeiro));
  return { gestor, trabalhadores, provedores, ...limitesDe(b) };
}

/** Os limites e os textos da pasta, normalizados (compartilhados com o catálogo). */
export function limitesDe(b) {
  return {
    simultaneos: inteiro(b.simultaneos, 1, 8, PADROES.simultaneos),
    worktree: b.worktree === "mesma" ? "mesma" : PADROES.worktree,
    pr: b.pr === "nunca" ? "nunca" : PADROES.pr,
    tetoUso5h: inteiro(b.tetoUso5h, 1, 100, PADROES.tetoUso5h),
    // Os dois textos do usuário por papel (somados ao fim das orientações de cada um). O campo único antigo,
    // `instrucoes`, vale para os dois enquanto o novo não existe.
    paraGestor: texto(typeof b.paraGestor === "string" ? b.paraGestor : b.instrucoes, MAX_INSTRUCOES),
    paraTrabalhadores: texto(typeof b.paraTrabalhadores === "string" ? b.paraTrabalhadores : b.instrucoes, MAX_INSTRUCOES),
    // O texto do usuário para o planejador (M7), somado ao fim das orientações dele.
    paraPlanejador: texto(b.paraPlanejador, MAX_INSTRUCOES),
  };
}

export function lerEquipe(raw) {
  if (!ehObjeto(raw) || raw.v !== 1 || !ehObjeto(raw.pastas)) return { v: 1, pastas: {} };
  const pastas = {};
  for (const [id, p] of Object.entries(raw.pastas)) if (!ERRO_DE_ID.has(id)) pastas[id] = pasta(p);
  const lido = { v: 1, pastas };
  return igual(raw, lido) && Object.keys(raw.pastas).every((k) => !ERRO_DE_ID.has(k)) ? raw : lido;
}

const brutaDe = (estado, idDaPasta) => (ehObjeto(estado?.pastas) && !ERRO_DE_ID.has(idDaPasta) && Object.hasOwn(estado.pastas, idDaPasta) ? estado.pastas[idDaPasta] : null);

/**
 * A equipe da pasta que vale agora: só programas instalados (o de um plugin que saiu some; um gestor dele vira o
 * padrão do primeiro provedor liberado). É o que o gestor, as orientações e a escolha de provedores usam. Se nenhum
 * provedor liberado tem plugin, a equipe está indisponível: `gestor: null` e `falta` com os programas que faltam.
 */
export function equipeDaPasta(estado, idDaPasta) {
  return pasta(brutaDe(estado, idDaPasta), instalado);
}

/** A equipe da pasta como está guardada, com os programas dormentes (plugin fora): a lista que a configuração edita. */
/** A mensagem de uma equipe indisponível (`falta`), ou null. */
export const motivoDaIndisponivel = (eq) =>
  eq?.gestor === null && Array.isArray(eq.falta) ? `instale o plugin ${eq.falta.join(" ou o ")} ou libere outro provedor nesta pasta` : null;

export function equipeGuardada(estado, idDaPasta) {
  return pasta(brutaDe(estado, idDaPasta));
}

// Aplica `fn` a uma cópia da equipe da pasta; devolve o mesmo estado se nada mudou.
function mudar(estado, idDaPasta, fn) {
  const base = lerEquipe(estado);
  if (ERRO_DE_ID.has(idDaPasta) || typeof idDaPasta !== "string" || !idDaPasta) return estado;
  const atual = equipeGuardada(base, idDaPasta);
  const copia = JSON.parse(JSON.stringify(atual)); // cópia por JSON: o QuickJS do herdr não tem o structuredClone, medido na M3
  const r = fn(copia);
  if (r === false) return estado;
  const novo = pasta(copia);
  if (igual(atual, novo)) return estado;
  return { v: 1, pastas: { ...base.pastas, [idDaPasta]: novo } };
}

export function liberarProvedor(estado, idDaPasta, programa) {
  if (!programaInstalado(programa)) return estado;
  return mudar(estado, idDaPasta, (e) => { if (!e.provedores.includes(programa)) e.provedores.push(programa); });
}

export function bloquearProvedor(estado, idDaPasta, programa) {
  return mudar(estado, idDaPasta, (e) => {
    e.provedores = e.provedores.filter((p) => p !== programa);
    e.trabalhadores = e.trabalhadores.filter((m) => m.programa !== programa);
    if (e.gestor.programa === programa) e.gestor = null;
  });
}

export function acrescentarMembro(estado, idDaPasta, novo) {
  const m = membro(novo, undefined, instalado);
  if (!m) return estado;
  return mudar(estado, idDaPasta, (e) => {
    if (!e.provedores.includes(m.programa)) return false;
    e.trabalhadores.push(m);
  });
}

// Mescla `parcial` no membro; se o programa mudar, parte dos padrões do novo programa.
function mesclar(atual, parcial) {
  if (!ehObjeto(parcial)) return atual;
  const trocou = typeof parcial.programa === "string" && parcial.programa !== atual.programa;
  return membro({ ...(trocou ? {} : atual), ...parcial }, undefined, instalado);
}

// `indice`: posição em `trabalhadores`, ou "gestor".
export function editarMembro(estado, idDaPasta, indice, parcial) {
  return mudar(estado, idDaPasta, (e) => {
    if (indice === "gestor") {
      const m = mesclar(e.gestor, parcial);
      if (!m || !e.provedores.includes(m.programa)) return false;
      e.gestor = m;
      return;
    }
    if (!Number.isInteger(indice) || indice < 0 || indice >= e.trabalhadores.length) return false;
    const m = mesclar(e.trabalhadores[indice], parcial);
    if (!m || !e.provedores.includes(m.programa)) return false;
    e.trabalhadores[indice] = m;
  });
}

export function removerMembro(estado, idDaPasta, indice) {
  return mudar(estado, idDaPasta, (e) => {
    if (!Number.isInteger(indice) || indice < 0 || indice >= e.trabalhadores.length) return false;
    e.trabalhadores.splice(indice, 1);
  });
}

export function definirGestor(estado, idDaPasta, novo) {
  return mudar(estado, idDaPasta, (e) => {
    const m = mesclar(e.gestor, novo);
    if (!m || !e.provedores.includes(m.programa)) return false;
    e.gestor = m;
  });
}

export function definirLimites(estado, idDaPasta, limites) {
  if (!ehObjeto(limites)) return estado;
  return mudar(estado, idDaPasta, (e) => {
    for (const k of ["simultaneos", "worktree", "pr", "tetoUso5h", "paraGestor", "paraTrabalhadores", "paraPlanejador"]) if (k in limites) e[k] = limites[k];
  });
}

// Argv de lançamento (para `hc run --bg ... -- <argv>`). A tarefa posicional vira o primeiro turno (pesquisa 2.1/2.2);
// o gestor normalmente a manda por `hc send`. Nunca usa bypass de permissão nem "confiar em tudo". Quem monta o argv é
// o dono do programa (o núcleo no Claude, o plugin nos outros); programa sem plugin instalado: null.
export function argvDe(m, { tarefa } = {}) {
  const x = membro(m, undefined, instalado);
  if (!x) return null;
  const argv = [...doPrograma(x.programa).argv(x)];
  if (typeof tarefa === "string" && tarefa) argv.push(tarefa);
  return argv;
}
