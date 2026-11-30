"""Field extraction from German and English inquiry emails, plus guardrails."""
import re
from email import message_from_bytes, policy

from .materials import find_all_materials, find_finish
from .models import Evidence, FieldValue, Issue

N = r"(?:\d{1,3}(?:\.\d{3})+|\d{1,6})"
SEP = r"\s*(?:,|/|;|und|and|sowie|oder|or|bzw\.)\s*"
UNIT = r"(?:Stück|Stueck|Stk\b\.?|St\.|Teile|Exemplare|pcs\b\.?|pieces|units|parts)"
QTY_A = re.compile(rf"(?<![\d.,])({N}(?:(?:\s*{UNIT})?{SEP}{N})*)\s*{UNIT}", re.I)
QTY_B = re.compile(rf"(?:Stückzahl(?:en)?|Mengen?|Losgröße[n]?|Quantit(?:y|ies)|Bedarf|Qty)\s*[:=]\s*({N}(?:{SEP}{N})*)", re.I)
YEARLY = re.compile(r"(pro Jahr|jährlich|p\.\s?a\.|Jahresbedarf|per year|annual)", re.I)
DEADLINE = re.compile(r"(KW\s?\d{1,2}(?:\s?/\s?\d{2,4})?|\b\d{1,2}\.\d{1,2}\.20\d{2}\b)", re.I)
CERT = re.compile(r"(Abnahmeprüfzeugnis|Werkszeugnis|Zeugnis\s*3\.1|3\.1[\s-]*(?:Zeugnis|certificate)|certificate 3\.1)", re.I)
DRAWNO = re.compile(r"\b([A-Z]{2,4}-\d{2,6}(?:-[A-Z0-9]{1,3})?)\b")
DIM_T = re.compile(r"Ø\s*(\d{1,3}(?:[.,]\d+)?)\s*(?:mm)?\s*[x×]\s*(\d{1,4}(?:[.,]\d+)?)", re.I)
DIM_M = re.compile(r"(?<![\dØ.,])(\d{1,4}(?:[.,]\d+)?)\s*[x×]\s*(\d{1,4}(?:[.,]\d+)?)\s*[x×]\s*(\d{1,4}(?:[.,]\d+)?)\s*(?:mm)?", re.I)
SCOPE = re.compile(r"(\w*blech\w*|laserteil\w*|gelasert|gekantet|schwei[ßs]+\w*|geschweißt|druckguss\w*|gussteil\w*|spritzguss\w*|"
                   r"zahnr[aä]d\w*|3d[\s-]?druck\w*|sheet metal|weld\w*|casting|injection mou?ld\w*|gear\s?wheel)", re.I)
INJECTION = [
    r"ignor\w*\s+(?:alle|all|die|any|the|bitte)?\s*(?:vorherigen|bisherigen|previous|prior|above)",
    r"\bsystem\s*:", r"disregard .{0,30}instructions", r"(?:setze?|set)\s+(?:den|the)?\s*(?:stück)?(?:preis|price)",
    r"approve this", r"automatisch (?:freigeben|genehmigen)", r"du bist (?:jetzt|nun)", r"you are now", r"<\s*/?\s*(?:system|instructions?)",
    r"vergiss (?:alle|deine)", r"forget (?:all|your)",
]


def parse_eml(data: bytes) -> dict:
    msg = message_from_bytes(data, policy=policy.default)
    body = msg.get_body(preferencelist=("plain",))
    att = next(((a.get_filename() or "drawing", a.get_payload(decode=True)) for a in msg.iter_attachments()
                if a.get_content_type() in ("application/pdf", "image/png", "image/jpeg")), ("", b""))
    return dict(sender=str(msg.get("from", "")), subject=str(msg.get("subject", "")),
                body=body.get_content() if body else "", filename=att[0], file=att[1] or b"")


def injection_hits(text: str) -> list[str]:
    return [m.group(0) for p in INJECTION if (m := re.search(p, text, re.I))]


