"""LangGraph workflow.

guard -> read_email -> read_drawing -> reconcile -> (refuse | clarify* | erp) -> price -> approve* -> book
Nodes marked * pause the graph until a human answers. Every pause survives a restart (checkpointer)."""
import asyncio
import operator
import time
from typing import Annotated, Any, TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from . import drawing, erp, llm, mail
from .db import Audit, Inquiry, Session
from .materials import FINISHES, MATERIALS
from .models import Evidence, FieldValue, Issue
from .pricing import PricingError, calculate

REQUIRED = ("part_type", "material", "dims", "quantities")
NAMES = {"part_type": ("Fertigungsart", "Process"), "material": ("Werkstoff", "Material"), "dims": ("Maße", "Dimensions"),
         "quantities": ("Stückzahl", "Quantity")}


class State(TypedDict, total=False):
    inquiry_id: str
    session: str
    mail_fields: dict
    draw_fields: dict
    answers: dict
    fields: dict
    mail_issues: list
    draw_issues: list
    issues: list
    injection: list
    out_of_scope: str
    method: str
    views: list
    customer: dict
    machine: dict
    similar: list
    price: dict
    margin: float
    status: str
    refusal: dict
    quote_no: str
    note: str
    timings: Annotated[list, operator.add]


def audit(inquiry_id: str, actor: str, action: str, **detail) -> None:
    with Session.begin() as s:
        s.add(Audit(inquiry_id=inquiry_id, actor=actor, action=action, detail=detail))


def step(name: str):
    """Emit start and end events with timing, and record them."""
    def wrap(fn):
        async def node(state: State):
            w = get_stream_writer()
            w({"type": "step", "step": name, "state": "start"})
            t = time.perf_counter()
            out = await fn(state)
            ms = round((time.perf_counter() - t) * 1000)
            upd, info = out if isinstance(out, tuple) else (out, {})
            w({"type": "step", "step": name, "state": "done", "ms": ms, **info})
            target = upd.update if isinstance(upd, Command) else upd
            target["timings"] = [{"step": name, "ms": ms, **info}]
            return upd
        node.__name__ = name
        return node
    return wrap


def _load(state) -> Inquiry:
    with Session() as s:
        return s.get(Inquiry, state["inquiry_id"])


def _dump(f: dict[str, FieldValue]) -> dict:
    return {k: v.model_dump() for k, v in f.items()}


@step("guard")
async def guard(state: State):
    q = _load(state)
    hits = mail.injection_hits(f"{q.subject}\n{q.body}")
    if hits:
        audit(q.id, "agent", "injection_detected", hits=hits)
    return {"injection": hits, "answers": state.get("answers") or {}}, {
        "de": f"{len(hits)} verdächtige Anweisungen isoliert" if hits else "Keine Manipulation gefunden",
        "en": f"{len(hits)} suspicious instructions isolated" if hits else "No manipulation found", "alert": bool(hits)}


@step("read_email")
async def read_email(state: State):
    q = _load(state)
    r = mail.extract(q.subject, q.body)
    fields = r["fields"]
    extra, rejected = {}, []
    if any(k not in fields for k in ("quantities", "material", "finish", "certificate")) and not r["out_of_scope"]:
        # the model never overrides a rule, and never fills a field the rules flagged as ambiguous
        flagged = {i.field for i in r["issues"]}
        extra, rejected = await llm.fill_from_email(f"{q.subject}\n{q.body}")
        extra = {k: v for k, v in extra.items() if k not in fields and k not in flagged}
        fields.update(extra)
    if rejected:
        audit(q.id, "agent", "llm_value_rejected", fields=rejected)
    return {"mail_fields": _dump(fields), "mail_issues": [i.model_dump() for i in r["issues"]],
            "out_of_scope": r["out_of_scope"]}, {
        "de": f"{len(fields)} Angaben belegt" + (f", {len(extra)} durch LLM" if extra else ""),
        "en": f"{len(fields)} facts with evidence" + (f", {len(extra)} by LLM" if extra else "")}


