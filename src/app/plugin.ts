import { findCurrentMarkdownResultPosition } from "../adapters/obsidian/sidebar-navigation";
import { runIndexPreview } from "./index-preview";
import { processSettingsData } from "../adapters/obsidian/settings-data";
import { mergeSettings, settingsFileUpdate } from "../shared/settings-merge";
import { IgnorePreviewService } from "./ignore-preview-service";
import { applySidebarIgnore } from "./sidebar-ignore-actions";
import { occurrenceTargetFilePath } from "../shared/target-file-identity";
import { BodyLinkRuntime } from "./body-link-runtime";
import {
  MarkdownView,
  Menu,
  Notice,
  Plugin,
  TFile,
  TFolder,
  getLanguage,
  type Command,
  type EventRef,
  type WorkspaceLeaf,
} from "obsidian";

import { ObsidianLinkIndexPort } from "../adapters/obsidian";
import {
  ALLOW_ALL_GRAPH_CONTRIBUTION_POLICY,
  expectedRuleStatsSteps,
  MAX_EXPECTED_RULE_NAME_LENGTH,
  LinkIndex,
  type ExpectedIsolationRule,
  type ExpectedRuleStats,
  type GraphContributionPolicy,
} from "../core";
import {
  LinkIndexCoordinator,
  RebuildCancelledError,
  type IndexDiagnosticsSnapshot,
  type SourceEvent,
} from "../features/index";
import { createTranslator } from "../shared/i18n";
import {
  createOccurrenceIgnoreContext,
  IgnoreService,
  renameOccurrenceRuleSources,
  type IgnoreMatcherKind,
  type IgnoreRule,
  type IgnoreRulePreview,
  type IgnoreRuleScope,
} from "../shared/ignore-rules";
import {
  SettingsSaveCoordinator,
  type SettingsSaveStatus,
} from "../shared/settings-save-coordinator";
import {
  loadSettings,
  normalizeSettings,
  type LinkIntegritySettings,
  type SettingsChangeImpact,
  type SettingsLoadResult,
} from "../shared/settings";
import type {
  BrokenLinkResult,
  IndexStatus,
  IsolatedFileResult,
  SidebarNavigationPort,
  SidebarViewState,
} from "../ui/sidebar";
import { SidebarQueryService } from "./sidebar-query-service";
import { LinkIntegritySettingTab } from "./settings-tab";
import {
  findPureExpectedFolderRule,
  renameExpectedIsolationFolder,
} from "./expected-isolation-paths";
import {
  LINK_INTEGRITY_VIEW_TYPE,
  LinkIntegritySidebarView,
} from "./sidebar-view";

type InitialMetadataState = "dormant" | "waiting" | "fallback" | "resolved";

export default class LinkIntegrityPlugin extends Plugin {
  public override settings!: LinkIntegritySettings;
  private settingsWriteProtected = false;
  private diskSettings!: LinkIntegritySettings;
  private pendingExternalSettings = false;
  private settingsTab!: LinkIntegritySettingTab;
  private saveCoordinator!: SettingsSaveCoordinator<LinkIntegritySettings>;
  private coordinator!: LinkIndexCoordinator;
  private query!: SidebarQueryService;
  private bodyLinks!: BodyLinkRuntime;
  private ribbonElement: HTMLElement | null = null;
  private openCommand: Command | null = null;
  private rebuildCommand: Command | null = null;
  private runtimeStarted = false;
  private coordinatorStarted = false;
  private layoutReady = false;
  private initialMetadataState: InitialMetadataState = "dormant";
  private initialMetadataPromise: Promise<void> | null = null;
  private initialMetadataEventRef: EventRef | null = null;
  private initialMetadataTimeout: number | null = null;
  private initialMetadataGateResolve: (() => void) | null = null;
  private lifecycleGeneration = 0;
  private readonly pendingFileOpens = new Map<WorkspaceLeaf, { opened: Promise<void>; controller: AbortController }>();
  private metadataEventsRegistered = false;
  private baselineAvailable = false;
  private rebuildPromise: Promise<void> | null = null;
  private unloaded = false;
  private notificationPending = false;
  private pendingSourceEvents: SourceEvent[] = [];
  private eventFlushTimer: number | null = null;
  private eventMaxFlushTimer: number | null = null;

