import { isMarkdownExtension } from "../../core/file-types";
import { parseLinktext, resolveSubpath, type App } from "obsidian";
import type { LinkOccurrence, SourcePosition, SourceSnapshot } from "../../core/model";
import type { BodyLinkPort, ProvenBodyLink } from "../../features/body-links/body-link-service";
import { WorkScheduler, yieldBrowserTask } from "../../scheduling/work-scheduler";
import { parseMarkdownSourceAsync, sourceLineStarts } from "./explicit-link-parser";
import { extractProvenMarkdownNonLinkExclusions } from "./body-link-syntax";

export function normalizedBodyText(text: string): string { return text.replace(/\r\n|\r/gu, "\n"); }

export function bodySourceRange(text: string, starts: readonly number[], position: SourcePosition | null): { from: number; to: number } | null {
  if (position?.line == null || position.column === null || position.endLine === null || position.endColumn === null ||
    position.property !== null || position.canvasNodeId !== null) return null;
  if (![position.line, position.column, position.endLine, position.endColumn].every((value) => Number.isInteger(value) && value >= 0)) return null;
  const start = starts[position.line]; const end = starts[position.endLine];
  if (start === undefined || end === undefined) return null;
  const from = start + position.column; const to = end + position.endColumn;
  return from >= start && to > from && to <= text.length && from <= (starts[position.line + 1] ?? text.length) &&
    to <= (starts[position.endLine + 1] ?? text.length) ? { from, to } : null;
}

export function canonicalBodyDestination(value: string, uriEncoded = false): string | null {
  let destination = value;
  if (uriEncoded && value.includes("%")) {
    try { destination = decodeURIComponent(value); } catch { /* The Vault destination can contain a literal percent sign. */ }
  }
  try {
    const parsed = parseLinktext(destination);
    return JSON.stringify([parsed.path.trim(), parsed.subpath]);
  } catch { return null; }
}

/** The indexed path and subpath are the host resolver inputs. Preserve both verbatim. */
export function indexedBodyDestination(occurrence: LinkOccurrence): string {
  return JSON.stringify([occurrence.linkpath, occurrence.subpath ?? ""]);
}

/** Public resolution-map keys omit fragments and a Markdown extension on the basename. */
export function bodyUnresolvedKey(linktext: string): string {
  const marker = linktext.indexOf("#");
  const path = marker < 0 ? linktext : linktext.slice(0, marker);
  const basename = path.slice(path.lastIndexOf("/") + 1); const dot = basename.lastIndexOf(".");
  return dot > 0 && basename.slice(dot + 1).toLowerCase() === "md" ? path.slice(0, -3) : path;
}

function referenceLabel(raw: string, embedded: boolean): string | null {
  const text = embedded ? raw.slice(1) : raw;
  if (text.startsWith("[[") && text.endsWith("]]")) {
    const inside = text.slice(2, -2);
    const pipe = inside.indexOf("|");
    return pipe < 0 ? inside : inside.slice(pipe + 1);
  }
  const label = /^\[([^\]\r\n]*)\]\(/u.exec(text)?.[1];
  return label ?? null;
}

export class ObsidianBodyLinkPort implements BodyLinkPort {
  public constructor(private readonly app: App, private readonly metadataReady: (path: string) => boolean = () => true) {}

