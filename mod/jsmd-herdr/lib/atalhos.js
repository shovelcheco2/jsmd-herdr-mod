// O modelo da edição de teclas (porte do `as-atalhos` da `main`, o `atalhos.js` puro): o herdr-app não tem tela para
// isso, só o keys.json, que ele relê na hora. Puro: ler, listar, trocar e remover entradas do keys.json sem perder a
// ordem nem as seções que a tela não conhece. Daqui para a vista `config` (seção Teclas).
import { JANELAS } from "./janela.js";
import { LAYOUT, SECAO, SEM_TECLA, TECLAS as TECLAS_DO_MOD } from "./teclas.js";

/** O que cada ação do `topo` faz, em uma frase (a tecla vem de `TECLAS`). Ação nova em `ACOES` sem frase falha no teste. */
export const SOBRE_DAS_ACOES = {
  espaco: "Vai ao espaço de número N do escopo (alt-1 a alt-9).",
  "espaco-anterior": "Vai ao espaço anterior do escopo, pulando pasta dobrada.",
  "espaco-seguinte": "Vai ao espaço seguinte do escopo, pulando pasta dobrada.",
  "agente-anterior": "Foca o agente anterior da lista.",
  "agente-seguinte": "Foca o agente seguinte da lista.",
  voltar: "Volta ao terminal que tinha o foco antes (como o voltar do navegador), pulando os que fecharam.",
  avancar: "Avança de novo pelos terminais de onde você voltou; focar outro terminal corta o avançar.",
  trocar: "Abre o seletor de agentes do escopo, do mais recente ao mais antigo (ctrl-tab anda, ctrl-shift-tab volta); soltar o Ctrl, Enter ou o clique vão ao escolhido.",
  precisa: "Vai ao primeiro de \"Precisa de você\" (agente bloqueado, com erro ou que terminou).",
  "escopo-seguinte": "Passa ao próximo escopo: Todas, depois cada pasta.",
  filtro: "Alterna o filtro de sessões da barra lateral.",
  todas: "Volta o escopo para \"Todas\".",
  geral: "Mostra ou esconde a visão geral de todos os espaços.",
  "novo-espaco": "Abre um espaço novo, na pasta do escopo, sem perguntar nada.",
  "nova-pasta": "Abre o diálogo de criar uma pasta (sem tecla; pela paleta).",
  capturar: "Captura rápida: anota um item na Entrada da pasta em foco, sem sair do que está fazendo.",
  painel: "Mostra ou esconde o painel da direita.",
  config: "Abre as configurações do jsmd-herdr.",
  janela: `Mostra uma janela do painel (${JANELAS.map((j) => `${j.tecla} ${j.nome}`).join(", ")}; um plugin com janela traz a dele); com ela já à mostra, esconde o painel.`,
};

const nomeDaAcao = (c) => String(typeof c === "string" ? c : c.command).split(":")[0];

/** Comandos do mod (o `commands()` do herdr não lista os `<mod>.<comando>`), derivados de `TECLAS`: { name, about }. */
export const COMANDOS_DO_MOD = [...new Set([...Object.values(TECLAS_DO_MOD).map(nomeDaAcao), ...SEM_TECLA.map((a) => `jsmd-herdr.topo.${a}`)])].map((name) => ({
  name,
  about: SOBRE_DAS_ACOES[name.replace(/^jsmd-herdr\.topo\./, "")] ?? "",
}));

/** As seções que sempre aparecem, mesmo vazias; a nossa vem primeiro (só vale com o layout do jsmd-herdr à mostra). */
export const SECOES_FIXAS = [SECAO, "global", "terminal"];

/** Ctrl + letra que os programas do terminal usam (a doc do herdr pede para não tomar sem querer). */
const DO_TERMINAL = new Set(["c", "d", "l", "r", "w", "a", "e", "u", "k", "z", "["]);

export function nomeDaSecao(secao) {
  if (secao === "global") return "Geral";
  if (secao === "terminal") return "Com um terminal em foco";
  if (secao === SECAO) return `jsmd-herdr (só no layout ${LAYOUT})`;
  if (secao.startsWith("layout:")) return `Só no layout ${secao.slice(7)}`;
  if (secao.startsWith("mod:")) return `No mod ${secao.slice(4)}`;
  return secao;
}

