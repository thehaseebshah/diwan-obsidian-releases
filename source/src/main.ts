import { useReflectionRecoveryReview } from "./serviceFeatures/replication/reflectionRecoveryReview";
import type { ReplicationSchedulingViews } from "./serviceFeatures/replicationScheduling";
import { LOG_LEVEL_URGENT } from "octagonal-wheels/common/logger";
import { getLanguage, Notice, Plugin, type App, type PluginManifest } from "./deps";
import { setGetLanguage } from "@vrtmrz/livesync-commonlib/compat/common/coreEnvFunctions";
setGetLanguage(getLanguage);
import { LiveSyncCommands } from "./features/LiveSyncCommands.ts";
import { HiddenFileSync } from "./features/HiddenFileSync/CmdHiddenFileSync.ts";
import { ConfigSync } from "./features/ConfigSync/CmdConfigSync.ts";
// import { ModuleDev } from "./modules/extras/ModuleDev.ts";

import { ModuleLog } from "./modules/features/ModuleLog.ts";
import { withOwnedResource } from "octagonal-wheels/resource";
import { ModuleObsidianEvents } from "./modules/essentialObsidian/ModuleObsidianEvents.ts";
import { ModuleObsidianSettingDialogue } from "./modules/features/ModuleObsidianSettingTab.ts";
import { ModuleObsidianDocumentHistory } from "./modules/features/ModuleObsidianDocumentHistory.ts";
import { ModuleObsidianGlobalHistory } from "./modules/features/ModuleGlobalHistory.ts";
import type { InjectableServiceHub } from "@vrtmrz/livesync-commonlib/compat/services/implements/injectable/InjectableServiceHub";
import type { PendingStorageEventStore } from "@vrtmrz/livesync-commonlib/compat/managers/adapters";
import { LocalDatabaseMaintenance } from "./features/LocalDatabaseMainte/CmdLocalDatabaseMainte.ts";
import { ObsidianServiceHub } from "./modules/services/ObsidianServiceHub.ts";
import { ObsidianRebuilder } from "@/serviceModules/ObsidianRebuilder.ts";
import { ServiceDatabaseFileAccess } from "@/serviceModules/DatabaseFileAccess.ts";
import { ServiceFileAccessObsidian } from "@/serviceModules/ServiceFileAccessImpl.ts";
import { StorageAccessManager } from "@vrtmrz/livesync-commonlib/compat/managers/StorageProcessingManager";
import { ServiceFileHandler } from "./serviceModules/FileHandler.ts";
import { FileAccessObsidian } from "./serviceModules/FileAccessObsidian.ts";
import { StorageEventManagerObsidian } from "./managers/StorageEventManagerObsidian.ts";
import type { ServiceModules } from "./types.ts";
import { setNoticeClass } from "@vrtmrz/livesync-commonlib/compat/mock_and_interop/wrapper";
import type { ObsidianServiceContext } from "@/modules/services/ObsidianServiceContext";
import { LiveSyncBaseCore } from "./LiveSyncBaseCore.ts";
import { ModuleObsidianSettingsAsMarkdown } from "./modules/features/ModuleObsidianSettingAsMarkdown.ts";
import { SetupManager } from "./modules/features/SetupManager.ts";
import { enableI18nFeature } from "./serviceFeatures/onLayoutReady/enablei18n.ts";
import { useOfflineScanner } from "@vrtmrz/livesync-commonlib/compat/serviceFeatures/offlineScanner";
import { useRemoteConfiguration } from "@vrtmrz/livesync-commonlib/compat/serviceFeatures/remoteConfig";
import { useRemoteStorageSize } from "./serviceFeatures/remoteStorageSize";
import { useRedFlagFeatures } from "./serviceFeatures/redFlag.ts";
import { useSetupProtocolFeature } from "./serviceFeatures/setupObsidian/setupProtocol.ts";
import { useSetupQRCodeFeature } from "@/serviceFeatures/setupObsidian/qrCode";
import { useSetupURIFeature } from "@/serviceFeatures/setupObsidian/setupUri";
import {
    showOnboardingInvitation,
    useSetupManagerHandlersFeature,
} from "./serviceFeatures/setupObsidian/setupManagerHandlers.ts";
import { useReviewHarness } from "./serviceFeatures/useReviewHarness.ts";
import { useCompatibilityReview } from "./serviceFeatures/compatibilityReview.ts";
import { createObsidianCompatibilityReviewUi } from "./serviceFeatures/compatibilityReviewObsidian.ts";
import { createFileReflectionProvenance } from "./serviceModules/FileReflectionProvenance.ts";
import { useInteractiveConflictResolutionFeature } from "./serviceFeatures/interactiveConflictResolution";
import { createConflictResolveDialogueFactory } from "./modules/features/InteractiveConflictResolving/ConflictResolveModal.ts";
import { useObsidianReplicationRibbonFeature } from "./serviceFeatures/obsidianReplicationRibbon.ts";
import { useSyncGuardFeature } from "./serviceFeatures/syncGuard";
import { SyncGuardOverlay } from "./serviceFeatures/syncGuard/SyncGuardOverlay";
import { useStartupLifecycleFeature } from "./serviceFeatures/startupLifecycle";
import { useJoinedDevicesFeature } from "./serviceFeatures/useJoinedDevices";
import { useDatabaseDiagnosticsFeature } from "./serviceFeatures/useDatabaseDiagnostics";
import { useDatabaseConnectionRecovery } from "./serviceFeatures/databaseConnectionRecovery";
import { registerDiwanSiteCommands } from "./serviceFeatures/diwanSiteCommands";
import { DiwanRecentFiles } from "../vendor/recent-files/recentFiles.ts";
import { RozgoSuggest } from "./serviceFeatures/rozgo";
export type LiveSyncCore = LiveSyncBaseCore<ObsidianServiceContext, LiveSyncCommands>;
export default class ObsidianLiveSyncPlugin extends Plugin {
    core: LiveSyncCore;
    recentFiles?: DiwanRecentFiles;
    #readPendingContinuousStart?: ReplicationSchedulingViews["readPendingContinuousStart"];