  public async proveSource(path: string, text: string, snapshot: SourceSnapshot, signal: AbortSignal): Promise<readonly ProvenBodyLink[] | null> {
    const file = this.app.vault.getFileByPath(path);
    const cache = file === null ? null : this.app.metadataCache.getFileCache(file);
    if (signal.aborted || !isMarkdownExtension(file?.extension) || cache === null || !this.metadataReady(path)) return null;
    const raw = await this.app.vault.cachedRead(file);
    if (signal.aborted || normalizedBodyText(raw) !== normalizedBodyText(text) || this.app.metadataCache.getFileCache(file) !== cache) return null;
    const scheduler = new WorkScheduler({ yieldControl: async () => {
      if (signal.aborted) throw new Error("Body source proof cancelled.");
      await yieldBrowserTask();
      if (signal.aborted) throw new Error("Body source proof cancelled.");
    } });
    const { references, syntaxRanges, lines, inlineLinks } = await parseMarkdownSourceAsync(text, scheduler, "skip");
    const exclusions = await extractProvenMarkdownNonLinkExclusions(text, scheduler, lines, syntaxRanges, inlineLinks);
    if (signal.aborted || this.app.metadataCache.getFileCache(file) !== cache) return null;
    const byRange = new Map(references.map((reference) => [`${reference.startOffset}:${reference.endOffset}`, reference]));
    const protectedRanges = [...exclusions].sort((left, right) => left.from - right.from);
    const merged: { from: number; to: number }[] = [];
    for (const range of protectedRanges) {
      const last = merged.at(-1);
      if (last !== undefined && range.from <= last.to) last.to = Math.max(last.to, range.to);
      else merged.push({ ...range });
    }
    const protectedAt = (from: number, to: number): boolean => {
      let low = 0; let high = merged.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (merged[middle]!.to <= from) low = middle + 1; else high = middle;
      }
      return (merged[low]?.from ?? Infinity) < to;
    };
    const starts = sourceLineStarts(lines);
    const links: ProvenBodyLink[] = [];
    for (const occurrence of snapshot.occurrences) {
      const pause = scheduler.checkpoint(); if (pause !== null) await pause;
      if (occurrence.kind !== "markdown-link" && occurrence.kind !== "markdown-embed") continue;
      const range = bodySourceRange(text, starts, occurrence.position);
      if (range === null || protectedAt(range.from, range.to)) continue;
      const reference = byRange.get(`${range.from}:${range.to}`);
      if (reference === undefined || reference.raw !== text.slice(range.from, range.to) ||
        (reference.raw !== occurrence.raw && normalizedBodyText(reference.raw) !== normalizedBodyText(occurrence.raw)) ||
        reference.embedded !== (occurrence.kind === "markdown-embed")) continue;
      const destination = indexedBodyDestination(occurrence);
      const wiki = reference.raw.startsWith("[[", reference.embedded ? 1 : 0);
      // Source fallback retains the literal token. Native Markdown cache entries may decode it once.
      if (canonicalBodyDestination(reference.linktext) !== destination &&
        (wiki || canonicalBodyDestination(reference.linktext, true) !== destination)) continue;
      links.push({ ...range, occurrence, label: referenceLabel(reference.raw, reference.embedded), embedded: reference.embedded });
    }
    return signal.aborted || this.app.vault.getFileByPath(path) !== file || this.app.metadataCache.getFileCache(file) !== cache ? null : links;
  }

  public isConfirmed(link: ProvenBodyLink): boolean {
    const { occurrence } = link;
    if (occurrence.destinationKind !== "internal" || !this.metadataReady(occurrence.sourcePath)) return false;
    const target = occurrence.linkpath.length === 0 ? this.app.vault.getFileByPath(occurrence.sourcePath)
      : this.app.metadataCache.getFirstLinkpathDest(occurrence.linkpath, occurrence.sourcePath);
    if (occurrence.fileStatus === "missing") {
      // Public source resolution maps also work when the initial global event preceded enablement.
      const unresolved = this.app.metadataCache.unresolvedLinks?.[occurrence.sourcePath];
      // Cache destinations are already decoded by the host; the source Markdown
      // may still contain URI escapes, so use the same path as the resolver.
      return target === null && (unresolved?.[bodyUnresolvedKey(occurrence.linkpath)] ?? 0) > 0;
    }
    if (occurrence.fileStatus !== "resolved" || target === null || !this.metadataReady(target.path) || target.path !== occurrence.targetPath ||
      !isMarkdownExtension(target.extension) || occurrence.subpath === null) return false;
    const cache = this.app.metadataCache.getFileCache(target);
    return cache !== null && resolveSubpath(cache, occurrence.subpath) === null &&
      (occurrence.subpathStatus === "missing-heading" || occurrence.subpathStatus === "missing-block");
  }
}
