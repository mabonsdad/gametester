"""Projects, images, play sessions and AI jobs, stored as JSON blobs.

Key layout (in ./data locally, or in the S3 data bucket on AWS):

    projects/<project_id>/project.json
    projects/<project_id>/images/<file>
    projects/<project_id>/sessions/<session_id>.json
    jobs/<job_id>.json
    shares/<token>.json                 (share links)
    scores/<token>.json                 (a share link's high scores)
    puzzlescores/<token>.json           (a share link's puzzle high scores)
    projects/<project_id>/puzzlescores.json  (a puzzle's test bench high scores)
    rooms/scores/<token>.json           (the same from online rooms, written by that service)
    trash/<project_id>-<time>/...       (deleted projects, recoverable)
"""
import base64
import json
import re
import secrets
import time
import uuid
from pathlib import PurePosixPath

from . import store as store_mod

store = store_mod.from_env()

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
IMAGE_TYPES = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif"}
EXT_TYPES = {v: k for k, v in IMAGE_TYPES.items()}


class StorageError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def check_id(value):
    if not isinstance(value, str) or not ID_RE.match(value):
        raise StorageError(f"Invalid id: {value!r}")
    return value


def now_ms():
    return int(time.time() * 1000)


def new_id(prefix=""):
    return prefix + uuid.uuid4().hex[:12]


def _get(key):
    raw = store.get(key)
    if raw is None:
        return None
    try:
        return json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None


def _put(key, data):
    store.put(key, json.dumps(data, indent=1, ensure_ascii=False).encode("utf-8"), "application/json")


# ---------------------------------------------------------------- projects

def list_projects():
    out = []
    for key in store.list("projects/"):
        parts = key.split("/")
        if len(parts) != 3 or parts[2] != "project.json":
            continue
        p = _get(key)
        if not p:
            continue
        out.append({
            "id": p.get("id", parts[1]),
            "name": p.get("name", parts[1]),
            "description": p.get("description", ""),
            "updated": p.get("updated"),
            "cardCount": len(p.get("cards", [])),
            "players": p.get("players"),
            "kind": p.get("kind") or "cards",
            "levelCount": len((p.get("puzzle") or {}).get("levels") or []),
        })
    out.sort(key=lambda p: p.get("updated") or 0, reverse=True)
    return out


def get_project(pid):
    p = _get(f"projects/{check_id(pid)}/project.json")
    if p is None:
        raise StorageError("Project not found", 404)
    return p


def save_project(project):
    pid = check_id(project.get("id") or new_id("p_"))
    project["id"] = pid
    project["updated"] = now_ms()
    _put(f"projects/{pid}/project.json", project)
    return project


def delete_project(pid):
    prefix = f"projects/{check_id(pid)}/"
    keys = store.list(prefix)
    if not keys:
        raise StorageError("Project not found", 404)
    trash = f"trash/{pid}-{int(time.time())}/"
    for key in keys:  # move aside rather than hard delete, so mistakes are recoverable
        store.put(trash + key[len(prefix):], store.get(key))
        store.delete(key)


def save_image(pid, data_url, name=""):
    check_id(pid)
    m = re.match(r"^data:(image/[a-z+]+);base64,(.*)$", data_url or "", re.S)
    if not m or m.group(1) not in IMAGE_TYPES:
        raise StorageError("Expected a PNG, JPEG, WebP or GIF data URL")
    raw = base64.b64decode(m.group(2))
    if len(raw) > 4 * 1024 * 1024:
        raise StorageError("Image too large (4MB max)")
    stem = re.sub(r"[^A-Za-z0-9_-]+", "-", PurePosixPath(name).stem)[:40].strip("-") or "img"
    fname = f"{stem}-{uuid.uuid4().hex[:8]}{IMAGE_TYPES[m.group(1)]}"
    store.put(f"projects/{pid}/images/{fname}", raw, m.group(1))
    return f"media/{pid}/{fname}"


