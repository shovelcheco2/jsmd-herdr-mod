# Adaptação de Agents View para o jsmd-herdr. Apache-2.0, ver licencas/agents-view-NOTICE.
import json
import os
import re
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

from discover import codex_status, snapshot_session, SAFE_ID, UUID, claude_session_path, jsonl_window, obj, text

READ_LIMIT = 524288
TEXT_LIMIT = 48000


def result(value="", kind="agent", truncated=False, error=None):
    clipped = len(value) > TEXT_LIMIT
    response = {"text": value[-TEXT_LIMIT:], "kind": kind, "truncated": truncated or clipped}
    if error:
        response["error"] = error
    return response


def contained(path, directory):
    try:
        return path.resolve().is_relative_to(directory.resolve())
    except OSError:
        return False


def clean(value):
    if not isinstance(value, str):
        return ""
    value = re.sub(r"<(system-reminder|environment_context|developer_instructions)\b[^>]*>.*?</\1>", "", value, flags=re.DOTALL | re.IGNORECASE)
    return re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", value)


def content_text(content):
    if isinstance(content, str):
        return clean(content)
    if isinstance(content, list):
        return "\n".join(clean(part.get("text")) for part in content if isinstance(part, dict) and part.get("type") in {"text", "input_text", "output_text"})
    return ""


def tool_summary(block):
    name = text(block.get("name"), 100)
    data = obj(block.get("input"))
    # Command descriptions and paths explain activity without dumping arbitrary
    # environment, authorization headers, command strings or complete prompts.
    detail = next((text(data.get(key), 220) for key in ("description", "file_path", "path") if isinstance(data.get(key), str)), "")
    return "Tool · " + name + ("\n" + detail if detail else "")


def block(label, body, kind="message"):
    return {"label": label, "text": body, "kind": kind}


LANGUAGES = {".py": "python", ".js": "javascript", ".mjs": "javascript", ".jsx": "jsx", ".ts": "typescript", ".tsx": "tsx", ".json": "json", ".jsonc": "json", ".sh": "bash", ".bash": "bash", ".zsh": "bash", ".rs": "rust", ".rb": "ruby", ".go": "go", ".sql": "sql", ".yaml": "yaml", ".yml": "yaml", ".toml": "toml", ".html": "html", ".css": "css", ".xml": "xml"}


def file_block(path, body):
    suffix = Path(path).suffix.lower()
    markdown = suffix in {".md", ".markdown", ".mdx"}
    item = block(Path(path).name, body, "markdown" if markdown else "output")
    if not markdown:
        item["language"] = LANGUAGES.get(suffix, "")
    return item


def read_body(body):
    # Claude Read's presentation gutter is not part of the file's Markdown.
    return "\n".join(re.sub(r"^\s*\d+(?:→|\t| {2,})", "", line) for line in body.splitlines())


def claude_blocks(rows):
    pieces = []
    reads = {}
    for row in rows:
        role = row.get("type")
        if role not in {"assistant", "user"}:
            continue
        content = obj(row.get("message")).get("content")
        label = "Assistant" if role == "assistant" else "Task"
        if isinstance(content, str):
            if clean(content):
                pieces.append(block(label, clean(content)))
        elif isinstance(content, list):
            for part in content:
                if not isinstance(part, dict):
                    continue
                kind = part.get("type")
                if kind == "text" and clean(part.get("text")):
                    pieces.append(block(label, clean(part["text"])))
                elif kind == "tool_use":
                    if part.get("name") == "Read" and isinstance(part.get("id"), str):
                        reads[part["id"]] = text(obj(part.get("input")).get("file_path"), 2048)
                    summary = tool_summary(part).split("\n", 1)
                    pieces.append(block(summary[0], summary[1] if len(summary) > 1 else "", "tool"))
                elif kind == "tool_result":
                    body = content_text(part.get("content"))
                    file = obj(obj(row.get("toolUseResult")).get("file"))
                    path = text(file.get("filePath"), 2048) or reads.get(part.get("tool_use_id"), "")
                    if body and path and not part.get("is_error"):
                        original = file.get("content")
                        pieces.append(file_block(path, clean(original) if isinstance(original, str) else read_body(body)))
                    elif body:
                        pieces.append(block("Tool error" if part.get("is_error") else "Tool output", body, "error" if part.get("is_error") else "output"))
    return pieces


def codex_blocks(rows):
    pieces, events = [], []
    # O Codex copia o histórico do pai antes de entregar a tarefa ao filho.
    for i, entry in enumerate(rows):
        if entry.get("type") == "inter_agent_communication_metadata":
            rows = rows[i + 1:]
            break
    for row in rows:
        payload = obj(row.get("payload"))
        kind = payload.get("type")
        if row.get("type") == "response_item":
            if kind == "message" and payload.get("role") in {"assistant", "user"}:
                body = content_text(payload.get("content"))
                if body:
                    pieces.append(block("Assistant" if payload["role"] == "assistant" else "Task", body))
            elif kind in {"function_call", "custom_tool_call"}:
                pieces.append(block("Tool · " + text(payload.get("name"), 100), "", "tool"))
            elif kind in {"function_call_output", "custom_tool_call_output"}:
                body = content_text(payload.get("output"))
                if body:
                    pieces.append(block("Tool output", body, "output"))
        elif row.get("type") == "event_msg" and kind == "agent_message":
            body = clean(payload.get("message"))
            if body:
                events.append(block("Assistant", body))
    return pieces or events


