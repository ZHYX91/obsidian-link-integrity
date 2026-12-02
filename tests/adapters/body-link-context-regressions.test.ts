import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { editorInfoField, type MarkdownFileInfo, type TFile } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBodyLinkEditorExtension,
  type BodyEditorOptions,
} from "../../src/adapters/obsidian/body-link-editor";
import { canonicalBodyDestination } from "../../src/adapters/obsidian/body-link-port";
import { ObsidianLinkIndexPort } from "../../src/adapters/obsidian/link-index-port";
import { mapBodyReadingHints } from "../../src/adapters/obsidian/body-link-reading";
import type { BodyLinkSource } from "../../src/features/body-links/body-link-service";
import { bodySetup } from "../helpers/body-links";
import { makeOccurrenceLookupKey } from "../../src/core";

const views: EditorView[] = [];
const markSelector = ".link-integrity-broken-body-hint";

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function openEditor(
  info: { file: TFile | null },
  text: string,
  source: BodyEditorOptions["source"],
): EditorView {
  const parent = document.createElement("div");
  document.body.append(parent);
  const extension = createBodyLinkEditorExtension({
    enabled: () => true,
    source,
    subscribe: () => () => {},
    reason: () => "Missing file",
  });
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [editorInfoField.init(() => info as MarkdownFileInfo), extension],
    }),
  });
  views.push(view);
  return view;
}

describe("body hints around math and leading horizontal rules", () => {
  it.each(["cost $5 [[Missing]] and $10", "$ [[Missing]] $", "$x$[[Missing]]$y$"])(
    "retains the real body-link diagnostic in %j", async (text) => {
      const test = bodySetup(text);
      expect((await test.service.source(test.path, text)).hints).toHaveLength(1);
    },
  );


  it.each(["---\n\n", "---\r\n\r\n", "preface\n\n---\n\n", "---\ntitle: Note\n---\n\n"])(
    "marks an ordinary body link after %j", async (prefix) => {
      const test = bodySetup(prefix + "[[Missing]]");
      const result = await test.service.source(test.path, test.text);
      expect(result.hints).toHaveLength(1);
    },
  );
});