const NOMES = { ctrl: "Ctrl", alt: "Alt", shift: "Shift", cmd: "Super", fn: "Fn", secondary: "Ctrl" };
const TECLAS = { left: "←", right: "→", up: "↑", down: "↓", space: "Espaço", enter: "Enter", escape: "Esc", backspace: "⌫",
  tab: "Tab", pageup: "PgUp", pagedown: "PgDn", insert: "Insert", delete: "Del", home: "Home", end: "End" };

/** "ctrl-shift-k" → "Ctrl+Shift+K"; "alt-left" → "Alt+←"; acordes ("ctrl-k ctrl-s") separados por espaço. */
export function teclaLegivel(tecla, mac = false) {
  return String(tecla ?? "").trim().split(/\s+/).filter(Boolean).map((golpe) => {
    const partes = golpe.split("-");
    let k = partes.pop();
    if (k === "" && partes.length) { k = "-"; partes.pop(); }
    const mods = partes.map((m) => (mac && m === "cmd" ? "⌘" : NOMES[m.toLowerCase()] ?? m));
    const nome = TECLAS[k.toLowerCase()] ?? (k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1));
    return [...mods, nome].join("+");
  }).join(" ");
}

/** O texto de uma ação: a string (com os caracteres de controle do `send:` à vista, "\u001b"), ou o objeto em JSON. */
export function acaoTexto(acao) {
  if (typeof acao !== "string") return JSON.stringify(acao);
  return acao.replace(/[\u0000-\u001f\u007f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** Lê o texto digitado de uma ação: JSON quando começa com "{", senão a string. Null se vazio ou JSON inválido. */
export function lerAcao(texto) {
  const t = String(texto ?? "").trim();
  if (!t) return null;
  if (!t.startsWith("{")) return t.replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
  try {
    const o = JSON.parse(t);
    return o && typeof o === "object" && typeof o.command === "string" ? o : null;
  } catch {
    return null;
  }
}

/** O nome do comando de uma ação ("space.select:1" → "space.select"; "send:…" e "terminal" à parte). */
export function comandoDe(acao) {
  if (acao && typeof acao === "object") return acao.command;
  return String(acao ?? "").split(":")[0];
}

/** O keys.json lido (objeto de seções), ou um erro legível. Ausente = vazio. */
export function lerKeys(texto) {
  if (texto == null || !String(texto).trim()) return { ok: true, keys: {} };
  try {
    const keys = JSON.parse(texto);
    if (!keys || typeof keys !== "object" || Array.isArray(keys)) return { ok: false, erro: "o keys.json não é um objeto de seções" };
    return { ok: true, keys };
  } catch (e) {
    return { ok: false, erro: `o keys.json não é JSON válido (${e.message})` };
  }
}

/** As seções em ordem: as fixas primeiro, depois as do arquivo; cada uma com as linhas { tecla, acao }. */
export function secoes(keys) {
  const nomes = [...SECOES_FIXAS, ...Object.keys(keys ?? {}).filter((s) => !SECOES_FIXAS.includes(s))];
  return nomes.map((secao) => {
    const obj = keys?.[secao];
    const linhas = obj && typeof obj === "object" ? Object.entries(obj).map(([tecla, acao]) => ({ tecla, acao })) : [];
    return { secao, linhas };
  });
}

/** Normaliza o que a pessoa digitou como tecla: minúsculas nos modificadores, sem espaços sobrando. */
export function normalizarTecla(texto) {
  return String(texto ?? "").trim().split(/\s+/).filter(Boolean).map((golpe) => {
    const partes = golpe.split("-");
    const k = partes.pop();
    return [...partes.map((m) => m.toLowerCase()), k.length > 1 ? k.toLowerCase() : k].join("-");
  }).join(" ");
}

/**
 * Grava `acao` em `tecla` na `secao`; com `antiga` (editar), troca aquela entrada no mesmo lugar. Uma entrada que já
 * tinha a `tecla` nova é substituída. Devolve um objeto novo; as outras seções e a ordem ficam como estavam.
 */
export function definir(keys, secao, antiga, tecla, acao) {
  const atual = keys?.[secao] && typeof keys[secao] === "object" ? keys[secao] : {};
  const nova = {};
  let posta = false;
  for (const [k, v] of Object.entries(atual)) {
    if (k === antiga) {
      nova[tecla] = acao;
      posta = true;
    } else if (k !== tecla) nova[k] = v;
    else if (antiga == null) {
      nova[tecla] = acao; // adicionar sobre uma tecla que já existia: fica no lugar dela
      posta = true;
    }
  }
  if (!posta) nova[tecla] = acao;
  return { ...keys, [secao]: nova };
}

/** Tira a `tecla` da `secao`; uma seção que fica vazia sai do arquivo. */
export function remover(keys, secao, tecla) {
  const resto = Object.fromEntries(Object.entries(keys?.[secao] ?? {}).filter(([k]) => k !== tecla));
  const copia = { ...keys };
  if (Object.keys(resto).length) copia[secao] = resto;
  else delete copia[secao];
  return copia;
}

export const serializar = (keys) => `${JSON.stringify(keys, null, 2)}\n`;

/**
 * Avisos sobre uma entrada antes de gravar: tecla repetida na seção (diz o que ela fazia), Ctrl + letra que o
 * terminal usa, comando que nem o herdr nem os mods do jsmd-herdr conhecem.
 */
export function avisos(keys, secao, antiga, tecla, acao, comandos = []) {
  const r = [];
  const ja = keys?.[secao]?.[tecla];
  if (tecla !== antiga && ja !== undefined) r.push(`substitui ${teclaLegivel(tecla)} → ${acaoTexto(ja)}`);
  const m = /^ctrl-(.)$/.exec(tecla);
  if (m && DO_TERMINAL.has(m[1].toLowerCase())) r.push(`${teclaLegivel(tecla)} deixa de chegar aos programas do terminal`);
  const nome = comandoDe(acao);
  const conhecidos = new Set([...comandos.map((c) => c.name), ...COMANDOS_DO_MOD.map((c) => c.name), "send", "terminal"]);
  if (nome && !conhecidos.has(nome) && !/^[\w-]+\.[\w.-]+$/.test(nome)) r.push(`comando desconhecido: ${nome}`);
  else if (nome && !conhecidos.has(nome)) r.push(`${nome} não está na lista do herdr (comando de mod?)`);
  return r;
}

/** Sugestões para o campo da ação: comandos cujo nome ou descrição contém o texto, os de nome primeiro. */
export function sugestoes(texto, comandos = [], max = 6) {
  const t = String(texto ?? "").trim().toLowerCase().split(":")[0];
  const todos = [...COMANDOS_DO_MOD, ...comandos];
  if (!t) return [];
  const porNome = todos.filter((c) => c.name.toLowerCase().includes(t));
  const porTexto = todos.filter((c) => !porNome.includes(c) && String(c.about ?? "").toLowerCase().includes(t));
  return [...porNome, ...porTexto].filter((c) => c.name !== t).slice(0, max);
}

/** A descrição de um comando para a dica da linha. */
export function sobre(acao, comandos = []) {
  const nome = comandoDe(acao);
  if (nome === "send") return "Digita o texto no terminal.";
  if (nome === "terminal") return "A tecla vai para o programa do terminal.";
  return [...COMANDOS_DO_MOD, ...comandos].find((c) => c.name === nome)?.about || null;
}

/** Linhas que casam com a busca (tecla, tecla legível, ação ou seção). */
export function filtrar(lista, busca) {
  const t = String(busca ?? "").trim().toLowerCase();
  if (!t) return lista;
  return lista
    .map((s) => ({
      ...s,
      linhas: s.linhas.filter((l) => [l.tecla, teclaLegivel(l.tecla), acaoTexto(l.acao), nomeDaSecao(s.secao)]
        .some((c) => c.toLowerCase().includes(t))),
    }))
    .filter((s) => s.linhas.length);
}
