"""Deterministic pricing. No language model is involved in any number in this file."""
import math

from .materials import FINISHES, MATERIALS
from .models import CostLine, PriceResult, Tier

BARS = [10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200]
PLATES = [5, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60, 70, 80, 100, 120]


class PricingError(ValueError):
    pass


def _next(values: list[int], need: float) -> int:
    for v in values:
        if v >= need:
            return v
    raise PricingError(f"no stock size for {need} mm")


def tolerance_factor(grades: list[int], general: str) -> float:
    best = min(grades) if grades else 99
    f = 1.0
    if best <= 6:
        f = 1.45
    elif best == 7:
        f = 1.25
    elif best <= 9:
        f = 1.1
    return round(f * (1.06 if general == "f" else 1.0), 4)


def roughness_factor(ra: float | None) -> float:
    if ra is None or ra >= 3.2:
        return 1.0
    return 1.12 if ra >= 1.6 else 1.3


def calculate(part: dict, quantities: list[int], machine: dict, margin: float = 0.18) -> PriceResult:
    if not 0 <= margin <= 1:
        raise PricingError("margin must be between 0 and 1")
    mat = MATERIALS[part["material"]]
    dims = part["dims"]
    if part["part_type"] == "turned":
        d, length = dims["diameter"], dims["length"]
        if min(d, length) <= 0:
            raise PricingError("dimensions must be positive")
        sd, sl = _next(BARS, d + 1), length + 5
        stock_mm3 = math.pi / 4 * sd**2 * sl
        steps = dims.get("steps")
        part_mm3 = (sum(math.pi / 4 * s["d"] ** 2 * s["l"] for s in steps) if steps
                    else math.pi / 4 * d**2 * length * 0.8)
        area_dm2 = (math.pi * d * length + 2 * math.pi / 4 * d**2) / 1e4
        stock = f"Rund {sd} x {sl:g} mm"
    else:
        a, b, h = dims["length"], dims["width"], dims["height"]
        if min(a, b, h) <= 0:
            raise PricingError("dimensions must be positive")
        sh = _next(PLATES, h + 1)
        sa, sb = a + 6, b + 6
        stock_mm3 = sa * sb * sh
        part_mm3 = a * b * h * 0.92
        area_dm2 = 2 * (a * b + a * h + b * h) / 1e4
        stock = f"Platte {sa:g} x {sb:g} x {sh} mm"
    mass = stock_mm3 * mat["density"] / 1e6
    removed_cm3 = max(stock_mm3 - part_mm3, 0) / 1e3
    tf = tolerance_factor(part.get("it_grades", []), part.get("general_tolerance", "m"))
    rf = roughness_factor(part.get("ra"))
    feature_min = 0.35 * part.get("threads", 0) + 0.2 * part.get("holes", 0)
    handling = 1.2 if part["part_type"] == "turned" else 2.0
    minutes = (removed_cm3 / mat["mrr"] + feature_min) * tf * rf + handling
    setup = machine["setup_min"] + 4 * bool(part.get("threads")) + 6 * (tf > 1.2)
    rate = machine["rate_eur_h"] / 60

    tiers = []
    for q in sorted(set(quantities)):
        if q < 1:
            raise PricingError("quantity must be at least 1")
        learn = max(0.86, 1 - 0.03 * math.log10(q))
        discount = 0.0 if q < 100 else 0.04 if q < 500 else 0.07
        m_cost = mass * mat["eur_kg"] * 1.08 * (1 - discount)
        s_cost = setup * rate / q
        r_cost = minutes * learn * rate
        f_cost = 0.0
        if part.get("finish"):
            f = FINISHES[part["finish"]]
            f_cost = max(area_dm2 * f["eur_dm2"], f["lot"] / q)
        qc = (0.9 if tf > 1.2 else 0.35) + (38 / q if part.get("certificate") else 0)
        cost = m_cost + s_cost + r_cost + f_cost + qc
        unit = round(cost * (1 + margin), 2)
        lines = [
            CostLine(key="material", de="Material", en="Material", amount=round(m_cost, 2),
                     formula=f"{mass:.3f} kg × {mat['eur_kg']:.2f} €/kg × 1.08 × {1 - discount:.2f}"),
            CostLine(key="setup", de="Rüsten", en="Setup", amount=round(s_cost, 2),
                     formula=f"{setup:g} min × {machine['rate_eur_h']:g} €/h ÷ {q}"),
            CostLine(key="machining", de="Bearbeitung", en="Machining", amount=round(r_cost, 2),
                     formula=f"{minutes:.2f} min × {learn:.3f} × {machine['rate_eur_h']:g} €/h"),
        ]
        if f_cost:
            f = FINISHES[part["finish"]]
            lines.append(CostLine(key="finish", de=f"Oberfläche {part['finish']}", en=f"Finish {f['en']}",
                                  amount=round(f_cost, 2),
                                  formula=f"max({area_dm2:.2f} dm² × {f['eur_dm2']} €, {f['lot']} € ÷ {q})"))
        lines += [
            CostLine(key="quality", de="Prüfung", en="Inspection", amount=round(qc, 2),
                     formula=("0.90 €" if tf > 1.2 else "0.35 €") + (f" + 38 € ÷ {q}" if part.get("certificate") else "")),
            CostLine(key="margin", de="Marge", en="Margin", amount=0, formula=f"{margin:.0%} × {cost:.2f} €"),
        ]
        # Displayed lines always add up to the unit price: the margin line absorbs cent rounding.
        lines[-1].amount = round(unit - sum(x.amount for x in lines[:-1]), 2)
        tiers.append(Tier(quantity=q, unit_price=unit, total=round(unit * q, 2), cost_per_part=round(cost, 2),
                          lines=lines))
    hours = (setup + minutes * max(quantities)) / 60
    finish_days = FINISHES[part["finish"]]["days"] if part.get("finish") else 0
    return PriceResult(tiers=tiers, margin=margin, minutes_per_part=round(minutes, 2), setup_minutes=setup,
                       stock=stock, mass_kg=round(mass, 3), machine=machine["name"],
                       lead_time_days=5 + machine["queue_days"] + math.ceil(hours / 14) + finish_days)
