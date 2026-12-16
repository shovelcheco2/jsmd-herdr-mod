// B2 da issue jsmd-herdr-mod#1: a chave do espaço passa a ser o id. A chave antiga (pela pasta) é adotada pelos
// espaços vivos que a dividem e some; a de espaço fechado fica, para um espaço reaberto na mesma pasta.
import { describe, expect, it } from "vitest";
import { migrarChaves, transferirChave } from "../../mod/jsmd-herdr/lib/chaves-espaco.js";
import { lerArquivadas } from "../../mod/jsmd-herdr/lib/arquivadas.js";
import { lerOrdem } from "../../mod/jsmd-herdr/lib/ordem.js";
import { chaveAntigaDoEspaco, chaveDoEspaco, ehChaveDeId, lerPastas, pastaDoEspaco } from "../../mod/jsmd-herdr/lib/pastas.js";

const esp = (id: string, folder: string | null, machine: string | null = null, index = 0) => ({ id, name: id, folder, machine, index });
const antiga = (folder: string, machine: string | null = null) => JSON.stringify([machine, folder]);
const nova = (id: string, machine: string | null = null) => JSON.stringify([machine, `id:${id}`]);
const lerEscopo = (r: any) => ({ v: 1, escopo: r?.escopo ?? null, ultimo: { ...(r?.ultimo ?? {}) } });

function estados(raw: { pastas?: any; ordem?: any; escopo?: any; arquivadas?: any } = {}) {
  return { pastas: lerPastas(raw.pastas), ordem: lerOrdem(raw.ordem), escopo: lerEscopo(raw.escopo), arquivadas: lerArquivadas(raw.arquivadas) };
}

const PASTA_A = { id: "p-a", nome: "A", cor: "ansi4", regras: [] };
const PASTA_B = { id: "p-b", nome: "B", cor: "ansi4", regras: [] };
const sessao = (id: string) => ({ programa: "claude", id, titulo: id, pasta: "/w/app", quando: 1 });

describe("chaves do espaço", () => {
  it("a chave é o id; a antiga é a pasta; espaço sem pasta tem as duas iguais", () => {
    expect(chaveDoEspaco(esp("s1", "/w/app/"))).toBe(nova("s1"));
    expect(chaveDoEspaco(esp("s1", "/w/app", "w"))).toBe(nova("s1", "w"));
    expect(chaveAntigaDoEspaco(esp("s1", "/w/app/"))).toBe(antiga("/w/app"));
    expect(chaveAntigaDoEspaco(esp("s1", null))).toBe(nova("s1"));
    expect(ehChaveDeId(nova("s1"))).toBe(true);
    expect(ehChaveDeId(antiga("/w/app"))).toBe(false);
    expect(ehChaveDeId("lixo")).toBe(false);
  });

  it("dois espaços da mesma pasta não dividem mais o arrasto", () => {
    const um = esp("s1", "/w/app");
    const dois = esp("s2", "/w/app");
    const e = lerPastas({ pastas: [PASTA_A, PASTA_B], atribuicoes: { [nova("s1")]: "p-a", [nova("s2")]: "p-b" } });
    expect(pastaDoEspaco(e, um).pasta).toBe("p-a");
    expect(pastaDoEspaco(e, dois).pasta).toBe("p-b");
  });

  it("antes da migração, o arrasto gravado pela pasta ainda vale (padrão); o do id vence", () => {
    const e = lerPastas({ pastas: [PASTA_A, PASTA_B], atribuicoes: { [antiga("/w/app")]: "p-a", [nova("s2")]: "p-b" } });
    expect(pastaDoEspaco(e, esp("s1", "/w/app"))).toEqual({ pasta: "p-a", por: "arrasto" });
    expect(pastaDoEspaco(e, esp("s2", "/w/app"))).toEqual({ pasta: "p-b", por: "arrasto" });
  });
});

