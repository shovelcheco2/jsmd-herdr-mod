import json
import sqlite3
import sys
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "mod/jsmd-herdr/subagentes"))

from details import details
from discover import discover


class Sessoes(unittest.TestCase):
    def setUp(self):
        pasta = TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.home = Path(pasta.name)
        self.pai = str(uuid4())
        self.filho = str(uuid4())

    def test_codex_reaberto_no_mesmo_terminal(self):
        raiz = self.home / ".codex"
        sessoes = raiz / "sessions"
        sessoes.mkdir(parents=True)
        anterior = raiz / "shell_snapshots"
        anterior.mkdir()
        (anterior / f"{uuid4()}.1.sh").write_text('declare -x HC_TERMINAL_ID="t1"\n')
        indice = {"thread_name": "Exemplo", "id": self.pai}
        (raiz / "session_index.jsonl").write_text(json.dumps(indice) + "\n")
        terminal = {"address": "t1", "title": "⠋ Exemplo | projeto", "status": {"app": "codex"}}
        saida = sessoes / "filho.jsonl"
        with closing(sqlite3.connect(raiz / "state_5.sqlite")) as banco:
            banco.executescript("""
                CREATE TABLE threads(id, model, reasoning_effort, agent_path, agent_nickname, rollout_path);
                CREATE TABLE thread_spawn_edges(parent_thread_id, child_thread_id, status);
            """)
            for sid, caminho in [(self.pai, sessoes / "pai.jsonl"), (self.filho, saida)]:
                banco.execute("INSERT INTO threads VALUES (?, 'modelo', 'low', '/teste', '', ?)", (sid, str(caminho)))
            banco.execute("INSERT INTO thread_spawn_edges VALUES (?, ?, 'open')", (self.pai, self.filho))
            banco.commit()
        eventos = [
            {"type": "event_msg", "payload": {"type": "task_started"}},
            {"type": "response_item", "payload": {"type": "message", "role": "user", "content": "histórico do pai"}},
            {"type": "inter_agent_communication_metadata"},
            {"type": "response_item", "payload": {"type": "message", "role": "assistant", "content": "resultado"}},
        ]
        saida.write_text("".join(json.dumps(e) + "\n" for e in eventos))
        filhos = discover([terminal], self.home)["t1"]["children"]
        self.assertEqual([f["id"] for f in filhos], [self.filho])
        leitura = details(terminal, self.filho, "codex", self.home)
        self.assertIn("resultado", leitura["text"])
        self.assertNotIn("histórico do pai", leitura["text"])
        self.assertIn("error", details(terminal, str(uuid4()), "codex", self.home))
        with saida.open("a") as arquivo:
            arquivo.write('{"type":"event_msg","payload":{"type":"task_complete"}}\n')
        self.assertFalse(discover([terminal], self.home)["t1"]["children"])
        self.assertEqual(details(terminal, self.filho, "codex", self.home)["status"], "done")

    def test_claude_le_apenas_saidas_da_sessao_local(self):
        pasta = self.home / ".claude/projects/-exemplo"
        filhos = pasta / self.pai / "subagents"
        filhos.mkdir(parents=True)
        (pasta / f"{self.pai}.jsonl").touch()
        terminal = {"address": "t1", "cwd": "/exemplo", "argv": ["claude", "--resume", self.pai],
                    "records": {"a1": {"state": "working", "title": "Leitura"}}}
        saida = filhos / "agent-a1.jsonl"
        saida.write_text('{"type":"assistant","message":{"content":"pronto"}}\n')
        self.assertIn("pronto", details(terminal, "a1", "claude", self.home)["text"])
        self.assertIn("error", details(terminal, "../a1", "claude", self.home))
        saida.unlink()
        saida.symlink_to(pasta / f"{self.pai}.jsonl")
        self.assertIn("error", details(terminal, "a1", "claude", self.home))
        terminal["address"] = "remoto/t1"
        self.assertEqual(discover([terminal], self.home), {})
        self.assertIn("error", details(terminal, "a1", "claude", self.home))


if __name__ == "__main__":
    unittest.main()
