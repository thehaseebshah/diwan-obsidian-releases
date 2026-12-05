import { REMOTE_MINIO } from "@vrtmrz/livesync-commonlib/compat/common/types";

export const R2_CONNECTION_REQUIRED = "Use a Cloudflare R2 S3 API endpoint to synchronise this vault.";

export function isCloudflareR2Endpoint(endpoint: string | undefined): boolean {
    return /^https:\/\/[a-f0-9]{32}(?:\.(?:eu|fedramp|us))?\.r2\.cloudflarestorage\.com\/?$/i.test(
        endpoint?.trim() ?? ""
    );
}

export function isCloudflareR2Remote(settings: { remoteType: string; endpoint?: string }): boolean {
    return settings.remoteType === REMOTE_MINIO && isCloudflareR2Endpoint(settings.endpoint);
}