def get_image(pid, fname):
    """Returns (bytes, content_type)."""
    check_id(pid)
    if not re.match(r"^[A-Za-z0-9_-]{1,60}\.(png|jpg|webp|gif)$", fname):
        raise StorageError("Image not found", 404)
    data = store.get(f"projects/{pid}/images/{fname}")
    if data is None:
        raise StorageError("Image not found", 404)
    return data, EXT_TYPES.get("." + fname.rsplit(".", 1)[1], "application/octet-stream")


# ---------------------------------------------------------------- sessions

def list_sessions(pid):
    out = []
    for key in store.list(f"projects/{check_id(pid)}/sessions/"):
        s = _get(key) if key.endswith(".json") else None
        if not s:
            continue
        st = s.get("state", {})
        out.append({
            "id": s.get("id", PurePosixPath(key).stem),
            "name": s.get("name", ""),
            "updated": s.get("updated"),
            "turn": st.get("turn", {}).get("number"),
            "players": [p.get("name") for p in st.get("players", [])],
            "status": st.get("status"),
            "source": s.get("source"),
            "kind": s.get("kind") or "cards",
        })
        if s.get("kind") == "puzzle" and isinstance(s.get("run"), dict):
            out[-1]["run"] = puzzle_run_summary(s["run"])
    out.sort(key=lambda s: s.get("updated") or 0, reverse=True)
    return out


def puzzle_run_summary(run):
    """A puzzle run without its pointer paths (for lists and insights)."""
    out = {k: v for k, v in run.items() if k != "levels"}
    out["levels"] = [{k: v for k, v in lv.items() if k != "path"} for lv in run.get("levels") or [] if isinstance(lv, dict)]
    return out


def get_session(pid, sid):
    s = _get(f"projects/{check_id(pid)}/sessions/{check_id(sid)}.json")
    if s is None:
        raise StorageError("Session not found", 404)
    return s


def save_session(pid, session):
    sid = check_id(session.get("id") or new_id("s_"))
    session["id"] = sid
    session["updated"] = now_ms()
    _put(f"projects/{check_id(pid)}/sessions/{sid}.json", session)
    return {"id": sid, "updated": session["updated"]}


def delete_session(pid, sid):
    store.delete(f"projects/{check_id(pid)}/sessions/{check_id(sid)}.json")


# ---------------------------------------------------------------- AI jobs
# One job per AI turn. Hosted providers (anthropic/openai) are run by a
# background worker; "bridge" jobs wait for an agent such as Claude Code to
# answer them with tools/ai_bridge.py. The browser polls until the job is
# answered.

JOB_TTL_MS = 7 * 24 * 3600 * 1000


def job_create(provider, prompt, meta=None):
    jid = new_id("ai_")
    job = {
        "id": jid,
        "provider": provider,
        "created": now_ms(),
        "status": "pending",
        "meta": meta or {},
        "prompt": prompt,
        "response": None,
        "error": None,
    }
    _put(f"jobs/{jid}.json", job)
    return job


def job_get(jid):
    job = _get(f"jobs/{check_id(jid)}.json")
    if job is None:
        raise StorageError("Job not found", 404)
    return job


def job_update(jid, **fields):
    job = job_get(jid)
    job.update(fields)
    job["updated"] = now_ms()
    _put(f"jobs/{jid}.json", job)
    return job


def job_list(status=None, provider=None):
    out = []
    cutoff = now_ms() - JOB_TTL_MS
    for key in store.list("jobs/"):
        job = _get(key)
        if not job:
            continue
        if (job.get("created") or 0) < cutoff:
            store.delete(key)  # tidy up old jobs
            continue
        if status and job.get("status") != status:
            continue
        if provider and job.get("provider") != provider:
            continue
        out.append(job)
    out.sort(key=lambda j: j.get("created") or 0)
    return out


# ---------------------------------------------------------------- share links
# A share link lets anyone with the link play one project in the player view,
# without the test bench password. It can read that project and its images,
# save its own play sessions and run a capped number of AI turns per day.

TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{16,64}$")
AI_PROVIDERS = ("random", "anthropic", "openai")


