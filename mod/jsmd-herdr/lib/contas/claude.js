// Claude pelo `/usage` (D52): `claude -p --output-format json --no-session-persistence --strict-mcp-config "/usage"`
// custa zero tokens (~2 s) e traz 5 h (quando a janela existe), semana e o teto semanal de cada modelo. Porte de `daemon/src/usoDaConta.ts`
// (`main`). Só o texto do `result`; o formato é do TUI, sem contrato: o parser aceita o que reconhece e ignora o resto,
// nunca lança.
//
//   Current session: 14% used · resets Nov 13, 12:09am (America/Fortaleza)
//   Current week (all models): 69% used · resets Nov 13, 5:59am (America/Fortaleza)
//   Current week (Fable): 100% used · resets Nov 13, 5:59am (America/Fortaleza)

/** O comando do daemon, sem mudar nada. `--strict-mcp-config`: o /usage não usa MCP (4 s → 2 s, medido em 2026-11-28). */
export const ARGV_DO_CLAUDE = ["claude", "-p", "--output-format", "json", "--no-session-persistence", "--strict-mcp-config", "/usage"];
export const SEGUNDOS_DO_CLAUDE = 60;

const MESES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DIA_MS = 24 * 60 * 60_000;

/** Diferença (ms) entre a hora de parede no fuso e o UTC, no instante `ms`. Fuso inválido: o local. */
function deslocamento(ms, fuso) {
  if (!fuso) return -new Date(ms).getTimezoneOffset() * 60_000;
  const f = new Intl.DateTimeFormat("en-US", { timeZone: fuso, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** Hora de parede no fuso → ms. Duas passadas: a segunda acerta a virada do horário de verão. */
function noFuso(ano, mes, dia, h, min, fuso) {
  const parede = Date.UTC(ano, mes, dia, h, min);
  const t = parede - deslocamento(parede, fuso);
  return parede - deslocamento(t, fuso);
}

function fusoValido(f) {
  if (!f) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: f });
    return f;
  } catch {
    return undefined;
  }
}

/**
 * "Nov 13, 12:09am (America/Fortaleza)", "12:09am (…)", "Nov 13 (…)" → ms. Sem ano no texto: o próximo instante com
 * essa data (a renovação é sempre adiante; uma leitura de 31/12 que renova em "Jan 1" é do ano seguinte).
 */
export function lerRenovacao(t, agora) {
  const m = /^\s*(?:([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?)?,?\s*(?:(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?)?\s*(?:\(([^)]+)\))?\s*$/i.exec(String(t ?? ""));
  if (!m || (!m[1] && !m[4])) return undefined;
  const fuso = fusoValido(m[7]?.trim());
  let h = 0;
  let min = 0;
  if (m[4]) {
    h = (Number(m[4]) % 12) + (m[6].toLowerCase() === "p" ? 12 : 0);
    min = Number(m[5] ?? 0);
    if (h > 23 || min > 59) return undefined;
  }
  const hoje = new Date(agora + deslocamento(agora, fuso));
  if (!m[1]) {
    const r = noFuso(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate(), h, min, fuso);
    return r < agora - 60_000 ? noFuso(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() + 1, h, min, fuso) : r;
  }
  const mes = MESES.indexOf(m[1].toLowerCase());
  const dia = Number(m[2]);
  if (mes < 0 || dia < 1 || dia > 31) return undefined;
  if (m[3]) return noFuso(Number(m[3]), mes, dia, h, min, fuso);
  const r = noFuso(hoje.getUTCFullYear(), mes, dia, h, min, fuso);
  return r < agora - DIA_MS ? noFuso(hoje.getUTCFullYear() + 1, mes, dia, h, min, fuso) : r;
}

/** Texto do /usage → `{ janelas, porModelo, lidoEm }`. Sem a sessão nem a semana: undefined. */
export function lerUsoDoClaude(texto, agora) {
  const janelas = [];
  const porModelo = [];
  for (const linha of String(texto ?? "").split(/\r?\n/)) {
    // Depois do "used", segmentos separados por "·" em qualquer ordem ("day 5 of 7", 2026-12); só o "resets" importa.
    const m = /^\s*Current (session|week)(?:\s*\(([^)]+)\))?\s*:\s*(\d+(?:\.\d+)?)\s*%\s*used\s*((?:·.*)?)$/i.exec(linha);
    if (!m) continue;
    const uso = Number(m[3]) / 100;
    const resets = m[4].split("·").map((s) => /^\s*resets\s+(.+?)\s*$/i.exec(s)?.[1]).find(Boolean);
    const renovaEm = resets ? lerRenovacao(resets, agora) : undefined;
    const j = (nome) => ({ nome, uso, ...(renovaEm ? { renovaEm } : {}) });
    const qual = m[2]?.trim();
    if (m[1].toLowerCase() === "session") {
      if (!janelas.some((x) => x.nome === "five_hour")) janelas.push(j("five_hour"));
    } else if (!qual || /^all models$/i.test(qual)) {
      if (!janelas.some((x) => x.nome === "seven_day")) janelas.push(j("seven_day"));
    } else if (!porModelo.some((x) => x.nome === qual)) {
      porModelo.push(j(qual));
    }
  }
  if (!janelas.length) return undefined;
  return { janelas, porModelo, lidoEm: agora };
}

/** A saída JSON do `claude -p` → `{ leitura }` ou `{ aviso }`. */
export function lerSaidaDoClaude(stdout, agora) {
  let j;
  try {
    j = JSON.parse(String(stdout ?? ""));
  } catch {
    return { aviso: { tipo: "erro", texto: "o claude respondeu algo que não é JSON" } };
  }
  if (!j || typeof j !== "object") return { aviso: { tipo: "erro", texto: "o claude respondeu algo que não é JSON" } };
  if (j.is_error || typeof j.result !== "string") {
    const motivo = typeof j.result === "string" && j.result.trim() ? j.result.trim().split("\n")[0].slice(0, 120) : "sem result";
    return { aviso: { tipo: "erro", texto: `o /usage falhou: ${motivo}` } };
  }
  const leitura = lerUsoDoClaude(j.result, agora);
  return leitura ? { leitura } : { aviso: { tipo: "sem-dado", texto: "o /usage não trouxe 5 h nem semana" } };
}
