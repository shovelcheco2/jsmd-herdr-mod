// A ponte do gestor (M3): liga `lib/gestor.js` ao `hc`, aos arquivos e ao programa de tickets. A equipe mora em
// `shared` (`jsmd-herdr.equipe`, por `publicar`); as orientações efetivas, em `<casa>/data/jsmd-herdr-mod/orientacoes/
// <pasta>/{gestor,trabalhador}.md`, regravadas a cada gestor que nasce (mudar a equipe muda o que o PRÓXIMO recebe).
// Tudo aqui roda num evento (clique, comando, os `terminals()` mudarem): nada lê nem lança sozinho num timer.
import { appHome, exec, hc, readTextFile, shared, terminals } from "herdr";
import { caminhosDe } from "../../lib/caminhos.js";
import { regraDe } from "../../lib/confianca.js";
import { lerTela } from "../../lib/confianca-do-mod.js";
import { CHAVES_DAS_CONTAS } from "../../lib/contas-do-mod.js";
import { migrarEquipeParaCatalogo, normalizarCatalogo } from "./catalogo.js";
import { equipeDaPasta, lerEquipe, motivoDaIndisponivel, programas } from "./equipe.js";
import {
  ESPERA_DA_SUBIDA_S, PAPEL_GESTOR, PAPEL_PLANEJADOR, ROTULO, argsDoInicio, argsDoPlanejador, caminhosDoGestor, comEnvio, comFalha, comPendente, entregaNoCore,
  FALHAS_ATE_DESISTIR, gestorDoEpico, lerPendentes, motivoParaNaoIniciar, nomeDoPlanejador, orientacoesEfetivas, planejadorDoEpico, planoDeParada, primeiraMensagem,
  primeiraMensagemDoPlanejador, semPendente, terminaisParaReconciliar, vivo,
} from "./gestor.js";
import { criarPasta, gravarCriandoPasta } from "../../lib/gravar-do-mod.js";
import { caminhoDoNode } from "../../lib/node-do-mod.js";
import { publicar } from "../../lib/publicar.js";
import { jsonDaUltimaLinha as json } from "../../lib/shell.js";
import { tickets } from "./tickets-do-mod.js";

/**
 * A espera curta, na subida, do gestor cujo programa tem o diálogo de confiança lido pela tela (o codex, pelo plugin,
 * D77) (s): entre uma e outra, a tela diz se ele parou no diálogo.
 */
const ESPERA_CURTA_PELA_TELA_S = 3;

export const CHAVE_DA_EQUIPE = "jsmd-herdr.equipe";
/** As primeiras mensagens pendentes (gestor parado no diálogo de confiança), por épico (`lib/gestor.js`). */
export const CHAVE_DOS_PENDENTES = "jsmd-herdr.gestor-pendente";
/** As do planejador (M7), à parte: o gestor e o planejador do mesmo épico podem esperar a confiança ao mesmo tempo. */
export const CHAVE_DOS_PENDENTES_DO_PLANEJADOR = "jsmd-herdr.planejador-pendente";

/**
 * O que muda entre o gestor e o planejador ao nascer (os dois por argv, com rótulos, na pasta do repositório, com o
 * programa e o modelo do gestor da equipe): quem já está vivo, os argumentos, os arquivos de orientação gravados, a
 * primeira mensagem e onde fica a pendência dela.
 */
const PAPEIS = {
  [PAPEL_GESTOR]: {
    nome: "gestor", chave: CHAVE_DOS_PENDENTES, vivo: gestorDoEpico, args: argsDoInicio, arquivos: ["gestor", "trabalhador"],
    mensagem: (idDoEpico, caminhos) => primeiraMensagem({ idDoEpico, caminhoDoGestor: caminhos.gestor }),
  },
  [PAPEL_PLANEJADOR]: {
    nome: "planejador", chave: CHAVE_DOS_PENDENTES_DO_PLANEJADOR, vivo: planejadorDoEpico, args: argsDoPlanejador, arquivos: ["planejador"],
    mensagem: (idDoEpico, caminhos) => primeiraMensagemDoPlanejador({ idDoEpico, caminhoDoPlanejador: caminhos.planejador }),
  },
};
const papelDe = (papel) => PAPEIS[papel] ?? PAPEIS[PAPEL_GESTOR];