def _today():
    return time.strftime("%Y-%m-%d", time.gmtime())


def share_create(pid, label="", providers=None, daily_limit=300):
    get_project(pid)  # must exist
    providers = [p for p in (providers or ["random"]) if p in AI_PROVIDERS] or ["random"]
    token = secrets.token_urlsafe(18)
    rec = {
        "token": token,
        "projectId": pid,
        "label": str(label or "Shared game")[:80],
        "providers": providers,
        "dailyLimit": max(0, min(int(daily_limit or 0), 5000)),
        "created": now_ms(),
        "revoked": False,
        "usage": {},
        "plays": 0,
    }
    _put(f"shares/{token}.json", rec)
    return rec


def share_get(token, allow_revoked=False):
    if not isinstance(token, str) or not TOKEN_RE.match(token):
        raise StorageError("Link not found", 404)
    rec = _get(f"shares/{token}.json")
    if rec is None or (rec.get("revoked") and not allow_revoked):
        raise StorageError("This link is not valid (it may have been switched off).", 404)
    return rec


def share_list(pid):
    check_id(pid)
    out = []
    for key in store.list("shares/"):
        rec = _get(key)
        if rec and rec.get("projectId") == pid:
            out.append(rec)
    out.sort(key=lambda r: r.get("created") or 0, reverse=True)
    return out


def share_revoke(pid, token):
    rec = share_get(token, allow_revoked=True)
    if rec.get("projectId") != check_id(pid):
        raise StorageError("Link not found", 404)
    rec["revoked"] = True
    _put(f"shares/{token}.json", rec)
    return rec


def share_count_ai_turn(rec):
    """Count one AI turn against the link's daily limit (raises when over)."""
    day = _today()
    usage = {k: v for k, v in (rec.get("usage") or {}).items() if k >= time.strftime("%Y-%m-%d", time.gmtime(time.time() - 7 * 86400))}
    if usage.get(day, 0) >= rec.get("dailyLimit", 0):
        raise StorageError("This link has used today's AI turns. Choose quick bots, or try again tomorrow.", 429)
    usage[day] = usage.get(day, 0) + 1
    rec["usage"] = usage
    _put(f"shares/{rec['token']}.json", rec)


def share_count_play(rec):
    rec["plays"] = int(rec.get("plays") or 0) + 1
    _put(f"shares/{rec['token']}.json", rec)


# ---------------------------------------------------------------- high scores (per share link)
# Each person's final score in games played through the link, best first
# (static/js/highscores.js makes the entries; online rooms add theirs too).
MAX_SCORES = 100


def scores_get(token):
    share_get(token)
    entries = []
    for key in (f"scores/{token}.json", f"rooms/scores/{token}.json"):
        entries += (_get(key) or {}).get("entries", [])
    seen = set()
    out = []
    for e in sorted(entries, key=lambda e: (-(e.get("score") or 0), e.get("when") or 0)):
        if e.get("id") not in seen:
            seen.add(e.get("id"))
            out.append(e)
    return {"entries": out[:MAX_SCORES]}


def _clean_score(e, sid):
    if not isinstance(e, dict):
        return None
    eid = e.get("id")
    if not isinstance(eid, str) or not eid.startswith(f"{sid}:") or len(eid) > 100:
        return None
    try:
        score = float(e.get("score"))
        place = int(e.get("place"))
        of = int(e.get("of"))
        when = int(e.get("when") or now_ms())
    except (TypeError, ValueError):
        return None
    if not (-1e6 < score < 1e6) or not (1 <= place <= of <= 12):
        return None
    text = lambda k, n: str(e.get(k) or "")[:n]
    return {
        "id": eid,
        "name": text("name", 24) or "Player",
        "score": int(score) if score == int(score) else score,
        "place": place,
        "of": of,
        "won": bool(e.get("won")),
        "spirit": text("spirit", 40),
        "vs": text("vs", 40),
        "via": "room" if e.get("via") == "room" else "solo",
        "when": min(when, now_ms()),
    }


