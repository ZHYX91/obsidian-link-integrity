import type { FileRecord, SourceSnapshot } from "../../core/model";
import {
  makeFileLookupKeys,
  normalizeVaultPath,
} from "../../core/model";
import { AtomicLinkIndexStore } from "./atomic-store";
import type { LinkIndexPort, SourceEvent } from "./ports";
import { raceWithAbort } from "./cancellation";
import { WorkScheduler, type WorkSchedulerOptions } from "../../scheduling/work-scheduler";
import type { IndexChanges } from "../../core/link-index";
import { consumeSteps } from "./consume-steps";

interface CoalescedEvents {
  readonly directPaths: ReadonlySet<string>;
  readonly changedTargetPaths: ReadonlySet<string>;
  readonly modifiedPaths: ReadonlySet<string>;
  readonly namespaceChanged: boolean;
  readonly allMetadataResolved: boolean;
}

interface FileRecordUpdate {
  readonly path: string;
  readonly file: FileRecord | null;
}

interface SnapshotBuild {
  readonly sourcePath: string;
  readonly snapshot: SourceSnapshot | null;
}

export interface IncrementalIndexOptions extends WorkSchedulerOptions {
  readonly concurrency?: number;
  readonly signal?: AbortSignal;
  readonly now?: () => number;
  readonly onPendingEventCountChange?: (count: number) => void;
  readonly onBatchComplete?: (diagnostics: IncrementalBatchDiagnostics) => void;
  readonly onChanges?: (changes: IndexChanges) => void;
}

export interface IncrementalBatchDiagnostics {
  readonly completedAt: number;
  readonly durationMs: number;
  readonly eventCount: number;
  readonly affectedSourceCount: number;
}

export class IncrementalIndexController {
  private active = false;
  private lifecycleEpoch = 0;
  private lifecycleController: AbortController | null = null;
  private lifecycleSignal: AbortSignal | undefined;
  private detachCallerAbort: (() => void) | null = null;
  private queuedEvents: SourceEvent[] = [];
  private failedBatch: { readonly events: readonly SourceEvent[]; readonly error: unknown } | null = null;
  private drainPromise: Promise<void> | null = null;
  private readonly concurrency: number;
  private readonly now: () => number;
  private readonly options: IncrementalIndexOptions;
  private activeEventCount = 0;

  public constructor(
    private readonly port: LinkIndexPort,
    private readonly store: AtomicLinkIndexStore,
    options: IncrementalIndexOptions = {},
  ) {
    this.options = options;
    this.concurrency = Math.max(1, Math.floor(options.concurrency ?? 4));
    this.now = options.now ?? Date.now;
  }

  public get epoch(): number {
    return this.lifecycleEpoch;
  }

  public get pendingEventCount(): number {
    return (this.failedBatch?.events.length ?? 0) + this.queuedEvents.length + this.activeEventCount;
  }

  public start(): void {
    if (this.active) return;
    this.active = true;
    this.lifecycleEpoch += 1;
    const controller = new AbortController();
    this.lifecycleController = controller;
    this.lifecycleSignal = controller.signal;
    const callerSignal = this.options.signal;
    if (callerSignal === undefined) return;
    const forwardAbort = (): void => {
      this.detachCallerAbort?.();
      this.detachCallerAbort = null;
      controller.abort(callerSignal.reason);
    };
    if (callerSignal.aborted) {
      forwardAbort();
    } else {
      // Supported mobile WebViews can lack AbortSignal.any.
      callerSignal.addEventListener("abort", forwardAbort, { once: true });
      this.detachCallerAbort = () => callerSignal.removeEventListener("abort", forwardAbort);
    }
  }

  public stop(): void {
    if (!this.active) return;
    this.active = false;
    this.lifecycleEpoch += 1;
    this.detachCallerAbort?.();
    this.detachCallerAbort = null;
    this.lifecycleController?.abort(new Error("Incremental indexing stopped."));
    this.queuedEvents = [];
    this.failedBatch = null;
    this.activeEventCount = 0;
    this.notifyPendingEventCount();
  }

  public enqueue(eventInput: SourceEvent): void {
    if (!this.active) throw new Error("Incremental index controller is not active.");
    const event = normalizeEvent(eventInput);
    this.queuedEvents.push(event);
    this.notifyPendingEventCount();
    this.scheduleDrain();
  }

  public async whenIdle(): Promise<void> {
    while (this.drainPromise !== null || this.queuedEvents.length > 0) {
      const pending = this.drainPromise;
      if (pending === null) {
        this.scheduleDrain();
        continue;
      }
      await pending;
    }
    // Parked work is quiescent, but the index has not caught up.
    if (this.failedBatch !== null) throw this.failedBatch.error;
  }