  public override async onload(): Promise<void> {
    this.unloaded = false;
    const generation = ++this.lifecycleGeneration;
    const data: unknown = await this.loadData();
    if (this.unloaded || this.lifecycleGeneration !== generation) return;
    const loaded = loadSettings(data);
    this.settings = loaded.settings;
    this.diskSettings = loaded.settings;
    this.settingsWriteProtected = loaded.writeProtected;
    this.saveCoordinator = new SettingsSaveCoordinator(
      async () => {
        if (this.settingsWriteProtected) return;
        // A reload earlier in the queue may already have rebased the scheduled snapshot.
        const local = this.settings;
        const saved = await processSettingsData(this, (raw) => settingsFileUpdate(this.diskSettings, local, raw));
        this.acceptDiskSettings(saved, local);
      },
      { onError: (error) => this.reportError(error) },
    );
    if (loaded.shouldPersistMigration) this.saveCoordinator.schedule(this.settings);

    const port = new ObsidianLinkIndexPort(this.app.vault, this.app.metadataCache);
    this.coordinator = new LinkIndexCoordinator(port, new LinkIndex(), {
      concurrency: 4,
      onProgress: (current, total) => this.query.setProgress(current, total),
    }, {
      onChanges: (changes) => {
        this.query.recordChanges(changes);
        this.bodyLinks?.invalidate();
      },
    });
    this.updateGraphContributionPolicy();
    this.query = new SidebarQueryService(
      () => this.coordinator.index,
      () => this.settings,
    );
    this.bodyLinks = new BodyLinkRuntime(this.app, () => this.coordinator.index, () => this.ensureIndex(),
      () => this.settings, () => !this.unloaded && this.baselineAvailable && this.query.getSnapshot().status.state === "ready" &&
        this.pendingSourceEvents.length === 0 && !this.notificationPending,
      (error) => this.reportError(error));
    this.bodyLinks.register(this);

    const navigation: SidebarNavigationPort = {
      openBrokenLink: (result) => this.openBrokenLink(result),
      openFile: async (path) => {
        await this.openFile(path);
      },
      rebuildIndex: () => this.rebuild(),
      openBrokenLinkActions: (result, anchor) => this.showBrokenLinkActions(result, anchor),
      openIsolatedFileActions: (result, anchor) =>
        this.showIsolatedFileActions(result, anchor),
      openIsolatedFolderActions: (path, anchor) =>
        this.showIsolatedFolderActions(path, anchor),
    };
    this.registerView(LINK_INTEGRITY_VIEW_TYPE, (leaf) => new LinkIntegritySidebarView(leaf, {
      query: this.query,
      navigation,
      getSettings: () => this.settings,
      ensureIndex: () => this.ensureIndex(),
      onViewStateChange: (state, previousState) =>
        this.persistViewState(state, previousState),
      onActionError: (error) => this.reportError(error),
    }));
    this.settingsTab = new LinkIntegritySettingTab(this.app, this);
    this.addSettingTab(this.settingsTab);
    this.registerVaultRenameEvent();

    this.refreshEntrypoints();
    this.app.workspace.onLayoutReady(() => {
      if (this.unloaded || this.lifecycleGeneration !== generation) return;
      this.layoutReady = true;
      const sidebarAlreadyOpen = this.app.workspace
        .getLeavesOfType(LINK_INTEGRITY_VIEW_TYPE).length > 0;
      if (this.settings.general.scanOnStartup || this.settings.brokenLinks.bodyHints || sidebarAlreadyOpen) {
        void this.ensureIndex().catch((error: unknown) => this.reportError(error));
      }
    });
    if (this.pendingExternalSettings) {
      this.pendingExternalSettings = false;
      await this.onExternalSettingsChange();
    }
  }

  public override onunload(): void {
    this.unloaded = true;
    this.lifecycleGeneration += 1;
    for (const request of this.pendingFileOpens.values()) request.controller.abort();
    this.runtimeStarted = false;
    this.layoutReady = false;
    this.disposeInitialMetadataWait();
    this.initialMetadataState = "dormant";
    this.initialMetadataPromise = null;
    this.metadataEventsRegistered = false;
    this.baselineAvailable = false;
    this.rebuildPromise = null;
    if (this.eventFlushTimer !== null) window.clearTimeout(this.eventFlushTimer);
    if (this.eventMaxFlushTimer !== null) window.clearTimeout(this.eventMaxFlushTimer);
    this.eventFlushTimer = null;
    this.eventMaxFlushTimer = null;
    this.pendingSourceEvents = [];
    this.notificationPending = false;
    this.coordinator?.stop();
    this.bodyLinks?.close();
    this.coordinatorStarted = false;
    void this.saveCoordinator?.close().catch((error: unknown) => this.reportError(error));
  }

  public override async onExternalSettingsChange(): Promise<void> {
    if (this.unloaded) return;
    if (this.saveCoordinator === undefined) {
      this.pendingExternalSettings = true;
      return;
    }
    await this.saveCoordinator.runExternalReload(async () => {
      const loaded = loadSettings(await this.loadData());
      this.acceptDiskSettings(loaded, this.diskSettings);
      if (!this.unloaded && loaded.shouldPersistMigration) this.saveCoordinator.schedule(this.settings);
    }).catch((error: unknown) => this.reportError(error));
  }

  private acceptDiskSettings(loaded: SettingsLoadResult, base: LinkIntegritySettings): void {
    const wasProtected = this.settingsWriteProtected;
    const next = wasProtected || loaded.writeProtected ? loaded.settings : mergeSettings(base, this.settings, loaded.settings);
    this.diskSettings = loaded.settings;
    this.settingsWriteProtected = loaded.writeProtected;
    if (loaded.writeProtected) this.saveCoordinator.discardPending();
    if (this.unloaded) {
      this.settings = next;
      return;
    }
    if (wasProtected !== loaded.writeProtected || JSON.stringify(this.settings) !== JSON.stringify(next)) {
      this.applySettings(next, "query-only");
      this.settingsTab.refreshFromDisk();
    }
  }

  public getSettings(): LinkIntegritySettings {
    return this.settings;
  }

  public isSettingsWriteProtected(): boolean {
    return this.settingsWriteProtected;
  }

  public getSettingsSaveStatus(): SettingsSaveStatus {
    return this.saveCoordinator.getStatus();
  }

  public subscribeToSettingsSaveStatus(
    listener: (status: SettingsSaveStatus) => void,
  ): () => void {
    return this.saveCoordinator.subscribe(listener);
  }

