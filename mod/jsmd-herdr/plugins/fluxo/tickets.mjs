// O único programa que grava transições de ticket (M3, D56). Usado pelo mod (`exec(node, [script, ...])`) e pelo
// gestor (o comando vai nas orientações). Node 18+, só módulos do núcleo e `../lib/epico.js`.
//
// Uso: node tickets.mjs <comando> --casa <casa do herdr-app> [opções]. Saída: um JSON numa linha em stdout. Erro:
// `{"ok":false,"erro":…,"codigo":n}` em stdout, a mensagem em stderr e o código de saída n
// (1 recusado, 2 uso, 3 não achado, 4 ocupado: a trava não saiu em ~2 s).
//
//   epico-novo  --pasta <id> --titulo <t> [--id <id>] [--instrucoes <arquivo>] [--repos <c1,c2 ou array JSON>]
//               [--espaco <id>] [--pasta-gestor <caminho absoluto>] [--contexto <arquivo>]
//   instrucoes  --epico <id> --arquivo <arq>                            (troca as instruções do épico; arquivo vazio tira)
//   contexto    --epico <id> --arquivo <arq>                            (troca o ## Contexto do épico; arquivo vazio tira)
//   configurar  --epico <id> [--repos <lista>] [--repos-se-vazio <lista>] [--espaco <id>] [--pasta-gestor <caminho>]
//               (muda só o que veio; `--repos-se-vazio` grava só se o épico ainda não tem repos; devolve `repos` e
//               `avisos`: os tickets que citam um repositório que saiu da lista, que ficam como estão)
//   titulo      --epico <id> --titulo <t>                               (troca o título do épico; o id fica)
//   ticket-novo --epico <id> --titulo <t> [--descricao-arquivo <arq>] [--origem local|entrada] [--responsavel <r>] [--repos <lista>]
//               (a origem planejador só vem do aprovar)
//   listar      [--pasta <id>] [--epico <id>] [--pagina <cursor>]      (abaixo de 1 MiB; `proximo` continua; com
//                                                                        --epico, traz também as `instrucoes` e o `contexto`)
//   ver         --epico <id> --ticket <id>                              (a descrição: o prompt nunca leva o texto)
//   iniciar     --epico <id> --ticket <id> --execucao <id> --terminal <t> [--worktree <p>] [--branch <b>] [--responsavel <r>]
//               [--repos <lista>] [--worktrees <lista>] [--branches <lista>]  (listas na mesma ordem: um par por repositório)
//   relatar     --epico <id> --ticket <id> --execucao <id> --arquivo <relato>
//   mover       --epico <id> --ticket <id> --estado <e> [--execucao <id>] [--motivo <t>]
//   proposta-nova --epico <id> --titulo <t> [--descricao-arquivo <arq>] [--depende <ids, separados por vírgula>]
//               (M7: o planejador propõe; a proposta fica em `## Propostas`, fora do `listar`)
//   propostas   [--pasta <id>] [--epico <id>] [--proposta <id>]        (as linhas, sem descrição; com --proposta,
//                                                                        a descrição e as dependências dela)
//   aprovar     --epico <id> --proposta <id>                            (vira ticket a-fazer, origem planejador;
//                                                                        só pelo clique do usuário na janela)
//   descartar   --epico <id> --proposta <id>                            (apaga; quem dependia dela ganha um aviso)
//   reconciliar --epico <id> --terminais <arquivo ou o próprio JSON de `hc ls --json`>
//               [--terminais-do-epico <o mesmo, de `hc ls --json --label jsmd-herdr.epico=<id>`>]
//               [--worktrees <arquivo ou a própria saída de `git worktree list --porcelain`>] [--max-voltas <n>]
//               (vários repositórios: um `--worktrees <repo>=<saída de git -C <repo> worktree list --porcelain>` por
//               repositório; saída vazia ou com erro do git não limpa nada daquele repositório e volta em `avisos`)
//   --versao
// Todo comando aceita `--pasta` para desempatar um id de épico repetido em duas pastas.
//
// Dados em <casa>/data/jsmd-herdr-mod/: `epicos/<pasta>/<épico>.md` (trava `<épico>.lock` ao lado) e
// `relatos/<épico>/<ticket>-<execução>.md`. Escrita atômica (temporário + rename). AS_TICKETS_QUEDA=<ponto> mata o
// processo num ponto, para os testes de queda.
import { existsSync, linkSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { DADOS } from "../../lib/caminhos.js";
import * as modelo from "./epico.js";
import { comRotulosDoEpico } from "./rotulos-do-epico.js";

const VERSAO = 1;
const LIMITE_DA_SAIDA = 900 * 1024;
const MAX_DESCRICAO = 256 * 1024;
const MAX_INSTRUCOES = 64 * 1024;
const MAX_CONTEXTO = 64 * 1024;
const MAX_RELATO = 4 * 1024 * 1024;
// AS_TICKETS_MAX_EPICO=<bytes> baixa o teto nos testes (como o AS_TICKETS_QUEDA); nunca sobe acima de 32 MiB.
const MAX_EPICO = Math.min(32 * 1024 * 1024, Number(process.env.AS_TICKETS_MAX_EPICO) || Infinity);
// A soma das descrições das propostas de um épico, bem abaixo de MAX_EPICO: sobra espaço para aprovar e descartar.
const MAX_TEXTO_DAS_PROPOSTAS = Math.floor(MAX_EPICO / 4);
const MAX_VER = 512 * 1024;
const ESPERA_DA_TRAVA = 2000;
const TRAVA_VELHA = 30_000;

class Falha extends Error {
  constructor(codigo, mensagem) {
    super(mensagem);
    this.codigo = codigo;
  }
}
const recusa = (m) => new Falha(1, m);
const uso = (m) => new Falha(2, m);
const naoAchado = (m) => new Falha(3, m);

function queda(ponto) {
  if (process.env.AS_TICKETS_QUEDA === ponto) process.kill(process.pid, "SIGKILL");
}

function dormir(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const sufixo = () => `${process.pid}-${Math.random().toString(36).slice(2, 10)}`;

// ---------------------------------------------------------------------------------------------------------------
// Argumentos

const OPCOES = {
  "epico-novo": { obrigatorias: ["pasta", "titulo"], opcionais: ["id", "instrucoes", "repos", "espaco", "pasta-gestor", "contexto"] },
  instrucoes: { obrigatorias: ["epico", "arquivo"], opcionais: ["pasta"] },
  contexto: { obrigatorias: ["epico", "arquivo"], opcionais: ["pasta"] },
  configurar: { obrigatorias: ["epico"], opcionais: ["pasta", "repos", "repos-se-vazio", "espaco", "pasta-gestor"] },
  titulo: { obrigatorias: ["epico", "titulo"], opcionais: ["pasta"] },
  "ticket-novo": { obrigatorias: ["epico", "titulo"], opcionais: ["pasta", "descricao-arquivo", "origem", "responsavel", "repos"] },
  listar: { obrigatorias: [], opcionais: ["pasta", "epico", "pagina"] },
  ver: { obrigatorias: ["epico", "ticket"], opcionais: ["pasta"] },
  iniciar: { obrigatorias: ["epico", "ticket", "execucao", "terminal"], opcionais: ["pasta", "worktree", "branch", "responsavel", "repos", "worktrees", "branches"] },
  relatar: { obrigatorias: ["epico", "ticket", "execucao", "arquivo"], opcionais: ["pasta"] },
  mover: { obrigatorias: ["epico", "ticket", "estado"], opcionais: ["pasta", "execucao", "motivo"] },
  reconciliar: { obrigatorias: ["epico", "terminais"], opcionais: ["pasta", "terminais-do-epico", "worktrees", "max-voltas"] },
  "proposta-nova": { obrigatorias: ["epico", "titulo"], opcionais: ["pasta", "descricao-arquivo", "depende"] },
  propostas: { obrigatorias: [], opcionais: ["pasta", "epico", "proposta"] },
  aprovar: { obrigatorias: ["epico", "proposta"], opcionais: ["pasta"] },
  descartar: { obrigatorias: ["epico", "proposta"], opcionais: ["pasta"] },
};

/** As opções que valem repetidas (cada ocorrência conta; nas outras, a última vence). */
const REPETIVEIS = { reconciliar: ["worktrees"] };

function lerArgumentos(argv) {
  const [comando, ...resto] = argv;
  const spec = OPCOES[comando];
  if (!spec) throw uso(`comando desconhecido: ${comando ?? "(nenhum)"} (use ${Object.keys(OPCOES).join(", ")})`);
  const o = {};
  for (let i = 0; i < resto.length; i++) {
    const a = resto[i];
    if (!a.startsWith("--")) throw uso(`argumento solto: ${a}`);
    const nome = a.slice(2);
    if (nome !== "casa" && !spec.obrigatorias.includes(nome) && !spec.opcionais.includes(nome)) throw uso(`opção desconhecida em ${comando}: --${nome}`);
    if (i + 1 >= resto.length) throw uso(`falta o valor de --${nome}`);
    const valor = resto[++i];
    if ((REPETIVEIS[comando] ?? []).includes(nome)) (o[nome] ??= []).push(valor);
    else o[nome] = valor;
  }
  if (!o.casa) throw uso("falta --casa <casa do herdr-app>");
  for (const n of spec.obrigatorias) if (o[n] === undefined || o[n] === "") throw uso(`${comando} precisa de --${n}`);
  for (const n of ["pasta", "epico", "ticket", "execucao", "id"]) {
    if (o[n] !== undefined && !modelo.idValido(o[n])) throw uso(`--${n} inválido: ${JSON.stringify(o[n])}`);
  }
  if (o.proposta !== undefined && !modelo.idDeProposta(o.proposta)) throw uso(`--proposta inválida: ${JSON.stringify(o.proposta)} (é p e um número)`);
  if (o.proposta !== undefined && comando === "propostas" && !o.epico) throw uso("propostas --proposta precisa de --epico");
  if (o.repos !== undefined && o["repos-se-vazio"] !== undefined) throw uso("use --repos ou --repos-se-vazio, não os dois");
  for (const n of ["repos", "repos-se-vazio"]) if (o[n] !== undefined) o[n] = lerRepos(o[n], `--${n}`);
  if (comando === "iniciar") {
    for (const n of ["worktrees", "branches"]) {
      if (o[n] !== undefined && !modelo.paresLegiveis(o[n])) throw uso(`--${n}: o array JSON não se lê: ${JSON.stringify(o[n])}`);
    }
  }
  if (o["pasta-gestor"] !== undefined && o["pasta-gestor"].trim() && !modelo.caminhoAbsoluto(o["pasta-gestor"].trim())) {
    throw uso(`--pasta-gestor precisa ser um caminho absoluto: ${JSON.stringify(o["pasta-gestor"])}`);
  }
  return { comando, o };
}

/** `--repos`: "c1,c2" ou um array JSON (caminho com vírgula); só caminhos absolutos, no máximo 16. */
function lerRepos(valor, opcao) {
  const { repos, invalidos, demais } = modelo.listaDeRepos(valor);
  if (invalidos.length) throw uso(`${opcao}: repositório precisa ser caminho absoluto: ${invalidos.map((x) => JSON.stringify(x)).join(", ")}`);
  if (demais) throw uso(`${opcao}: no máximo ${modelo.MAX_REPOS} repositórios (vieram ${repos.length + demais})`);
  return repos;
}

// ---------------------------------------------------------------------------------------------------------------
// Arquivos

const dados = (o) => join(o.casa, DADOS);
const pastaDosEpicos = (o) => join(dados(o), "epicos");

function lerTexto(caminho, max, oQue) {
  let st;
  try {
    st = statSync(caminho);
  } catch {
    throw naoAchado(`${oQue} não existe: ${caminho}`);
  }
  if (!st.isFile()) throw uso(`${oQue} não é arquivo: ${caminho}`);
  if (st.size > max) throw recusa(`${oQue} grande demais (${st.size} bytes; máximo ${max})`);
  return readFileSync(caminho, "utf8");
}

function subpastas(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && modelo.idValido(d.name)).map((d) => d.name).sort();
  } catch {
    return [];
  }
}