    /** Network failure awaiting a CouchDB LiveSync start in this Vault, if any. */
    get pendingContinuousStart() {
        return this.#readPendingContinuousStart?.();
    }

    /**
     * Initialise service modules.
     */
    private initialiseServiceModules(
        core: LiveSyncBaseCore<ObsidianServiceContext, LiveSyncCommands>,
        services: InjectableServiceHub<ObsidianServiceContext>,
        pendingEventStore: PendingStorageEventStore
    ): ServiceModules {
        const storageAccessManager = new StorageAccessManager();
        // If we want to implement to the other platform, implement ObsidianXXXXXService.
        const vaultAccess = new FileAccessObsidian(this.app, {
            storageAccessManager: storageAccessManager,
            vaultService: services.vault,
            settingService: services.setting,
            APIService: services.API,
            pathService: services.path,
        });
        services.appLifecycle.onUnload.addHandler(() => {
            vaultAccess.dispose();
            return Promise.resolve(true);
        });
        const storageEventManager = new StorageEventManagerObsidian(this, core, {
            pendingEventStore,
            fileProcessing: services.fileProcessing,
            setting: services.setting,
            vaultService: services.vault,
            storageAccessManager: storageAccessManager,
            APIService: services.API,
        });
        useDatabaseConnectionRecovery(core, storageEventManager, () => services.context.isHostActive());
        const storageAccess = new ServiceFileAccessObsidian({
            API: services.API,
            setting: services.setting,
            fileProcessing: services.fileProcessing,
            vault: services.vault,
            appLifecycle: services.appLifecycle,
            storageEventManager: storageEventManager,
            storageAccessManager: storageAccessManager,
            vaultAccess: vaultAccess,
        });

        const databaseFileAccess = new ServiceDatabaseFileAccess({
            events: services.context.events,
            API: services.API,
            database: services.database,
            path: services.path,
            storageAccess: storageAccess,
            vault: services.vault,
        });

        const fileHandler = new ServiceFileHandler({
            events: services.context.events,
            API: services.API,
            databaseFileAccess: databaseFileAccess,
            conflict: services.conflict,
            setting: services.setting,
            fileProcessing: services.fileProcessing,
            vault: services.vault,
            path: services.path,
            replication: services.replication,
            storageAccess: storageAccess,
            fileReflectionProvenance: createFileReflectionProvenance(services.keyValueDB, true),
        });
        const rebuilder = new ObsidianRebuilder({
            path: services.path,
            events: services.context.events,
            API: services.API,
            database: services.database,
            appLifecycle: services.appLifecycle,
            setting: services.setting,
            remote: services.remote,
            databaseEvents: services.databaseEvents,
            replication: services.replication,
            replicator: services.replicator,
            UI: services.UI,
            vault: services.vault,
            fileHandler: fileHandler,
            fileProcessing: services.fileProcessing,
            storageAccess: storageAccess,
            control: services.control,
        });
        return {
            rebuilder,
            fileHandler,
            databaseFileAccess,
            storageAccess,
        };
    }

    /**
     * @obsolete Use services.setting.saveSettingData instead. Save the settings to the disk. This is usually called after changing the settings in the code, to persist the changes.
     */
    async saveSettings() {
        await this.core.services.setting.saveSettingData();
    }

    async setDiwanSettingsSync(enabled: boolean): Promise<void> {
        const sync = this.core.getAddOn<HiddenFileSync>(HiddenFileSync.name);
        if (!sync) throw new Error("Obsidian settings sync is unavailable.");
        await sync.setDiwanSettingsSync(enabled);
    }

