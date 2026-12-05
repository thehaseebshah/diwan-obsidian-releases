import { isCloudflareR2Endpoint, R2_CONNECTION_REQUIRED } from "@/common/core/settings/cloudflareR2";
import {
    REMOTE_MINIO,
    DEFAULT_SETTINGS,
    LOG_LEVEL_NOTICE,
    type ObsidianLiveSyncSettings,
    LOG_LEVEL_VERBOSE,
} from "@vrtmrz/livesync-commonlib/compat/common/types";
import { OPEN_JOINED_DEVICES } from "@/serviceFeatures/joinedDevices/command";
import { Menu, type ButtonComponent } from "@/deps.ts";
import { $msg } from "@/common/translation";
import { LiveSyncSetting as Setting } from "./LiveSyncSetting.ts";
import type { ObsidianLiveSyncSettingTab } from "./ObsidianLiveSyncSettingTab.ts";
import {
    setButtonAdditionalActionState,
    setButtonDestructiveState,
    setSettingAdditionalActionsState,
} from "./settingComponentStyles.ts";
import type { PageFunctions } from "./SettingPane.ts";
// import { visibleOnly } from "./SettingPane.ts";
import InfoPanel from "./InfoPanel.svelte";
import { writable } from "svelte/store";
import { SveltePanel } from "./SveltePanel.ts";
import { getE2EEConfigSummary } from "./settingUtils.ts";
import { SetupManager, UserMode } from "@/modules/features/SetupManager.ts";
import { OnDialogSettingsDefault, type AllSettings } from "./settingConstants.ts";
import {
    activateRemoteConfiguration,
    type RemoteConfiguration,
} from "@vrtmrz/livesync-commonlib/remote-configurations";
import { ConnectionStringParser } from "@vrtmrz/livesync-commonlib/compat/common/ConnectionString";
import type { RemoteConfigurationResult } from "@vrtmrz/livesync-commonlib/compat/common/ConnectionString";
import SetupRemoteBucket from "@/modules/features/SetupWizard/dialogs/SetupRemoteBucket.svelte";
import { syncActivatedRemoteSettings } from "./remoteConfigBuffer.ts";

function getSettingsFromEditingSettings(editingSettings: AllSettings): ObsidianLiveSyncSettings {
    const workObj = { ...editingSettings } as ObsidianLiveSyncSettings;
    const keys = Object.keys(OnDialogSettingsDefault) as (keyof ObsidianLiveSyncSettings)[];
    for (const k of keys) {
        delete workObj[k];
    }
    return workObj;
}

function syncIdDerivationSettings(target: Partial<ObsidianLiveSyncSettings>, source: ObsidianLiveSyncSettings): void {
    target.idDerivationVersion = source.idDerivationVersion;
    target.idDerivationKey = source.idDerivationKey;
}

