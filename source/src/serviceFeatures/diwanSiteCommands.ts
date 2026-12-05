import { Notice, type Plugin } from "@/deps.ts";

export function registerDiwanSiteCommands(plugin: Pick<Plugin, "addCommand" | "app">): void {
    const commands = [
        { action: "publish", name: "Publish this note", needsNote: true },
        { action: "unpublish", name: "Unpublish this note", needsNote: true },
        { action: "publish-many", name: "Publish many notes", needsNote: false },
        { action: "site-settings", name: "Site settings", needsNote: false },
        { action: "comments", name: "Moderate comments", needsNote: false },
    ] as const;
    for (const { action, name, needsNote } of commands) {
        plugin.addCommand({
            id: `site-${action}`,
            name: `${name} in the web editor`,
            callback: () => {
                const file = needsNote ? plugin.app.workspace.getActiveFile() : null;
                if (needsNote && file?.extension !== "md") {
                    new Notice("Open a Markdown note first.");
                    return;
                }
                const params = new URLSearchParams({ site: action });
                if (file) params.set("note", file.path);
                const url = new URL("https://edit.haseebshah.com/");
                url.hash = params.toString();
                window.open(url.href, "_blank", "noopener,noreferrer");
            },
        });
    }
}