def plain_blocks(blocks):
    return "\n\n".join(item["label"] + ("\n" + item["text"] if item["text"] else "") for item in blocks)


def claude_text(rows):
    return plain_blocks(claude_blocks(rows))


def codex_text(rows):
    return plain_blocks(codex_blocks(rows))


def bounded_blocks(blocks):
    # Keep labels intact while retaining the same bounded tail as plain output.
    remaining, selected = TEXT_LIMIT, []
    for item in reversed(blocks):
        if remaining <= 0:
            break
        body = item["text"]
        selected.append({**item, "text": body[-remaining:] if body else ""})
        remaining -= len(body) + len(item["label"]) + 2
    return list(reversed(selected))


def transcript(path, directory, formatter):
    if not contained(path, directory):
        return result(error="A saída pertence a outra sessão.")
    try:
        size = path.stat().st_size
    except OSError:
        return result(error="Aguardando a primeira saída.")
    rows = jsonl_window(path, READ_LIMIT)
    blocks = claude_blocks(rows) if formatter is claude_text else codex_blocks(rows)
    response = result(plain_blocks(blocks), truncated=size > READ_LIMIT)
    if formatter is codex_text:
        response["status"] = codex_status(path)
    response["blocks"] = bounded_blocks(blocks)
    return response


def claude_output(terminal, record_id, home, temp_roots=None):
    path = claude_session_path(terminal, home)
    if not path:
        return result(error="Sessão do Claude não identificada.")
    if record_id.startswith("b"):
        if record_id not in obj(terminal.get("records")):
            return result(kind="shell", error="O agente não informa mais esta tarefa.")
        roots = temp_roots if temp_roots is not None else [Path(tempfile.gettempdir()), Path("/tmp"), Path("/private/tmp")]
        for root in roots:
            task_root = root / ("claude-" + str(os.getuid()))
            directory = task_root / path.parent.name / path.stem / "tasks"
            output = directory / (record_id + ".output")
            # Resolve root aliases (/tmp -> /private/tmp) but never a project,
            # session or task directory symlink into another session.
            expected = task_root.resolve() / path.parent.name / path.stem / "tasks"
            if not output.resolve().is_relative_to(expected):
                continue
            try:
                with output.open("rb") as stream:
                    size = output.stat().st_size
                    stream.seek(max(0, size - READ_LIMIT))
                    body = stream.read(READ_LIMIT).decode("utf-8", errors="replace")
                return result(clean(body), "shell", size > READ_LIMIT)
            except OSError:
                continue
        return result(kind="shell", error="Aguardando saída do terminal.")
    directory = path.with_suffix("") / "subagents"
    output = directory / ("agent-" + record_id + ".jsonl")
    expected = path.parent.resolve() / path.stem / "subagents"
    if not output.resolve().is_relative_to(expected):
        return result(error="A saída pertence a outra sessão.")
    return transcript(output, directory, claude_text)


def codex_output(terminal, record_id, home):
    fg = obj(terminal.get("foreground"))
    argv = fg.get("argv", []) or terminal.get("argv", [])
    sid = next((argv[i + 1] for i, arg in enumerate(argv[:-1]) if arg == "resume" and UUID.fullmatch(text(argv[i + 1]))), "")
    sid = sid or snapshot_session(terminal, home)
    if not sid or not UUID.fullmatch(record_id):
        return result(error="Sessão do Codex não identificada.")
    root = home / ".codex"
    try:
        with closing(sqlite3.connect("file:" + str(root / "state_5.sqlite") + "?mode=ro", uri=True, timeout=0.1)) as connection:
            # A cycle-safe recursive UNION proves descendant ownership, including
            # completed helpers that remain open in an output window.
            row = connection.execute("WITH RECURSIVE descendants(id) AS (SELECT child_thread_id FROM thread_spawn_edges WHERE parent_thread_id=? UNION SELECT e.child_thread_id FROM thread_spawn_edges e JOIN descendants d ON e.parent_thread_id=d.id) SELECT t.rollout_path FROM threads t JOIN descendants d ON t.id=d.id WHERE t.id=?", (sid, record_id)).fetchone()
            if not row:
                return result(error="O subagente pertence a outra sessão.")
            return transcript(Path(row[0]), root / "sessions", codex_text)
    except (sqlite3.Error, OSError, ValueError):
        return result(error="Saída do Codex indisponível.")


def details(terminal, record_id, source="", home=None, temp_roots=None):
    terminal = obj(terminal)
    home = home or Path.home()
    if not SAFE_ID.fullmatch(record_id) or "/" in text(terminal.get("address")) or terminal.get("machine"):
        return result(error="A leitura requer uma sessão local.")
    if source == "codex":
        return codex_output(terminal, record_id, home)
    return claude_output(terminal, record_id, home, temp_roots)


if __name__ == "__main__":
    try:
        value = details(json.loads(sys.argv[1]), sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "")
    except (ValueError, TypeError, IndexError):
        value = result(error="Subagente inválido.")
    print(json.dumps(value, separators=(",", ":")))