function epicosDaPasta(o, pasta) {
  try {
    return readdirSync(join(pastaDosEpicos(o), pasta))
      .filter((n) => n.endsWith(".md") && modelo.idValido(n.slice(0, -3)))
      .map((n) => n.slice(0, -3))
      .sort();
  } catch {
    return [];
  }
}

/** Onde mora o épico `id`: pela pasta, se veio, ou procurando em todas. */
function acharEpico(o, id, pasta = o.pasta) {
  const pastas = pasta ? [pasta] : subpastas(pastaDosEpicos(o));
  const achados = pastas.filter((p) => existsSync(join(pastaDosEpicos(o), p, `${id}.md`)));
  if (achados.length === 0) throw naoAchado(`o épico ${id} não existe${pasta ? ` na pasta ${pasta}` : ""}`);
  if (achados.length > 1) throw uso(`o épico ${id} existe em mais de uma pasta (${achados.join(", ")}); use --pasta`);
  return { pasta: achados[0], arquivo: join(pastaDosEpicos(o), achados[0], `${id}.md`) };
}

function lerEpico(local, id) {
  const e = modelo.ler(lerTexto(local.arquivo, MAX_EPICO, "o épico"), { id, pasta: local.pasta });
  // O nome do arquivo manda: é por ele que os comandos acham o épico e os relatos.
  return { ...e, id, pasta: local.pasta };
}

