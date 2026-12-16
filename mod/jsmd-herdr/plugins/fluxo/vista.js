// Janela Épicos (M3, D75): os épicos da pasta em foco ("Todas": todos, agrupados por pasta), cada um com os tickets por
// estado, quem está em cada ticket (pelos rótulos `jsmd-herdr.ticket`/`execucao` dos terminais; o clique foca), o estado
// do gestor e as ações: novo épico, novo ticket, iniciar o gestor (ou ir a ele), parar a árvore e mover um ticket (só
// pelo programa de tickets, D56). A mesma vista, com `props.modo`, é o diálogo de novo épico e de novo ticket.
//
// Leitura (`tickets listar`): ao aparecer, ao trocar de escopo, depois de cada ação, quando os rótulos dos terminais
// mudam (o `terminals()` muda e o herdr redesenha) e pela vigia de `epicos/<pasta>` (o gestor grava pelo programa: a
// janela relê na hora). Parada, nada: sem timer de leitura (a vigia caída só deixa de reler sozinha).
//
// Quando os `terminals()` mudam (o herdr redesenha), a janela também: manda a primeira mensagem pendente do gestor (e
// do planejador) que parou no diálogo de confiança e agora está `idle` sem turno (a decisão de confiar é do usuário), e
// reconcilia, uma vez por mudança, o épico com ticket "andando" sem nenhum terminal vivo com o rótulo dele (nem o
// gestor).
//
// O planejador (M7, D85): "Planejar" abre, por épico com instruções, um chat que lê as instruções e o código e propõe
// tickets pelo programa de tickets (um por épico: com um vivo, o botão vai a ele; o chat ganha uma aba). As propostas
// aparecem sob o épico ("Propostas (n)", lidas com os épicos: `propostas`, ao lado do `listar`, que não as traz);
// abrir uma mostra o texto inteiro e as dependências, e só aí Aprovar (vira ticket "a fazer", origem planejador) ou
// Descartar, uma por uma (`props.modo: "proposta"`, um diálogo).
import { div, svg } from "gpui-kit";
import { Input, InputState, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, home, openOverlay, panes, props, run, shared, terminals, theme } from "herdr";
import { caminhosDe } from "../../lib/caminhos.js";
import { estadoNosso } from "../../lib/arvore.js";
import { temPainel } from "../../lib/filhos.js";
import {
  PAPEL_GESTOR, PAPEL_PLANEJADOR, chaveDosRotulos, decidirPendentes, epicosParaReconciliar, epicosPorPasta, estadoDoGestor, gestorDoEpico,
  motivoParaNaoIniciar, movimentosDe, ondeNasceOGestor, pastaDoGestor, planejadorDoEpico, porEstado, quemNoTicket, reposDaMigracao, terminaisDoEpico,
} from "./gestor.js";
import {
  aprovarProposta, configurarEpico, definirContextoDoEpico, descartarProposta, equipeDoMod, iniciarGestor, iniciarPlanejador, lerPendentesDoMod, lerProposta, lerPropostas,
  limparPendente, mandarPendente, moverTicket, novoEpico, novoTicket, pararArvore, reconciliarSeNinguemVivo, definirInstrucoesDoEpico, definirTituloDoEpico, lerEpicoComInstrucoes,
} from "./gestor-do-mod.js";
import { criarDespertador } from "../../lib/despertador.js";
import { criarPeriodico } from "../../lib/periodico.js";
import { criarPresenca } from "../../lib/presenca.js";
import { MAX_REPOS, ROTULOS as ROTULOS_DO_ESTADO, listaDeRepos } from "./epico.js";
import { tickets } from "./tickets-do-mod.js";
import { publicar } from "../../lib/publicar.js";
import { vigias } from "../../lib/vigias-do-mod.js";
import { abrirMenuMoverChat, cena, cumprirPedidosDeAba, espacoDaPastaNaCena, focarFilho, focarTerminal, moverParaEspaco, nomeDoEscopo } from "../../vistas/estado.js";
import {
  botoesDeMover, cabecaDoEstado, campoDoFormulario, contagens, faixa, linhaDoAgente, seloDoTicket, tituloDoEpico,
} from "./pecas-epicos.js";
import { blocoDePasta, botao, botaoDeTexto, icone, marcaDeEstado, segurar, translucida } from "../../vistas/ui.js";

// O que está em curso em QUALQUER cópia (o comando chega a todas as cópias à mostra): um gestor por épico, uma ação por vez.
// Cada entrada vence: medido na M3, quando um aviso (`notify`, a cópia do toast) fecha, o herdr-app "recarrega" e larga
// para sempre a chamada da plataforma (exec, hc) que estava voando em OUTRA cópia ("a reload stranded script tasks"); a
// tarefa nunca volta e a ação ficaria presa. Por isso esta janela também não avisa por `notify`: o aviso é a faixa dela.
const PRAZO_DA_ACAO_MS = 90_000; // iniciar: hc run + hc wait (30 s) + hc send, com folga
/** As reconciliações sozinhas em curso, por épico (em qualquer cópia): `{ desde, feito }`. */
const reconciliando = new Map();
/**
 * Espera a reconciliação sozinha do épico, se houver uma; no máximo até o prazo de uma ação (largada pela plataforma,
 * não prende). `cx`: o da tarefa que espera.
 */
async function depoisDaReconciliacao(epico, cx) {
  const r = reconciliando.get(epico);
  if (!r) return;
  const falta = PRAZO_DA_ACAO_MS - (Date.now() - r.desde);
  if (falta > 0) await Promise.race([r.feito, new Promise((ok) => cx.timer.after(falta, () => ok()))]); // varredura: espera única
  reconciliando.delete(epico);
}
const emCurso = (() => {
  const desde = new Map();
  return {
    has: (k) => desde.has(k) && Date.now() - desde.get(k) < PRAZO_DA_ACAO_MS,
    add: (k) => void desde.set(k, Date.now()),
    delete: (k) => void desde.delete(k),
  };
})();
const PALAVRA_DO_GESTOR = { parado: "gestor parado", vivo: "gestor vivo", esperando: "gestor espera você", confianca: "esperando você confiar na pasta" };
const PALAVRA_DO_PLANEJADOR = { vivo: "planejador", esperando: "planejador espera você", confianca: "planejador espera você confiar na pasta" };
// O que a janela lembra entre cópias e recargas: os épicos cuja faixa "escreva as instruções" foi dispensada.
const CHAVE_DA_UI = "jsmd-herdr.epicos-ui";
export function lerUiDosEpicos(raw) {
  const d = raw && typeof raw === "object" && Array.isArray(raw.dispensados) ? raw.dispensados : [];
  return { v: 1, dispensados: [...new Set(d.filter((x) => typeof x === "string"))].slice(-200) };
}

const NOME_DO_PAPEL = { [PAPEL_GESTOR]: "Gestor", [PAPEL_PLANEJADOR]: "Planejador" };

/**
 * Vai ao chat do gestor ou do planejador: o que já tem painel ganha o foco; o que roda em segundo plano (os dois nascem
 * por `hc run --bg`) ganha uma aba NO ESPAÇO DA PASTA DO ÉPICO, e o foco, porque o chat é para a pessoa conversar. Antes
 * era o `terminal.keep`, que põe a aba no espaço à frente, mesmo sendo de outro contexto (HERDR-115; spec
 * `espaco-do-chat`, decisões 6 e 7). Sem espaço da pasta aberto, espia (`terminal.peek`), sem mudá-lo de lugar.
 * `pasta`: o id da pasta do épico; `cx`: o do clique ou da tarefa (a mudança espera o `hc`); `aoFalhar(erro, cx)`.
 */
function irAoChat(terminal, pasta, cx, aoFalhar) {
  if (temPainel(terminal, panes() ?? [])) return focarTerminal(terminal);
  const espaco = espacoDaPastaNaCena(pasta);
  if (!espaco) return run("terminal.peek", { terminal });
  // O comando (a paleta) chega a toda cópia à mostra, e cada uma pediria a sua aba: uma só por terminal enquanto o
  // pedido anda (o estado é do módulo, comum às cópias). Passado o prazo, outro clique pede de novo.
  if (Date.now() - (abasDadas.get(terminal) ?? -Infinity) < ESPERA_DA_ABA_MS) return;
  abasDadas.set(terminal, Date.now());
  const nome = (terminals() ?? []).find((t) => t?.address === terminal)?.name ?? null;
  cx.spawn(async (x) => {
    const r = await moverParaEspaco(terminal, espaco, { nome, focar: true });
    if (r.ok) return;
    abasDadas.delete(terminal);
    aoFalhar?.(r.erro, x);
  });
}
const abasDadas = new Map(); // terminal → quando o pedido de aba saiu
const ESPERA_DA_ABA_MS = 10_000;