function createRemoteConfigurationId(): string {
    return `remote-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function cloneRemoteConfigurations(
    configs: Record<string, RemoteConfiguration> | undefined
): Record<string, RemoteConfiguration> {
    return Object.fromEntries(Object.entries(configs || {}).map(([id, config]) => [id, { ...config }]));
}

function setEmojiButton(button: ButtonComponent, emoji: string, tooltip: string) {
    button.setButtonText(emoji);
    button.setTooltip(tooltip, { delay: 10, placement: "top" });
    // button.buttonEl.addClass("clickable-icon");
    button.buttonEl.addClass("mod-muted");
    return button;
}

export function paneRemoteConfig(
    this: ObsidianLiveSyncSettingTab,
    paneEl: HTMLElement,
    { addPanel }: PageFunctions
): void {
    new Setting(paneEl)
        .setName($msg("Joined devices"))
        .setDesc("Review device records for the active Cloudflare R2 connection.")
        .addButton((button) =>
            button.setButtonText($msg("Review devices")).onClick(async () => {
                const result = await this.services.UI.commands.invoke(OPEN_JOINED_DEVICES, undefined);
                if (result.status === "unavailable" || result.value === "unavailable") {
                    this.services.API.addLog(
                        "Joined devices are available after database startup with an active Cloudflare R2 connection.",
                        LOG_LEVEL_NOTICE
                    );
                }
            })
        );
    {
        /* E2EE */
        const E2EEInitialProps = {
            info: getE2EEConfigSummary({ ...this.editingSettings }),
        };
        const E2EESummaryWritable = writable(E2EEInitialProps);
        const updateE2EESummary = () => {
            E2EESummaryWritable.set({
                info: getE2EEConfigSummary(this.editingSettings),
            });
        };
        void addPanel(paneEl, $msg("E2EE Configuration"), () => {}).then((paneEl) => {
            const infoPanel = new SveltePanel(InfoPanel, paneEl, E2EESummaryWritable);
            this.lifetimeComponent.register(() => infoPanel.destroy());
            const setupButton = setSettingAdditionalActionsState(new Setting(paneEl).setName($msg("Configure E2EE")));
            setupButton
                .addButton((button) =>
                    setButtonDestructiveState(button)
                        .onClick(async () => {
                            const setupManager = this.core.getModule(SetupManager);
                            const originalSettings = getSettingsFromEditingSettings(this.editingSettings);
                            const originalIdDerivationVersion = this.core.settings.idDerivationVersion;
                            const originalIdDerivationKey = this.core.settings.idDerivationKey;
                            const applied = await setupManager.onlyE2EEConfiguration(UserMode.Update, originalSettings);
                            if (applied) {
                                this.editingSettings.encryptInternalMetadata =
                                    this.core.settings.encryptInternalMetadata;
                                this.editingSettings.acceptUnencryptedContent =
                                    this.core.settings.acceptUnencryptedContent;
                                if (this.initialSettings) {
                                    this.initialSettings.encryptInternalMetadata =
                                        this.core.settings.encryptInternalMetadata;
                                    this.initialSettings.acceptUnencryptedContent =
                                        this.core.settings.acceptUnencryptedContent;
                                }
                                this.requestUpdate();
                            }
                            if (
                                this.core.settings.idDerivationVersion !== originalIdDerivationVersion ||
                                this.core.settings.idDerivationKey !== originalIdDerivationKey
                            ) {
                                syncIdDerivationSettings(this.editingSettings, this.core.settings);
                                if (this.initialSettings) {
                                    syncIdDerivationSettings(this.initialSettings, this.core.settings);
                                }
                                this.requestUpdate();
                            }
                            updateE2EESummary();
                        })
                        .setButtonText($msg("Configure"))
                )
                .addButton((button) =>
                    setButtonDestructiveState(setButtonAdditionalActionState(button))
                        .onClick(async () => {
                            const setupManager = this.core.getModule(SetupManager);
                            const originalSettings = getSettingsFromEditingSettings(this.editingSettings);
                            await setupManager.onConfigureManually(originalSettings, UserMode.Update);
                            updateE2EESummary();
                        })
                        .setButtonText($msg("Configure And Change Remote"))
                );
            updateE2EESummary();
        });
    }
    {
        // TODO: very WIP. need to refactor the UI.
        void addPanel(paneEl, $msg("Connection settings"), () => {}).then((paneEl) => {
            const actions = new Setting(paneEl).setName($msg("Saved connections"));
            // actions.addButton((button) =>
            //     button
            //         .setButtonText("Change Remote and Setup")
            //         .setCta()
            //         .onClick(async () => {
            //             const setupManager = this.core.getModule(SetupManager);
            //             const originalSettings = getSettingsFromEditingSettings(this.editingSettings);
            //             await setupManager.onSelectServer(originalSettings, UserMode.Update);
            //         })
            // );

            // Connection List
            const listContainer = paneEl.createDiv({ cls: "sls-remote-list" });
            const syncRemoteConfigurationBuffers = () => {
                const currentConfigs = cloneRemoteConfigurations(this.core.settings.remoteConfigurations);
                this.editingSettings.remoteConfigurations = currentConfigs;
                this.editingSettings.activeConfigurationId = this.core.settings.activeConfigurationId;
                syncIdDerivationSettings(this.editingSettings, this.core.settings);
                if (this.initialSettings) {
                    this.initialSettings.remoteConfigurations = cloneRemoteConfigurations(currentConfigs);
                    this.initialSettings.activeConfigurationId = this.core.settings.activeConfigurationId;
                    syncIdDerivationSettings(this.initialSettings, this.core.settings);
                }
            };
            const persistRemoteConfigurations = async (synchroniseActiveRemote: boolean = false) => {
                await this.services.setting.updateSettings((currentSettings) => {
                    currentSettings.remoteConfigurations = cloneRemoteConfigurations(
                        this.editingSettings.remoteConfigurations
                    );
                    currentSettings.activeConfigurationId = this.editingSettings.activeConfigurationId;
                    if (synchroniseActiveRemote && currentSettings.activeConfigurationId) {
                        const activated = activateRemoteConfiguration(
                            currentSettings,
                            currentSettings.activeConfigurationId
                        );
                        if (activated) {
                            return activated;
                        }
                    }
                    return currentSettings;
                }, true);

                if (synchroniseActiveRemote) {
                    // Keep both buffers aligned with the newly activated remote before saving any remaining dirty keys.
                    syncActivatedRemoteSettings(this.editingSettings, this.core.settings);
                    if (this.initialSettings) {
                        syncActivatedRemoteSettings(this.initialSettings, this.core.settings);
                    }
                    await this.saveAllDirtySettings();
                }

                syncRemoteConfigurationBuffers();
                this.requestUpdate();
            };
            const runRemoteSetup = async (
                baseSettings: ObsidianLiveSyncSettings
            ): Promise<ObsidianLiveSyncSettings | false> => {
                const { dialogManager } = this.core.getModule(SetupManager);
                const bucketConf = await dialogManager.openWithExplicitCancel(SetupRemoteBucket, baseSettings);
                if (bucketConf === "cancelled" || typeof bucketConf !== "object") return false;
                return { ...baseSettings, ...bucketConf, remoteType: REMOTE_MINIO };
            };
            const createBaseRemoteSettings = (): ObsidianLiveSyncSettings => ({
                ...DEFAULT_SETTINGS,
                ...getSettingsFromEditingSettings(this.editingSettings),
            });
            const createNewRemoteSettings = (): ObsidianLiveSyncSettings => ({
                ...DEFAULT_SETTINGS,
                encrypt: this.editingSettings.encrypt,
                usePathObfuscation: this.editingSettings.usePathObfuscation,
                encryptInternalMetadata: this.editingSettings.encryptInternalMetadata,
                passphrase: this.editingSettings.passphrase,
                idDerivationVersion: this.editingSettings.idDerivationVersion,
                idDerivationKey: this.editingSettings.idDerivationKey,
                configPassphraseStore: this.editingSettings.configPassphraseStore,
            });
            const addRemoteConfiguration = async () => {
                const name = await this.services.UI.confirm.askString("Remote name", "Display name", "New Remote");
                if (name === false) {
                    return;
                }
                const nextSettings = await runRemoteSetup(createNewRemoteSettings());
                if (!nextSettings) {
                    return;
                }
                const id = createRemoteConfigurationId();
                const configs = cloneRemoteConfigurations(this.editingSettings.remoteConfigurations);
                configs[id] = {
                    id,
                    name: name.trim() || "New Remote",
                    uri: ConnectionStringParser.serialize({ type: "s3", settings: nextSettings }),
                    isEncrypted: false,
                };
                this.editingSettings.remoteConfigurations = configs;
                if (!this.editingSettings.activeConfigurationId) {
                    this.editingSettings.activeConfigurationId = id;
                }
                await persistRemoteConfigurations(this.editingSettings.activeConfigurationId === id);
                refreshList();
            };
            const importRemoteConfiguration = async () => {
                const importedURI = await this.services.UI.confirm.askString(
                    "Import connection",
                    "Paste a connection string",
                    ""
                );
                if (importedURI === false) {
                    return;
                }

                const trimmedURI = importedURI.trim();
                if (trimmedURI === "") {
                    return;
                }

                let parsed: RemoteConfigurationResult;
                try {
                    parsed = ConnectionStringParser.parse(trimmedURI);
                } catch (ex) {
                    this.services.API.addLog(`Failed to import remote configuration!`, LOG_LEVEL_NOTICE);
                    this.services.API.addLog(ex, LOG_LEVEL_VERBOSE);
                    return;
                }

                if (parsed.type !== "s3" || !isCloudflareR2Endpoint(parsed.settings.endpoint)) {
                    this.services.API.addLog(R2_CONNECTION_REQUIRED, LOG_LEVEL_NOTICE);
                    return;
                }
                const defaultName = `Cloudflare R2 ${parsed.settings.bucket}`;
                const name = await this.services.UI.confirm.askString("Remote name", "Display name", defaultName);
                if (name === false) {
                    return;
                }

                const id = createRemoteConfigurationId();
                const configs = cloneRemoteConfigurations(this.editingSettings.remoteConfigurations);
                configs[id] = {
                    id,
                    name: name.trim() || defaultName,
                    uri: ConnectionStringParser.serialize(parsed),
                    isEncrypted: false,
                };
                this.editingSettings.remoteConfigurations = configs;
                if (!this.editingSettings.activeConfigurationId) {
                    this.editingSettings.activeConfigurationId = id;
                }
                await persistRemoteConfigurations(this.editingSettings.activeConfigurationId === id);
                refreshList();
            };
            actions.addButton((button) =>
                setEmojiButton(button, "➕", "Add new connection").onClick(async () => {
                    await addRemoteConfiguration();
                })
            );
            actions.addButton((button) =>
                setEmojiButton(button, "📥", "Import connection").onClick(async () => {
                    await importRemoteConfiguration();
                })
            );
            const refreshList = () => {
                listContainer.empty();
                const configs = this.editingSettings.remoteConfigurations || {};
                for (const config of Object.values(configs)) {
                    let remote: RemoteConfigurationResult;
                    try {
                        remote = ConnectionStringParser.parse(config.uri);
                    } catch {
                        continue;
                    }
                    if (remote.type !== "s3" || !isCloudflareR2Endpoint(remote.settings.endpoint)) continue;
                    const remoteSettings = remote.settings;
                    const row = new Setting(listContainer)
                        .setName(config.name)
                        .setDesc(config.uri.split("@").pop() || ""); // Show host part for privacy

                    if (config.id === this.editingSettings.activeConfigurationId) {
                        row.nameEl.addClass("sls-active-remote-name");
                        row.nameEl.appendText(" (Active)");
                    }

                    row.addButton((btn) =>
                        setEmojiButton(btn, "🔧", "Configure").onClick(async () => {
                            const workSettings = {
                                ...createBaseRemoteSettings(),
                                ...remoteSettings,
                                remoteType: REMOTE_MINIO,
                            };
                            const nextSettings = await runRemoteSetup(workSettings);
                            if (!nextSettings) {
                                return;
                            }

                            const nextConfigs = cloneRemoteConfigurations(this.editingSettings.remoteConfigurations);
                            nextConfigs[config.id] = {
                                ...config,
                                uri: ConnectionStringParser.serialize({ type: "s3", settings: nextSettings }),
                                isEncrypted: false,
                            };
                            this.editingSettings.remoteConfigurations = nextConfigs;
                            await persistRemoteConfigurations(config.id === this.editingSettings.activeConfigurationId);
                            refreshList();
                        })
                    );
                    row.addButton((btn) =>
                        btn
                            .setButtonText("✅")
                            .setTooltip("Activate", { delay: 10, placement: "top" })
                            .setDisabled(config.id === this.editingSettings.activeConfigurationId)
                            .onClick(async () => {
                                this.editingSettings.activeConfigurationId = config.id;
                                await persistRemoteConfigurations(true);
                                refreshList();
                            })
                    );

                    row.addButton((btn) =>
                        setEmojiButton(btn, "…", "More actions").onClick(() => {
                            const menu = new Menu()
                                .addItem((item) => {
                                    item.setTitle("🪪 Rename").onClick(async () => {
                                        const nextName = await this.services.UI.confirm.askString(
                                            "Remote name",
                                            "Display name",
                                            config.name
                                        );
                                        if (nextName === false) {
                                            return;
                                        }
                                        const nextConfigs = cloneRemoteConfigurations(
                                            this.editingSettings.remoteConfigurations
                                        );
                                        nextConfigs[config.id] = {
                                            ...config,
                                            name: nextName.trim() || config.name,
                                        };
                                        this.editingSettings.remoteConfigurations = nextConfigs;
                                        await persistRemoteConfigurations();
                                        refreshList();
                                    });
                                })
                                .addItem((item) => {
                                    item.setTitle("📤 Export").onClick(async () => {
                                        await this.services.UI.promptCopyToClipboard(
                                            `Remote configuration: ${config.name}`,
                                            config.uri
                                        );
                                    });
                                })
                                .addItem((item) => {
                                    item.setTitle("🧬 Duplicate").onClick(async () => {
                                        const nextName = await this.services.UI.confirm.askString(
                                            "Duplicate remote",
                                            "Display name",
                                            `${config.name} (Copy)`
                                        );
                                        if (nextName === false) {
                                            return;
                                        }

                                        const nextId = createRemoteConfigurationId();
                                        const nextConfigs = cloneRemoteConfigurations(
                                            this.editingSettings.remoteConfigurations
                                        );
                                        nextConfigs[nextId] = {
                                            ...config,
                                            id: nextId,
                                            name: nextName.trim() || `${config.name} (Copy)`,
                                        };
                                        this.editingSettings.remoteConfigurations = nextConfigs;
                                        await persistRemoteConfigurations();
                                        refreshList();
                                    });
                                })
                                .addSeparator()
                                .addItem((item) => {
                                    item.setTitle("📡 Fetch remote settings").onClick(async () => {
                                        const workSettings = {
                                            ...createBaseRemoteSettings(),
                                            ...remoteSettings,
                                            remoteType: REMOTE_MINIO,
                                        };
                                        const newTweaks =
                                            await this.services.tweakValue.checkAndAskUseRemoteConfiguration(
                                                workSettings
                                            );
                                        if (newTweaks.result !== false) {
                                            this.editingSettings = { ...this.editingSettings, ...newTweaks.result };
                                            this.requestUpdate();
                                        }
                                    });
                                })
                                .addSeparator()
                                .addItem((item) => {
                                    item.setTitle($msg("🗑 Delete")).onClick(async () => {
                                        const confirmed = await this.services.UI.confirm.askYesNoDialog(
                                            $msg("Delete remote configuration '${name}'?", { name: config.name }),
                                            { title: $msg("Delete Remote Configuration"), defaultOption: "No" }
                                        );
                                        if (confirmed !== "yes") {
                                            return;
                                        }

                                        const nextConfigs = cloneRemoteConfigurations(
                                            this.editingSettings.remoteConfigurations
                                        );
                                        delete nextConfigs[config.id];
                                        this.editingSettings.remoteConfigurations = nextConfigs;

                                        let syncActiveRemote = false;
                                        if (this.editingSettings.activeConfigurationId === config.id) {
                                            const nextActiveId = Object.keys(nextConfigs)[0] || "";
                                            this.editingSettings.activeConfigurationId = nextActiveId;
                                            syncActiveRemote = nextActiveId !== "";
                                        }

                                        await persistRemoteConfigurations(syncActiveRemote);
                                        refreshList();
                                    });
                                });
                            const rect = btn.buttonEl.getBoundingClientRect();
                            menu.showAtPosition({ x: rect.left, y: rect.bottom });
                        })
                    );
                }
            };
            refreshList();
        });
    }
    // new Setting(paneEl)
    //     .setDesc("Generate ES256 Keypair for testing")
    //     .addButton((button) =>
    //         button.setButtonText("Generate").onClick(async () => {
    //             const crypto = await getWebCrypto();
    //             const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    //                 "sign",
    //                 "verify",
    //             ]);
    //             const pubKey = await crypto.subtle.exportKey("spki", keyPair.publicKey);
    //             const privateKey = await crypto.subtle.exportKey("pkcs8", keyPair.privateKey);
    //             const encodedPublicKey = await arrayBufferToBase64Single(pubKey);
    //             const encodedPrivateKey = await arrayBufferToBase64Single(privateKey);

    //             const privateKeyPem = `> -----BEGIN PRIVATE KEY-----\n> ${encodedPrivateKey}\n> -----END PRIVATE KEY-----`;
    //             const publicKeyPem = `> -----BEGIN PUBLIC KEY-----\\n${encodedPublicKey}\\n-----END PUBLIC KEY-----`;

    //             const title = $msg("Setting.GenerateKeyPair.Title");
    //             const msg = $msg("Setting.GenerateKeyPair.Desc", {
    //                 public_key: publicKeyPem,
    //                 private_key: privateKeyPem,
    //             });
    //             await MarkdownRenderer.render(
    //                 this.plugin.app,
    //                 "## " + title + "\n\n" + msg,
    //                 generatedKeyDivEl,
    //                 "/",
    //                 this.plugin
    //             );
    //         })
    //     )
    //     .addOnUpdate(
    //         combineOnUpdate(
    //             this.enableOnlySyncDisabled,
    //             visibleOnly(() => this.editingSettings.useJWT)
    //         )
    //     );

    void addPanel(paneEl, $msg("obsidianLiveSyncSettingTab.titleNotification"), () => {}).then((paneEl) => {
        new Setting(paneEl).autoWireNumeric("notifyThresholdOfRemoteStorageSize", {});
    });
}
