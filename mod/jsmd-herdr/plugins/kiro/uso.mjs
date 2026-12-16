#!/usr/bin/env node
// O uso do Kiro (plugin `kiro`): `kiro-cli acp`, `initialize` e `_kiro/account/getUsage` (JSON-RPC pelo stdin,
// 0 tokens), e para o kiro logo depois. Uma linha: {"result": …}, {"ausente": "kiro-cli"} ou {"erro": …}. Roda pelo
// `sh` limpo do núcleo (`lib/contas/comando.js`). `JSMD_HERDR_KIRO` troca o binário (testes).
//
//   node uso.mjs <ms>
//
// Porte de `leitorDoKiro` de `daemon/src/provedores.ts` (`main`). Só Node, sem dependência.
import { spawn } from "node:child_process";

function kiro(esperaMs) {
  const bin = process.env.JSMD_HERDR_KIRO || "kiro-cli";
  let acabou = false;
  let p;
  const fim = (o) => {
    if (acabou) return;
    acabou = true;
    process.stdout.write(JSON.stringify(o) + "\n", () => {
      try {
        process.kill(-p.pid, "SIGTERM");
      } catch {
        try {
          p.kill("SIGTERM");
        } catch {
          // já saiu
        }
      }
      process.exit(0);
    });
  };
  try {
    p = spawn(bin, ["acp"], { stdio: ["pipe", "pipe", "pipe"], detached: true });
  } catch {
    return fim({ ausente: "kiro-cli" });
  }
  // O tempo limite do grupo fica com o `timeout` do sh; este é o do kiro, para responder antes dele.
  const relogio = setTimeout(() => fim({ erro: `o kiro-cli não respondeu em ${Math.round(esperaMs / 1000)} s` }), esperaMs);
  relogio.unref();
  p.once("error", (e) => fim(e?.code === "ENOENT" ? { ausente: "kiro-cli" } : { erro: `kiro-cli: ${e?.message ?? e}` }));
  // 127: um embrulho (ou o `sh` de um script) que não achou o programa; é "não encontrado", como os outros provedores
  // (`lib/contas/comando.js`). 126: achou, mas não pôde rodar (permissão): erro próprio, que a pessoa resolve.
  p.once("close", (codigo) => fim(codigo === 127 ? { ausente: "kiro-cli" }
    : codigo === 126 ? { erro: "não pôde rodar o kiro-cli (126: sem permissão de execução?)" }
      : { erro: motivo() ? `o kiro-cli saiu (${codigo}): ${motivo()}` : `o kiro-cli saiu (${codigo}) sem responder` }));
  p.stdin.on("error", () => {});
  // O stderr só serve para dizer por que ele saiu: guarda o começo e mostra a primeira linha não vazia.
  let err = "";
  const motivo = () => err.split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 100) ?? "";
  p.stderr.on("data", (b) => {
    if (err.length < 2000) err += b.toString("utf8");
  });
  let buf = "";
  p.stdout.on("data", (b) => {
    buf += b.toString("utf8");
    for (;;) {
      const i = buf.indexOf("\n");
      if (i < 0) break;
      const linha = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!linha) continue;
      let msg;
      try {
        msg = JSON.parse(linha);
      } catch {
        continue;
      }
      if (msg?.id === 1 && !msg.error) {
        p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "_kiro/account/getUsage", params: {} }) + "\n");
      } else if (msg?.id === 1) {
        return fim({ erro: `kiro-cli: ${msg.error?.message ?? "initialize recusado"}` });
      } else if (msg?.id === 2) {
        return fim(msg.result ? { result: msg.result } : { erro: `kiro-cli: ${msg.error?.message ?? "sem resultado"}` });
      }
    }
  });
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: 1, clientCapabilities: {} } }) + "\n");
}

kiro(Math.max(1000, Number(process.argv[2]) || 15_000));