/** O estado da equipe (todas as pastas), normalizado. */
export const lerEquipeDoMod = () => lerEquipe(shared(CHAVE_DA_EQUIPE));
/** Grava a equipe (só se mudou). */
export const gravarEquipe = (estado) => publicar(CHAVE_DA_EQUIPE, lerEquipe(estado));
/** A equipe de uma pasta (padrões do D76 quando não há registro). */
export const equipeDoMod = (idDaPasta) => equipeDaPasta(lerEquipeDoMod(), idDaPasta);

/**
 * O catálogo de perfis (G04). Até o G09 a equipe do `shared` é a fonte: o catálogo sai dela em memória
 * (`migrarEquipeParaCatalogo`) e o `catalogo.json` NÃO é gravado. Um `catalogo.json` v1 legível, se existir, vale no lugar.
 * Na primeira migração grava UMA vez o backup da equipe crua (`equipe-antes-do-catalogo.json`); se o arquivo já existe
 * ou a gravação falha (outro escritor chegou antes), o backup fica como está. Ninguém em produção chama isto ainda.
 */
export async function catalogoDoMod() {
  const c = caminhosDe(appHome());
  const texto = await readTextFile(c.catalogo).catch(() => null);
  if (texto) {
    try {
      const cru = JSON.parse(texto);
      if (cru?.v === 1) return normalizarCatalogo(cru);
    } catch {
      // arquivo quebrado: vale como ausente
    }
  }
  const cru = shared(CHAVE_DA_EQUIPE);
  if (cru && (await readTextFile(c.backupDaEquipe).catch(() => null)) === null) {
    try {
      await gravarCriandoPasta(c.backupDaEquipe, JSON.stringify(cru, null, 2), null);
    } catch {
      // o backup já existe ou não deu para gravar: segue sem sobrescrever
    }
  }
  return migrarEquipeParaCatalogo(cru);
}

/**
 * O ambiente que o roteador pede (`perfilDisponivel`): os plugins ligados, os provedores liberados na pasta, o resumo
 * das contas e o agora (ms). Sem `programasInstalados`: o mod ainda não sabe o que há instalado no sistema.
 */
export function disponibilidadeDoMod(idDaPasta, catalogo) {
  const pasta = Object.hasOwn(catalogo?.pastas ?? {}, idDaPasta) ? catalogo.pastas[idDaPasta] : null;
  return { pluginsLigados: programas(), provedoresDaPasta: pasta?.provedores ?? ["claude"], contas: shared(CHAVES_DAS_CONTAS.resumo), agora: Date.now() };
}

/** Os caminhos das orientações da pasta, com o Node que o instalador gravou. */
export async function caminhosDaPasta(idDaPasta) {
  return caminhosDoGestor(appHome(), idDaPasta, { node: await caminhoDoNode() });
}

/** O texto que o próximo gestor da pasta recebe (a prévia da seção de configurações). */
export async function previaDasOrientacoes(idDaPasta) {
  const caminhos = await caminhosDaPasta(idDaPasta);
  const motivo = motivoDaIndisponivel(equipeDoMod(idDaPasta));
  if (motivo) {
    const aviso = `Equipe indisponível: ${motivo}.`;
    return { caminhos, indisponivel: true, gestor: aviso, trabalhador: aviso, planejador: aviso };
  }
  return { caminhos, ...orientacoesEfetivas({ equipe: equipeDoMod(idDaPasta), idDaPasta, caminhos }) };
}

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

/** Grava as orientações efetivas da pasta (`quais`: os papéis). Devolve os caminhos. */
export async function gravarOrientacoes(idDaPasta, quais = ["gestor", "trabalhador"]) {
  const p = await previaDasOrientacoes(idDaPasta);
  if (p.indisponivel) throw new Error(p.gestor);
  for (const q of quais) await gravarSeMudou(p.caminhos[q], p[q]);
  return p.caminhos;
}