// Os planejadores recém-nascidos que esperam a aba: terminal → { desde, pasta }. A janela aprende o terminal do core um
// instante depois do `hc run` e, antes disso, mudar o terminal de lugar falha (pesquisa 6.14 e 6.28): a aba é pedida no
// desenho em que ele aparece nos `terminals()` (o herdr redesenha quando a lista muda). Desiste em 60 s.
const abasPedidas = new Map();
const PRAZO_DA_ABA_MS = 60_000;
function pedirAba(terminal, pasta, cx, aoFalhar) {
  if ((terminals() ?? []).some((t) => t?.address === terminal)) irAoChat(terminal, pasta, cx, aoFalhar);
  else abasPedidas.set(terminal, { desde: Date.now(), pasta });
}
function darAbasPedidas(terms, cx, aoFalhar) {
  for (const [terminal, { desde, pasta }] of [...abasPedidas]) {
    if (terms.some((t) => t?.address === terminal)) {
      abasPedidas.delete(terminal);
      irAoChat(terminal, pasta, cx, aoFalhar);
    } else if (Date.now() - desde > PRAZO_DA_ABA_MS) abasPedidas.delete(terminal);
  }
}
// O periódico só é usado pelos eventos (`invalidar`); o relógio dele nunca é armado.
const SEM_RELOGIO_MS = 60_000;
// A leitura (`tickets listar`, prazo de 15 s no exec) que não volta é largada no desenho seguinte depois disto.
const PRAZO_DA_LEITURA_MS = 20_000;

const pastaDosEpicos = (pasta) => caminhosDe(appHome()).epicosDaPasta(pasta);
const argDoEpico = (pasta, epico) => `${pasta}|${epico}`;
const lerArg = (arg) => {
  const [a, b] = String(arg ?? "").split("|");
  return b === undefined ? { pasta: null, epico: a } : { pasta: a, epico: b };
};

export class Epicos {
  init(_dado, cx) {
    /** O aviso de quando a aba do chat não veio (`irAoChat`). */
    this.falhaDaAba = (erro, x) => this.avisar(erro, true, x);
    const p = props() ?? {};
    if (p.modo === "novo-epico" || p.modo === "novo-ticket" || p.modo === "editar-epico") {
      this.dialogo = new Dialogo(p, cx);
      return;
    }
    if (p.modo === "proposta") {
      this.dialogo = new DialogoDaProposta(p, cx);
      return;
    }
    this.chave = undefined;
    this.rotulos = undefined;
    this.vigiada = null;
    this.handle = null;
    this.nivel = 0;
    this.tentarDeBaixo = false;
    this.recolhidos = new Set();
    this.menuDe = null; // "<epico>|<ticket>" com o menu de mover aberto
    this.aviso = null; // { texto, erro }
    this.rotulosDaReconciliacao = undefined; // a chave dos rótulos da última reconciliação sozinha
    this.reconciliados = new Set(); // os épicos já reconciliados sozinhos com essa chave (uma vez por mudança)
    this.p = criarPeriodico({ intervaloMs: SEM_RELOGIO_MS, prazoMs: PRAZO_DA_LEITURA_MS, ler: () => this.ler() });
    this.presenca = criarPresenca({
      aoVoltar: () => { this.soltar(); this.p.invalidar(); },
      aoEsconder: () => this.soltar(),
    });
    // A vigia avisa fora de qualquer chamada da plataforma, e o `cx` do `init` não vale depois dele (o herdr recusa:
    // "cx is no longer valid"): o desenho vem pelo despertador.
    this.despertador = criarDespertador();
    if (checking()) return;
    this.presenca.armar(cx);
    this.despertador.armar(cx);
  }

  close() {
    this.dialogo?.close();
    this.despertador?.soltar();
    this.soltar();
  }

  soltar() {
    vigias.soltarDe(this);
    this.handle = null;
    this.vigiada = null;
  }

  /**
   * Vigia `epicos/<pasta>` (em "Todas", `epicos`): o gestor grava, a janela relê. A pasta só nasce com o primeiro épico;
   * enquanto não existe, a vigia cai (o alocador diz "manual") e vale a de cima (`epicos`, depois `data/jsmd-herdr-mod`,
   * que o instalador cria). Um aviso da de cima faz tentar a de baixo de novo no desenho seguinte.
   */
  vigiar(escopo) {
    const alvos = [pastaDosEpicos(escopo), ...(escopo ? [pastaDosEpicos(null)] : []), caminhosDe(appHome()).dados];
    if (this.vigiada !== alvos[0]) {
      this.soltar();
      this.vigiada = alvos[0];
      this.nivel = 0;
    } else if (this.handle?.modo === "manual" && this.nivel < alvos.length - 1) {
      vigias.soltarDe(this);
      this.handle = null;
      this.nivel++;
    } else if (this.tentarDeBaixo && this.nivel > 0) {
      vigias.soltarDe(this);
      this.handle = null;
      this.nivel = 0;
    }
    this.tentarDeBaixo = false;
    if (this.handle) return;
    const nivel = this.nivel;
    this.handle = vigias.alocar(this, alvos[nivel], () => {
      this.p.invalidar();
      if (nivel > 0) this.tentarDeBaixo = true;
      this.despertador.acordar();
    }, () => this.despertador.acordar()); // caiu: o desenho seguinte sobe um nível (modo manual)
  }

  /** Os épicos (`listar`) e, ao lado, as propostas (`propostas`: o `listar` não as traz, M7), nos dois em paralelo. */
  async ler() {
    const chave = this.chave;
    const pasta = chave === "*" ? null : chave;
    const [r, p] = await Promise.all([tickets(pasta ? ["listar", "--pasta", pasta] : ["listar"]), lerPropostas(pasta)]);
    const propostas = {};
    for (const e of p?.ok ? p.epicos ?? [] : []) if (e && Array.isArray(e.propostas)) propostas[`${e.pasta}|${e.id}`] = e.propostas;
    return { chave, ...r, propostas, erroDasPropostas: p?.ok ? null : p?.erro ?? "o programa de tickets não respondeu" };
  }

  atualizar(cx) {
    if (this.nivel > 0) this.tentarDeBaixo = true; // a pasta do escopo pode ter nascido agora
    this.p.invalidar();
    cx?.notify?.();
  }

  /** Reler pedido por alguém (o botão, o comando): o aviso de sucesso já foi visto e sai; o de erro fica até o X. */
  reler(cx) {
    if (this.aviso && !this.aviso.erro) this.aviso = null;
    this.atualizar(cx);
  }

  avisar(texto, erro, cx) {
    this.aviso = { texto, erro };
    cx?.notify?.();
  }

  /** Corre uma ação de um épico (uma por vez em todas as cópias), mostra o erro e relê. */
  acao(chave, cx, f) {
    if (emCurso.has(chave)) return;
    emCurso.add(chave);
    cx.notify();
    cx.spawn(async (c) => {
      try {
        await f(c);
      } catch (e) {
        this.avisar(`Falhou: ${e?.message ?? e}`, true);
      } finally {
        emCurso.delete(chave);
        this.atualizar(c);
      }
    });
  }

  /** Onde o gestor da pasta nasce (e o repositório cujas worktrees o reconciliar lê): `{ cwd, repo }`. */
  ondeDaPasta(pasta, c = cena()) {
    const daPasta = c.estado.pastas.find((p) => p.id === pasta);
    return ondeNasceOGestor({ pasta: daPasta, espacos: c.espacos, info: c.info, repos: c.repos });
  }

  /**
   * Onde o gestor do épico nasce (G02): a pasta gravada, a dos repositórios dele ou, sem repositórios, a da pasta.
   * `e`: a linha do `listar` (traz `repos` e `pastaGestor`). `{ cwd, repo }`.
   */
  ondeDoEpico(e, c = cena()) {
    const onde = this.ondeDaPasta(e.pasta, c);
    return pastaDoGestor({ epico: e, onde, pastaDeDados: caminhosDe(appHome()).gestorDoEpico(e.pasta, e.id), home: home() });
  }

  /** A linha do épico na última leitura (sem ela, só o id e a pasta). */
  linhaDe(pasta, epico) {
    return this.p.valor?.epicos?.find((e) => e.id === epico && e.pasta === pasta) ?? { id: epico, pasta, repos: [] };
  }

