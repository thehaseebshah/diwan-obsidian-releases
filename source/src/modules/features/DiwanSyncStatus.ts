import type { ReplicationStatics } from "@vrtmrz/livesync-commonlib/replication";

export function diwanSyncStatus(
    status: ReplicationStatics["syncStatus"],
    { configured, paused, applying, pending, offline = false }: {
        configured: boolean; paused: boolean; applying: boolean; pending: boolean; offline?: boolean;
    }
): string {
    if (!configured) return "Set up sync";
    if (offline) return "Offline";
    if (status === "JOURNAL_SEND") return "Uploading changes…";
    if (status === "JOURNAL_RECEIVE") return "Downloading changes…";
    if (paused || status === "PAUSED") return "Sync paused";
    if (status === "ERRORED") return "Sync stopped · Open sync log";
    if (applying) return "Applying changes…";
    if (status === "STARTED" || status === "CONNECTED") return "Checking for changes…";
    if (pending) return "Changes waiting to sync";
    return status === "COMPLETED" ? "Synced" : "Ready to sync";
}

export function diwanMobileSyncState(message: string): "offline" | "attention" | "active" | "idle" {
    if (message === "Offline") return "offline";
    if (/^(?:Sync stopped|Set up sync)|File needs attention|File excluded from sync/.test(message)) return "attention";
    if (/^(?:Uploading|Downloading|Applying|Checking) /.test(message)) return "active";
    return "idle";
}

export function diwanTransferLog(message: string): string | undefined {
    const packing = /^Packing Journal: (\d+)\s*\/\s*(\d+)$/i.exec(message);
    if (packing) return `Preparing changes (${packing[1]} of ${packing[2]} records checked)`;

    const upload = /^Uploading journal: (\d+)\s*\/\s*\.\.\.$/i.exec(message);
    if (upload) return `Uploaded change batch ${upload[1]}`;

    const download = /^Receiving Journal: (\d+)$/i.exec(message);
    if (download) return `Downloading change batch ${download[1]}`;

    const uploaded = /^Uploading journal: All \d+ chunk\(s\) uploaded$/i.test(message);
    if (uploaded) return "Upload finished";

    const packed = /^Packing Journal: Finished\. Processed \d+ doc\(s\) into \d+ chunk\(s\)$/i.test(message);
    if (packed) return "Finished preparing changes";

    if (message === "Packing Journal: Start sending") return "Preparing changes to upload";
    if (message === "Packing Journal: No journals to be packed!") return "No changes to upload";
    if (message === "Receiving Journal: Getting list of remote journal") return "Checking for changes to download";
    if (message === "Receiving Journal: No journals needs to be downloaded") return "No changes to download";

    return undefined;
}
