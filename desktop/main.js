const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = {
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: 'gemini-2.5-flash',
    huggingFaceToken: process.env.HUGGINGFACE_TOKEN || '',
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
    '3. Use standard Three.js geometries and PBR materials (MeshStandardMaterial / MeshPhysicalMaterial).',
    '4. Center the model at origin (0, 0, 0) with the base resting on y = 0.',
    '5. Assign a unique snake_case `.name` to every THREE.Mesh and sub-group.',
    '6. Output ONLY ```javascript ... ``` with no imports or external assets.'
].join('\n');

function extractCodeBlock(text) {
    if (!text || typeof text !== 'string') return null;
    const fenced = text.match(/```(?:javascript|js)?\s*\n?([\s\S]*?)```/);
    const raw = fenced ? fenced[1].trim() : text.trim();
    if (!raw) return null;
    if (/function\s+createModel\s*\(/.test(raw)) return raw;
    return `function createModel(THREE) {\n${raw}\nif (typeof group !== 'undefined') return group;\nreturn null;\n}`;
}

function resolveAppPath(...segments) {
    const localCandidate = path.join(__dirname, ...segments);
    if (fs.existsSync(localCandidate)) return localCandidate;
    return path.join(__dirname, '..', ...segments);
}

function getSettingsPath() {
    return path.join(app.getPath('userData'), 'settings.json');
}

function readSettings() {
    try {
        const p = getSettingsPath();
        if (!fs.existsSync(p)) return { ...DEFAULT_SETTINGS };
        return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(p, 'utf8')) };
    } catch {
        return { ...DEFAULT_SETTINGS };
    }
}

function writeSettings(next) {
    const merged = { ...readSettings(), ...(next || {}) };
    fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
    fs.writeFileSync(getSettingsPath(), JSON.stringify(merged, null, 2), 'utf8');
    return merged;
}

async function callOpenAiCompat(provider, prompt) {
    const baseUrl = (provider.baseUrl || 'http://localhost:11434/v1').replace(/\/$/, '');
    const url = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
    const headers = { 'Content-Type': 'application/json' };
    if (provider.apiKey) headers['Authorization'] = `Bearer ${provider.apiKey}`;
    const resp = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            model: provider.model || 'qwen2.5-coder:7b',
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: prompt }
            ],
            temperature: 0.4
        })
    });
    if (!resp.ok) {
        const errBody = await resp.text();
        return { success: false, error: `OpenAI-Compat HTTP ${resp.status}: ${errBody.slice(0, 240)}` };
    }
    const data = await resp.json();
    const text = data?.choices?.[0]?.message?.content || '';
    const code = extractCodeBlock(text);
    if (!code) return { success: false, error: 'Provider returned empty or unparseable 3D script.' };
    return { success: true, code };
}

async function callCustomMeshHttp(provider, prompt) {
    const url = (provider.baseUrl || '').trim();
    if (!url) return { success: false, error: 'Custom mesh endpoint URL is required.' };
    const headers = { 'Content-Type': 'application/json' };
    if (provider.apiKey) headers['Authorization'] = `Bearer ${provider.apiKey}`;
    const resp = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ prompt, model: provider.model || '' })
    });
    if (!resp.ok) {
        const errBody = await resp.text();
        return { success: false, error: `Mesh HTTP ${resp.status}: ${errBody.slice(0, 240)}` };
    }
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
        const json = await resp.json();
        if (json.glbBase64) {
            return { success: true, glbBase64: json.glbBase64, fileName: 'custom_mesh.glb', fileSize: Math.floor(json.glbBase64.length * 0.75) };
        }
        if (json.url) {
            const glbResp = await fetch(json.url);
            if (!glbResp.ok) return { success: false, error: `Failed to fetch GLB: ${glbResp.status}` };
            const buf = Buffer.from(await glbResp.arrayBuffer());
            return { success: true, glbBase64: buf.toString('base64'), fileName: 'custom_mesh.glb', fileSize: buf.byteLength };
        }
        return { success: false, error: 'Custom mesh JSON response must include glbBase64 or url.' };
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    return { success: true, glbBase64: buf.toString('base64'), fileName: 'custom_mesh.glb', fileSize: buf.byteLength };
}