const erroDoHc = (r, oQue) => json(r?.stdout)?.error?.message ?? (String(r?.stderr || r?.stdout || "").trim().slice(0, 200) || `${oQue} falhou (${r?.code})`);
async function rodarHc(args) {
  try {
    return await hc(args);
  } catch (e) {
    return { code: 127, stdout: "", stderr: `hc indisponível: ${e?.message ?? e}` };
  }
}

/**
 * Inicia o gestor do épico (D74): grava as orientações da pasta, `hc run --bg` com os rótulos, espera a subida (volta
 * no `idle` dela, antes de qualquer turno) e manda a primeira mensagem com SÓ o caminho das orientações e o id.
 * `{ ok, terminal, esperandoConfianca? }` ou `{ ok: false, erro, terminal? }`. Já havendo um vivo, não abre outro.
 */
export const iniciarGestor = (p) => iniciarNoEpico({ ...p, papel: PAPEL_GESTOR });

/**
 * Inicia o planejador do épico (M7, D85): o mesmo caminho do gestor, com as orientações do planejador e o rótulo
 * `jsmd-herdr.papel=planejador`. O chat dele fica aberto: quem chama dá a ele uma aba (a janela Épicos).
 */
export const iniciarPlanejador = (p) => iniciarNoEpico({ ...p, papel: PAPEL_PLANEJADOR });

