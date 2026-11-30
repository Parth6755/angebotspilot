import asyncio
import datetime as dt
import json
import logging
import re
import secrets
from collections import defaultdict
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from langgraph.types import Command

from . import agent, drawing, erp, mail, quote_pdf
from .config import ROOT, settings
from .db import Audit, ErpQuote, Inquiry, Session, now, purge, seed
from .materials import FINISHES, MATERIALS
from .samples import demo_samples

logging.basicConfig(level=logging.INFO, format='{"level":"%(levelname)s","logger":"%(name)s","msg":"%(message)s"}')
log = logging.getLogger("angebotspilot")
mcp_app = erp.erp_public.http_app(path="/")
SAMPLES = {s["id"]: s for s in demo_samples()}
graph = None
checkpoints = None
_running: set[str] = set()
_hits: dict[str, int] = defaultdict(int)
_hits_day = None


@asynccontextmanager
async def lifespan(_: FastAPI):
    global graph, checkpoints
    seed()
    async with AsyncExitStack() as stack:
        if settings.database_url:
            from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
            from psycopg.rows import dict_row
            from psycopg_pool import AsyncConnectionPool

            url = re.sub(r"^postgres(ql)?(\+psycopg)?://", "postgresql://", settings.database_url)
            pool = AsyncConnectionPool(url, min_size=0, max_size=5, open=False, check=AsyncConnectionPool.check_connection,
                                       kwargs={"autocommit": True, "prepare_threshold": None, "row_factory": dict_row})
            await stack.enter_async_context(pool)
            checkpoints = AsyncPostgresSaver(pool)
        else:
            from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

            checkpoints = await stack.enter_async_context(
                AsyncSqliteSaver.from_conn_string(str(settings.data_dir / "checkpoints.db")))
        await checkpoints.setup()
        graph = agent.build(checkpoints)
        await stack.enter_async_context(mcp_app.lifespan(mcp_app))
        yield


app = FastAPI(title="AngebotsPilot", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")
app.mount("/mcp", mcp_app)


@app.middleware("http")
async def session_and_headers(request: Request, call_next):
    sid = request.cookies.get("ap_session", "")
    fresh = not re.fullmatch(r"[A-Za-z0-9_-]{32,64}", sid)
    if fresh:
        sid = secrets.token_urlsafe(32)
    request.state.sid = sid
    resp = await call_next(request)
    if fresh and request.url.path.startswith("/api"):
        resp.set_cookie("ap_session", sid, max_age=86400 * 7, httponly=True, samesite="strict", secure=settings.secure_cookie)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    resp.headers["X-Frame-Options"] = "SAMEORIGIN"
    if not request.url.path.startswith(("/api", "/mcp")):
        resp.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
            "script-src 'self'; connect-src 'self'; font-src 'self' data:; frame-ancestors 'self'")
    return resp


def _limit(request: Request) -> None:
    """Simple per address limit. Good enough for one instance, which is how the demo runs."""
    global _hits_day
    today = dt.date.today()
    if _hits_day != today:
        _hits.clear()
        _hits_day = today
    # Cloud Run appends the real client address as the last entry
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "?")).split(",")[-1].strip()
    _hits[ip] += 1
    if _hits[ip] > settings.inquiries_per_ip_per_day:
        raise HTTPException(429, "Daily demo limit reached")


def _own(request: Request, iid: str) -> Inquiry:
    with Session() as s:
        q = s.get(Inquiry, iid)
    if not q or q.session != request.state.sid:
        raise HTTPException(404, "Inquiry not found")
    return q


def _brief(q: Inquiry) -> dict:
    r = q.result or {}
    f = r.get("fields") or {}
    return dict(id=q.id, created=q.created.isoformat() + "Z", sender=q.sender, subject=q.subject, status=q.status,
                quote_no=q.quote_no, title=(f.get("title") or {}).get("value", ""),
                total=(r.get("price") or {}).get("tiers", [{}])[-1].get("total"))


