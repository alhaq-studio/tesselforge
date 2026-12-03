import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'path';

// Load the browser UMD module directly using Node's Web Crypto API (globalThis.crypto.subtle)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const vaultModule = require(path.resolve(__dirname, '../../web/cryptoVault.js'));

function createMemoryStorage() {
    const map = new Map<string, string>();
    return {
        getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
        setItem: (k: string, v: string) => { map.set(k, v); },
        removeItem: (k: string) => { map.delete(k); }
    };
}

describe('TesselForge Local Encrypted Key Vault (AES-256-GCM + PBKDF2)', () => {
    it('encrypts secrets locally without leaking plaintext and decrypts only with the right passphrase', async () => {
        const storage = createMemoryStorage();
        const vault = vaultModule.createVaultInstance(storage);
        const secretGemini = 'AIzaSy-LOCAL-TEST-SECRET-987654321';
        const secretHf = 'hf_local_test_token_abcdef123456';

        assert.equal(vault.hasVault(), false);
        assert.equal(vault.isUnlocked(), false);

        await vault.saveKeys('strong-local-passphrase', {
            geminiApiKey: secretGemini,
            huggingFaceToken: secretHf
        });

        // Verify stored localStorage value contains NO plaintext keys
        const rawStored = storage.getItem(vaultModule.STORAGE_KEY);
        assert.ok(rawStored, 'encrypted envelope must exist in localStorage');
        assert.equal(rawStored.includes(secretGemini), false, 'plaintext Gemini key must never appear in storage');
        assert.equal(rawStored.includes(secretHf), false, 'plaintext HF token must never appear in storage');
        assert.equal(rawStored.includes('strong-local-passphrase'), false, 'passphrase must never appear in storage');

        const parsed = JSON.parse(rawStored);
        assert.equal(parsed.alg, 'AES-GCM-256');
        assert.equal(parsed.kdf, 'PBKDF2-SHA256');

        // Unlocked headers include ephemeral keys
        const headers = vault.getRequestHeaders();
        assert.equal(headers['X-User-Gemini-Key'], secretGemini);
        assert.equal(headers['X-User-HF-Key'], secretHf);

        // Lock clears in-memory keys immediately
        vault.lock();
        assert.equal(vault.isUnlocked(), false);
        assert.deepEqual(vault.getRequestHeaders(), {});

        // Wrong passphrase must reject
        await assert.rejects(() => vault.unlock('wrong-passphrase'), /Incorrect vault passphrase/i);
        assert.equal(vault.isUnlocked(), false);

        // Correct passphrase unlocks cleanly
        await vault.unlock('strong-local-passphrase');
        assert.equal(vault.isUnlocked(), true);
        assert.equal(vault.getRequestHeaders()['X-User-Gemini-Key'], secretGemini);

        // Wipe deletes encrypted storage and locks memory
        vault.wipe();
        assert.equal(vault.hasVault(), false);
        assert.equal(vault.isUnlocked(), false);
        assert.equal(storage.getItem(vaultModule.STORAGE_KEY), null);
    });

    it('generates unique random salt and IV on every encryption', async () => {
        const env1 = await vaultModule.encryptSecrets('same-passphrase', { geminiApiKey: 'key-1' });
        const env2 = await vaultModule.encryptSecrets('same-passphrase', { geminiApiKey: 'key-1' });
        assert.notEqual(env1.salt, env2.salt);
        assert.notEqual(env1.iv, env2.iv);
        assert.notEqual(env1.ciphertext, env2.ciphertext);
    });
});
