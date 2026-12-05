import { LiveSyncBaseCore } from "@/LiveSyncBaseCore";
import { isCloudflareR2Remote } from "@/common/core/settings/cloudflareR2";
import { createLiveSyncBrowserServiceHub } from "@/apps/browser/createLiveSyncBrowserServiceHub";
import { initialiseServiceModulesFSAPI } from "./serviceModules/FSAPIServiceModules";
import { useOfflineScanner } from "@vrtmrz/livesync-commonlib/compat/serviceFeatures/offlineScanner";
import { useRemoteConfiguration } from "@vrtmrz/livesync-commonlib/compat/serviceFeatures/remoteConfig";
import { useRedFlagFeatures } from "@/serviceFeatures/redFlag";
import { DEFAULT_SETTINGS, type FilePath, type ObsidianLiveSyncSettings } from "@vrtmrz/livesync-commonlib/compat/common/types";
import { decodeSettingsFromSetupURI } from "@vrtmrz/livesync-commonlib/compat/API/processSetting";
import { readAsBlob } from "@vrtmrz/livesync-commonlib/compat/common/utils";
import { isReplicationCompleted, NO_INTERACTION } from "@vrtmrz/livesync-commonlib/replication";
import { encodeTimeBoundSetupURI } from "@vrtmrz/livesync-commonlib/setup-uri";
import { FileSystemAccessStorageAdapter } from "@vrtmrz/livesync-commonlib/browser";
import { createWebStorageValueStore } from "@vrtmrz/value-store/web-storage";
import type { ServiceContext } from "@vrtmrz/livesync-commonlib/context";
import { answerPairingRequest, newPairingChallenge, openAccountSetup, type PairingRequest } from "@/common/core/pairing/diwanPairing";