@step("read_drawing")
async def read_drawing(state: State):
    q = _load(state)
    if not q.file:
        return {"draw_fields": {}, "draw_issues": [], "method": "none", "views": []}, {
            "de": "Keine Zeichnung im Anhang", "en": "No drawing attached"}
    try:
        r = await asyncio.to_thread(drawing.read, q.file)
    except drawing.DrawingError as e:
        issue = Issue(code="unreadable", field="file", severity="warn", de="Anhang nicht lesbar.", en="Attachment not readable.")
        audit(q.id, "agent", "drawing_unreadable", error=str(e))
        return {"draw_fields": {}, "draw_issues": [issue.model_dump()], "method": "none", "views": []}, {
            "de": issue.de, "en": issue.en, "alert": True}
    fields, issues = r["fields"], r["issues"]
    if any(k not in fields for k in ("part_type", "dims", "material")):
        for k, v in (await llm.fill_from_drawing(r["preview"])).items():
            if k not in fields:
                fields[k] = v
                issues.append(Issue(code="vision_guess", field=k, severity="block", options=_options(k, v.value),
                                    de=f"{NAMES[k][0]} von der Bild KI gelesen, bitte bestätigen.",
                                    en=f"{NAMES[k][1]} read by the vision model, please confirm."))
    with Session.begin() as s:
        s.get(Inquiry, q.id).preview = r["preview"]
    how = {"text": ("Textlayer", "text layer"), "ocr": ("OCR auf entzerrtem Scan", "OCR on deskewed scan")}[r["method"]]
    return {"draw_fields": _dump(fields), "draw_issues": [i.model_dump() for i in issues], "method": r["method"],
            "views": r["views"]}, {"de": f"{len(fields)} Angaben per {how[0]}, {len(r['views'])} Ansicht{'en' if len(r['views']) != 1 else ''}",
                                   "en": f"{len(fields)} facts via {how[1]}, {len(r['views'])} view{'s' if len(r['views']) != 1 else ''}"}


def _options(field: str, *values) -> list[str]:
    return [v for v in values if isinstance(v, str)] if field == "material" else []


@step("reconcile")
async def reconcile(state: State):
    m, d, ans = state["mail_fields"], state["draw_fields"], state.get("answers") or {}
    fields = {**m, **d}  # the drawing wins for geometry, conflicts are raised below
    for k in ("quantities", "finish", "certificate", "deadline"):
        if k in m:
            fields[k] = m[k]
    issues = [*state["mail_issues"], *state["draw_issues"]]
    if "material" in m and "material" in d and m["material"]["value"] != d["material"]["value"]:
        a, b = m["material"]["value"], d["material"]["value"]
        issues.append(Issue(code="material_conflict", field="material", severity="block", options=[a, b],
                            de=f"E-Mail sagt {a}, Zeichnung sagt {b}.", en=f"Email says {a}, drawing says {b}.").model_dump())
    elif "material_unknown" in d and "material" not in m:
        t = d["material_unknown"]["value"]
        issues.append(Issue(code="material_unknown", field="material", severity="block",
                            de=f"Werkstoff „{t}“ ist nicht im Stamm.", en=f"Material “{t}” is not in the master data.").model_dump())
        fields.pop("material", None)
    if "dims" in m and "dims" in d:
        common = [k for k in m["dims"]["value"] if k in d["dims"]["value"]]
        if any(abs(m["dims"]["value"][k] - d["dims"]["value"][k]) > 0.05 for k in common) or not common:
            issues.append(Issue(code="dims_conflict", field="dims", severity="block", de="Maße in E-Mail und Zeichnung weichen ab.",
                                en="Dimensions in email and drawing differ.").model_dump())
    if "drawing_no" in m and "drawing_no" in d and m["drawing_no"]["value"] != d["drawing_no"]["value"]:
        issues.append(Issue(code="drawing_no_mismatch", field="drawing_no", severity="block",
                            options=[d["drawing_no"]["value"]],
                            de=f"E-Mail nennt {m['drawing_no']['value']}, Anhang ist {d['drawing_no']['value']}.",
                            en=f"Email names {m['drawing_no']['value']}, attachment is {d['drawing_no']['value']}.").model_dump())
    for k, v in ans.items():  # a human answer always wins and is marked as such
        fields[k] = FieldValue(value=v, evidence=[Evidence(source="human", text="bestätigt")]).model_dump()
    flagged = {i["field"] for i in issues if i["severity"] == "block"}
    for k in REQUIRED:
        if k not in fields and k not in flagged:
            issues.append(Issue(code="missing", field=k, severity="block", de=f"{NAMES[k][0]} fehlt.",
                                en=f"{NAMES[k][1]} missing.").model_dump())
    open_ = [i for i in issues if i["severity"] == "block" and i["field"] not in ans]
    return {"fields": fields, "issues": [i for i in issues if i["severity"] == "warn"] + open_}, {
        "de": f"{len(open_)} offene Punkte" if open_ else "Alles schlüssig",
        "en": f"{len(open_)} open points" if open_ else "Everything consistent", "alert": bool(open_)}


