import { isMarkdownExtension } from "../core/file-types";
import { getLanguage, MarkdownView, type App, type CachedMetadata, type Command, type Editor, type MarkdownFileInfo, type Plugin } from "obsidian";
import { normalizedBodyText } from "../adapters/obsidian/body-link-port";
import type { LinkIndex } from "../core";
import { ObsidianBodyLinkPort } from "../adapters/obsidian/body-link-port";
import { createBodyLinkEditorExtension } from "../adapters/obsidian/body-link-editor";
import { decorateBodyLinkReading } from "../adapters/obsidian/body-link-reading";
import { BodyLinkService, type BodyLinkHint, type BodyLinkSource } from "../features/body-links/body-link-service";
import { isBrokenDiagnosticVisible } from "./broken-link-visibility";
import { IgnoreService } from "../shared/ignore-rules";
import { createTranslator } from "../shared/i18n";
import type { LinkIntegritySettings } from "../shared/settings";
import { bodyReasonKey, openBodyLinkDiagnostics } from "../ui/body-links/diagnostics";

export class BodyLinkRuntime {
  private closed = false;
  private proofActivated = false;
  private hintsWereEnabled: boolean;
  private generation = 0;
  private diagnosticRequest = 0;
  private diagnosticCommand: Command | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly reading = new Set<() => void>();
  private closeDiagnostic: (() => void) | null = null;
  private readonly metadataPending = new Map<string, CachedMetadata | null>();
  private readonly service: BodyLinkService;
  public constructor(private readonly app: App, index: () => LinkIndex, private readonly ensureIndex: () => Promise<void>,
    private readonly settings: () => LinkIntegritySettings, ready: () => boolean, private readonly report: (error: unknown) => void) {
    this.hintsWereEnabled = settings().brokenLinks.bodyHints;
    this.service = new BodyLinkService(index, () => !this.closed && ready(), new ObsidianBodyLinkPort(app, (path) => this.metadataReady(path)), (current) => {
      const value = settings(); const ignore = new IgnoreService(value.ignoreRules);
      return (diagnostic) => isBrokenDiagnosticVisible(diagnostic, current, value, ignore);
    });
  }
  public register(plugin: Plugin): void {
    if (this.closed) return;
    const options = { enabled: () => !this.closed && this.settings().brokenLinks.bodyHints,
      source: (path: string, text: string, signal: AbortSignal) => this.source(path, text, signal),
      subscribe: (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; },
      reason: (hint: BodyLinkHint) => this.translator().t(bodyReasonKey(hint.diagnostic.reason)),
    };
    plugin.registerEditorExtension(createBodyLinkEditorExtension(options));
    plugin.registerMarkdownPostProcessor((element, context) => {
      if (this.closed) return;
      const dispose = decorateBodyLinkReading(element, context, {
        ...options,
        fileAt: (path) => this.app.vault.getFileByPath(path),
        onDispose: (disposer) => { this.reading.delete(disposer); },
      });
      if (dispose !== null) this.reading.add(dispose);
    });
    this.diagnosticCommand = plugin.addCommand({ id: "broken-links-current-note", name: this.translator().t("body.command"),
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (this.closed || !isMarkdownExtension(view?.file?.extension)) return false;
        if (!checking) void (view.getMode() === "preview" ? this.preview(view) : this.current(view.editor, view)).catch(this.report);
        return true;
      },
    });
  }
  public refreshCommandName(): void {
    if (this.closed || this.diagnosticCommand === null) return;
    this.diagnosticCommand.name = this.translator().t("body.command");
  }
  public sourceChanged(path: string | null, metadata: boolean): void {
    if (!this.proofActivated && !this.settings().brokenLinks.bodyHints) { this.invalidate(); return; }
    if (metadata && path === null) this.metadataPending.clear();
    if (path !== null) {
      if (metadata || !isMarkdownExtension(this.app.vault.getFileByPath(path)?.extension)) this.metadataPending.delete(path);
      else this.metadataPending.set(path, this.app.metadataCache.getFileCache(this.app.vault.getFileByPath(path)!));
    }
    this.invalidate();
  }
  public invalidate(): void {
    this.generation += 1; this.service.invalidate();
    this.closeDiagnostic?.();
    const enabled = !this.closed && this.settings().brokenLinks.bodyHints;
    const notifyViews = enabled || this.hintsWereEnabled;
    this.hintsWereEnabled = enabled;
    if (notifyViews) {
      for (const listener of this.listeners) listener();
    }
  }
  public close(): void {
    if (this.closed) return;
    this.closed = true; this.diagnosticCommand = null; this.invalidate();
    for (const dispose of this.reading) dispose(); this.reading.clear(); this.listeners.clear(); this.metadataPending.clear();
  }
  private translator(): ReturnType<typeof createTranslator> { return createTranslator(this.settings().general.locale, getLanguage()); }
  private metadataReady(path: string): boolean {
    if (!this.metadataPending.has(path)) return true;
    const file = this.app.vault.getFileByPath(path);
    if (file === null) { this.metadataPending.delete(path); return false; }
    const current = this.app.metadataCache.getFileCache(file);
    if (current !== null && current !== this.metadataPending.get(path)) { this.metadataPending.delete(path); return true; }
    return false;
  }
  private async source(path: string, text: string, signal: AbortSignal): Promise<BodyLinkSource> {
    this.proofActivated = true;
    if (!this.closed && !signal.aborted) await this.ensureIndex();
    return this.service.source(path, text, signal);
  }
  private beginDiagnostic(): () => boolean {
    const request = ++this.diagnosticRequest;
    this.closeDiagnostic?.();
    return () => !this.closed && request === this.diagnosticRequest;
  }
  public async preview(view: MarkdownView): Promise<void> {
    if (this.closed || !isMarkdownExtension(view.file?.extension)) return;
    this.proofActivated = true;
    const file = view.file;
    const path = file.path;
    if (view.getMode() !== "preview") return;
    const text = view.getViewData();
    const ownsReadingView = () => view.leaf.view === view && view.file === file && file.path === path &&
      this.app.workspace.getActiveViewOfType(MarkdownView) === view &&
      view.getMode() === "preview" && view.getViewData() === text;
    const ownsDiagnostic = this.beginDiagnostic();
    await this.ensureIndex();
    if (!ownsDiagnostic() || !ownsReadingView()) return;
    const epoch = this.generation;
    const source = await this.service.source(path, text);
    if (!ownsDiagnostic() || epoch !== this.generation || !ownsReadingView()) return;
    this.closeDiagnostic = openBodyLinkDiagnostics(view.containerEl.ownerDocument, this.translator(), source, (hint) => {
      void (async () => {
        if (!ownsDiagnostic() || epoch !== this.generation || !ownsReadingView()) return;
        const leaf = view.leaf;
        await leaf.setViewState({ type: "markdown", state: { file: path, mode: "source" } });
        const current = leaf.view;
        if (!(current instanceof MarkdownView)) return;
        const editor = current.editor;
        const ownsSourceView = () => leaf.view === current && current.leaf === leaf && current.file === file && file.path === path &&
          this.app.workspace.getActiveViewOfType(MarkdownView) === current &&
          current.getMode() === "source" && current.editor === editor;
        if (!ownsDiagnostic() || epoch !== this.generation || !ownsSourceView()) return;
        const editorText = editor.getValue();
        if (normalizedBodyText(editorText) !== normalizedBodyText(text)) return;
        const projected = await this.service.source(path, editorText);
        if (!ownsDiagnostic() || epoch !== this.generation || !ownsSourceView() ||
          editor.getValue() !== editorText || projected.snapshot !== source.snapshot) return;
        // Both projections prove the same indexed occurrence against their own buffer.
        const exact = projected.hints.find((entry) => entry.occurrence === hint.occurrence);
        if (exact !== undefined) selectBodyHint(editor, exact);
      })().catch(this.report);
    }, () => { this.closeDiagnostic = null; }, ownsReadingView);
  }
  public async current(editor: Editor, info: MarkdownFileInfo): Promise<void> {
    if (this.closed || !isMarkdownExtension(info.file?.extension)) return;
    this.proofActivated = true;
    const file = info.file;
    const path = file.path; const text = editor.getValue();
    const ownsEditor = () => info.file === file && file.path === path &&
      (!(info instanceof MarkdownView) || (info.leaf.view === info && this.app.workspace.getActiveViewOfType(MarkdownView) === info &&
        info.getMode() === "source" && info.editor === editor));
    const ownsDiagnostic = this.beginDiagnostic();
    await this.ensureIndex();
    // The rebuild itself can invalidate; take a fresh epoch after ensuring a baseline.
    if (!ownsDiagnostic() || !ownsEditor() || editor.getValue() !== text) return;
    const epoch = this.generation;
    const source = await this.service.source(path, text);
    if (!ownsDiagnostic() || epoch !== this.generation || !ownsEditor() || editor.getValue() !== text) return;
    const document = (info as MarkdownView).containerEl?.ownerDocument ?? (typeof activeDocument === "undefined" ? window.document : activeDocument);
    this.closeDiagnostic = openBodyLinkDiagnostics(document, this.translator(), source, (hint) => {
      if (!ownsDiagnostic() || epoch !== this.generation || !ownsEditor() || editor.getValue() !== text) return;
      selectBodyHint(editor, hint);
    }, () => { this.closeDiagnostic = null; }, ownsEditor);
  }
}

function selectBodyHint(editor: Editor, hint: { readonly from: number; readonly to: number }): void {
  const from = editor.offsetToPos(hint.from);
  const to = editor.offsetToPos(hint.to);
  editor.setSelection(from, to);
  editor.scrollIntoView({ from, to }, true);
  editor.focus();
}