  /**
   * A migração do épico antigo sem `repos` (G02, decisão 12 antiga), na primeira ação que grava: com a pasta num
   * repositório, ele vira o repositório do épico (`--repos-se-vazio`, sob a trava). A resposta traz os `repos` que
   * valem e a linha lida é acertada com eles (sem reler). Sem repositório ou sem saber, nada.
   */
  async migrar(e) {
    if ((e.repos ?? []).length) return e;
    const repos = reposDaMigracao(this.ondeDaPasta(e.pasta));
    if (!repos?.length) return e;
    const r = await configurarEpico({ idDoEpico: e.id, idDaPasta: e.pasta, reposSeVazio: repos });
    if (!r.ok) return e;
    e.repos = Array.isArray(r.repos) && r.repos.length ? r.repos : repos;
    return e;
  }

  iniciar(pasta, epico, cx) {
    this.acao(`gestor:${epico}`, cx, async (x) => {
      await depoisDaReconciliacao(epico, x);
      const e = await this.migrar(this.linhaDe(pasta, epico));
      const { cwd, repo } = this.ondeDoEpico(e);
      const r = await iniciarGestor({ idDoEpico: epico, idDaPasta: pasta, cwd, repo, repos: e.repos ?? [] });
      if (!r.ok) this.avisar(r.erro, true, x);
      else if (r.esperandoConfianca) this.avisar("O gestor espera você confiar na pasta: em \"Precisa de você\" ou no terminal dele (a decisão é sua). Respondido, a primeira mensagem vai sozinha.", false, x);
      else this.avisar(`Gestor do épico ${epico} iniciado: recebeu as orientações.`, false, x);
    });
  }

  /** "Planejar": com um planejador vivo no épico, vai a ele; senão o inicia e dá a ele uma aba (o chat fica aberto). */
  planejar(pasta, epico, cx) {
    const vivo = planejadorDoEpico(terminals() ?? [], epico);
    if (vivo) return irAoChat(vivo.address, pasta, cx, this.falhaDaAba);
    this.acao(`planejador:${epico}`, cx, async (x) => {
      const { cwd } = this.ondeDoEpico(await this.migrar(this.linhaDe(pasta, epico)));
      const r = await iniciarPlanejador({ idDoEpico: epico, idDaPasta: pasta, cwd });
      // Nasceu (ou outra cópia acabou de iniciá-lo): vai a ele, com uma aba. Um que falhou na subida, não.
      if (r.terminal && r.jaVivo) irAoChat(r.terminal, pasta, x, this.falhaDaAba);
      else if (r.terminal && r.ok) pedirAba(r.terminal, pasta, x, this.falhaDaAba);
      if (r.jaVivo) return;
      if (!r.ok) this.avisar(r.erro, true, x);
      else if (r.esperandoConfianca) this.avisar("O planejador espera você confiar na pasta, na aba dele (a decisão é sua). Respondido, a primeira mensagem vai sozinha.", false, x);
      else this.avisar(`Planejador do épico ${epico} iniciado na aba dele: as propostas aparecem aqui, e cada uma só vira ticket pelo seu clique.`, false, x);
    });
  }

  abrirProposta(e, proposta) {
    openOverlay({
      mod: "jsmd-herdr", kind: "dialog", width: 560, height: 480,
      props: { view: "epicos", modo: "proposta", pasta: e.pasta, epico: e.id, titulo: e.titulo || e.id, proposta: proposta.id },
    });
  }

  confirmarParada(pasta, epico, titulo) {
    const n = terminaisDoEpico(terminals() ?? [], epico).length;
    openOverlay({
      mod: "jsmd-herdr", kind: "dialog", width: 420, height: 180,
      props: {
        view: "confirmar", acao: `jsmd-herdr.epicos.parar-ja:${argDoEpico(pasta, epico)}`, rotulo: "Parar",
        dica: "Parar o gestor e todos os trabalhadores do épico (Enter)",
        texto: `Parar a árvore do épico "${titulo}"? ${n} ${n === 1 ? "terminal vai" : "terminais vão"} parar (o gestor, os trabalhadores, o planejador e quem sobreviveu ao pai). Ticket que andava sem relato volta a "a fazer".`,
      },
    });
  }

  parar(pasta, epico, cx) {
    this.acao(`gestor:${epico}`, cx, async (x) => {
      await depoisDaReconciliacao(epico, x);
      const e = await this.migrar(this.linhaDe(pasta, epico));
      const { cwd } = this.ondeDoEpico(e);
      const r = await pararArvore({ idDoEpico: epico, idDaPasta: pasta, cwd, repos: e.repos ?? [] });
      const voltaram = r.reconciliacao?.ok ? r.reconciliacao.mudancas.length : 0;
      if (r.falhas.length) this.avisar(`Não parou tudo: ${r.falhas.join("; ")}`, true, x);
      else if (!r.reconciliacao?.ok) this.avisar(`A árvore parou, mas o épico não foi reconciliado: ${r.reconciliacao?.erro}`, true, x);
      else this.avisar(`Árvore parada: ${r.mortos.length} terminal(is) parado(s); ${voltaram} ticket(s) acertado(s).`, false, x);
    });
  }

  mover(pasta, epico, ticket, para, cx) {
    this.menuDe = null;
    this.acao(`mover:${epico}:${ticket}`, cx, async (x) => {
      const r = await moverTicket({ idDoEpico: epico, idDaPasta: pasta, ticket, para });
      if (!r.ok) this.avisar(`Não moveu ${ticket}: ${r.erro}`, true, x);
    });
  }

  /**
   * As primeiras mensagens pendentes, pelos `terminals()` deste desenho: manda a do gestor (ou do planejador) que ficou
   * `idle` sem turno e esquece a do que morreu ou já andou. Cada uma numa tarefa, uma por vez em todas as cópias.
   */
  despacharPendentes(terms, cx) {
    for (const papel of [PAPEL_GESTOR, PAPEL_PLANEJADOR]) {
      const nome = NOME_DO_PAPEL[papel];
      for (const a of decidirPendentes(lerPendentesDoMod(papel), terms, Date.now(), papel)) {
        const chave = papel === PAPEL_GESTOR ? `pendente:${a.epico}` : `pendente:${papel}:${a.epico}`;
        if (emCurso.has(chave)) continue;
        emCurso.add(chave);
        cx.spawn(async (x) => {
          try {
            if (a.acao === "esquecer") return void limparPendente(a.epico, papel);
            const r = await mandarPendente({ idDoEpico: a.epico, terminal: a.terminal, pasta: a.pasta, folga: a.folga, reenvio: a.reenvio, papel });
            if (r.tarde) return; // a volta de um envio que outro já substituiu
            if (r.depois) {
              if (r.erro) this.avisar(`Não deu para conferir se a primeira mensagem chegou ao ${nome.toLowerCase()} do épico ${a.epico} (${r.erro}): tento de novo em 1 min.`, false, x);
              return;
            }
            if (!r.ok) this.avisar(`O ${nome.toLowerCase()} confiou na pasta, mas a primeira mensagem não foi: ${r.erro}. Pare a árvore e inicie de novo.`, true, x);
            else this.avisar(`${nome} do épico ${a.epico} iniciado: recebeu as orientações depois da confiança na pasta.`, false, x);
          } finally {
            emCurso.delete(chave);
            x.notify();
          }
        });
      }
    }
  }

  /**
   * Reconcilia sozinho o épico com ticket "andando" e nenhum terminal vivo com o rótulo dele (gestor morto sem
   * `--outlive-parent`, por exemplo): uma vez por mudança dos rótulos dos terminais, sem laço. O `terminals()` só aponta
   * o candidato; quem decide é o core, na hora (`reconciliarSeNinguemVivo`).
   */
  reconciliarSozinho(lista, terms, rot, cx) {
    if (rot !== this.rotulosDaReconciliacao) {
      this.rotulosDaReconciliacao = rot;
      this.reconciliados = new Set();
    }
    for (const candidato of epicosParaReconciliar(lista, terms)) {
      // A linha inteira (com `repos` e `pastaGestor`): o candidato só traz o id e a pasta.
      const e = lista.find((x) => x.id === candidato.id && x.pasta === candidato.pasta) ?? candidato;
      // Com uma ação de gestor (iniciar, parar) em curso, não: ela mesma acerta o épico.
      if (this.reconciliados.has(e.id) || emCurso.has(`gestor:${e.id}`) || reconciliando.has(e.id)) continue;
      this.reconciliados.add(e.id);
      const { cwd } = this.ondeDoEpico(e);
      // Iniciar e parar que chegarem no meio esperam esta acabar (`acao`): nunca um gestor nascendo durante ela.
      let acabou = () => {};
      reconciliando.set(e.id, { desde: Date.now(), feito: new Promise((ok) => (acabou = ok)) });
      cx.spawn(async (x) => {
        try {
          const r = await reconciliarSeNinguemVivo({ idDoEpico: e.id, idDaPasta: e.pasta, cwd, repos: e.repos ?? [] });
          if (!r.ok) this.avisar(`O épico ${e.id} tem ticket andando sem ninguém vivo, e o reconciliar falhou: ${r.erro}`, true, x);
        } finally {
          reconciliando.delete(e.id);
          acabou();
          this.atualizar(x);
        }
      });
    }
  }