export async function readAccountSetup() {
    const challenge = await newPairingChallenge();
    const { id, key } = challenge.request;
    const response = await fetch(`/api/browser/vault-bootstrap/${id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key }),
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error("Account setup is unavailable.");
    const { senderKey, envelope } = await response.json();
    return await openAccountSetup(challenge, id, senderKey, envelope);
}

export async function makeDeviceApproval(request: PairingRequest, link: string, passphrase: string) {
    const settings = await decodeSetup(link, passphrase);
    if (!settings.encrypt || !settings.passphrase) throw new Error("This vault does not have encryption enabled.");
    const response = await answerPairingRequest(request);
    const { uri } = await encodeTimeBoundSetupURI(settings, response.passphrase, { mode: "ephemeral" });
    const callback = new URL("obsidian://diwan-pair");
    callback.searchParams.set("request", request.id);
    callback.searchParams.set("key", response.senderKey);
    callback.searchParams.set("envelope", uri);
    return { url: callback.href, code: response.verificationCode };
}

export { encodePairingEnvelope, pairingRequestCode, pairingReturnProof, readPairingRequest } from "@/common/core/pairing/diwanPairing";

export async function importSetupLink(link: string, passphrase: string): Promise<string> {
    const settings = await decodeSetup(link, passphrase);
    return (await encodeTimeBoundSetupURI(settings, passphrase, { mode: "persistent" })).uri;
}

async function decodeSetup(link: string, passphrase: string): Promise<ObsidianLiveSyncSettings> {
    const decoded = await decodeSettingsFromSetupURI(link.trim(), passphrase);
    if (!decoded || !isCloudflareR2Remote(decoded) || !decoded.bucket || !decoded.accessKey || !decoded.secretKey) {
        throw new Error("Use a setup link from a device connected to Cloudflare R2.");
    }
    return {
        ...DEFAULT_SETTINGS,
        ...decoded,
        remoteConfigurations: {},
        activeConfigurationId: "",
        P2P_ActiveRemoteConfigurationId: "",
        P2P_Enabled: false,
        isConfigured: true,
        // A source device may export its link while its local database is rebuilding.
        suspendFileWatching: false,
        suspendParseReplicationResult: false,
        syncOnSave: false,
        syncOnStart: false,
        syncOnFileOpen: false,
        periodicReplication: false,
        liveSync: false,
        usePluginSync: false,
        syncInternalFiles: false,
        useCustomRequestHandler: false,
        forcePathStyle: true,
        bucketCustomHeaders: "",
        additionalSuffixOfDatabaseName: "",
        configPassphraseStore: "",
    };
}

export async function openJournal(link: string, passphrase: string, debug?: (message: unknown) => void) {
    const settings = await decodeSetup(link, passphrase);
    const namespace = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(
        JSON.stringify([settings.endpoint, settings.bucket, settings.bucketPrefix,
            settings.pathNormalizationVersion, settings.idDerivationVersion, settings.idDerivationKey])
    ));
    const name = "diwan-r2-" + Array.from(new Uint8Array(namespace), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const opfs = await navigator.storage.getDirectory();
    const root = await opfs.getDirectoryHandle(name, { create: true });
    const disk = new FileSystemAccessStorageAdapter(root);
    let current = settings;
    const hub = createLiveSyncBrowserServiceHub({
        deviceValues: createWebStorageValueStore(localStorage, { prefix: name + ":" }),
        getSystemVaultName: () => name,
        API: debug ? { addLog: debug } : undefined,
        settings: {
            load: () => Promise.resolve(current),
            save: (value) => { current = value; return Promise.resolve(); },
        },
    });
    // Commonlib's loader expects persisted settings, including the encrypted ID key.
    // Let its ordinary settings writer serialise the decoded link into this in-memory store.
    await hub.setting.applyExternalSettings(settings, true);
    const core = new LiveSyncBaseCore<ServiceContext, never>(
        hub,
        (host, services) => initialiseServiceModulesFSAPI(root, host, services),
        () => [],
        () => [] as never[],
        (host) => {
            useOfflineScanner(host);
            useRemoteConfiguration(host);
            useRedFlagFeatures(host);
        },
        { cloudflareR2Only: true, recoverFileReflectionFailures: true }
    );
    try {
        if (!await hub.control.onLoad()) throw new Error("Could not open the browser’s sync database.");
        await hub.control.onReady();
        if (!hub.database.isDatabaseReady()) throw new Error("Could not open the browser’s sync database.");
    } catch (error) {
        await hub.control.onUnload().catch(() => {});
        throw error;
    }

    function pathOf(path: string): FilePath {
        if (!path || path.split("/").some((part) => !part || part === "." || part === "..") || path.includes("\\") || path.includes("\u0000")) {
            throw new Error("Invalid vault path.");
        }
        return path as FilePath;
    }

    const adapter = core.serviceModules.storageAccess;
    const fileHandler = core.serviceModules.fileHandler;
    const read = (path: string) => disk.readBinary(pathOf(path)).then((data) => new Uint8Array(data));
    const journal = {
        async sync() {
            const result = await hub.replication.replicateUnattended({ trigger: "periodic", interaction: NO_INTERACTION });
            if (!isReplicationCompleted(result)) throw new Error("R2 sync did not finish. Check the bucket connection and try again.");
            const deadline = Date.now() + 15_000;
            while (hub.replication.replicationResultCount.value > 0) {
                if (Date.now() >= deadline) throw new Error("R2 transfer finished. Some files are still being applied.");
                await new Promise((resolve) => setTimeout(resolve, 50));
            }
            if (!await hub.fileProcessing.commitPendingFileEvents()) throw new Error("Some vault changes could not be applied.");
        },
        async list() {
            const files: { path: string; mtime: number; size: number; fileId: string; revision: string }[] = [];
            for await (const entry of core.localDatabase.findAllNormalDocs()) {
                if ("deleted" in entry && entry.deleted) continue;
                if (entry.path.startsWith(".")) continue;
                files.push({ path: String(entry.path), mtime: entry.mtime, size: entry.size, fileId: String(entry._id), revision: entry._rev });
            }
            return files;
        },
        async read(path: string) {
            const name = pathOf(path);
            return await disk.exists(name) ? await read(name) : null;
        },
        async write(path: string, bytes: Uint8Array) {
            const name = pathOf(path);
            if (!await adapter.writeFileAuto(name, bytes.slice().buffer)) throw new Error("Could not write the vault file.");
            if (!await fileHandler.storeFileToDB(name)) throw new Error("Saved on this device. Could not add it to the sync journal.");
        },
        async remove(path: string) {
            const name = pathOf(path);
            if (!await fileHandler.deleteFileFromDB(name)) throw new Error("Could not add the deletion to the sync journal.");
            await disk.remove(name);
        },
        async rename(from: string, to: string) {
            const name = pathOf(to);
            const oldName = pathOf(from);
            const bytes = await read(from);
            if (await adapter.isExists(name)) throw new Error("The destination is already in use.");
            if (!await adapter.writeFileAuto(name, bytes.buffer)) throw new Error("Could not write the renamed file.");
            const file = await adapter.getFileStub(name);
            if (!file || !await fileHandler.renameFileInDB(file, oldName)) {
                throw new Error("Could not add the rename to the sync journal.");
            }
            await disk.remove(oldName);
        },
        async history(path: string) {
            const name = pathOf(path);
            const head = await core.localDatabase.getDBEntryMeta(name, { revs_info: true }, true);
            if (!head) return [];
            const raw = await core.localDatabase.getRaw(head._id, { revs_info: true });
            const versions: { id: string; fileId: string; size: number; createdAt: number }[] = [];
            for (const rev of raw._revs_info ?? []) {
                if (rev.status !== "available") continue;
                const entry = await core.localDatabase.getDBEntryMeta(name, { rev: rev.rev }, true);
                if (entry) versions.push({ id: rev.rev, fileId: path, size: entry.size, createdAt: entry.mtime });
            }
            return versions;
        },
        async versionText(path: string, rev: string) {
            const entry = await core.localDatabase.readDBEntry(pathOf(path), { rev }, false, false, true, true);
            return entry ? readAsBlob(entry).text() : null;
        },
        async deleted() {
            const files: { path: string; fileId: string }[] = [];
            for await (const entry of core.localDatabase.findAllNormalDocs()) {
                if ("deleted" in entry && entry.deleted && !entry.path.startsWith(".")) {
                    files.push({ path: entry.path, fileId: entry.path });
                }
            }
            return files;
        },
        async restore(path: string) {
            const versions = await journal.history(path);
            for (const { id } of versions) {
                const entry = await core.localDatabase.readDBEntry(pathOf(path), { rev: id }, false, false, true, true);
                if (!entry || ("deleted" in entry && entry.deleted)) continue;
                await journal.write(path, new Uint8Array(await readAsBlob(entry).arrayBuffer()));
                return;
            }
            throw new Error("This file has no readable revision to restore.");
        },
        async close() {
            await hub.control.onUnload();
        },
        async forget() {
            if (!await hub.database.resetDatabase()) throw new Error("The local sync database could not be cleared.");
            await hub.control.onUnload();
            await opfs.removeEntry(name, { recursive: true });
        },
    };
    return journal;
}