def _full(q: Inquiry) -> dict:
    with Session() as s:
        trail = [dict(at=a.at.isoformat() + "Z", actor=a.actor, action=a.action, detail=a.detail)
                 for a in s.query(Audit).filter(Audit.inquiry_id == q.id).order_by(Audit.id)]
    return dict(**_brief(q), body=q.body, filename=q.filename, has_preview=bool(q.preview), result=q.result, events=q.events,
                audit=trail)


@app.get("/api/health")
def health():
    return {"ok": True, "llm": settings.llm_enabled, "storage": "postgres" if settings.database_url else "sqlite"}


@app.get("/api/meta")
def meta():
    return dict(llm=settings.llm_enabled, model=settings.llm_model if settings.llm_enabled else "", materials=list(MATERIALS),
                finishes={k: v["en"] for k, v in FINISHES.items()}, retention_hours=settings.retention_hours,
                samples=[dict(id=s["id"], de=s["de"], en=s["en"], hint_de=s["hint_de"], hint_en=s["hint_en"],
                              subject=s["subject"], sender=s["sender"]) for s in SAMPLES.values()])


@app.get("/api/scorecard")
def scorecard():
    p = ROOT / "eval" / "scorecard.json"
    if not p.exists():
        raise HTTPException(404, "No scorecard yet")
    return json.loads(p.read_text("utf8"))


@app.get("/api/inquiries")
def list_inquiries(request: Request):
    with Session() as s:
        rows = s.query(Inquiry).filter(Inquiry.session == request.state.sid).order_by(Inquiry.created.desc()).limit(50).all()
    return [_brief(q) for q in rows]


async def _cleanup():
    for iid in await asyncio.to_thread(purge):
        await checkpoints.adelete_thread(iid)


@app.post("/api/inquiries", status_code=201)
async def create(request: Request, sample: str = Form(""), sender: str = Form(""), subject: str = Form(""),
                 body: str = Form(""), file: UploadFile | None = File(None)):
    _limit(request)
    await _cleanup()
    if sample:
        src = SAMPLES.get(sample)
        if not src:
            raise HTTPException(404, "Unknown sample")
        d = {k: src[k] for k in ("sender", "subject", "body", "filename", "file")}
    else:
        data, name = b"", ""
        if file is not None:
            data = await file.read(settings.max_upload_mb * 1_000_000 + 1)
            name = Path(file.filename or "").name[:200]
            if len(data) > settings.max_upload_mb * 1_000_000:
                raise HTTPException(413, f"File is larger than {settings.max_upload_mb} MB")
        d = dict(sender=sender[:200], subject=subject[:300], body=body[:20000], filename=name, file=data)
        if name.lower().endswith(".eml"):
            e = mail.parse_eml(data)
            d = dict(sender=e["sender"][:200], subject=e["subject"][:300], body=e["body"][:20000], filename=e["filename"][:200],
                     file=e["file"])
        elif data and not (data[:5] == b"%PDF-" or data[:3] == b"\xff\xd8\xff" or data[:8] == b"\x89PNG\r\n\x1a\n"):
            raise HTTPException(415, "Only PDF, PNG, JPG or EML files")
        if not (d["body"].strip() or d["file"]):
            raise HTTPException(422, "Email text or drawing required")
    with Session.begin() as s:
        q = Inquiry(session=request.state.sid, **d)
        s.add(q)
    agent.audit(q.id, "human", "received", sample=sample or None)
    return _brief(q)


@app.get("/api/inquiries/{iid}")
def detail(request: Request, iid: str):
    return _full(_own(request, iid))


@app.delete("/api/inquiries/{iid}", status_code=204)
async def remove(request: Request, iid: str):
    q = _own(request, iid)
    with Session.begin() as s:
        s.query(Audit).filter(Audit.inquiry_id == q.id).delete()
        s.query(ErpQuote).filter(ErpQuote.inquiry_id == q.id).delete()
        s.query(Inquiry).filter(Inquiry.id == q.id).delete()
    await checkpoints.adelete_thread(iid)
    return Response(status_code=204)