  abrirDialogo(modo, extra) {
    openOverlay({ mod: "jsmd-herdr", kind: "dialog", width: modo === "novo-ticket" ? 480 : 520, height: modo === "novo-ticket" ? 340 : 600, props: { view: "epicos", modo, ...extra } });
  }

  /** Comandos `epicos.<ação>:<pasta>|<épico>` (o `confirmar` da parada, a paleta e a bancada). */
  comando({ acao, arg }, cx) {
    if (this.dialogo) return;
    const { pasta: p, epico } = lerArg(arg);
    const pasta = p ?? this.p.valor?.epicos?.find((e) => e.id === epico)?.pasta ?? null;
    if (acao === "atualizar") return this.reler(cx);
    if (!epico || !pasta) return;
    if (acao === "iniciar") this.iniciar(pasta, epico, cx);
    else if (acao === "planejar") this.planejar(pasta, epico, cx);
    else if (acao === "parar-ja") this.parar(pasta, epico, cx);
    else if (acao === "parar") this.confirmarParada(pasta, epico, epico);
    else if (acao === "editar") {
      const e = this.linhaDe(pasta, epico);
      this.abrirDialogo("editar-epico", { pasta, epico, titulo: e.titulo || epico });
    }
  }

  render(cx) {
    if (this.dialogo) return this.dialogo.render(cx);
    const t = theme();
    const c = cena();
    const chave = c.escopo ?? "*";
    if (chave !== this.chave) {
      this.chave = chave;
      this.menuDe = null;
      this.p.invalidar();
    }
    const terms = terminals() ?? [];
    const rot = chaveDosRotulos(terms);
    if (rot !== this.rotulos) {
      if (this.rotulos !== undefined) this.p.invalidar();
      this.rotulos = rot;
    }
    if (!checking()) {
      this.presenca.noRender();
      this.vigiar(c.escopo);
      this.p.noRender(cx);
    }
    const d = this.p.valor?.chave === chave ? this.p.valor : null;
    const erro = d && !d.ok ? d.erro : this.p.erro ? String(this.p.erro?.message ?? this.p.erro) : null;
    const lista = d?.ok ? d.epicos ?? [] : [];
    if (!checking()) {
      if (abasPedidas.size) darAbasPedidas(terms, cx, this.falhaDaAba);
      cumprirPedidosDeAba();
      this.despacharPendentes(terms, cx);
      this.reconciliarSozinho(lista, terms, rot, cx);
    }
    const pendentes = lerPendentesDoMod().epicos;
    const dispensados = new Set(lerUiDosEpicos(shared(CHAVE_DA_UI)).dispensados);
    const pendentesDoPlanejador = lerPendentesDoMod(PAPEL_PLANEJADOR).epicos;
    const propostasDe = (e) => d?.propostas?.[`${e.pasta}|${e.id}`] ?? [];
    const itemDe = new Map(c.fila.itens.map((i) => [i.terminal, i]));
    const pastaAtiva = c.escopo ?? (c.ativo ? c.pastaDe(c.ativo) : null);
    const nomeDaPasta = (id) => c.estado.pastas.find((p) => p.id === id)?.nome ?? id;

    const cabecalho = h_flex().id("ep-cabecalho").h(38).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
      .child(blocoDePasta(t, c.escopo ? c.estado.pastas.find((p) => p.id === c.escopo)?.cor : null, 16))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_weight(700).text_color(t.foreground)
        .child(c.escopo ? `Épicos de ${nomeDoEscopo(c)}` : "Épicos de todas as pastas"))
      .child(botao(t, {
        id: "ep-novo", icone: "plus", rotulo: "Épico",
        dica: pastaAtiva ? `Novo épico na pasta ${nomeDaPasta(pastaAtiva)}` : "Novo épico (foque uma pasta, ou vá a um espaço dela, antes)",
        aoClicar: () => pastaAtiva && this.abrirDialogo("novo-epico", { pasta: pastaAtiva, nomeDaPasta: nomeDaPasta(pastaAtiva) }),
      }))
      .child(botao(t, { id: "ep-atualizar", icone: "refresh", dica: "Ler os épicos de novo", aoClicar: (_e, x) => this.reler(x) }));

