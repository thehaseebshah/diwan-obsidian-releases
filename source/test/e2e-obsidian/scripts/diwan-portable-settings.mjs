import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createTemporaryVault, startObsidianPluginSession, withObsidianPage } from "@vrtmrz/obsidian-test-session";
import { requireObsidianCli, requireObsidianBinary } from "../runner/environment.ts";
const binary = requireObsidianBinary();
const cliBinary = requireObsidianCli();
const id = "diwan-livesync-r2";
const vault = await createTemporaryVault({ prefix: "diwan-settings-e2e-", pluginIds: [id] });
let session;
try {
    session = await startObsidianPluginSession({
        binary,
        cliBinary,
        vault,
        pluginId: id,
        artifactRoot: process.cwd(),
        waitForUiIdle: false,
    });
    console.log("Fresh isolated Obsidian and candidate opened");
    const files = {
        ".obsidian/hotkeys.json": '{"editor:toggle-bold":[{"modifiers":["Mod"],"key":"B"}]}',
        ".obsidian/app.json": '{"newLinkFormat":"absolute"}',
        ".obsidian/appearance.json": '{"cssTheme":"Fixture"}',
        ".obsidian/themes/Fixture/theme.css": "body { --fixture-testing: 1; }",
        ".obsidian/themes/Fixture/manifest.json":
            '{"name":"Fixture","version":"1.0.0","minAppVersion":"1.0.0","author":"Fixture"}',
        ".obsidian/plugins/settings-fixture/main.js": 'module.exports = class extends require("obsidian").Plugin {};',
        ".obsidian/plugins/settings-fixture/manifest.json":
            '{"id":"settings-fixture","name":"Fixture","version":"1.0.0","minAppVersion":"1.0.0"}',
    };
    const excluded = ".obsidian/plugins/settings-fixture/data.json";
    for (const [path, body] of Object.entries({ ...files, [excluded]: '{"test":"local only"}' })) {
        await mkdir(dirname(join(vault.path, path)), { recursive: true });
        await writeFile(join(vault.path, path), body);
    }
    const list = ".obsidian/community-plugins.json";
    await writeFile(join(vault.path, list), JSON.stringify([id, "settings-fixture"]));
    await withObsidianPage(session.remoteDebuggingPort, async (page) => {
        await page.waitForFunction(
            (id) => window.app.plugins.plugins[id]?.core?.addOns?.some((x) => x.restoreDiwanSettingsAfterFetch),
            id
        );
        const storedPaths = await page.evaluate(async (id) => {
            const core = window.app.plugins.plugins[id].core;
            const hidden = core.addOns.find((x) => x.restoreDiwanSettingsAfterFetch);
            await hidden.ensureProcessedCaches();
            Object.assign(hidden.settings, {
                isConfigured: true,
                encrypt: true,
                endpoint: `https://${"a".repeat(32)}.r2.cloudflarestorage.com`,
                remoteType: "MINIO",
                syncInternalFiles: true,
            });
            if (!hidden.isThisModuleEnabled()) throw new Error("Synthetic portable profile unavailable");
            await hidden._everyBeforeReplicate(false);
            return (await hidden.getAllDatabaseFiles()).map((e) => e.path);
        }, id);
        for (const path of Object.keys(files))
            assert.ok(
                storedPaths.some((e) => e.endsWith(path)),
                path
            );
        assert.ok(!storedPaths.some((e) => e.endsWith(excluded)));
        await page.evaluate(
            async ({ paths, id, list }) => {
                const adapter = window.app.vault.adapter;
                for (const path of paths) await adapter.remove(path);
                await adapter.write(list, JSON.stringify([id, "obsidian42-brat"]));
            },
            { paths: [...Object.keys(files), excluded, ".obsidian/diwan-portable-plugins.json"], id, list }
        );
        await page.evaluate(async (id) => {
            const core = window.app.plugins.plugins[id].core;
            const hidden = core.addOns.find((x) => x.restoreDiwanSettingsAfterFetch);
            hidden.settings.syncInternalFiles = false;
            // Reopening the database invalidates the previous processing caches.
            hidden.processedCacheStoreReady = false;
            hidden._fileInfoLastProcessed = undefined;
            hidden._databaseInfoLastProcessed = undefined;
            hidden._fileInfoLastKnown = undefined;
            const captured = [];
            hidden._log = (...args) => captured.push(String(args[0]));
            try {
                const isDatabaseReady = hidden._isDatabaseReady;
                hidden._isDatabaseReady = () => false;
                try {
                    await hidden.completeDiwanAccountDownload();
                    if (hidden.settings.syncInternalFiles) throw new Error("Restore ran before the database was ready");
                } finally {
                    hidden._isDatabaseReady = isDatabaseReady;
                }
                const isMainReady = hidden._isMainReady;
                hidden._isMainReady = () => true;
                try {
                    await hidden._everyBeforeReplicate(false);
                } finally {
                    hidden._isMainReady = isMainReady;
                }
                if (!hidden.settings.syncInternalFiles) throw new Error("Settings sync was not enabled after retry");
            } catch (error) {
                throw new Error(String(error) + "\n" + captured.join("\n"));
            }
        }, id);
        for (const [path, body] of Object.entries(files))
            assert.equal(await readFile(join(vault.path, path), "utf8"), body);
        assert.deepEqual(JSON.parse(await readFile(join(vault.path, list), "utf8")), [
            id,
            "obsidian42-brat",
            "settings-fixture",
        ]);
        await assert.rejects(readFile(join(vault.path, excluded)), { code: "ENOENT" });
        console.log(
            "Native Obsidian fixture verified settings, theme, hotkeys and compatible plugin restoration from the local downloaded-data equivalent"
        );
    });
} finally {
    await session?.app.stop();
    await vault.dispose();
}
