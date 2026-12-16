// Especializações (G04, decisão F8): um papel reutilizável (dev, qa, pm, revisor) escrito em Markdown, uma `.md` por id em
// `<casa>/data/jsmd-herdr-mod/especializacoes/` (`caminhosDe(casa).especializacoes`). Frontmatter com id, nome, programa,
// modelo, esforco e quandoUsar; o corpo é o prompt. Puro: o que toca arquivo chega por `io = { existe, listar, ler,
// gravar }`, e o núcleo não cita provedor (o programa é só um texto que o catálogo do plugin `fluxo` interpreta).
// A pasta nasce com os quatro padrões na primeira leitura; existindo (editada, vazia ou sem um deles), nada se grava.

const ERRO_DE_ID = new Set(["__proto__", "constructor", "prototype"]);
const RE_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const RE_FRENTE = /^([A-Za-z][\w-]*):(?: (.*))?$/;
const CAMPOS = ["id", "nome", "programa", "modelo", "esforco", "quandoUsar"];
const MAX_PROMPT = 8000;

const idValido = (id) => typeof id === "string" && RE_ID.test(id) && !ERRO_DE_ID.has(id);
const texto = (v) => (typeof v === "string" ? v.trim() : "");

// Valor entre aspas JSON (o que `escreverEspecializacao` grava quando o texto tem ':' ou quebra de linha) ou cru.
function valorDaFrente(bruto) {
  const v = (bruto ?? "").trim();
  if (v.startsWith('"')) {
    try {
      const j = JSON.parse(v);
      if (typeof j === "string") return j;
    } catch {
      // aspas tortas: fica o texto como está
    }
  }
  return v;
}

/**
 * Lê o texto de uma especialização. Nunca lança: campo desconhecido e linha sem forma de campo são ignorados, arquivo
 * sem frontmatter vale como só o prompt, e o id que falta ou é inválido vem de `idPadrao`.
 * @returns {{ id: string, nome: string, programa: string, modelo: string, esforco: string, quandoUsar: string, prompt: string }}
 */
export function lerEspecializacao(textoBruto, idPadrao = "") {
  const linhas = (typeof textoBruto === "string" ? textoBruto : "").replace(/\r\n?/g, "\n").split("\n");
  const e = { id: idValido(idPadrao) ? idPadrao : "", nome: "", programa: "", modelo: "", esforco: "", quandoUsar: "", prompt: "" };
  let corpo = linhas;
  if (linhas[0] === "---") {
    const fim = linhas.indexOf("---", 1);
    if (fim > 0) {
      for (const l of linhas.slice(1, fim)) {
        const m = RE_FRENTE.exec(l);
        if (!m || !CAMPOS.includes(m[1])) continue;
        const v = valorDaFrente(m[2]);
        if (m[1] === "id") {
          if (idValido(v)) e.id = v;
        } else e[m[1]] = v;
      }
      corpo = linhas.slice(fim + 1);
    }
  }
  e.prompt = corpo.join("\n").trim().slice(0, MAX_PROMPT);
  return e;
}

