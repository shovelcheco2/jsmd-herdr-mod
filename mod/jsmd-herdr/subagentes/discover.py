# Adaptação de Agents View para o jsmd-herdr. Apache-2.0, ver licencas/agents-view-NOTICE.
import json
import re
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

UUID = re.compile(r"^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$")
SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
EFFORTS = {"none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"}


def obj(value):
    return value if isinstance(value, dict) else {}


def text(value, limit=256):
    return value[:limit] if isinstance(value, str) else ""


def read_json(path):
    try:
        if path.stat().st_size > 262144:
            return {}
        return obj(json.loads(path.read_text()))
    except (OSError, ValueError):
        return {}


def jsonl_window(path, limit=1048576, head=False):
    try:
        with path.open("rb") as stream:
            size = path.stat().st_size
            start = 0 if head else max(0, size - limit)
            stream.seek(start)
            if start:
                stream.readline()
            data = stream.read(limit)
        result = []
        for line in data.splitlines():
            try:
                item = json.loads(line)
                if isinstance(item, dict):
                    result.append(item)
            except (ValueError, UnicodeDecodeError):
                continue
        return result
    except OSError:
        return []


def metadata(rows):
    result = {}
    for row in rows:
        message = obj(row.get("message"))
        if row.get("type") == "assistant":
            model = text(message.get("model"))
            if model and model != "<synthetic>":
                result["model"] = model
            effort = row.get("perTurnEffort") or row.get("effort")
            if isinstance(effort, str) and effort in EFFORTS:
                result["effort"] = effort
        if row.get("type") == "turn_context":
            payload = obj(row.get("payload"))
            if text(payload.get("model")):
                result["model"] = payload["model"]
            effort = payload.get("effort") or payload.get("reasoning_effort")
            if isinstance(effort, str) and effort in EFFORTS:
                result["effort"] = effort
    return result


def flag(argv, name):
    for i, arg in enumerate(argv):
        if arg == name and i + 1 < len(argv):
            return text(argv[i + 1])
        if isinstance(arg, str) and arg.startswith(name + "="):
            return arg[len(name) + 1:]
    return ""


def argv_metadata(argv):
    result = {}
    model = flag(argv, "--model") or flag(argv, "-m")
    effort = flag(argv, "--effort")
    if model:
        result["model"] = model
    if effort in EFFORTS:
        result["effort"] = effort
    return result


def transcript_metadata(path):
    rows = jsonl_window(path)
    result = metadata(rows)
    if "model" not in result:
        result = {**metadata(jsonl_window(path, head=True)), **result}
    return result


def session_path(profile, sid, cwds):
    for cwd in cwds:
        if not isinstance(cwd, str) or not cwd:
            continue
        slug = re.sub(r"[^A-Za-z0-9]", "-", cwd)
        path = profile / "projects" / slug / (sid + ".jsonl")
        if path.is_file():
            return path
    # Session may have changed cwd or used Claude's long-path hash suffix.
    return next((profile / "projects").glob("*/" + sid + ".jsonl"), None)


def claude_session_path(terminal, home):
    fg = obj(terminal.get("foreground"))
    argv = terminal.get("argv", []) + fg.get("argv", [])
    profiles = [home / ".claude"]
    profiles.extend(p for p in home.glob(".claude-*") if p.is_dir())
    for arg in argv:
        if isinstance(arg, str) and arg.startswith("CLAUDE_CONFIG_DIR="):
            profiles.insert(0, Path(arg.split("=", 1)[1]).expanduser())
    pid = fg.get("pid")
    session = {}
    profile = None
    if isinstance(pid, int) and pid > 0:
        for root in dict.fromkeys(profiles):
            candidate = read_json(root / "sessions" / (str(pid) + ".json"))
            if candidate.get("pid") == pid and UUID.fullmatch(text(candidate.get("sessionId"))):
                profile, session = root, candidate
                break
    # Explicit resume is usable before the PID session file has appeared.
    if not session:
        sid = flag(argv, "--resume")
        if UUID.fullmatch(sid):
            for root in dict.fromkeys(profiles):
                path = session_path(root, sid, [fg.get("cwd"), terminal.get("cwd")])
                if path:
                    profile, session = root, {"sessionId": sid}
                    break
    if profile:
        return session_path(profile, session["sessionId"], [session.get("cwd"), fg.get("cwd"), terminal.get("cwd")])
    return None