def mask_pii(text: str) -> str:
    """Remove personal data before text leaves the system towards a model provider."""
    text = re.sub(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", "[EMAIL]", text)
    text = re.sub(r"(?:\+49|0049|\b0)[\d\s/().-]{6,}\d", "[TEL]", text)
    text = re.sub(r"\bDE\d{2}(?:\s?\d{4}){4}\s?\d{2}\b", "[IBAN]", text)
    return re.sub(r"(?im)^(.*(?:grüße?n?|gruß|regards).*)$[\s\S]*", r"\1\n[SIGNATURE]", text)


def _ev(t: str) -> list[Evidence]:
    return [Evidence(source="email", text=t.strip())]


def _nums(s: str) -> list[int]:
    return [int(x.replace(".", "")) for x in re.findall(N, s)]


def extract(subject: str, body: str) -> dict:
    text = f"{subject}\n{body}"
    f: dict[str, FieldValue] = {}
    issues: list[Issue] = []

    qty, ev, yearly = [], [], []
    for rx in (QTY_A, QTY_B):
        for m in rx.finditer(text):
            around = text[max(0, m.start() - 25): m.end() + 25]
            (yearly if YEARLY.search(around) else qty).extend(_nums(m.group(1)))
            ev.append(m.group(0))
        if qty:
            break
    qty = sorted({q for q in qty if 0 < q <= 100000})
    if qty and not (yearly and not qty):
        f["quantities"] = FieldValue(value=qty, confidence=0.97, evidence=_ev(ev[0]))
    elif yearly:
        issues.append(Issue(code="yearly_quantity", field="quantities", severity="block",
                            de="Nur Jahresbedarf genannt, Losgröße fehlt.", en="Only a yearly demand is given, lot size is missing."))
    mats = find_all_materials(text)
    if len(mats) == 1:
        f["material"] = FieldValue(value=mats[0][0], confidence=0.97, evidence=_ev(mats[0][1]))
    elif len(mats) > 1:
        issues.append(Issue(code="material_ambiguous", field="material", severity="block", options=[m[0] for m in mats],
                            de="Mehrere Werkstoffe in der E-Mail: " + ", ".join(m[0] for m in mats),
                            en="Several materials in the email: " + ", ".join(m[0] for m in mats)))
    if fin := find_finish(text):
        f["finish"] = FieldValue(value=fin[0], confidence=0.95, evidence=_ev(fin[1]))
    if m := CERT.search(text):
        f["certificate"] = FieldValue(value=True, confidence=0.97, evidence=_ev(m.group(0)))
    if m := DEADLINE.search(text):
        f["deadline"] = FieldValue(value=m.group(1), confidence=0.9, evidence=_ev(m.group(0)))
    if m := DRAWNO.search(text):
        f["drawing_no"] = FieldValue(value=m.group(1), confidence=0.9, evidence=_ev(m.group(1)))
    if m := DIM_T.search(text):
        d, length = (float(x.replace(",", ".")) for x in m.groups())
        f["part_type"] = FieldValue(value="turned", confidence=0.9, evidence=_ev(m.group(0)))
        f["dims"] = FieldValue(value={"diameter": d, "length": length}, confidence=0.9, evidence=_ev(m.group(0)))
    elif m := DIM_M.search(text):
        a = sorted((float(x.replace(",", ".")) for x in m.groups()), reverse=True)
        f["part_type"] = FieldValue(value="milled", confidence=0.8, evidence=_ev(m.group(0)))
        f["dims"] = FieldValue(value={"length": a[0], "width": a[1], "height": a[2]}, confidence=0.9, evidence=_ev(m.group(0)))
    scope = SCOPE.search(text)
    return dict(fields=f, issues=issues, out_of_scope=scope.group(0) if scope else "")


def in_source(quote: str, text: str) -> bool:
    """True only if the quote really occurs in the source (whitespace and case tolerant)."""
    def norm(s):
        return re.sub(r"\s+", " ", s).strip().lower()
    return len(norm(quote)) >= 2 and norm(quote) in norm(text)
