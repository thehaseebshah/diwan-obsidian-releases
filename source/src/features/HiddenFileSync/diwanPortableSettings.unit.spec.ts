import { describe, expect, it } from "vitest";
import {
    isDiwanPortablePath,
    recordDiwanPortablePlugins,
    restoreDiwanPortablePlugins,
} from "./diwanPortableSettings.ts";

describe("Diwan portable settings", () => {
    it("allows portable settings and plug-in install files, with no device state or traversal", () => {
        for (const path of [
            "app.json",
            "hotkeys.json",
            "appearance.json",
            "core-plugins.json",
            "themes/Minimal/manifest.json",
            "themes/Minimal/theme.css",
            "snippets/example.css",
            "plugins/calendar/main.js",
            "plugins/calendar/manifest.json",
        ])
            expect(isDiwanPortablePath(".obsidian/" + path, ".obsidian")).toBe(true);
        for (const path of [
            "workspace.json",
            "workspace-mobile.json",
            "community-plugins.json",
            "sync.json",
            "plugins/calendar/data.json",
            "plugins/obsidian42-brat/main.js",
            "plugins/diwan-livesync-r2/manifest.json",
            "plugins/../hotkeys.json",
        ])
            expect(isDiwanPortablePath(".obsidian/" + path, ".obsidian")).toBe(false);
        expect(isDiwanPortablePath(".other/hotkeys.json", ".obsidian")).toBe(false);
        expect(isDiwanPortablePath(".obsidian/plugins", ".obsidian", true)).toBe(true);
        expect(isDiwanPortablePath(".obsidian/plugins/obsidian42-brat", ".obsidian", true)).toBe(false);
    });

    it("restores the compatible source selection and preserves the fresh vault's BRAT and Diwan", async () => {
        const files = new Map<string, string>();
        const adapter = {
            exists: async (path: string) => files.has(path),
            read: async (path: string) => files.get(path)!,
            write: async (path: string, data: string) => {
                files.set(path, data);
            },
        };
        files.set(".obsidian/community-plugins.json", '["diwan-livesync-r2","calendar","desktop","broken"]');
        await recordDiwanPortablePlugins(adapter, ".obsidian");
        files.set(".obsidian/community-plugins.json", '["diwan-livesync-r2","obsidian42-brat"]');
        files.set(".obsidian/plugins/calendar/main.js", "synthetic");
        files.set(".obsidian/plugins/calendar/manifest.json", '{"id":"calendar","minAppVersion":"1.7.2"}');
        files.set(".obsidian/plugins/desktop/main.js", "synthetic");
        files.set(
            ".obsidian/plugins/desktop/manifest.json",
            '{"id":"desktop","minAppVersion":"1.7.2","isDesktopOnly":true}'
        );
        expect(await restoreDiwanPortablePlugins(adapter, ".obsidian", true, () => true)).toBe(1);
        expect(JSON.parse(files.get(".obsidian/community-plugins.json")!)).toEqual([
            "diwan-livesync-r2",
            "obsidian42-brat",
            "calendar",
        ]);
        const content = files.get(".obsidian/diwan-portable-plugins.json");
        const local = await recordDiwanPortablePlugins(adapter, ".obsidian", undefined, false);
        await recordDiwanPortablePlugins(adapter, ".obsidian", local);
        expect(files.get(".obsidian/diwan-portable-plugins.json")).toBe(content);
    });
});
