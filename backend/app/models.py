from typing import Any, Literal

from pydantic import BaseModel, Field


class Evidence(BaseModel):
    source: Literal["email", "drawing", "human", "llm"]
    text: str = ""
    box: list[float] | None = None  # x0, y0, x1, y1 normalised to the page


class FieldValue(BaseModel):
    value: Any
    confidence: float = 1.0
    evidence: list[Evidence] = Field(default_factory=list)


class Issue(BaseModel):
    code: str
    field: str
    severity: Literal["block", "warn"]
    de: str
    en: str
    options: list[str] = Field(default_factory=list)


class CostLine(BaseModel):
    key: str
    de: str
    en: str
    amount: float
    formula: str


class Tier(BaseModel):
    quantity: int
    unit_price: float
    total: float
    cost_per_part: float
    lines: list[CostLine]


class PriceResult(BaseModel):
    tiers: list[Tier]
    margin: float
    minutes_per_part: float
    setup_minutes: float
    stock: str
    mass_kg: float
    lead_time_days: int
    machine: str