function createWindow() {
    const win = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 900,
        minHeight: 600,
        backgroundColor: '#09090b',
        title: 'TesselForge 3D Studio',
        icon: resolveAppPath('media', 'icon.png'),
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            preload: path.join(__dirname, 'preload.js')
        }
    });

    win.setMenuBarVisibility(false);
    win.webContents.setWindowOpenHandler(({ url }) => {
        shell.openExternal(url);
        return { action: 'deny' };
    });

    win.loadFile(resolveAppPath('web', 'index.html'));
}

ipcMain.handle('tesselforge:getSettings', () => readSettings());
ipcMain.handle('tesselforge:saveSettings', (_event, settings) => writeSettings(settings));

ipcMain.handle('tesselforge:testProvider', async (_event, provider) => {
    const start = Date.now();
    try {
        const proto = provider?.protocol || 'openai-compat';
        const headers = {};
        if (provider?.apiKey) headers['Authorization'] = `Bearer ${provider.apiKey}`;
        let url = (provider?.baseUrl || '').trim();
        if (proto === 'gemini') {
            if (!provider?.apiKey) return { ok: false, message: 'Missing Gemini API key.' };
            url = `${(url || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '')}/models?key=${encodeURIComponent(provider.apiKey)}`;
        } else if (proto === 'openai-compat') {
            if (!url) return { ok: false, message: 'Missing Base URL.' };
            url = `${url.replace(/\/$/, '')}/models`;
        } else if (proto === 'huggingface' && !url && provider?.model) {
            url = `https://api-inference.huggingface.co/models/${provider.model}`;
        }
        if (!url) return { ok: false, message: 'Missing endpoint URL.' };
        const resp = await fetch(url, { method: 'GET', headers });
        return {
            ok: resp.status < 500,
            status: resp.status,
            latencyMs: Date.now() - start,
            message: resp.ok ? 'Connected' : `HTTP ${resp.status}`
        };
    } catch (err) {
        return {
            ok: false,
            latencyMs: Date.now() - start,
            message: err instanceof Error ? err.message : String(err)
        };
    }
});

ipcMain.handle('tesselforge:generateModel', async (_event, payload) => {
    const cfg = readSettings();
    const provider = payload.provider || {};
    const protocol = provider.protocol || (payload.mode === 'huggingface' ? 'huggingface' : 'gemini');

    if (protocol === 'openai-compat') {
        return callOpenAiCompat(provider, payload.prompt);
    }
    if (protocol === 'custom-mesh-http') {
        return callCustomMeshHttp(provider, payload.prompt);
    }
    if (protocol === 'huggingface') {
        const { generateWithHuggingFace } = require(resolveAppPath('dist', 'pipeline', 'HuggingFacePipeline.js'));
        const endpoint = provider.baseUrl || payload.endpoint || (provider.model ? `https://api-inference.huggingface.co/models/${provider.model}` : cfg.huggingFaceEndpoint);
        const res = await generateWithHuggingFace({
            prompt: payload.prompt,
            token: provider.apiKey || cfg.huggingFaceToken,
            endpoint
        });
        if (!res.success || !res.glbBinary) {
            return { success: false, error: res.error || 'HuggingFace synthesis failed.' };
        }
        return {
            success: true,
            glbBase64: Buffer.from(res.glbBinary).toString('base64'),
            fileName: 'huggingface_model.glb',
            fileSize: res.glbBinary.byteLength
        };
    }

    const { generateWithGemini } = require(resolveAppPath('dist', 'pipeline', 'GeminiPipeline.js'));
    return generateWithGemini({
        prompt: payload.prompt,
        apiKey: provider.apiKey || cfg.geminiApiKey,
        modelName: provider.model || cfg.geminiModel
    });
});

