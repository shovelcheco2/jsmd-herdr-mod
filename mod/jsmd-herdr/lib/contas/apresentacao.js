// O que a vista Contas desenha, calculado sem a plataforma: os crachás de cada provedor (barras, esgotado, espera,
// a linha de estado), a linha compacta, os textos e o resumo para o `shared`. Porte do miolo de `herdr/lib/equipe.js`
// (`medidoresDaConta` … `crachasDaConta`) e dos puros de `herdr/mods/as-contas/main.js` (`resetLabel`,
// `resumoDoCracha`, `barrasDaLinha`, `alternarNaLinha`), da `main`. Sem US$ nos medidores automáticos (D63).
// Do herdr-cozy-office (`mods/cozy-accounts`, MIT, Copyright (c) 2026 lcalmsky; ver THIRD_PARTY.md e
// `licencas/cozy-LICENSE`), de onde o `as-contas` foi derivado: a janela vencida conta 0% (`liveWindow`), o rótulo da
// renovação (`resetLabel`, aqui com DD/MM depois de uma semana) e a cor por nível (`meterColor`, em `nivel`).
import { MAX_NA_LINHA, catalogo, provedores } from "./config.js";
import { formatarSaldo } from "./chave.js";
import { registro } from "../registro.js";

const DIA = 86_400_000;
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dois = (n) => String(n).padStart(2, "0");

export const horaCurta = (ms) => {
  const d = new Date(ms);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
};

/** Quando renova: a hora se for em menos de um dia, o dia da semana se for na semana, senão DD/MM. */
export function rotuloDaRenovacao(ms, agora) {
  const d = new Date(ms);
  const falta = ms - agora;
  if (falta < DIA) return horaCurta(ms);
  if (falta < 7 * DIA) return DIAS[d.getDay()];
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
}