describe("literal percent body destinations", () => {
  it.each([
    ["Missing%20file.md", "Missing file.md", "Missing file"],
    ["Encoded%25%20Missing.md", "Encoded% Missing.md", "Encoded% Missing"],
    ["literal%2520.md", "literal%20.md", "literal%20"],
    ["%E4%B8%AD%E6%96%87.md", "中文.md", "中文"],
  ])("confirms encoded Markdown %s against the host's decoded destination", async (encoded, linkpath, key) => {
    const test = bodySetup(`[Label](${encoded})`);
    const previous = test.index.getSourceSnapshot(test.path)!;
    test.index.replaceSourceSnapshot(test.path, { ...previous, occurrences: previous.occurrences.map((occurrence) => ({
      ...occurrence, linkpath, lookupKey: makeOccurrenceLookupKey(linkpath, test.path),
    })) });
    test.app.metadataCache.unresolvedLinks[test.path] = { [key]: 1 };
    const source = await test.service.source(test.path, test.text);
    expect(source.links).toHaveLength(1);
    expect(source.hints).toHaveLength(1);
    const link = source.links[0]!;
    test.app.metadataCache.unresolvedLinks[test.path] = {};
    expect(test.port.isConfirmed(link)).toBe(false);
    test.app.metadataCache.unresolvedLinks[test.path] = { [key]: 1 };
    test.files.set(`${linkpath}.md`, test.files.get("Target.md")!);
    expect(test.port.isConfirmed(link)).toBe(false);
  });

  it.each([
    ["100% Missing", "100% Missing", ""],
    ["Missing%ZZ", "Missing%ZZ", ""],
    ["Missing%2", "Missing%2", ""],
    ["Target#100%", "Target", "#100%"],
    ["100%25%20Missing", "100% Missing", ""],
    ["A%20B#100%25", "A B", "#100%"],
    ["%E4%B8%AD%E6%96%87", "中文", ""],
    [" Ordinary#Heading", "Ordinary", "#Heading"],
  ])("canonicalizes %s without losing a literal destination", (input, path, subpath) => {
    expect(canonicalBodyDestination(input, true)).toBe(JSON.stringify([path, subpath]));
  });

  it.each([
    ["[[100% Missing|Label]]", "missing-file"],
    ["[[Missing%ZZ|Label]]", "missing-file"],
    ["[[Missing%2|Label]]", "missing-file"],
    ["[[Literal%20|Label]]", "missing-file"],
    ["[Label](literal%2520.md)", "missing-file"],
    ["[[Target#100%|Label]]", "missing-heading"],
    ["[Label](100%25%20Missing.md)", "missing-file"],
  ])("keeps confirmed diagnostics for %s", async (text, reason) => {
    const test = bodySetup(text);
    const source = await test.service.source(test.path, test.text);
    expect(source.state).toBe("ready");
    expect(source.links).toHaveLength(1);
    expect(source.hints).toHaveLength(1);
    expect(source.hints[0]?.diagnostic.reason).toBe(reason);
    expect(source.hints[0]?.occurrence.raw).toBe(text);
    expect(test.bodies.get(test.path)).toBe(text);
  });

  it("distinguishes native Reading anchors for a literal escape and a space", async () => {
    const first = "[First](literal%2520.md)";
    const second = "[Second](literal%20.md)";
    const test = bodySetup(first + " " + second);
    const cachedLink = (original: string, link: string, start: number) => ({ original, link, position: {
      start: { line: 0, col: start, offset: start },
      end: { line: 0, col: start + original.length, offset: start + original.length },
    } });
    test.caches.set(test.path, { links: [cachedLink(first, "literal%20.md", 0), cachedLink(second, "literal .md", first.length + 1)] });
    test.app.metadataCache.unresolvedLinks[test.path] = { "literal%20": 1, "literal ": 1 };
    const port = new ObsidianLinkIndexPort(test.app.vault, test.app.metadataCache);
    const snapshot = (await port.buildSourceSnapshot(test.path))!;
    test.index.replaceSourceSnapshot(test.path, snapshot);
    expect(snapshot.occurrences.map((occurrence) => occurrence.linkpath)).toEqual(["literal%20.md", "literal .md"]);
    const source = await test.service.source(test.path, test.text);
    expect(source.hints.map((hint) => hint.occurrence.linkpath)).toEqual(["literal%20.md", "literal .md"]);
    const section = document.createElement("p");
    const literal = document.createElement("a");
    literal.className = "internal-link"; literal.dataset.href = "literal%20.md"; literal.setAttribute("href", "literal%2520.md"); literal.textContent = "First";
    const space = document.createElement("a");
    space.className = "internal-link"; space.dataset.href = "literal .md"; space.setAttribute("href", "literal%20.md"); space.textContent = "Second";
    section.append(literal, space);
    const hints = mapBodyReadingHints(section, source, 0, 0);
    expect(hints.get(literal)?.occurrence.linkpath).toBe("literal%20.md");
    expect(hints.get(space)?.occurrence.linkpath).toBe("literal .md");
    space.dataset.href = "literal%20.md";
    expect(mapBodyReadingHints(section, source, 0, 0).size).toBe(0);
  });

  it("matches an encoded native anchor to the literal-percent source", async () => {
    const test = bodySetup("[[100% Missing|Label]]");
    const source = await test.service.source(test.path, test.text);
    const element = document.createElement("p");
    const link = document.createElement("a");
    link.className = "internal-link";
    link.dataset.href = "100%25%20Missing";
    link.setAttribute("href", "100%25%20Missing");
    link.textContent = "Label";
    element.append(link);
    expect(mapBodyReadingHints(element, source, 0, 0).get(link)?.diagnostic.reason)
      .toBe("missing-file");
    link.dataset.href = "Other%25Missing";
    link.setAttribute("href", "Other%25Missing");
    expect(mapBodyReadingHints(element, source, 0, 0).size).toBe(0);
  });

  it("does not turn a resolved percent target into a diagnostic", async () => {
    const test = bodySetup("[[Target%|Label]]");
    test.files.set("Target%.md", test.files.get("Target.md")!);
    const source = await test.service.source(test.path, test.text);
    expect(source.links).toHaveLength(1);
    expect(source.hints).toEqual([]);
  });
});