async function iniciarNoEpico({ idDoEpico, idDaPasta, cwd, repo = null, repos = /** @type {string[]} */ ([]), papel }) {
  const P = papelDe(papel);
  const ja = P.vivo(terminals() ?? [], idDoEpico);
  if (ja) return { ok: false, terminal: ja.address, jaVivo: true, erro: `este épico já tem um ${P.nome} vivo` };
  if (!cwd) return { ok: false, erro: `a pasta não tem onde o ${P.nome} trabalhar: abra um espaço dela (no repositório) antes` };
  // Só provedores cujo plugin saiu: o gestor não nasce Claude, que a pessoa não liberou.
  const motivo = motivoDaIndisponivel(equipeDoMod(idDaPasta));
  if (motivo) return { ok: false, erro: `a equipe desta pasta não tem provedor instalado: ${motivo}` };
  // O gestor cria worktrees e as lê no reconciliar: fora de repositório, não nasce (o planejador só lê, nasce onde for).
  const naoPode = papel === PAPEL_GESTOR ? motivoParaNaoIniciar({ cwd, repo }, equipeDoMod(idDaPasta), repos) : null;
  if (naoPode) return { ok: false, erro: naoPode };
  // A pasta neutra do épico (G02, `gestores/<pasta>/<épico>`) nasce aqui: o `hc run` não cria o `--cwd`.
  if (cwd.startsWith(`${caminhosDe(appHome()).dados}/`)) {
    try {
      await criarPasta(cwd);
    } catch {
      // o `hc run` diz se a pasta faltar
    }
  }
  let caminhos;
  try {
    caminhos = await gravarOrientacoes(idDaPasta, P.arquivos);
  } catch (e) {
    return { ok: false, erro: `não deu para gravar as orientações: ${e?.message ?? e}` };
  }
  const args = P.args({ idDoEpico, idDaPasta, cwd, equipe: equipeDoMod(idDaPasta) });
  if (!args) return { ok: false, erro: "a equipe da pasta não tem um gestor válido" };
  const r = await rodarHc(args);
  const criado = json(r.stdout);
  if (r.code !== 0 || !criado?.address) {
    // O clique antes de os `terminals()` da janela trazerem o vivo: o core recusa o nome repetido (`name_taken`, medido
    // na M7). É o mesmo de um vivo: quem chama vai a ele.
    if (/name_taken/.test(`${r.stderr}${r.stdout}`)) {
      const nome = args[args.indexOf("--name") + 1];
      const lista = json((await rodarHc(["ls", "--json", "--label", `${ROTULO.epico}=${idDoEpico}`])).stdout)?.terminals;
      const dele = Array.isArray(lista) ? lista.find((t) => t?.name === nome && vivo(t)) : null;
      if (dele?.address) return { ok: false, terminal: dele.address, jaVivo: true, erro: `este épico já tem um ${P.nome} vivo` };
    }
    return { ok: false, erro: `o hc não iniciou o ${P.nome}: ${erroDoHc(r, "hc run")}` };
  }
  const terminal = criado.address;
  const programa = equipeDoMod(idDaPasta).gestor?.programa;
  // O programa do gestor tem o diálogo de confiança lido pela tela SEM estado (o plugin dele traz a regra; o codex, D77)?
  // O claude informa `blocked` no diálogo: o `hc wait` volta nele e a pendência sai logo abaixo, sem ler a tela.
  const regra = regraDe(programa)?.estado ? null : regraDe(programa);
  let w;
  if (!regra) w = json((await rodarHc(["wait", terminal, "--json", "--timeout", String(ESPERA_DA_SUBIDA_S)])).stdout);
  else {
    // O codex não informa estado no diálogo de confiança da pasta (pesquisa 2.5): o `hc wait` só volta no tempo
    // esgotado. D77: na subida, e só nela, a tela diz se ele parou ali. A decisão de confiar é da pessoa (a fila).
    const fim = Date.now() + ESPERA_DA_SUBIDA_S * 1000;
    for (;;) {
      const r = await rodarHc(["wait", terminal, "--json", "--timeout", String(ESPERA_CURTA_PELA_TELA_S)]);
      w = json(r.stdout);
      // O `hc wait` que falha na hora (terminal que sumiu, `not_found`, saída sem JSON) não pode virar um laço sem
      // pausa de `wait` + `read`: sai com o erro do hc.
      if (r.code !== 0 || !w || w.error) return { ok: false, terminal, erro: `o hc não esperou o ${P.nome} (${programa}): ${erroDoHc(r, "hc wait")}` };
      if (w.status != null || w.exit_code != null || w.signal != null) break;
      const tela = await lerTela(terminal);
      if ("texto" in tela && regra.lerDialogo(tela.texto)) {
        marcarPendente(idDoEpico, { terminal, pasta: idDaPasta, desde: Date.now(), folga: regra.folga }, papel);
        return { ok: true, terminal, esperandoConfianca: true };
      }
      if (Date.now() > fim) return { ok: false, terminal, erro: `o ${P.nome} (${programa}) não informou estado em ${ESPERA_DA_SUBIDA_S} s, e a tela não mostra o diálogo de confiança: veja o terminal dele` };
    }
  }
  if (w?.status === "blocked") {
    // O claude pede para confiar na pasta antes de tudo (pesquisa 2.3). Quem decide é o usuário: a primeira mensagem
    // fica pendente e vai sozinha quando ele ficar `idle` sem turno (a janela Épicos chama `mandarPendente`).
    marcarPendente(idDoEpico, { terminal, pasta: idDaPasta, desde: Date.now() }, papel);
    return { ok: true, terminal, esperandoConfianca: true };
  }
  limparPendente(idDoEpico, papel); // a de um anterior deste épico, se sobrou
  // `ended: true` diz só que a espera acabou (vem até no `idle` da subida); quem saiu tem `exit_code` ou `signal`.
  if (w?.exit_code != null || w?.signal != null) return { ok: false, terminal, erro: `o ${P.nome} saiu logo depois de subir` };
  const s = await rodarHc(["send", terminal, P.mensagem(idDoEpico, caminhos)]);
  if (s.code !== 0) return { ok: false, terminal, erro: `o ${P.nome} subiu, mas a primeira mensagem não foi: ${erroDoHc(s, "hc send")}` };
  return { ok: true, terminal };
}

// --- primeira mensagem pendente --------------------------------------------------------------------------------

/** As pendências (épico → { terminal, pasta }) do papel (o gestor, por padrão; o planejador tem as dele). */
export const lerPendentesDoMod = (papel = PAPEL_GESTOR) => lerPendentes(shared(papelDe(papel).chave));
export const marcarPendente = (idDoEpico, alvo, papel = PAPEL_GESTOR) => {
  const { chave } = papelDe(papel);
  publicar(chave, comPendente(shared(chave), idDoEpico, alvo));
};
export const limparPendente = (idDoEpico, papel = PAPEL_GESTOR) => {
  const { chave } = papelDe(papel);
  publicar(chave, semPendente(shared(chave), idDoEpico));
};

