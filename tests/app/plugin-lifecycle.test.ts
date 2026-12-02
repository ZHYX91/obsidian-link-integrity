import { MarkdownView, Notice, TFile, TFolder, type Command, type Editor, type MarkdownFileInfo } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";

import LinkIntegrityPlugin from "../../src/app/plugin";
import { ObsidianLinkIndexPort } from "../../src/adapters/obsidian";
import { createInitialSidebarState } from "../../src/app/sidebar-view";
import {
  createOccurrenceId,
  occurrenceIdMatches,
} from "../../src/core/occurrence-identity";
import { createDefaultSettings } from "../../src/shared/settings";
import { createTranslator } from "../../src/shared/i18n";
import type { BrokenLinkResult, IndexStatus, SidebarViewState } from "../../src/ui/sidebar";
import type { BodyLinkRuntime } from "../../src/app/body-link-runtime";
import type { LinkIndexCoordinator } from "../../src/features/index";
import { WorkScheduler } from "../../src/scheduling/work-scheduler";
import { bodySetup } from "../helpers/body-links";

// Lifecycle tests inject a Vault without persistent storage.
vi.mock("../../src/adapters/obsidian/settings-data", () => ({
  processSettingsData: async (plugin: LinkIntegrityPlugin, update: (raw: unknown) => { result: unknown }) =>
    update(await plugin.loadData()).result,
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("plugin index lifecycle", () => {
  it.each(["disabled", "repurposed"] as const)("does not reveal a %s pane after a deferred sidebar open", async (reason) => {
    let finish!: () => void;
    const leaf = {
      setViewState: vi.fn(() => new Promise<void>((resolve) => { finish = resolve; })),
      getViewState: () => ({ type: reason === "repurposed" ? "markdown" : "link-integrity-results" }),
    };
    const app = { workspace: { getLeavesOfType: () => [], getRightLeaf: () => leaf, revealLeaf: vi.fn() } };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    const opening = plugin.activateView();
    if (reason === "disabled") plugin.onunload();
    finish();
    await opening;
    expect(app.workspace.revealLeaf).not.toHaveBeenCalled();
  });

  it("ignores settings that finish loading after the plugin has been disabled", async () => {
    const app = { vault: { on: vi.fn() }, workspace: { getLeavesOfType: () => [], onLayoutReady: vi.fn() } };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    let finish!: (data: unknown) => void;
    vi.spyOn(plugin, "loadData").mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const commands = vi.spyOn(plugin, "addCommand");
    const opening = plugin.onload();
    plugin.onunload();
    finish(createDefaultSettings());
    await opening;
    expect(commands).not.toHaveBeenCalled();
    expect(app.vault.on).not.toHaveBeenCalled();
    expect(app.workspace.onLayoutReady).not.toHaveBeenCalled();
  });

  it("refreshes registered command names without replacing callbacks or registering again", async () => {
    vi.useFakeTimers();
    const view = new MarkdownView(null as never);
    Object.assign(view, { file: createMockFile("Current.MD", 1), getMode: () => "source" });
    let activeView: MarkdownView | null = view;
    const app = {
      vault: { getFiles: () => [], getFileByPath: () => null, on: () => ({}) },
      metadataCache: { getFileCache: () => null, getFirstLinkpathDest: () => null,
        on: () => ({}), offref: () => undefined },
      workspace: { getLeavesOfType: () => [], onLayoutReady: () => undefined,
        getActiveViewOfType: () => activeView },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    const defaults = createDefaultSettings();
    vi.spyOn(plugin, "loadData").mockResolvedValue({
      ...defaults, general: { ...defaults.general, locale: "en" },
    });
    vi.spyOn(plugin, "saveData").mockResolvedValue();
    const supplied = new Map<string, Command>();
    const registered = new Map<string, Command>();
    const addCommand = vi.spyOn(plugin, "addCommand").mockImplementation((input) => {
      supplied.set(input.id, input);
      const command = { ...input };
      registered.set(command.id, command);
      return command;
    });
    await plugin.onload();
    const runtime = (plugin as unknown as PluginRuntimeInspection).bodyLinks;
    const current = vi.spyOn(runtime, "current").mockResolvedValue();
    const preview = vi.spyOn(runtime, "preview").mockResolvedValue();
    const command = registered.get("broken-links-current-note")!;
    const callback = command.checkCallback!;
    try {
      for (const locale of ["en", "zh-CN", "ja", "ar", "en"] as const) {
        plugin.updateSettings({ ...plugin.getSettings(),
          general: { ...plugin.getSettings().general, locale } });
        const { t } = createTranslator(locale, "en");
        expect(registered.get("open-results")!.name).toBe(t("command.openSidebar"));
        expect(registered.get("rebuild-link-index")!.name).toBe(t("command.rebuildIndex"));
        expect(command.name).toBe(t("body.command"));
        expect(supplied.get(command.id)!.name).toBe("Diagnose broken links in the current note");
        expect(addCommand).toHaveBeenCalledTimes(3);
        expect(command.checkCallback).toBe(callback);
        expect(callback(true)).toBe(true);
        expect(callback(false)).toBe(true);
        expect(current).toHaveBeenLastCalledWith(view.editor, view);
      }
      expect(current).toHaveBeenCalledTimes(5);
      Object.assign(view, { getMode: () => "preview" });
      expect(callback(false)).toBe(true);
      expect(preview).toHaveBeenCalledExactlyOnceWith(view);
      activeView = null;
      expect(callback(true)).toBe(false);
      activeView = view;
    } finally {
      plugin.onunload();
    }
    const finalName = command.name;
    plugin.updateSettings({ ...plugin.getSettings(),
      general: { ...plugin.getSettings().general, locale: "zh-CN" } });
    runtime.refreshCommandName();
    runtime.register(plugin);
    expect(command.name).toBe(finalName);
    expect(addCommand).toHaveBeenCalledTimes(3);
    expect(callback(true)).toBe(false);
    expect(callback(false)).toBe(false);
    expect(current).toHaveBeenCalledTimes(5);
    expect(preview).toHaveBeenCalledTimes(1);
  });

  it("keeps the runtime dormant until an on-demand index is requested", async () => {
    vi.useFakeTimers();
    const file = createMockFile("A.md", 1);
    const vaultEvents = new TestEvents();
    const metadataEvents = new TestEvents();
    let layoutReady: (() => void) | null = null;
    let snapshotBuildCount = 0;
    const app = {
      vault: {
        cachedRead: async () => "",
        getFileByPath: (path: string) => path === file.path ? file : null,
        getFiles: () => [file],
        on: vaultEvents.on,
      },
      metadataCache: {
        getFileCache: () => {
          snapshotBuildCount += 1;
          return { links: [], embeds: [], frontmatterLinks: [] };
        },
        getFirstLinkpathDest: () => null,
        on: metadataEvents.on,
        offref: metadataEvents.offref,
      },
      workspace: {
        getLeavesOfType: () => [],
        onLayoutReady: (callback: () => void) => {
          layoutReady = callback;
        },
      },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    const defaults = createDefaultSettings();
    vi.spyOn(plugin, "loadData").mockResolvedValue({
      ...defaults,
      general: { ...defaults.general, scanOnStartup: false },
      ignoreRules: [{
        id: "dormant-occurrence",
        enabled: true,
        scope: "ignore-occurrence",
        matcher: {
          kind: "occurrence-id",
          value: testOccurrenceId("Dormant.md"),
        },
        createdAt: 1,
        note: "",
      }],
    });

    await plugin.onload();
    expect(layoutReady).not.toBeNull();
    (layoutReady as (() => void) | null)?.();
    await Promise.resolve();
    expect(metadataEvents.listenerCount("resolved")).toBe(0);
    expect(metadataEvents.listenerCount("resolve")).toBe(0);
    expect(metadataEvents.listenerCount("changed")).toBe(0);
    expect(metadataEvents.listenerCount("deleted")).toBe(0);
    expect(vaultEvents.listenerCount("modify")).toBe(0);
    expect(vaultEvents.listenerCount("rename")).toBe(1);

    const runtime = plugin as unknown as PluginRuntimeInspection;
    expect(runtime.query.getSnapshot().status.state).toBe("idle");
    expect(runtime.coordinator.store.generation).toBe(0);
    vaultEvents.emit("rename", createMockFile("Moved.md", 2), "Dormant.md");
    const dormantRule = plugin.getSettings().ignoreRules[0];
    expect(occurrenceIdMatches(
      dormantRule?.matcher.value ?? "",
      testOccurrenceId("Moved.md"),
    )).toBe(true);
    vaultEvents.emit("modify", file);
    await Promise.resolve();
    expect(snapshotBuildCount).toBe(0);
    expect(runtime.coordinator.store.generation).toBe(0);

    const indexing = plugin.ensureIndex();
    expect(plugin.ensureIndex()).toBe(indexing);
    expect(vaultEvents.listenerCount("modify")).toBe(1);
    expect(metadataEvents.listenerCount("resolved")).toBe(1);
    metadataEvents.emit("resolved");
    await indexing;
    expect(runtime.query.getSnapshot().status.state).toBe("ready");
    expect(runtime.coordinator.store.generation).toBeGreaterThanOrEqual(1);
    expect(runtime.coordinator.index.files.map(({ path }) => path)).toEqual(["A.md"]);
    expect(snapshotBuildCount).toBeGreaterThanOrEqual(1);
    expect(metadataEvents.listenerCount("changed")).toBe(1);
    expect(metadataEvents.listenerCount("deleted")).toBe(1);
    expect(metadataEvents.listenerCount("resolve")).toBe(1);
    expect(metadataEvents.listenerCount("resolved")).toBe(1);

    const rebuildSpy = vi.spyOn(plugin, "rebuild");
    const buildsBeforeRegraph = snapshotBuildCount;
    plugin.updateSettings({
      ...plugin.getSettings(),
      ignoreRules: [{
        id: "graph-rule",
        enabled: true,
        scope: "exclude-graph-contribution",
        matcher: { kind: "source-path", value: "A.md" },
        createdAt: 1,
        note: "",
      }],
    }, "regraph");
    expect(rebuildSpy).not.toHaveBeenCalled();
    expect(snapshotBuildCount).toBe(buildsBeforeRegraph);
    await runtime.coordinator.whenIdle();
    await Promise.resolve();

    runtime.setExpectedFile("A.md", true, document);
    expect(plugin.getSettings().isolatedFiles.expectedFilePaths).toEqual(["A.md"]);
    const undoNotice = (Notice as unknown as { messages: unknown[] }).messages
      .at(-1) as DocumentFragment;
    undoNotice.querySelector<HTMLButtonElement>("button")?.click();
    expect(plugin.getSettings().isolatedFiles.expectedFilePaths).toEqual([]);

    runtime.addExpectedFolderRule("Archive", "recursive", document);
    expect(plugin.getSettings().isolatedFiles.expectedRules).toEqual([
      expect.objectContaining({
        name: "Expected folder: Archive",
        folder: { path: "Archive", mode: "recursive" },
      }),
    ]);
    const folderUndoNotice = (Notice as unknown as { messages: unknown[] }).messages
      .at(-1) as DocumentFragment;
    expect(folderUndoNotice.textContent).toContain(
      "Marked Archive as expected isolated (Include subfolders)",
    );
    folderUndoNotice.querySelector<HTMLButtonElement>("button")?.click();
    expect(plugin.getSettings().isolatedFiles.expectedRules).toEqual([]);

    const disabledFolderRule = {
      id: "existing-folder",
      name: "Existing folder",
      enabled: false,
      fileTypeFamilyIds: [],
      fileTypeCategoryIds: [],
      fileExtensions: [],
      folder: { path: "Archive", mode: "recursive" as const },
      namingPatterns: [],
    };
    const folderOccurrenceId = testOccurrenceId("Archive/Single.md");
    plugin.updateSettings({
      ...plugin.getSettings(),
      isolatedFiles: {
        ...plugin.getSettings().isolatedFiles,
        expectedFilePaths: ["Archive/Single.md"],
        expectedRules: [disabledFolderRule],
      },
      ignoreRules: [
        ...plugin.getSettings().ignoreRules,
        {
          id: "folder-occurrence",
          enabled: true,
          scope: "ignore-occurrence",
          matcher: { kind: "occurrence-id", value: folderOccurrenceId },
          createdAt: 1,
          note: "",
        },
      ],
    }, "query-only");
    runtime.addExpectedFolderRule("Archive", "recursive", document);
    expect(plugin.getSettings().isolatedFiles.expectedRules).toEqual([
      { ...disabledFolderRule, enabled: true },
    ]);
    const reenableUndoNotice = (Notice as unknown as { messages: unknown[] }).messages
      .at(-1) as DocumentFragment;
    reenableUndoNotice.querySelector<HTMLButtonElement>("button")?.click();
    expect(plugin.getSettings().isolatedFiles.expectedRules).toEqual([disabledFolderRule]);

    vaultEvents.emit("rename", createMockFolder("Stored"), "Archive");
    expect(plugin.getSettings().isolatedFiles.expectedFilePaths).toEqual(["Stored/Single.md"]);
    expect(plugin.getSettings().isolatedFiles.expectedRules[0]?.folder?.path).toBe("Stored");
    const renamedFolderRule = plugin.getSettings().ignoreRules
      .find(({ id }) => id === "folder-occurrence");
    expect(renamedFolderRule?.matcher.kind).toBe("occurrence-id");
    expect(occurrenceIdMatches(
      renamedFolderRule?.matcher.value ?? "",
      testOccurrenceId("Stored/Single.md"),
    )).toBe(true);

    let queryNotifications = 0;
    const unsubscribe = runtime.query.subscribe(() => {
      queryNotifications += 1;
    });
    const baselineBuildCount = snapshotBuildCount;
    metadataEvents.emit("resolved");
    await Promise.resolve();
    expect(snapshotBuildCount).toBe(baselineBuildCount);

    const notificationsBeforeLateResolve = queryNotifications;
    metadataEvents.emit("resolve", file);
    await runtime.coordinator.whenIdle();
    await Promise.resolve();
    expect(snapshotBuildCount).toBe(baselineBuildCount);
    expect(queryNotifications).toBe(notificationsBeforeLateResolve);

    const previousState = createInitialSidebarState(defaults);
    runtime.persistViewState({
      ...previousState,
      activeTab: "isolated-files",
    }, previousState);
    expect(queryNotifications).toBe(0);
    unsubscribe();

    vaultEvents.emit("modify", file);
    await vi.runOnlyPendingTimersAsync();
    await runtime.coordinator.whenIdle();
    expect(snapshotBuildCount).toBeGreaterThan(1);
    plugin.onunload();
  });

  it("recovers body projections after changed/resolve and same-cache rename/resolved without graph work", async () => {
    vi.useFakeTimers();
    const test = bodySetup(); const file = test.files.get(test.path)!; const cache = { links: [reference("Missing", test.text)] };
    test.caches.set(test.path, cache); test.app.metadataCache.unresolvedLinks[test.path] = {};
    const vaultEvents = new TestEvents(); const metadataEvents = new TestEvents(); let layoutReady!: () => void;
    Object.assign(test.app.vault, { getFiles: vi.fn(() => [...test.files.values()]), on: vaultEvents.on });
    Object.assign(test.app.metadataCache, { on: metadataEvents.on, offref: metadataEvents.offref });
    Object.assign(test.app, { workspace: { getLeavesOfType: () => [], onLayoutReady: (callback: () => void) => { layoutReady = callback; } } });
    const plugin = new LinkIntegrityPlugin(test.app as never, {} as never); Object.assign(plugin, { app: test.app });
    Object.assign(test.settings.brokenLinks, { bodyHints: true }); vi.spyOn(plugin, "loadData").mockResolvedValue(test.settings);
    await plugin.onload(); layoutReady(); const indexing = plugin.ensureIndex(); metadataEvents.emit("resolved"); await indexing;
    const runtime = plugin as unknown as PluginRuntimeInspection & { bodyLinks: BodyLinkRuntime };
    const editor = { getValue: () => test.text } as Editor; const info = { file } as MarkdownFileInfo;
    const rows = () => document.querySelectorAll(".link-integrity-body-diagnostic").length;
    await runtime.bodyLinks.current(editor, info); expect(rows()).toBe(0);
    const registry = vi.spyOn(test.app.vault as typeof test.app.vault & { getFiles: () => TFile[] }, "getFiles"); registry.mockClear();
    const generation = runtime.coordinator.store.generation;
    test.app.metadataCache.unresolvedLinks[test.path] = { Missing: 1 }; metadataEvents.emit("resolve", file);
    await runtime.bodyLinks.current(editor, info); expect(rows()).toBe(1); expect(registry).not.toHaveBeenCalled(); expect(runtime.coordinator.store.generation).toBe(generation);
    test.app.metadataCache.unresolvedLinks[test.path] = {}; metadataEvents.emit("changed", file);
    await vi.advanceTimersByTimeAsync(100); await runtime.coordinator.whenIdle(); await runtime.bodyLinks.current(editor, info); expect(rows()).toBe(0);
    test.app.metadataCache.unresolvedLinks[test.path] = { Missing: 1 }; metadataEvents.emit("resolve", file);
    await runtime.bodyLinks.current(editor, info); expect(rows()).toBe(1);
    test.files.delete(test.path); file.path = "Moved.md"; test.files.set(file.path, file); test.bodies.set(file.path, test.text); test.caches.set(file.path, cache);
    test.app.metadataCache.unresolvedLinks[file.path] = { Missing: 1 }; vaultEvents.emit("rename", file, test.path);
    await vi.advanceTimersByTimeAsync(100); await runtime.coordinator.whenIdle(); await runtime.bodyLinks.current(editor, info); expect(rows()).toBe(0);
    const renamedGeneration = runtime.coordinator.store.generation; registry.mockClear(); metadataEvents.emit("resolved");
    await runtime.bodyLinks.current(editor, info); expect(rows()).toBe(1); expect(registry).not.toHaveBeenCalled(); expect(runtime.coordinator.store.generation).toBe(renamedGeneration);
    plugin.onunload(); expect(document.querySelector("dialog")).toBeNull();
  });

  it.each(["incremental", "full", "regraph"] as const)("correcting a Canvas recovers incremental staleness after a %s failure", async (operation) => {
    vi.useFakeTimers();
    const test = bodySetup();
    const canvas = createMockFile("Drawing.canvas", 1);
    test.files.set(canvas.path, canvas);
    test.bodies.set(canvas.path, '{"nodes":[]}');
    const vaultEvents = new TestEvents();
    const metadataEvents = new TestEvents();
    Object.assign(test.app.vault, { getFiles: () => [...test.files.values()], on: vaultEvents.on });
    Object.assign(test.app.metadataCache, { on: metadataEvents.on, offref: metadataEvents.offref });
    Object.assign(test.app, { workspace: { getLeavesOfType: () => [], onLayoutReady: vi.fn() } });
    const plugin = new LinkIntegrityPlugin(test.app as never, {} as never);
    Object.assign(plugin, { app: test.app });
    vi.spyOn(plugin, "loadData").mockResolvedValue(test.settings);
    try {
      await plugin.onload();
      const indexing = plugin.ensureIndex();
      metadataEvents.emit("resolved");
      await indexing;
      expect(plugin.getIndexStatus().state).toBe("ready");
      if (operation === "full") {
        test.bodies.set(canvas.path, "{");
        await expect(plugin.rebuild()).rejects.toThrow("Cannot parse Canvas source");
      } else {
        let finishRegraph: (() => void) | undefined;
        let regraph: Promise<void> | undefined;
        if (operation === "regraph") {
          const gate = new Promise<void>((resolve) => { finishRegraph = resolve; });
          vi.spyOn(WorkScheduler.prototype, "checkpoint").mockReturnValueOnce(gate);
          const { coordinator } = plugin as unknown as { coordinator: LinkIndexCoordinator };
          regraph = coordinator.regraph({ allows: () => false });
          vaultEvents.emit("modify", test.files.get(test.path));
          // The first notification now waits for the regraph. The second
          // flush can fail in the background while that waiter is suspended.
          await vi.advanceTimersByTimeAsync(100);
        }
        test.bodies.set(canvas.path, "{");
        vaultEvents.emit("modify", canvas);
        await vi.advanceTimersByTimeAsync(100);
        finishRegraph?.();
        await regraph;
        await vi.advanceTimersByTimeAsync(0);
      }
      expect(plugin.getIndexStatus()).toMatchObject({ state: "stale", errorMessage: "Cannot parse Canvas source: Drawing.canvas" });
      test.bodies.set(canvas.path, '{"nodes":[]}');
      vaultEvents.emit("modify", canvas);
      await vi.advanceTimersByTimeAsync(100);
      expect(plugin.getIndexStatus()).toMatchObject(operation === "full"
        ? { state: "stale", errorMessage: "Cannot parse Canvas source: Drawing.canvas" }
        : { state: "ready", errorMessage: null });
    } finally {
      plugin.onunload();
    }
  });

  it("revalidates all sources once when host metadata resolves after the startup fallback", async () => {
    vi.useFakeTimers();
    const source = createMockFile("Source.md", 1);
    const target = createMockFile("Target.md", 2);
    const vaultEvents = new TestEvents();
    const metadataEvents = new TestEvents();
    let layoutReady: (() => void) | null = null;
    let snapshotBuildCount = 0;
    let metadataReady = false;
    const app = {
      vault: {
        cachedRead: async (file: TFile) => file.path === source.path ? "[[Target]]" : "",
        getFileByPath: (path: string) => [source, target]
          .find((file) => file.path === path) ?? null,
        getFiles: () => [source, target],
        on: vaultEvents.on,
      },
      metadataCache: {
        getFileCache: (file: TFile) => {
          snapshotBuildCount += 1;
          if (!metadataReady) return null;
          return file.path === source.path
            ? { links: [reference("Target", "[[Target]]")] }
            : { links: [], embeds: [], frontmatterLinks: [] };
        },
        getFirstLinkpathDest: (linkpath: string) =>
          metadataReady && linkpath === "Target" ? target : null,
        on: metadataEvents.on,
        offref: metadataEvents.offref,
      },
      workspace: {
        getLeavesOfType: () => [],
        onLayoutReady: (callback: () => void) => {
          layoutReady = callback;
        },
      },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    const defaults = createDefaultSettings();
    vi.spyOn(plugin, "loadData").mockResolvedValue({
      ...defaults,
      general: { ...defaults.general, scanOnStartup: true },
    });

    await plugin.onload();
    (layoutReady as (() => void) | null)?.();
    expect(metadataEvents.listenerCount("resolved")).toBe(1);
    expect(metadataEvents.listenerCount("resolve")).toBe(0);

    const runtime = plugin as unknown as PluginRuntimeInspection;
    await vi.advanceTimersByTimeAsync(1_000);
    await runtime.coordinator.whenIdle();
    expect(runtime.query.getSnapshot().status.state).toBe("ready");
    expect(runtime.coordinator.index.getOutgoingNeighborCount(source.path)).toBe(0);
    expect(metadataEvents.listenerCount("resolved")).toBe(2);
    expect(metadataEvents.listenerCount("resolve")).toBe(1);
    expect(metadataEvents.listenerCount("changed")).toBe(1);
    expect(metadataEvents.listenerCount("deleted")).toBe(1);

    const fallbackBuildCount = snapshotBuildCount;
    metadataReady = true;
    metadataEvents.emit("resolved");
    await vi.advanceTimersByTimeAsync(100);
    await runtime.coordinator.whenIdle();
    await Promise.resolve();

    expect(runtime.coordinator.index.getOutgoingNeighborCount(source.path)).toBe(1);
    expect(snapshotBuildCount).toBeGreaterThan(fallbackBuildCount);
    expect(metadataEvents.listenerCount("resolved")).toBe(1);
    const correctedBuildCount = snapshotBuildCount;
    metadataEvents.emit("resolved");
    for (let count = 0; count < 100; count += 1) metadataEvents.emit("resolve", source);
    await vi.runOnlyPendingTimersAsync();
    await runtime.coordinator.whenIdle();
    expect(snapshotBuildCount).toBe(correctedBuildCount);
    plugin.onunload();
  });

  it("detaches the initial metadata gate and settles an in-flight scan on unload", async () => {
    vi.useFakeTimers();
    const file = createMockFile("A.md", 1);
    const vaultEvents = new TestEvents();
    const metadataEvents = new TestEvents();
    let layoutReady: (() => void) | null = null;
    const app = {
      vault: {
        cachedRead: async () => "",
        getFileByPath: (path: string) => path === file.path ? file : null,
        getFiles: () => [file],
        on: vaultEvents.on,
      },
      metadataCache: {
        getFileCache: () => null,
        getFirstLinkpathDest: () => null,
        on: metadataEvents.on,
        offref: metadataEvents.offref,
      },
      workspace: {
        getLeavesOfType: () => [],
        onLayoutReady: (callback: () => void) => {
          layoutReady = callback;
        },
      },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    vi.spyOn(plugin, "loadData").mockResolvedValue(createDefaultSettings());

    await plugin.onload();
    (layoutReady as (() => void) | null)?.();
    const indexing = plugin.ensureIndex();
    expect(metadataEvents.listenerCount("resolved")).toBe(1);

    plugin.onunload();
    expect(metadataEvents.listenerCount("resolved")).toBe(0);
    await expect(indexing).resolves.toBeUndefined();
    await vi.runOnlyPendingTimersAsync();
    const runtime = plugin as unknown as PluginRuntimeInspection;
    expect(runtime.initialMetadataState).toBe("dormant");
  });

  it("settles the registered rebuild command when unloading during an incremental Canvas read", async () => {
    vi.useFakeTimers();
    const canvas = createMockFile("Map.canvas", 1);
    const vaultEvents = new TestEvents();
    const metadataEvents = new TestEvents();
    let holdNextRead = false;
    let readStarted!: () => void;
    const entered = new Promise<void>((resolve) => { readStarted = resolve; });
    let releaseRead!: () => void;
    const held = new Promise<void>((resolve) => { releaseRead = resolve; });
    const app = {
      vault: { on: vaultEvents.on, getFiles: () => [canvas],
        getFileByPath: (path: string) => path === canvas.path ? canvas : null,
        cachedRead: async () => {
          if (holdNextRead) { holdNextRead = false; readStarted(); await held; }
          return '{"nodes":[]}';
        } },
      metadataCache: { on: metadataEvents.on, offref: metadataEvents.offref,
        getFileCache: () => null, getFirstLinkpathDest: () => null },
      workspace: { onLayoutReady: () => undefined, getLeavesOfType: () => [] },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    vi.spyOn(plugin, "loadData").mockResolvedValue(createDefaultSettings());
    const commands = new Map<string, Command>();
    vi.spyOn(plugin, "addCommand").mockImplementation((command) => {
      commands.set(command.id, command); return command;
    });
    await plugin.onload();
    try {
      const initial = plugin.ensureIndex();
      metadataEvents.emit("resolved");
      await initial;
      const runtime = plugin as unknown as PluginRuntimeInspection;
      const generation = runtime.coordinator.store.generation;
      holdNextRead = true;
      canvas.stat.mtime += 1;
      vaultEvents.emit("modify", canvas);
      await vi.advanceTimersByTimeAsync(100);
      await entered;
      const rebuild = vi.spyOn(plugin, "rebuild");
      commands.get("rebuild-link-index")!.callback!();
      expect(rebuild).toHaveBeenCalledOnce();
      const requested = rebuild.mock.results[0]!.value as Promise<void>;
      await vi.advanceTimersByTimeAsync(0);
      plugin.onunload();
      let settled = false;
      void requested.then(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(true);
      expect(runtime.coordinator.store.generation).toBe(generation);
    } finally {
      releaseRead();
      plugin.onunload();
    }
  });

  it("reconciles descendants when only their parent folder event is delivered", async () => {
    vi.useFakeTimers();
    const vaultEvents = new TestEvents();
    const metadataEvents = new TestEvents();
    const names = (folder: string) => [folder + "/one.md", folder + "/nested/two.md", "Sameish/keep.md"];
    let files = names("Same").map((path) => createMockFile(path, 1));
    const app = {
      vault: { on: vaultEvents.on, getFiles: () => files,
        getFileByPath: (path: string) => files.find((file) => file.path === path) ?? null,
        cachedRead: async () => "" },
      metadataCache: { on: metadataEvents.on, offref: metadataEvents.offref,
        getFileCache: () => ({}), getFirstLinkpathDest: () => null },
      workspace: { onLayoutReady: () => undefined, getLeavesOfType: () => [] },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    vi.spyOn(plugin, "loadData").mockResolvedValue(createDefaultSettings());
    await plugin.onload();
    const runtime = plugin as unknown as PluginRuntimeInspection;
    const drain = async () => {
      await vi.advanceTimersByTimeAsync(150);
      await runtime.coordinator.whenIdle();
      expect(runtime.coordinator.index.files.map(({ path }) => path).sort()).toEqual(files.map(({ path }) => path).sort());
    };
    try {
      const initial = plugin.ensureIndex();
      metadataEvents.emit("resolved");
      await initial;
      expect(runtime.coordinator.index.files).toHaveLength(3);
      files = names("Moved").map((path) => createMockFile(path, 1));
      vaultEvents.emit("rename", createMockFolder("Moved"), "Same");
      await drain();
      files = files.slice(-1);
      vaultEvents.emit("delete", createMockFolder("Moved"));
      await drain();
      files = names("Restored").map((path) => createMockFile(path, 1));
      const restored = createMockFolder("Restored");
      Object.assign(restored, { children: [files[0]] });
      vaultEvents.emit("create", restored);
      await drain();
    } finally {
      plugin.onunload();
    }
  });

  it("absorbs pre-scan Vault events into the startup baseline without replaying them", async () => {
    vi.useFakeTimers();
    const fileA = createMockFile("A.md", 1);
    const fileB = createMockFile("B.md", 2);
    const fileC = createMockFile("C.md", 3);
    let files = [fileA];
    const vaultEvents = new TestEvents();
    const metadataEvents = new TestEvents();
    let layoutReady: (() => void) | null = null;
    let snapshotBuildCount = 0;
    const app = {
      vault: {
        cachedRead: async () => "",
        getFileByPath: (path: string) => files.find((file) => file.path === path) ?? null,
        getFiles: () => files,
        on: vaultEvents.on,
      },
      metadataCache: {
        getFileCache: () => {
          snapshotBuildCount += 1;
          return { links: [], embeds: [], frontmatterLinks: [] };
        },
        getFirstLinkpathDest: () => null,
        on: metadataEvents.on,
        offref: metadataEvents.offref,
      },
      workspace: {
        getLeavesOfType: () => [],
        onLayoutReady: (callback: () => void) => {
          layoutReady = callback;
        },
      },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    const defaults = createDefaultSettings();
    vi.spyOn(plugin, "loadData").mockResolvedValue({
      ...defaults,
      general: { ...defaults.general, scanOnStartup: true },
      isolatedFiles: {
        ...defaults.isolatedFiles,
        expectedFilePaths: [fileB.path],
      },
      ignoreRules: [{
        id: "file-occurrence",
        enabled: true,
        scope: "ignore-occurrence",
        matcher: {
          kind: "occurrence-id",
          value: testOccurrenceId(fileB.path),
        },
        createdAt: 1,
        note: "",
      }],
    });

    await plugin.onload();
    (layoutReady as (() => void) | null)?.();
    expect(metadataEvents.listenerCount("resolved")).toBe(1);

    files = [fileA, fileB];
    vaultEvents.emit("create", fileB);
    vaultEvents.emit("modify", fileA);
    files = [fileA, fileC];
    vaultEvents.emit("rename", fileC, fileB.path);
    files = [fileC];
    vaultEvents.emit("delete", fileA);
    for (let count = 0; count < 100; count += 1) vaultEvents.emit("modify", fileC);
    metadataEvents.emit("resolved");

    await plugin.ensureIndex();
    const runtime = plugin as unknown as PluginRuntimeInspection;
    await Promise.resolve();
    expect(runtime.query.getSnapshot().status.state).toBe("ready");
    expect(runtime.coordinator.index.files.map(({ path }) => path)).toEqual(["C.md"]);
    expect(plugin.getSettings().isolatedFiles.expectedFilePaths).toEqual(["C.md"]);
    const renamedFileRule = plugin.getSettings().ignoreRules[0];
    expect(occurrenceIdMatches(
      renamedFileRule?.matcher.value ?? "",
      testOccurrenceId("C.md"),
    )).toBe(true);
    expect(snapshotBuildCount).toBe(2); // File target metadata and one source snapshot.
    plugin.onunload();
  });

  it.each(["resolved", "timeout"] as const)("replays metadata changes before publishing the first %s baseline", async (gate) => {
    vi.useFakeTimers();
    const source = createMockFile("A.md", 1);
    const target = createMockFile("Target.md", 1);
    const files = [source, target];
    const metadata = new TestEvents();
    let signalStarted!: () => void;
    let finishRead!: () => void;
    const started = new Promise<void>((resolve) => { signalStarted = resolve; });
    const read = new Promise<void>((resolve) => { finishRead = resolve; });
    let indexedProperty = false;
    const cachedRead = vi.fn(async (file: TFile) => {
      if (file === target) return "";
      signalStarted();
      await read;
      return '---\nrelated: "[[Target]]"\n---\n';
    });
    const app = {
      vault: { getFiles: () => files, getFileByPath: (path: string) => files.find((file) => file.path === path) ?? null,
        cachedRead, on: new TestEvents().on },
      metadataCache: {
        getFileCache: (file: TFile) => ({ frontmatterLinks: file === source && indexedProperty
          ? [{ key: "related", link: "Target", original: "[[Target]]" }] : [] }),
        getFirstLinkpathDest: () => target,
        on: metadata.on, offref: metadata.offref,
      },
      workspace: { getLeavesOfType: () => [], onLayoutReady: () => undefined },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    vi.spyOn(plugin, "loadData").mockResolvedValue(createDefaultSettings());
    await plugin.onload();
    const indexing = plugin.ensureIndex();
    if (gate === "resolved") metadata.emit("resolved");
    else await vi.advanceTimersByTimeAsync(1_000);
    await started;
    indexedProperty = true;
    metadata.emit("changed", source);
    metadata.emit("changed", source);
    metadata.emit("resolve", source);
    finishRead();
    await indexing;
    const runtime = plugin as unknown as PluginRuntimeInspection;
    expect(plugin.getIndexStatus().state).toBe("ready");
    expect(runtime.coordinator.index.getOutgoingNeighborCount(source.path)).toBe(1);
    expect(cachedRead.mock.calls.filter(([file]) => file === source)).toHaveLength(2);
    plugin.onunload();
  });

  it("still replays Vault events that arrive after a baseline scan begins", async () => {
    vi.useFakeTimers();
    const canvas = createMockFile("A.canvas", 1);
    const target = createMockFile("B.md", 1);
    const vaultEvents = new TestEvents();
    const metadataEvents = new TestEvents();
    let layoutReady: (() => void) | null = null;
    let source = JSON.stringify({ nodes: [] });
    const cachedReadPaths: string[] = [];
    let releaseFirstRead = (): void => undefined;
    let markFirstReadStarted = (): void => undefined;
    const firstReadStarted = new Promise<void>((resolve) => {
      markFirstReadStarted = resolve;
    });
    const firstReadGate = new Promise<void>((resolve) => {
      releaseFirstRead = resolve;
    });
    const app = {
      vault: {
        cachedRead: async (file: TFile) => {
          cachedReadPaths.push(file.path);
          if (file.path === target.path) return "# Target\n";
          const captured = source;
          if (cachedReadPaths.filter((path) => path === canvas.path).length === 1) {
            markFirstReadStarted();
            await firstReadGate;
          }
          return captured;
        },
        getFileByPath: (path: string) => [canvas, target]
          .find((file) => file.path === path) ?? null,
        getFiles: () => [canvas, target],
        on: vaultEvents.on,
      },
      metadataCache: {
        getFileCache: () => ({ links: [], embeds: [], frontmatterLinks: [] }),
        getFirstLinkpathDest: (path: string) => path === target.path ? target : null,
        on: metadataEvents.on,
        offref: metadataEvents.offref,
      },
      workspace: {
        getLeavesOfType: () => [],
        onLayoutReady: (callback: () => void) => {
          layoutReady = callback;
        },
      },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    const defaults = createDefaultSettings();
    vi.spyOn(plugin, "loadData").mockResolvedValue({
      ...defaults,
      general: { ...defaults.general, scanOnStartup: true },
    });

    await plugin.onload();
    (layoutReady as (() => void) | null)?.();
    metadataEvents.emit("resolved");
    await firstReadStarted;

    source = JSON.stringify({
      nodes: [{ id: "target", type: "file", file: target.path }],
    });
    vaultEvents.emit("modify", canvas);
    await vi.advanceTimersByTimeAsync(100);
    releaseFirstRead();

    const runtime = plugin as unknown as PluginRuntimeInspection;
    const startupRebuild = runtime.coordinator.rebuildPromise;
    expect(startupRebuild).not.toBeNull();
    await startupRebuild;
    expect(cachedReadPaths.filter((path) => path === canvas.path)).toHaveLength(2);
    expect(cachedReadPaths.filter((path) => path === target.path)).toHaveLength(1);
    expect(runtime.coordinator.index.getOutgoingNeighborCount(canvas.path)).toBe(1);
    plugin.onunload();
  });

  it("coalesces same-path Vault and metadata bursts into one incremental notification", async () => {
    const sourceBuilds = vi.spyOn(ObsidianLinkIndexPort.prototype, "buildSourceSnapshot");
    vi.useFakeTimers();
    const file = createMockFile("A.md", 1);
    const vaultEvents = new TestEvents();
    const metadataEvents = new TestEvents();
    let layoutReady: (() => void) | null = null;
    let snapshotBuildCount = 0;
    const app = {
      vault: {
        cachedRead: async () => "",
        getFileByPath: (path: string) => path === file.path ? file : null,
        getFiles: () => [file],
        on: vaultEvents.on,
      },
      metadataCache: {
        getFileCache: () => {
          snapshotBuildCount += 1;
          return { links: [], embeds: [], frontmatterLinks: [] };
        },
        getFirstLinkpathDest: () => null,
        on: metadataEvents.on,
        offref: metadataEvents.offref,
      },
      workspace: {
        getLeavesOfType: () => [],
        onLayoutReady: (callback: () => void) => {
          layoutReady = callback;
        },
      },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    const defaults = createDefaultSettings();
    vi.spyOn(plugin, "loadData").mockResolvedValue({
      ...defaults,
      general: { ...defaults.general, scanOnStartup: false },
    });

    await plugin.onload();
    (layoutReady as (() => void) | null)?.();
    await Promise.resolve();
    const rebuilding = plugin.rebuild();
    metadataEvents.emit("resolved");
    await rebuilding;

    const runtime = plugin as unknown as PluginRuntimeInspection;
    const baselineBuildCount = snapshotBuildCount;
    let queryNotifications = 0;
    const unsubscribe = runtime.query.subscribe(() => {
      queryNotifications += 1;
    });

    vaultEvents.emit("modify", file);
    await vi.advanceTimersByTimeAsync(99);
    metadataEvents.emit("changed", file);
    await vi.advanceTimersByTimeAsync(1);
    await runtime.coordinator.whenIdle();
    await Promise.resolve();
    expect(snapshotBuildCount).toBe(baselineBuildCount);
    expect(queryNotifications).toBe(0);

    await vi.runOnlyPendingTimersAsync();
    await runtime.coordinator.whenIdle();
    await Promise.resolve();

    expect(snapshotBuildCount - baselineBuildCount).toBe(2);
    expect(sourceBuilds).toHaveBeenCalledTimes(2); // Baseline plus one coalesced update.
    expect(queryNotifications).toBe(1);

    const buildCountBeforeContinuousBurst = snapshotBuildCount;
    vaultEvents.emit("modify", file);
    for (let count = 0; count < 5; count += 1) {
      await vi.advanceTimersByTimeAsync(99);
      metadataEvents.emit("changed", file);
    }
    expect(snapshotBuildCount).toBe(buildCountBeforeContinuousBurst);

    await vi.advanceTimersByTimeAsync(5);
    await runtime.coordinator.whenIdle();
    await Promise.resolve();

    expect(snapshotBuildCount - buildCountBeforeContinuousBurst).toBe(2);
    expect(sourceBuilds).toHaveBeenCalledTimes(3);
    expect(queryNotifications).toBe(2);
    unsubscribe();
    plugin.onunload();
  });

  it("surfaces Canvas and Bases locations when the host view cannot place a cursor", async () => {
    const canvas = createMockFile("Map.canvas", 1);
    const base = createMockFile("Index.base", 1);
    let displayed = "";
    const leaf = { view: {}, getViewState: () => ({ state: { file: displayed } }),
      openFile: vi.fn(async (file: { path: string }) => { displayed = file.path; }) };
    const app = {
      vault: {
        getFileByPath: (path: string) => path === canvas.path ? canvas : path === base.path ? base : null,
      },
      workspace: { getLeaf: () => leaf },
    };
    const plugin = new LinkIntegrityPlugin(app as never, {} as never);
    Object.assign(plugin, { app });
    const runtime = plugin as unknown as PluginRuntimeInspection;
    const messages = (Notice as unknown as { messages: string[] }).messages;
    messages.splice(0);

    await runtime.openBrokenLink({
      id: "canvas",
      sourcePath: canvas.path,
      targetText: "Missing",
      resolvedTargetPath: null,
      rawText: "[[Missing]]",
      context: "",
      reason: "missing-file",
      location: { line: 2, column: 4, property: null, canvasNodeId: "node-7" },
    });
    expect(messages.at(-1)).toContain("node:node-7");
    expect(messages.at(-1)).toContain("L3:C5");

    await runtime.openBrokenLink({
      id: "base",
      sourcePath: base.path,
      targetText: "Missing",
      resolvedTargetPath: null,
      rawText: 'link("Missing")',
      context: "",
      reason: "missing-file",
      location: { line: 8, column: 2, property: null, canvasNodeId: null },
    });
    expect(messages.at(-1)).toContain("L9:C3");
  });
  it("does not retain an unbounded event history when the first baseline is unavailable", () => {
    const plugin = new LinkIntegrityPlugin({} as never, {} as never);
    Object.assign(plugin, {
      runtimeStarted: true,
      unloaded: false,
      baselineAvailable: false,
      pendingSourceEvents: [],
      coordinator: { state: "failed" },
      eventFlushTimer: null,
      eventMaxFlushTimer: null,
    });
    const runtime = plugin as unknown as PluginRuntimeInspection;
    for (let count = 0; count < 10_000; count += 1) {
      runtime.enqueue({ type: "modify", path: `Notes/${count.toString()}.md` });
    }
    expect(runtime.pendingSourceEvents).toHaveLength(0);
  });
  it("invalidates cached projections after a failed rebuild drains buffered events", async () => {
    const plugin = new LinkIntegrityPlugin({} as never, {} as never);
    let replayDrained = false;
    const statuses: Array<{ readonly state: string; readonly invalidate: boolean }> = [];
    Object.assign(plugin, {
      runtimeStarted: true,
      initialMetadataState: "resolved",
      metadataEventsRegistered: true,
      coordinator: {
        state: "stale",
        rebuild: () => Promise.reject(new Error("rebuild failed")),
        whenIdle: async () => {
          replayDrained = true;
        },
      },
      query: {
        setStatus: (status: IndexStatus, invalidate = false) => {
          statuses.push({ state: status.state, invalidate });
          if (status.state === "stale") expect(replayDrained).toBe(true);
        },
      },
    });

    await expect(plugin.rebuild()).rejects.toThrow("rebuild failed");
    expect(statuses).toEqual([
      { state: "scanning", invalidate: false },
      { state: "stale", invalidate: true },
    ]);
  });
});

function testOccurrenceId(sourcePath: string): string {
  return createOccurrenceId({
    sourcePath,
    kind: "markdown-link",
    raw: "[[Missing]]",
    linktext: "Missing",
    duplicateIndex: 0,
    duplicateCount: 1,
  });
}

interface PluginRuntimeInspection {
  readonly bodyLinks: BodyLinkRuntime;
  readonly openBrokenLink: (result: BrokenLinkResult) => Promise<void>;
  readonly pendingSourceEvents: readonly unknown[];
  readonly enqueue: (event: { readonly type: "modify"; readonly path: string }) => void;
  readonly initialMetadataState: "dormant" | "waiting" | "fallback" | "resolved";
  readonly query: {
    readonly getSnapshot: () => { readonly status: IndexStatus };
    readonly subscribe: (listener: () => void) => () => void;
  };
  readonly coordinator: {
    readonly index: {
      readonly files: readonly { readonly path: string }[];
      readonly getOutgoingNeighborCount: (path: string) => number;
    };
    readonly store: { readonly generation: number };
    readonly rebuildPromise: Promise<unknown> | null;
    readonly enqueue: (event: { readonly type: "modify"; readonly path: string }) => void;
    readonly whenIdle: () => Promise<void>;
  };
  readonly persistViewState: (
    state: SidebarViewState,
    previousState: SidebarViewState,
  ) => void;
  readonly setExpectedFile: (path: string, expected: boolean, document: Document) => void;
  readonly addExpectedFolderRule: (
    path: string,
    mode: "exact" | "recursive",
    document: Document,
  ) => void;
}

class TestEvents {
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();

  public readonly on = (name: string, callback: (...args: never[]) => void): object => {
    const resolvedCallback = callback as (...args: unknown[]) => void;
    const callbacks = this.listeners.get(name) ?? [];
    callbacks.push(resolvedCallback);
    this.listeners.set(name, callbacks);
    return { name, callback: resolvedCallback } satisfies TestEventRef;
  };

  public readonly offref = (eventRef: object): void => {
    const { name, callback } = eventRef as TestEventRef;
    this.listeners.set(
      name,
      (this.listeners.get(name) ?? []).filter((listener) => listener !== callback),
    );
  };

  public emit(name: string, ...args: unknown[]): void {
    for (const callback of this.listeners.get(name) ?? []) callback(...args);
  }

  public listenerCount(name: string): number {
    return this.listeners.get(name)?.length ?? 0;
  }
}

interface TestEventRef {
  readonly name: string;
  readonly callback: (...args: unknown[]) => void;
}

function createMockFile(path: string, modifiedAt: number): TFile {
  const MockTFile = TFile as unknown as new (
    path: string,
    extension: string,
    modifiedAt: number,
  ) => TFile;
  const extension = path.includes(".") ? path.slice(path.lastIndexOf(".") + 1) : "";
  return new MockTFile(path, extension, modifiedAt);
}

function createMockFolder(path: string): TFolder {
  const MockTFolder = TFolder as unknown as new (path: string) => TFolder;
  return new MockTFolder(path);
}

function reference(link: string, original: string) {
  return {
    link,
    original,
    position: {
      start: { line: 0, col: 0, offset: 0 },
      end: { line: 0, col: original.length, offset: original.length },
    },
  };
}