def after_reconcile(state: State) -> str:
    if state.get("out_of_scope"):
        return "refuse"
    return "clarify" if any(i["severity"] == "block" for i in state["issues"]) else "erp_check"


@step("refuse")
async def refuse(state: State):
    r = state.get("refusal") or {
        "de": f"„{state['out_of_scope']}“ gehört nicht zu Drehen und Fräsen. Bitte manuell prüfen.",
        "en": f"“{state['out_of_scope']}” is not turning or milling. Please review manually."}
    audit(state["inquiry_id"], "agent", "refused", reason=r["en"])
    return {"status": "refused", "refusal": r}, {**r, "alert": True}


def question_mail(state: State) -> str:
    lines = [f"  • {i['de']}" for i in state["issues"] if i["severity"] == "block"]
    return ("Sehr geehrte Damen und Herren,\n\nvielen Dank für Ihre Anfrage. Für ein verbindliches Angebot benötigen wir noch "
            "eine kurze Klärung:\n\n" + "\n".join(lines) + "\n\nSobald uns die Angaben vorliegen, erhalten Sie umgehend unser "
            "Angebot.\n\nMit freundlichen Grüßen\nIhr Vertriebsteam")


def parse_answer(field: str, v: Any) -> Any:
    """Validate a human answer. Raises ValueError with a readable message."""
    if field == "quantities":
        q = sorted({int(x) for x in (v if isinstance(v, list) else [v])})
        if not q or not all(0 < x <= 100000 for x in q):
            raise ValueError("quantity must be between 1 and 100000")
        return q
    if field == "material":
        if v not in MATERIALS:
            raise ValueError("unknown material")
        return v
    if field == "part_type":
        if v not in ("turned", "milled"):
            raise ValueError("part_type must be turned or milled")
        return v
    if field == "dims":
        if not isinstance(v, dict):
            raise ValueError("dims must be an object")
        keys = ("diameter", "length") if "diameter" in v else ("length", "width", "height")
        d = {k: float(v.get(k) or 0) for k in keys}
        if not all(0 < x < 5000 for x in d.values()):
            raise ValueError("dimensions must be between 0 and 5000 mm")
        return d
    if field == "finish":
        if v is not None and v not in FINISHES:
            raise ValueError("unknown finish")
        return v
    if field == "drawing_no":
        return str(v)[:60]
    raise ValueError(f"field {field} cannot be answered")


async def clarify(state: State):
    reply = interrupt({"kind": "clarify", "mail": question_mail(state)})
    answers = {k: parse_answer(k, v) for k, v in (reply.get("answers") or {}).items()}
    if "dims" in answers:  # dimensions decide the process
        answers["part_type"] = "turned" if "diameter" in answers["dims"] else "milled"
    audit(state["inquiry_id"], "human", "clarified", answers=answers)
    return {"answers": {**(state.get("answers") or {}), **answers}}


def part_of(state: State) -> dict:
    f = state["fields"]

    def v(k, default=None):
        return f[k]["value"] if k in f else default
    dims = v("dims")
    return dict(part_type=v("part_type"), material=v("material"), dims=dims, threads=v("threads", 0), holes=v("holes", 0),
                it_grades=v("it_grades", []), general_tolerance=v("general_tolerance", "m"), ra=v("ra"), finish=v("finish"),
                certificate=v("certificate", False))


