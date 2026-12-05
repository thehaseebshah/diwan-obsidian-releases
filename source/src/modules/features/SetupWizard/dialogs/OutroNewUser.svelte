<script lang="ts">
    import DialogHeader from "@/modules/services/LiveSyncUI/components/DialogHeader.svelte";
    import Guidance from "@/modules/services/LiveSyncUI/components/Guidance.svelte";
    import Decision from "@/modules/services/LiveSyncUI/components/Decision.svelte";
    import Question from "@/modules/services/LiveSyncUI/components/Question.svelte";
    import Instruction from "@/modules/services/LiveSyncUI/components/Instruction.svelte";
    import PlaintextReceiptWarning from "./PlaintextReceiptWarning.svelte";
    import UserDecisions from "@/modules/services/LiveSyncUI/components/UserDecisions.svelte";
    import { $msg as msg } from "@/common/translation";
    import {
        TYPE_APPLY,
        TYPE_CANCELLED,
        type OutroApplyInitialData,
        type OutroNewUserResultType,
    } from "./setupDialogTypes";

    type Props = {
        setResult: (result: OutroNewUserResultType) => void;
        getInitialData?: () => OutroApplyInitialData | undefined;
    };
    const { setResult, getInitialData }: Props = $props();
    const isP2P = $derived(getInitialData?.()?.isP2P === true);
    const enableUnencryptedContent = $derived(getInitialData?.()?.enableUnencryptedContent === true);
    // let userType = $state<OutroNewUserResultType>(TYPE_CANCELLED);
</script>

{#if isP2P}
    <DialogHeader title={msg("Ui.SetupWizard.OutroNewP2PUser.Title")} />
    <Guidance>
        <p>{msg("Ui.SetupWizard.OutroNewP2PUser.GuidancePrimary")}</p>
        <p>
            <strong>{msg("Ui.SetupWizard.OutroNewP2PUser.Important")}</strong>
            <br />
            {msg("Ui.SetupWizard.OutroNewP2PUser.GuidanceNotice")}
        </p>
        {#if enableUnencryptedContent}
            <PlaintextReceiptWarning />
        {/if}
    </Guidance>
    <Instruction>
        <Question>{msg("Ui.SetupWizard.OutroNewP2PUser.Question")}</Question>
    </Instruction>
    <UserDecisions>
        <Decision
            title={msg("Ui.SetupWizard.OutroNewP2PUser.Proceed")}
            important={true}
            commit={() => setResult(TYPE_APPLY)}
        />
        <Decision title={msg("No, please take me back")} commit={() => setResult(TYPE_CANCELLED)} />
    </UserDecisions>
{:else}
    <DialogHeader title="Upload this vault" />
    <Guidance>
        <p>Obsidian will restart and use this device’s files to initialise the remote vault.</p>
        <p>Initialising replaces sync data already stored in this bucket or prefix.</p>
        {#if enableUnencryptedContent}
            <PlaintextReceiptWarning />
        {/if}
    </Guidance>
    <UserDecisions>
        <Decision
            title="Restart and upload"
            important={true}
            commit={() => setResult(TYPE_APPLY)}
        />
        <Decision title={msg("No, please take me back")} commit={() => setResult(TYPE_CANCELLED)} />
    </UserDecisions>
{/if}
