// Gravar um arquivo do mod criando a pasta quando ela falta. O `writeTextFile` do herdr recusa arquivo novo numa pasta
// que não existe; aí, e só para arquivo novo (`esperado` null), cria a pasta (`mkdir -p --`, com prazo) e tenta de novo.
// Se a recusa era outra coisa, a segunda tentativa falha igual e o erro sobe.
import { exec, writeTextFile } from "herdr";

const pastaDe = (caminho) => caminho.slice(0, caminho.lastIndexOf("/"));

/**
 * `writeTextFile(caminho, texto, esperado)`; arquivo novo numa pasta que falta cria a pasta antes da segunda tentativa.
 * @param {string} caminho @param {string} texto @param {string | null} [esperado]
 */
export async function gravarCriandoPasta(caminho, texto, esperado = null) {
  try {
    await writeTextFile(caminho, texto, esperado);
  } catch (e) {
    if (esperado !== null) throw e;
    await exec("mkdir", ["-p", "--", pastaDe(caminho)], { timeout: 5000 });
    await writeTextFile(caminho, texto, null);
  }
}

/**
 * `cp -- origem destino` (o arquivo como está, binário inclusive); se a pasta do destino falta, cria e tenta de novo.
 * Devolve o resultado do `exec` da última tentativa.
 * @param {string} origem @param {string} destino
 */
export async function copiarCriandoPasta(origem, destino) {
  const r = await exec("cp", ["--", origem, destino], { timeout: 10000 });
  if (r.code === 0) return r;
  await exec("mkdir", ["-p", "--", pastaDe(destino)], { timeout: 5000 });
  return exec("cp", ["--", origem, destino], { timeout: 10000 });
}

/** Cria a pasta (`mkdir -p`), para quem precisa dela sem gravar nada ainda (a pasta neutra do gestor, G02). */
export async function criarPasta(pasta) {
  await exec("mkdir", ["-p", "--", pasta], { timeout: 5000 });
}