const comoValor = (v) => {
  const s = texto(v);
  return /[:\n"]/.test(s) || s !== String(v ?? "") ? JSON.stringify(s) : s;
};

/** O texto do arquivo de uma especialização (o inverso de `lerEspecializacao`). */
export function escreverEspecializacao(esp) {
  const e = esp ?? {};
  const frente = CAMPOS.map((c) => (texto(e[c]) ? `${c}: ${comoValor(e[c])}` : `${c}:`));
  return `---\n${frente.join("\n")}\n---\n\n${texto(e.prompt)}\n`;
}

/** Os quatro padrões editáveis. Programa, modelo e esforço vazios: valem os da equipe (precedência de `resolverPerfilComEspecializacao`). */
export const ESPECIALIZACOES_PADRAO = [
  {
    id: "dev", nome: "Dev", programa: "", modelo: "", esforco: "",
    quandoUsar: "Implementar o ticket: código e testes.",
    prompt: [
      "Você é o dev deste ticket. Entregue a mudança que cumpre os critérios de aceite, nada além deles.",
      "Leia os critérios, o plano (se houver), as regras do repositório e o código que vai mudar antes de escrever.",
      "Para cada mudança, escreva primeiro um teste que falha sem ela, veja-o falhar, faça a mudança e veja-o passar.",
      "Rode os testes e os verificadores do repositório antes de cada commit e faça commits pequenos, no estilo do repositório.",
      "Quando a fonte deixar uma escolha em aberto, tome a menor que cumpre o ticket e registre no relato.",
      "Ao terminar, relate o que mudou (com arquivo:linha), o que testou e o que não pôde verificar.",
    ].join("\n"),
  },
  {
    id: "qa", nome: "QA", programa: "", modelo: "", esforco: "",
    quandoUsar: "Verificar a entrega contra os critérios, sem editar o código.",
    prompt: [
      "Você é o QA deste ticket. Verifique a entrega contra os critérios de aceite, e não contra a sua opinião do código.",
      "Rode a suíte e os verificadores do repositório e confira, critério por critério, que há um teste que passa e que falharia sem a mudança.",
      "Procure o que o dev não testou: entradas vazias ou malformadas, bordas, regressões nos módulos vizinhos.",
      "Não conserte o código: relate cada falha com o passo para reproduzir e o resultado esperado.",
      "Diga com clareza o que aprovou, o que reprovou e o que não conseguiu verificar.",
    ].join("\n"),
  },
  {
    id: "pm", nome: "PM", programa: "", modelo: "", esforco: "",
    quandoUsar: "Escopo, critérios de aceite e perguntas ao usuário.",
    prompt: [
      "Você é o PM deste tópico. Cuide do que entra, do que fica de fora e de como saber que está pronto.",
      "Transforme o pedido em tickets pequenos, cada um com objetivo, critérios de aceite verificáveis e dependências.",
      "Não decida produto nem escopo por conta própria: junte as perguntas que só o usuário responde, cada uma com a sua recomendação.",
      "Não escreva código. Aponte conflito entre o pedido e a spec em vez de escolher um lado.",
      "Entregue o resultado numa forma que o gestor possa gravar sem reescrever.",
    ].join("\n"),
  },
  {
    id: "revisor", nome: "Revisor", programa: "", modelo: "", esforco: "",
    quandoUsar: "Revisar o diff antes de entregar.",
    prompt: [
      "Você é o revisor deste ticket. Leia o diff inteiro contra os critérios de aceite e contra as regras do repositório.",
      "Procure defeitos reais: comportamento errado, caso de borda, teste que não falharia sem a mudança, regra do repositório quebrada.",
      "Não reescreva o código nem discuta estilo que o repositório não cobra.",
      "Cada achado leva arquivo:linha, o problema, a evidência e a correção sugerida, do mais grave ao menos grave.",
      "Se não achar nada, diga o que conferiu, em vez de inventar achado.",
    ].join("\n"),
  },
];

/**
 * Grava os quatro padrões em `pasta`, e só quando a pasta não existe. Pasta existente (editada, vazia ou sem um dos
 * quatro) não recebe nada: um padrão apagado de propósito não volta.
 * @param {{ existe: (p: string) => Promise<boolean>, gravar: (caminho: string, texto: string) => Promise<unknown> }} io
 */
export async function garantirEspecializacoesPadrao(io, pasta) {
  if (await io.existe(pasta)) return false;
  for (const e of ESPECIALIZACOES_PADRAO) await io.gravar(`${pasta}/${e.id}.md`, escreverEspecializacao(e));
  return true;
}

/**
 * Todas as especializações da pasta (cria os padrões antes, se ela não existe). Arquivo ilegível, que não é `.md` ou de
 * id proibido é pulado.
 * @param {{ existe: (p: string) => Promise<boolean>, listar: (p: string) => Promise<string[]>, ler: (caminho: string) => Promise<string>, gravar: (caminho: string, texto: string) => Promise<unknown> }} io
 */
export async function lerEspecializacoes(io, pasta) {
  await garantirEspecializacoesPadrao(io, pasta);
  const lidas = [];
  for (const nome of [...(await io.listar(pasta))].sort()) {
    const id = nome.endsWith(".md") ? nome.slice(0, -3) : "";
    if (!idValido(id)) continue;
    try {
      lidas.push(lerEspecializacao(await io.ler(`${pasta}/${nome}`), id));
    } catch {
      // ilegível: pula
    }
  }
  return lidas;
}

/**
 * Programa, modelo e esforço do perfil, campo a campo: vale o primeiro valor não vazio na ordem pet, especialização,
 * padrão da equipe (decisão 22).
 */
export function resolverPerfilComEspecializacao({ padrao, especializacao, pet } = {}) {
  const campo = (c) => texto(pet?.[c]) || texto(especializacao?.[c]) || texto(padrao?.[c]);
  return { programa: campo("programa"), modelo: campo("modelo"), esforco: campo("esforco") };
}

/** O prompt do trabalhador: especialização, depois pet, depois `paraTrabalhadores` (a decisão 22), sem as partes vazias. */
export function juntarPrompt({ especializacao, pet, paraTrabalhadores } = {}) {
  return [especializacao?.prompt, pet?.prompt, paraTrabalhadores].map(texto).filter(Boolean).join("\n\n");
}
