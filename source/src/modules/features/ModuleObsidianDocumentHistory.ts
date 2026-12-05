import { FuzzySuggestModal, Notice, type TFile } from "@/deps.ts";
import { eventHub } from "@/common/events.ts";
import { EVENT_REQUEST_SHOW_HISTORY } from "./DocumentHistory/events.ts";
import type { FilePathWithPrefix, LoadedEntry, DocumentID } from "@vrtmrz/livesync-commonlib/compat/common/types";
import { AbstractObsidianModule } from "@/modules/AbstractObsidianModule.ts";
import { DocumentHistoryModal } from "./DocumentHistory/DocumentHistoryModal.ts";
import { fireAndForget } from "octagonal-wheels/promises";
import { isValidPath } from "@/common/utils.ts";

type DeletedFile = { path: FilePathWithPrefix; id: DocumentID; mtime: number };

export class ModuleObsidianDocumentHistory extends AbstractObsidianModule {
    _everyOnloadStart(): Promise<boolean> {
        this.addCommand({
            id: "livesync-history",
            name: "Show history",
            callback: () => {
                const file = this.services.vault.getActiveFilePath();
                if (file) this.showHistory(file, undefined);
            },
        });

        this.addCommand({
            id: "livesync-filehistory",
            name: "Pick a file to show history",
            callback: () => {
                fireAndForget(async () => await this.fileHistory());
            },
        });
        if (this.core.startupDatabaseOptions.cloudflareR2Only) {
            this.addCommand({
                id: "recently-deleted",
                name: "Recently deleted",
                callback: () => fireAndForget(() => this.showDeleted()),
            });
        }
        eventHub.onEvent(
            EVENT_REQUEST_SHOW_HISTORY,
            ({ file, fileOnDB }: { file: TFile | FilePathWithPrefix; fileOnDB: LoadedEntry }) => {
                this.showHistory(file, fileOnDB._id);
            }
        );
        return Promise.resolve(true);
    }

    showHistory(file: TFile | FilePathWithPrefix, id?: DocumentID) {
        new DocumentHistoryModal(this.app, this.core, this.plugin, file, id).open();
    }
    private async showDeleted(): Promise<void> {
        const database = this.localDatabase;
        try {
            const files: DeletedFile[] = [];
            for await (const entry of database.findAllNormalDocs()) {
                if (!("deleted" in entry && entry.deleted)) continue;
                const path = this.getPath(entry);
                if (
                    path.startsWith(".") ||
                    path.split("/").some((part) => !part || part === ".." || part === ".") ||
                    !isValidPath(path)
                )
                    continue;
                if (this.app.vault.getAbstractFileByPath(path)) continue;
                files.push({ path, id: entry._id, mtime: entry.mtime });
            }
            if (!files.length) {
                new Notice("No recently deleted files found on this device.");
                return;
            }
            files.sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path));
            const open = (file: DeletedFile) => fireAndForget(() => this.openDeletedHistory(file));
            const picker = new (class extends FuzzySuggestModal<DeletedFile> {
                getItems() {
                    return files;
                }
                getItemText(file: DeletedFile) {
                    return file.path;
                }
                onChooseItem(file: DeletedFile) {
                    open(file);
                }
            })(this.app);
            picker.setPlaceholder("Recently deleted · choose a file to review");
            picker.open();
        } catch {
            new Notice("Diwan could not read the list of deleted files. Try after syncing.");
        }
    }

    private async openDeletedHistory(file: DeletedFile): Promise<void> {
        try {
            const database = this.localDatabase;
            const head = await database.getDBEntryMeta(file.path, {}, true);
            if (!head || !("deleted" in head && head.deleted) || this.app.vault.getAbstractFileByPath(file.path)) {
                new Notice("This file is no longer deleted.");
                return;
            }
            const raw = await database.getRaw(file.id, { revs_info: true });
            for (const revision of raw._revs_info ?? []) {
                if (revision.status !== "available") continue;
                const saved = await database.getDBEntryMeta(file.path, { rev: revision.rev }, true);
                if (!saved || ("deleted" in saved && saved.deleted)) continue;
                new DocumentHistoryModal(
                    this.app,
                    this.core,
                    this.plugin,
                    file.path,
                    file.id,
                    revision.rev,
                    true
                ).open();
                return;
            }
            new Notice("This file has no readable revision to restore.");
        } catch {
            new Notice("Diwan could not open the deleted file’s history.");
        }
    }

    async fileHistory() {
        const notes: { id: DocumentID; path: FilePathWithPrefix; dispPath: string; mtime: number }[] = [];
        for await (const doc of this.localDatabase.findAllDocs()) {
            notes.push({ id: doc._id, path: this.getPath(doc), dispPath: this.getPath(doc), mtime: doc.mtime });
        }
        notes.sort((a, b) => b.mtime - a.mtime);
        const notesList = notes.map((e) => e.dispPath);
        const target = await this.core.confirm.askSelectString("File to view History", notesList);
        if (target) {
            const targetId = notes.find((e) => e.dispPath == target)!;
            this.showHistory(targetId.path, targetId.id);
        }
    }
    override onBindFunction(core: typeof this.core, services: typeof core.services): void {
        services.appLifecycle.onInitialise.addHandler(this._everyOnloadStart.bind(this));
    }
}