/**
 * Manda a primeira mensagem pendente de um épico, uma vez. Antes do `hc send`, a pendência ganha `enviadoEm` (em
 * `shared`: as outras cópias esperam o `PRAZO_DO_ENVIO_MS`); ela só sai quando o `hc send` volta, e só se ainda é a
 * MESMA (o mesmo `enviadoEm`): um `hc send` lento que volta depois de um reenvio não mexe em nada. Se a plataforma
 * largar o `hc send` (pesquisa 6.10), a pendência volta a valer depois do prazo e o `reenvio` confere no core, na hora,
 * o que houve (`entregaNoCore`): reenvia só com o gestor `idle` sem turno além da `folga`; entregue, só tira a
 * pendência; outro estado, fica para a próxima conferência. A conferência que falha (o `hc ls`) conta na pendência e
 * desiste depois de `FALHAS_ATE_DESISTIR`. No máximo uma entrega. As orientações já foram gravadas no início.
 * `{ ok: true, jaEntregue? }`, `{ ok: false, erro }` (desistiu), `{ ok: false, depois: true, erro? }` (tenta de novo
 * depois; com `erro`, diga à pessoa) ou `{ ok: false, tarde: true }` (a volta de um envio já substituído: nada a dizer).
 */
export async function mandarPendente({ idDoEpico, terminal, pasta, folga = 0, reenvio = false, papel = PAPEL_GESTOR }) {
  const P = papelDe(papel);
  const CHAVE = P.chave;
  const meu = Date.now();
  publicar(CHAVE, comEnvio(shared(CHAVE), idDoEpico, meu));
  const aindaMeu = () => lerPendentesDoMod(papel).epicos[idDoEpico]?.enviadoEm === meu;
  if (reenvio) {
    const r = await rodarHc(["ls", "--json", "--label", `${ROTULO.epico}=${idDoEpico}`]);
    const lista = json(r.stdout)?.terminals;
    if (r.code !== 0 || !Array.isArray(lista)) {
      if (!aindaMeu()) return { ok: false, tarde: true };
      const erro = `o hc não listou os terminais para conferir a entrega: ${erroDoHc(r, "hc ls")}`;
      const falhas = (lerPendentesDoMod(papel).epicos[idDoEpico]?.falhas ?? 0) + 1;
      if (falhas >= FALHAS_ATE_DESISTIR) {
        limparPendente(idDoEpico, papel);
        return { ok: false, terminal, erro };
      }
      publicar(CHAVE, comFalha(shared(CHAVE), idDoEpico));
      return { ok: false, depois: true, terminal, erro };
    }
    const t = lista.find((x) => x?.address === terminal);
    if (!t || !vivo(t)) {
      limparPendente(idDoEpico, papel);
      return { ok: false, terminal, erro: `o ${P.nome} não está mais vivo` };
    }
    const entrega = entregaNoCore(t, folga);
    if (entrega === "entregue") {
      limparPendente(idDoEpico, papel);
      return { ok: true, terminal, jaEntregue: true };
    }
    if (entrega === "esperar") return { ok: false, depois: true, terminal }; // o `enviadoEm` novo adia a próxima conferência
  }
  const caminhos = await caminhosDaPasta(pasta);
  const s = await rodarHc(["send", terminal, P.mensagem(idDoEpico, caminhos)]);
  if (!aindaMeu()) return { ok: false, tarde: true };
  limparPendente(idDoEpico, papel);
  return s.code === 0 ? { ok: true, terminal } : { ok: false, terminal, erro: erroDoHc(s, "hc send") };
}

/** As worktrees do repositório (`git worktree list --porcelain`), ou null se não deu para ler (aí o reconciliar não as usa). */
async function worktreesDe(cwd) {
  if (!cwd) return null;
  try {
    const r = await exec("git", ["-C", cwd, "worktree", "list", "--porcelain"], { timeout: 5000 });
    const saida = String(r?.stdout ?? "");
    return r?.code === 0 && saida.trimStart().startsWith("worktree ") ? saida : null;
  } catch {
    return null;
  }
}

