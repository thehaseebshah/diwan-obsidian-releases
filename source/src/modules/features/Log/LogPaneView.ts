import { WorkspaceLeaf } from "@/deps.ts";
import LogPaneComponent from "./LogPane.svelte";
import type ObsidianLiveSyncPlugin from "@/main.ts";
import { SvelteItemView } from "@/modules/coreObsidian/UI/SvelteItemView.ts";
import { $msg } from "@/common/translation";
import { mount } from "svelte";
import { VIEW_TYPE_LOG } from "./viewType.ts";
//Log view
export class LogPaneView extends SvelteItemView {
    instantiateComponent(target: HTMLElement) {
        return mount(LogPaneComponent, {
            target: target,
            props: {
                close: () => {
                    this.leaf.detach();
                },
            },
        });
    }

    plugin: ObsidianLiveSyncPlugin;
    override icon = "view-log";
    title: string = "";
    override navigation = false;

    override getIcon(): string {
        return "view-log";
    }

    constructor(leaf: WorkspaceLeaf, plugin: ObsidianLiveSyncPlugin) {
        super(leaf);
        this.plugin = plugin;
    }

    getViewType() {
        return VIEW_TYPE_LOG;
    }

    getDisplayText() {
        // TODO: This function is not reactive and does not update the title based on the current language
        return this.plugin.core.startupDatabaseOptions?.cloudflareR2Only ? "Diwan sync log" : $msg("logPane.title");
    }
}