    const ticket = (e, tk, terms2) => {
      const chaveMenu = `${e.id}|${tk.id}`;
      const aberto = this.menuDe === chaveMenu;
      const quem = quemNoTicket(terms2, e.id, tk);
      return v_flex().id(`tk-${e.id}-${tk.id}`).flex_none().rounded(6).when(aberto, (el) => el.bg(t.raised))
        .child(h_flex().id(`tk-linha-${e.id}-${tk.id}`).min_h(26).px(4).gap(6).items_center()
          .child(seloDoTicket(t, tk))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(tk.titulo))
          .when(emCurso.has(`mover:${e.id}:${tk.id}`), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.muted).child("movendo…")))
          .child(botao(t, { id: `tk-mover-${e.id}-${tk.id}`, icone: "chevron-down", tamanho: 20, ativo: aberto,
            dica: aberto ? "Fechar o mover" : `Mover o ticket ${tk.id}`,
            aoClicar: (_ev, x) => { this.menuDe = aberto ? null : chaveMenu; x.notify(); } })))
        .when(tk.estado === "bloqueado" && Boolean(tk.motivo), (el) => el.child(div().pl(10).text_size(11).text_color(t.blocked).child(tk.motivo)))
        .when(Boolean(linhaDasDependencias(e, tk)), (el) => el.child(div().id(`tk-deps-${e.id}-${tk.id}`).pl(10).text_size(11).text_color(t.dim)
          .child(linhaDasDependencias(e, tk) ?? "")))
        .when(Boolean(tk.aviso), (el) => el.child(div().id(`tk-aviso-${e.id}-${tk.id}`).pl(10).text_size(11).text_color(t.blocked).child(`Aviso: ${tk.aviso}`)))
        .when(quem.length > 0, (el) => el.child(h_flex().pl(8).pb(2).gap(4).flex_wrap().children(quem.map((term) => {
          const est = estadoNosso(itemDe.get(term.address), { status: term.status });
          return linhaDoAgente(t, {
            id: `tk-quem-${e.id}-${tk.id}-${term.address}`, terminal: term, rotulo: term.name || term.program?.name || term.address, estado: est,
            dica: `Ir ao terminal de ${tk.id}${term.labels?.["jsmd-herdr.execucao"] ? ` (execução ${term.labels["jsmd-herdr.execucao"]})` : ""}`,
            aoClicar: () => focarFilho(term.address), // o trabalhador nasce em segundo plano: sem painel, espia
          });
        }))))
        .when(aberto, (el) => el.child(botoesDeMover(t, `${e.id}-${tk.id}`, movimentosDe(tk), (para, x) => this.mover(e.pasta, e.id, tk.id, para, x))));
    };

    // "depende de t1 (pronto), t2 (a fazer); espera a proposta p3": a linha das dependências de um ticket.
    const linhaDasDependencias = (e, tk) => {
      const partes = (tk.depende ?? []).map((id) => {
        const d = e.tickets.find((x) => x.id === id);
        return `${id}${d ? ` (${d.estado === "pronto" ? "pronto" : (ROTULOS_DO_ESTADO[d.estado] ?? d.estado).toLowerCase()})` : ""}`;
      });
      const pend = tk.dependePendente ?? [];
      if (!partes.length && !pend.length) return null;
      return [partes.length ? `depende de ${partes.join(", ")}` : "", pend.length ? `espera a proposta ${pend.join(", ")} virar ticket` : ""].filter(Boolean).join("; ");
    };

    const linhaDaProposta = (e, pr) => v_flex().id(`pr-${e.id}-${pr.id}`).flex_none().rounded(6).cursor_pointer()
      .hover((st) => st.bg(t.hover))
      .tooltip(`Abrir a proposta ${pr.id}: ver o texto inteiro e as dependências, e aprovar ou descartar`)
      .on_mouse_down("left", segurar)
      .on_click(() => this.abrirProposta(e, pr))
      .child(h_flex().min_h(26).px(4).gap(6).items_center()
        .child(div().flex_none().px(5).py(1).rounded(4).border(1).border_dashed().border_color(t.accent)
          .text_size(10.5).font_family("Geist Mono").text_color(t.foreground).child(pr.id))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(pr.titulo))
        .when((pr.depende ?? []).length > 0, (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(`← ${(pr.depende ?? []).join(", ")}`)))
        .child(svg(icone("chevron-right")).size(12).flex_none().text_color(t.dim)))
      .when(Boolean(pr.aviso), (el) => el.child(div().pl(10).pb(2).text_size(11).text_color(t.blocked).child(`Aviso: ${pr.aviso}`)));

    const secaoDePropostas = (e, recolhido) => {
      const lista = propostasDe(e);
      if (!lista.length) return null;
      return v_flex().id(`ep-propostas-${e.id}`).gap(1).p(4).rounded(6).bg(translucida(t.accent, "14", t.raised)).border(1).border_color(t.border)
        .child(h_flex().id(`ep-propostas-cabeca-${e.id}`).h(20).gap(6).items_center()
          .child(svg(icone("message")).size(11).flex_none().text_color(t.accent))
          .child(div().text_size(11).font_weight(700).text_color(t.foreground).child(`Propostas (${lista.length})`))
          .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child("do planejador; abra para aprovar ou descartar")))
        .when(!recolhido, (el) => el.children(lista.map((pr) => linhaDaProposta(e, pr))));
    };

    const epico = (e) => {
      const g = gestorDoEpico(terms, e.id);
      const pl = planejadorDoEpico(terms, e.id);
      const eg = estadoDoGestor(g);
      const vivos = terminaisDoEpico(terms, e.id).length;
      const ocupado = emCurso.has(`gestor:${e.id}`);
      const recolhido = this.recolhidos.has(e.id);
      const grupos = porEstado(e.tickets);
      const onde = this.ondeDoEpico(e, c);
      const cwd = onde.cwd;
      const naoPode = motivoParaNaoIniciar(onde, equipeDoMod(e.pasta), e.repos ?? []);
      // Épico antigo sem repositórios numa pasta que não é repositório (G02): a vista pede para escolher. Sem saber
      // (o cache não leu a pasta), nada.
      const ondeDaPasta = (e.repos ?? []).length ? null : this.ondeDaPasta(e.pasta, c);
      const semRepos = Boolean(ondeDaPasta?.cwd) && reposDaMigracao(ondeDaPasta)?.length === 0;
      // A primeira mensagem espera a pessoa confiar na pasta (o gestor guardado é este).
      const confianca = Boolean(g) && pendentes[e.id]?.terminal === g.address;
      const estGestor = eg.estado === "esperando" || confianca ? "blocked" : estadoNosso(g ? itemDe.get(g.address) : null, g ? { status: eg.status } : null);
      const ocupadoPl = emCurso.has(`planejador:${e.id}`);
      const confiancaPl = Boolean(pl) && pendentesDoPlanejador[e.id]?.terminal === pl.address;
      const ePl = estadoDoGestor(pl);
      const estPl = ePl.estado === "esperando" || confiancaPl ? "blocked" : estadoNosso(pl ? itemDe.get(pl.address) : null, pl ? { status: ePl.status } : null);
      const comInstrucoes = Boolean(e.temInstrucoes);
      const botaoDoPlanejador = pl
        ? botaoDeTexto(t, {
          id: `ep-ir-planejador-${e.id}`, rotulo: "Ir ao planejador", primario: confiancaPl,
          dica: confiancaPl ? "Responda à confiança da pasta na aba do planejador; depois a primeira mensagem vai sozinha" : `Ir ao chat do planejador (${pl.name ?? pl.address}): peça para dividir mais ou juntar`,
          aoClicar: (_ev, x) => irAoChat(pl.address, e.pasta, x, this.falhaDaAba),
        })
        : botaoDeTexto(t, {
          id: `ep-planejar-${e.id}`, rotulo: ocupadoPl ? "Abrindo…" : "Planejar", ativo: !ocupadoPl && comInstrucoes && Boolean(cwd),
          dica: !comInstrucoes
            ? "Dê instruções ao épico antes (Configurações › Gestor e equipe › Instruções por épico): o planejador parte delas"
            : cwd ? `Abrir um chat que lê as instruções e o código (em ${cwd}) e propõe tickets; cada proposta só vira ticket pelo seu clique` : "Sem onde iniciar: abra um espaço desta pasta (no repositório) antes",
          aoClicar: (_ev, x) => this.planejar(e.pasta, e.id, x),
        });
      const botaoDoGestor = g
        ? botaoDeTexto(t, {
          id: `ep-ir-${e.id}`, rotulo: "Ir ao gestor", primario: confianca,
          dica: confianca ? "Responda à confiança da pasta na aba do gestor; depois a primeira mensagem vai sozinha" : `Ir ao chat do gestor (${g.name ?? g.address}); sem painel, ele ganha uma aba`,
          aoClicar: (_ev, x) => irAoChat(g.address, e.pasta, x, this.falhaDaAba),
        })
        : botaoDeTexto(t, {
          id: `ep-iniciar-${e.id}`, rotulo: ocupado ? "Iniciando…" : "Iniciar gestor", primario: true, ativo: !ocupado && !naoPode,
          dica: naoPode ?? `Iniciar o gestor do épico em ${cwd} (só recebe o caminho das orientações e o id)`,
          aoClicar: (_ev, x) => this.iniciar(e.pasta, e.id, x),
        });
      // O cartão: o título; uma linha por agente (o gestor, e o planejador quando vive), com as ações dele ao lado; a
      // linha dos tickets (o resumo, Planejar e + Ticket); e os tickets por estado.
      const pararTudo = vivos > 0
        ? botaoDeTexto(t, { id: `ep-parar-${e.id}`, rotulo: "Parar", perigo: true, ativo: !ocupado,
          dica: `Parar a árvore: o gestor, o planejador e os ${vivos} terminal(is) do épico (pede confirmação)`,
          aoClicar: () => this.confirmarParada(e.pasta, e.id, e.titulo || e.id) })
        : botaoDeTexto(t, { id: `ep-parar-${e.id}`, rotulo: "Parar", ativo: false, dica: "Nada rodando neste épico" });
      const linhaDoGestor = h_flex().id(`ep-linha-gestor-${e.id}`).gap(6).items_center().min_w(0)
        .child(g
          ? linhaDoAgente(t, { id: `ep-gestor-${e.id}`, largo: true, terminal: g, rotulo: confianca ? PALAVRA_DO_GESTOR.confianca : estGestor === "working" ? "gestor" : PALAVRA_DO_GESTOR[eg.estado], estado: estGestor, dica: `Ir ao chat do gestor (${g.name ?? g.address}); botão direito: mover para outro espaço`, aoClicar: (_ev, x) => irAoChat(g.address, e.pasta, x, this.falhaDaAba),
            aoDireito: () => abrirMenuMoverChat({ terminal: g.address, nome: g.name ?? null, pasta: e.pasta }) })
          : h_flex().id(`ep-gestor-${e.id}`).flex_1().min_w(0).h(26).px(5).gap(5).items_center()
            .child(marcaDeEstado(t, null, 6))
            .child(div().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(PALAVRA_DO_GESTOR.parado)))
        .child(botaoDoGestor)
        .when(vivos > 0 || Boolean(g), (el) => el.child(pararTudo));
      const linhaDoPlanejador = pl
        ? h_flex().gap(6).items_center().min_w(0)
          .child(linhaDoAgente(t, {
            id: `ep-planejador-${e.id}`, largo: true, terminal: pl, estado: estPl,
            rotulo: confiancaPl ? PALAVRA_DO_PLANEJADOR.confianca : estPl === "working" ? "planejador" : PALAVRA_DO_PLANEJADOR[ePl.estado] ?? "planejador",
            dica: `Ir ao chat do planejador (${pl?.name ?? pl?.address}); botão direito: mover para outro espaço`, aoClicar: (_ev, x) => pl && irAoChat(pl.address, e.pasta, x, this.falhaDaAba),
            aoDireito: () => pl && abrirMenuMoverChat({ terminal: pl.address, nome: pl.name ?? null, pasta: e.pasta }),
          }))
          .child(botaoDoPlanejador)
        : null;
      const semInstrucoes = !pl && !comInstrucoes;
      const faixaDispensada = dispensados.has(e.id);
      const editar = () => this.abrirDialogo("editar-epico", { pasta: e.pasta, epico: e.id, titulo: e.titulo || e.id });
      return v_flex().id(`ep-${e.id}`).flex_none().mx(8).mt(6).p(8).gap(6).rounded(8).bg(t.surface).border(1).border_color(t.border)
        .child(h_flex().gap(6).items_center()
          .child(tituloDoEpico(t, e))
          .child(botao(t, { id: `ep-editar-${e.id}`, icone: "gear", tamanho: 22, dica: "Editar o épico: título, instruções, repositórios, pasta do gestor, espaço e contexto", aoClicar: editar }))
          .child(botao(t, { id: `ep-recolher-${e.id}`, icone: recolhido ? "chevron-right" : "chevron-down", tamanho: 22,
            dica: recolhido ? "Mostrar os tickets" : "Esconder os tickets",
            aoClicar: (_ev, x) => { recolhido ? this.recolhidos.delete(e.id) : this.recolhidos.add(e.id); x.notify(); } })))
        .child(v_flex().gap(2).p(2).rounded(6).bg(t.chrome)
          .child(linhaDoGestor)
          .when(Boolean(linhaDoPlanejador), (el) => el.child(linhaDoPlanejador ?? div())))
        .child(h_flex().gap(6).items_center()
          .child(div().flex_1().min_w(0).text_size(11).font_weight(700).text_color(t.dim).child(`TICKETS · ${e.tickets.length}`))
          .when(!pl, (el) => el.child(botaoDoPlanejador))
          .child(botaoDeTexto(t, { id: `ep-novo-ticket-${e.id}`, rotulo: "+ Ticket", dica: `Novo ticket no épico ${e.titulo || e.id} (título e descrição)`,
            aoClicar: () => this.abrirDialogo("novo-ticket", { pasta: e.pasta, epico: e.id, titulo: e.titulo || e.id }) })))
        .when(semRepos, (el) => el.child(h_flex().id(`ep-sem-repos-${e.id}`).gap(6).items_center().px(6).py(4).rounded(6).bg(t.raised)
          .child(div().flex_1().min_w(0).text_size(11).text_color(t.blocked).child(`Este épico não tem repositório (${ondeDaPasta?.cwd ?? ""} não é um repositório git): escolha os repositórios do tópico.`))
          .child(botaoDeTexto(t, { id: `ep-escolher-repos-${e.id}`, rotulo: "Escolher", dica: "Editar o épico: escolher os repositórios do tópico", aoClicar: editar }))))
        .when(semInstrucoes && !faixaDispensada, (el) => el.child(h_flex().id(`ep-sem-instrucoes-${e.id}`).gap(6).items_center().px(6).py(4).rounded(6).bg(t.raised)
          .child(div().flex_1().min_w(0).text_size(11).text_color(t.muted).child("Para planejar, escreva as instruções do épico: o planejador parte delas."))
          .child(botaoDeTexto(t, { id: `ep-instrucoes-${e.id}`, rotulo: "Escrever", dica: "Editar o épico: título e instruções", aoClicar: editar }))
          .child(botao(t, { id: `ep-sem-instrucoes-x-${e.id}`, icone: "close", tamanho: 22, dica: "Dispensar este aviso (o lápis do épico continua editando as instruções)",
            aoClicar: (_ev, x) => { publicar(CHAVE_DA_UI, { v: 1, dispensados: [...lerUiDosEpicos(shared(CHAVE_DA_UI)).dispensados.filter((d) => d !== e.id), e.id] }); x?.notify?.(); } }))))
        .when(propostasDe(e).length > 0, (el) => el.child(secaoDePropostas(e, recolhido) ?? div()))
        .when(e.tickets.length > 0, (el) => el.child(contagens(t, e.id, grupos)))
        .when(!recolhido, (el) => el.child(v_flex().gap(1)
          .children(grupos.filter((gr) => gr.tickets.length).flatMap((gr) => [
            cabecaDoEstado(t, `ep-estado-${e.id}-${gr.estado}`, gr.estado, gr.tickets.length),
            ...gr.tickets.map((tk) => ticket(e, tk, terms)),
          ]))
          .when(!e.tickets.length, (x) => x.child(div().text_size(11.5).text_color(t.muted).child(propostasDe(e).length ? "Sem tickets ainda: abra as propostas acima para aprovar ou descartar." : semInstrucoes ? "Sem tickets ainda: crie um com + Ticket." : "Sem tickets ainda: Planejar propõe os tickets a partir das instruções, ou crie um com + Ticket.")))));
    };

    const corpo = c.escopo
      ? lista.map(epico)
      : epicosPorPasta(lista, c.estado.pastas).flatMap((gr) => [
        h_flex().id(`ep-pasta-${gr.pasta}`).h(26).mt(8).px(12).gap(6).flex_none().items_center()
          .child(blocoDePasta(t, c.estado.pastas.find((p) => p.id === gr.pasta)?.cor, 14))
          .child(div().min_w(0).truncate().text_size(12).font_weight(700).text_color(t.foreground).child(nomeDaPasta(gr.pasta))),
        ...gr.epicos.map(epico),
      ]);

    return v_flex().id("epicos").size_full().min_h(0).bg(t.chrome).text_color(t.muted)
      .child(cabecalho)
      .child(v_flex().id("ep-lista").flex_1().min_h(0).pb(10).overflow_y_scrollbar()
        .when(Boolean(this.aviso), (el) => el.child(faixa(t, "ep-aviso", this.aviso?.texto ?? "", this.aviso?.erro, (x) => { this.aviso = null; x.notify(); })))
        .when(Boolean(erro), (el) => el.child(faixa(t, "ep-erro", `Não deu para ler os épicos: ${erro}`, true)))
        .when(Boolean(d?.ok && d?.erroDasPropostas), (el) => el.child(faixa(t, "ep-erro-propostas", `Não deu para ler as propostas: ${d?.erroDasPropostas}`, true)))
        .when(!d && !erro, (el) => el.child(div().px(14).py(10).text_size(12).child("Lendo os épicos…")))
        .when(Boolean(d?.cortado), (el) => el.child(faixa(t, "ep-cortado", "Lista cortada: há épicos demais para uma leitura.", false)))
        .when(Boolean(d?.ok) && !lista.length, (el) => el.child(v_flex().px(14).py(10).gap(4)
          .child(div().text_size(12.5).text_color(t.foreground).child(c.escopo ? "Nenhum épico nesta pasta." : "Nenhum épico ainda."))
          .child(div().text_size(11.5).child("Um épico junta tickets; o gestor dele delega cada ticket a um trabalhador numa worktree."))))
        .children(corpo));
  }
}

