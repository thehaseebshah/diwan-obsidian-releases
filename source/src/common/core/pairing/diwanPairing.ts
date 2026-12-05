const CURVE = { name: "ECDH", namedCurve: "P-256" };
const KEY_FORMAT = /^04[0-9a-f]{128}$/;
const REQUEST_FORMAT = /^[0-9a-f]{32}$/;
const encoder = new TextEncoder();

export const DIWAN_PAIRING_LIFETIME = 10 * 60_000;

export type PairingRequest = { id: string; key: string };
export type PairingChallenge = {
    request: PairingRequest;
    privateKey: CryptoKey;
    expiresAt: number;
    returnKey: string;
};
export type PairingResponse = { senderKey: string; passphrase: string; verificationCode: string; accountKey: string };

function hex(bytes: Uint8Array): string {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function readPairingRequest(id: string | null, key: string | null): PairingRequest | undefined {
    if (id && key && REQUEST_FORMAT.test(id) && KEY_FORMAT.test(key)) return { id, key };
}

async function makeKeys(): Promise<{ privateKey: CryptoKey; publicKey: string }> {
    const pair = await crypto.subtle.generateKey(CURVE, false, ["deriveBits"]);
    const publicKey = await crypto.subtle.exportKey("raw", pair.publicKey);
    return { privateKey: pair.privateKey, publicKey: hex(new Uint8Array(publicKey)) };
}

export async function newPairingChallenge(): Promise<PairingChallenge> {
    const keys = await makeKeys();
    return {
        request: { id: hex(crypto.getRandomValues(new Uint8Array(16))), key: keys.publicKey },
        privateKey: keys.privateKey,
        expiresAt: Date.now() + DIWAN_PAIRING_LIFETIME,
        returnKey: hex(crypto.getRandomValues(new Uint8Array(32))),
    };
}

async function derive(
    privateKey: CryptoKey,
    peerKey: string,
    request: PairingRequest,
    senderKey: string
): Promise<Omit<PairingResponse, "senderKey">> {
    if (!KEY_FORMAT.test(peerKey)) throw new Error("Invalid pairing key");
    const bytes = Uint8Array.from(peerKey.match(/../g) ?? [], (part) => parseInt(part, 16));
    const publicKey = await crypto.subtle.importKey("raw", bytes, CURVE, false, []);
    const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256);
    const context = `diwan-device-pairing-v1:${request.id}:${request.key}:${senderKey}:${hex(new Uint8Array(shared))}`;
    const passphrase = await crypto.subtle.digest("SHA-256", encoder.encode(context + ":settings"));
    const comparison = await crypto.subtle.digest("SHA-256", encoder.encode(context + ":comparison"));
    const code = new DataView(comparison).getUint32(0) % 100_000_000;
    const accountKey = await crypto.subtle.digest("SHA-256", encoder.encode(context + ":account-setup"));
    return {
        passphrase: hex(new Uint8Array(passphrase)),
        verificationCode: code.toString().padStart(8, "0"),
        accountKey: hex(new Uint8Array(accountKey)),
    };
}

export async function answerPairingRequest(request: PairingRequest): Promise<PairingResponse> {
    if (!readPairingRequest(request.id, request.key)) throw new Error("Invalid pairing request");
    const keys = await makeKeys();
    return {
        ...(await derive(keys.privateKey, request.key, request, keys.publicKey)),
        senderKey: keys.publicKey,
    };
}

export async function readPairingResponse(
    challenge: PairingChallenge,
    id: string,
    senderKey: string
): Promise<Omit<PairingResponse, "senderKey">> {
    if (Date.now() >= challenge.expiresAt || id !== challenge.request.id) throw new Error("Pairing request expired");
    return await derive(challenge.privateKey, senderKey, challenge.request, senderKey);
}

export function isPairingReturnKey(value: string | null): value is string {
    return !!value && /^[0-9a-f]{64}$/.test(value);
}

export async function pairingRequestCode(request: PairingRequest): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(
        JSON.stringify(["diwan-approval-code-v2", request.id, request.key])
    ));
    return (new DataView(digest).getUint32(0) % 100_000_000).toString().padStart(8, "0");
}

async function returnProofKey(returnKey: string): Promise<CryptoKey> {
    if (!isPairingReturnKey(returnKey)) throw new Error("Invalid pairing return key");
    return await crypto.subtle.importKey("raw", encoder.encode(returnKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function returnProofInput(id: string, senderKey: string, envelope: string): Uint8Array<ArrayBuffer> {
    return encoder.encode(JSON.stringify(["diwan-pair-return-v2", id, senderKey, envelope]));
}

export async function pairingReturnProof(returnKey: string, id: string, senderKey: string, envelope: string): Promise<string> {
    return hex(new Uint8Array(await crypto.subtle.sign("HMAC", await returnProofKey(returnKey), returnProofInput(id, senderKey, envelope))));
}

export async function verifyPairingReturn(challenge: PairingChallenge, id: string, senderKey: string, envelope: string, proof: string): Promise<boolean> {
    if (!isPairingReturnKey(proof)) return false;
    const signature = Uint8Array.from(proof.match(/../g) ?? [], (part) => parseInt(part, 16));
    return await crypto.subtle.verify("HMAC", await returnProofKey(challenge.returnKey), signature, returnProofInput(id, senderKey, envelope));
}

export function encodePairingEnvelope(envelope: string): string {
    const bytes = encoder.encode(envelope.trim());
    const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pairingBytes(payload: string): Uint8Array<ArrayBuffer> {
    if (payload.length > 40_000 || !/^[A-Za-z0-9_-]+$/.test(payload)) throw new Error("Invalid pairing envelope");
    const binary = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function decodePairingEnvelope(payload: string): string {
    return new TextDecoder().decode(pairingBytes(payload));
}

export async function openAccountSetup(challenge: PairingChallenge, id: string, senderKey: string, payload: string): Promise<{ uri: string; passphrase: string }> {
    const { accountKey } = await readPairingResponse(challenge, id, senderKey);
    const bytes = pairingBytes(payload);
    const rawKey = Uint8Array.from(accountKey.match(/../g) ?? [], (part) => parseInt(part, 16));
    const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
    const clear = await crypto.subtle.decrypt({
        name: "AES-GCM", iv: bytes.subarray(0, 12), additionalData: encoder.encode("diwan/vault-bootstrap/delivery/v1"),
    }, key, bytes.subarray(12));
    const result = JSON.parse(new TextDecoder().decode(clear)) as { uri?: unknown; passphrase?: unknown } | null;
    if (typeof result?.uri !== "string" || !result.uri.startsWith("obsidian://setuplivesync?settings=") ||
        typeof result.passphrase !== "string" || !isPairingReturnKey(result.passphrase)
    ) throw new Error("Invalid account setup");
    return { uri: result.uri, passphrase: result.passphrase };
}
