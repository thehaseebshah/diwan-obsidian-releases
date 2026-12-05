import { describe, expect, it } from "vitest";
import { answerPairingRequest, newPairingChallenge, readPairingRequest, readPairingResponse, pairingRequestCode, pairingReturnProof, verifyPairingReturn } from "./diwanPairing";

describe("Diwan device pairing", () => {
    it("derives the same settings passphrase and comparison code on both devices", async () => {
        const challenge = await newPairingChallenge();
        const browser = await answerPairingRequest(challenge.request);
        const device = await readPairingResponse(challenge, challenge.request.id, browser.senderKey);
        expect(device.passphrase).toBe(browser.passphrase);
        expect(device.verificationCode).toBe(browser.verificationCode);
        expect(device.verificationCode).toMatch(/^\d{8}$/);
    });

    it("authenticates the browser return without a second confirmation on the new device", async () => {
        const challenge = await newPairingChallenge();
        const answer = await answerPairingRequest(challenge.request);
        const id = challenge.request.id;
        const envelope = "obsidian://setuplivesync?settings=encrypted";
        const proof = await pairingReturnProof(challenge.returnKey, id, answer.senderKey, envelope);
        expect(await pairingRequestCode(challenge.request)).toMatch(/^\d{8}$/);
        expect(await verifyPairingReturn(challenge, id, answer.senderKey, envelope, proof)).toBe(true);
        expect(await verifyPairingReturn(challenge, id, answer.senderKey, envelope + "changed", proof)).toBe(false);
        const other = await newPairingChallenge();
        expect(await verifyPairingReturn(other, id, answer.senderKey, envelope, proof)).toBe(false);
    });

    it("requires the matching request and rejects malformed and expired responses", async () => {
        const challenge = await newPairingChallenge();
        const browser = await answerPairingRequest(challenge.request);
        expect(readPairingRequest(challenge.request.id, "not-a-key")).toBeUndefined();
        await expect(readPairingResponse(challenge, "different-request", browser.senderKey)).rejects.toThrow();
        await expect(readPairingResponse(challenge, challenge.request.id, "bad-key")).rejects.toThrow();
        await expect(readPairingResponse({ ...challenge, expiresAt: 0 }, challenge.request.id, browser.senderKey)).rejects.toThrow();
    });
});