/**
 * O diálogo de novo épico e de editar o épico (título, instruções, contexto, repositórios, pasta do gestor e espaço;
 * G02) e de novo ticket (título e descrição, que vai por arquivo).
 */
class Dialogo {
  constructor(p, cx) {
    this.modo = p.modo;
    this.overlay = p.overlay;
    this.pasta = typeof p.pasta === "string" ? p.pasta : null;
    this.epico = typeof p.epico === "string" ? p.epico : null;
    this.editar = this.modo === "editar-epico";
    this.doEpico = this.modo !== "novo-ticket";
    this.nome = String((this.modo === "novo-ticket" || this.editar ? p.titulo : p.nomeDaPasta) ?? "");
    this.erro = null;
    this.aviso = null;
    this.gravando = false;
    // O que veio do programa (editar), para gravar só o que mudou; e a sugestão de repositório da pasta (migração).
    this.orig = { repos: [], pastaGestor: "", espaco: "", contexto: "" };
    this.migrar = false;
    if (checking()) return;
    this.titulo = InputState.new({ placeholder: this.modo === "novo-ticket" ? "ex.: Tela de login" : "ex.: Login novo" });
    this.texto = TextareaState.new({ placeholder: this.modo === "novo-ticket" ? "O que fazer, critério de pronto (o trabalhador lê; o gestor não)" : "Instruções para o gestor deste épico (opcional)", rows: 6 });
    const estados = [this.titulo, this.texto];
    if (this.doEpico) {
      this.contexto = TextareaState.new({ placeholder: "Links, documentos e notas do tópico (opcional; o gestor lê)", rows: 4 });
      this.repos = TextareaState.new({ placeholder: "Um caminho absoluto por linha, ex.: /home/voce/w/loja", rows: 3 });
      this.pastaGestor = InputState.new({ placeholder: "Vazio: vale a sugestão abaixo" });
      this.espaco = InputState.new({ placeholder: "Opcional: o id do espaço do tópico" });
      estados.push(this.contexto, this.repos, this.pastaGestor, this.espaco);
      this.onde = this.ondeDaPasta();
      this.sugestaoRepos = reposDaMigracao(this.onde) ?? [];
      if (!this.editar && this.sugestaoRepos.length) this.repos.set_value(this.sugestaoRepos.join("\n"));
    }
    for (const s of estados) s.on("change", (_ev, c) => c?.notify?.());
    this.foco = cx.focus_handle();
    this.titulo.focus();
    if (this.editar) {
      // O título vem dos props; o resto, do programa (o resumo da janela não traz as instruções nem o contexto).
      this.titulo.set_value(this.nome);
      this.lendo = true;
      cx.spawn(async (c) => {
        const r = await lerEpicoComInstrucoes({ idDoEpico: this.epico, idDaPasta: this.pasta });
        this.lendo = false;
        if (r.ok) this.preencher(r.epicos?.[0] ?? {});
        else this.erro = `Não deu para ler as instruções: ${r.erro ?? "o programa de tickets recusou"}`;
        c.notify();
      });
    }
  }