/** Escreve num temporário ao lado e troca pelo rename: quem lê vê o arquivo velho ou o novo, nunca a metade. */
function gravarAtomico(arquivo, texto) {
  mkdirSync(dirname(arquivo), { recursive: true });
  const tmp = join(dirname(arquivo), `.${basename(arquivo)}.tmp-${sufixo()}`);
  writeFileSync(tmp, texto);
  queda("gravar:antes-do-rename");
  renameSync(tmp, arquivo);
}

/** Cria o arquivo só se não existir (link do temporário), sem trocar o de outro processo. */
function criarExclusivo(arquivo, texto) {
  mkdirSync(dirname(arquivo), { recursive: true });
  const tmp = join(dirname(arquivo), `.${basename(arquivo)}.tmp-${sufixo()}`);
  writeFileSync(tmp, texto);
  try {
    linkSync(tmp, arquivo);
    return true;
  } catch (err) {
    if (err.code === "EEXIST") return false;
    throw err;
  } finally {
    unlinkSync(tmp);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Trava: `<épico>.lock` com o pid; espera curta; quebra a trava de processo morto (ou velha demais).

function pidVivo(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

function travaVelha(caminho) {
  let texto;
  let mtime;
  try {
    texto = readFileSync(caminho, "utf8");
    mtime = statSync(caminho).mtimeMs;
  } catch {
    return null; // sumiu: tenta de novo
  }
  let dono = null;
  try {
    dono = JSON.parse(texto);
  } catch {
    // ilegível: vale a idade
  }
  const desde = Number.isFinite(dono?.desde) ? dono.desde : mtime;
  if (!dono || !pidVivo(dono.pid) || Date.now() - desde > TRAVA_VELHA) return texto;
  return null;
}

function quebrar(caminho, textoVelho) {
  const tirada = `${caminho}.quebrada-${sufixo()}`;
  try {
    renameSync(caminho, tirada);
  } catch {
    return;
  }
  let lido = "";
  try {
    lido = readFileSync(tirada, "utf8");
  } catch {
    // some sozinha
  }
  if (lido !== textoVelho) {
    // Peguei a trava nova de outro processo no meio: devolve.
    try {
      linkSync(tirada, caminho);
    } catch {
      // outro já travou de novo; a dele vale
    }
  }
  try {
    unlinkSync(tirada);
  } catch {
    // já foi
  }
}

function limparRestos(dir, id) {
  let nomes = [];
  try {
    nomes = readdirSync(dir);
  } catch {
    return;
  }
  for (const n of nomes) {
    const tmpDoEpico = n.startsWith(`.${id}.md.tmp-`);
    const m = /^\.?[^/]*\.(?:lock|md)\.tmp-(\d+)-/.exec(n) ?? /\.lock\.quebrada-(\d+)-/.exec(n);
    if (tmpDoEpico || (m && !pidVivo(Number(m[1])))) {
      try {
        unlinkSync(join(dir, n));
      } catch {
        // outro limpou
      }
    }
  }
}

function comTrava(local, id, fn) {
  const caminho = join(dirname(local.arquivo), `${id}.lock`);
  const meu = JSON.stringify({ pid: process.pid, desde: Date.now() });
  const limite = Date.now() + ESPERA_DA_TRAVA;
  for (;;) {
    if (criarExclusivo(caminho, meu)) break;
    const velha = travaVelha(caminho);
    if (velha !== null) {
      quebrar(caminho, velha);
      continue;
    }
    if (Date.now() > limite) throw new Falha(4, `o épico ${id} está ocupado por outro processo (trava ${caminho}); tente de novo`);
    dormir(15 + Math.floor(Math.random() * 25));
  }
  try {
    limparRestos(dirname(local.arquivo), id);
    return fn();
  } finally {
    try {
      if (readFileSync(caminho, "utf8") === meu) unlinkSync(caminho);
    } catch {
      // já não é minha
    }
  }
}

/** Lê o épico sob a trava, aplica `fn` e grava se mudou. `fn` devolve `{ epico, mudou, ... }` ou lança. */
function transacao(o, fn) {
  const local = acharEpico(o, o.epico);
  return comTrava(local, o.epico, () => {
    const r = fn(lerEpico(local, o.epico));
    if (r.erro) throw recusa(r.erro);
    if (r.antesDeGravar) r.antesDeGravar();
    if (r.mudou) {
      const texto = modelo.escrever(r.epico);
      // Um épico acima de MAX_EPICO não se lê mais (todo comando recusaria): não grava, e o arquivo fica como estava.
      const tamanho = Buffer.byteLength(texto);
      if (tamanho > MAX_EPICO) throw recusa(`o épico ${o.epico} passaria do tamanho máximo (${tamanho} bytes; máximo ${MAX_EPICO}): nada foi gravado`);
      gravarAtomico(local.arquivo, texto);
    }
    return r;
  });
}

const agora = () => new Date().toISOString();
const ticketDe = (e, id) => e.tickets.find((t) => t.id === id);
const caminhoDoRelato = (o, e, t, x) => join(dados(o), modelo.caminhoDoRelato(e, t, x));

// ---------------------------------------------------------------------------------------------------------------
// Comandos

function slug(titulo) {
  const s = String(titulo).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
  return s || "epico";
}

const COMANDOS = {
  "epico-novo"(o) {
    const instrucoes = o.instrucoes ? lerTexto(o.instrucoes, MAX_INSTRUCOES, "o arquivo de instruções") : "";
    const contexto = o.contexto ? lerTexto(o.contexto, MAX_CONTEXTO, "o arquivo de contexto") : "";
    const existe = (id) => subpastas(pastaDosEpicos(o)).some((p) => existsSync(join(pastaDosEpicos(o), p, `${id}.md`)));
    const base = o.id ?? slug(o.titulo);
    for (let n = 1; n < 1000; n++) {
      const id = n === 1 ? base : `${base.slice(0, 60)}-${n}`;
      if (existe(id)) {
        if (o.id) throw recusa(`já existe um épico com o id ${id}`);
        continue;
      }
      const e = modelo.novoEpico({
        id, titulo: o.titulo, pasta: o.pasta, instrucoes, agora: agora(), repos: o.repos ?? [], espaco: o.espaco ?? "", pastaGestor: o["pasta-gestor"] ?? "", contexto,
      });
      const arquivo = join(pastaDosEpicos(o), o.pasta, `${id}.md`);
      if (!criarExclusivo(arquivo, modelo.escrever(e))) continue;
      return { epico: { id, pasta: o.pasta, titulo: e.titulo, arquivo } };
    }
    throw recusa("não achei um id livre para o épico");
  },

  instrucoes(o) {
    const texto = lerTexto(o.arquivo, MAX_INSTRUCOES, "o arquivo de instruções");
    const r = transacao(o, (e) => modelo.definirInstrucoes(e, texto));
    return { mudou: r.mudou, epico: o.epico };
  },

  contexto(o) {
    const texto = lerTexto(o.arquivo, MAX_CONTEXTO, "o arquivo de contexto");
    const r = transacao(o, (e) => modelo.definirContexto(e, texto));
    return { mudou: r.mudou, epico: o.epico };
  },

  configurar(o) {
    const r = transacao(o, (e) => {
      let atual = e;
      let mudou = false;
      let avisos = [];
      const aplicar = (n) => {
        if (n.erro) throw recusa(n.erro);
        atual = n.epico;
        mudou ||= n.mudou;
        if (n.avisos) avisos = n.avisos;
      };
      // `--repos-se-vazio`: a migração da vista (o épico antigo ganha o repositório da pasta), decidida sob a trava.
      if (o.repos !== undefined) aplicar(modelo.definirRepos(atual, o.repos));
      else if (o["repos-se-vazio"] !== undefined && !(atual.repos ?? []).length) aplicar(modelo.definirRepos(atual, o["repos-se-vazio"]));
      if (o.espaco !== undefined) aplicar(modelo.definirEspaco(atual, o.espaco));
      if (o["pasta-gestor"] !== undefined) aplicar(modelo.definirPastaGestor(atual, o["pasta-gestor"]));
      return { epico: atual, mudou, avisos };
    });
    return { mudou: r.mudou, epico: o.epico, repos: r.epico.repos ?? [], avisos: r.avisos };
  },

  titulo(o) {
    const r = transacao(o, (e) => modelo.definirTitulo(e, o.titulo));
    return { mudou: r.mudou, epico: o.epico };
  },

  "ticket-novo"(o) {
    const descricao = o["descricao-arquivo"] ? lerTexto(o["descricao-arquivo"], MAX_DESCRICAO, "o arquivo de descrição") : "";
    const r = transacao(o, (e) => {
      const n = modelo.novoTicket(e, { titulo: o.titulo, descricao, origem: o.origem ?? "local", responsavel: o.responsavel, agora: agora(), repos: o.repos ?? [] });
      return n.erro ? n : { ...n, mudou: true };
    });
    return { epico: o.epico, ticket: modelo.resumoDoTicket(r.ticket) };
  },

  listar(o) {
    const lista = [];
    if (o.epico) lista.push({ id: o.epico, ...acharEpico(o, o.epico) });
    else for (const p of o.pasta ? [o.pasta] : subpastas(pastaDosEpicos(o))) {
      for (const id of epicosDaPasta(o, p)) lista.push({ id, pasta: p, arquivo: join(pastaDosEpicos(o), p, `${id}.md`) });
    }
    const [ei0, ti0] = String(o.pagina ?? "0:0").split(":").map(Number);
    if (!Number.isInteger(ei0) || !Number.isInteger(ti0) || ei0 < 0 || ti0 < 0) throw uso(`--pagina inválida: ${o.pagina}`);
    const epicos = [];
    const erros = [];
    let usado = 200;
    let proximo = null;
    for (let ei = ei0; ei < lista.length && proximo === null; ei++) {
      let e;
      try {
        e = lerEpico(lista[ei], lista[ei].id);
      } catch (err) {
        erros.push({ epico: lista[ei].id, pasta: lista[ei].pasta, erro: err.message });
        continue;
      }
      const { tickets, ...cabeca } = modelo.resumo(e);
      // Pedido um épico só (o gestor dele), vão junto as instruções do usuário para ele.
      const saida = { ...cabeca, ...(o.epico ? { instrucoes: e.instrucoes, contexto: e.contexto } : {}), tickets: [] };
      usado += Buffer.byteLength(JSON.stringify(saida)) + 1;
      for (let ti = ei === ei0 ? ti0 : 0; ti < tickets.length; ti++) {
        const tamanho = Buffer.byteLength(JSON.stringify(tickets[ti])) + 1;
        if (usado + tamanho > LIMITE_DA_SAIDA && (saida.tickets.length || epicos.length)) {
          proximo = `${ei}:${ti}`;
          break;
        }
        usado += tamanho;
        saida.tickets.push(tickets[ti]);
      }
      epicos.push(saida);
    }
    return { epicos, erros, proximo, cortado: proximo !== null };
  },

  ver(o) {
    const local = acharEpico(o, o.epico);
    const e = lerEpico(local, o.epico);
    const t = ticketDe(e, o.ticket);
    if (!t) throw naoAchado(`o ticket ${o.ticket} não existe no épico ${o.epico}`);
    const cortado = Buffer.byteLength(t.descricao) > MAX_VER;
    const descricao = cortado ? Buffer.from(t.descricao).subarray(0, MAX_VER).toString("utf8") : t.descricao;
    return {
      epico: { id: e.id, titulo: e.titulo, pasta: e.pasta, instrucoes: e.instrucoes, repos: e.repos, espaco: e.espaco, pastaGestor: e.pastaGestor, contexto: e.contexto },
      ticket: { ...modelo.resumoDoTicket(t), descricao },
      cortado,
    };
  },

  iniciar(o) {
    const r = transacao(o, (e) => {
      const n = modelo.iniciar(e, o.ticket, {
        execucao: o.execucao, terminal: o.terminal, worktree: o.worktree, branch: o.branch, responsavel: o.responsavel, agora: agora(),
        repos: o.repos, worktrees: o.worktrees, branches: o.branches,
      });
      return { ...n, antesDeGravar: () => queda("iniciar:antes-de-gravar") };
    });
    queda("iniciar:depois-de-gravar");
    return { mudou: r.mudou, ticket: modelo.resumoDoTicket(ticketDe(r.epico, o.ticket)) };
  },

  relatar(o) {
    const texto = lerTexto(o.arquivo, MAX_RELATO, "o arquivo de relato");
    const r = transacao(o, (e) => {
      const n = modelo.registrarRelato(e, o.ticket, { execucao: o.execucao });
      if (n.erro) return n;
      // O relato vai para o disco antes do épico: uma queda aqui deixa o arquivo, e o reconciliar o acha.
      gravarAtomico(caminhoDoRelato(o, e.id, o.ticket, o.execucao), texto);
      return { ...n, antesDeGravar: () => queda("relatar:antes-de-gravar") };
    });
    return { mudou: r.mudou, relato: modelo.caminhoDoRelato(o.epico, o.ticket, o.execucao), ticket: modelo.resumoDoTicket(ticketDe(r.epico, o.ticket)) };
  },

  mover(o) {
    const r = transacao(o, (e) => {
      const t = ticketDe(e, o.ticket);
      const temRelato = Boolean(t?.execucao) && existsSync(caminhoDoRelato(o, e.id, t.id, t.execucao));
      return modelo.mover(e, o.ticket, { para: o.estado, execucao: o.execucao, motivo: o.motivo, temRelato, agora: agora() });
    });
    return { mudou: r.mudou, ticket: modelo.resumoDoTicket(ticketDe(r.epico, o.ticket)) };
  },

  "proposta-nova"(o) {
    const descricao = o["descricao-arquivo"] ? lerTexto(o["descricao-arquivo"], MAX_DESCRICAO, "o arquivo de descrição") : "";
    const r = transacao(o, (e) => {
      const usado = (e.propostas ?? []).reduce((n, p) => n + Buffer.byteLength(p.descricao), 0);
      if (usado + Buffer.byteLength(descricao) > MAX_TEXTO_DAS_PROPOSTAS) {
        return { erro: `as propostas do épico ${o.epico} já somam ${usado} bytes de descrição (máximo ${MAX_TEXTO_DAS_PROPOSTAS}): aprove ou descarte antes de propor mais` };
      }
      const n = modelo.novaProposta(e, { titulo: o.titulo, descricao, depende: o.depende ?? "", agora: agora() });
      return n.erro ? n : { ...n, mudou: true };
    });
    return { epico: o.epico, proposta: modelo.resumoDaProposta(r.proposta) };
  },

  propostas(o) {
    if (o.proposta) {
      const e = lerEpico(acharEpico(o, o.epico), o.epico);
      const p = (e.propostas ?? []).find((x) => x.id === o.proposta);
      if (!p) throw naoAchado(`a proposta ${o.proposta} não existe no épico ${o.epico}`);
      const cortado = Buffer.byteLength(p.descricao) > MAX_VER;
      const descricao = cortado ? Buffer.from(p.descricao).subarray(0, MAX_VER).toString("utf8") : p.descricao;
      const dependencias = p.depende.map((id) => {
        const t = e.tickets.find((x) => x.id === id);
        if (t) return { id, tipo: "ticket", titulo: t.titulo, estado: t.estado };
        const q = e.propostas.find((x) => x.id === id);
        return q ? { id, tipo: "proposta", titulo: q.titulo } : { id, tipo: "sumiu" };
      });
      return { epico: { id: e.id, titulo: e.titulo, pasta: e.pasta }, proposta: { ...modelo.resumoDaProposta(p), descricao, dependencias }, cortado };
    }
    const lista = [];
    if (o.epico) lista.push({ id: o.epico, ...acharEpico(o, o.epico) });
    else for (const p of o.pasta ? [o.pasta] : subpastas(pastaDosEpicos(o))) {
      for (const id of epicosDaPasta(o, p)) lista.push({ id, pasta: p, arquivo: join(pastaDosEpicos(o), p, `${id}.md`) });
    }
    const epicos = [];
    const erros = [];
    let usado = 200;
    let cortado = false;
    for (const local of lista) {
      let e;
      try {
        e = lerEpico(local, local.id);
      } catch (err) {
        erros.push({ epico: local.id, pasta: local.pasta, erro: err.message });
        continue;
      }
      if (!e.propostas.length) continue;
      const saida = { id: e.id, pasta: e.pasta, propostas: [] };
      for (const p of e.propostas) {
        const r = modelo.resumoDaProposta(p);
        const tamanho = Buffer.byteLength(JSON.stringify(r)) + 1;
        if (usado + tamanho > LIMITE_DA_SAIDA) {
          cortado = true;
          break;
        }
        usado += tamanho;
        saida.propostas.push(r);
      }
      epicos.push(saida);
      if (cortado) break;
    }
    return { epicos, erros, cortado };
  },

  aprovar(o) {
    const r = transacao(o, (e) => {
      const n = modelo.aprovarProposta(e, o.proposta, { agora: agora() });
      return n.erro ? n : { ...n, mudou: true };
    });
    return { epico: o.epico, proposta: o.proposta, ticket: modelo.resumoDoTicket(r.ticket) };
  },

  descartar(o) {
    const r = transacao(o, (e) => {
      const n = modelo.descartarProposta(e, o.proposta);
      return n.erro ? n : { ...n, mudou: true };
    });
    return { epico: o.epico, proposta: o.proposta, avisados: r.avisados };
  },

  reconciliar(o) {
    // `hc ls --json` não traz rótulos: sem a lista do épico, os órfãos não aparecem (o gestor só tem o `hc`).
    const doEpico = o["terminais-do-epico"] === undefined ? [] : comRotulosDoEpico(lerTerminais(o["terminais-do-epico"], "--terminais-do-epico"), o.epico);
    const terminais = juntarTerminais(lerTerminais(o.terminais, "--terminais"), doEpico);
    const maxVoltas = o["max-voltas"] === undefined ? modelo.MAX_VOLTAS : Number(o["max-voltas"]);
    if (!Number.isInteger(maxVoltas) || maxVoltas < 0) throw uso(`--max-voltas inválido: ${o["max-voltas"]}`);
    const relatosGravados = new Set();
    try {
      for (const n of readdirSync(join(dados(o), "relatos", o.epico))) if (n.endsWith(".md")) relatosGravados.add(n.slice(0, -3));
    } catch {
      // sem relatos ainda
    }
    let avisos = [];
    const r = transacao(o, (e) => {
      // A forma de cada `--worktrees` depende dos repositórios do épico (caminho com "="): lida sob a trava.
      const w = o.worktrees === undefined ? { worktrees: null, avisos: [] } : worktreesDoReconciliar(o.worktrees, e.repos ?? []);
      avisos = w.avisos;
      const n = modelo.reconciliar(e, { terminais, worktrees: w.worktrees, relatosGravados, maxVoltas, agora: agora() });
      return { ...n, mudou: n.mudancas.length > 0 };
    });
    return { epico: o.epico, mudancas: r.mudancas, orfaos: r.orfaos, ...(avisos.length ? { avisos } : {}) };
  },
};

/**
 * A saída de `hc ls --json` (`{ terminals: [...] }`) ou uma lista, num arquivo ou no próprio argumento (começando com
 * `{` ou `[`: `--terminais "$(hc ls --json)"`). Qualquer outra coisa é erro: sem lista confiável, não se mexe em nada.
 */
function lerTerminais(caminho, opcao = "--terminais") {
  // `$(hc ls --json)` com o `hc` falhando chega vazio (o erro vai para a saída de erro): não é nome de arquivo.
  if (!caminho.trim()) throw uso(`${opcao} veio vazio: o \`hc ls\` falhou? Rode-o sozinho para ver o erro`);
  let j;
  try {
    const embutido = /^\s*[[{]/.test(caminho);
    j = JSON.parse(embutido ? caminho : lerTexto(caminho, MAX_EPICO, "o arquivo de terminais"));
  } catch (err) {
    if (err instanceof Falha) throw err;
    throw uso(`o arquivo de terminais não é JSON: ${caminho}`);
  }
  const lista = Array.isArray(j) ? j : Array.isArray(j?.terminals) ? j.terminals : null;
  if (!lista) throw uso("o arquivo de terminais precisa ser a saída de `hc ls --json` ({ terminals: [...] }) ou uma lista");
  return lista.filter((t) => t && typeof t === "object");
}

/** As duas listas numa só: o terminal que está nas duas fica com a versão do épico (a que tem os rótulos). */
function juntarTerminais(todos, doEpico) {
  const doEpicoPorEndereco = new Map(doEpico.filter((t) => typeof t.address === "string").map((t) => [t.address, t]));
  const vistos = new Set();
  const lista = todos.map((t) => {
    if (typeof t.address !== "string" || !doEpicoPorEndereco.has(t.address)) return t;
    vistos.add(t.address);
    return doEpicoPorEndereco.get(t.address);
  });
  return [...lista, ...doEpico.filter((t) => !vistos.has(t.address))];
}

/**
 * Os `--worktrees` do reconciliar. A forma nova, `<repo>=<saída do git>` (um por repositório), vira um `Map` repo ->
 * caminhos; o repositório casa pelo mais longo dos do épico seguido de "=" (caminho com "=" no nome), senão até o
 * primeiro "=". Saída vazia ou com erro do git vira null naquele repositório (não limpa nada dele) e um aviso. A forma
 * antiga (arquivo ou a saída, sem `repo=`) vale uma vez só; misturar as duas é erro de uso.
 */
function worktreesDoReconciliar(valores, reposDoEpico) {
  const porRepo = new Map();
  const antigas = [];
  const avisos = [];
  for (const v of valores) {
    const doEpico = [...reposDoEpico].sort((a, b) => b.length - a.length).find((r) => v.startsWith(`${r}=`));
    const repo = doEpico ?? /^(\/[^\n=]*)=/.exec(v)?.[1] ?? null;
    const resto = repo === null ? null : v.slice(repo.length + 1);
    if (resto === null || !(doEpico || !resto.trim() || /^\s*(worktree |\[|fatal:|error:)/.test(resto))) {
      antigas.push(v);
      continue;
    }
    if (porRepo.has(repo)) throw uso(`--worktrees repetido para o repositório ${repo}`);
    if (!resto.trim() || /^\s*(fatal|error):/.test(resto)) {
      porRepo.set(repo, null);
      avisos.push(`o git não listou as worktrees de ${repo}: nada dele foi limpo`);
    } else porRepo.set(repo, lerWorktrees(resto));
  }
  if (antigas.length > 1) throw uso("--worktrees sem <repo>= vale uma vez só; com vários repositórios, use --worktrees <repo>=<saída> por repositório");
  if (antigas.length && porRepo.size) throw uso("não misture --worktrees <repo>=<saída> com a forma sem repositório");
  return { worktrees: antigas.length ? lerWorktrees(antigas[0]) : porRepo, avisos };
}

/**
 * `git worktree list --porcelain`, uma lista JSON (caminhos ou `{ path }`) ou um caminho por linha, num arquivo ou no
 * próprio argumento (começando com `worktree ` ou `[`: `--worktrees "$(git worktree list --porcelain)"`).
 * Vazio ou com a saída de erro do git: o `$(...)` rodou fora de um repositório (o `fatal` vai para a saída de erro, e
 * o argumento chega vazio). É erro: em silêncio, a worktree apagada nunca seria limpa.
 */
function lerWorktrees(caminho) {
  if (!caminho.trim() || /^\s*(fatal|error):/.test(caminho)) {
    throw uso("--worktrees veio vazio ou com erro do git: aqui não é um repositório. Rode o reconciliar na pasta do repositório (onde o gestor nasceu)");
  }
  const embutido = /^\s*(worktree |\[)/.test(caminho);
  const texto = embutido ? caminho : lerTexto(caminho, MAX_EPICO, "o arquivo de worktrees");
  if (texto.trimStart().startsWith("[")) {
    let j;
    try {
      j = JSON.parse(texto);
    } catch {
      throw uso(`o arquivo de worktrees não é JSON: ${caminho}`);
    }
    return j.map((w) => (typeof w === "string" ? w : w?.path ?? w?.worktree)).filter((w) => typeof w === "string");
  }
  const linhas = texto.split("\n").map((l) => l.trim()).filter(Boolean);
  if (linhas.some((l) => l.startsWith("worktree "))) return linhas.filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9));
  return linhas;
}

// ---------------------------------------------------------------------------------------------------------------

function principal(argv) {
  if (argv[0] === "--versao") return { versao: VERSAO, node: ">=18" };
  const { comando, o } = lerArgumentos(argv);
  return COMANDOS[comando](o);
}

try {
  process.stdout.write(JSON.stringify({ ok: true, ...principal(process.argv.slice(2)) }) + "\n");
} catch (err) {
  const codigo = err instanceof Falha ? err.codigo : 1;
  const mensagem = err instanceof Falha ? err.message : `falha inesperada: ${err?.message ?? err}`;
  process.stdout.write(JSON.stringify({ ok: false, erro: mensagem, codigo }) + "\n");
  process.stderr.write(`tickets: ${mensagem}\n`);
  process.exitCode = codigo;
}
