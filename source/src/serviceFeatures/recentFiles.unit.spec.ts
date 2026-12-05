import { describe, expect, it, vi } from "vitest";
import type { Plugin } from "obsidian";
import { DiwanRecentFiles } from "../../vendor/recent-files/recentFiles.ts";

vi.mock("@/deps.ts", () => ({ ItemView: class {} }));

const path = "diwan-recent-files";
const historyKey = "diwan-recent-files-history";
const standalone = "recent-files-obsidian";

async function fixture(standaloneEnabled = false) {
    const enabledPlugins = new Set(standaloneEnabled ? [standalone] : []);
    const storage = new Map<string, unknown>();
    const handlers = new Map<string, (...args: never[]) => void>();
    const leaf = { detach: vi.fn() };
    const app = {
        plugins: { manifests: {}, enabledPlugins },
        loadLocalStorage: (key: string) => storage.get(key),
        saveLocalStorage: (key: string, data: unknown) => storage.set(key, structuredClone(data)),
        vault: {
            configDir: ".obsidian",
            adapter: { read: vi.fn(async () => '{"recentFiles":[{"path":"Old.md","basename":"Old"}]}') },
            on: (event: string, handler: (...args: never[]) => void) => handlers.set(event, handler),
        },
        workspace: {
            onLayoutReady: vi.fn<(callback: () => void) => void>(),
            on: (event: string, handler: (...args: never[]) => void) => handlers.set(event, handler),
            getActiveFile: () => null,
            getLeavesOfType: () => [],
            detachLeavesOfType: vi.fn(),
            ensureSideLeaf: vi.fn(async () => leaf),
        },
    };
    const feature = new DiwanRecentFiles({
        app, registerView: vi.fn(), registerHoverLinkSource: vi.fn(), registerEvent: vi.fn(), register: vi.fn(),
    } as unknown as Plugin);
    feature.register();
    app.workspace.onLayoutReady.mock.calls[0][0]();
    await vi.waitFor(() => expect(app.vault.adapter.read).toHaveBeenCalledOnce());
    if (!standaloneEnabled) await vi.waitFor(() => expect(app.workspace.ensureSideLeaf).toHaveBeenCalledOnce());
    return { app, feature, storage, handlers };
}

describe("Bundled Recent Files", () => {
    it("imports history and tracks opens, renames, and deletions even while the sidebar is hidden", async () => {
        const { app, feature, storage, handlers } = await fixture();
        expect(app.workspace.ensureSideLeaf).toHaveBeenCalledWith(path, "left", { reveal: false });
        await feature.setShowInSidebar(false);
        expect(app.workspace.detachLeavesOfType).toHaveBeenCalledWith(path);
        handlers.get("file-open")!({ path: "New.md", basename: "New" } as never);
        handlers.get("rename")!({ path: "Renamed.md", name: "Renamed.md" } as never, "New.md" as never);
        expect(storage.get(historyKey)).toEqual([
            { path: "Renamed.md", basename: "Renamed" }, { path: "Old.md", basename: "Old" },
        ]);
        handlers.get("delete")!({ path: "Old.md" } as never);
        expect(storage.get(historyKey)).toEqual([{ path: "Renamed.md", basename: "Renamed" }]);
    });

    it("defers to the standalone plug-in when it is already enabled", async () => {
        const { app, feature } = await fixture(true);
        await feature.setShowInSidebar(true);
        expect(app.workspace.ensureSideLeaf).not.toHaveBeenCalled();
    });
});