  /** Onde o gestor nasceria pela pasta (sem os repositórios do épico): a base da sugestão. */
  ondeDaPasta() {
    try {
      const c = cena();
      const daPasta = c.estado.pastas.find((x) => x.id === this.pasta);
      return ondeNasceOGestor({ pasta: daPasta, espacos: c.espacos, info: c.info, repos: c.repos });
    } catch {
      return { cwd: null, repo: null };
    }
  }

  preencher(e) {
    const repos = Array.isArray(e.repos) ? e.repos.filter((x) => typeof x === "string") : [];
    this.orig = { repos, pastaGestor: String(e.pastaGestor ?? ""), espaco: String(e.espaco ?? ""), contexto: String(e.contexto ?? "") };
    if (!this.texto.value()) this.texto.set_value(e.instrucoes ?? "");
    if (!this.contexto.value()) this.contexto.set_value(this.orig.contexto);
    if (!this.pastaGestor.value()) this.pastaGestor.set_value(this.orig.pastaGestor);
    if (!this.espaco.value()) this.espaco.set_value(this.orig.espaco);
    if (!this.repos.value()) {
      // Épico antigo sem repositórios numa pasta que é repositório: a migração vem proposta no campo (decisão 12 antiga).
      this.migrar = !repos.length && this.sugestaoRepos.length > 0;
      this.repos.set_value((this.migrar ? this.sugestaoRepos : repos).join("\n"));
    }
  }

  /** Os campos do épico como o programa os quer, ou `{ erro }` (caminho relativo: recusado aqui, sem chamar o programa). */
  valores() {
    const { repos, invalidos, demais } = listaDeRepos(String(this.repos?.value() ?? "").split("\n"));
    if (invalidos.length) return { erro: `Repositório precisa ser caminho absoluto: ${invalidos.join(", ")}` };
    if (demais) return { erro: `No máximo ${MAX_REPOS} repositórios (são ${repos.length + demais}): tire ${demais}` };
    const pastaGestor = String(this.pastaGestor?.value() ?? "").trim().replace(/(.)\/+$/, "$1");
    if (pastaGestor && !pastaGestor.startsWith("/")) return { erro: `A pasta do gestor precisa ser caminho absoluto: ${pastaGestor}` };
    return { repos, pastaGestor, espaco: String(this.espaco?.value() ?? "").trim(), contexto: String(this.contexto?.value() ?? "").trim() };
  }

  /** A pasta do gestor que vale com os repositórios digitados (sem a gravada), em palavras. */
  sugestao() {
    const v = this.valores();
    if (v.erro) return "corrija os repositórios para ver onde o gestor nasce";
    const dados = this.epico ? caminhosDe(appHome()).gestorDoEpico(this.pasta, this.epico) : null;
    const s = pastaDoGestor({ epico: { repos: v.repos }, onde: this.onde ?? { cwd: null, repo: null }, pastaDeDados: dados, home: home() });
    if (!s.cwd) return v.repos.length > 1 ? "a pasta de dados do épico (os repositórios não têm raiz comum útil)" : "sem onde: escolha um repositório";
    return s.cwd === dados ? `a pasta de dados do épico (${s.cwd})` : s.cwd;
  }

  close() {
    for (const s of [this.titulo, this.texto, this.contexto, this.repos, this.pastaGestor, this.espaco]) s?.release?.();
  }

  fechar() {
    const id = this.overlay ?? props()?.overlay;
    if (id) closeOverlay(id);
  }

  gravar(cx) {
    const titulo = this.titulo?.value().trim() ?? "";
    if (!titulo || this.gravando || !this.pasta) return;
    const v = this.doEpico ? this.valores() : null;
    if (v?.erro) {
      this.erro = v.erro;
      cx.notify();
      return;
    }
    this.gravando = true;
    this.erro = null;
    this.aviso = null;
    cx.notify();
    cx.spawn(async (c) => {
      const texto = this.texto.value();
      const r = this.editar ? await this.salvarEdicao(titulo, texto, v)
        : this.modo === "novo-ticket"
          ? await novoTicket({ idDoEpico: this.epico, idDaPasta: this.pasta, titulo, descricao: texto })
          : await novoEpico({ idDaPasta: this.pasta, titulo, instrucoes: texto, repos: v.repos, espaco: v.espaco, pastaGestor: v.pastaGestor, contexto: v.contexto });
      this.gravando = false;
      if (!r.ok) {
        this.erro = r.erro ?? "o programa de tickets recusou";
        c.notify();
        return;
      }
      run("jsmd-herdr.epicos.atualizar");
      if (r.avisos?.length) {
        // Tirar um repositório que um ticket usa: o ticket fica como está (decisão do usuário); a pessoa vê quais.
        this.aviso = `Gravado. Os tickets ${r.avisos.join(", ")} usam um repositório que saiu da lista e ficaram como estavam.`;
        c.notify();
        return;
      }
      this.fechar();
    });
  }

  /**
   * Editar: o título só se mudou; os repositórios, a pasta do gestor e o espaço (`configurar`) e o contexto só se
   * mudaram; as instruções sempre (vazio tira). Devolve a primeira recusa, ou ok (com os `avisos` do configurar).
   */
  async salvarEdicao(titulo, texto, v) {
    const alvo = { idDoEpico: this.epico, idDaPasta: this.pasta };
    if (titulo !== this.nome.trim()) {
      const r = await definirTituloDoEpico({ ...alvo, titulo });
      if (!r.ok) return r;
      this.nome = titulo;
    }
    const cfg = {};
    const iguais = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    if (!iguais(v.repos, this.orig.repos)) {
      if (this.migrar && iguais(v.repos, this.sugestaoRepos)) cfg.reposSeVazio = v.repos;
      else cfg.repos = v.repos;
    }
    if (v.pastaGestor !== this.orig.pastaGestor) cfg.pastaGestor = v.pastaGestor;
    if (v.espaco !== this.orig.espaco) cfg.espaco = v.espaco;
    let avisos = [];
    if (Object.keys(cfg).length) {
      const r = await configurarEpico({ ...alvo, ...cfg });
      if (!r.ok) return r;
      avisos = Array.isArray(r.avisos) ? r.avisos : [];
      this.orig = { ...this.orig, repos: Array.isArray(r.repos) ? r.repos : v.repos, pastaGestor: v.pastaGestor, espaco: v.espaco };
      this.migrar = false;
    }
    if (v.contexto !== this.orig.contexto) {
      const r = await definirContextoDoEpico({ ...alvo, contexto: v.contexto });
      if (!r.ok) return r;
      this.orig = { ...this.orig, contexto: v.contexto };
    }
    const r = await definirInstrucoesDoEpico({ ...alvo, instrucoes: texto });
    return r.ok ? { ...r, avisos } : r;
  }

