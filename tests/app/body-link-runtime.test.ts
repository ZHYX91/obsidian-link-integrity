import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { editorInfoField, MarkdownView, type MarkdownRenderChild, type Editor, type MarkdownFileInfo, type MarkdownPostProcessorContext, type Plugin } from "obsidian";
import { describe, expect, it, vi } from "vitest";
import { BodyLinkRuntime } from "../../src/app/body-link-runtime";
import { bodySetup } from "../helpers/body-links";

describe("body runtime composition", () => {
  it.each(["preview", "source"] as const)("opens only one %s diagnostic for repeated commands during the initial scan", async (mode) => {
    const test = bodySetup();
    let release!: () => void;
    const scanning = new Promise<void>((resolve) => { release = resolve; });
    const report = vi.fn();
    const runtime = new BodyLinkRuntime(test.app, () => test.index, () => scanning, () => test.settings, () => true, report);
    const requests = vi.spyOn(runtime, mode === "preview" ? "preview" : "current");
    const view = new MarkdownView(null as never);
    Object.assign(view, { file: test.files.get(test.path), getMode: () => mode, getViewData: () => test.text,
      leaf: { view }, editor: { getValue: () => test.text }, containerEl: document.createElement("div") });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => view } });
    let command!: { checkCallback: (checking: boolean) => boolean };
    runtime.register({ addCommand: (value: typeof command) => { command = value; }, registerEditorExtension: vi.fn(),
      registerMarkdownPostProcessor: vi.fn() } as unknown as Plugin);
    try {
      expect(command.checkCallback(false)).toBe(true);
      expect(command.checkCallback(false)).toBe(true);
      expect(document.querySelector("dialog")).toBeNull();
      release();
      await Promise.all(requests.mock.results.map(({ value }) => value));
      expect(document.querySelectorAll("dialog")).toHaveLength(1);
      expect(document.querySelectorAll(".link-integrity-body-diagnostic")).toHaveLength(1);
      document.querySelector("dialog")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(document.querySelector("dialog")).toBeNull();
      expect(report).not.toHaveBeenCalled();
    } finally { runtime.close(); }
  });
  it.each(["preview", "source"] as const)("does not show a delayed %s diagnostic after another leaf becomes active", async (mode) => {
    const test = bodySetup();
    let ready!: () => void;
    const runtime = new BodyLinkRuntime(test.app, () => test.index,
      () => new Promise<void>((resolve) => { ready = resolve; }), () => test.settings, () => true, vi.fn());
    const view = new MarkdownView(null as never);
    const other = new MarkdownView(null as never);
    let active = view;
    const editor = { getValue: () => test.text };
    Object.assign(view, { file: test.files.get(test.path), getMode: () => mode, getViewData: () => test.text,
      leaf: { view }, editor, containerEl: document.createElement("div") });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => active } });
    try {
      const opening = mode === "preview" ? runtime.preview(view) : runtime.current(view.editor, view);
      active = other;
      ready();
      await opening;
      expect(view.leaf.view).toBe(view);
      expect(document.querySelector("dialog")).toBeNull();
    } finally {
      runtime.close();
    }
  });

  it.each(["before jump", "during mode switch"])("does not focus the original editor after a tab switch %s", async (stage) => {
    const test = bodySetup();
    const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    const view = new MarkdownView(null as never);
    const other = new MarkdownView(null as never);
    let active = view;
    let mode = "preview";
    let finishSwitch!: () => void;
    const setViewState = vi.fn(() => new Promise<void>((resolve) => {
      finishSwitch = () => { mode = "source"; resolve(); };
    }));
    const editor = { getValue: () => test.text, offsetToPos: () => ({ line: 0, ch: 0 }),
      setSelection: vi.fn(), scrollIntoView: vi.fn(), focus: vi.fn() };
    Object.assign(view, { file: test.files.get(test.path), getMode: () => mode, getViewData: () => test.text,
      leaf: { view, setViewState }, editor, containerEl: document.createElement("div") });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => active } });
    const previous = document.createElement("input");
    document.body.append(previous);
    previous.focus();
    const restoreFocus = vi.spyOn(previous, "focus");
    try {
      await runtime.preview(view);
      const row = document.querySelector<HTMLButtonElement>(".link-integrity-body-diagnostic")!;
      if (stage === "before jump") active = other;
      row.click();
      if (stage === "before jump") {
        expect(setViewState).not.toHaveBeenCalled();
        expect(restoreFocus).not.toHaveBeenCalled();
      } else {
        expect(setViewState).toHaveBeenCalledOnce();
        active = other;
        finishSwitch();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      expect(editor.setSelection).not.toHaveBeenCalled();
      expect(editor.focus).not.toHaveBeenCalled();
    } finally {
      runtime.close();
      previous.remove();
    }
  });

  it("accepts a replacement Markdown view in the original active leaf after switching to Source", async () => {
    const test = bodySetup();
    const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    const reading = new MarkdownView(null as never);
    const source = new MarkdownView(null as never);
    const file = test.files.get(test.path);
    const editor = { getValue: () => test.text, offsetToPos: (offset: number) => ({ line: 0, ch: offset }),
      setSelection: vi.fn(), scrollIntoView: vi.fn(), focus: vi.fn() };
    const leaf = { view: reading, setViewState: vi.fn(async () => { leaf.view = source; }) };
    Object.assign(reading, { file, leaf, getMode: () => "preview", getViewData: () => test.text, containerEl: document.createElement("div") });
    Object.assign(source, { file, leaf, getMode: () => "source", editor });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => leaf.view } });
    try {
      await runtime.preview(reading);
      document.querySelector<HTMLButtonElement>(".link-integrity-body-diagnostic")!.click();
      await vi.waitFor(() => expect(editor.setSelection).toHaveBeenCalledOnce());
      expect(editor.focus).toHaveBeenCalledOnce();
    } finally {
      runtime.close();
    }
  });

  it("registers only read-only diagnostics, remains dormant, and prevents late UI after close", async () => {
    const test = bodySetup(); let release!: () => void;
    const ensure = vi.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    const runtime = new BodyLinkRuntime(test.app, () => test.index, ensure, () => test.settings, () => true, vi.fn());
    const commands: { id: string }[] = []; let reading!: (element: HTMLElement, context: MarkdownPostProcessorContext) => void;
    const plugin = { addCommand: (command: { id: string }) => { commands.push(command); }, registerEditorExtension: vi.fn(),
      registerMarkdownPostProcessor: (callback: typeof reading) => { reading = callback; } } as unknown as Plugin;
    runtime.register(plugin); expect(commands.map((command) => command.id)).toEqual(["broken-links-current-note"]); expect(ensure).not.toHaveBeenCalled();
    for (let index = 0; index < 1_000; index += 1) reading(document.createElement("p"), { getSectionInfo: () => null } as unknown as MarkdownPostProcessorContext);
    expect((runtime as unknown as { reading: Set<unknown> }).reading.size).toBe(0);
    const editor = { getValue: () => test.text } as Editor;
    const promise = runtime.current(editor, { file: test.files.get(test.path) } as MarkdownFileInfo); runtime.close(); release(); await promise;
    expect(document.querySelector("dialog")).toBeNull(); expect(test.app.vault.cachedRead).not.toHaveBeenCalled();
  });
  it("keeps disabled hints idle across Vault events and clears active views once on disable", () => {
    const test = bodySetup();
    const ensure = vi.fn(async () => {});
    const runtime = new BodyLinkRuntime(test.app, () => test.index, ensure, () => test.settings, () => true, vi.fn());
    let extension!: Extension;
    let reading!: (element: HTMLElement, context: MarkdownPostProcessorContext) => void;
    runtime.register({
      addCommand: vi.fn(),
      registerEditorExtension: (value: Extension) => { extension = value; },
      registerMarkdownPostProcessor: (value: typeof reading) => { reading = value; },
    } as unknown as Plugin);
    const view = new EditorView({ parent: document.createElement("div"), state: EditorState.create({
      doc: test.text, extensions: [editorInfoField.init(() => ({ app: test.app, hoverPopover: null, file: test.files.get(test.path)! })), extension],
    }) });
    const element = document.createElement("p");
    const remove = vi.spyOn(element, "removeEventListener");
    const dispatch = vi.spyOn(view, "dispatch");
    reading(element, {
      sourcePath: test.path, getSectionInfo: () => ({ text: test.text, lineStart: 0, lineEnd: 0 }),
      addChild: (child: MarkdownRenderChild) => child.onload(),
    } as unknown as MarkdownPostProcessorContext);
    const sendChanges = () => {
      for (let index = 0; index < 100; index++) runtime.sourceChanged(`other-${index}.md`, true);
    };
    try {
      sendChanges();
      expect(dispatch).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      Object.assign(test.settings.brokenLinks, { bodyHints: true });
      runtime.invalidate();
      expect(dispatch).toHaveBeenCalledOnce();
      Object.assign(test.settings.brokenLinks, { bodyHints: false });
      runtime.invalidate();
      expect(dispatch).toHaveBeenCalledTimes(2);
      expect(remove).toHaveBeenCalledTimes(5);
      sendChanges();
      expect(dispatch).toHaveBeenCalledTimes(2);
      expect(remove).toHaveBeenCalledTimes(5);
      expect(ensure).not.toHaveBeenCalled();
    } finally {
      view.destroy();
      runtime.close();
    }
  });
  it.each(["retained", "updated"] as const)("reproves a renamed Reading source when Obsidian keeps a %s context path", async (contextPath) => {
    vi.useFakeTimers();
    const test = bodySetup("[Sibling](./Sibling.md)\n", "B/Source.md");
    const renamed = bodySetup(test.text, "B/Source Renamed.md");
    const file = test.files.get(test.path)!;
    const cache = test.caches.get(test.path)!;
    let index = test.index;
    Object.assign(test.settings.brokenLinks, { bodyHints: true });
    const report = vi.fn();
    const runtime = new BodyLinkRuntime(test.app, () => index, async () => {}, () => test.settings, () => true, report);
    let reading!: (element: HTMLElement, context: MarkdownPostProcessorContext) => void;
    let command!: { checkCallback: (checking: boolean) => boolean };
    runtime.register({ addCommand: (value: typeof command) => { command = value; }, registerEditorExtension: vi.fn(),
      registerMarkdownPostProcessor: (value: typeof reading) => { reading = value; } } as unknown as Plugin);
    const element = document.createElement("p");
    const link = document.createElement("a");
    link.className = "internal-link";
    link.setAttribute("href", "./Sibling.md");
    link.setAttribute("data-href", "./Sibling.md");
    link.textContent = "Sibling";
    element.append(link);
    document.body.append(element);
    const context = {
      sourcePath: test.path,
      getSectionInfo: () => ({ text: test.text, lineStart: 0, lineEnd: 0 }),
      addChild: (child: MarkdownRenderChild) => child.onload(),
    } as unknown as MarkdownPostProcessorContext;
    const view = new MarkdownView(null as never);
    Object.assign(view, { file, getMode: () => "preview", getViewData: () => test.text, leaf: { view }, containerEl: element });
    const other = new MarkdownView(null as never);
    let active = other;
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => active } });
    const mark = "link-integrity-broken-body-hint";
    try {
      reading(element, context);
      await vi.advanceTimersByTimeAsync(80);
      expect(link.classList.contains(mark)).toBe(true);

      Reflect.set(file, "path", renamed.path);
      test.files.delete(test.path);
      test.files.set(renamed.path, file);
      test.bodies.set(renamed.path, test.text);
      test.caches.set(renamed.path, cache);
      delete test.app.metadataCache.unresolvedLinks[test.path];
      test.app.metadataCache.unresolvedLinks[renamed.path] = renamed.app.metadataCache.unresolvedLinks[renamed.path]!;
      index = renamed.index;
      if (contextPath === "updated") context.sourcePath = renamed.path;
      runtime.sourceChanged(test.path, false);
      runtime.sourceChanged(renamed.path, false);
      runtime.sourceChanged(renamed.path, true);
      expect(link.classList.contains(mark)).toBe(false);
      await vi.advanceTimersByTimeAsync(80);
      const reannotated = link.classList.contains(mark);

      active = view;
      const opened = vi.spyOn(runtime, "preview");
      expect(command.checkCallback(false)).toBe(true);
      await opened.mock.results[0]!.value;
      const diagnostics = document.querySelectorAll(".link-integrity-body-diagnostic");
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]!.textContent).toContain("Sibling");
      expect(reannotated).toBe(true);
      expect(link.getAttribute("href")).toBe("./Sibling.md");
      expect(report).not.toHaveBeenCalled();
    } finally {
      runtime.close();
      element.remove();
      vi.useRealTimers();
    }
  });

  it("discards a registered Reading proof if an equal-text replacement takes its path during confirmation", async () => {
    vi.useFakeTimers();
    const test = bodySetup();
    const replacement = bodySetup().files.get(test.path)!;
    Object.assign(test.settings.brokenLinks, { bodyHints: true });
    const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    let reading!: (element: HTMLElement, context: MarkdownPostProcessorContext) => void;
    runtime.register({ addCommand: vi.fn(), registerEditorExtension: vi.fn(),
      registerMarkdownPostProcessor: (value: typeof reading) => { reading = value; } } as unknown as Plugin);
    const element = document.createElement("p");
    const link = document.createElement("a");
    link.className = "internal-link";
    link.setAttribute("href", "Missing");
    link.textContent = "Label";
    element.append(link);
    document.body.append(element);
    const old = test.app.metadataCache.getFirstLinkpathDest;
    const confirm = vi.spyOn(test.app.metadataCache, "getFirstLinkpathDest").mockImplementationOnce((target, source) => {
      test.files.set(test.path, replacement);
      return old(target, source);
    });
    try {
      reading(element, {
        sourcePath: test.path,
        getSectionInfo: () => ({ text: test.text, lineStart: 0, lineEnd: 0 }),
        addChild: (child: MarkdownRenderChild) => child.onload(),
      } as unknown as MarkdownPostProcessorContext);
      await vi.advanceTimersByTimeAsync(80);
      expect(confirm).toHaveBeenCalledOnce();
      expect(link.classList.contains("link-integrity-broken-body-hint")).toBe(false);
    } finally {
      runtime.close();
      element.remove();
      vi.useRealTimers();
    }
  });

  it.each(["Source.md", "Source.MD", "Source.Md"])("lists proven diagnostics in %s while Off and navigates without changing source text", async (path) => {
    const test = bodySetup("[[Missing|Label]]", path); const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    const selection = vi.fn(); const editor = { getValue: () => test.text, offsetToPos: (offset: number) => ({ line: 0, ch: offset }), setSelection: selection, scrollIntoView: vi.fn(), focus: vi.fn() } as unknown as Editor;
    await runtime.current(editor, { file: test.files.get(test.path) } as MarkdownFileInfo);
    document.querySelector<HTMLButtonElement>(".link-integrity-body-diagnostic")!.click(); expect(selection).toHaveBeenCalledWith({ line: 0, ch: 0 }, { line: 0, ch: test.text.length });
    expect(test.bodies.get(test.path)).toBe(test.text); runtime.close();
  });
  it("drops a result if the pane opens a replacement file with the same path and contents", async () => {
    const test = bodySetup();
    const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    const info = { file: test.files.get(test.path)! };
    const editor = { getValue: () => test.text, setSelection: vi.fn() };
    try {
      await runtime.current(editor as unknown as Editor, info as MarkdownFileInfo);
      const row = document.querySelector<HTMLButtonElement>(".link-integrity-body-diagnostic")!;
      info.file = bodySetup().files.get(test.path)!;
      row.click();
      expect(editor.setSelection).not.toHaveBeenCalled();
    } finally {
      runtime.close();
    }
  });
  it.each(["replace-view", "replace-editor"])("ignores a stale editor diagnostic after %s", async (change) => {
    const test = bodySetup();
    const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    const editor = { getValue: () => test.text, offsetToPos: () => ({ line: 0, ch: 0 }),
      setSelection: vi.fn(), scrollIntoView: vi.fn(), focus: vi.fn() } as unknown as Editor;
    const view = new MarkdownView(null as never);
    const leaf = { view };
    Object.assign(view, { file: test.files.get(test.path), getMode: () => "source", editor, leaf, containerEl: document.createElement("div") });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => view } });
    try {
      await runtime.current(editor, view);
      const row = document.querySelector<HTMLButtonElement>(".link-integrity-body-diagnostic")!;
      if (change === "replace-view") leaf.view = new MarkdownView(null as never);
      else Object.assign(view, { editor: { ...editor } });
      row.click();
      expect(editor.setSelection).not.toHaveBeenCalled();
      expect(editor.focus).not.toHaveBeenCalled();
    } finally { runtime.close(); }
  });
  it.each(["during-open", "after-open"])("never reopens a diagnostic in a reused leaf %s", async (stage) => {
    const test = bodySetup();
    let ready!: () => void;
    const runtime = new BodyLinkRuntime(test.app, () => test.index,
      () => new Promise<void>((resolve) => { ready = resolve; }), () => test.settings, () => true, vi.fn());
    const view = new MarkdownView(null as never);
    const leaf = { view, setViewState: vi.fn(async () => {}) };
    Object.assign(view, { file: test.files.get(test.path), getMode: () => "preview", getViewData: () => test.text, leaf, containerEl: document.createElement("div") });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => view } });
    const replacement = new MarkdownView(null as never);
    try {
      const opening = runtime.preview(view);
      if (stage === "during-open") leaf.view = replacement;
      ready();
      await opening;
      const row = document.querySelector<HTMLButtonElement>(".link-integrity-body-diagnostic");
      if (stage === "during-open") expect(row).toBeNull();
      else {
        expect(row).not.toBeNull();
        leaf.view = replacement;
        row!.click();
      }
      expect(leaf.setViewState).not.toHaveBeenCalled();
    } finally { runtime.close(); }
  });
  it.each(["\n", "\r\n", "\r"])("revalidates Reading diagnostics with editor EOL %j", async (eol) => {
    const test = bodySetup("intro\r\n[[Missing|Label]] [[Missing|Label]]"); const select = vi.fn(); let mode = "preview"; const setViewState = vi.fn(async () => { mode = "source"; });
    const view = new MarkdownView(null as never);
    Object.assign(view, { file: test.files.get(test.path), getMode: () => mode, getViewData: () => test.text, containerEl: document.createElement("div"),
      editor: { getValue: () => test.text.replace(/\r\n/gu, eol), offsetToPos: (offset: number) => ({ line: 0, ch: offset }), setSelection: select, scrollIntoView: vi.fn(), focus: vi.fn() },
      leaf: { view, setViewState } });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => view } });
    let command!: { checkCallback: (checking: boolean) => boolean };
    const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    runtime.register({ addCommand: (value: typeof command) => { command = value; }, registerEditorExtension: vi.fn(), registerMarkdownPostProcessor: vi.fn() } as unknown as Plugin);
    expect(command.checkCallback(true)).toBe(true); expect(document.querySelector("dialog")).toBeNull(); command.checkCallback(false);
    await vi.waitFor(() => expect(document.querySelector(".link-integrity-body-diagnostic")).not.toBeNull());
    document.querySelectorAll<HTMLButtonElement>(".link-integrity-body-diagnostic")[1]!.click(); await vi.waitFor(() => expect(select).toHaveBeenCalledOnce());
    expect(setViewState).toHaveBeenCalledWith({ type: "markdown", state: { file: test.path, mode: "source" } });
    expect(select).toHaveBeenCalledWith({ line: 0, ch: 23 + eol.length }, { line: 0, ch: 40 + eol.length });
    expect(view.editor.focus).toHaveBeenCalledOnce();
    runtime.close(); expect(command.checkCallback(true)).toBe(false);
  });
  it("keeps Reading diagnostics pending when the displayed note differs from the saved text", async () => {
    const test = bodySetup();
    const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    const view = new MarkdownView(null as never);
    Object.assign(view, { file: test.files.get(test.path), getMode: () => "preview", getViewData: () => "No broken link here",
      containerEl: document.createElement("div"), leaf: { view } });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => view } });
    try {
      await runtime.preview(view);
      expect(document.querySelector("dialog")).not.toBeNull();
      expect(document.querySelector(".link-integrity-body-diagnostic")).toBeNull();
    } finally { runtime.close(); }
  });
  it.each(["mode", "text"] as const)("ignores a Reading request after its %s changes", async (kind) => {
    const test = bodySetup(); let ready!: () => void;
    const runtime = new BodyLinkRuntime(test.app, () => test.index, () => new Promise<void>((resolve) => { ready = resolve; }),
      () => test.settings, () => true, vi.fn());
    const view = new MarkdownView(null as never);
    let mode = "preview"; let text = test.text;
    Object.assign(view, { file: test.files.get(test.path), getMode: () => mode, getViewData: () => text,
      containerEl: document.createElement("div"), leaf: { view } });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => view } });
    try {
      const opening = runtime.preview(view);
      if (kind === "mode") mode = "source"; else text = "changed";
      ready(); await opening;
      expect(document.querySelector("dialog")).toBeNull();
    } finally { runtime.close(); }
  });
  it.each(["reading-mode", "reading-text", "source-mode"] as const)("does not navigate an old row after a %s change", async (kind) => {
    const test = bodySetup(); const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    const view = new MarkdownView(null as never); let mode = kind === "source-mode" ? "source" : "preview"; let text = test.text;
    const editor = { getValue: () => test.text, offsetToPos: () => ({ line: 0, ch: 0 }), setSelection: vi.fn(), scrollIntoView: vi.fn(), focus: vi.fn() };
    const leaf = { view, setViewState: vi.fn(async () => {}) };
    Object.assign(view, { file: test.files.get(test.path), editor, leaf, getMode: () => mode, getViewData: () => text,
      containerEl: document.createElement("div") });
    Object.assign(test.app, { workspace: { getActiveViewOfType: () => view } });
    try {
      if (mode === "source") await runtime.current(view.editor, view); else await runtime.preview(view);
      const row = document.querySelector<HTMLButtonElement>(".link-integrity-body-diagnostic")!;
      if (kind === "reading-text") text = "changed"; else mode = mode === "source" ? "preview" : "source";
      row.click();
      expect(leaf.setViewState).not.toHaveBeenCalled();
      expect(editor.setSelection).not.toHaveBeenCalled();
    } finally { runtime.close(); }
  });
  it("releases pending metadata for deleted/non-Markdown paths", () => {
    const test = bodySetup(); const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    Object.assign(test.settings.brokenLinks, { bodyHints: true });
    const pending = (runtime as unknown as { metadataPending: Set<string> }).metadataPending;
    runtime.sourceChanged(test.path, false); expect(pending.size).toBe(1);
    test.files.delete(test.path); runtime.sourceChanged(test.path, false); runtime.sourceChanged("Attachment.png", false); expect(pending.size).toBe(0);
    runtime.sourceChanged("Target.md", false); runtime.sourceChanged(null, true); expect(pending.size).toBe(0); runtime.close();
  });
  it("recognizes a cache update that preceded listener registration", async () => {
    const test = bodySetup(); const runtime = new BodyLinkRuntime(test.app, () => test.index, async () => {}, () => test.settings, () => true, vi.fn());
    Object.assign(test.settings.brokenLinks, { bodyHints: true });
    runtime.sourceChanged(test.path, false);
    const editor = { getValue: () => test.text } as Editor; const info = { file: test.files.get(test.path) } as MarkdownFileInfo;
    await runtime.current(editor, info); expect(document.querySelector(".link-integrity-body-diagnostic")).toBeNull();
    runtime.invalidate(); test.caches.set(test.path, {}); await runtime.current(editor, info);
    expect(document.querySelector(".link-integrity-body-diagnostic")).not.toBeNull(); runtime.close();
  });
});
