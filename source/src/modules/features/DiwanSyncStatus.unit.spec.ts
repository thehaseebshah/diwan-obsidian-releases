import { describe, expect, test } from "vitest";
import { diwanSyncStatus, diwanTransferLog } from "./DiwanSyncStatus.ts";

const ready = { configured: true, paused: false, applying: false, pending: false };

describe("Diwan sync status", () => {
    test("shows the transfer direction without protocol terminology or counters", () => {
        expect(diwanSyncStatus("JOURNAL_SEND", ready)).toBe("Uploading changes…");
        expect(diwanSyncStatus("JOURNAL_RECEIVE", ready)).toBe("Downloading changes…");
    });

    test("shows one offline state even if replication was in progress", () => {
        expect(diwanSyncStatus("COMPLETED", { ...ready, offline: true })).toBe("Offline");
        expect(diwanSyncStatus("JOURNAL_RECEIVE", { ...ready, offline: true })).toBe("Offline");
        expect(diwanSyncStatus("COMPLETED", ready)).toBe("Synced");
    });

    test("waits for incoming changes to be applied before showing synced", () => {
        expect(diwanSyncStatus("COMPLETED", { ...ready, applying: true })).toBe("Applying changes…");
        expect(diwanSyncStatus("COMPLETED", ready)).toBe("Synced");
    });

    test("keeps batch counts in the log and preserves unmatched diagnostic messages", () => {
        expect(diwanTransferLog("Receiving Journal: 104")).toBe("Downloading change batch 104");
        expect(diwanTransferLog("Uploading journal: 3 / ...")).toBe("Uploaded change batch 3");
        expect(diwanTransferLog("Could not upload journal")).toBeUndefined();
    });
});
