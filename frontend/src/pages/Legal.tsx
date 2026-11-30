import { ArrowLeft } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useLang } from "../lib";

function Page({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useLang();
  return (
    <main id="main" className="mx-auto max-w-3xl px-4 pt-32 sm:px-6">
      <Link to="/" className="body-5 flex items-center gap-2 text-mute hover:text-ink"><ArrowLeft />{t("Zurück", "Back")}</Link>
      <h1 className="heading-2 mt-6">{title}</h1>
      <div className="body-3 mt-8 flex flex-col gap-4 text-mute [&_h2]:text-ink">{children}</div>
    </main>
  );
}

export function Privacy() {
  const { t } = useLang();
  return (
    <Page title={t("Datenschutz", "Privacy")}>
      <h2 className="heading-6">{t("Welche Daten", "Which data")}</h2>
      <p>{t("Die Demo speichert den Text und die Datei, die Sie eingeben, sowie ein technisch notwendiges Sitzungscookie. Es gibt kein Tracking und keine Werbung.", "The demo stores the text and file you enter and one strictly necessary session cookie. There is no tracking and no advertising.")}</p>
      <h2 className="heading-6">{t("Wie lange", "How long")}</h2>
      <p>{t("Anfragen werden 24 Stunden nach dem Anlegen zur Löschung fällig und beim nächsten Anlegen einer Anfrage durch irgendeinen Besucher gelöscht. Sie können jede Anfrage sofort selbst löschen.", "Inquiries are due for deletion 24 hours after creation and are removed the next time any visitor creates an inquiry. You can delete each inquiry yourself at any time.")}</p>
      <h2 className="heading-6">{t("Wer verarbeitet sie", "Who processes it")}</h2>
      <p>{t("Das Hosting läuft bei Google Cloud, die Datenbank bei Neon. Ist ein Sprachmodell aktiv, erhält dessen Anbieter den E-Mail Text ohne erkannte E-Mail Adressen, Telefonnummern und Signatur. Nicht lesbare Zeichnungen werden als Bild übermittelt.", "Hosting runs on Google Cloud, the database on Neon. If a language model is active, its provider receives the email text without detected email addresses, phone numbers and signature. Unreadable drawings are sent as an image.")}</p>
      <p>{t("Bitte laden Sie keine vertraulichen oder personenbezogenen Daten hoch.", "Please do not upload confidential or personal data.")}</p>
    </Page>
  );
}

export function Imprint() {
  const { t } = useLang();
  return (
    <Page title={t("Impressum und Nutzung", "Imprint and terms")}>
      <p>Parth Vaghasiya<br />{"{{Straße und Hausnummer}}"}<br />{"{{PLZ}}"} Nürnberg<br /><a className="text-ink underline underline-offset-4" href="https://parth-vaghasiya.vercel.app">parth-vaghasiya.vercel.app</a></p>
      <p>{t("Nicht kommerzielles Portfolio Projekt. Alle Preise sind Beispielwerte, kein Angebot ist verbindlich. Die Nutzung erfolgt auf eigenes Risiko.", "Non commercial portfolio project. All prices are sample values and no quote is binding. Use at your own risk.")}</p>
    </Page>
  );
}

export function NotFound() {
  const { t } = useLang();
  return (
    <main id="main" className="mx-auto flex max-w-3xl flex-col items-start gap-6 px-4 pt-32 sm:px-6">
      <p className="heading-1 font-mono text-ember">404</p>
      <h1 className="heading-3">{t("Dieses Teil ist nicht in der Stückliste", "This part is not on the bill of materials")}</h1>
      <Link to="/" className="btn-primary">{t("Zur Startseite", "Go to the home page")}</Link>
    </main>
  );
}
