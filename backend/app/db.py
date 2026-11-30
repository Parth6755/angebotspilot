import datetime as dt
import uuid

from sqlalchemy import JSON, DateTime, Float, Integer, LargeBinary, String, Text, create_engine, delete
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from .config import settings


def _url() -> str:
    u = settings.database_url
    if not u:
        return f"sqlite:///{settings.data_dir / 'angebotspilot.db'}"
    return u.replace("postgresql://", "postgresql+psycopg://", 1).replace("postgres://", "postgresql+psycopg://", 1)


engine = create_engine(_url(), pool_pre_ping=True,
                       connect_args={"prepare_threshold": None} if settings.database_url else {"check_same_thread": False})
Session = sessionmaker(engine, expire_on_commit=False)


def now() -> dt.datetime:
    return dt.datetime.now(dt.UTC).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class Inquiry(Base):
    __tablename__ = "inquiries"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session: Mapped[str] = mapped_column(String(64), index=True)
    created: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    sender: Mapped[str] = mapped_column(String(200), default="")
    subject: Mapped[str] = mapped_column(String(300), default="")
    body: Mapped[str] = mapped_column(Text, default="")
    filename: Mapped[str] = mapped_column(String(200), default="")
    file: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    preview: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="new")
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    events: Mapped[list] = mapped_column(JSON, default=list)
    quote_no: Mapped[str] = mapped_column(String(30), default="")


class Audit(Base):
    __tablename__ = "audit"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    inquiry_id: Mapped[str] = mapped_column(String(36), index=True)
    at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    actor: Mapped[str] = mapped_column(String(30))
    action: Mapped[str] = mapped_column(String(60))
    detail: Mapped[dict] = mapped_column(JSON, default=dict)


class Customer(Base):
    __tablename__ = "customers"
    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    domain: Mapped[str] = mapped_column(String(120), index=True)
    city: Mapped[str] = mapped_column(String(80))
    margin: Mapped[float] = mapped_column(Float)
    terms: Mapped[str] = mapped_column(String(80))


class Machine(Base):
    __tablename__ = "machines"
    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(20))
    rate_eur_h: Mapped[float] = mapped_column(Float)
    setup_min: Mapped[float] = mapped_column(Float)
    queue_days: Mapped[int] = mapped_column(Integer)
    limits: Mapped[dict] = mapped_column(JSON)


class ErpQuote(Base):
    __tablename__ = "erp_quotes"
    number: Mapped[str] = mapped_column(String(30), primary_key=True)
    session: Mapped[str] = mapped_column(String(64), default="seed", index=True)
    inquiry_id: Mapped[str | None] = mapped_column(String(36), nullable=True, unique=True)
    created: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    customer: Mapped[str] = mapped_column(String(120))
    title: Mapped[str] = mapped_column(String(160))
    part: Mapped[dict] = mapped_column(JSON)
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price: Mapped[float] = mapped_column(Float)
    outcome: Mapped[str] = mapped_column(String(20), default="open")


CUSTOMERS = [
    ("K1001", "Frankenpumpen GmbH", "frankenpumpen.example", "Nürnberg", 0.17, "30 Tage netto"),
    ("K1002", "Altmühl Fördertechnik KG", "altmuehl-foerder.example", "Ansbach", 0.2, "14 Tage 2 % Skonto"),
    ("K1003", "Regnitz Medizintechnik GmbH", "regnitz-med.example", "Erlangen", 0.24, "30 Tage netto"),
    ("K1004", "Jura Antriebe AG", "jura-antriebe.example", "Neumarkt", 0.16, "30 Tage netto"),
]
MACHINES = [
    ("M01", "Drehzentrum DZ 65", "turned", 72, 45, 4, {"diameter": 65, "length": 400}),
    ("M02", "Drehmaschine DM 200", "turned", 84, 60, 7, {"diameter": 198, "length": 900}),
    ("M03", "Fräszentrum FZ 600", "milled", 78, 50, 5, {"length": 600, "width": 400, "height": 110}),
]
HISTORY = [
    ("Antriebswelle", "turned", "C45", dict(diameter=40, length=180), 100, 2, 0, [7], "won", 0),
    ("Antriebswelle", "turned", "42CrMo4", dict(diameter=45, length=210), 250, 2, 0, [6], "won", 3),
    ("Lagerbolzen", "turned", "42CrMo4", dict(diameter=25, length=80), 500, 0, 0, [7], "lost", 3),
    ("Distanzhülse", "turned", "X5CrNi18-10", dict(diameter=30, length=45), 1000, 0, 1, [], "won", 0),
    ("Ventilspindel", "turned", "X2CrNiMo17-12-2", dict(diameter=20, length=140), 200, 1, 0, [7], "won", 2),
    ("Führungsbuchse", "turned", "CuZn39Pb3", dict(diameter=50, length=60), 150, 0, 1, [7], "open", 1),
    ("Umlenkrolle", "turned", "POM-C", dict(diameter=60, length=40), 300, 0, 1, [], "won", 1),
    ("Grundplatte", "milled", "EN AW-6060", dict(length=160, width=90, height=20), 50, 4, 4, [], "won", 1),
    ("Adapterplatte", "milled", "S235JR", dict(length=120, width=80, height=15), 80, 2, 4, [], "lost", 0),
    ("Halteplatte", "milled", "EN AW-7075", dict(length=200, width=120, height=25), 30, 6, 4, [7], "won", 2),
    ("Lagerbock", "milled", "C45", dict(length=140, width=70, height=50), 60, 4, 2, [7], "won", 3),
    ("Deckelplatte", "milled", "X5CrNi18-10", dict(length=100, width=100, height=10), 120, 0, 6, [], "open", 2),
]


def seed() -> None:
    from .pricing import calculate

    Base.metadata.create_all(engine)
    with Session.begin() as s:
        if s.query(Customer).first():
            return
        for c in CUSTOMERS:
            s.add(Customer(id=c[0], name=c[1], domain=c[2], city=c[3], margin=c[4], terms=c[5]))
        ms = {}
        for m in MACHINES:
            row = dict(id=m[0], name=m[1], kind=m[2], rate_eur_h=m[3], setup_min=m[4], queue_days=m[5], limits=m[6])
            ms[m[0]] = row
            s.add(Machine(**row))
        for i, (title, kind, mat, dims, q, thr, holes, it, outcome, cust) in enumerate(HISTORY, 1):
            part = dict(part_type=kind, material=mat, dims=dims, threads=thr, holes=holes, it_grades=it,
                        general_tolerance="m", ra=3.2, finish=None)
            p = calculate(part, [q], ms["M03" if kind == "milled" else "M01"], CUSTOMERS[cust][4])
            s.add(ErpQuote(number=f"AN-2026-{i:04d}", customer=CUSTOMERS[cust][1], title=title, part=part, quantity=q,
                           unit_price=p.tiers[0].unit_price, outcome=outcome,
                           created=now() - dt.timedelta(days=11 * i + 9)))


def purge() -> list[str]:
    """Delete visitor data older than the retention window. Returns the deleted inquiry ids."""
    limit = now() - dt.timedelta(hours=settings.retention_hours)
    with Session.begin() as s:
        old = [i for (i,) in s.query(Inquiry.id).filter(Inquiry.created < limit)]
        if old:
            s.execute(delete(Audit).where(Audit.inquiry_id.in_(old)))
            s.execute(delete(Inquiry).where(Inquiry.id.in_(old)))
        s.execute(delete(ErpQuote).where(ErpQuote.session != "seed", ErpQuote.created < limit))
    return old