/**
 * Os `--worktrees` do reconciliar. Com `repos` (G02): `git -C <repo> worktree list --porcelain` em cada um, em série, e
 * um `--worktrees <repo>=<saída>` por repositório que respondeu (o que falhou fica de fora: nada dele é limpo). Sem
 * `repos`: a forma de antes, pelas worktrees do repositório em `cwd`.
 */
async function argsDasWorktrees(cwd, repos) {
  if (!repos?.length) {
    const wts = await worktreesDe(cwd);
    return wts ? ["--worktrees", wts] : [];
  }
  const args = [];
  for (const repo of repos) {
    const wts = await worktreesDe(repo);
    if (wts) args.push("--worktrees", `${repo}=${wts}`);
  }
  return args;
}

/**
 * Reconcilia o épico com os terminais do herdr (menos os `mortos` agora) e as worktrees dos repositórios do épico (ou
 * do repositório em `cwd`, sem `repos`): ticket "andando" sem terminal volta a "a fazer" (ou vai a revisão, com relato)
 * e a worktree que sumiu sai do ticket.
 */
async function reconciliarEpico({ idDoEpico, idDaPasta, cwd = null, repos = /** @type {string[]} */ ([]), mortos = new Set() }) {
  const lista = terminaisParaReconciliar(terminals() ?? [], mortos);
  const wts = await argsDasWorktrees(cwd, repos);
  return tickets(["reconciliar", "--epico", idDoEpico, "--pasta", idDaPasta, "--terminais", JSON.stringify({ terminals: lista }), ...wts]);
}

/**
 * A reconciliação que a janela faz sozinha (épico com ticket "andando" e ninguém vivo com o rótulo dele): só depois de
 * conferir no core, na hora, que ninguém do épico está vivo. O `terminals()` do app chega atrasado (medido na M3: um
 * gestor recém-lançado ainda faltava na lista ~150 ms depois do `hc send`, e o reconciliar com ela devolveu a "a fazer" o
 * ticket que ele acabara de iniciar). A lista que vai ao programa também é a do core (`hc ls --json`).
 * `{ ok, pulado? }` ou `{ ok: false, erro }`.
 */
export async function reconciliarSeNinguemVivo({ idDoEpico, idDaPasta, cwd = null, repos = /** @type {string[]} */ ([]) }) {
  const doEpico = await rodarHc(["ls", "--json", "--label", `${ROTULO.epico}=${idDoEpico}`]);
  const vivosDoEpico = json(doEpico.stdout)?.terminals;
  if (doEpico.code !== 0 || !Array.isArray(vivosDoEpico)) return { ok: false, erro: `o hc não listou os terminais: ${erroDoHc(doEpico, "hc ls")}` };
  // O planejador não mexe em ticket (o `hc ls --json` não traz rótulo: ele sai pelo nome).
  if (vivosDoEpico.some((t) => vivo(t) && t.name !== nomeDoPlanejador(idDoEpico))) return { ok: true, pulado: true };
  const todos = await rodarHc(["ls", "--json"]);
  const lista = json(todos.stdout)?.terminals;
  if (todos.code !== 0 || !Array.isArray(lista)) return { ok: false, erro: `o hc não listou os terminais: ${erroDoHc(todos, "hc ls")}` };
  const wts = await argsDasWorktrees(cwd, repos);
  return tickets(["reconciliar", "--epico", idDoEpico, "--pasta", idDaPasta, "--terminais", JSON.stringify({ terminals: terminaisParaReconciliar(lista) }), ...wts]);
}

/**
 * Para a árvore do épico: mata o gestor (a cascata leva filhos e netos, pesquisa 3.14), depois, pelo rótulo
 * `jsmd-herdr.epico`, quem sobrou (lançado com `--outlive-parent`; pelo `terminals()` e pela lista do core), reconcilia o épico (`reconciliarEpico`, com as
 * worktrees do repositório em `cwd`) e mata os órfãos que o reconciliar apontar (terminal do épico que nasceu no meio).
 */