ipcMain.handle('tesselforge:refineModel', async (_event, payload) => {
    const cfg = readSettings();
    const provider = payload.provider || {};
    if (provider.protocol === 'openai-compat') {
        const refinePrompt = [
            'Modify the existing Three.js createModel(THREE) script below according to the refinement request.',
            payload.targetMeshName ? `Focus modifications on mesh/group "${payload.targetMeshName}".` : '',
            `Refinement request: ${payload.prompt}`,
            '',
            'Existing code:',
            payload.currentScript || ''
        ].join('\n');
        return callOpenAiCompat(provider, refinePrompt);
    }
    const { refineWithGemini } = require(resolveAppPath('dist', 'pipeline', 'GeminiPipeline.js'));
    return refineWithGemini({
        refinementPrompt: payload.prompt,
        originalCode: payload.currentScript || '',
        apiKey: provider.apiKey || cfg.geminiApiKey,
        modelName: provider.model || cfg.geminiModel,
        targetMeshName: payload.targetMeshName
    });
});

ipcMain.handle('tesselforge:optimizeModel', async (_event, payload) => {
    const cfg = readSettings();
    if (!payload.glbBase64) {
        return { success: false, error: 'No GLB payload provided for optimization.' };
    }
    const { optimizeGlb } = require(resolveAppPath('dist', 'optimization', 'OptimizationEngine.js'));
    const inputBuf = new Uint8Array(Buffer.from(payload.glbBase64, 'base64'));
    const res = await optimizeGlb(inputBuf, {
        dracoCompression: cfg.dracoCompression,
        textureFormat: cfg.textureFormat,
        maxTextureSize: 1024,
        maxPayloadMB: cfg.maxPayloadMB
    });
    if (!res.success) {
        return { success: false, error: res.error || 'Optimization failed.' };
    }
    return {
        success: true,
        glbBase64: Buffer.from(res.optimizedGlb).toString('base64'),
        fileName: payload.fileName || 'optimized.glb',
        fileSize: res.optimizedGlb.byteLength,
        stats: res.stats
    };
});

function getDesktopAssetsDir() {
    if (app.isPackaged) {
        return path.join(app.getPath('userData'), '3d-assets');
    }
    return path.join(__dirname, '..', '3d-assets');
}

function seedDesktopDefaultAssets(targetDir) {
    if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
    }
    const markerPath = path.join(targetDir, '.defaults-seeded');
    if (fs.existsSync(markerPath)) {
        return;
    }
    const candidates = [
        path.join(__dirname, 'default-assets'),
        path.join(__dirname, '..', 'media', 'default-assets')
    ];
    const sourceDir = candidates.find((dir) => fs.existsSync(dir));
    if (!sourceDir) {
        return;
    }
    const copied = [];
    for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
        if (!entry.isFile() || !/\.(glb|gltf|obj|stl|ply|urdf)$/i.test(entry.name)) continue;
        const dstFile = path.join(targetDir, entry.name);
        if (!fs.existsSync(dstFile)) {
            fs.copyFileSync(path.join(sourceDir, entry.name), dstFile);
            copied.push(entry.name);
        }
    }
    fs.writeFileSync(
        markerPath,
        JSON.stringify({ seededAt: new Date().toISOString(), files: copied }, null, 2) + '\n',
        'utf8'
    );
}

ipcMain.handle('tesselforge:listAssets', () => {
    const assetsDir = getDesktopAssetsDir();
    if (!fs.existsSync(assetsDir)) return [];
    return fs.readdirSync(assetsDir)
        .filter(name => !name.startsWith('.') && /\.(glb|gltf|obj|stl|ply|js|ts|tsx|json)$/i.test(name))
        .map(name => {
            const fullPath = path.join(assetsDir, name);
            const stat = fs.statSync(fullPath);
            return {
                name,
                relativePath: path.join('3d-assets', name),
                sizeBytes: stat.size,
                modified: stat.mtime.toISOString()
            };
        });
});

ipcMain.handle('tesselforge:saveFile', async (_event, payload) => {
    const res = await dialog.showSaveDialog({
        defaultPath: payload.defaultName || 'tesselforge_export.glb'
    });
    if (res.canceled || !res.filePath) {
        return { success: false, canceled: true };
    }
    const data = payload.buffer ? Buffer.from(payload.buffer) : Buffer.from(payload.text || '', 'utf8');
    fs.writeFileSync(res.filePath, data);
    return { success: true, filePath: res.filePath };
});

app.whenReady().then(() => {
    seedDesktopDefaultAssets(getDesktopAssetsDir());
    createWindow();
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
