import { describe, expect, it, vi } from "vitest";
import { EVENT_REQUEST_CHECK_REMOTE_SIZE } from "@/common/events.ts";
import { useRemoteStorageSize } from "./remoteStorageSize";

function setup(threshold: number) {
    const addStartupHandler = vi.fn<(handler: () => Promise<boolean>) => void>();
    const addInitialiseHandler = vi.fn<(handler: () => Promise<boolean>) => void>();
    const askInPopup = vi.fn();
    const askSelectStringDialogue = vi.fn();
    const addCommand = vi.fn<(command: { callback: () => Promise<void> }) => void>();
    const getRemoteStatus = vi.fn(async () => ({ estimatedSize: 20 * 1024 * 1024 }));
    const onEvent = vi.fn();
    const settings = { notifyThresholdOfRemoteStorageSize: threshold };
    const host = {
        services: {
            API: { addLog: vi.fn(), addCommand, confirm: { askInPopup, askSelectStringDialogue } },
            appLifecycle: {
                onScanningStartupIssues: { addHandler: addStartupHandler },
                onInitialise: { addHandler: addInitialiseHandler },
            },
            context: { translate: (key: string) => key, events: { onEvent } },
            replicator: { getActiveReplicator: () => ({ getRemoteStatus }) },
            setting: {
                currentSettings: () => settings,
                applyPartial: vi.fn((value) => Object.assign(settings, value)),
            },
        },
    } as unknown as Parameters<typeof useRemoteStorageSize>[0];
    useRemoteStorageSize(host);
    return {
        startup: addStartupHandler.mock.calls[0]![0],
        initialise: addInitialiseHandler.mock.calls[0]![0],
        askInPopup,
        askSelectStringDialogue,
        addCommand,
        getRemoteStatus,
        onEvent,
    };
}

describe("remote storage size", () => {
    it.each([-1, 0])("starts quietly with threshold %d", async (threshold) => {
        const { startup, askInPopup, getRemoteStatus } = setup(threshold);
        await expect(startup()).resolves.toBe(true);
        expect(askInPopup).not.toHaveBeenCalled();
        expect(getRemoteStatus).not.toHaveBeenCalled();
    });

    it("still warns when the estimate exceeds a configured threshold", async () => {
        const { startup, askInPopup, getRemoteStatus } = setup(10);
        await expect(startup()).resolves.toBe(true);
        expect(getRemoteStatus).toHaveBeenCalledOnce();
        expect(askInPopup).toHaveBeenCalledWith(
            "remote-size-exceeded",
            expect.any(String),
            expect.any(Function),
            expect.any(Number)
        );
    });

    it("opens the existing review on request", async () => {
        const { initialise, addCommand, askSelectStringDialogue, onEvent } = setup(-1);
        await initialise();
        const review = addCommand.mock.calls[0]![0].callback;
        expect(onEvent).toHaveBeenCalledWith(EVENT_REQUEST_CHECK_REMOTE_SIZE, review);
        await review();
        expect(askSelectStringDialogue).toHaveBeenCalledOnce();
    });
});