describe("editor source identity with unchanged text", () => {
  beforeEach(() => { vi.useFakeTimers(); });

  it("clears marks and reproves a new file in the same mutable host info", async () => {
    const test = bodySetup();
    const original = await test.service.source(test.path, test.text);
    const info = { file: test.files.get(test.path)! as TFile | null };
    const source = vi.fn(async (path: string) => path === test.path
      ? original : { ...original, sourcePath: path, hints: [] });
    const view = openEditor(info, test.text, source);
    await vi.runOnlyPendingTimersAsync();
    expect(view.dom.querySelector(markSelector)).not.toBeNull();

    info.file = test.files.get("Target.md")!;
    view.dispatch({});
    expect(view.dom.querySelector(markSelector)).toBeNull();
    await vi.runOnlyPendingTimersAsync();
    expect(source.mock.calls.at(-1)?.[0]).toBe("Target.md");
    expect(view.dom.querySelector(markSelector)).toBeNull();
    expect(view.state.doc.toString()).toBe(test.text);

    info.file = test.files.get(test.path)!;
    view.dispatch({});
    await vi.runOnlyPendingTimersAsync();
    expect(view.dom.querySelector(markSelector)).not.toBeNull();
  });

  it("detects a path changed in place on the same file object", async () => {
    const test = bodySetup();
    const original = await test.service.source(test.path, test.text);
    const file = test.files.get(test.path)!;
    const source = vi.fn(async (path: string) => path === test.path
      ? original : { ...original, sourcePath: path, hints: [] });
    const view = openEditor({ file }, test.text, source);
    await vi.runOnlyPendingTimersAsync();
    expect(view.dom.querySelector(markSelector)).not.toBeNull();

    Reflect.set(file, "path", "Renamed.md");
    view.dispatch({});
    expect(view.dom.querySelector(markSelector)).toBeNull();
    await vi.runOnlyPendingTimersAsync();
    expect(source.mock.calls.at(-1)?.[0]).toBe("Renamed.md");
    expect(view.state.doc.toString()).toBe(test.text);
  });

  it("clears marks when file context disappears without changing the text", async () => {
    const test = bodySetup();
    const original = await test.service.source(test.path, test.text);
    const info = { file: test.files.get(test.path)! as TFile | null };
    const source = vi.fn(async () => original);
    const view = openEditor(info, test.text, source);
    await vi.runOnlyPendingTimersAsync();
    expect(view.dom.querySelector(markSelector)).not.toBeNull();
    const calls = source.mock.calls.length;

    info.file = null;
    view.dispatch({});
    expect(view.dom.querySelector(markSelector)).toBeNull();
    await vi.runOnlyPendingTimersAsync();
    expect(source).toHaveBeenCalledTimes(calls);
  });

  it("aborts a pending proof across same-text A-to-B-to-A switches", async () => {
    const test = bodySetup();
    const original = await test.service.source(test.path, test.text);
    const info = { file: test.files.get(test.path)! as TFile | null };
    let release!: (value: BodyLinkSource) => void;
    const older = new Promise<BodyLinkSource>((resolve) => { release = resolve; });
    const source = vi.fn<BodyEditorOptions["source"]>(async (path) => ({ ...original, sourcePath: path, hints: [] }))
      .mockReturnValueOnce(older);
    const view = openEditor(info, test.text, source);
    await vi.runOnlyPendingTimersAsync();
    expect(source.mock.calls.map(([path]) => path)).toEqual([test.path]);
    const pendingSignal = source.mock.calls[0]![2];

    info.file = test.files.get("Target.md")!;
    view.dispatch({});
    expect(pendingSignal.aborted).toBe(true);
    info.file = test.files.get(test.path)!;
    view.dispatch({});
    await vi.runOnlyPendingTimersAsync();
    expect(source.mock.calls.map(([path]) => path)).toEqual([test.path, test.path]);
    expect(view.dom.querySelector(markSelector)).toBeNull();

    // The first proof arrives after the second proof for the same path has settled.
    release(original);
    await older;
    expect(view.dom.querySelector(markSelector)).toBeNull();
  });

  it("keeps the current proof on selection-only updates for the same path", async () => {
    const test = bodySetup();
    const original = await test.service.source(test.path, test.text);
    const source = vi.fn(async () => original);
    const view = openEditor({ file: test.files.get(test.path)! }, test.text, source);
    await vi.runOnlyPendingTimersAsync();
    expect(view.dom.querySelector(markSelector)).not.toBeNull();
    const calls = source.mock.calls.length;
    view.dispatch({ selection: { anchor: 1 } });
    expect(view.state.selection.main.anchor).toBe(1);
    await vi.runOnlyPendingTimersAsync();
    expect(source).toHaveBeenCalledTimes(calls);
    expect(view.dom.querySelector(markSelector)).not.toBeNull();
  });
});