def claude(terminal, home):
    fg = obj(terminal.get("foreground"))
    argv = terminal.get("argv", []) + fg.get("argv", [])
    result = {**argv_metadata(argv), "children": []}
    path = claude_session_path(terminal, home)
    if path:
        result.update(transcript_metadata(path))
    records = obj(terminal.get("records"))
    for rid, record in records.items():
        record = obj(record)
        if not SAFE_ID.fullmatch(rid) or not record:
            continue
        state = record.get("state")
        if state not in {"working", "blocked", "error", "idle", "done"}:
            continue
        is_shell = rid.startswith("b")
        child = {"id": rid, "title": text(record.get("title"), 512) or rid,
                 "status": "blocked" if state == "error" else state,
                 "kind": "shell" if is_shell else "agent"}
        if path and not is_shell:
            directory = path.with_suffix("") / "subagents"
            meta = read_json(directory / ("agent-" + rid + ".meta.json"))
            if text(meta.get("description")):
                child["title"] = text(meta["description"], 512)
            if text(meta.get("model")):
                child["model"] = meta["model"]
            if isinstance(meta.get("effort"), str) and meta["effort"] in EFFORTS:
                child["effort"] = meta["effort"]
            parent = text(meta.get("parentAgentId"))
            if SAFE_ID.fullmatch(parent) and parent != rid:
                child["parentId"] = parent
            child.update(transcript_metadata(directory / ("agent-" + rid + ".jsonl")))
        result["children"].append(child)
    return result


def codex_status(path):
    status = None
    for row in jsonl_window(path, 262144):
        payload = obj(row.get("payload"))
        if row.get("type") != "event_msg":
            continue
        kind = payload.get("type")
        if kind == "task_started":
            status = "working"
        elif kind in {"task_complete", "turn_aborted"}:
            status = "done"
    return status


def snapshot_session(terminal, home):
    address = terminal.get("address", "")
    if not re.fullmatch(r"t[a-z0-9]+", address):
        return ""
    # Uma nova conversa no mesmo terminal pode perder HC_TERMINAL_ID.
    title = text(terminal.get("title")).rsplit(" | ", 1)[0].strip()
    title = re.sub(r"^[\u2800-\u28ff]\s*", "", title)
    if title:
        try:
            with (home / ".codex" / "session_index.jsonl").open("rb") as index:
                index.seek(max(0, index.seek(0, 2) - 524288))
                matches = set()
                for line in index:
                    try:
                        entry = obj(json.loads(line))
                    except ValueError:
                        continue
                    if entry.get("thread_name") == title and UUID.fullmatch(text(entry.get("id"))):
                        matches.add(entry["id"])
                if len(matches) == 1:
                    return matches.pop()
        except OSError:
            pass
    target = f'declare -x HC_TERMINAL_ID="{address}"'.encode()
    directory = home / ".codex" / "shell_snapshots"
    for path in sorted(directory.glob("*.sh"), key=lambda f: f.name.partition(".")[2], reverse=True)[:128]:
        sid = path.name.split(".")[0]
        if not UUID.fullmatch(sid) or path.is_symlink():
            continue
        try:
            with path.open("rb") as stream:
                if target in stream.read(262144).splitlines():
                    return sid
        except OSError:
            continue
    return ""