def scores_add(token, sid, entries):
    """Record a finished game's entries (each game once). Returns True if written."""
    clean = [c for c in (_clean_score(e, sid) for e in (entries or [])[:12]) if c]
    if not clean:
        return False
    key = f"scores/{token}.json"
    data = _get(key) or {}
    have = {e.get("id") for e in data.get("entries", [])}
    new = [c for c in clean if c["id"] not in have]
    if not new:
        return False
    merged = data.get("entries", []) + new
    merged.sort(key=lambda e: (-e.get("score", 0), e.get("when", 0)))
    _put(key, {"entries": merged[:MAX_SCORES]})
    return True


# ---------------------------------------------------------------- puzzle high scores
# One entry per finished puzzle run (static/js/puzzle/scores.js makes them):
# { id, name, score, level, ms, reach: { "<milestone>": ms }, end, when,
#   stars (1-5, the game's rating; older entries have none) }.
# Three tables are shown from them (highest score, highest level, quickest to
# each milestone), so the best PUZZLE_KEEP of each are kept. Like the card
# game scores they are not checked against the game.
PUZZLE_KEEP = 100


def puzzle_scores_key(token=None, pid=None):
    if token is not None:
        share_get(token)
        return f"puzzlescores/{token}.json"
    return f"projects/{check_id(pid)}/puzzlescores.json"


def puzzle_scores_get(key):
    return {"entries": (_get(key) or {}).get("entries", [])}


def _clean_puzzle_score(e, sid):
    if not isinstance(e, dict) or e.get("id") != sid:
        return None
    try:
        score = int(e.get("score"))
        level = int(e.get("level") or 0)
        ms = int(e.get("ms") or 0)
        when = int(e.get("when") or now_ms())
    except (TypeError, ValueError):
        return None
    if not (0 <= score < 10**9) or not (0 <= level <= 10000) or not (0 <= ms < 10**9):
        return None
    reach = {}
    for k, v in list((e.get("reach") or {}).items())[:12]:
        if re.fullmatch(r"\d{1,9}", str(k)) and isinstance(v, (int, float)) and 0 <= v < 10**9:
            reach[str(k)] = int(v)
    out = {
        "id": sid,
        "name": str(e.get("name") or "")[:24] or "Player",
        "score": score,
        "level": level,
        "ms": ms,
        "reach": reach,
        "end": str(e.get("end") or "")[:20],
        "when": min(when, now_ms()),
    }
    stars = e.get("stars")
    if isinstance(stars, int) and not isinstance(stars, bool) and 1 <= stars <= 5:
        out["stars"] = stars
    return out


def puzzle_keep(entries, keep=PUZZLE_KEEP):
    """The entries any table can show: the best `keep` by score, by level and per milestone."""
    seen, rows = set(), []
    for e in entries:
        if e.get("id") not in seen:
            seen.add(e.get("id"))
            rows.append(e)
    kept = {}
    by_score = sorted(rows, key=lambda e: (-e.get("score", 0), e.get("when", 0)))
    by_level = sorted(rows, key=lambda e: (-e.get("level", 0), -e.get("score", 0), e.get("when", 0)))
    for e in by_score[:keep] + by_level[:keep]:
        kept[e["id"]] = e
    marks = {m for e in rows for m in (e.get("reach") or {})}
    for m in marks:
        fast = sorted((e for e in rows if m in (e.get("reach") or {})), key=lambda e: (e["reach"][m], e.get("when", 0)))
        for e in fast[:keep]:
            kept[e["id"]] = e
    return sorted(kept.values(), key=lambda e: (-e.get("score", 0), e.get("when", 0)))


def puzzle_scores_add(key, sid, entries):
    """Record a finished run's entry (each run once). Returns True if written."""
    clean = [c for c in (_clean_puzzle_score(e, sid) for e in (entries or [])[:1]) if c]
    if not clean:
        return False
    data = _get(key) or {}
    have = {e.get("id") for e in data.get("entries", [])}
    if clean[0]["id"] in have:
        return False
    _put(key, {"entries": puzzle_keep(data.get("entries", []) + clean)})
    return True
