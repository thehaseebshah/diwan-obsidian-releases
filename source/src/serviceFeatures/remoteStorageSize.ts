import { EVENT_REQUEST_CHECK_REMOTE_SIZE } from "@/common/events.ts";
import {
    onNotifyRemoteSizeExceedFactory,
    scanAllStat,
    type useCheckRemoteSize,
} from "@vrtmrz/livesync-commonlib/compat/serviceFeatures/checkRemoteSize";
import { createInstanceLogFunction } from "@vrtmrz/livesync-commonlib/compat/services/lib/logUtils";

export function useRemoteStorageSize(host: Parameters<typeof useCheckRemoteSize>[0]): void {
    const { API, appLifecycle, context, setting } = host.services;
    const log = createInstanceLogFunction("SFCheckRemoteSize", API);
    const checkThreshold = onNotifyRemoteSizeExceedFactory(host, log);

    appLifecycle.onScanningStartupIssues.addHandler(async () =>
        setting.currentSettings().notifyThresholdOfRemoteStorageSize > 0 ? await checkThreshold() : true
    );
    appLifecycle.onInitialise.addHandler(async () => {
        const review = async () => {
            await scanAllStat(host, log, true, "dialogue");
        };
        API.addCommand({
            id: "livesync-reset-remote-size-threshold-and-check",
            name: "Reset notification threshold and check the remote database usage",
            callback: review,
        });
        context.events.onEvent(EVENT_REQUEST_CHECK_REMOTE_SIZE, review);
        return true;
    });
}
