import datetime as dt
import io
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

INK, ACCENT, GREY = colors.HexColor("#181818"), colors.HexColor("#C8501E"), colors.HexColor("#6B6B6B")
BASE = ParagraphStyle("b", fontName="Helvetica", fontSize=10, leading=14, textColor=INK)
SMALL = ParagraphStyle("s", parent=BASE, fontSize=8, leading=11, textColor=GREY)
H = ParagraphStyle("h", parent=BASE, fontName="Helvetica-Bold", fontSize=17, leading=22, spaceAfter=4)


def eur(v: float) -> str:
    return f"{v:,.2f} €".replace(",", "_").replace(".", ",").replace("_", ".")


def dims_text(d: dict) -> str:
    if "diameter" in d:
        return f"Ø{d['diameter']:g} x {d['length']:g} mm".replace(".", ",")
    return f"{d['length']:g} x {d['width']:g} x {d['height']:g} mm".replace(".", ",")


def build(state: dict, sender: str) -> bytes:
    f, p, c = state["fields"], state["price"], state["customer"]

    def val(k, default="–"):
        return escape(str(f[k]["value"])) if k in f and f[k]["value"] else default
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=22 * mm, rightMargin=22 * mm, topMargin=18 * mm, bottomMargin=18 * mm,
                            title=f"Angebot {state['quote_no']}", author="AngebotsPilot Demo")
    today = dt.date.today()
    to = escape(c.get("name") or sender or "Interessent")
    story = [
        Table([[Paragraph("<b>Musterwerkstatt Präzision GmbH</b><br/>Demo Betrieb, kein reales Unternehmen", BASE),
                Paragraph(f"Angebot <b>{state['quote_no']}</b><br/>{today:%d.%m.%Y}", BASE)]], colWidths=[110 * mm, 56 * mm]),
        Spacer(1, 12 * mm), Paragraph(to + (f"<br/>{escape(c['city'])}" if c.get("city") else ""), BASE), Spacer(1, 10 * mm),
        Paragraph(f"Angebot: {val('title', 'Bauteil')}", H),
        Paragraph("Sehr geehrte Damen und Herren,<br/><br/>vielen Dank für Ihre Anfrage. Gerne bieten wir Ihnen an:", BASE),
        Spacer(1, 5 * mm),
    ]
    rows = [["Zeichnung", val("drawing_no")], ["Werkstoff", val("material")], ["Abmessung", dims_text(f["dims"]["value"])],
            ["Allgemeintoleranz", f"ISO 2768 {val('general_tolerance', 'm')}"], ["Oberfläche", val("finish", "unbehandelt")],
            ["Zeugnis 3.1", "enthalten" if f.get("certificate") else "nicht enthalten"]]
    t = Table([[Paragraph(a, SMALL), Paragraph(b, BASE)] for a, b in rows], colWidths=[40 * mm, 126 * mm])
    t.setStyle(TableStyle([("LINEBELOW", (0, 0), (-1, -1), 0.3, colors.HexColor("#DDDDDD")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    story += [t, Spacer(1, 7 * mm)]
    data = [["Menge", "Einzelpreis", "Gesamt netto"]] + [[f"{x['quantity']} Stück", eur(x["unit_price"]), eur(x["total"])]
                                                        for x in p["tiers"]]
    t = Table(data, colWidths=[56 * mm, 55 * mm, 55 * mm])
    t.setStyle(TableStyle([("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 10), ("FONT", (0, 1), (-1, -1), "Helvetica", 10),
                           ("BACKGROUND", (0, 0), (-1, 0), INK), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                           ("ALIGN", (1, 0), (-1, -1), "RIGHT"), ("LINEBELOW", (0, 1), (-1, -1), 0.3, colors.HexColor("#DDDDDD")),
                           ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    story += [t, Spacer(1, 7 * mm),
              Paragraph(f"Lieferzeit: ca. {p['lead_time_days']} Arbeitstage nach Auftragseingang<br/>"
                        f"Zahlung: {escape(c['terms'])}<br/>Gültig bis: {today + dt.timedelta(days=30):%d.%m.%Y}<br/>"
                        "Alle Preise netto zuzüglich gesetzlicher Umsatzsteuer, ab Werk.", BASE)]
    if state.get("note"):
        story += [Spacer(1, 4 * mm), Paragraph(escape(state["note"]), BASE)]
    story += [Spacer(1, 8 * mm), Paragraph("Mit freundlichen Grüßen<br/>Musterwerkstatt Präzision GmbH", BASE), Spacer(1, 8 * mm),
              Paragraph("Erstellt mit AngebotsPilot und von einem Menschen freigegeben. Demonstration mit Beispielpreisen, "
                        "kein verbindliches Angebot.", SMALL)]
    doc.build(story)
    return buf.getvalue()
