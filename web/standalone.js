/**
 * TesselForge Standalone Web App & Desktop Polyfill
 * Bridges acquireVsCodeApi() to browser localStorage + multi-protocol AI fetch
 * (Gemini, OpenAI-Compatible / Ollama / LM Studio, HuggingFace, Custom Mesh HTTP)
 * or native Electron IPC via window.tesselforgeDesktop (Desktop / Linux App).
 */
window.acquireVsCodeApi = function() {
    const isDesktop = typeof window.tesselforgeDesktop !== 'undefined';
    console.log(`[TesselForge ${isDesktop ? 'Desktop' : 'Web'}] Mapped VS Code API to Standalone Context`);

    const SETTINGS_STORAGE_KEY = 'tesselforge_settings_v1';
    const DEFAULT_SETTINGS = {
        geminiApiKey: '',
        geminiModel: 'gemini-2.5-flash',
        huggingFaceToken: '',
        huggingFaceEndpoint: 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1',
        providers: [],
        customProviders: [],
        autoOptimize: true,
        dracoCompression: true,
        textureFormat: 'webp',
        maxPayloadMB: 5
    };

    const SYSTEM_PROMPT = [
        'You are an expert 3D artist and Three.js programmer.',
        'When given a description of a 3D object, respond with ONLY a valid JavaScript code block.',
        'Rules:',
        '1. Write a single function called `createModel` that takes `THREE` as its only parameter.',
        '2. Return a `THREE.Group` containing the complete 3D model.',
        '3. Use standard Three.js geometries (BoxGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, TorusGeometry, ExtrudeGeometry, LatheGeometry, BufferGeometry) and PBR materials (MeshStandardMaterial, MeshPhysicalMaterial).',
        '4. Center the model at origin (0, 0, 0) with the base resting on y = 0.',
        '5. Assign a unique snake_case `.name` to every THREE.Mesh and sub-group.',
        '6. Output ONLY ```javascript ... ``` with no imports or external assets.'
    ].join('\n');

    function readLocalSettings() {
        try {
            const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
            if (!raw) return { ...DEFAULT_SETTINGS };
            return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
        } catch {
            return { ...DEFAULT_SETTINGS };
        }
    }

    function writeLocalSettings(nextSettings) {
        const merged = { ...readLocalSettings(), ...nextSettings };
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
        return merged;
    }

    async function loadSettings() {
        if (isDesktop) {
            const desktopCfg = await window.tesselforgeDesktop.getSettings();
            return { ...DEFAULT_SETTINGS, ...(desktopCfg || {}) };
        }
        return readLocalSettings();
    }

    async function persistSettings(nextSettings) {
        if (isDesktop) {
            return window.tesselforgeDesktop.saveSettings(nextSettings);
        }
        return writeLocalSettings(nextSettings);
    }

    function extractCodeBlock(text) {
        if (!text || typeof text !== 'string') return null;
        const fenced = text.match(/```(?:javascript|js)?\s*\n?([\s\S]*?)```/);
        const raw = fenced ? fenced[1].trim() : text.trim();
        if (!raw) return null;
        if (/function\s+createModel\s*\(/.test(raw)) return raw;
        return `function createModel(THREE) {\n${raw}\nif (typeof group !== 'undefined') return group;\nreturn null;\n}`;
    }

    function resolveHuggingFaceUrl(provider, fallbackEndpoint) {
        const base = (provider && provider.baseUrl ? provider.baseUrl : '').trim();
        const model = (provider && provider.model ? provider.model : '').trim();
        if (base && /^https?:\/\//i.test(base)) return base;
        if (model && model.includes('/')) return `https://api-inference.huggingface.co/models/${model}`;
        return fallbackEndpoint || 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1';
    }

    async function callGeminiDirect(apiKey, model, baseUrl, userPrompt) {
        const targetModel = model || 'gemini-2.5-flash';
        const rootUrl = (baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
        const url = `${rootUrl}/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: `${SYSTEM_PROMPT}\n\nRequest:\n${userPrompt}` }] }],
                generationConfig: { temperature: 0.4 }
            })
        });
        if (!resp.ok) {
            const errBody = await resp.text();
            throw new Error(`Gemini API ${resp.status}: ${errBody.slice(0, 240)}`);
        }
        const data = await resp.json();
        const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('\n') || '';
        const code = extractCodeBlock(text);
        if (!code) throw new Error('Gemini returned an empty or unparseable 3D script.');
        return code;
    }

    async function callOpenAiCompat(provider, userPrompt) {
        const baseUrl = (provider.baseUrl || 'http://localhost:11434/v1').replace(/\/$/, '');
        const url = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
        const headers = { 'Content-Type': 'application/json' };
        if (provider.apiKey) {
            headers['Authorization'] = `Bearer ${provider.apiKey}`;
        }
        const resp = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                model: provider.model || 'qwen2.5-coder:7b',
                messages: [
                    { role: 'system', content: SYSTEM_PROMPT },
                    { role: 'user', content: userPrompt }
                ],
                temperature: 0.4
            })
        });
        if (!resp.ok) {
            const errBody = await resp.text();
            throw new Error(`OpenAI-Compat API ${resp.status}: ${errBody.slice(0, 240)}`);
        }
        const data = await resp.json();
        const text = data?.choices?.[0]?.message?.content || '';
        const code = extractCodeBlock(text);
        if (!code) throw new Error('Provider returned an empty or unparseable 3D script.');
        return code;
    }

    function arrayBufferToBase64(buf) {
        const arr = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
        return btoa(bin);
    }

    async function callCustomMeshHttp(provider, prompt) {
        const url = (provider.baseUrl || '').trim();
        if (!url) throw new Error('Custom mesh HTTP endpoint URL is empty.');
        const headers = { 'Content-Type': 'application/json' };
        if (provider.apiKey) headers['Authorization'] = `Bearer ${provider.apiKey}`;
        const resp = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({ prompt, model: provider.model || '' })
        });
        if (!resp.ok) {
            const errBody = await resp.text();
            throw new Error(`Mesh API ${resp.status}: ${errBody.slice(0, 240)}`);
        }
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
            const json = await resp.json();
            if (json.glbBase64) {
                return { glbBase64: json.glbBase64, fileSize: Math.floor(json.glbBase64.length * 0.75) };
            }
            if (json.url) {
                const glbResp = await fetch(json.url);
                if (!glbResp.ok) throw new Error(`Failed to fetch GLB from ${json.url}: ${glbResp.status}`);
                const buf = await glbResp.arrayBuffer();
                return { glbBase64: arrayBufferToBase64(buf), fileSize: buf.byteLength };
            }
            throw new Error('Custom Mesh JSON response must contain "glbBase64" or "url".');
        }
        const buf = await resp.arrayBuffer();
        return { glbBase64: arrayBufferToBase64(buf), fileSize: buf.byteLength };
    }

    async function testProviderWeb(provider) {
        const start = Date.now();
        try {
            const proto = provider.protocol || 'openai-compat';
            if (proto === 'gemini') {
                if (!provider.apiKey) return { ok: false, message: 'Missing Gemini API key.' };
                const rootUrl = (provider.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
                const resp = await fetch(`${rootUrl}/models?key=${encodeURIComponent(provider.apiKey)}`);
                return { ok: resp.ok, status: resp.status, latencyMs: Date.now() - start, message: resp.ok ? 'Gemini API reachable' : `HTTP ${resp.status}` };
            }
            if (proto === 'openai-compat') {
                const baseUrl = (provider.baseUrl || '').replace(/\/$/, '');
                if (!baseUrl) return { ok: false, message: 'Missing Base URL.' };
                const headers = {};
                if (provider.apiKey) headers['Authorization'] = `Bearer ${provider.apiKey}`;
                const resp = await fetch(`${baseUrl}/models`, { headers });
                return { ok: resp.ok, status: resp.status, latencyMs: Date.now() - start, message: resp.ok ? 'Endpoint reachable' : `HTTP ${resp.status}` };
            }
            const url = proto === 'huggingface' ? resolveHuggingFaceUrl(provider) : (provider.baseUrl || '').trim();
            if (!url) return { ok: false, message: 'Missing endpoint URL.' };
            const headers = {};
            if (provider.apiKey) headers['Authorization'] = `Bearer ${provider.apiKey}`;
            const resp = await fetch(url, { method: 'GET', headers });
            return { ok: resp.status < 500, status: resp.status, latencyMs: Date.now() - start, message: `HTTP ${resp.status}` };
        } catch (err) {
            return {
                ok: false,
                latencyMs: Date.now() - start,
                message: err instanceof Error ? err.message : String(err)
            };
        }
    }

    function triggerDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function postHostMessage(payload) {
        window.postMessage(payload, '*');
    }

    return {
        postMessage: async function(message) {
            if (!message || typeof message !== 'object') {
                return;
            }

            switch (message.type) {
                case 'webviewReady':
                case 'ready':
                case 'requestWorkspaceAssets': {
                    if (isDesktop && typeof window.tesselforgeDesktop.listAssets === 'function') {
                        try {
                            const assets = await window.tesselforgeDesktop.listAssets();
                            postHostMessage({ type: 'workspaceAssetsLoaded', assets: assets || [] });
                            break;
                        } catch {
                            // fall through
                        }
                    }
                    postHostMessage({ type: 'workspaceAssetsLoaded', assets: [] });
                    break;
                }

                case 'requestSettings': {
                    const cfg = await loadSettings();
                    postHostMessage({
                        type: 'settingsLoaded',
                        runtime: isDesktop ? 'desktop' : 'web',
                        settings: cfg
                    });
                    break;
                }

                case 'saveSettings': {
                    try {
                        await persistSettings(message.settings || {});
                        postHostMessage({ type: 'settingsSaved', success: true });
                    } catch (err) {
                        postHostMessage({
                            type: 'settingsSaved',
                            success: false,
                            error: err instanceof Error ? err.message : String(err)
                        });
                    }
                    break;
                }

                case 'testProvider': {
                    const provider = message.provider || {};
                    const result = isDesktop && typeof window.tesselforgeDesktop.testProvider === 'function'
                        ? await window.tesselforgeDesktop.testProvider(provider)
                        : await testProviderWeb(provider);
                    postHostMessage({
                        type: 'providerTestResult',
                        providerId: provider.id,
                        ...result
                    });
                    break;
                }

                case 'requestAiGeneration': {
                    // Handled via requestGenerate to prevent duplicate execution
                    break;
                }

                case 'requestGenerate':
                case 'requestGeneration': {
                    try {
                        if (isDesktop) {
                            const res = await window.tesselforgeDesktop.generateModel(message);
                            postHostMessage({ type: 'hideLoading' });
                            if (res && res.success && res.code) {
                                postHostMessage({
                                    type: 'loadProceduralCode',
                                    code: res.code,
                                    prompt: message.prompt || 'Generated 3D Model'
                                });
                            } else if (res && res.success && res.glbBase64) {
                                postHostMessage({
                                    type: 'loadModel',
                                    glbBase64: res.glbBase64,
                                    fileName: res.fileName || 'generated_model.glb',
                                    fileSize: res.fileSize || 0
                                });
                            } else {
                                postHostMessage({
                                    type: 'showError',
                                    message: (res && res.error) || 'Desktop generation failed.'
                                });
                            }
                            break;
                        }

                        const cfg = await loadSettings();
                        const provider = message.provider || {};
                        const protocol = provider.protocol || (message.mode === 'huggingface' ? 'huggingface' : 'gemini');

                        if (protocol === 'openai-compat') {
                            const code = await callOpenAiCompat(provider, message.prompt);
                            postHostMessage({ type: 'hideLoading' });
                            postHostMessage({ type: 'loadProceduralCode', code, prompt: message.prompt });
                        } else if (protocol === 'custom-mesh-http') {
                            const meshRes = await callCustomMeshHttp(provider, message.prompt);
                            postHostMessage({ type: 'hideLoading' });
                            postHostMessage({
                                type: 'loadModel',
                                glbBase64: meshRes.glbBase64,
                                fileName: 'custom_mesh.glb',
                                fileSize: meshRes.fileSize
                            });
                        } else if (protocol === 'huggingface') {
                            const hfToken = provider.apiKey || cfg.huggingFaceToken;
                            if (!hfToken) {
                                postHostMessage({ type: 'hideLoading' });
                                postHostMessage({
                                    type: 'showError',
                                    message: 'HuggingFace token not configured. Open Settings -> API Providers to add your token.'
                                });
                                break;
                            }
                            const endpoint = resolveHuggingFaceUrl(provider, message.endpoint || cfg.huggingFaceEndpoint);
                            const hfResp = await fetch(endpoint, {
                                method: 'POST',
                                headers: {
                                    'Authorization': `Bearer ${hfToken}`,
                                    'Content-Type': 'application/json'
                                },
                                body: JSON.stringify({ inputs: message.prompt })
                            });
                            if (!hfResp.ok) throw new Error(`HuggingFace HTTP ${hfResp.status}`);
                            const buf = await hfResp.arrayBuffer();
                            postHostMessage({ type: 'hideLoading' });
                            postHostMessage({
                                type: 'loadModel',
                                glbBase64: arrayBufferToBase64(buf),
                                fileName: 'huggingface_model.glb',
                                fileSize: buf.byteLength
                            });
                        } else {
                            const apiKey = provider.apiKey || cfg.geminiApiKey;
                            const model = provider.model || cfg.geminiModel;
                            if (!apiKey) {
                                postHostMessage({ type: 'hideLoading' });
                                postHostMessage({
                                    type: 'showError',
                                    message: 'Gemini API key not configured. Open Settings -> API Providers to add your key or add a local Ollama / LM Studio provider.'
                                });
                                break;
                            }
                            const code = await callGeminiDirect(apiKey, model, provider.baseUrl, message.prompt);
                            postHostMessage({ type: 'hideLoading' });
                            postHostMessage({ type: 'loadProceduralCode', code, prompt: message.prompt });
                        }
                    } catch (err) {
                        postHostMessage({ type: 'hideLoading' });
                        const msg = err instanceof Error ? err.message : String(err);
                        const corsHint = (message.mode === 'huggingface' || message.provider?.isLocal)
                            ? ' (If blocked by browser CORS, use the TesselForge Desktop or VS Code Extension flavor, or enable CORS on your local server.)'
                            : '';
                        postHostMessage({ type: 'showError', message: `${msg}${corsHint}` });
                    }
                    break;
                }

                case 'requestRefine': {
                    try {
                        if (isDesktop) {
                            const res = await window.tesselforgeDesktop.refineModel(message);
                            postHostMessage({ type: 'hideLoading' });
                            if (res && res.success && res.code) {
                                postHostMessage({
                                    type: 'refineCompleted',
                                    code: res.code,
                                    prompt: message.prompt,
                                    modelName: message.modelName
                                });
                            } else {
                                postHostMessage({
                                    type: 'showError',
                                    message: (res && res.error) || 'Desktop refinement failed.'
                                });
                            }
                            break;
                        }

                        const cfg = await loadSettings();
                        const provider = message.provider || {};
                        const refinePrompt = [
                            'Modify the existing Three.js createModel(THREE) script below according to the user refinement request.',
                            message.targetMeshName ? `Focus modifications on mesh/group "${message.targetMeshName}".` : '',
                            `Refinement request: ${message.prompt}`,
                            '',
                            'Existing code:',
                            message.currentScript || ''
                        ].join('\n');

                        let code;
                        if (provider.protocol === 'openai-compat') {
                            code = await callOpenAiCompat(provider, refinePrompt);
                        } else {
                            const apiKey = provider.apiKey || cfg.geminiApiKey;
                            const model = provider.model || cfg.geminiModel;
                            if (!apiKey) {
                                postHostMessage({ type: 'hideLoading' });
                                postHostMessage({
                                    type: 'showError',
                                    message: 'API key not configured. Open Settings -> API Providers to add your key or select a local provider.'
                                });
                                break;
                            }
                            code = await callGeminiDirect(apiKey, model, provider.baseUrl, refinePrompt);
                        }

                        postHostMessage({ type: 'hideLoading' });
                        postHostMessage({
                            type: 'refineCompleted',
                            code,
                            prompt: message.prompt,
                            modelName: message.modelName
                        });
                    } catch (err) {
                        postHostMessage({ type: 'hideLoading' });
                        postHostMessage({
                            type: 'showError',
                            message: err instanceof Error ? err.message : String(err)
                        });
                    }
                    break;
                }

                case 'requestOptimize':
                case 'requestBatchOptimize': {
                    if (isDesktop && typeof window.tesselforgeDesktop.optimizeModel === 'function') {
                        try {
                            const res = await window.tesselforgeDesktop.optimizeModel(message);
                            postHostMessage({ type: 'hideLoading' });
                            if (res && res.success && res.glbBase64) {
                                postHostMessage({
                                    type: 'loadOptimizedModel',
                                    glbBase64: res.glbBase64,
                                    fileName: res.fileName || message.fileName || 'optimized.glb',
                                    fileSize: res.fileSize || 0,
                                    stats: res.stats
                                });
                            } else {
                                postHostMessage({
                                    type: 'showError',
                                    message: (res && res.error) || 'Optimization failed.'
                                });
                            }
                        } catch (err) {
                            postHostMessage({ type: 'hideLoading' });
                            postHostMessage({ type: 'showError', message: err instanceof Error ? err.message : String(err) });
                        }
                        break;
                    }
                    postHostMessage({ type: 'hideLoading' });
                    postHostMessage({
                        type: 'showError',
                        message: 'Draco & WebP optimization requires native Node.js binaries available in the TesselForge Desktop or VS Code Extension flavor.'
                    });
                    break;
                }

                case 'exportGlbReady':
                case 'exportReady':
                case 'modelExported': {
                    const fileName = message.fileName || message.suggestedName || message.payload?.suggestedName || 'tesselforge_export.glb';
                    postHostMessage({
                        type: 'exportCompleted',
                        success: true,
                        filePath: fileName,
                        fileName: fileName
                    });
                    break;
                }

                case 'saveCodeAsset':
                case 'saveGlbAsset': {
                    if (message.format === 'glb' && message.buffer) {
                        const blob = new Blob([new Uint8Array(message.buffer)], { type: 'model/gltf-binary' });
                        triggerDownload(blob, message.fileName || 'export.glb');
                    } else if (message.format === 'js' && message.code) {
                        const blob = new Blob([message.code], { type: 'application/javascript' });
                        triggerDownload(blob, message.fileName || 'model.js');
                    }
                    postHostMessage({
                        type: 'exportCompleted',
                        success: true,
                        filePath: message.fileName || 'export',
                        fileName: message.fileName || 'export'
                    });
                    break;
                }

                case 'generateUserManual': {
                    const manualText = [
                        '# TesselForge 3D Studio - User Manual',
                        '',
                        'Standalone Studio quick reference:',
                        '- Settings -> API Providers: Add Gemini, HuggingFace, Ollama, LM Studio, OpenAI-Compat, or custom local/remote Mesh HTTP APIs',
                        '- Viewport Modes: [1] Preview, [2] Studio (Transform Gizmos), [3] Wireframe',
                        '- Transform Controls: [W] Translate, [E] Rotate, [R] Scale, [Shift+G] Drop to Ground',
                        '- Camera Views: Num 7 (Top), Num 1 (Front), Num 3 (Right), Num 5 (Ortho/Persp)',
                        '- Multi-Format Export: GLB, GLTF, OBJ, STL, PLY, USDZ, HTML, JS, TS, TSX, JSON'
                    ].join('\n');
                    triggerDownload(new Blob([manualText], { type: 'text/markdown;charset=utf-8' }), 'TESSELFORGE_USER_MANUAL.md');
                    postHostMessage({
                        type: 'userManualGenerated',
                        success: true,
                        filePath: 'TESSELFORGE_USER_MANUAL.md'
                    });
                    break;
                }

                default:
                    break;
            }
        },
        setState: function(state) {
            localStorage.setItem('tesselforge_state', JSON.stringify(state));
        },
        getState: function() {
            try {
                return JSON.parse(localStorage.getItem('tesselforge_state'));
            } catch {
                return undefined;
            }
        }
    };
};