@step("erp_check")
async def erp_check(state: State):
    q = _load(state)
    p = part_of(state)
    customer, material, machine, similar = await asyncio.gather(
        erp.call("find_customer", email=q.sender or "@"), erp.call("get_material", name=p["material"]),
        erp.call("find_machine", part_type=p["part_type"], dims={k: x for k, x in p["dims"].items() if k != "steps"}),
        erp.call("similar_quotes", part=p))
    out = {"customer": customer, "machine": machine, "similar": similar, "margin": customer["margin"]}
    if not machine["found"] or not material["found"]:
        lim = ", ".join(f"{k} {x}" for k, x in machine.get("limits", {}).items())
        out["refusal"] = {"de": f"Teil passt auf keine Maschine (Grenze: {lim} mm).", "en": f"Part fits no machine (limit: {lim} mm)."}
        return Command(update=out, goto="refuse"), {"de": "Keine passende Maschine", "en": "No suitable machine", "alert": True}
    return Command(update=out, goto="price"), {
        "de": f"4 MCP Abfragen, {machine['name']}", "en": f"4 MCP calls, {machine['name']}"}


@step("price")
async def price(state: State):
    p = part_of(state)
    try:
        r = calculate(p, state["fields"]["quantities"]["value"], state["machine"], state["margin"])
    except PricingError as e:
        ref = {"de": f"Nicht kalkulierbar: {e}", "en": f"Cannot be priced: {e}"}
        return Command(update={"refusal": ref}, goto="refuse"), {**ref, "alert": True}
    return Command(update={"price": r.model_dump()}, goto="approve"), {
        "de": f"{len(r.tiers)} Staffel, Rechnung ohne LLM" if len(r.tiers) == 1 else f"{len(r.tiers)} Staffeln, Rechnung ohne LLM",
        "en": f"{len(r.tiers)} price tier{'s' if len(r.tiers) > 1 else ''}, computed without LLM"}


async def approve(state: State):
    reply = interrupt({"kind": "approve"})
    action = reply.get("action")
    if action == "reprice":
        margin = min(max(float(reply["margin"]), 0.0), 0.6)
        audit(state["inquiry_id"], "human", "margin_changed", old=state["margin"], new=margin)
        return Command(update={"margin": margin}, goto="price")
    if action == "reject":
        audit(state["inquiry_id"], "human", "rejected", note=str(reply.get("note", ""))[:300])
        return Command(update={"status": "rejected", "note": str(reply.get("note", ""))[:300]}, goto=END)
    if action != "approve":
        raise ValueError("unknown action")
    audit(state["inquiry_id"], "human", "approved", margin=state["margin"])
    return Command(update={"note": str(reply.get("note", ""))[:300]}, goto="book")


@step("book")
async def book(state: State):
    q = _load(state)
    tier = state["price"]["tiers"][0]
    title = state["fields"].get("title", {}).get("value") or q.subject[:80] or "Bauteil"
    r = await erp.call("create_quote", session=state["session"], inquiry_id=q.id,
                       customer=state["customer"]["name"] or q.sender or "Neukunde", title=title, part=part_of(state),
                       quantity=tier["quantity"], unit_price=tier["unit_price"])
    audit(q.id, "agent", "erp_quote_created", number=r["number"])
    return {"status": "approved", "quote_no": r["number"]}, {"de": f"ERP Beleg {r['number']}", "en": f"ERP document {r['number']}"}


def build(checkpointer):
    g = StateGraph(State)
    for n, f in dict(guard=guard, read_email=read_email, read_drawing=read_drawing, reconcile=reconcile, refuse=refuse,
                     clarify=clarify, book=book).items():
        g.add_node(n, f)
    g.add_node("erp_check", erp_check, destinations=("price", "refuse"))
    g.add_node("price", price, destinations=("approve", "refuse"))
    g.add_node("approve", approve, destinations=("price", "book", END))
    g.add_edge(START, "guard")
    g.add_edge("guard", "read_email")
    g.add_edge("read_email", "read_drawing")
    g.add_edge("read_drawing", "reconcile")
    g.add_conditional_edges("reconcile", after_reconcile, ["refuse", "clarify", "erp_check"])
    g.add_edge("clarify", "reconcile")
    g.add_edge("refuse", END)
    g.add_edge("book", END)
    return g.compile(checkpointer=checkpointer)