  render(cx) {
    const t = theme();
    const ticket = this.modo === "novo-ticket";
    const editar = this.editar;
    const pronto = Boolean(this.titulo?.value().trim()) && Boolean(this.pasta) && (!ticket || Boolean(this.epico)) && (!editar || (Boolean(this.epico) && !this.lendo));
    const campo = (estado, id, alto = 0) => (estado
      ? (alto ? Textarea : Input).new(estado).id(id).when(Boolean(alto), (el) => el.h(alto)).when(!alto, (el) => el.h(30)).px(8).rounded(6).border(1).border_color(t.border).bg(t.input)
        .text_size(12.5).text_color(t.foreground)
      : div().id(id).h(30));
    const dica = (id, texto) => div().id(id).text_size(11).text_color(t.dim).child(texto);
    const doEpico = this.doEpico;
    return v_flex().id("ep-dialogo").size_full().min_h(0).p(16).gap(10).bg(t.popover).text_color(t.foreground)
      .when(Boolean(this.foco), (el) => el.track_focus(this.foco))
      .on_key_down((e, c) => {
        if (e.key !== "escape") return;
        c.stop_propagation();
        this.fechar();
      })
      .child(div().flex_none().text_size(14).font_weight(700).child(editar ? `Editar o épico "${this.nome}"` : ticket ? `Novo ticket em "${this.nome}"` : `Novo épico na pasta ${this.nome}`))
      // O corpo rola (o diálogo do épico tem seis campos); o título e os botões ficam fixos.
      .child(v_flex().id("ep-dialogo-corpo").flex_1().min_h(0).gap(10).overflow_y_scrollbar()
        .child(campoDoFormulario(t, "Título", campo(this.titulo, "ep-campo-titulo")))
        .child(campoDoFormulario(t, ticket ? "Descrição (vai por arquivo; só o trabalhador a lê)" : editar ? "Instruções do épico (o gestor e o planejador as leem; vazio tira)" : "Instruções do épico (o gestor as lê; dá para mudar depois pelo lápis do épico)", campo(this.texto, "ep-campo-texto", doEpico ? 72 : 120)))
        .when(doEpico, (el) => el
          .child(campoDoFormulario(t, "Contexto (links, documentos e notas do tópico; opcional)", campo(this.contexto, "ep-campo-contexto", 60)))
          .child(campoDoFormulario(t, "Repositórios do tópico (um caminho absoluto por linha)", campo(this.repos, "ep-campo-repos", 60)))
          .child(campoDoFormulario(t, "Pasta do gestor (opcional)", campo(this.pastaGestor, "ep-campo-pasta-gestor")))
          .child(dica("ep-sugestao-pasta-gestor", this.titulo ? `Vazio, o gestor nasce em: ${this.sugestao()}` : ""))
          .child(campoDoFormulario(t, "Espaço (opcional)", campo(this.espaco, "ep-campo-espaco")))))
      .when(Boolean(this.aviso), (el) => el.child(div().id("ep-dialogo-aviso").flex_none().text_size(12).text_color(t.muted).child(this.aviso ?? "")))
      .when(Boolean(this.erro), (el) => el.child(div().id("ep-dialogo-erro").flex_none().text_size(12).text_color(t.blocked).child(this.erro ?? "")))
      .child(h_flex().flex_none().justify_end().gap(8)
        .child(botaoDeTexto(t, { id: "ep-cancelar", rotulo: this.aviso ? "Fechar" : "Cancelar", dica: editar ? "Fechar sem salvar (Esc)" : "Fechar sem criar (Esc)", aoClicar: () => this.fechar() }))
        .child(botaoDeTexto(t, { id: "ep-criar", rotulo: this.gravando ? (editar ? "Salvando…" : "Criando…") : editar ? "Salvar" : ticket ? "Criar ticket" : "Criar épico", primario: true, ativo: pronto && !this.gravando,
          dica: !pronto ? (this.lendo ? "Lendo o épico…" : "Dê um título antes") : editar ? "Gravar pelo programa de tickets" : "Criar pelo programa de tickets", aoClicar: (_e, c) => this.gravar(c) })));
  }
}
/**
 * O diálogo de uma proposta do planejador (M7): o texto inteiro e as dependências, lidos do programa de tickets ao
 * abrir; só depois de vê-los, Aprovar (vira ticket "a fazer", origem planejador) ou Descartar. Uma por vez: não há
 * "aprovar todas". Fecha e pede releitura à janela.
 */
class DialogoDaProposta {
  constructor(p, cx) {
    this.overlay = p.overlay;
    this.pasta = typeof p.pasta === "string" ? p.pasta : null;
    this.epico = typeof p.epico === "string" ? p.epico : null;
    this.proposta = typeof p.proposta === "string" ? p.proposta : null;
    this.tituloDoEpico = String(p.titulo ?? this.epico ?? "");
    this.dado = null; // a resposta de `propostas --proposta`
    this.erro = null;
    this.fazendo = null; // "aprovar" | "descartar"
    if (checking()) return;
    this.foco = cx.focus_handle();
    if (!this.pasta || !this.epico || !this.proposta) {
      this.erro = "proposta sem épico";
      return;
    }
    const alvo = { idDoEpico: this.epico, idDaPasta: this.pasta, proposta: this.proposta };
    cx.spawn(async (c) => {
      const r = await lerProposta(alvo);
      if (r.ok) this.dado = r;
      else this.erro = r.erro ?? "o programa de tickets não respondeu";
      c.notify();
    });
  }

  close() {}

  fechar() {
    const id = this.overlay ?? props()?.overlay;
    if (id) closeOverlay(id);
  }

  agir(qual, cx) {
    if (this.fazendo || !this.dado) return;
    this.fazendo = qual;
    this.erro = null;
    cx.notify();
    const alvo = { idDoEpico: this.epico, idDaPasta: this.pasta, proposta: this.proposta };
    cx.spawn(async (c) => {
      const r = qual === "aprovar" ? await aprovarProposta(alvo) : await descartarProposta(alvo);
      this.fazendo = null;
      if (!r.ok) {
        this.erro = r.erro ?? "o programa de tickets recusou";
        c.notify();
        return;
      }
      run("jsmd-herdr.epicos.atualizar");
      this.fechar();
    });
  }

  render(cx) {
    const t = theme();
    const pr = this.dado?.proposta ?? null;
    const deps = pr?.dependencias ?? [];
    const palavra = (d) => (d.tipo === "ticket" ? `ticket, ${ROTULOS_DO_ESTADO[d.estado]?.toLowerCase() ?? d.estado}` : d.tipo === "proposta" ? "proposta ainda não aprovada" : "não existe mais");
    const linhas = String(pr?.descricao ?? "").split("\n");
    return v_flex().id("pr-dialogo").size_full().min_h(0).p(16).gap(8).bg(t.popover).text_color(t.foreground)
      .when(Boolean(this.foco), (el) => el.track_focus(this.foco))
      .on_key_down((e, c) => {
        if (e.key !== "escape") return;
        c.stop_propagation();
        this.fechar();
      })
      .child(h_flex().gap(8).items_center()
        .child(div().flex_none().px(5).py(1).rounded(4).border(1).border_dashed().border_color(t.accent).text_size(11).font_family("Geist Mono").child(this.proposta ?? ""))
        .child(div().flex_1().min_w(0).truncate().text_size(14).font_weight(700).child(pr?.titulo ?? "Proposta do planejador")))
      .child(div().text_size(11.5).text_color(t.muted).child(`Proposta do planejador no épico "${this.tituloDoEpico}". Leia antes de decidir: aprovada, vira um ticket "a fazer" que o gestor pode delegar.`))
      .when(!this.dado && !this.erro, (el) => el.child(div().id("pr-lendo").text_size(12).text_color(t.muted).child("Lendo a proposta…")))
      .when(Boolean(pr), (el) => el
        .child(div().text_size(11.5).font_weight(700).text_color(t.muted).child("Depende de"))
        .child(deps.length
          ? v_flex().id("pr-deps").gap(2).children(deps.map((d) => h_flex().id(`pr-dep-${d.id}`).gap(6).items_center().text_size(12)
            .child(div().flex_none().font_family("Geist Mono").text_size(11).child(d.id))
            .child(div().flex_1().min_w(0).truncate().child(d.titulo ?? ""))
            .child(div().flex_none().text_size(11).text_color(d.tipo === "ticket" && d.estado === "pronto" ? t.done : t.dim).child(palavra(d)))))
          : div().id("pr-deps").text_size(12).text_color(t.dim).child("Nada: pode andar logo que aprovada."))
        .when(Boolean(pr?.aviso), (x) => x.child(div().id("pr-aviso").text_size(12).text_color(t.blocked).child(`Aviso: ${pr?.aviso ?? ""}`)))
        .child(div().text_size(11.5).font_weight(700).text_color(t.muted).child("Texto (vira a descrição do ticket; só o trabalhador a lê)"))
        .child(v_flex().id("pr-texto").flex_1().min_h(0).p(8).rounded(6).bg(t.surface).border(1).border_color(t.border).overflow_y_scrollbar()
          .text_size(12).children(linhas.map((l, i) => div().id(`pr-texto-${i}`).min_h(16).child(l || " "))))
        .when(Boolean(this.dado?.cortado), (x) => x.child(div().text_size(11).text_color(t.muted).child("Texto cortado: é longo demais para mostrar inteiro."))))
      .when(Boolean(this.erro), (el) => el.child(div().id("pr-erro").text_size(12).text_color(t.blocked).child(this.erro ?? "")))
      .when(!pr, (el) => el.child(div().flex_1()))
      .child(h_flex().justify_end().gap(8)
        .child(botaoDeTexto(t, { id: "pr-fechar", rotulo: "Fechar", dica: "Fechar sem decidir (Esc)", aoClicar: () => this.fechar() }))
        .child(botaoDeTexto(t, { id: "pr-descartar", rotulo: this.fazendo === "descartar" ? "Descartando…" : "Descartar", perigo: true, ativo: Boolean(pr) && !this.fazendo,
          dica: "Apagar esta proposta (quem dependia dela fica sem a dependência, com um aviso)", aoClicar: (_e, c) => this.agir("descartar", c) }))
        .child(botaoDeTexto(t, { id: "pr-aprovar", rotulo: this.fazendo === "aprovar" ? "Aprovando…" : "Aprovar", primario: true, ativo: Boolean(pr) && !this.fazendo,
          dica: "Virar ticket \"a fazer\" neste épico, com as dependências (origem: planejador)", aoClicar: (_e, c) => this.agir("aprovar", c) })));
  }
}