/** "há 3 min", "há 2 h", "há 4 dias". */
export function idade(ms, agora) {
  const m = Math.max(0, Math.round((agora - ms) / 60_000));
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

const arredondar = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const moeda = (n, virgula = false) => {
  const s = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return virgula ? s.replace(".", ",") : s;
};
const tokensCurto = (n) => (n >= 1_000_000 ? `${arredondar(n / 1_000_000)}M` : n >= 1_000 ? `${arredondar(n / 1_000)}k` : arredondar(n));

/** `usado / limite` na unidade da quota. Só quota manual tem moeda, e na unidade que a pessoa digitou (D63). */
export function formatarValorQuota(usado, limite, unidade) {
  const u = String(unidade ?? "");
  const baixa = u.toLowerCase();
  if (u === "%" && limite === 100) return null;
  if (["usd", "us$", "u$", "$"].includes(baixa)) return `US$ ${moeda(usado)} / ${moeda(limite)}`;
  if (["brl", "r$"].includes(baixa)) return `R$ ${moeda(usado, true)} / ${moeda(limite, true)}`;
  if (["tokens", "token", "tok"].includes(baixa)) return `${tokensCurto(usado)} / ${tokensCurto(limite)} tok`;
  return `${arredondar(usado)}/${arredondar(limite)}${u ? ` ${u}` : ""}`;
}

const pct = (uso) => Math.max(0, Math.min(100, Math.round(uso * 100)));
const rotuloDaJanela = (j) => j.rotulo || (j.nome === "five_hour" ? "5h" : j.nome === "seven_day" ? "7d" : String(j.nome ?? "").slice(0, 6));

/**
 * Janelas automáticas e quotas (extras dos CLIs ou manuais) → barras:
 * `{ id, rotulo, uso (0..100 | null), renovaEm, detalhe, extra, manual, origem }`. A que já renovou volta a 0.
 * `origem`: "janela" (5h, semana), "quota" (extra do CLI ou manual) ou "modelo" (o teto por modelo, `barrasPorModelo`):
 * o aviso de limite (`limites.js`) só olha janela e modelo.
 */
export function barrasDoProvedor(janelas = [], quotas = [], agora = Date.now(), extra = false) {
  const barras = [];
  for (const j of Array.isArray(janelas) ? janelas : []) {
    if (!j || !Number.isFinite(j.uso)) continue;
    const rotulo = rotuloDaJanela(j);
    const renovaEm = Number.isFinite(j.renovaEm) ? j.renovaEm : null;
    const renovou = Boolean(renovaEm && renovaEm <= agora);
    barras.push({ id: rotulo, rotulo, uso: renovou ? 0 : pct(j.uso), renovaEm: renovou ? null : renovaEm, detalhe: typeof j.detalhe === "string" && j.detalhe ? j.detalhe : null, extra: false, manual: false, origem: "janela" });
  }
  for (const q of Array.isArray(quotas) ? quotas : []) {
    if (!q || !Number.isFinite(q.usado) || !Number.isFinite(q.limite) || q.limite <= 0) continue;
    const renovaEm = Number.isFinite(q.renovaEm) ? q.renovaEm : null;
    const renovou = Boolean(renovaEm && renovaEm <= agora);
    const usado = renovou ? 0 : Math.max(0, q.usado);
    barras.push({
      id: String(q.id ?? q.nome),
      rotulo: String(q.nome ?? q.id),
      uso: Math.max(0, Math.min(100, Math.round((usado / q.limite) * 100))),
      renovaEm: renovou ? null : renovaEm,
      detalhe: formatarValorQuota(usado, q.limite, q.unidade),
      extra,
      manual: q.auto !== true,
      origem: "quota",
    });
  }
  return barras;
}

/** O teto semanal de cada modelo do /usage ("Current week (Fable)"): uma barra extra por modelo. */
function barrasPorModelo(porModelo, agora) {
  return (Array.isArray(porModelo) ? porModelo : [])
    .filter((j) => j && typeof j.nome === "string" && j.nome.trim() && Number.isFinite(j.uso))
    .map((j) => {
      const renovaEm = Number.isFinite(j.renovaEm) ? j.renovaEm : null;
      const renovou = Boolean(renovaEm && renovaEm <= agora);
      const nome = j.nome.trim();
      return { id: nome.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "modelo", rotulo: nome.slice(0, 8), uso: renovou ? 0 : pct(j.uso), renovaEm: renovou ? null : renovaEm, detalhe: null, extra: true, manual: false, origem: "modelo" };
    });
}

/**
 * Todos os crachás (visíveis e ocultos), na ordem da configuração. `ver(id)`: o que o leitor guardou do provedor
 * (`{ leitura?, aviso?, lidoEm }`), e `ver("esperas")` as esperas do delegate. `lendo(id)`: se está na fila.
 */
export function montarCrachas({ config, ver = () => undefined, lendo = () => false, agora = Date.now() }) {
  const esperas = ver("esperas")?.esperas ?? {};
  return provedores(config).map((p) => {
    const lido = p.fonte === "auto" ? ver(p.id) : undefined;
    // Saldo sem o arquivo da chave: o saldo antigo sai (ao lado de "Sem chave", os dois se contradiriam).
    const leitura = p.saldo && lido?.aviso?.tipo === "sem-chave" ? undefined : lido?.leitura;
    const aviso = p.fonte === "auto" ? (lido?.aviso ?? null) : null;
    let barras;
    if (p.fonte === "manual") barras = barrasDoProvedor([], p.quotas, agora);
    else if ((p.proprio?.base ?? p.id) === "claude") barras = leitura ? [...barrasDoProvedor(leitura.janelas, [], agora), ...barrasPorModelo(leitura.porModelo, agora)] : [];
    else barras = leitura ? barrasDoProvedor(leitura.janelas, leitura.quotasExtras, agora, (leitura.janelas?.length ?? 0) > 0) : [];
    const ativa = (b) => b.uso !== null && b.uso >= 100 && (!b.renovaEm || b.renovaEm > agora);
    const esgotada = barras.some((b) => !b.extra && !b.manual && ativa(b)) || (p.fonte === "manual" && barras.some(ativa));
    const cheias = esgotada ? [] : barras.filter((b) => b.extra && ativa(b)).map((b) => b.rotulo);
    const esperaAte = p.agente && esperas[p.agente] > agora ? esperas[p.agente] : null;
    const plano = typeof leitura?.plano === "string" ? leitura.plano : null;
    const estaLendo = p.fonte === "auto" && lendo(p.id);
    // Saldo (a DeepSeek): dinheiro na moeda da API, à parte das barras (D63: não é medidor de limite).
    const saldos = p.saldo && p.fonte === "auto" && Array.isArray(leitura?.saldos) ? leitura.saldos : [];
    const linha =
      p.fonte === "manual"
        ? barras.length ? "quotas manuais" : p.leitor ? "fonte manual sem quotas" : "sem fonte automática"
        : !leitura && aviso ? aviso.texto
        : !leitura ? (estaLendo ? "lendo…" : "ainda sem leitura")
        : saldos.length ? `saldo ${saldos.map((s) => formatarSaldo(s.total, s.moeda)).join(" · ")}`
        : plano ?? ((p.proprio?.base ?? p.id) === "claude" ? "conta do Claude Code" : "pela fonte local");
    return {
      id: p.id,
      nome: p.nome,
      visivel: p.visivel,
      fonte: p.fonte,
      leitor: p.leitor,
      programa: p.programa,
      ...(p.selo ? { selo: p.selo } : {}),
      ...(p.fundo ? { fundo: true } : {}),
      cor: p.cor ?? null,
      personalizado: p.personalizado,
      plano,
      barras,
      esgotada,
      cheias,
      esperaAte,
      aviso,
      linha,
      lendo: estaLendo,
      lidoEm: lido?.lidoEm ?? null,
      vistoEm: leitura?.lidoEm || null,
      ...(p.saldo ? {
        saldo: true,
        saldos,
        disponivel: saldos.length > 0 && typeof leitura?.disponivel === "boolean" ? leitura.disponivel : null,
        semChave: p.fonte === "auto" && aviso?.tipo === "sem-chave",
        permissao: p.fonte === "auto" && typeof lido?.permissao === "string" ? lido.permissao : null,
        arquivo: p.arquivo ?? null,
        nota: p.nota ?? null,
      } : {}),
    };
  });
}

/**
 * O que o leitor precisa ler: os provedores visíveis com fonte automática e, com o plugin das esperas instalado e
 * algum visível que passa pelo `delegate.sh`, as esperas (primeiro: é ler arquivos pequenos). Oculto, manual ou sem
 * plugin não lê nada. A ordem é a `leitura` de cada provedor (os baratos primeiro).
 */
export function idsParaLer(config) {
  const vis = provedores(config).filter((p) => p.visivel);
  const ordem = new Map(registro().provedores.map((p) => [p.id, p.leitura]));
  const ids = vis.filter((p) => p.fonte === "auto" && p.leitor).sort((a, b) => (ordem.get(a.id) ?? 100) - (ordem.get(b.id) ?? 100)).map((p) => p.id);
  return registro().esperas && vis.some((p) => p.agente) ? ["esperas", ...ids] : ids;
}

/** Só os que aparecem. */
export const crachasVisiveis = (o) => montarCrachas(o).filter((c) => c.visivel);

/** A barra mais cheia, a renovação mais próxima (das barras e da espera) e o estado, para a linha compacta e o resumo. */
export function resumoDoCracha(c, agora) {
  const barras = (c.barras ?? []).filter((b) => b.uso !== null);
  const pior = barras.reduce((a, b) => (!a || b.uso > a.uso ? b : a), null);
  const renova = [...barras.map((b) => b.renovaEm), c.esperaAte].filter((x) => x && x > agora).sort((x, y) => x - y)[0] ?? null;
  return { pior, uso: pior ? pior.uso : null, renova };
}

/**
 * As barras da linha compacta (até duas): as escolhidas pelo alfinete que ainda existem; sem escolha, as principais
 * (5h e 7d, não as extras), completadas pelas extras mais cheias.
 */
export function barrasDaLinha(c, escolha) {
  const barras = Array.isArray(c?.barras) ? c.barras : [];
  const ids = Array.isArray(escolha) ? escolha : [];
  const escolhidas = barras.filter((b) => ids.includes(b.id)).slice(0, MAX_NA_LINHA);
  if (escolhidas.length) return escolhidas;
  const principais = barras.filter((b) => !b.extra).slice(0, MAX_NA_LINHA);
  const extras = barras.filter((b) => b.extra).sort((a, b) => (b.uso ?? -1) - (a.uso ?? -1));
  return [...principais, ...extras].slice(0, MAX_NA_LINHA);
}

/** A escolha nova depois do alfinete em `id`: tira se estava; senão põe e, passando de duas, sai a mais antiga. */
export function alternarNaLinha(atual, id) {
  const lista = Array.isArray(atual) ? atual.filter((x) => typeof x === "string") : [];
  if (lista.includes(id)) return lista.filter((x) => x !== id);
  return [...lista, id].slice(-MAX_NA_LINHA);
}

/** Uma barra em texto: "5h 42% (3/10 créd) · renova 18:00". */
export function textoDaBarra(b, agora) {
  if (b.uso === null) return `${b.rotulo} –`;
  const base = b.detalhe ? `${b.rotulo} ${b.uso}% (${b.detalhe})` : `${b.rotulo} ${b.uso}%`;
  return b.renovaEm ? `${base} · renova ${rotuloDaRenovacao(b.renovaEm, agora)}` : base;
}

/** O nível de uma barra, para a cor: "ok", "alto" (70%) ou "cheio" (90%). */
export const nivel = (uso) => (uso >= 90 ? "cheio" : uso >= 70 ? "alto" : "ok");

/** "Claude/GPT 7d" → "Claude/GPT: semana esgotada"; "Fable" → "Fable esgotado". */
export function textoDaCheia(nome) {
  const m = /^(.+?)\s+(5h|7d)$/.exec(String(nome));
  return m ? `${m[1]}: ${m[2] === "7d" ? "semana" : "5 h"} esgotada` : `${nome} esgotado`;
}

/** Um saldo com o detalhe: "110,00 CNY (concedido 10,00 · recarregado 100,00)". */
export function textoDoSaldo(s) {
  const num = (v) => Number(v).toFixed(2).replace(".", ",");
  const partes = [Number.isFinite(s.concedido) ? `concedido ${num(s.concedido)}` : null, Number.isFinite(s.recarregado) ? `recarregado ${num(s.recarregado)}` : null].filter(Boolean);
  return `${formatarSaldo(s.total, s.moeda)}${partes.length ? ` (${partes.join(" · ")})` : ""}`;
}

/** As pílulas de estado do crachá: esgotada, extras esgotadas, a espera do delegate e, no saldo, sem saldo e a permissão da chave. */
export function pilulas(c, agora) {
  const r = [];
  if (c.disponivel === false) r.push({ tipo: "sem-saldo", texto: "saldo insuficiente para a API" });
  if (c.permissao) r.push({ tipo: "permissao", texto: `chave com permissão ${c.permissao}: use chmod 600` });
  if (c.esgotada) {
    const renova = resumoDoCracha(c, agora).renova;
    r.push({ tipo: "esgotada", texto: renova ? `esgotada até ${rotuloDaRenovacao(renova, agora)}` : "esgotada" });
  }
  for (const nome of c.cheias ?? []) r.push({ tipo: "cheia", texto: textoDaCheia(nome) });
  if (c.esperaAte) r.push({ tipo: "espera", texto: `em espera até ${rotuloDaRenovacao(c.esperaAte, agora)}` });
  return r;
}

/** A dica da linha: tudo o que o crachá sabe, numa frase. */
export function dicaDoCracha(c, agora) {
  const partes = [c.nome];
  if (c.plano) partes.push(c.plano);
  for (const b of c.barras) partes.push(textoDaBarra(b, agora));
  for (const p of pilulas(c, agora)) partes.push(p.texto);
  if (c.saldos?.length) partes.push(c.linha);
  if (c.aviso || (!c.barras.length && !c.saldos?.length)) partes.push(c.aviso?.texto ?? c.linha);
  if (c.vistoEm) partes.push(`medido ${idade(c.vistoEm, agora)}`);
  return `${partes.join(" · ")}. Clique para ${c.aberto ? "fechar" : "ver todas as barras"}.`;
}

/** O resumo pequeno que vai para o `shared` (outras vistas podem mostrar o pior uso sem ler nada). */
export function resumoParaShared(crachas, lidoEm, agora) {
  return {
    v: 1,
    lidoEm: lidoEm ?? null,
    itens: crachas.filter((c) => c.visivel).map((c) => {
      const r = resumoDoCracha(c, agora);
      const barras = (c.barras ?? []).filter((b) => !b.extra && b.uso !== null).map((b) => ({ rotulo: b.rotulo, uso: b.uso, renova: b.renovaEm ?? null }));
      return { id: c.id, nome: c.nome, lidoEm: c.vistoEm ?? c.lidoEm, uso: r.uso, esgotada: c.esgotada, esperaAte: c.esperaAte, renova: r.renova, barras, programa: c.programa ?? null, fundo: Boolean(c.fundo), selo: c.selo ?? null };
    }),
  };
}

export const LIMIAR_DO_ALERTA = 90;

const NOMES_DAS_JANELAS = { "5h": "5h", "7d": "Semana" };
const nomeDaJanela = (rotulo) => NOMES_DAS_JANELAS[rotulo] ?? rotulo;

/** "em 1 h 29 min" se renova em menos de um dia; senão "qui, 18:05". */
export function quandoRenova(ms, agora) {
  const falta = Math.max(0, Math.round((ms - agora) / 60_000));
  if (falta < 24 * 60) {
    const h = Math.floor(falta / 60);
    const m = falta % 60;
    return h ? `em ${h} h${m ? ` ${m} min` : ""}` : `em ${m} min`;
  }
  return `${DIAS[new Date(ms).getDay()]}, ${horaCurta(ms)}`;
}

/**
 * As contas nos limites do topo, a partir do resumo do `shared`: o pior uso, as duas janelas principais (5h e 7d) e a
 * dica com o detalhe. `alerta`: perto do teto ou esgotada (a renovação só aparece aí).
 */
export function etiquetasDoTopo(resumo, agora) {
  const itens = Array.isArray(resumo?.itens) ? resumo.itens : [];
  return itens.map((i) => {
    const instante = i.lidoEm === undefined ? resumo.lidoEm : i.lidoEm;
    const lido = Number.isFinite(instante) ? `lido às ${horaCurta(instante)}` : null;
    const barras = Array.isArray(i.barras) ? i.barras : [];
    const detalhe = barras.length
      ? barras.map((b) => `${b.rotulo} ${b.uso}%${b.renova && b.renova > agora ? ` (renova ${rotuloDaRenovacao(b.renova, agora)})` : ""}`).join(" · ")
      : i.uso === null ? "sem leitura ainda" : `${i.uso}%`;
    const alerta = Boolean(i.esgotada) || (i.uso !== null && i.uso >= LIMIAR_DO_ALERTA);
    return {
      id: i.id,
      nome: i.nome,
      uso: i.uso,
      esgotada: Boolean(i.esgotada),
      alerta,
      texto: i.uso === null ? "–" : `${i.uso}%`,
      renova: alerta && i.renova && i.renova > agora ? rotuloDaRenovacao(i.renova, agora) : null,
      linhas: barras.slice(0, 2).map((b) => ({ rotulo: nomeDaJanela(b.rotulo), uso: b.uso, renova: b.renova && b.renova > agora ? quandoRenova(b.renova, agora) : null })),
      lido,
      icone: { id: i.id, nome: i.nome, programa: i.programa ?? null, fundo: Boolean(i.fundo), selo: i.selo ?? null },
      dica: `${i.nome}: ${i.esgotada ? "esgotada · " : ""}${detalhe}${lido ? ` · ${lido}` : ""}. Clique para abrir Agentes.`,
    };
  });
}

/**
 * Quantos agentes abertos cada conta tem agora. `agentes`: `[{ programa, proprio }]` (a chave do programa no herdr e o
 * agente próprio reconhecido, se houver); `contas`: `[{ id, agente?, proprio? }]` do catálogo. Um agente próprio conta
 * para a conta dele, não para a da base.
 */
export function agentesPorConta(agentes, contas) {
  const n = new Map();
  for (const a of agentes ?? []) {
    const conta = a.proprio
      ? contas.find((c) => c.proprio?.id === a.proprio)
      : contas.find((c) => !c.proprio && (c.agente ?? c.id) === a.programa);
    if (conta) n.set(conta.id, (n.get(conta.id) ?? 0) + 1);
  }
  return n;
}

/** As contas com mais agentes abertos primeiro (a primeira é a que fica em detalhe com os limites recolhidos); no empate, a ordem de antes. */
export const ordenarPorUso = (etiquetas, contagem) =>
  etiquetas.map((e, i) => ({ e, i, n: contagem.get(e.id) ?? 0 })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.e);

/** O arquivo do anel do uso, de 5 em 5% (`icones/anel/000.svg` a `100.svg`). */
export const anelDoUso = (uso) => `anel/${String(Math.round(Math.min(Math.max(uso ?? 0, 0), 100) / 5) * 5).padStart(3, "0")}`;

/** Recolhidos ou não, guardado no `shared` (`jsmd-herdr.limitesTopo`); o que não tem a forma vira aberto. */
export const CHAVE_DOS_LIMITES_NO_TOPO = "jsmd-herdr.limitesTopo";
export const limitesRecolhidos = (valor) => valor?.v === 1 && valor.recolhido === true;

/** A cor de cada provedor, uma cor nomeada do tema (cores só do `theme()`): a que o plugin dá, senão uma da paleta. */
const PALETA = ["ansi2", "ansi3", "ansi12", "ansi10", "ansi1", "ansi6"];
export function corDoProvedor(id) {
  const dada = catalogo().find((p) => p.id === id)?.cor;
  if (dada) return dada;
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return PALETA[h % PALETA.length];
}