async def _stream(iid: str, payload):
    cfg = {"configurable": {"thread_id": iid}}
    events = []
    try:
        async for ev in graph.astream(payload, cfg, stream_mode="custom"):
            events.append(ev)
            yield json.dumps(ev, ensure_ascii=False) + "\n"
        snap = await graph.aget_state(cfg)
        st = dict(snap.values)
        pending = next((i.value for t in snap.tasks for i in t.interrupts), None)
        status = {"clarify": "needs_clarification", "approve": "awaiting_approval"}.get((pending or {}).get("kind"), st.get("status", "error"))
        st["question"] = (pending or {}).get("mail", "")
        with Session.begin() as s:
            q = s.get(Inquiry, iid)
            if q is None:  # deleted while running
                return
            q.status, q.result, q.quote_no = status, st, st.get("quote_no", "")
            q.events = [*(q.events or []), *[e for e in events if e.get("state") == "done"]]
        yield json.dumps({"type": "end", "status": status}) + "\n"
    except Exception:
        log.exception("run failed for %s", iid)
        with Session.begin() as s:
            if q := s.get(Inquiry, iid):
                q.status = "error"
        yield json.dumps({"type": "error", "message": "The run failed. Please start it again."}) + "\n"
    finally:
        _running.discard(iid)


def _start(iid: str, payload) -> StreamingResponse:
    if iid in _running:
        raise HTTPException(409, "Already running")
    _running.add(iid)
    return StreamingResponse(_stream(iid, payload), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/api/inquiries/{iid}/run")
async def run(request: Request, iid: str):
    q = _own(request, iid)
    if q.status not in ("new", "error"):
        raise HTTPException(409, "Inquiry was already processed")
    if iid in _running:
        raise HTTPException(409, "Already running")
    await checkpoints.adelete_thread(iid)
    with Session.begin() as s:
        s.get(Inquiry, iid).events = []
    return _start(iid, {"inquiry_id": iid, "session": q.session})


@app.post("/api/inquiries/{iid}/answer")
async def answer(request: Request, iid: str):
    q = _own(request, iid)
    data = await request.json()
    if not isinstance(data, dict):
        raise HTTPException(422, "JSON object expected")
    if q.status == "needs_clarification":
        answers = data.get("answers")
        if not isinstance(answers, dict) or not answers:
            raise HTTPException(422, "No answers given")
        try:
            data = {"answers": {k: agent.parse_answer(k, v) for k, v in answers.items()}}
        except (ValueError, TypeError) as e:
            raise HTTPException(422, str(e)) from e
    elif q.status == "awaiting_approval":
        if data.get("action") not in ("approve", "reject", "reprice"):
            raise HTTPException(422, "Unknown action")
        if data["action"] == "reprice":
            try:
                if not 0 <= float(data.get("margin")) <= 0.6:
                    raise ValueError
            except (TypeError, ValueError) as e:
                raise HTTPException(422, "Margin must be between 0 and 60 percent") from e
    else:
        raise HTTPException(409, "Nothing to answer")
    return _start(iid, Command(resume=data))


@app.get("/api/inquiries/{iid}/preview.png")
def preview(request: Request, iid: str):
    q = _own(request, iid)
    data = q.preview
    if not data and q.file:
        try:
            data = drawing.preview_png(drawing.load(q.file)[0])
        except drawing.DrawingError as e:
            raise HTTPException(404, "No preview") from e
    if not data:
        raise HTTPException(404, "No preview")
    return Response(data, media_type="image/png", headers={"Cache-Control": "private, max-age=60"})


@app.get("/api/inquiries/{iid}/quote.pdf")
def pdf(request: Request, iid: str):
    q = _own(request, iid)
    if q.status != "approved":
        raise HTTPException(409, "Quote is not approved")
    return Response(quote_pdf.build(q.result, q.sender), media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{q.quote_no}.pdf"'})


@app.get("/api/{rest:path}")
def api_404(rest: str):
    return JSONResponse({"detail": "Not found"}, 404)


@app.get("/{path:path}")
def spa(path: str):
    base = settings.static_dir.resolve()
    target = (base / path).resolve()
    if path and target.is_relative_to(base) and target.is_file():
        cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
        return FileResponse(target, headers={"Cache-Control": cache})
    if (base / "index.html").is_file():
        return FileResponse(base / "index.html", headers={"Cache-Control": "no-cache"})
    return JSONResponse({"app": "AngebotsPilot API", "docs": "/api/docs"})


__all__ = ["app", "now"]