  public retrySettingsSave(): Promise<void> {
    if (this.unloaded) return Promise.resolve();
    if (this.settingsWriteProtected) return Promise.resolve();
    return this.saveCoordinator.retry();
  }

  public previewExpectedRule(rule: ExpectedIsolationRule, signal?: AbortSignal): Promise<ExpectedRuleStats> {
    return runIndexPreview(() => this.coordinator.index,
      (index) => expectedRuleStatsSteps(index.iterateFiles(), rule), signal);
  }

  public previewIgnoreRule(rule: IgnoreRule, signal?: AbortSignal): Promise<IgnoreRulePreview> {
    return new IgnorePreviewService(() => this.coordinator.index).preview(rule, signal);
  }

  public getIndexRevision(): string {
    return `${this.coordinator.store.generation}:${this.coordinator.index.version}`;
  }

  public updateSettings(
    settings: LinkIntegritySettings,
    impact: SettingsChangeImpact = "query-only",
  ): void {
    if (this.unloaded || this.settingsWriteProtected) return;
    const next = normalizeSettings(settings);
    this.saveCoordinator.schedule(next);
    this.applySettings(next, impact);
  }

  private applySettings(nextSettings: LinkIntegritySettings, impact: SettingsChangeImpact): void {
    const scanOnStartupWasEnabled = this.settings.general.scanOnStartup;
    const graphChanged = graphContributionRulesChanged(this.settings.ignoreRules, nextSettings.ignoreRules);
    this.settings = nextSettings;
    if (impact === "regraph" || graphChanged) this.updateGraphContributionPolicy();
    this.refreshEntrypoints();
    this.query.notify();
    this.bodyLinks.invalidate();
    const shouldStartOnDemandRuntime = !scanOnStartupWasEnabled &&
      this.settings.general.scanOnStartup && this.layoutReady;
    if (shouldStartOnDemandRuntime && !this.baselineAvailable) {
      void this.ensureIndex().catch((error: unknown) => this.reportError(error));
    }
  }

  public async activateView(): Promise<void> {
    if (this.unloaded) return;
    const generation = this.lifecycleGeneration;
    let leaf = this.app.workspace.getLeavesOfType(LINK_INTEGRITY_VIEW_TYPE)[0];
    if (leaf === undefined) {
      leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf(true);
      await leaf.setViewState({ type: LINK_INTEGRITY_VIEW_TYPE, active: true });
      if (this.unloaded || this.lifecycleGeneration !== generation || leaf.getViewState().type !== LINK_INTEGRITY_VIEW_TYPE) return;
    }
    await this.app.workspace.revealLeaf(leaf);
  }

  public hasVaultFile(path: string): boolean {
    return this.app.vault.getFileByPath(path) !== null;
  }

  public async openVaultFile(path: string): Promise<void> {
    await this.openFile(path);
  }

  public rebuild(): Promise<void> {
    if (this.rebuildPromise !== null) return this.rebuildPromise;
    const request = this.performRebuild();
    this.rebuildPromise = request;
    void request.then(
      () => {
        if (this.rebuildPromise === request) this.rebuildPromise = null;
      },
      () => {
        if (this.rebuildPromise === request) this.rebuildPromise = null;
      },
    );
    return request;
  }

  private async performRebuild(): Promise<void> {
    this.bodyLinks?.invalidate();
    this.startRuntime();
    if (!this.runtimeStarted) return;
    this.query.setStatus({ state: "scanning", current: 0, total: 0, errorMessage: null });
    try {
      await this.ensureInitialMetadataResolution();
      if (this.unloaded) return;
      const startsNewRebuild = this.coordinator.state !== "rebuilding";
      if (startsNewRebuild) this.discardPendingSourceEvents();
      this.registerMetadataEvents();
      const rebuild = this.coordinator.rebuild();
      await rebuild;
      this.baselineAvailable = true;
      this.bodyLinks.invalidate();
      this.flushPendingSourceEvents();
      this.query.setStatus(
        { state: "ready", current: 0, total: 0, errorMessage: null },
        true,
      );
      this.bodyLinks.invalidate();
    } catch (error) {
      if (error instanceof RebuildCancelledError) return;
      if (this.coordinator.state === "stale") {
        try {
          await this.coordinator.whenIdle();
        } catch (replayError) {
          this.reportError(replayError);
        }
      }
      const state: IndexStatus["state"] = this.coordinator.state === "stale"
        ? "stale"
        : "failed";
      this.query.setStatus({
        state,
        current: 0,
        total: 0,
        errorMessage: errorMessage(error),
      }, true);
      throw error;
    }
  }

  private startRuntime(): void {
    if (this.runtimeStarted || this.unloaded) return;
    this.runtimeStarted = true;
    if (!this.coordinatorStarted) {
      this.coordinator.start();
      this.coordinatorStarted = true;
    }
    this.registerVaultEvents();
  }