export async function pararArvore({ idDoEpico, idDaPasta, cwd = /** @type {string | null} */ (null), repos = /** @type {string[]} */ ([]) }) {
  const plano = planoDeParada(terminals() ?? [], idDoEpico);
  const mortos = new Set();
  const falhas = [];
  const matar = async (alvo) => {
    const r = await rodarHc(["kill", alvo, "--json"]);
    // 0: morreu (ou já tinha terminado, na cascata); 3: não existe mais.
    if (r.code === 0 || r.code === 3) mortos.add(alvo);
    else falhas.push(`${alvo}: ${erroDoHc(r, "hc kill")}`);
  };
  for (const alvo of [plano.gestor, ...plano.outros].filter(Boolean)) await matar(alvo);
  // O `terminals()` chega atrasado: quem nasceu agora (o core já tem, o app ainda não) sai pela lista do core, na hora.
  const doCore = json((await rodarHc(["ls", "--json", "--label", `${ROTULO.epico}=${idDoEpico}`])).stdout)?.terminals;
  for (const t of Array.isArray(doCore) ? doCore : []) if (vivo(t) && typeof t.address === "string" && !mortos.has(t.address)) await matar(t.address);
  limparPendente(idDoEpico); // o gestor que esperava a confiança morreu junto
  limparPendente(idDoEpico, PAPEL_PLANEJADOR); // e o planejador também (ele tem o rótulo do épico)
  const rec = await reconciliarEpico({ idDoEpico, idDaPasta, cwd, repos, mortos });
  for (const orfao of rec?.ok ? rec.orfaos ?? [] : []) if (typeof orfao === "string" && !mortos.has(orfao)) await matar(orfao);
  return { mortos: [...mortos], falhas, reconciliacao: rec };
}

/** Escreve um texto num arquivo novo de `tmp/` (a descrição e as instruções vão por arquivo) e o devolve; `apagar` depois. */
export async function arquivoTemporario(nome, texto) {
  const caminho = `${caminhosDe(appHome()).tmp}/${nome}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.md`;
  await gravarCriandoPasta(caminho, texto, null);
  return caminho;
}
export async function apagar(caminho) {
  try {
    await exec("rm", ["-f", "--", caminho], { timeout: 5000 });
  } catch {
    // fica em tmp/: não atrapalha
  }
}

/**
 * Cria um épico na pasta (com as instruções do usuário, se houver). G02: `repos` (vão em JSON: caminho com vírgula),
 * `espaco`, `pastaGestor` e `contexto` (por arquivo, como as instruções).
 */
export async function novoEpico({ idDaPasta, titulo, instrucoes = "", repos = [], espaco = "", pastaGestor = "", contexto = "" }) {
  const arq = instrucoes.trim() ? await arquivoTemporario("instrucoes", instrucoes) : null;
  const ctx = contexto.trim() ? await arquivoTemporario("contexto", contexto) : null;
  try {
    return await tickets(["epico-novo", "--pasta", idDaPasta, "--titulo", titulo, ...(arq ? ["--instrucoes", arq] : []),
      ...(repos.length ? ["--repos", JSON.stringify(repos)] : []), ...(espaco.trim() ? ["--espaco", espaco.trim()] : []),
      ...(pastaGestor.trim() ? ["--pasta-gestor", pastaGestor.trim()] : []), ...(ctx ? ["--contexto", ctx] : [])]);
  } finally {
    if (arq) await apagar(arq);
    if (ctx) await apagar(ctx);
  }
}

/** Troca o `## Contexto` do épico (por arquivo; vazio tira). */
export async function definirContextoDoEpico({ idDoEpico, idDaPasta, contexto }) {
  const arq = await arquivoTemporario("contexto", contexto ?? "");
  try {
    return await tickets(["contexto", "--epico", idDoEpico, "--pasta", idDaPasta, "--arquivo", arq]);
  } finally {
    await apagar(arq);
  }
}

/**
 * Muda os repositórios, o espaço e a pasta do gestor do épico (só o que vier). `reposSeVazio`: a migração do épico
 * antigo, gravada só se ele ainda não tem repositórios (a resposta traz os `repos` que valem, sem reler o épico).
 * @param {{ idDoEpico: string, idDaPasta: string, repos?: string[], reposSeVazio?: string[], espaco?: string, pastaGestor?: string }} p
 */