def codex(terminal, home):
    fg = obj(terminal.get("foreground"))
    argv = fg.get("argv", []) or terminal.get("argv", [])
    result = {**argv_metadata(argv), "children": []}
    sid = ""
    for i, arg in enumerate(argv):
        if arg == "resume" and i + 1 < len(argv) and UUID.fullmatch(text(argv[i + 1])):
            sid = argv[i + 1]
            break
    sid = sid or snapshot_session(terminal, home)
    if not sid:
        return result
    root = home / ".codex"
    try:
        connection = sqlite3.connect("file:" + str(root / "state_5.sqlite") + "?mode=ro", uri=True, timeout=0.1)
        connection.row_factory = sqlite3.Row
        with closing(connection):
            row = connection.execute("SELECT model,reasoning_effort,rollout_path FROM threads WHERE id=?", (sid,)).fetchone()
            if not row:
                return result
            if row["model"]:
                result["model"] = row["model"]
            if row["reasoning_effort"] in EFFORTS:
                result["effort"] = row["reasoning_effort"]
            root_path = Path(row["rollout_path"])
            if root_path.resolve().is_relative_to(root.resolve()):
                result.update(transcript_metadata(root_path))
            # Only open spawn edges, recursively. Completed turns are excluded:
            # an old open edge alone is not evidence that a helper is running.
            queue, visited = [sid], {sid}
            while queue:
                parent = queue.pop(0)
                rows = connection.execute("SELECT t.id,t.model,t.reasoning_effort,t.agent_path,t.agent_nickname,t.rollout_path FROM thread_spawn_edges e JOIN threads t ON t.id=e.child_thread_id WHERE e.parent_thread_id=? AND e.status='open'", (parent,)).fetchall()
                for row in rows:
                    cid = row["id"]
                    if cid in visited:
                        continue
                    visited.add(cid)
                    queue.append(cid)
                    path = Path(row["rollout_path"])
                    # Only session files under this Codex home are eligible.
                    if not path.resolve().is_relative_to(root.resolve()):
                        continue
                    status = codex_status(path)
                    if status != "working":
                        continue
                    name = text(row["agent_path"]).rsplit("/", 1)[-1] or text(row["agent_nickname"]) or cid
                    child = {"id": cid, "title": name.replace("_", " "), "status": status, "kind": "agent", "source": "codex"}
                    if parent != sid:
                        child["parentId"] = parent
                    if row["model"]:
                        child["model"] = row["model"]
                    if row["reasoning_effort"] in EFFORTS:
                        child["effort"] = row["reasoning_effort"]
                    child.update(transcript_metadata(path))
                    result["children"].append(child)
    except (OSError, sqlite3.Error, ValueError):
        pass
    return result


def discover(terminals, home=None):
    home = home or Path.home()
    result = {}
    for terminal in terminals if isinstance(terminals, list) else []:
        terminal = obj(terminal)
        address = text(terminal.get("address"))
        # Never inspect local files for a remote terminal's coincidental PID.
        if not address or "/" in address or terminal.get("machine"):
            continue
        fg = obj(terminal.get("foreground"))
        terminal["argv"] = terminal.get("argv") if isinstance(terminal.get("argv"), list) else []
        fg["argv"] = fg.get("argv") if isinstance(fg.get("argv"), list) else []
        args = terminal["argv"] + fg["argv"]
        app = text(obj(terminal.get("status")).get("app"))
        if app == "codex" or any(Path(a).name == "codex" for a in args if isinstance(a, str)):
            result[address] = codex(terminal, home)
        elif app in {"claude-code", "claude"} or terminal.get("records") or any(Path(a).name == "claude" for a in args if isinstance(a, str)):
            result[address] = claude(terminal, home)
    return result


if __name__ == "__main__":
    try:
        raw = sys.argv[1] if len(sys.argv) > 1 else sys.stdin.read(2097152)
        print(json.dumps(discover(json.loads(raw)), separators=(",", ":")))
    except (ValueError, TypeError):
        print("{}")
