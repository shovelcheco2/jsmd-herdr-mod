// M7 (D85): as orientações do planejador, a regra de dependência nas do gestor, e o planejador no ciclo do épico
// (argv com rótulos, um por épico, parar a árvore, pendência à parte, reconciliação sozinha).
import { describe, expect, it } from "vitest";
import { definirLimites, equipeDaPasta, lerEquipe } from "../../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import {
  PAPEL_PLANEJADOR, argsDoPlanejador, caminhosDoGestor, comPendente, decidirPendentes, epicosParaReconciliar, nomeDoGestor, nomeDoPlanejador, orientacoesEfetivas,
  planejadorDoEpico, planoDeParada, primeiraMensagemDoPlanejador,
} from "../../mod/jsmd-herdr/plugins/fluxo/gestor.js";
import { orientacoesDoGestor, orientacoesDoPlanejador } from "../../mod/jsmd-herdr/plugins/fluxo/orientacoes.js";

const caminhos = caminhosDoGestor("/casa/app", "p-loja", { node: "/opt/node/bin/node" });
const padrao = () => equipeDaPasta(lerEquipe(null), "p-loja");
const term = (address: string, labels: Record<string, string> = {}, extra: Record<string, unknown> = {}) => ({ address, name: address, state: "live", status: "idle", labels, ...extra });
const P = (epico: string, extra = {}) => term(`pl-${epico}`, { "jsmd-herdr.epico": epico, "jsmd-herdr.papel": "planejador" }, extra);
const G = (epico: string) => term(`g-${epico}`, { "jsmd-herdr.epico": epico, "jsmd-herdr.papel": "gestor" });

