"""Mini ERP behind MCP. The agent only talks to the ERP through these tools, so a real ERP
(ERPNext, Odoo, SAP) is connected by replacing this one file.

`erp` is the full server used in process by the agent. `erp_public` has read tools only
and is mounted at /mcp."""
import datetime as dt
import math
import secrets

from fastmcp import Client, FastMCP

from .db import Customer, ErpQuote, Machine, Session
from .materials import MATERIALS

erp = FastMCP("angebotspilot-erp")
erp_public = FastMCP("angebotspilot-erp-readonly")


def _read(fn):
    erp.tool(fn)
    erp_public.tool(fn)
    return fn


@_read
def find_customer(email: str) -> dict:
    """Find a customer by email domain. Unknown senders get standard conditions."""
    domain = email.rsplit("@", 1)[-1].strip(" >").lower()
    with Session() as s:
        c = s.query(Customer).filter(Customer.domain == domain).first()
        if not c:
            return {"known": False, "name": "", "margin": 0.22, "terms": "14 Tage netto"}
        return {"known": True, "id": c.id, "name": c.name, "city": c.city, "margin": c.margin, "terms": c.terms}


@_read
def get_material(name: str) -> dict:
    """Material master record with example price."""
    m = MATERIALS.get(name)
    if not m:
        return {"found": False}
    return {"found": True, "name": name, **{k: v for k, v in m.items() if k != "aliases"}}


@_read
def find_machine(part_type: str, dims: dict) -> dict:
    """Cheapest machine that can hold the part."""
    with Session() as s:
        rows = s.query(Machine).filter(Machine.kind == part_type).order_by(Machine.rate_eur_h).all()
        for m in rows:
            if all(dims.get(k, 0) <= v for k, v in m.limits.items()):
                return {"found": True, "id": m.id, "name": m.name, "rate_eur_h": m.rate_eur_h,
                        "setup_min": m.setup_min, "queue_days": m.queue_days}
        return {"found": False, "limits": rows[-1].limits if rows else {}}


def _distance(a: dict, b: dict) -> float:
    if a["part_type"] != b["part_type"]:
        return 9.0
    d = 0.0
    for k in ("diameter", "length", "width", "height"):
        if k in a["dims"] and k in b["dims"]:
            d += abs(math.log(max(a["dims"][k], 0.1) / max(b["dims"][k], 0.1)))
    if a["material"] != b["material"]:
        ma, mb = MATERIALS[a["material"]], MATERIALS[b["material"]]
        d += 0.25 + 0.3 * abs(math.log(ma["mrr"] / mb["mrr"]))
    return (d + 0.08 * abs(a.get("threads", 0) - b.get("threads", 0))
            + 0.05 * abs(a.get("holes", 0) - b.get("holes", 0)))


@_read
def similar_quotes(part: dict, limit: int = 3) -> list[dict]:
    """Nearest historical quotes by geometry and material."""
    with Session() as s:
        rows = s.query(ErpQuote).filter(ErpQuote.session == "seed").all()
    scored = sorted(((_distance(part, r.part), r) for r in rows), key=lambda t: t[0])
    return [{"number": r.number, "title": r.title, "material": r.part["material"], "dims": r.part["dims"],
             "quantity": r.quantity, "unit_price": r.unit_price, "outcome": r.outcome,
             "similarity": round(math.exp(-d), 2)} for d, r in scored[: max(1, min(limit, 5))] if d < 4]


@erp.tool
def create_quote(session: str, inquiry_id: str, customer: str, title: str, part: dict, quantity: int,
                 unit_price: float) -> dict:
    """Write an approved quote. Idempotent per inquiry so a retried run never books twice."""
    with Session.begin() as s:
        old = s.query(ErpQuote).filter(ErpQuote.inquiry_id == inquiry_id).first()
        if old:
            return {"number": old.number, "created": False}
        number = f"AN-{dt.date.today().year}-{secrets.token_hex(3).upper()}"
        s.add(ErpQuote(number=number, session=session, inquiry_id=inquiry_id, customer=customer, title=title,
                       part=part, quantity=quantity, unit_price=unit_price))
    return {"number": number, "created": True}


async def call(tool: str, **args):
    async with Client(erp) as c:
        r = await c.call_tool(tool, args)
        sc = r.structured_content
        if isinstance(sc, dict) and set(sc) == {"result"}:
            return sc["result"]
        return sc
