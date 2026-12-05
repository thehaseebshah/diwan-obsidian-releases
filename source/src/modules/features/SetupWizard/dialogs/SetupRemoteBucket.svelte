<script lang="ts">
    import DialogHeader from "@/modules/services/LiveSyncUI/components/DialogHeader.svelte";
    import Guidance from "@/modules/services/LiveSyncUI/components/Guidance.svelte";
    import Decision from "@/modules/services/LiveSyncUI/components/Decision.svelte";
    import UserDecisions from "@/modules/services/LiveSyncUI/components/UserDecisions.svelte";
    import InfoNote from "@/modules/services/LiveSyncUI/components/InfoNote.svelte";
    import InputRow from "@/modules/services/LiveSyncUI/components/InputRow.svelte";
    import Password from "@/modules/services/LiveSyncUI/components/Password.svelte";
    import {
        type BucketSyncSetting,
        type ObsidianLiveSyncSettings,
        DEFAULT_SETTINGS,
        PREFERRED_JOURNAL_SYNC,
        RemoteTypes,
    } from "@vrtmrz/livesync-commonlib/compat/common/types";

    import { onMount } from "svelte";
    import { getDialogContext, type GuestDialogProps } from "@/modules/services/LiveSyncUI/svelteDialog";
    import { copyTo, pickBucketSyncSettings } from "@vrtmrz/livesync-commonlib/compat/common/utils";
    import { TYPE_CANCELLED, type SetupRemoteBucketResultType } from "./setupDialogTypes";
    import { $msg as translateMessage } from "@/common/translation";
    import { withOwnedRemoteResource } from "@/common/core/replication/ownedRemoteResource";
    import { isCloudflareR2Endpoint, R2_CONNECTION_REQUIRED } from "@/common/core/settings/cloudflareR2";
    import { REMOTE_RESOURCE_KINDS } from "@vrtmrz/livesync-commonlib/replication";

    const default_setting = pickBucketSyncSettings(DEFAULT_SETTINGS);

    let syncSetting = $state<BucketSyncSetting>({ ...default_setting });

    type Props = GuestDialogProps<SetupRemoteBucketResultType, BucketSyncSetting>;

    const { setResult, getInitialData }: Props = $props();

    onMount(() => {
        if (getInitialData) {
            const initialData = getInitialData();
            if (initialData) {
                copyTo(initialData, syncSetting);
            }
        }
    });
    let error = $state("");
    const connectionError = "Could not connect to R2. Check the endpoint, bucket name, and access keys.";
    const context = getDialogContext();
    const isEndpointValid = $derived(isCloudflareR2Endpoint(syncSetting.endpoint));
    const canProceed = $derived(
        isEndpointValid &&
            syncSetting.accessKey.trim() !== "" &&
            syncSetting.secretKey.trim() !== "" &&
            syncSetting.bucket.trim() !== ""
    );

    function generateSetting() {
        const connSetting: BucketSyncSetting = {
            ...syncSetting,
            endpoint: syncSetting.endpoint.trim(),
            region: "auto",
            forcePathStyle: true,
            useCustomRequestHandler: true,
            bucketCustomHeaders: "",
        };
        const trialSettings: BucketSyncSetting = {
            ...connSetting,
        };

        const trialRemoteSetting: ObsidianLiveSyncSettings = {
            ...DEFAULT_SETTINGS,
            ...PREFERRED_JOURNAL_SYNC,
            remoteType: RemoteTypes.REMOTE_MINIO,
            ...trialSettings,
        };
        return trialRemoteSetting;
    }

    let processing = $state(false);
    async function checkConnection() {
        try {
            processing = true;
            const trialRemoteSetting = generateSetting();
            const probe = await context.services.replicator.createRemoteResource(
                REMOTE_RESOURCE_KINDS.CONNECTION,
                trialRemoteSetting
            );
            if (!probe) return connectionError;
            const result = await withOwnedRemoteResource(probe, (ownedProbe) =>
                ownedProbe.check({ createIfMissing: false, showResult: false })
            );
            return result.ok ? "" : connectionError;
        } catch {
            return connectionError;
        } finally {
            processing = false;
        }
    }

    async function checkAndCommit() {
        error = "";
        error = await checkConnection();
        if (!error) setResult(pickBucketSyncSettings(generateSetting()));
    }

    function cancel() {
        setResult(TYPE_CANCELLED);
    }
</script>

<DialogHeader title="Cloudflare R2" />
<Guidance>Enter the S3 API endpoint and access keys for your Cloudflare R2 bucket.</Guidance>
<InputRow label="R2 endpoint">
    <input
        type="text"
        name="s3-endpoint"
        placeholder="https://account-id.r2.cloudflarestorage.com"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        required
        bind:value={syncSetting.endpoint}
    />
</InputRow>
<InfoNote warning visible={syncSetting.endpoint.trim() !== "" && !isEndpointValid}>
    {R2_CONNECTION_REQUIRED}
</InfoNote>

<InputRow label={translateMessage("Access Key ID")}>
    <input
        type="text"
        name="s3-access-key-id"
        placeholder={translateMessage("Enter your Access Key ID")}
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        required
        bind:value={syncSetting.accessKey}
    />
</InputRow>

<InputRow label={translateMessage("Secret Access Key")}>
    <Password
        name="s3-secret-access-key"
        placeholder={translateMessage("Enter your Secret Access Key")}
        required
        bind:value={syncSetting.secretKey}
    />
</InputRow>
<InputRow label="R2 bucket">
    <input
        type="text"
        name="s3-bucket-name"
        placeholder={translateMessage("Enter your Bucket Name")}
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        required
        bind:value={syncSetting.bucket}
    /></InputRow
>
<InputRow label={translateMessage("Folder Prefix")}>
    <input
        type="text"
        name="s3-folder-prefix"
        placeholder={translateMessage("Enter a folder prefix (optional)")}
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        bind:value={syncSetting.bucketPrefix}
    />
</InputRow>
<InfoNote>Use a unique prefix if you share this bucket with another vault.</InfoNote>


<InfoNote error visible={error !== ""}>
    {error}
</InfoNote>

{#if processing}
    {"Checking R2…"}
{:else}
    <UserDecisions>
        <Decision
            title={"Test connection"}
            important
            disabled={!canProceed}
            commit={() => checkAndCommit()}
        />
        <Decision title={translateMessage("Cancel")} commit={() => cancel()} />
    </UserDecisions>
{/if}