  private scheduleDrain(): void {
    if (this.drainPromise !== null || !this.active) return;
    this.drainPromise = Promise.resolve()
      .then(async () => this.drain())
      .finally(() => {
        this.drainPromise = null;
        if (this.active && this.queuedEvents.length > 0) this.scheduleDrain();
      });
  }

  private async drain(): Promise<void> {
    while (this.active && this.queuedEvents.length > 0) {
      const epoch = this.lifecycleEpoch;
      const events = this.failedBatch === null ? this.queuedEvents : [...this.failedBatch.events, ...this.queuedEvents];
      this.failedBatch = null;
      this.queuedEvents = [];
      this.activeEventCount = events.length;
      this.notifyPendingEventCount();
      const startedAt = this.now();
      try {
        const affectedSourceCount = await this.applyBatch(coalesceEvents(events));
        if (affectedSourceCount === null && this.isCurrentEpoch(epoch)) {
          this.queuedEvents = events.concat(this.queuedEvents);
        }
        if (affectedSourceCount !== null && this.isCurrentEpoch(epoch)) {
          const completedAt = this.now();
          this.safelyNotify(() => this.options.onBatchComplete?.(Object.freeze({
            completedAt,
            durationMs: Math.max(0, completedAt - startedAt),
            eventCount: events.length,
            affectedSourceCount,
          })));
        }
      } catch (error) {
        // Retain the whole atomic batch. Only a newly queued event retries it.
        if (this.isCurrentEpoch(epoch)) {
          // Coalescing is order-independent. Repeated edits of one path must
          // not grow the retained batch while a source remains invalid.
          const unique = new Map(events.map((event) => [JSON.stringify(event), event]));
          this.failedBatch = { events: [...unique.values()], error };
        }
        return;
      } finally {
        this.activeEventCount = 0;
        this.notifyPendingEventCount();
      }
    }
  }