export const configurarEpico = ({ idDoEpico, idDaPasta, repos, reposSeVazio, espaco, pastaGestor }) =>
  tickets(["configurar", "--epico", idDoEpico, "--pasta", idDaPasta,
    ...(repos !== undefined ? ["--repos", JSON.stringify(repos)] : []), ...(reposSeVazio !== undefined ? ["--repos-se-vazio", JSON.stringify(reposSeVazio)] : []),
    ...(espaco !== undefined ? ["--espaco", espaco] : []), ...(pastaGestor !== undefined ? ["--pasta-gestor", pastaGestor] : [])]);

/** Cria um ticket no épico; a descrição vai por arquivo (apagado depois). `origem`: "local" ou "entrada". */
export async function novoTicket({ idDoEpico, idDaPasta, titulo, descricao = "", origem = null }) {
  const arq = descricao.trim() ? await arquivoTemporario("descricao", descricao) : null;
  try {
    return await tickets(["ticket-novo", "--epico", idDoEpico, "--pasta", idDaPasta, "--titulo", titulo,
      ...(arq ? ["--descricao-arquivo", arq] : []), ...(origem ? ["--origem", origem] : [])]);
  } finally {
    if (arq) await apagar(arq);
  }
}

/** Troca as instruções do épico (vão no épico; o gestor as lê no `listar --epico`). */
export async function definirInstrucoesDoEpico({ idDoEpico, idDaPasta, instrucoes }) {
  const arq = await arquivoTemporario("instrucoes", instrucoes ?? "");
  try {
    return await tickets(["instrucoes", "--epico", idDoEpico, "--pasta", idDaPasta, "--arquivo", arq]);
  } finally {
    await apagar(arq);
  }
}

/** Troca o título do épico (o id e o arquivo ficam). */
export const definirTituloDoEpico = ({ idDoEpico, idDaPasta, titulo }) =>
  tickets(["titulo", "--epico", idDoEpico, "--pasta", idDaPasta, "--titulo", titulo]);

/** O épico com as instruções (`listar --epico`), para o diálogo de editar. */
export const lerEpicoComInstrucoes = ({ idDoEpico, idDaPasta }) =>
  tickets(["listar", "--epico", idDoEpico, "--pasta", idDaPasta]);

/** Move um ticket pelo programa (a janela só oferece o que `movimentosDe` deixa). */
export const moverTicket = ({ idDoEpico, idDaPasta, ticket, para, motivo = para === "bloqueado" ? "bloqueado na janela Épicos" : "" }) =>
  tickets(["mover", "--epico", idDoEpico, "--pasta", idDaPasta, "--ticket", ticket, "--estado", para, ...(motivo ? ["--motivo", motivo] : [])]);

// --- propostas do planejador (M7): a janela só lê e, pelo clique do usuário, aprova ou descarta uma por vez ---------

/** As linhas das propostas da pasta (`null`: todas as pastas), sem a descrição. */
export const lerPropostas = (idDaPasta) => tickets(idDaPasta ? ["propostas", "--pasta", idDaPasta] : ["propostas"]);
/** Uma proposta inteira: a descrição e as dependências (o que a pessoa vê antes de aprovar). */
export const lerProposta = ({ idDoEpico, idDaPasta, proposta }) =>
  tickets(["propostas", "--epico", idDoEpico, "--pasta", idDaPasta, "--proposta", proposta]);
/** Aprova: vira ticket "a fazer" com origem `planejador` (só depois de a pessoa ver o texto). */
export const aprovarProposta = ({ idDoEpico, idDaPasta, proposta }) =>
  tickets(["aprovar", "--epico", idDoEpico, "--pasta", idDaPasta, "--proposta", proposta]);
/** Descarta: some do épico; quem dependia dela ganha um aviso. */
export const descartarProposta = ({ idDoEpico, idDaPasta, proposta }) =>
  tickets(["descartar", "--epico", idDoEpico, "--pasta", idDaPasta, "--proposta", proposta]);