    constructor(app: App, manifest: PluginManifest) {
        super(app, manifest);
        // Maybe no more need to setNoticeClass, but for safety, set it in the constructor of the main plugin class.
        // TODO: remove this.
        setNoticeClass(Notice);

        const serviceHub = new ObsidianServiceHub(this);
        const pendingEventStore = serviceHub.pendingEventStore;

        this.core = new LiveSyncBaseCore(
            serviceHub,
            (core, services) => this.initialiseServiceModules(core, services, pendingEventStore),
            (core) => {
                const extraModules = [
                    new ModuleObsidianEvents(this, core),
                    new ModuleObsidianSettingDialogue(this, core),
                    new ModuleObsidianSettingsAsMarkdown(core),
                    new ModuleLog(this, core),
                    new ModuleObsidianDocumentHistory(this, core),
                    new ModuleObsidianGlobalHistory(this, core),
                    // new ModuleDev(this, core),
                    new SetupManager(core), // this should be moved to core?
                ];
                return extraModules;
            },
            (core) => {
                const addOns = [new ConfigSync(core), new HiddenFileSync(core), new LocalDatabaseMaintenance(core)];
                return addOns;
            },
            (core, coreFeatureViews) => {
                this.#readPendingContinuousStart = coreFeatureViews.readPendingContinuousStart;
                useReflectionRecoveryReview(core, coreFeatureViews.reflectionRecovery, serviceHub.context.noticeGroups);
                //TODO Fix: useXXXX
                const featuresInitialiser = enableI18nFeature;
                const curriedFeature = () => featuresInitialiser(core);
                core.services.appLifecycle.onLayoutReady.addHandler(curriedFeature);
                const setupManager = core.getModule(SetupManager);
                useObsidianReplicationRibbonFeature(core);
                useSyncGuardFeature(core, (onBypass) => new SyncGuardOverlay(this.app.workspace.containerEl, onBypass));
                useDatabaseDiagnosticsFeature(core);
                useJoinedDevicesFeature(core, serviceHub.context.noticeGroups, {
                    showVersionNotices: !core.startupDatabaseOptions.cloudflareR2Only,
                });
                useRemoteConfiguration(core);

                useSetupProtocolFeature(core, setupManager);
                if (core.startupDatabaseOptions.cloudflareR2Only) {
                    registerDiwanSiteCommands(this);
                    this.addCommand({
                        id: "restore-obsidian-settings",
                        name: "Restore Obsidian settings",
                        checkCallback: (checking) => {
                            if (!core.settings.isConfigured) return false;
                            if (!checking) {
                                void (async () => {
                                    try {
                                        const restored = await core.getAddOn<HiddenFileSync>(HiddenFileSync.name)
                                            ?.restoreDiwanSettingsAfterFetch();
                                        if (!restored) new Notice("No shared Obsidian settings are ready to restore.");
                                    } catch (error) {
                                        new Notice(error instanceof Error ? error.message : "Could not restore Obsidian settings.");
                                    }
                                })();
                            }
                            return true;
                        },
                    });
                    core.services.appLifecycle.onLoaded.addHandler(() => {
                        setupManager.registerDiwanPairing();
                        return Promise.resolve(true);
                    });
                }
                useSetupQRCodeFeature(core);
                useSetupURIFeature(core);
                useSetupManagerHandlersFeature(core, setupManager);
                useOfflineScanner(core);
                useRedFlagFeatures(core, async () => {
                    await core.getAddOn<HiddenFileSync>(HiddenFileSync.name)?.completeDiwanAccountDownload();
                });
                useRemoteStorageSize(core);
                useInteractiveConflictResolutionFeature(
                    core,
                    createConflictResolveDialogueFactory(this.app, serviceHub.setting)
                );
                const compatibilityReview = useCompatibilityReview(
                    core,
                    createObsidianCompatibilityReviewUi(core.confirm)
                );
                useStartupLifecycleFeature(core, {
                    inviteToOnboarding: () => showOnboardingInvitation(core, setupManager),
                    waitForCompatibilityReview: () => compatibilityReview.openReview(),
                });
                useReviewHarness(core, this, compatibilityReview);
            },
            { recoverFileReflectionFailures: true, cloudflareR2Only: true }
        );
    }

    private async _startUp() {
        if (!(await this.core.services.control.onLoad())) return;
        const onReady = this.core.services.control.onReady.bind(this.core.services.control);
        this.app.workspace.onLayoutReady(onReady);
    }
    override onload() {
        this.recentFiles = new DiwanRecentFiles(this);
        this.recentFiles.register();
        this.registerEditorSuggest(new RozgoSuggest(this.app));
        void this._startUp();
    }
    override onunload(): void {
        void withOwnedResource(this.core.getModule(ModuleLog).logResource, () =>
            this.core.services.control.onUnload().catch((error) => {
                this.core.services.API.addLog(
                    "Failed to unload Self-hosted LiveSync: " + String(error),
                    LOG_LEVEL_URGENT,
                    "shutdown"
                );
            })
        );
    }
}