  private async applyBatch(events: CoalescedEvents): Promise<number | null> {
    const epoch = this.lifecycleEpoch;
    if (!this.isCurrentEpoch(epoch)) return null;
    const signal = this.lifecycleSignal;
    const index = this.store.current;
    const indexVersion = index.version;
    const scheduler = new WorkScheduler(this.options);
    const affectedPaths = new Set(events.directPaths);
    const changedTargetPaths = new Set(events.changedTargetPaths);
    let nextFiles: readonly FileRecord[] | null = null;
    let fileRecordUpdates: readonly FileRecordUpdate[] = [];

    if (events.namespaceChanged) {
      const previousFiles = index.files;
      nextFiles = await raceWithAbort(this.port.listFiles(scheduler), signal);
      if (!this.isCurrentEpoch(epoch)) return null;
      const changedLookupKeys = await getChangedLookupKeys(previousFiles, nextFiles, scheduler);
      const changedKeys = new Set(changedLookupKeys);
      await addPaths(affectedPaths, index.iterateSourcePathsByLookupKeys(changedLookupKeys), scheduler);
      for (const file of nextFiles) {
        // A registry scan can see new heading/block metadata before the target's
        // own modify event. Consume the fingerprint and its invalidation together.
        const previous = index.getFile(file.path);
        if (previous !== null && previous.targetFingerprint !== file.targetFingerprint) {
          changedTargetPaths.add(file.path);
          affectedPaths.add(file.path);
        }
        if (file.lookupKeys.some((key) => changedKeys.has(key))) {
          affectedPaths.add(file.path);
        }
        const pause = scheduler.checkpoint();
        if (pause !== null) await pause;
      }
    } else if (events.directPaths.size > 0 && !events.allMetadataResolved) {
      const updates: FileRecordUpdate[] = [];
      for (const path of events.directPaths) {
        updates.push({ path, file: await raceWithAbort(this.port.getFileRecord(path), signal) });
        const pause = scheduler.checkpoint();
        if (pause !== null) await pause;
        if (!this.isCurrentEpoch(epoch)) return null;
      }
      fileRecordUpdates = updates;
      if (!this.isCurrentEpoch(epoch)) return null;
      for (const update of fileRecordUpdates) {
        const before = index.getFile(update.path);
        const changedLookupKeys = await getChangedLookupKeys(
          before === null ? [] : [before],
          update.file === null ? [] : [update.file],
          scheduler,
        );
        await addPaths(affectedPaths, index.iterateSourcePathsByLookupKeys(changedLookupKeys), scheduler);
        if (update.file !== null && changedLookupKeys.some((key) =>
          update.file?.lookupKeys.includes(key) === true)) {
          affectedPaths.add(update.file.path);
        }
      }
    }

    const updatesByPath = new Map(fileRecordUpdates.map((update) => [update.path, update.file]));
    for (const targetPath of changedTargetPaths) {
      const before = index.getFile(targetPath);
      const after = updatesByPath.get(targetPath);
      const targetUnchanged = !events.namespaceChanged && events.modifiedPaths.has(targetPath) &&
        before?.targetFingerprint != null && after?.targetFingerprint != null &&
        before.targetFingerprint === after.targetFingerprint;
      if (!targetUnchanged) {
        await addPaths(affectedPaths, index.iterateSourcePathsByTargetPath(targetPath), scheduler);
        await addPaths(affectedPaths, index.iterateSourcePathsByLookupKeys(makeFileLookupKeys(targetPath)), scheduler);
      }
      const pause = scheduler.checkpoint();
      if (pause !== null) await pause;
    }

    if (events.allMetadataResolved) {
      if (!this.isCurrentEpoch(epoch)) return null;
      nextFiles ??= await raceWithAbort(this.port.listFiles(scheduler), signal);
      for (const file of nextFiles ?? index.files) affectedPaths.add(file.path);
    }

    const nextPaths = nextFiles === null ? null : new Set<string>();
    if (nextPaths !== null) {
      for (const file of nextFiles ?? []) {
        const path = normalizeVaultPath(file.path);
        if (nextPaths.has(path)) throw new Error(`Duplicate file path: ${path}`);
        nextPaths.add(path);
        const pause = scheduler.checkpoint();
        if (pause !== null) await pause;
      }
    }
    const availableSourcePaths = {
      has: (path: string): boolean => nextPaths?.has(path) ??
        (updatesByPath.has(path) ? updatesByPath.get(path) !== null : index.hasFile(path)),
    };
    const builds = await this.buildSnapshots(
      Array.from(affectedPaths),
      availableSourcePaths,
      epoch,
      scheduler,
      signal,
    );
    if (!this.isCurrentEpoch(epoch)) return null;
    const dependencyPaths = new Set(affectedPaths);
    const dependencyKeys = new Set<string>();
    for (const build of builds) {
      for (const occurrence of build.snapshot?.occurrences ?? []) {
        if (occurrence.targetPath !== null) dependencyPaths.add(occurrence.targetPath);
        dependencyKeys.add(occurrence.lookupKey);
        const pause = scheduler.checkpoint();
        if (pause !== null) await pause;
      }
    }
    const staging = index.fork();
    if (nextFiles !== null) {
      fileRecordUpdates = [
        ...Array.from(index.iterateFiles())
          .filter((file) => !availableSourcePaths.has(file.path))
          .map((file) => ({ path: file.path, file: null })),
        ...nextFiles.map((file) => ({ path: file.path, file })),
      ];
    }
    for (const update of fileRecordUpdates) {
      // Remove source contributions in slices before changing its registry entry.
      if (update.file === null) {
        await consumeSteps(staging.replaceSourceSnapshotSteps(update.path, null), scheduler, () => this.isCurrentEpoch(epoch));
      }
      staging.replaceFileRecord(update.path, update.file);
      const pause = scheduler.checkpoint();
      if (pause !== null) await pause;
      if (!this.isCurrentEpoch(epoch)) return null;
    }
    for (const build of builds) {
      await consumeSteps(staging.replaceSourceSnapshotSteps(build.sourcePath, build.snapshot), scheduler, () => this.isCurrentEpoch(epoch));
      if (!this.isCurrentEpoch(epoch)) return null;
    }
    // A yield can admit new events, a settings policy change, or a lifecycle change.
    // Never expose an obsolete or partially reduced staging index.
    // The drain is serial. Every queued event arrived after this batch was taken.
    const conflictingEvent = this.queuedEvents.some((event) =>
      event.type !== "modify" || dependencyPaths.has(event.path) ||
      makeFileLookupKeys(event.path).some((key) => dependencyKeys.has(key)));
    if (!this.isCurrentEpoch(epoch) || conflictingEvent ||
      this.store.current !== index || index.version !== indexVersion) return null;
    this.store.publish(staging);
    this.safelyNotify(() => this.options.onChanges?.(staging.changes));
    return builds.length;
  }

  private notifyPendingEventCount(): void {
    this.safelyNotify(() => this.options.onPendingEventCountChange?.(this.pendingEventCount));
  }

  private safelyNotify(notify: () => void): void {
    try {
      notify();
    } catch {
      // Diagnostics are observational and must never interrupt indexing.
    }
  }

