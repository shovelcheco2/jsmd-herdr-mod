// A ponte dos agentes próprios (`agentes-proprios.js`): a configuração e os vistos no `shared`, o ambiente pelo
// `readTextFile` do `/proc` (na máquina do terminal: medido em 2026-12-08, o `readTextFile` lê o environ inteiro, com os
// NUL), e o `terminals()` para achar o pid em primeiro plano. Gravar um visto acorda as vistas, que redesenham com o
// selo. Um reconhecedor por cópia do mod: cada cópia lê no máximo uma vez por pid (e só se outra ainda não gravou).
import { appHome, checking, exec, home, readTextFile, shared, terminals } from "herdr";
import { copiarCriandoPasta, gravarCriandoPasta } from "./gravar-do-mod.js";
import {
  CHAVE, CHAVE_DOS_VISTOS, PASTA_DOS_SELOS, arquivoDoSelo, criarReconhecedor, extensaoDoSelo, normalizarConfig, normalizarSvg, podarVistos,
} from "./agentes-proprios.js";
import { publicar } from "./publicar.js";
import { usarAgentesProprios } from "./contas/config.js";

let config = { de: undefined, valor: normalizarConfig(null) };
/** A configuração dos agentes próprios, já normalizada (refeita só quando o `shared` muda). */
export function lerConfigDosAgentesProprios() {
  const raw = shared(CHAVE);
  if (raw !== config.de) config = { de: raw, valor: normalizarConfig(raw) };
  return config.valor;
}

// O catálogo da vista Agentes lê daqui os agentes próprios (cada um vira um provedor).
usarAgentesProprios(() => lerConfigDosAgentesProprios().itens);

/** Grava a configuração (só se mudou). Devolve a gravada. */
export function gravarConfigDosAgentesProprios(c) {
  const limpa = normalizarConfig(c);
  publicar(CHAVE, limpa);
  return limpa;
}

// O `terminals()` uma vez por desenho: a lista vale até o fim da chamada síncrona que a pediu.
let terminaisDoMomento = null;
const terminaisAgora = () => {
  if (!terminaisDoMomento) {
    terminaisDoMomento = terminals() ?? [];
    Promise.resolve().then(() => (terminaisDoMomento = null));
  }
  return terminaisDoMomento;
};

const reconhecedor = criarReconhecedor({
  config: lerConfigDosAgentesProprios,
  vistos: () => shared(CHAVE_DOS_VISTOS) ?? {},
  gravarVisto: (endereco, visto) => {
    const vivos = (terminals() ?? []).map((t) => t?.address);
    publicar(CHAVE_DOS_VISTOS, podarVistos({ ...(shared(CHAVE_DOS_VISTOS) ?? {}), [endereco]: visto }, [...vivos, endereco]));
  },
  lerAmbienteDe: (pid, maquina) => readTextFile(`/proc/${pid}/environ`, maquina ? { on: maquina } : undefined),
  terminais: terminaisAgora,
  checando: () => checking(),
});

/**
 * O Program de um terminal como o mod mostra: o do herdr, ou, se o terminal é de um agente próprio, com o nome e o selo
 * dele. `endereco`: o `address` do terminal (o `terminal` de um painel).
 */
export const programaDe = (programa, endereco) => reconhecedor.programa(programa, endereco);

const absoluto = (relativo) => `${appHome().replace(/\/+$/, "")}/${relativo}`;
const expandir = (c) => (c === "~" || c.startsWith("~/") ? `${home().replace(/\/+$/, "")}${c.slice(1)}` : c);

/**
 * Copia a imagem escolhida para a casa do herdr-app (o `image()` só lê de lá): SVG com tamanho próprio pequeno
 * (`normalizarSvg`), PNG/JPG/WebP como vierem. Devolve `{ selo }` (o caminho relativo) ou `{ erro }`.
 */
export async function copiarSelo(origem, id) {
  const de = expandir(String(origem ?? "").trim());
  const ext = extensaoDoSelo(de);
  if (!de.startsWith("/")) return { erro: "O selo é um caminho absoluto ou ~/… de uma imagem." };
  if (!ext) return { erro: "O selo tem de ser SVG, PNG, JPG ou WebP." };
  const selo = arquivoDoSelo(id, ext, Date.now());
  try {
    if (ext === "svg") {
      const fonte = await readTextFile(de);
      if (fonte == null) return { erro: `Não achei ${de}.` };
      const svg = normalizarSvg(fonte);
      if (!svg) return { erro: "Esse SVG não tem tamanho (viewBox ou width/height): não dá para desenhar." };
      await gravarCriandoPasta(absoluto(selo), svg, null);
    } else {
      const cp = await copiarCriandoPasta(de, absoluto(selo));
      if (cp.code !== 0) return { erro: `Não deu para copiar ${de}: ${cp.stderr.trim()}` };
    }
  } catch (e) {
    return { erro: `Não deu para copiar o selo: ${e}` };
  }
  return { selo };
}

/** Apaga um selo que a configuração não usa mais (só os da pasta dos selos). */
export function apagarSelo(selo) {
  if (typeof selo !== "string" || !selo.startsWith(`${PASTA_DOS_SELOS}/`) || selo.includes("..")) return;
  exec("rm", ["-f", absoluto(selo)]).catch(() => {});
}
