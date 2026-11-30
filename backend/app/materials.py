"""Material master data. Prices are example values for the demo, not market quotes."""
import re

MATERIALS: dict[str, dict] = {
    "C45": dict(no="1.0503", density=7.85, eur_kg=1.65, mrr=42, aliases=["c45", "c45e", "1.0503", "1.1191"]),
    "S235JR": dict(no="1.0038", density=7.85, eur_kg=1.35, mrr=45, aliases=["s235jr", "s235", "1.0038", "st37"]),
    "42CrMo4": dict(no="1.7225", density=7.85, eur_kg=2.45, mrr=32, aliases=["42crmo4", "1.7225"]),
    "X5CrNi18-10": dict(no="1.4301", density=7.9, eur_kg=4.9, mrr=20,
                        aliases=["x5crni18-10", "x5crni1810", "1.4301", "v2a"]),
    "X2CrNiMo17-12-2": dict(no="1.4404", density=8.0, eur_kg=6.8, mrr=18,
                            aliases=["x2crnimo17-12-2", "1.4404", "v4a"]),
    "EN AW-6060": dict(no="3.3206", density=2.7, eur_kg=5.4, mrr=130,
                       aliases=["enaw-6060", "enaw6060", "aw-6060", "3.3206", "almgsi"]),
    "EN AW-7075": dict(no="3.4365", density=2.81, eur_kg=9.2, mrr=110,
                       aliases=["enaw-7075", "enaw7075", "aw-7075", "3.4365"]),
    "CuZn39Pb3": dict(no="2.0401", density=8.47, eur_kg=9.6, mrr=115, aliases=["cuzn39pb3", "2.0401", "ms58"]),
    "POM-C": dict(no="POM", density=1.41, eur_kg=7.9, mrr=160, aliases=["pom-c", "pomc", "pom"]),
}
_ALIASES = sorted(((a, k) for k, m in MATERIALS.items() for a in m["aliases"]), key=lambda t: -len(t[0]))


def find_all_materials(text: str) -> list[tuple[str, str]]:
    """Every (canonical name, matched text) in reading order, one entry per material."""
    hits: dict[str, tuple[int, str]] = {}
    for alias, name in _ALIASES:
        # spaces are optional in the source: "EN AW 6060", "X5 CrNi 18-10"
        pattern = r"[\s]*".join(re.escape(c) if c != "-" else r"[-\s]?" for c in alias)
        m = re.search(rf"(?<![A-Za-z0-9.]){pattern}(?![0-9])(?![A-Za-z]{{2}})", text, re.I)
        if m and (name not in hits or m.start() < hits[name][0]):
            hits[name] = (m.start(), m.group(0))
    return [(n, t) for n, (_, t) in sorted(hits.items(), key=lambda kv: kv[1][0])]


def find_material(text: str) -> tuple[str, str] | None:
    found = find_all_materials(text)
    return found[0] if found else None


# Surface treatment: surcharge per dm2 and minimum lot charge (example values)
FINISHES: dict[str, dict] = {
    "eloxiert": dict(en="anodised", words=["eloxier", "anodis", "anodiz"], eur_dm2=0.85, lot=65, days=5),
    "verzinkt": dict(en="zinc plated", words=["verzink", "zinc"], eur_dm2=0.42, lot=55, days=5),
    "brüniert": dict(en="black oxidised", words=["brünier", "bruenier", "black oxid"], eur_dm2=0.3, lot=45, days=3),
    "gehärtet": dict(en="hardened", words=["gehärtet", "härten", "hardened"], eur_dm2=0.7, lot=95, days=6),
    "vernickelt": dict(en="nickel plated", words=["vernickel", "nickel plat"], eur_dm2=1.1, lot=85, days=6),
}
_NEG = r"(?:kein\w*|ohne|nicht|no|without|not)\s+(?:\w+\s+)?$"


def find_finish(text: str) -> tuple[str, str] | None:
    low = text.lower()
    for name, f in FINISHES.items():
        for w in f["words"]:
            m = re.search(rf"\w*{w}\w*", low)
            if m and not re.search(_NEG, low[: m.start()]):
                return name, text[m.start():m.end()]
    return None
