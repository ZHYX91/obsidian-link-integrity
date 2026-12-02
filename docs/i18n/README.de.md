# Link Integrity

[English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Tiếng Việt](README.vi.md) · [العربية](README.ar.md)

Link Integrity zeigt defekte Links und Dateien ohne gültige Verbindungen zu anderen Dateien im Obsidian-Vault. Es hilft beim Prüfen, ohne Links zu verändern oder Dateien zu löschen.

## Anforderungen und Kompatibilität

- Obsidian 1.12.7 oder neuer.
- Unterstützt Obsidian auf Desktop- und Mobilgeräten. Die formale Host-Abnahme unterscheidet Desktop-Tests von Android-Emulatortests; physische Android-Geräte und iOS gehören nicht zu diesem Prüfumfang.
- Geprüft wird nur der aktuelle Vault. Externe Websites und entfernte Ressourcen werden nicht überprüft.

## Installation

Öffnen Sie **Einstellungen → Externe Erweiterungen → Durchsuchen**, suchen Sie nach **Link Integrity** und installieren Sie es. Falls es im Katalog nicht angezeigt wird, laden Sie `link-integrity-<version>.zip` aus dem [neuesten GitHub-Release](https://github.com/ZHYX91/obsidian-link-integrity/releases/latest) herunter.

Bei manueller Installation kommen `main.js`, `manifest.json` und `styles.css` nach `Vault/.obsidian/plugins/link-integrity/`. Laden Sie Obsidian anschließend neu und aktivieren Sie Link Integrity. Beim Aktualisieren werden nur diese drei Dateien ersetzt; `data.json` bleibt erhalten, sofern die Einstellungen nicht ausdrücklich zurückgesetzt werden sollen.

## Verwendung

1. Link Integrity unter **Einstellungen → Externe Erweiterungen** aktivieren.
2. Führen Sie in der Befehlspalette **Link Integrity öffnen** aus oder öffnen Sie die Seitenleiste über das Menüband.
3. Wählen Sie **Defekte Links** für fehlende Ziele oder **Isolierte Dateien** für Dateien ohne Verbindung. Einen Eintrag auswählen, um seine Quelle zu öffnen. Filter für isolierte Dateien ändern nur die aktuelle Ansicht und nicht die gespeicherten Standardwerte.

Die Prüfung beim Start ist standardmäßig aus. Beim Öffnen der Seitenleiste oder Prüfen der aktuellen Notiz wird der Index bei Bedarf erstellt. Stellt Obsidian die offene Seitenleiste wieder her oder sind Hinweise im Notiztext aktiv, kann die Prüfung bereits beim Öffnen des Vaults beginnen. In den allgemeinen Einstellungen stehen auch **Index erstellen** und **Index neu aufbauen** zur Verfügung.

Aktivieren Sie **Defekte Links im Notiztext markieren** unter **Defekte Links**, um Hinweise beim Lesen und Bearbeiten zu sehen. Die Option ist standardmäßig aus und ändert nicht, wie sich Links öffnen. Mit **Defekte Links in der aktuellen Notiz prüfen** in der Befehlspalette sehen Sie die Gründe und gelangen zur Quelle. Noch nicht aktualisierte oder nicht präzise lokalisierbare Links bleiben unmarkiert; prüfen Sie diese in der Seitenleiste.

### Ergebnisse verstehen

Beispiel: `A.md` verweist auf die vorhandene Datei `[[B]]`. Auch ohne eingehende Links ist `A.md` deshalb nicht isoliert. Enthält es nur `[[Missing]]` und sonst keine gültige Verbindung, gilt es als isoliert – prüfen Sie es trotzdem, statt es ungeprüft zu löschen.

Verweist `[[B#Plan]]` auf eine vorhandene `B.md`, in der die Überschrift `Plan` fehlt, gelten die Dateien als verbunden. Die fehlende Überschrift erscheint gesondert bei den defekten Links.

Um auch Notizen zu finden, auf die keine andere Datei verweist, aktivieren Sie in den Einstellungen den standardmäßig ausgeschalteten Filter „Dateien ohne eingehende Links“ und wählen Sie ihn in der Seitenleiste. Eine eigenständige Vorlage können Sie als „Erwartet isoliert“ kennzeichnen. Sie zählt dann nicht mehr zur Hauptsumme der isolierten Dateien. Die Datei und Hinweise auf defekte Links bleiben erhalten.

## Bildschirmfotos

Defekte Links und isolierte Dateien lassen sich in einer kompakten Seitenleiste prüfen:

![Link-Integrity-Seitenleiste](../assets/link-integrity-overview-en.png)

![Isolierte Dateien nach Ordner gruppiert](../assets/link-integrity-isolated-en.png)

Index, Ignorierregeln, Dateitypen und Regeln für erwartete Isolation werden in den Obsidian-Einstellungen verwaltet:

![Link-Integrity-Einstellungen](../assets/link-integrity-settings-en.png)

## Funktionen

- Markiert optional bestätigte fehlende Dateien, Überschriften und Blöcke im Notiztext mit warnfarbenen Wellenlinien.
- Findet interne Verweise auf fehlende Dateien, Überschriften und Blöcke in Markdown, Einbettungen, Frontmatter, Canvas und ausdrücklich angegebenen Bases-Dateiverweisen.
- Findet Dateien ohne gültige eingehende oder ausgehende Verbindung zu einer anderen vorhandenen Vault-Datei. Selbstlinks und externe URLs zählen nicht als Vault-Verbindungen.
- Weist darauf hin, wenn eine isolierte Datei zusätzlich defekte ausgehende Links enthält, damit sie nicht vorschnell als offensichtlich entbehrlich gilt.
- Periodische Notizen, Vorlagen, Archive und ähnliche Dateien können als Erwartet isoliert markiert werden. Das ändert nur ihre Einordnung in den Ergebnissen, nicht ihre tatsächlichen Links.
- Filtert isolierte Dateien nach Obsidian-Dateien, Bildformaten, Audio, Video, PDF und konfigurierten Anhangserweiterungen.
- Erstellt bei Bedarf einen vollständigen Index und hält ihn bei Änderungen im Vault automatisch aktuell.
- Öffnet gemeldete Probleme an ihrer Quelle, wenn eine genaue Navigation möglich ist. Scannen, Zuordnen und Indexieren bleiben lokal.

Dynamische Ergebnisse von Bases-Abfragen werden nicht automatisch als Links gewertet. Existiert die Zieldatei, aber eine Überschrift oder ein Block fehlt, gelten die Dateien weiterhin als verbunden und die fehlende Stelle wird separat gemeldet.

## Einstellungen

**Benutzerhandbuch** und **Problem melden** finden Sie unter **Allgemein → Hilfe und Support**. Die Anleitung öffnet sich in der aktuellen Oberflächensprache.

- **Allgemein**: Sprache, Startscan, Standardansichten und Aktionen zum Erstellen oder Neuerstellen des Index. Standard ist **Obsidian folgen**.
- **Defekte Links**: Welche Probleme angezeigt werden und welche benannten Ignorierregeln mit Treffer-Vorschau gelten.
- **Isolierte Dateien**: Standard-Dateitypen, die optionale Ansicht ohne eingehende Links, Erwartet isoliert, Ignorierregeln und Regeln für erwartete Isolation.
- Regeln für erwartete Isolation können Dateityp, einen einzelnen Ordner oder einen Ordner mit Unterordnern, Datumsformate, Glob-Muster und erweiterte reguläre Ausdrücke kombinieren. Die Voreinstellung für periodische Notizen unterstützt Tag, Woche, Monat, Quartal und Jahr.

**Vorsicht bei erweiterten Ignorierregeln:** „Erwartet isoliert“ und Regeln, die nur Ergebnisse ausblenden, ändern keine Verbindungen. Die erweiterte Option zum Ausschließen passender Links aus der Verbindungsanalyse tut dies: Diese Links zählen nicht mehr mit, und tatsächlich verknüpfte Dateien können als isoliert erscheinen. Prüfen Sie die Treffer vor dem Aktivieren.

Einstellungen und benutzerdefinierte Regeln stehen in `data.json`. Der berechnete Link-Index bleibt im Arbeitsspeicher und wird nach einem Neustart neu erstellt.

Klappen Sie eine vorhandene Ignorierregel auf oder wählen Sie **Ignorierregel hinzufügen**. Legen Sie **Wirkungsbereich**, **Abgleichen nach** und **Suchwert** fest und wählen Sie **Vorschau**. Prüfen Sie Treffer, Beispiele sowie die betroffenen Dateien und Verbindungen, bevor Sie **Speichern** wählen. Änderungen bleiben bis zum Speichern im Entwurf; **Abbrechen** verwirft sie. Nach einer Änderung der Regel oder des Index ist eine neue Vorschau nötig. Erstellen Sie bei Bedarf zuerst unter **Allgemein** einen aktuellen Index. Auch deaktivierte Regeln lassen sich prüfen; die Vorschau zeigt, was ihre Aktivierung betreffen würde.

## Einschränkungen

- Link Integrity löscht keine Dateien und schreibt keine Notizlinks um. Unsichere oder mehrdeutige Textstellen bleiben unmarkiert; weitere Diagnosen stehen in der Seitenleiste.
- Externe URLs sind bewusst nicht Teil der Prüfung und werden nicht über das Netzwerk abgefragt.
- Dynamische Bases-Abfragen zählen nicht als direkte Dateiverbindungen; nur ausdrücklich angegebene Dateiverweise zählen.
- Regeln für erwartete Isolation ändern nur die Einordnung bereits isolierter Dateien. Sie verbergen keine defekten Links und entfernen keine echten Dateiverbindungen.

## Datenschutz und Sicherheit

Die Indexierung erfolgt lokal. Link Integrity lädt keine Vault-Inhalte hoch, benötigt kein Konto und verändert keinen Notiztext. Der abgeleitete Index bleibt im Speicher.

## Entwicklung

[Entwicklerdokumentation](../README.md) · [Mitwirken](../../CONTRIBUTING.md) · [Änderungsprotokoll](../../CHANGELOG.md) · [Sicherheitsrichtlinie](../../SECURITY.md)

Verwende für die Entwicklung Node.js `24.19.0` und npm `11.17.0`. Installiere die festgeschriebenen Abhängigkeiten mit `npm ci`.

## Support

- [Q&A](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/q-a): Fragen zur Nutzung und Konfiguration.
- [Ideas](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/ideas): Noch offene Ideen zu Funktionen und Arbeitsabläufen.
- [Show and tell](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/show-and-tell): Tipps, Arbeitsabläufe und Beispiele.

Reproduzierbare Fehler und konkrete Vorschläge gehören in [GitHub Issues](https://github.com/ZHYX91/obsidian-link-integrity/issues/new/choose). Keine privaten Vault-Pfade, Notizinhalte, Diagnosedaten oder persönlichen Informationen öffentlich posten.

## Lizenz

[MIT](../../LICENSE) © ZhengYX