  private registerVaultEvents(): void {
    this.registerEvent(this.app.vault.on("create", (file) => {
      if (file instanceof TFile) this.bodyLinks.sourceChanged(file.path, false);
      else if (!(file instanceof TFolder) || file.children.length === 0) return;
      this.enqueue({ type: "create", path: file.path });
    }));
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file instanceof TFile) { this.bodyLinks.sourceChanged(file.path, false); this.enqueue({ type: "modify", path: file.path }); }
    }));
    this.registerEvent(this.app.vault.on("delete", (file) => {
      if (file instanceof TFile) this.bodyLinks.sourceChanged(file.path, false);
      this.enqueue({ type: "delete", path: file.path });
    }));
  }

  private registerVaultRenameEvent(): void {
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (file instanceof TFile) {
        if (this.runtimeStarted) {
          this.bodyLinks.sourceChanged(oldPath, false);
          this.bodyLinks.sourceChanged(file.path, false);
        } else this.bodyLinks.invalidate();
        this.renameExpectedFilePath(oldPath, file.path);
        this.enqueue({ type: "rename", oldPath, path: file.path });
      } else if (file instanceof TFolder) {
        this.renameExpectedFolderPath(oldPath, file.path);
        this.enqueue({ type: "rename", oldPath, path: file.path });
      }
    }));
  }

  private registerMetadataEvents(): void {
    if (this.metadataEventsRegistered) return;
    this.metadataEventsRegistered = true;
    this.registerEvent(this.app.metadataCache.on("changed", (file) => {
      this.enqueueMetadata({ type: "modify", path: file.path });
    }));
    this.registerEvent(this.app.metadataCache.on("deleted", (file) => {
      this.enqueueMetadata({ type: "delete", path: file.path });
    }));
    // Resolution maps can settle after changed, or after rename without a new cache object.
    // Refresh only the derived body proof; the existing incremental events own graph updates.
    this.registerEvent(this.app.metadataCache.on("resolve", (file) => {
      if (!this.unloaded) this.bodyLinks.sourceChanged(file.path, true);
    }));
    this.registerEvent(this.app.metadataCache.on("resolved", () => {
      if (!this.unloaded) this.bodyLinks.sourceChanged(null, true);
    }));
  }

  private waitForInitialMetadataResolution(maxWaitMs = 1_000): Promise<void> {
    const generation = this.lifecycleGeneration;
    this.initialMetadataState = "waiting";
    return new Promise((resolve) => {
      this.initialMetadataGateResolve = resolve;
      const resolved = (): void => {
        this.handleInitialMetadataResolved(generation);
      };
      this.initialMetadataEventRef = this.app.metadataCache.on("resolved", resolved);
      this.initialMetadataTimeout = window.setTimeout(() => {
        if (!this.isCurrentLifecycle(generation) || this.initialMetadataState !== "waiting") {
          return;
        }
        this.initialMetadataState = "fallback";
        this.initialMetadataTimeout = null;
        this.initialMetadataGateResolve = null;
        resolve();
      }, maxWaitMs);
    });
  }

  private async ensureInitialMetadataResolution(): Promise<void> {
    if (this.initialMetadataState === "fallback" ||
      this.initialMetadataState === "resolved") return;
    if (this.initialMetadataPromise === null) {
      const request = this.waitForInitialMetadataResolution();
      const tracked = request.finally(() => {
        if (this.initialMetadataPromise === tracked) this.initialMetadataPromise = null;
      });
      this.initialMetadataPromise = tracked;
    }
    await this.initialMetadataPromise;
  }

  private handleInitialMetadataResolved(generation: number): void {
    if (!this.isCurrentLifecycle(generation)) return;
    const needsCorrection = this.initialMetadataState === "fallback";
    if (!needsCorrection && this.initialMetadataState !== "waiting") return;
    this.initialMetadataState = "resolved";
    this.bodyLinks?.sourceChanged(null, true);
    this.detachInitialMetadataListener();
    if (this.initialMetadataTimeout !== null) {
      window.clearTimeout(this.initialMetadataTimeout);
      this.initialMetadataTimeout = null;
    }
    const resolve = this.initialMetadataGateResolve;
    this.initialMetadataGateResolve = null;
    resolve?.();
    if (needsCorrection) this.enqueue({ type: "metadata-resolved", path: null });
  }

  private disposeInitialMetadataWait(): void {
    this.detachInitialMetadataListener();
    if (this.initialMetadataTimeout !== null) {
      window.clearTimeout(this.initialMetadataTimeout);
      this.initialMetadataTimeout = null;
    }
    const resolve = this.initialMetadataGateResolve;
    this.initialMetadataGateResolve = null;
    resolve?.();
  }

  private detachInitialMetadataListener(): void {
    if (this.initialMetadataEventRef === null) return;
    this.app.metadataCache.offref(this.initialMetadataEventRef);
    this.initialMetadataEventRef = null;
  }

  private isCurrentLifecycle(generation: number): boolean {
    return !this.unloaded && this.lifecycleGeneration === generation;
  }

  private enqueueMetadata(event: SourceEvent): void {
    this.bodyLinks?.sourceChanged(event.path, true);
    this.enqueue(event);
  }

  private enqueue(event: SourceEvent): void {
    this.bodyLinks?.invalidate();
    if (!this.runtimeStarted || this.unloaded) return;
    // Without a complete baseline, a future rebuild reads authoritative current Vault state.
    // Retaining arbitrary history after a failed first build only grows memory and cannot
    // safely manufacture a partial index. Events that arrive during staging are still replayed.
    if (this.coordinator.state === "rebuilding") {
      // The staging buffer coalesces these events before the first ready result.
      this.coordinator.enqueue(event);
      return;
    }
    if (!this.baselineAvailable) {
      this.discardPendingSourceEvents();
      return;
    }
    this.pendingSourceEvents.push(event);
    if (this.eventFlushTimer !== null) window.clearTimeout(this.eventFlushTimer);
    this.eventFlushTimer = window.setTimeout(() => {
      this.flushPendingSourceEvents();
    }, 100);
    this.eventMaxFlushTimer ??= window.setTimeout(() => {
      this.flushPendingSourceEvents();
    }, 500);
  }

  private flushPendingSourceEvents(): void {
    if (this.eventFlushTimer !== null) window.clearTimeout(this.eventFlushTimer);
    if (this.eventMaxFlushTimer !== null) window.clearTimeout(this.eventMaxFlushTimer);
    this.eventFlushTimer = null;
    this.eventMaxFlushTimer = null;
    if (!this.runtimeStarted || this.unloaded) {
      this.pendingSourceEvents = [];
      return;
    }
    if (!this.baselineAvailable && this.coordinator.state !== "rebuilding") return;
    const events = this.pendingSourceEvents;
    this.pendingSourceEvents = [];
    if (events.length === 0) return;
    for (const event of events) this.coordinator.enqueue(event);
    if (!this.baselineAvailable) return;
    if (this.notificationPending) return;
    const lifecycle = this.lifecycleGeneration;
    this.notificationPending = true;
    void this.coordinator.whenIdle()
      .then(() => {
        if (!this.isCurrentLifecycle(lifecycle)) return;
        if (this.eventFlushTimer !== null || this.pendingSourceEvents.length > 0) {
          this.notificationPending = false;
          return;
        }
        this.notificationPending = false;
        // A ready coordinator has a valid full baseline. Only an incremental
        // failure can have made its sidebar stale.
        if (this.coordinator.state === "ready" && this.query.getStatus().state === "stale") {
          this.query.setStatus({ state: "ready", current: 0, total: 0, errorMessage: null }, true);
        } else {
          this.query.notifyResults();
        }
        this.bodyLinks.invalidate();
      })
      .catch((error: unknown) => {
        if (!this.isCurrentLifecycle(lifecycle)) return;
        this.notificationPending = false;
        if (this.coordinator.state === "ready" && this.query.getStatus().state !== "scanning") {
          this.query.setStatus({
            state: "stale",
            current: 0,
            total: 0,
            errorMessage: errorMessage(error),
          });
        }
        this.reportError(error);
      });
  }

  private discardPendingSourceEvents(): void {
    if (this.eventFlushTimer !== null) window.clearTimeout(this.eventFlushTimer);
    if (this.eventMaxFlushTimer !== null) window.clearTimeout(this.eventMaxFlushTimer);
    this.eventFlushTimer = null;
    this.eventMaxFlushTimer = null;
    this.pendingSourceEvents = [];
  }

  private refreshEntrypoints(): void {
    const translator = createTranslator(this.settings.general.locale, getLanguage());
    const label = translator.t("command.openSidebar");
    if (this.ribbonElement === null) {
      this.ribbonElement = this.addRibbonIcon("link", label, () => {
        void this.activateView().catch((error: unknown) => this.reportError(error));
      });
    } else {
      this.ribbonElement.setAttribute("aria-label", label);
      this.ribbonElement.setAttribute("data-tooltip-position", "right");
    }
    if (this.openCommand === null) {
      this.openCommand = this.addCommand({
        id: "open-results",
        name: label,
        icon: "link",
        callback: () => {
          void this.activateView().catch((error: unknown) => this.reportError(error));
        },
      });
    } else {
      this.openCommand.name = label;
    }
    const rebuildLabel = translator.t("command.rebuildIndex");
    if (this.rebuildCommand === null) {
      this.rebuildCommand = this.addCommand({
        id: "rebuild-link-index",
        name: rebuildLabel,
        icon: "refresh-cw",
        callback: () => {
          void this.rebuild().catch((error: unknown) => this.reportError(error));
        },
      });
    } else {
      this.rebuildCommand.name = rebuildLabel;
    }
    this.bodyLinks?.refreshCommandName();
  }

  public ensureIndex(): Promise<void> {
    if (this.baselineAvailable) return Promise.resolve();
    return this.rebuild();
  }

  public getIndexStatus(): IndexStatus {
    return this.query.getStatus();
  }

  public subscribeToIndexStatus(listener: (status: IndexStatus) => void): () => void {
    return this.query.subscribe(() => listener(this.query.getStatus()));
  }

  public getIndexDiagnostics(): IndexDiagnosticsSnapshot {
    return this.coordinator.diagnostics;
  }

  public subscribeToIndexDiagnostics(
    listener: (snapshot: IndexDiagnosticsSnapshot) => void,
  ): () => void {
    return this.coordinator.subscribeDiagnostics(listener);
  }

  private openBrokenLink(result: BrokenLinkResult): Promise<void> {
    return this.openFile(result.sourcePath, async (leaf, file, signal) => {
      const view = leaf.view;
      if (view instanceof MarkdownView) {
        if (view.file !== file) return;
        const editor = view.editor;
        const source = editor.getValue();
        const cursor = await findCurrentMarkdownResultPosition(source, result, signal);
        if (cursor === null || signal.aborted || leaf.view !== view || view.editor !== editor ||
          view.file !== file || file.path !== result.sourcePath || this.app.vault.getFileByPath(file.path) !== file ||
          editor.getValue() !== source) return;
        editor.setCursor(cursor);
        editor.scrollIntoView({ from: cursor, to: cursor }, true);
      } else if (leaf.getViewState().state?.file === file.path) {
        this.showNonMarkdownLocation(result);
      }
    });
  }

  private showNonMarkdownLocation(result: BrokenLinkResult): void {
    const parts: string[] = [];
    if (result.location.canvasNodeId !== null) {
      parts.push(`node:${result.location.canvasNodeId}`);
    }
    if (result.location.line !== null) {
      const column = result.location.column === null ? "" : `:C${(result.location.column + 1).toString()}`;
      parts.push(`L${(result.location.line + 1).toString()}${column}`);
    }
    if (parts.length > 0) new Notice(`Link Integrity: ${parts.join(" · ")}`, 8_000);
  }

  private async openFile(
    path: string,
    onOpen?: (leaf: WorkspaceLeaf, file: TFile, signal: AbortSignal) => void | Promise<void>,
  ): Promise<void> {
    if (this.unloaded) return;
    const file = this.app.vault.getFileByPath(path);
    if (file === null) throw new Error(`Vault file no longer exists: ${path}`);
    const leaf = this.app.workspace.getLeaf(false);
    const previous = this.pendingFileOpens.get(leaf);
    previous?.controller.abort();
    const controller = new AbortController();
    const ownsFile = () => !controller.signal.aborted && file.path === path && this.app.vault.getFileByPath(path) === file;

    // The host can finish opening a file after a later click. Serialize only the
    // host opens in this pane; a newer click can cancel source verification immediately.
    const openIfCurrent = async () => { if (ownsFile()) await leaf.openFile(file); };
    const opened = previous === undefined ? Promise.resolve().then(openIfCurrent) : previous.opened.then(openIfCurrent, openIfCurrent);
    this.pendingFileOpens.set(leaf, { opened, controller });
    try {
      await opened;
      if (ownsFile()) await onOpen?.(leaf, file, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      if (this.pendingFileOpens.get(leaf)?.controller === controller) this.pendingFileOpens.delete(leaf);
    }
  }

  private showBrokenLinkActions(result: BrokenLinkResult, anchor: HTMLElement): void {
    const translator = createTranslator(this.settings.general.locale, getLanguage());
    const menu = new Menu().setParentElement(anchor);
    const occurrence = this.coordinator.index.getOccurrence(result.id);
    const targetPath = occurrence === null ? null : occurrenceTargetFilePath(occurrence);
    const rules: readonly {
      readonly title: string;
      readonly scope: IgnoreRuleScope;
      readonly kind: IgnoreMatcherKind;
      readonly value: string | null;
    }[] = [
      {
        title: translator.t("ignore.scope.ignoreOccurrence"),
        scope: "ignore-occurrence",
        kind: "occurrence-id",
        value: result.id,
      },
      {
        title: translator.t("ignore.scope.ignoreTarget"),
        scope: "ignore-target",
        kind: "target-path",
        value: targetPath,
      },
      {
        title: translator.t("ignore.scope.hideBroken"),
        scope: "hide-broken-result",
        kind: "source-path",
        value: result.sourcePath,
      },
    ];
    for (const rule of rules) {
      menu.addItem((item) => item
        .setTitle(rule.title)
        .setDisabled(rule.value === null)
        .onClick(() => {
          if (rule.value === null) return;
          void this.addIgnoreRule(rule.scope, rule.kind, rule.value, rule.title, anchor)
            .catch((error: unknown) => this.reportError(error));
        }));
    }
    if (targetPath === null) menu.addItem((item) => item
      .setTitle(translator.t("ignore.targetUnavailable")).setDisabled(true));
    showMenuAtAnchor(menu, anchor);
  }

  private showIsolatedFileActions(result: IsolatedFileResult, anchor: HTMLElement): void {
    const translator = createTranslator(this.settings.general.locale, getLanguage());
    const menu = new Menu().setParentElement(anchor);
    const explicitlyExpected = this.settings.isolatedFiles.expectedFilePaths.includes(result.path);
    if (explicitlyExpected) {
      menu.addItem((item) => item
        .setTitle(translator.t("sidebar.isolated.removeExpected"))
        .onClick(() => this.setExpectedFile(result.path, false, anchor.ownerDocument)));
    } else if (result.expectation.kind === "expected") {
      menu.addItem((item) => item
        .setTitle(translator.t("sidebar.isolated.expectedByRule"))
        .setDisabled(true));
    } else {
      menu.addItem((item) => item
        .setTitle(translator.t("sidebar.isolated.markExpected"))
        .onClick(() => this.setExpectedFile(result.path, true, anchor.ownerDocument)));
    }
    showMenuAtAnchor(menu, anchor);
  }

  private showIsolatedFolderActions(path: string, anchor: HTMLElement): void {
    const translator = createTranslator(this.settings.general.locale, getLanguage());
    const menu = new Menu().setParentElement(anchor);
    const actions = [
      {
        mode: "exact" as const,
        title: translator.t("sidebar.isolated.markFolderExpectedExact"),
      },
      {
        mode: "recursive" as const,
        title: translator.t("sidebar.isolated.markFolderExpectedRecursive"),
      },
    ];
    for (const action of actions) {
      const alreadyConfigured = findPureExpectedFolderRule(
        this.settings.isolatedFiles.expectedRules,
        path,
        action.mode,
      )?.enabled === true;
      menu.addItem((item) => item
        .setTitle(action.title)
        .setDisabled(alreadyConfigured)
        .onClick(() => this.addExpectedFolderRule(
          path,
          action.mode,
          anchor.ownerDocument,
        )));
    }
    showMenuAtAnchor(menu, anchor);
  }

  private addExpectedFolderRule(
    path: string,
    mode: "exact" | "recursive",
    document: Document,
  ): void {
    if (this.unloaded) return;
    const existing = findPureExpectedFolderRule(
      this.settings.isolatedFiles.expectedRules,
      path,
      mode,
    );
    if (existing?.enabled === true) return;
    const translator = createTranslator(this.settings.general.locale, getLanguage());
    const suffix = document.defaultView?.crypto.randomUUID?.() ?? Date.now().toString(36);
    const fullLabel = translator.t("sidebar.isolated.expectedFolderRuleName", { path });
    const name = fullLabel.length <= MAX_EXPECTED_RULE_NAME_LENGTH ? fullLabel :
      `…${fullLabel.slice(1 - MAX_EXPECTED_RULE_NAME_LENGTH).replace(/^[\uDC00-\uDFFF]/u, "")}`;
    const rule: ExpectedIsolationRule = existing === null ? {
      id: `expected-folder:${suffix}`,
      name,
      enabled: true,
      fileTypeFamilyIds: [],
      fileTypeCategoryIds: [],
      fileExtensions: [],
      folder: { path, mode },
      namingPatterns: [],
    } : { ...existing, enabled: true };
    const expectedRules = existing === null
      ? [...this.settings.isolatedFiles.expectedRules, rule]
      : this.settings.isolatedFiles.expectedRules.map((candidate) =>
        candidate.id === existing.id ? rule : candidate);
    this.updateSettings({
      ...this.settings,
      isolatedFiles: {
        ...this.settings.isolatedFiles,
        expectedRules,
      },
    }, "query-only");

    const applied = this.settings.isolatedFiles.expectedRules.find(({ id }) => id === rule.id);
    if (applied?.enabled !== true) return;
    const receipt = JSON.stringify(applied);
    const fragment = document.createDocumentFragment();
    const message = document.createElement("span");
    message.textContent = translator.t("sidebar.isolated.markedExpectedFolder", {
      path,
      scope: translator.t(mode === "exact"
        ? "settings.expected.folderExact"
        : "settings.expected.folderRecursive"),
    });
    const undo = document.createElement("button");
    undo.type = "button";
    undo.textContent = translator.t("common.undo");
    fragment.append(message, document.createTextNode(" "), undo);
    const notice = new Notice(fragment, 8_000);
    undo.addEventListener("click", () => {
      if (this.unloaded) return;
      const stored = this.settings.isolatedFiles.expectedRules.find(({ id }) => id === rule.id);
      if (JSON.stringify(stored) !== receipt) {
        undo.disabled = true;
        new Notice(translator.t("common.undoUnavailable"));
        notice.hide();
        return;
      }
      this.updateSettings({
        ...this.settings,
        isolatedFiles: {
          ...this.settings.isolatedFiles,
          expectedRules: existing === null
            ? this.settings.isolatedFiles.expectedRules.filter(({ id }) => id !== rule.id)
            : this.settings.isolatedFiles.expectedRules.map((candidate) =>
              candidate.id === rule.id ? existing : candidate),
        },
      }, "query-only");
      notice.hide();
    }, { once: true });
  }

  private setExpectedFile(path: string, expected: boolean, document: Document): void {
    if (this.unloaded) return;
    const file = this.app.vault.getFileByPath(path);
    if (file === null) return;
    const before = this.settings.isolatedFiles.expectedFilePaths;
    if (before.includes(path) === expected) return;
    const after = expected
      ? [...before, path]
      : before.filter((candidate) => candidate !== path);
    this.updateSettings({
      ...this.settings,
      isolatedFiles: {
        ...this.settings.isolatedFiles,
        expectedFilePaths: after,
      },
    }, "query-only");
    const translator = createTranslator(this.settings.general.locale, getLanguage());
    const fragment = document.createDocumentFragment();
    const message = document.createElement("span");
    message.textContent = translator.t(expected
      ? "sidebar.isolated.markedExpected"
      : "sidebar.isolated.removedExpected", { path });
    const undo = document.createElement("button");
    undo.type = "button";
    undo.textContent = translator.t("common.undo");
    fragment.append(message, document.createTextNode(" "), undo);
    const notice = new Notice(fragment, 8_000);
    undo.addEventListener("click", () => {
      if (this.unloaded) return;
      const currentPath = file.path;
      const current = this.settings.isolatedFiles.expectedFilePaths;
      if (this.app.vault.getFileByPath(currentPath) !== file || current.includes(currentPath) !== expected) {
        undo.disabled = true;
        new Notice(translator.t("common.undoUnavailable"));
        notice.hide();
        return;
      }
      this.updateSettings({
        ...this.settings,
        isolatedFiles: {
          ...this.settings.isolatedFiles,
          expectedFilePaths: expected
            ? current.filter((candidate) => candidate !== currentPath)
            : [...current, currentPath],
        },
      }, "query-only");
      notice.hide();
    }, { once: true });
  }

  private renameExpectedFilePath(oldPath: string, newPath: string): void {
    const currentPaths = this.settings.isolatedFiles.expectedFilePaths;
    const expectedFilePaths = currentPaths.includes(oldPath)
      ? currentPaths.map((path) => path === oldPath ? newPath : path)
      : currentPaths;
    const isolatedFiles = expectedFilePaths === currentPaths
      ? this.settings.isolatedFiles
      : { ...this.settings.isolatedFiles, expectedFilePaths };
    const previousIgnoreRules = this.settings.ignoreRules;
    const ignoreRules = renameOccurrenceRuleSources(previousIgnoreRules, oldPath, newPath);
    if (isolatedFiles === this.settings.isolatedFiles && ignoreRules === previousIgnoreRules) return;
    this.updateSettings({
      ...this.settings,
      isolatedFiles,
      ignoreRules,
    }, graphContributionRulesChanged(previousIgnoreRules, ignoreRules)
      ? "regraph"
      : "query-only");
  }

  private renameExpectedFolderPath(oldPath: string, newPath: string): void {
    const isolatedFiles = renameExpectedIsolationFolder(
      this.settings.isolatedFiles,
      oldPath,
      newPath,
    );
    const previousIgnoreRules = this.settings.ignoreRules;
    const ignoreRules = renameOccurrenceRuleSources(previousIgnoreRules, oldPath, newPath);
    if (isolatedFiles === this.settings.isolatedFiles && ignoreRules === previousIgnoreRules) return;
    this.updateSettings({ ...this.settings, isolatedFiles, ignoreRules },
      graphContributionRulesChanged(previousIgnoreRules, ignoreRules)
        ? "regraph"
        : "query-only");
  }

  private async addIgnoreRule(
    scope: IgnoreRuleScope,
    kind: IgnoreMatcherKind,
    value: string,
    label: string,
    anchor: HTMLElement,
  ): Promise<void> {
    await applySidebarIgnore({
      getSettings: () => this.settings,
      isActive: () => !this.unloaded,
      preview: (rule) => this.previewIgnoreRule(rule),
      update: (settings, impact) => this.updateSettings(settings, impact),
    }, scope, kind, value, label, anchor);
  }

  private persistViewState(
    state: SidebarViewState,
    previousState: SidebarViewState,
  ): void {
    if (this.unloaded) return;
    const changed = state.activeTab !== previousState.activeTab ||
      state.brokenView !== previousState.brokenView ||
      state.brokenGrouping !== previousState.brokenGrouping ||
      state.brokenSort !== previousState.brokenSort ||
      state.isolatedView !== previousState.isolatedView ||
      state.isolatedSort !== previousState.isolatedSort ||
      !setsEqual(state.expandedBrokenFolderPaths, previousState.expandedBrokenFolderPaths);
    if (!changed) return;
    this.settings = normalizeSettings({
      ...this.settings,
      ui: {
        activeSidebarTab: state.activeTab !== previousState.activeTab
          ? state.activeTab
          : this.settings.ui.activeSidebarTab,
        brokenView: state.brokenView !== previousState.brokenView
          ? state.brokenView
          : this.settings.ui.brokenView,
        brokenGrouping: state.brokenGrouping !== previousState.brokenGrouping
          ? state.brokenGrouping
          : this.settings.ui.brokenGrouping,
        brokenSort: state.brokenSort !== previousState.brokenSort
          ? state.brokenSort
          : this.settings.ui.brokenSort,
        isolatedView: state.isolatedView !== previousState.isolatedView
          ? state.isolatedView
          : this.settings.ui.isolatedView,
        isolatedSort: state.isolatedSort !== previousState.isolatedSort
          ? state.isolatedSort
          : this.settings.ui.isolatedSort,
        expandedBrokenFolderPaths: !setsEqual(
          state.expandedBrokenFolderPaths,
          previousState.expandedBrokenFolderPaths,
        )
          ? Array.from(state.expandedBrokenFolderPaths)
          : this.settings.ui.expandedBrokenFolderPaths,
      },
    });
    if (!this.settingsWriteProtected) this.saveCoordinator.schedule(this.settings);
  }

  private updateGraphContributionPolicy(): void {
    if (this.coordinator === undefined) return;
    const service = new IgnoreService(this.settings.ignoreRules);
    const policy: GraphContributionPolicy = service.getGraphContributionRules().length === 0
      ? ALLOW_ALL_GRAPH_CONTRIBUTION_POLICY
      : {
        allows: ({ occurrence, sourceFile }) =>
          !service.shouldExcludeGraphContribution(
            createOccurrenceIgnoreContext(occurrence, sourceFile.extension),
          ),
      };
    void this.coordinator.regraph(policy).then(() => {
      if (this.query !== undefined) this.query.notifyResults();
    }).catch((error: unknown) => this.reportError(error));
  }

  private reportError(error: unknown): void {
    const message = errorMessage(error);
    console.error("Link Integrity:", error);
    if (!this.unloaded) new Notice(`Link Integrity: ${message}`);
  }

  public reportSettingsError(error: unknown): void {
    this.reportError(error);
  }
}

function graphContributionRulesChanged(
  before: readonly IgnoreRule[],
  after: readonly IgnoreRule[],
): boolean {
  const fingerprint = (rules: readonly IgnoreRule[]): string => JSON.stringify([...new Set(
    rules.filter(({ scope, enabled }) => enabled && scope === "exclude-graph-contribution")
      .map(({ matcher }) => JSON.stringify([matcher.kind, matcher.value])),
  )].sort());
  return fingerprint(before) !== fingerprint(after);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function setsEqual(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  return left.size === right.size && Array.from(left).every((value) => right.has(value));
}

function showMenuAtAnchor(menu: Menu, anchor: HTMLElement): void {
  const rect = anchor.getBoundingClientRect();
  menu.showAtPosition({
    x: rect.left,
    y: rect.bottom,
    width: rect.width,
  }, anchor.ownerDocument);
}