describe("migrarChaves", () => {
  const vivos = [esp("s1", "/w/app", null, 0), esp("s2", "/w/app", null, 1), esp("s3", "/w/outra", null, 2)];

  it("a chave antiga vai a cada espaço vivo que a divide e sai; o que a pessoa vê não muda", () => {
    const raw = {
      pastas: {
        pastas: [PASTA_A],
        atribuicoes: { [antiga("/w/app")]: "p-a", [antiga("/w/fechada")]: null },
        espacosDobrados: [antiga("/w/app"), antiga("/w/fechada")],
      },
      ordem: { porEspaco: { [antiga("/w/app")]: ["t1", "t2", "t3"] } },
      escopo: { escopo: null, ultimo: { "p-a": antiga("/w/app"), "*": antiga("/w/fechada") } },
      arquivadas: { porEspaco: { [antiga("/w/app")]: [sessao("x1")] }, abertas: { [antiga("/w/app")]: { arquivadas: true } } },
    };
    const agentes = [{ address: "t1", space: "s1" }, { address: "t2", space: "s2" }, { address: "t3", space: "s1" }];
    const r = migrarChaves(estados(raw), vivos, { agentes });
    expect(r.pastas.atribuicoes).toEqual({ [antiga("/w/fechada")]: null, [nova("s1")]: "p-a", [nova("s2")]: "p-a" });
    expect(new Set(r.pastas.espacosDobrados)).toEqual(new Set([antiga("/w/fechada"), nova("s1"), nova("s2")]));
    // a ordem fica com os endereços de cada espaço
    expect(r.ordem.porEspaco).toEqual({ [nova("s1")]: ["t1", "t3"], [nova("s2")]: ["t2"] });
    // o último do escopo aponta para o primeiro espaço vivo da pasta antiga; o de espaço fechado fica
    expect(r.escopo.ultimo).toEqual({ "p-a": nova("s1"), "*": antiga("/w/fechada") });
    expect(r.arquivadas.porEspaco[nova("s1")]).toHaveLength(1);
    expect(r.arquivadas.porEspaco[nova("s2")]).toHaveLength(1);
    expect(r.arquivadas.porEspaco[antiga("/w/app")]).toBeUndefined();
    expect(r.arquivadas.abertas[nova("s2")]).toEqual({ arquivadas: true, guardadas: false });
  });

  it("daí em diante eles se separam: mexer em um não mexe no outro, e um espaço novo na pasta não herda nada", () => {
    const raw = { pastas: { pastas: [PASTA_A, PASTA_B], atribuicoes: { [antiga("/w/app")]: "p-a" } } };
    const r = migrarChaves(estados(raw), vivos.slice(0, 2));
    const separado = { ...r.pastas, atribuicoes: { ...r.pastas.atribuicoes, [nova("s2")]: "p-b" } };
    expect(pastaDoEspaco(separado, vivos[0]).pasta).toBe("p-a");
    expect(pastaDoEspaco(separado, vivos[1]).pasta).toBe("p-b");
    expect(pastaDoEspaco(separado, esp("s9", "/w/app")).pasta).toBeNull();
  });

  it("espaço reaberto (id novo) adota a chave antiga de um espaço fechado, e ela sai", () => {
    const raw = { pastas: { pastas: [PASTA_A], atribuicoes: { [antiga("/w/fechada")]: "p-a" } } };
    const sem = migrarChaves(estados(raw), vivos);
    expect(sem.pastas.atribuicoes).toEqual({ [antiga("/w/fechada")]: "p-a" });
    const reaberto = esp("s7", "/w/fechada");
    expect(pastaDoEspaco(sem.pastas, reaberto).pasta).toBe("p-a");
    const com = migrarChaves(sem, [...vivos, reaberto]);
    expect(com.pastas.atribuicoes).toEqual({ [nova("s7")]: "p-a" });
  });

  it("o valor que o id já tem vence o da chave antiga", () => {
    const raw = { pastas: { pastas: [PASTA_A, PASTA_B], atribuicoes: { [antiga("/w/app")]: "p-a", [nova("s2")]: "p-b" } } };
    const r = migrarChaves(estados(raw), vivos);
    expect(r.pastas.atribuicoes).toEqual({ [nova("s1")]: "p-a", [nova("s2")]: "p-b" });
  });

  it("guardado gravado pela pasta: some quando um espaço vivo a tem (voltou), fica se não", () => {
    const g = (pasta: string) => ({ chave: antiga(pasta), nome: "x", pasta, maquina: null, pastaId: null });
    const raw = { pastas: { guardados: [g("/w/app"), g("/w/fechada")] } };
    const r = migrarChaves(estados(raw), vivos);
    expect(r.pastas.guardados.map((x: any) => x.chave)).toEqual([antiga("/w/fechada")]);
  });

  it("poda ids mortos, menos os dos guardados, os protegidos e os de máquina sem espaço à vista", () => {
    const raw = {
      pastas: {
        pastas: [PASTA_A],
        atribuicoes: { [nova("morto")]: "p-a", [nova("guardado")]: "p-a", [nova("pendente")]: "p-a", [nova("longe", "w")]: "p-a", [nova("s1")]: "p-a" },
        espacosDobrados: [nova("morto"), nova("s1")],
        guardados: [{ chave: nova("guardado"), nome: "g", pasta: "/w/g", maquina: null, pastaId: "p-a" }],
      },
      ordem: { porEspaco: { [nova("morto")]: ["t9"], [nova("s1")]: ["t1"] } },
      arquivadas: { porEspaco: { [nova("morto")]: [sessao("y")] } },
    };
    const r = migrarChaves(estados(raw), vivos, { protegidas: new Set([nova("pendente")]) });
    expect(Object.keys(r.pastas.atribuicoes).sort()).toEqual([nova("guardado"), nova("longe", "w"), nova("pendente"), nova("s1")].sort());
    expect(r.pastas.espacosDobrados).toEqual([nova("s1")]);
    expect(r.ordem.porEspaco).toEqual({ [nova("s1")]: ["t1"] });
    expect(r.arquivadas.porEspaco).toEqual({});
  });

  it("sem espaço vivo (o spaces() vazio na subida) não converte nem poda nada", () => {
    const raw = { pastas: { pastas: [PASTA_A], atribuicoes: { [antiga("/w/app")]: "p-a", [nova("s1")]: "p-a" } } };
    const e = estados(raw);
    const r = migrarChaves(e, []);
    expect(r).toBe(e);
  });

  it("nada a fazer devolve os mesmos objetos (quem chama só publica o que mudou)", () => {
    const raw = { pastas: { pastas: [PASTA_A], atribuicoes: { [nova("s1")]: "p-a" } }, ordem: { porEspaco: { [nova("s1")]: ["t1"] } } };
    const e = estados(raw);
    const r = migrarChaves(e, vivos);
    expect(r.pastas).toBe(e.pastas);
    expect(r.ordem).toBe(e.ordem);
    expect(r.escopo).toBe(e.escopo);
    expect(r.arquivadas).toBe(e.arquivadas);
    expect(migrarChaves(migrarChaves(estados({ pastas: { atribuicoes: { [antiga("/w/app")]: null } } }), vivos), vivos).pastas.atribuicoes)
      .toEqual({ [nova("s1")]: null, [nova("s2")]: null });
  });

  it("chave antiga de outra máquina só casa com espaço daquela máquina", () => {
    const raw = { pastas: { pastas: [PASTA_A], atribuicoes: { [antiga("/w/app", "w")]: "p-a" } } };
    const r = migrarChaves(estados(raw), [...vivos, esp("r1", "/w/app", "w")]);
    expect(r.pastas.atribuicoes).toEqual({ [nova("r1", "w")]: "p-a" });
  });
});

