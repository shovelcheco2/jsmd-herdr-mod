// A ponte do aviso de limite (HERDR-100): liga `lib/contas/limites.js` ao leitor das contas, ao `notify()` e ao arquivo
// do "já avisado" (`caminhosDe(appHome()).avisosDeLimite`). A memória é do módulo, dividida por todas as cópias.
//
// Quem avalia: cada leitura da vista Agentes (`Contas.ler`) e a vigia de 5 min, que só a barra do layout arma (nunca a
// Espiar). A vigia é a exceção à regra de ler só à mostra (decisão do usuário, 2026-12-15): lê com a barra escondida e
// com a janela minimizada (medido na bancada, ESTADO.md), mas só os provedores que podem avisar e só com algum limiar
// ligado. O aviso vai pelo `notify()`: o toast desenha com a janela em uso e manda ao sistema sem ela (vistas/aviso.js).
import { appHome, checking, notify, readTextFile } from "herdr";
import { caminhosDe } from "./caminhos.js";
import { crachasVisiveis } from "./contas/apresentacao.js";
import { limiaresLigados } from "./contas/config.js";
import { avaliarLimites, idsQuePodemAvisar, normalizarEstado, textoDoAviso } from "./contas/limites.js";
import { leitorDasContas, lerConfigDasContas, publicarResumoDasContas } from "./contas-do-mod.js";
import { gravarCriandoPasta } from "./gravar-do-mod.js";

export const INTERVALO_MS = 300_000; // 5 min
// Outra cópia que bateu há menos que isto já fez o tique desta rodada.
const FOLGA_DO_DONO_MS = 5_000;
// Os provedores lidos há menos que isto (pela vista Agentes ou pelo tique anterior) não são lidos de novo.
const FOLGA_DA_LEITURA_MS = 30_000;

/** @type {ReturnType<typeof normalizarEstado> | null} null: o arquivo ainda não foi lido. */
let estado = null;
/** @type {Promise<void>} Uma avaliação de cada vez. */
let fila = Promise.resolve();
/** @type {{ dono: unknown, em: number }} A cópia que fez o último tique e quando. */
let ultimoTique = { dono: null, em: 0 };
// HERDR-143: um tique pulou por estar tudo desligado e nada avaliou depois, então o "já avisado" pode estar velho. A
// próxima avaliação com algum limiar ligado só marca, como uma primeira leitura (religar não avisa atrasado).
let soMarcarNaProxima = false;

const lerJson = (t) => {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};

/** Grava `texto` só se mudou, com o "esperado" do que estava lá; uma tentativa a mais se mudou por fora no meio. */
async function gravarSeMudou(caminho, texto) {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const atual = await readTextFile(caminho).catch(() => null);
    if (atual === texto) return;
    try {
      await gravarCriandoPasta(caminho, texto, atual ?? null);
      return;
    } catch (e) {
      if (tentativa === 1) throw e;
    }
  }
}

async function avaliar() {
  const cfg = lerConfigDasContas();
  if (!idsQuePodemAvisar(cfg).length) return; // nenhum provedor que avisa à mostra: nem lê o arquivo
  const arquivo = caminhosDe(appHome()).avisosDeLimite;
  if (estado === null) {
    const t = await readTextFile(arquivo).catch(() => null);
    estado = normalizarEstado(t ? lerJson(t) : null);
  }
  const agora = Date.now();
  const antes = JSON.stringify(estado);
  // sem limiar ligado, avaliar só marca: com isso o estado fica em dia e a marca da HERDR-143 cai
  const ligados = soMarcarNaProxima ? [] : limiaresLigados(cfg);
  soMarcarNaProxima = false;
  const r = avaliarLimites({ estado, crachas: crachasVisiveis({ config: cfg, ver: leitorDasContas.ver, agora }), ligados, agora });
  estado = r.estado;
  for (const a of r.avisos) notify(textoDoAviso(a, agora));
  const texto = JSON.stringify(estado);
  if (texto !== antes) await gravarSeMudou(arquivo, `${texto}\n`);
}

/** Avalia as leituras que o leitor das contas tem agora; na fila, uma de cada vez. Nunca rejeita. */
export function avaliarLimitesDoMod() {
  fila = fila.then(avaliar).catch(() => {
    /* um arquivo que não grava não derruba a próxima avaliação */
  });
  return fila;
}

function tique(cx, dono) {
  const agora = Date.now();
  if (ultimoTique.dono !== null && ultimoTique.dono !== dono && agora - ultimoTique.em < INTERVALO_MS - FOLGA_DO_DONO_MS) return;
  ultimoTique = { dono, em: agora };
  const cfg = lerConfigDasContas();
  if (!limiaresLigados(cfg).length) {
    soMarcarNaProxima = true; // não lê (decisão do usuário): o que passar agora não é visto
    return;
  }
  const ids = idsQuePodemAvisar(cfg);
  if (!ids.length) return;
  const recente = agora - (INTERVALO_MS - FOLGA_DA_LEITURA_MS);
  if (ids.every((id) => (leitorDasContas.ver(id)?.lidoEm ?? 0) > recente)) {
    void avaliarLimitesDoMod();
    return;
  }
  cx.spawn(async () => {
    await leitorDasContas.pedir(ids);
    publicarResumoDasContas();
    await avaliarLimitesDoMod();
  });
}

/** A vigia de 5 min (só a barra do layout arma). `dono`: a cópia; várias cópias dão um tique por rodada. */
export function armarVigiaDosLimites(cx, dono) {
  if (checking()) return null;
  return cx.timer.every(INTERVALO_MS, (cx) => tique(cx, dono));
}

/** Para teste: esquece a memória (como um reinício do mod); o arquivo fica. */
export function zerarLimites() {
  estado = null;
  fila = Promise.resolve();
  ultimoTique = { dono: null, em: 0 };
  soMarcarNaProxima = false;
}
