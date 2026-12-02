import { describe, expect, it, vi } from "vitest";
import { bodySourceRange, bodyUnresolvedKey, canonicalBodyDestination } from "../../src/adapters/obsidian/body-link-port";
import { extractMarkdownNonLinkExclusions } from "../../src/adapters/obsidian/body-link-syntax";
import { protectedBodySyntax, ordinaryListBodySyntax } from "../fixtures/body-protected-syntax";
import { bodySetup } from "../helpers/body-links";

describe("current explicit body proof", () => {
  it.each(["<!--", "`title", "%%", "<b>", "$title", "\\["])("keeps metadata %s literal without hiding a complete link or later hint", async (literal) => {
    for (const newline of ["\n", "\r\n", "\r"]) {
      const text = `😀${newline}[label](Missing "${literal}") [[Other]]`;
      const test = bodySetup(text);
      const source = await test.service.source(test.path, text);
      expect(source.links.map(({ occurrence }) => occurrence.linkpath)).toEqual(["Missing", "Other"]);
      expect(source.hints.map(({ occurrence }) => occurrence.linkpath)).toEqual(["Missing", "Other"]);
    }
  });
  it.each(["<!--", "`title", "%%", "$title"])("keeps definition metadata %s from swallowing later hints", async (literal) => {
    const text = `[r]: Target "${literal}"\n[[Missing]]`;
    const test = bodySetup(text);
    expect((await test.service.source(test.path, text)).hints).toHaveLength(1);
  });
  it("projects all three confirmed missing reasons and keeps valid file graph contributions", async () => {
    const test = bodySetup("[[Missing]] [[Target#Heading]] [[Target#^block]] [[Target]]");
    const before = test.index.toCanonicalState();
    const result = await test.service.source(test.path, test.text);
    expect(result.state).toBe("ready"); expect(result.links).toHaveLength(4);
    expect(result.hints.map((hint) => hint.diagnostic.reason)).toEqual(["missing-file", "missing-heading", "missing-block"]);
    expect(test.index.toCanonicalState()).toEqual(before);
    expect(test.index.getOutgoingNeighborCount(test.path)).toBe(1);
  });
  it.each(protectedBodySyntax)("protects %s even when an indexed range is supplied", async (_name, source) => {
    const current = source.replace("白云山", "[[Missing]]");
    const test = bodySetup("[[Missing]]"); const from = current.indexOf("[[Missing]]");
    const prefix = current.slice(0, from); const line = prefix.split("\n").length - 1;
    const column = from - (current.lastIndexOf("\n", from) + 1);
    const occurrence = { ...test.index.getSourceSnapshot(test.path)!.occurrences[0]!, position: { line, column, endLine: line, endColumn: column + 11, property: null, canvasNodeId: null } };
    test.index.replaceSourceSnapshot(test.path, { sourcePath: test.path, occurrences: [occurrence] }); test.bodies.set(test.path, current);
    expect((await test.service.source(test.path, current)).hints).toEqual([]);
  });
  it.each(ordinaryListBodySyntax)("retains normal list links: %s", async (source) => {
    const test = bodySetup(source.replace("白云山", "[[Missing]]"));
    expect((await test.service.source(test.path, test.text)).hints).toHaveLength(1);
  });
  it.each(["\t[[Missing]]", "- item\n\t~~~\n\t[[Missing]]\n\t~~~", ">\t~~~\n>\t[[Missing]]\n>\t~~~",
    "- outer\n\t- inner\n\t\t~~~\n\t\t[[Missing]]\n\t\t~~~", "- item\n\t<pre>\n\t[[Missing]]\n\t</pre>"])("preserves tab-expanded container protection: %s", async (text) => {
    const test = bodySetup(text); expect((await test.service.source(test.path, text)).hints).toEqual([]);
  });
  it.each(["text\t[[Missing]]", "- item\n\tcontinuation [[Missing]]", ">\tcontinuation [[Missing]]"])("keeps ordinary tab-separated body links: %s", async (text) => {
    const test = bodySetup(text); expect((await test.service.source(test.path, text)).hints).toHaveLength(1);
  });
  it.each(["~~~\n[[Missing]]\n~~~", "%%\n[[Missing]]\n%%", "%% [[Missing]]", "%%\n[[Missing]]", "---\nfield: '[[Missing]]'\n---", "<!-- [[Missing]] -->", "`[[Missing]]`", "$[[Missing]]$"])("protects non-body syntax: %s", async (text) => {
    const ranges = await extractMarkdownNonLinkExclusions(text); const from = text.indexOf("[[Missing]]");
    expect(ranges.some((range) => range.from <= from && range.to >= from + 11)).toBe(true);
    const test = bodySetup(text);
    expect((await test.service.source(test.path, text)).hints).toEqual([]);
  });
  it("rejects a stale same-offset link after an equal-length prefix becomes a code fence", async () => {
    const test = bodySetup("abc\n[[Missing]]"); const current = "```\n[[Missing]]";
    test.bodies.set(test.path, current);
    expect((await test.service.source(test.path, current)).hints).toEqual([]);
  });
  it("proves the same multiline Markdown link when its title uses editor-normalized line endings", async () => {
    const test = bodySetup('intro\r\n[label](Missing "first\r\nsecond")');
    const authored = await test.service.source(test.path, test.text);
    expect(authored.hints).toHaveLength(1);
    for (const newline of ["\n", "\r"]) {
      const buffer = test.text.replace(/\r\n/gu, newline);
      const projected = await test.service.source(test.path, buffer);
      expect(projected.hints).toHaveLength(1);
      const hint = projected.hints[0]!;
      expect(buffer.slice(hint.from, hint.to)).toBe(buffer.slice(buffer.indexOf("[label]")));
    }
  });
  it.each(['[first\nsecond](Missing)', '![label](Missing "first\nsecond")', '\\![label](Missing "first\nsecond")'])(
    "retains the parsed range for multiline labels, embeds and escaped image markers: %s", async (text) => {
      const test = bodySetup(text);
      const source = await test.service.source(test.path, text);
      expect(source.hints.map((hint) => text.slice(hint.from, hint.to))).toEqual([text.slice(text.startsWith("\\!") ? 2 : 0)]);
    },
  );
  it.each([
    '[unclosed [label](Missing "first\nsecond")',
    '[label](Missing "first\nsecond',
    '<pre>\n[label](Missing "first\nsecond")\n</pre>',
    '~~~\n[label](Missing "first\nsecond")\n~~~',
    '%%\n[label](Missing "first\nsecond")',
  ])("keeps incomplete or protected multiline Markdown out of body hints: %s", async (text) => {
    const test = bodySetup(text);
    expect((await test.service.source(test.path, text)).hints).toEqual([]);
  });
  it("rejects indexed multiline raw text that differs beyond line endings", async () => {
    const test = bodySetup('[label](Missing "first\r\nsecond")');
    const snapshot = test.index.getSourceSnapshot(test.path)!;
    const buffer = test.text.replace("\r\n", "\n");
    for (const stale of [buffer.replace("first", "First"), buffer.replace("\n", " "), buffer.replace("\n", "\n\n")]) {
      const occurrence = { ...snapshot.occurrences[0]!, raw: stale };
      const links = await test.port.proveSource(test.path, buffer, { ...snapshot, occurrences: [occurrence] }, new AbortController().signal);
      expect(links).toEqual([]);
    }
  });
  it("proves normalized CRLF coordinates and rejects changed raw text/cache/file identity", async () => {
    const test = bodySetup("🌤️\r\n[[Missing]]");
    expect((await test.service.source(test.path, test.text.replace(/\r\n/gu, "\n"))).hints[0]?.from).toBe(4);
    test.service.invalidate(); expect((await test.service.source(test.path, "Other\n[[Missing]]")).state).toBe("pending");
    const read = vi.spyOn(test.app.vault, "cachedRead").mockImplementation(async () => { test.caches.set(test.path, {}); return test.text; });
    expect((await test.port.proveSource(test.path, test.text, test.index.getSourceSnapshot(test.path)!, new AbortController().signal))).toBeNull(); read.mockRestore();
  });
  it("does not confirm missing targets while metadata is pending or the target has appeared", async () => {
    const test = bodySetup("[[Missing]] [[Target#Heading]]"); const source = await test.service.source(test.path, test.text);
    test.pending.add("Target.md"); expect(test.port.isConfirmed(source.links[1]!)).toBe(false);
    test.files.set("Missing.md", test.files.get("Target.md")!); expect(test.port.isConfirmed(source.links[0]!)).toBe(false);
    delete test.app.metadataCache.unresolvedLinks[test.path]; test.files.delete("Missing.md"); expect(test.port.isConfirmed(source.links[0]!)).toBe(false);
    test.pending.add(test.path); expect(await test.port.proveSource(test.path, test.text, test.index.getSourceSnapshot(test.path)!, new AbortController().signal)).toBeNull();
  });
  it("uses fragment-free extension-normalized host resolution keys only for missing files", async () => {
    const test = bodySetup("[[Missing#Heading]] [[Missing#^block]] [[Missing.md#Heading]] [[Folder/Other.MD#^block]] [[Target#Heading]]");
    expect(test.app.metadataCache.unresolvedLinks[test.path]).toEqual({ Missing: 1, "Folder/Other": 1 });
    const source = await test.service.source(test.path, test.text);
    expect(source.hints.map((hint) => hint.diagnostic.reason)).toEqual(["missing-file", "missing-file", "missing-file", "missing-file", "missing-heading"]);
    delete test.app.metadataCache.unresolvedLinks[test.path]!.Missing;
    expect(source.links.slice(0, 3).map((link) => test.port.isConfirmed(link))).toEqual([false, false, false]);
    // Existing-file subpaths use target metadata, never the missing-file resolution map.
    test.app.metadataCache.unresolvedLinks[test.path] = {};
    expect(test.port.isConfirmed(source.links[4]!)).toBe(true);
    for (const [input, output] of [["Missing.MD#Heading", "Missing"], ["Folder/Missing.md#^block", "Folder/Missing"],
      [".md#Heading", ".md"], ["Missing.md.#Heading", "Missing.md."], ["other.pdf#Heading", "other.pdf"]]) expect(bodyUnresolvedKey(input!)).toBe(output);
  });
  it("rejects missing proof evidence while preserving literal and encoded destinations", async () => {
    const test = bodySetup(); const abort = new AbortController(); abort.abort();
    expect(await test.port.proveSource(test.path, test.text, test.index.getSourceSnapshot(test.path)!, abort.signal)).toBeNull();
    test.caches.delete(test.path); expect((await test.service.source(test.path, test.text)).state).toBe("pending");
    expect(bodySourceRange("x", [0], null)).toBeNull();
    expect(bodySourceRange("x", [0], { line: 0, column: -1, endLine: 0, endColumn: 1, property: null, canvasNodeId: null })).toBeNull();
    // A Vault filename is not necessarily URI-encoded: %GG can be literal text.
    expect(canonicalBodyDestination("%GG")).toBe('["%GG",""]');
    expect(canonicalBodyDestination("Target%23Heading", true)).toBe('["Target","#Heading"]');
  });
});