describe("transferirChave (guardado reaberto pelo mod)", () => {
  it("leva atribuição, dobra, arquivadas e o último do escopo da chave velha para a nova", () => {
    const de = nova("velho");
    const para = nova("novo");
    const raw = {
      pastas: { pastas: [PASTA_A], atribuicoes: { [de]: "p-a" }, espacosDobrados: [de] },
      escopo: { ultimo: { "p-a": de } },
      arquivadas: { porEspaco: { [de]: [sessao("z")] }, abertas: { [de]: { arquivadas: true } } },
      ordem: { porEspaco: { [de]: ["t1"] } },
    };
    const r = transferirChave(estados(raw), de, para);
    expect(r.pastas.atribuicoes).toEqual({ [para]: "p-a" });
    expect(r.pastas.espacosDobrados).toEqual([para]);
    expect(r.escopo.ultimo).toEqual({ "p-a": para });
    expect(Object.keys(r.arquivadas.porEspaco)).toEqual([para]);
    expect(Object.keys(r.arquivadas.abertas)).toEqual([para]);
    // os terminais do espaço reaberto são outros: a ordem velha só sai
    expect(r.ordem.porEspaco).toEqual({});
  });

  it("o que a chave nova já tem fica", () => {
    const raw = { pastas: { pastas: [PASTA_A, PASTA_B], atribuicoes: { [nova("velho")]: "p-a", [nova("novo")]: "p-b" } } };
    const r = transferirChave(estados(raw), nova("velho"), nova("novo"));
    expect(r.pastas.atribuicoes).toEqual({ [nova("novo")]: "p-b" });
  });
});
