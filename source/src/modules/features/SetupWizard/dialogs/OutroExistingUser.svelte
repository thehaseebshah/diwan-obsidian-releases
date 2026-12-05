<script lang="ts">
    import DialogHeader from "@/modules/services/LiveSyncUI/components/DialogHeader.svelte";
    import Guidance from "@/modules/services/LiveSyncUI/components/Guidance.svelte";
    import Decision from "@/modules/services/LiveSyncUI/components/Decision.svelte";
    import Question from "@/modules/services/LiveSyncUI/components/Question.svelte";
    import Instruction from "@/modules/services/LiveSyncUI/components/Instruction.svelte";
    import UserDecisions from "@/modules/services/LiveSyncUI/components/UserDecisions.svelte";
    import PlaintextReceiptWarning from "./PlaintextReceiptWarning.svelte";
    import { $msg as translateMessage } from "@/common/translation";

    import {
        TYPE_CANCELLED,
        TYPE_APPLY,
        type OutroApplyInitialData,
        type OutroExistingUserResultType,
    } from "./setupDialogTypes";
    type Props = {
        setResult: (result: OutroExistingUserResultType) => void;
        getInitialData?: () => OutroApplyInitialData | undefined;
    };
    const { setResult, getInitialData }: Props = $props();
    const isP2P = $derived(getInitialData?.()?.isP2P === true);
    const isDiwan = $derived(getInitialData?.()?.isDiwan === true);
    const enableUnencryptedContent = $derived(getInitialData?.()?.enableUnencryptedContent === true);
</script>

{#if isP2P}
    <DialogHeader title={translateMessage("Setup Complete: Preparing to Fetch from Another Device")} />
    <Guidance>
        <p>
            {translateMessage(
                "The P2P connection has been configured successfully. The initial synchronisation data must now be fetched from an online source device."
            )}
        </p>
        <p>
            <strong>{translateMessage("PLEASE NOTE")}</strong>
            <br />
            {translateMessage(
                "After restarting, select an online source device for the initial Fetch. The local LiveSync database on this device will be rebuilt from that source. Unsynchronised files in this Vault may conflict with the fetched data."
            )}
        </p>
    </Guidance>
    <Instruction>
        <Question>
            {translateMessage("Restart this device, then choose the source device when P2P Rebuild opens.")}
        </Question>
    </Instruction>
{:else if isDiwan}
    <DialogHeader title="Download the vault" />
    <Guidance>
        <p>Obsidian will restart and download the vault from Cloudflare R2.</p>
        <p>If this device already has files, you can choose how to merge them after the restart.</p>
    </Guidance>
{:else}
    <DialogHeader title="Download the vault" />
    <Guidance>
        <p>Obsidian will restart and download the vault to this device.</p>
        <p>Local changes may conflict with downloaded files.</p>
    </Guidance>
{/if}

{#if enableUnencryptedContent}
    <PlaintextReceiptWarning />
{/if}
<UserDecisions>
    <Decision
        title={isDiwan ? "Restart and download" : translateMessage("Ui.SetupWizard.OutroExistingUser.Next")}
        important={true}
        commit={() => setResult(TYPE_APPLY)}
    />
    <Decision title={translateMessage("No, please take me back")} commit={() => setResult(TYPE_CANCELLED)} />
</UserDecisions>
