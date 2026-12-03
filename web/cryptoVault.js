/**
 * TesselForge Local-Only Encrypted API Key Vault (Privacy-First)
 *
 * Uses the standard Web Crypto API (PBKDF2-SHA256 + AES-256-GCM) to encrypt
 * user-supplied API keys strictly on the local device inside browser localStorage.
 * - Zero plaintext keys ever written to storage.
 * - Zero remote sync or server persistence.
 * - Decrypted keys exist only in an ephemeral in-memory closure while unlocked
 *   and are wiped automatically on lock, idle timeout, or page unload.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TesselForgeVault = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const STORAGE_KEY = 'tesselforge_encrypted_vault_v1';
    const VAULT_VERSION = 1;
    const PBKDF2_ITERATIONS = 210000;
    const SALT_BYTES = 16;
    const IV_BYTES = 12;
    const AUTO_LOCK_MS = 15 * 60 * 1000; // 15 minutes

    function getCrypto() {
        const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
        if (!c || !c.subtle) {
            throw new Error('Web Crypto API (crypto.subtle) is unavailable in this environment.');
        }
        return c;
    }

    function bytesToBase64(bytes) {
        let binary = '';
        for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        if (typeof btoa === 'function') {
            return btoa(binary);
        }
        return Buffer.from(bytes).toString('base64');
    }

    function base64ToBytes(b64) {
        if (typeof atob === 'function') {
            const binary = atob(b64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
            }
            return bytes;
        }
        return new Uint8Array(Buffer.from(b64, 'base64'));
    }

    async function deriveAesKey(passphrase, saltBytes) {
        if (!passphrase || typeof passphrase !== 'string' || passphrase.length < 4) {
            throw new Error('Passphrase must be at least 4 characters.');
        }
        const cryptoApi = getCrypto();
        const encoder = new TextEncoder();
        const keyMaterial = await cryptoApi.subtle.importKey(
            'raw',
            encoder.encode(passphrase),
            { name: 'PBKDF2' },
            false,
            ['deriveKey']
        );
        return cryptoApi.subtle.deriveKey(
            {
                name: 'PBKDF2',
                salt: saltBytes,
                iterations: PBKDF2_ITERATIONS,
                hash: 'SHA-256'
            },
            keyMaterial,
            { name: 'AES-GCM', length: 256 },
            false,
            ['encrypt', 'decrypt']
        );
    }

    async function encryptSecrets(passphrase, secrets) {
        const cryptoApi = getCrypto();
        const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES));
        const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES));
        const aesKey = await deriveAesKey(passphrase, salt);

        const payload = JSON.stringify({
            geminiApiKey: typeof secrets.geminiApiKey === 'string' ? secrets.geminiApiKey.trim() : '',
            huggingFaceToken: typeof secrets.huggingFaceToken === 'string' ? secrets.huggingFaceToken.trim() : '',
            savedAt: new Date().toISOString()
        });

        const encoder = new TextEncoder();
        const cipherBuffer = await cryptoApi.subtle.encrypt(
            { name: 'AES-GCM', iv },
            aesKey,
            encoder.encode(payload)
        );

        return {
            v: VAULT_VERSION,
            alg: 'AES-GCM-256',
            kdf: 'PBKDF2-SHA256',
            iterations: PBKDF2_ITERATIONS,
            salt: bytesToBase64(salt),
            iv: bytesToBase64(iv),
            ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
            updatedAt: new Date().toISOString()
        };
    }

    async function decryptSecrets(passphrase, envelope) {
        if (!envelope || typeof envelope !== 'object' || !envelope.salt || !envelope.iv || !envelope.ciphertext) {
            throw new Error('Encrypted vault record is missing or corrupted.');
        }
        const cryptoApi = getCrypto();
        const salt = base64ToBytes(envelope.salt);
        const iv = base64ToBytes(envelope.iv);
        const ciphertext = base64ToBytes(envelope.ciphertext);
        const aesKey = await deriveAesKey(passphrase, salt);

        let plainBuffer;
        try {
            plainBuffer = await cryptoApi.subtle.decrypt(
                { name: 'AES-GCM', iv },
                aesKey,
                ciphertext
            );
        } catch {
            throw new Error('Incorrect vault passphrase or tampered ciphertext.');
        }

        const decoder = new TextDecoder();
        const parsed = JSON.parse(decoder.decode(plainBuffer));
        return {
            geminiApiKey: typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : '',
            huggingFaceToken: typeof parsed.huggingFaceToken === 'string' ? parsed.huggingFaceToken : ''
        };
    }

    function createVaultInstance(storageProvider) {
        const storage = storageProvider || (typeof localStorage !== 'undefined' ? localStorage : null);
        // Ephemeral in-memory secrets — never exposed directly on window
        let unlockedSecrets = null;
        let autoLockTimer = null;
        const listeners = new Set();

        function notify() {
            const status = getStatus();
            listeners.forEach((fn) => {
                try { fn(status); } catch { /* ignore listener errors */ }
            });
        }

        function resetAutoLockTimer() {
            if (autoLockTimer) {
                clearTimeout(autoLockTimer);
                autoLockTimer = null;
            }
            if (unlockedSecrets) {
                autoLockTimer = setTimeout(() => {
                    lock();
                }, AUTO_LOCK_MS);
            }
        }

        function readEnvelope() {
            if (!storage) return null;
            try {
                const raw = storage.getItem(STORAGE_KEY);
                if (!raw) return null;
                const parsed = JSON.parse(raw);
                if (parsed && parsed.v === VAULT_VERSION && parsed.ciphertext && parsed.salt && parsed.iv) {
                    return parsed;
                }
            } catch {
                return null;
            }
            return null;
        }

        function hasVault() {
            return readEnvelope() !== null;
        }

        function isUnlocked() {
            return unlockedSecrets !== null;
        }

        function getStatus() {
            const env = readEnvelope();
            return {
                exists: env !== null,
                unlocked: unlockedSecrets !== null,
                hasGeminiKey: Boolean(unlockedSecrets && unlockedSecrets.geminiApiKey),
                hasHuggingFaceToken: Boolean(unlockedSecrets && unlockedSecrets.huggingFaceToken),
                updatedAt: env ? env.updatedAt : null,
                algorithm: env ? `${env.alg} (${env.kdf})` : 'AES-GCM-256 (PBKDF2-SHA256)'
            };
        }

        async function saveKeys(passphrase, keys) {
            if (!storage) {
                throw new Error('Local browser storage is unavailable.');
            }
            const envelope = await encryptSecrets(passphrase, {
                geminiApiKey: keys && keys.geminiApiKey ? keys.geminiApiKey : '',
                huggingFaceToken: keys && keys.huggingFaceToken ? keys.huggingFaceToken : ''
            });
            storage.setItem(STORAGE_KEY, JSON.stringify(envelope));
            unlockedSecrets = {
                geminiApiKey: keys && typeof keys.geminiApiKey === 'string' ? keys.geminiApiKey.trim() : '',
                huggingFaceToken: keys && typeof keys.huggingFaceToken === 'string' ? keys.huggingFaceToken.trim() : ''
            };
            resetAutoLockTimer();
            notify();
            return getStatus();
        }

        async function unlock(passphrase) {
            const envelope = readEnvelope();
            if (!envelope) {
                throw new Error('No local encrypted vault found. Save your keys with a passphrase first.');
            }
            const decrypted = await decryptSecrets(passphrase, envelope);
            unlockedSecrets = decrypted;
            resetAutoLockTimer();
            notify();
            return getStatus();
        }

        function lock() {
            if (autoLockTimer) {
                clearTimeout(autoLockTimer);
                autoLockTimer = null;
            }
            unlockedSecrets = null;
            notify();
            return getStatus();
        }

        function wipe() {
            lock();
            if (storage) {
                storage.removeItem(STORAGE_KEY);
            }
            notify();
            return getStatus();
        }

        function getRequestHeaders() {
            if (!unlockedSecrets) return {};
            resetAutoLockTimer();
            const headers = {};
            if (unlockedSecrets.geminiApiKey) {
                headers['X-User-Gemini-Key'] = unlockedSecrets.geminiApiKey;
            }
            if (unlockedSecrets.huggingFaceToken) {
                headers['X-User-HF-Key'] = unlockedSecrets.huggingFaceToken;
            }
            return headers;
        }

        function onChange(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        }

        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('pagehide', () => {
                unlockedSecrets = null;
            });
        }

        return {
            STORAGE_KEY,
            hasVault,
            isUnlocked,
            getStatus,
            saveKeys,
            unlock,
            lock,
            wipe,
            getRequestHeaders,
            onChange
        };
    }

    const defaultInstance = createVaultInstance();

    return {
        STORAGE_KEY,
        encryptSecrets,
        decryptSecrets,
        createVaultInstance,
        ...defaultInstance
    };
}));