describe("orientações do planejador", () => {
  const t = orientacoesDoPlanejador({ equipe: padrao(), idDoEpico: "loja", caminhos });

  it("lê as instruções e o código; propõe pelo programa de tickets, pequeno e com o que pronto quer dizer, e as dependências", () => {
    expect(t).toMatch(/^# Orientações do planejador \(épico loja\)/);
    expect(t).toContain("/opt/node/bin/node /casa/app/mods/jsmd-herdr/plugins/fluxo/tickets.mjs listar --casa /casa/app --epico loja");
    expect(t).toContain("tickets.mjs propostas --casa /casa/app --epico loja");
    expect(t).toContain("tickets.mjs proposta-nova --casa /casa/app --epico loja --titulo");
    expect(t).toContain("--descricao-arquivo /casa/app/data/jsmd-herdr-mod/tmp/planejador/loja/");
    expect(t).toMatch(/Leia o código/);
    expect(t).toMatch(/UM trabalhador/);
    expect(t).toMatch(/Pronto quando:/);
    expect(t).toMatch(/--depende/);
    expect(t).toMatch(/aprova por um clique/);
  });

  it("não edita arquivo, não usa hc, não abre filho; só listar, propostas e proposta-nova", () => {
    expect(t).toMatch(/Não crie, edite nem apague arquivo/);
    expect(t).toMatch(/Não use o `hc`/);
    expect(t).toMatch(/não abre filho/);
    expect(t).toMatch(/só `listar`, `propostas` e `proposta-nova` são seus/);
    // nenhum comando que muda estado aparece como comando dele
    for (const c of [" aprovar --casa", " descartar --casa", " ticket-novo --casa", " iniciar --casa", " mover --casa", "hc run", "hc send"]) expect(t).not.toContain(c);
  });

  it("o texto do usuário para o planejador vai no fim; os dos outros papéis não", () => {
    const e = equipeDaPasta(definirLimites(lerEquipe(null), "p-loja", { paraPlanejador: "Tickets de no máximo um dia.", paraGestor: "SÓ-DO-GESTOR" }), "p-loja");
    const x = orientacoesDoPlanejador({ equipe: e, idDoEpico: "loja", caminhos });
    expect(x).toMatch(/## Instruções do usuário para o planejador\n\nTickets de no máximo um dia\./);
    expect(x).not.toContain("SÓ-DO-GESTOR");
    expect(orientacoesDoGestor({ equipe: e, idDoEpico: "loja", caminhos })).not.toContain("Tickets de no máximo um dia.");
  });

  it("as efetivas da pasta trazem o planejador com o épico em aberto (vai na primeira mensagem)", () => {
    const o = orientacoesEfetivas({ equipe: padrao(), idDaPasta: "p-loja", caminhos });
    expect(o.planejador).toContain("<id-do-epico>");
    expect(caminhos.planejador).toBe("/casa/app/data/jsmd-herdr-mod/orientacoes/p-loja/planejador.md");
  });
});

describe("orientações do gestor: dependências (M7)", () => {
  it("manda não lançar ticket com dependência fora de pronto nem com dependência pendente", () => {
    const t = orientacoesDoGestor({ equipe: padrao(), idDoEpico: "loja", caminhos });
    expect(t).toMatch(/Não lance ticket com dependência fora de `pronto`/);
    expect(t).toMatch(/`dependePendente`/);
    expect(t).toMatch(/ids, estados e dependências dos tickets/);
  });
});

describe("o planejador no ciclo do épico", () => {
  it("nasce por argv com os rótulos, na pasta do repositório, com o programa e o modelo do gestor da equipe", () => {
    const eq = equipeDaPasta(lerEquipe({ v: 1, pastas: { "p-loja": { gestor: { programa: "claude", modelo: "haiku", esforco: "low" } } } }), "p-loja");
    expect(argsDoPlanejador({ idDoEpico: "loja", idDaPasta: "p-loja", cwd: "/r/loja", equipe: eq })).toEqual([
      "run", "--bg", "--json", "--name", "plan-loja", "--label", "jsmd-herdr.epico=loja", "--label", "jsmd-herdr.papel=planejador",
      "--label", "jsmd-herdr.pasta=p-loja", "--cwd", "/r/loja", "--", "claude", "--model", "haiku", "--effort", "low",
    ]);
    expect(argsDoPlanejador({ idDoEpico: "loja", cwd: "", equipe: eq })).toBeNull();
  });

  it("nome do terminal: plan-<épico>, curto e só com o que o hc aceita; não colide com o do gestor", () => {
    expect(nomeDoPlanejador("loja")).toBe("plan-loja");
    const longo = nomeDoPlanejador("Um.Epico_Com-Nome-Muito-Longo-Mesmo-Para-Caber");
    expect(longo).toMatch(/^[a-z0-9_-]{1,32}$/);
    expect(nomeDoPlanejador("loja")).not.toBe(nomeDoGestor("loja"));
  });

  it("a primeira mensagem leva só o caminho das orientações e o id", () => {
    const m = primeiraMensagemDoPlanejador({ idDoEpico: "loja", caminhoDoPlanejador: caminhos.planejador });
    expect(m).toContain(caminhos.planejador);
    expect(m).toContain('planejador do épico "loja"');
  });

  it("um por épico: o vivo é achado pelo rótulo; parar a árvore o alcança", () => {
    const ts = [G("loja"), P("loja"), P("outro"), term("w", { "jsmd-herdr.epico": "loja", "jsmd-herdr.ticket": "t1" })];
    expect(planejadorDoEpico(ts, "loja")?.address).toBe("pl-loja");
    expect(planejadorDoEpico([G("loja")], "loja")).toBeNull();
    expect(planoDeParada(ts, "loja")).toEqual({ gestor: "g-loja", outros: ["pl-loja", "w"] });
    expect(planoDeParada([P("loja")], "loja")).toEqual({ gestor: null, outros: ["pl-loja"] });
  });

  it("a pendência da primeira mensagem do planejador só vale para o terminal com o papel dele", () => {
    const raw = comPendente(null, "loja", { terminal: "pl-loja", pasta: "p-loja", desde: 0 });
    expect(decidirPendentes(raw, [P("loja", { turn: 0 })], 1000, PAPEL_PLANEJADOR)).toEqual([{ epico: "loja", acao: "mandar", terminal: "pl-loja", pasta: "p-loja", folga: 0, reenvio: false }]);
    // o mesmo terminal com o rótulo de gestor não é o planejador
    expect(decidirPendentes(raw, [{ ...G("loja"), address: "pl-loja" }], 1000, PAPEL_PLANEJADOR)[0].acao).toBe("esquecer");
  });

  it("planejador vivo não segura a reconciliação sozinha (ele não mexe em ticket)", () => {
    const epicos = [{ id: "loja", pasta: "p-loja", tickets: [{ id: "t1", estado: "andando" }] }];
    expect(epicosParaReconciliar(epicos, [P("loja")])).toEqual([{ id: "loja", pasta: "p-loja" }]);
    expect(epicosParaReconciliar(epicos, [P("loja"), G("loja")])).toEqual([]);
  });
});