  private async buildSnapshots(
    sourcePaths: readonly string[],
    availableSourcePaths: { readonly has: (path: string) => boolean },
    epoch: number,
    scheduler: WorkScheduler,
    signal: AbortSignal | undefined,
  ): Promise<readonly SnapshotBuild[]> {
    const builds: SnapshotBuild[] = [];
    let nextIndex = 0;
    const worker = async (): Promise<void> => {
      while (this.isCurrentEpoch(epoch) && nextIndex < sourcePaths.length) {
        const pathIndex = nextIndex;
        nextIndex += 1;
        const sourcePath = sourcePaths[pathIndex];
        if (sourcePath === undefined) continue;
        const built = availableSourcePaths.has(sourcePath)
          ? await raceWithAbort(
            this.port.buildSourceSnapshot(sourcePath, scheduler),
            signal,
          )
          : null;
        if (!this.isCurrentEpoch(epoch)) return;
        builds[pathIndex] = { sourcePath, snapshot: built };
        const pause = scheduler.checkpoint();
        if (pause !== null) await pause;
      }
    };
    await Promise.all(Array.from(
      { length: Math.min(this.concurrency, Math.max(1, sourcePaths.length)) },
      worker,
    ));
    return builds;
  }

  private isCurrentEpoch(epoch: number): boolean {
    return this.active && this.lifecycleEpoch === epoch &&
      this.lifecycleSignal?.aborted !== true;
  }
}

function normalizeEvent(event: SourceEvent): SourceEvent {
  if (event.type === "rename") {
    return {
      type: "rename",
      oldPath: normalizeVaultPath(event.oldPath),
      path: normalizeVaultPath(event.path),
    };
  }
  if (event.type === "metadata-resolved") {
    return event.path === null
      ? event
      : { type: "metadata-resolved", path: normalizeVaultPath(event.path) };
  }
  return { type: event.type, path: normalizeVaultPath(event.path) };
}

function coalesceEvents(events: readonly SourceEvent[]): CoalescedEvents {
  const directPaths = new Set<string>();
  const changedTargetPaths = new Set<string>();
  const modifiedPaths = new Set<string>();
  const resolvedPaths = new Set<string>();
  let namespaceChanged = false;
  let allMetadataResolved = false;
  for (const event of events) {
    if (event.type === "rename") {
      directPaths.add(event.oldPath);
      directPaths.add(event.path);
      changedTargetPaths.add(event.oldPath);
      changedTargetPaths.add(event.path);
      namespaceChanged = true;
    } else if (event.type === "metadata-resolved") {
      if (event.path === null) allMetadataResolved = true;
      else {
        directPaths.add(event.path);
        changedTargetPaths.add(event.path);
        resolvedPaths.add(event.path);
      }
    } else {
      directPaths.add(event.path);
      changedTargetPaths.add(event.path);
      if (event.type === "modify") modifiedPaths.add(event.path);
      else namespaceChanged = true;
    }
  }
  // A targeted resolver notification wins over a coincident ordinary edit.
  for (const path of resolvedPaths) modifiedPaths.delete(path);
  return {
    directPaths,
    changedTargetPaths,
    modifiedPaths,
    namespaceChanged,
    allMetadataResolved,
  };
}

async function getChangedLookupKeys(
  previousFiles: readonly FileRecord[],
  nextFiles: readonly FileRecord[],
  scheduler: WorkScheduler,
): Promise<readonly string[]> {
  const previous = new Map<string, FileRecord>();
  const next = new Map<string, FileRecord>();
  for (const [files, map] of [[previousFiles, previous], [nextFiles, next]] as const) {
    for (const file of files) {
      map.set(file.path, file);
      const pause = scheduler.checkpoint();
      if (pause !== null) await pause;
    }
  }
  const changed = new Set<string>();
  for (const path of new Set([...previous.keys(), ...next.keys()])) {
    const pause = scheduler.checkpoint();
    if (pause !== null) await pause;
    const before = previous.get(path);
    const after = next.get(path);
    if (before !== undefined && after !== undefined && sameLookupKeys(before, after)) continue;
    for (const key of before?.lookupKeys ?? []) changed.add(key);
    for (const key of after?.lookupKeys ?? []) changed.add(key);
    if (before === undefined || after === undefined) {
      for (const key of makeFileLookupKeys(path)) changed.add(key);
    }
  }
  return Array.from(changed);
}

function sameLookupKeys(left: FileRecord, right: FileRecord): boolean {
  if (left.lookupKeys.length !== right.lookupKeys.length) return false;
  const rightKeys = new Set(right.lookupKeys);
  return left.lookupKeys.every((key) => rightKeys.has(key));
}

async function addPaths(target: Set<string>, values: Iterable<string>, scheduler: WorkScheduler): Promise<void> {
  for (const value of values) {
    target.add(value);
    const pause = scheduler.checkpoint();
    if (pause !== null) await pause;
  }
}
