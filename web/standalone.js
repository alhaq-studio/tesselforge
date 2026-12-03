/**
 * TesselForge Web App Standalone Bridge
 * Maps the VS Code Webview API onto the TesselForge Express server (/api/*)
 * and wires up:
 *  - Multi-format export persistence (POST /api/assets/save + browser download)
 *  - Project-based Gemini 3D Model & 3D World context management
 *  - Universal Agentic Platform / MCP & OpenAPI integration UI
 *  - Privacy-first local-only AES-256-GCM encrypted API Key Vault
 */
window.acquireVsCodeApi = function () {
    function getVaultHeaders() {
        try {
            if (window.TesselForgeVault && typeof window.TesselForgeVault.getRequestHeaders === 'function') {
                return window.TesselForgeVault.getRequestHeaders();
            }
        } catch {
            // ignore
        }
        return {};
    }

    async function loadWorkspaceAssetsList() {
        try {
            const resp = await fetch('/api/assets');
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const data = await resp.json();
            window.postMessage({
                type: 'workspaceAssetsLoaded',
                assets: Array.isArray(data.assets) ? data.assets : []
            }, '*');
        } catch (err) {
            console.warn('[TesselForge Web] Failed to fetch workspace assets:', err);
        }
    }

    async function loadWorkspaceAssetFile(filePath) {
        try {
            window.postMessage({ type: 'showLoading', message: `Loading ${filePath}...` }, '*');
            const resp = await fetch(`/api/assets/load?path=${encodeURIComponent(filePath)}`);
            const data = await resp.json();
            window.postMessage({ type: 'hideLoading' }, '*');

            if (!resp.ok) {
                window.postMessage({
                    type: 'showError',
                    message: data.error || `Failed to load ${filePath}`
                }, '*');
                return;
            }

            if (data.kind === 'procedural' && data.code) {
                window.postMessage({
                    type: 'evalProceduralCode',
                    code: data.code,
                    prompt: data.fileName
                }, '*');
                return;
            }

            if (data.base64) {
                window.postMessage({
                    type: 'loadModel',
                    glbBase64: data.base64,
                    fileName: data.fileName,
                    fileSize: data.fileSize
                }, '*');
            }
        } catch (err) {
            window.postMessage({ type: 'hideLoading' }, '*');
            window.postMessage({
                type: 'showError',
                message: `Failed to load asset: ${err instanceof Error ? err.message : String(err)}`
            }, '*');
        }
    }

    async function deleteWorkspaceAssetFile(filePath) {
        try {
            const resp = await fetch(`/api/assets?path=${encodeURIComponent(filePath)}`, {
                method: 'DELETE'
            });
            const data = await resp.json();
            if (!resp.ok) {
                window.postMessage({
                    type: 'showError',
                    message: data.error || `Failed to delete ${filePath}`
                }, '*');
                return;
            }
            window.postMessage({
                type: 'workspaceAssetsLoaded',
                assets: Array.isArray(data.assets) ? data.assets : []
            }, '*');
        } catch (err) {
            window.postMessage({
                type: 'showError',
                message: `Failed to delete asset: ${err instanceof Error ? err.message : String(err)}`
            }, '*');
        }
    }

    async function saveExportedAssetToWorkspace(message) {
        if (!message || !message.fileName) return;
        try {
            const resp = await fetch('/api/assets/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fileName: message.fileName,
                    format: message.format,
                    dataBase64: message.dataBase64 || message.glbBase64,
                    textContent: message.textContent,
                    projectId: message.projectId || window.__tesselforgeActiveProjectId
                })
            });
            const data = await resp.json();
            if (!resp.ok || !data.saved) {
                window.postMessage({
                    type: 'showError',
                    message: data.error || `Export downloaded, but workspace save failed for ${message.fileName}.`
                }, '*');
                return;
            }

            window.__tesselforgeLastSavedExport = {
                fileName: data.fileName,
                format: data.format,
                relativePath: data.relativePath,
                sizeBytes: data.sizeBytes,
                savedAt: Date.now()
            };

            if (Array.isArray(data.assets)) {
                window.postMessage({
                    type: 'workspaceAssetsLoaded',
                    assets: data.assets
                }, '*');
            }
            window.postMessage({
                type: 'exportCompleted',
                success: true,
                fileName: data.fileName,
                filePath: data.relativePath
            }, '*');
        } catch (err) {
            console.warn('[TesselForge Web] Workspace save warning:', err);
        }
    }

    async function handleGenerate(message) {
        const mode = message.mode === 'huggingface' ? 'huggingface' : 'gemini';
        const generationType = message.generationType === 'world' ? 'world' : 'model';
        const prompt = (message.prompt || '').trim();
        if (!prompt) return;

        window.postMessage({
            type: 'showLoading',
            message: mode === 'gemini'
                ? `Generating ${generationType === 'world' ? '3D World' : '3D Model'} with Gemini (project context)...`
                : 'Synthesizing Neural 3D Mesh with HuggingFace...'
        }, '*');

        try {
            const resp = await fetch('/api/generate', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...getVaultHeaders()
                },
                body: JSON.stringify({
                    mode,
                    generationType,
                    stylePreset: message.stylePreset,
                    projectId: message.projectId || window.__tesselforgeActiveProjectId,
                    sceneSummary: message.sceneSummary,
                    prompt,
                    endpoint: message.endpoint
                })
            });
            const data = await resp.json();
            window.postMessage({ type: 'hideLoading' }, '*');

            if (!resp.ok || !data.success) {
                window.postMessage({
                    type: 'showError',
                    message: data.error || '3D generation failed.'
                }, '*');
                return;
            }

            if (typeof window.__tesselforgeRefreshProjects === 'function') {
                window.__tesselforgeRefreshProjects();
            }

            if (data.mode === 'gemini' && data.code) {
                window.postMessage({
                    type: 'evalProceduralCode',
                    code: data.code,
                    prompt: data.prompt || prompt
                }, '*');
            } else if (data.glbBase64) {
                window.postMessage({
                    type: 'loadModel',
                    glbBase64: data.glbBase64,
                    fileName: data.fileName || 'generated.glb',
                    fileSize: data.fileSize || 0
                }, '*');
            }
        } catch (err) {
            window.postMessage({ type: 'hideLoading' }, '*');
            window.postMessage({
                type: 'showError',
                message: `Generation request failed: ${err instanceof Error ? err.message : String(err)}`
            }, '*');
        }
    }

    async function handleRefine(message) {
        const prompt = (message.prompt || '').trim();
        if (!prompt) return;

        try {
            const resp = await fetch('/api/refine', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...getVaultHeaders()
                },
                body: JSON.stringify({
                    prompt,
                    currentScript: message.currentScript || '',
                    targetMeshName: message.targetMeshName,
                    projectId: message.projectId || window.__tesselforgeActiveProjectId,
                    generationType: message.generationType,
                    sceneSummary: message.sceneSummary
                })
            });
            const data = await resp.json();

            if (!resp.ok || !data.success) {
                window.postMessage({ type: 'hideLoading' }, '*');
                window.postMessage({
                    type: 'showError',
                    message: data.error || 'AI refinement failed.'
                }, '*');
                return;
            }

            if (typeof window.__tesselforgeRefreshProjects === 'function') {
                window.__tesselforgeRefreshProjects();
            }

            window.postMessage({
                type: 'refineCompleted',
                code: data.code,
                prompt: data.prompt || prompt
            }, '*');
        } catch (err) {
            window.postMessage({ type: 'hideLoading' }, '*');
            window.postMessage({
                type: 'showError',
                message: `Refinement request failed: ${err instanceof Error ? err.message : String(err)}`
            }, '*');
        }
    }

    async function handleBatchOptimize() {
        window.postMessage({
            type: 'showLoading',
            message: 'Batch Draco Optimizer: Compressing 3D models in 3d-assets/...'
        }, '*');

        try {
            const resp = await fetch('/api/optimize/batch', { method: 'POST' });
            const data = await resp.json();

            if (!resp.ok) {
                window.postMessage({ type: 'hideLoading' }, '*');
                window.postMessage({
                    type: 'showError',
                    message: data.error || 'Batch optimization failed.'
                }, '*');
                return;
            }

            window.postMessage({
                type: 'batchOptimizationCompleted',
                results: data.results || [],
                totalSavedBytes: data.totalSavedBytes || 0
            }, '*');

            if (Array.isArray(data.assets)) {
                window.postMessage({
                    type: 'workspaceAssetsLoaded',
                    assets: data.assets
                }, '*');
            }
        } catch (err) {
            window.postMessage({ type: 'hideLoading' }, '*');
            window.postMessage({
                type: 'showError',
                message: `Batch optimization failed: ${err instanceof Error ? err.message : String(err)}`
            }, '*');
        }
    }

    async function handleGenerateManual() {
        try {
            const resp = await fetch('/api/manual');
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const data = await resp.json();
            const blob = new Blob([data.content || ''], { type: 'text/markdown;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = data.fileName || 'TESSELFORGE_USER_MANUAL.md';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            window.postMessage({
                type: 'exportCompleted',
                success: true,
                fileName: data.fileName || 'TESSELFORGE_USER_MANUAL.md',
                filePath: '3d-assets/TESSELFORGE_USER_MANUAL.md'
            }, '*');
        } catch (err) {
            window.postMessage({
                type: 'showError',
                message: `Could not download manual: ${err instanceof Error ? err.message : String(err)}`
            }, '*');
        }
    }

    return {
        postMessage: function (message) {
            if (!message || !message.type) return;

            switch (message.type) {
                case 'requestWorkspaceAssets':
                    loadWorkspaceAssetsList();
                    break;
                case 'loadWorkspaceAsset':
                    if (message.filePath) loadWorkspaceAssetFile(message.filePath);
                    break;
                case 'deleteWorkspaceAsset':
                    if (message.filePath) deleteWorkspaceAssetFile(message.filePath);
                    break;
                case 'modelExported':
                    if (message.saveToWorkspace !== false) {
                        saveExportedAssetToWorkspace(message);
                    }
                    break;
                case 'requestGenerate':
                    handleGenerate(message);
                    break;
                case 'requestRefine':
                    handleRefine(message);
                    break;
                case 'requestBatchOptimize':
                    handleBatchOptimize();
                    break;
                case 'generateUserManual':
                    handleGenerateManual();
                    break;
                case 'requestSettings': {
                    const isDesktop = typeof window.tesselforgeDesktop !== 'undefined';
                    if (isDesktop && typeof window.tesselforgeDesktop.getSettings === 'function') {
                        window.tesselforgeDesktop.getSettings().then((cfg) => {
                            window.postMessage({ type: 'settingsLoaded', runtime: 'desktop', settings: cfg || {} }, '*');
                        }).catch(() => {
                            window.postMessage({ type: 'settingsLoaded', runtime: 'desktop', settings: {} }, '*');
                        });
                    } else {
                        let localCfg = {};
                        try {
                            localCfg = JSON.parse(localStorage.getItem('tesselforge_settings_v1') || '{}');
                        } catch {
                            localCfg = {};
                        }
                        window.postMessage({ type: 'settingsLoaded', runtime: 'web', settings: localCfg }, '*');
                    }
                    break;
                }
                case 'saveSettings': {
                    const isDesktop = typeof window.tesselforgeDesktop !== 'undefined';
                    const next = message.settings || {};
                    if (isDesktop && typeof window.tesselforgeDesktop.saveSettings === 'function') {
                        window.tesselforgeDesktop.saveSettings(next).then(() => {
                            window.postMessage({ type: 'settingsSaved', success: true }, '*');
                        }).catch((err) => {
                            window.postMessage({ type: 'settingsSaved', success: false, error: err instanceof Error ? err.message : String(err) }, '*');
                        });
                    } else {
                        try {
                            const prev = JSON.parse(localStorage.getItem('tesselforge_settings_v1') || '{}');
                            localStorage.setItem('tesselforge_settings_v1', JSON.stringify({ ...prev, ...next }));
                            window.postMessage({ type: 'settingsSaved', success: true }, '*');
                        } catch (err) {
                            window.postMessage({ type: 'settingsSaved', success: false, error: err instanceof Error ? err.message : String(err) }, '*');
                        }
                    }
                    break;
                }
                case 'testProvider': {
                    const isDesktop = typeof window.tesselforgeDesktop !== 'undefined';
                    const provider = message.provider || {};
                    if (isDesktop && typeof window.tesselforgeDesktop.testProvider === 'function') {
                        window.tesselforgeDesktop.testProvider(provider).then((res) => {
                            window.postMessage({ type: 'providerTestResult', providerId: provider.id, ...res }, '*');
                        }).catch((err) => {
                            window.postMessage({ type: 'providerTestResult', providerId: provider.id, ok: false, message: err instanceof Error ? err.message : String(err) }, '*');
                        });
                    } else {
                        const start = Date.now();
                        const proto = provider.protocol || 'openai-compat';
                        let url = (provider.baseUrl || '').trim();
                        const headers = {};
                        if (provider.apiKey) headers['Authorization'] = `Bearer ${provider.apiKey}`;
                        if (proto === 'gemini') {
                            url = provider.apiKey ? `${(url || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '')}/models?key=${encodeURIComponent(provider.apiKey)}` : '';
                        } else if (proto === 'openai-compat' && url) {
                            url = `${url.replace(/\/$/, '')}/models`;
                        } else if (proto === 'huggingface' && !url && provider.model) {
                            url = `https://api-inference.huggingface.co/models/${provider.model}`;
                        }
                        if (!url) {
                            window.postMessage({ type: 'providerTestResult', providerId: provider.id, ok: false, message: 'Missing endpoint URL or API key.' }, '*');
                            break;
                        }
                        fetch(url, { method: 'GET', headers }).then((resp) => {
                            window.postMessage({ type: 'providerTestResult', providerId: provider.id, ok: resp.status < 500, status: resp.status, latencyMs: Date.now() - start, message: resp.ok ? 'Connected' : `HTTP ${resp.status}` }, '*');
                        }).catch((err) => {
                            window.postMessage({ type: 'providerTestResult', providerId: provider.id, ok: false, latencyMs: Date.now() - start, message: err instanceof Error ? err.message : String(err) }, '*');
                        });
                    }
                    break;
                }
                default:
                    break;
            }
        },
        setState: function (state) {
            try {
                localStorage.setItem('tesselforge_state', JSON.stringify(state));
            } catch {
                // Ignore storage quota errors
            }
        },
        getState: function () {
            try {
                const raw = localStorage.getItem('tesselforge_state');
                return raw ? JSON.parse(raw) : undefined;
            } catch {
                return undefined;
            }
        }
    };
};

// ---------------------------------------------------------------------------
// Studio Controllers: Project Contexts, Universal Agents Hub & Local Key Vault
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    let serverHealth = { geminiConfigured: false, huggingFaceConfigured: false };
    let cachedProjects = [];
    let cachedAgentData = null;

    // 1. Project Context Controller (inside AI Generate Modal)
    const selectProject = document.getElementById('select-project-context');
    const projectMetaText = document.getElementById('project-context-meta');
    const btnNewProjectToggle = document.getElementById('btn-toggle-new-project');
    const newProjectForm = document.getElementById('new-project-form');
    const inputNewProjectName = document.getElementById('input-new-project-name');
    const inputNewProjectBrief = document.getElementById('input-new-project-brief');
    const btnCreateProject = document.getElementById('btn-create-project');
    const btnResetProjectCtx = document.getElementById('btn-reset-project-context');
    const selectGenType = document.getElementById('select-generation-type');
    const promptModeA = document.getElementById('prompt-mode-a');
    const btnGenerateA = document.getElementById('btn-generate-a');

    function syncGenerationModeCopy() {
        if (!selectGenType) return;
        const isWorld = selectGenType.value === 'world';
        if (promptModeA) {
            promptModeA.placeholder = isWorld
                ? 'e.g. A misty alpine river canyon with sculpted terrain, arched stone bridge, reflective water, and pine forest'
                : 'e.g. An ornate brass astrolabe with rotating engraved rings on a dark walnut plinth';
        }
        if (btnGenerateA) {
            const span = btnGenerateA.querySelector('span');
            if (span) {
                span.textContent = isWorld ? 'Generate 3D World' : 'Generate Procedural Model';
            }
        }
    }

    function updateProjectMetaDisplay() {
        if (!selectProject || !projectMetaText) return;
        const active = cachedProjects.find((p) => p.id === selectProject.value);
        if (!active) {
            projectMetaText.textContent = 'Project-scoped memory active';
            return;
        }
        window.__tesselforgeActiveProjectId = active.id;
        const turns = Math.floor((active.turnCount || 0) / 2);
        const modeLabel = active.mode === 'world' ? '3D World' : '3D Model';
        projectMetaText.textContent = `${modeLabel} · ${turns} context turn${turns === 1 ? '' : 's'} · ${active.assetCount || 0} asset${active.assetCount === 1 ? '' : 's'}`;
    }

    async function refreshProjects() {
        try {
            const resp = await fetch('/api/projects');
            if (!resp.ok) return;
            const data = await resp.json();
            cachedProjects = Array.isArray(data.projects) ? data.projects : [];
            if (data.activeProjectId) {
                window.__tesselforgeActiveProjectId = data.activeProjectId;
            }
            if (selectProject) {
                selectProject.textContent = '';
                cachedProjects.forEach((p) => {
                    const opt = document.createElement('option');
                    opt.value = p.id;
                    opt.textContent = `${p.name} (${p.mode === 'world' ? 'World' : 'Model'})`;
                    if (p.id === data.activeProjectId) opt.selected = true;
                    selectProject.appendChild(opt);
                });
            }
            updateProjectMetaDisplay();
        } catch {
            // Non-fatal
        }
    }

    window.__tesselforgeRefreshProjects = refreshProjects;

    if (selectGenType) {
        selectGenType.addEventListener('change', syncGenerationModeCopy);
        syncGenerationModeCopy();
    }

    if (selectProject) {
        selectProject.addEventListener('change', async () => {
            const pid = selectProject.value;
            window.__tesselforgeActiveProjectId = pid;
            updateProjectMetaDisplay();
            try {
                await fetch(`/api/projects/${encodeURIComponent(pid)}/activate`, { method: 'POST' });
            } catch { /* ignore */ }
        });
    }

    if (btnNewProjectToggle && newProjectForm) {
        btnNewProjectToggle.addEventListener('click', () => {
            newProjectForm.classList.toggle('hidden');
            if (!newProjectForm.classList.contains('hidden') && inputNewProjectName) {
                inputNewProjectName.focus();
            }
        });
    }

    if (btnCreateProject && inputNewProjectName) {
        btnCreateProject.addEventListener('click', async () => {
            const name = inputNewProjectName.value.trim();
            if (!name) return;
            const mode = selectGenType && selectGenType.value === 'world' ? 'world' : 'model';
            const styleEl = document.getElementById('select-style-preset');
            const stylePreset = styleEl ? styleEl.value : 'realistic-pbr';
            const description = inputNewProjectBrief ? inputNewProjectBrief.value.trim() : '';

            try {
                const resp = await fetch('/api/projects', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, mode, stylePreset, description })
                });
                if (resp.ok) {
                    inputNewProjectName.value = '';
                    if (inputNewProjectBrief) inputNewProjectBrief.value = '';
                    if (newProjectForm) newProjectForm.classList.add('hidden');
                    await refreshProjects();
                }
            } catch { /* ignore */ }
        });
    }

    if (btnResetProjectCtx && selectProject) {
        btnResetProjectCtx.addEventListener('click', async () => {
            const pid = selectProject.value;
            if (!pid) return;
            try {
                const resp = await fetch(`/api/projects/${encodeURIComponent(pid)}/reset`, { method: 'POST' });
                if (resp.ok) {
                    await refreshProjects();
                }
            } catch { /* ignore */ }
        });
    }

    // 2. Universal Agents / MCP Modal Controller
    const btnOpenAgents = document.getElementById('btn-open-agents');
    const agentsModal = document.getElementById('agents-modal');
    const btnCloseAgents = document.getElementById('btn-close-agents-modal');
    const agentsPlatformList = document.getElementById('agents-platform-list');
    const agentsConfigTitle = document.getElementById('agents-config-title');
    const agentsConfigMeta = document.getElementById('agents-config-meta');
    const agentsConfigCode = document.getElementById('agents-config-code');
    const btnCopyAgentConfig = document.getElementById('btn-copy-agent-config');
    const btnTestMcpPing = document.getElementById('btn-test-mcp-ping');
    const mcpPingStatus = document.getElementById('mcp-ping-status');
    const agentsToolsList = document.getElementById('agents-tools-list');

    function renderSelectedAgentPlatform(platform) {
        if (!platform) return;
        if (agentsConfigTitle) agentsConfigTitle.textContent = platform.name;
        if (agentsConfigMeta) agentsConfigMeta.textContent = `${platform.protocol} · ${platform.configPath}`;
        if (agentsConfigCode) agentsConfigCode.textContent = platform.snippet;
    }

    async function openAgentsModal() {
        if (!agentsModal) return;
        agentsModal.classList.remove('hidden');

        try {
            const resp = await fetch('/api/agents/configs');
            if (!resp.ok) return;
            cachedAgentData = await resp.json();

            if (agentsPlatformList && Array.isArray(cachedAgentData.platforms)) {
                agentsPlatformList.textContent = '';
                cachedAgentData.platforms.forEach((platform, idx) => {
                    const btn = document.createElement('button');
                    btn.className = `agent-platform-btn${idx === 0 ? ' active' : ''}`;
                    btn.dataset.platformId = platform.id;

                    const nameSpan = document.createElement('span');
                    nameSpan.className = 'agent-platform-name';
                    nameSpan.textContent = platform.name;

                    const protoSpan = document.createElement('span');
                    protoSpan.className = 'agent-platform-proto';
                    protoSpan.textContent = platform.protocol;

                    btn.appendChild(nameSpan);
                    btn.appendChild(protoSpan);

                    btn.addEventListener('click', () => {
                        agentsPlatformList.querySelectorAll('.agent-platform-btn').forEach((el) => el.classList.remove('active'));
                        btn.classList.add('active');
                        renderSelectedAgentPlatform(platform);
                    });
                    agentsPlatformList.appendChild(btn);
                });

                if (cachedAgentData.platforms.length > 0) {
                    renderSelectedAgentPlatform(cachedAgentData.platforms[0]);
                }
            }

            if (agentsToolsList && Array.isArray(cachedAgentData.tools)) {
                agentsToolsList.textContent = '';
                cachedAgentData.tools.forEach((tool) => {
                    const row = document.createElement('div');
                    row.className = 'agent-tool-row';
                    const nameEl = document.createElement('code');
                    nameEl.textContent = tool.name;
                    const descEl = document.createElement('span');
                    descEl.textContent = tool.description;
                    row.appendChild(nameEl);
                    row.appendChild(descEl);
                    agentsToolsList.appendChild(row);
                });
            }
        } catch {
            // ignore
        }
    }

    if (btnOpenAgents) {
        btnOpenAgents.addEventListener('click', openAgentsModal);
    }
    if (btnCloseAgents && agentsModal) {
        btnCloseAgents.addEventListener('click', () => agentsModal.classList.add('hidden'));
    }
    if (agentsModal) {
        agentsModal.addEventListener('click', (e) => {
            if (e.target === agentsModal) agentsModal.classList.add('hidden');
        });
    }
    if (btnCopyAgentConfig && agentsConfigCode) {
        btnCopyAgentConfig.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(agentsConfigCode.textContent || '');
                btnCopyAgentConfig.textContent = 'Copied';
                setTimeout(() => { btnCopyAgentConfig.textContent = 'Copy Config'; }, 1500);
            } catch {
                btnCopyAgentConfig.textContent = 'Select & Ctrl+C';
                setTimeout(() => { btnCopyAgentConfig.textContent = 'Copy Config'; }, 1500);
            }
        });
    }
    if (btnTestMcpPing && mcpPingStatus) {
        btnTestMcpPing.addEventListener('click', async () => {
            mcpPingStatus.textContent = 'Testing /api/mcp...';
            try {
                const resp = await fetch('/api/mcp', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
                });
                const data = await resp.json();
                const count = data && data.result && Array.isArray(data.result.tools) ? data.result.tools.length : 0;
                mcpPingStatus.textContent = resp.ok && count > 0
                    ? `MCP Ready (${count} tools active)`
                    : 'MCP endpoint returned an unexpected response.';
            } catch (err) {
                mcpPingStatus.textContent = `Check failed: ${err instanceof Error ? err.message : String(err)}`;
            }
        });
    }

    // 3. Privacy-First Local Encrypted Key Vault Controller
    const btnOpenVault = document.getElementById('btn-open-vault');
    const btnOpenVaultFromGen = document.getElementById('btn-open-vault-from-gen');
    const vaultModal = document.getElementById('vault-modal');
    const btnCloseVault = document.getElementById('btn-close-vault-modal');
    const vaultStatusLabel = document.getElementById('vault-status-label');
    const vaultServerStatus = document.getElementById('vault-server-status');
    const vaultFeedback = document.getElementById('vault-feedback');
    const inputVaultPassphrase = document.getElementById('input-vault-passphrase');
    const inputVaultGeminiKey = document.getElementById('input-vault-gemini-key');
    const inputVaultHfToken = document.getElementById('input-vault-hf-token');
    const btnVaultSave = document.getElementById('btn-vault-save');
    const btnVaultUnlock = document.getElementById('btn-vault-unlock');
    const btnVaultLock = document.getElementById('btn-vault-lock');
    const btnVaultWipe = document.getElementById('btn-vault-wipe');
    const genKeyStatusText = document.getElementById('gen-key-status-text');

    function setVaultFeedback(msg, isError) {
        if (!vaultFeedback) return;
        vaultFeedback.textContent = msg;
        vaultFeedback.classList.remove('hidden', 'vault-msg-ok', 'vault-msg-err');
        vaultFeedback.classList.add(isError ? 'vault-msg-err' : 'vault-msg-ok');
    }

    function renderVaultUI() {
        const vault = window.TesselForgeVault;
        const st = vault ? vault.getStatus() : { exists: false, unlocked: false };

        if (vaultStatusLabel) {
            if (!st.exists) {
                vaultStatusLabel.textContent = 'No local encrypted vault saved yet';
            } else if (st.unlocked) {
                const activeKeys = [];
                if (st.hasGeminiKey) activeKeys.push('Gemini');
                if (st.hasHuggingFaceToken) activeKeys.push('HuggingFace');
                vaultStatusLabel.textContent = `Unlocked locally (${activeKeys.length ? activeKeys.join(' + ') : 'no keys'}) · ${st.algorithm}`;
            } else {
                vaultStatusLabel.textContent = `Locked · Encrypted locally in browser storage (${st.algorithm})`;
            }
        }

        if (vaultServerStatus) {
            const gText = serverHealth.geminiConfigured ? 'Configured' : 'Not set';
            const hText = serverHealth.huggingFaceConfigured ? 'Configured' : 'Not set';
            vaultServerStatus.textContent = `Server default secrets — Gemini: ${gText} · HuggingFace: ${hText}`;
        }

        if (genKeyStatusText) {
            if (st.unlocked && st.hasGeminiKey) {
                genKeyStatusText.textContent = 'Local Encrypted Vault (Unlocked)';
            } else if (serverHealth.geminiConfigured) {
                genKeyStatusText.textContent = 'Server Secret (GEMINI_API_KEY)';
            } else if (st.exists) {
                genKeyStatusText.textContent = 'Local Vault Locked — Unlock to use';
            } else {
                genKeyStatusText.textContent = 'Configure Server Secret or Local Vault';
            }
        }

        if (btnOpenVault) {
            btnOpenVault.classList.toggle('active', Boolean(st.unlocked));
        }
        if (btnVaultUnlock) btnVaultUnlock.disabled = !st.exists || st.unlocked;
        if (btnVaultLock) btnVaultLock.disabled = !st.unlocked;
        if (btnVaultWipe) btnVaultWipe.disabled = !st.exists;
    }

    async function refreshHealth() {
        try {
            const resp = await fetch('/api/health');
            if (resp.ok) {
                serverHealth = await resp.json();
            }
        } catch { /* ignore */ }
        renderVaultUI();
    }

    function openVaultModal() {
        if (!vaultModal) return;
        if (vaultFeedback) vaultFeedback.classList.add('hidden');
        renderVaultUI();
        vaultModal.classList.remove('hidden');
    }

    if (btnOpenVault) btnOpenVault.addEventListener('click', openVaultModal);
    if (btnOpenVaultFromGen) {
        btnOpenVaultFromGen.addEventListener('click', (e) => {
            e.preventDefault();
            openVaultModal();
        });
    }
    if (btnCloseVault && vaultModal) {
        btnCloseVault.addEventListener('click', () => vaultModal.classList.add('hidden'));
    }
    if (vaultModal) {
        vaultModal.addEventListener('click', (e) => {
            if (e.target === vaultModal) vaultModal.classList.add('hidden');
        });
    }

    if (btnVaultSave) {
        btnVaultSave.addEventListener('click', async () => {
            const vault = window.TesselForgeVault;
            if (!vault) return;
            const passphrase = inputVaultPassphrase ? inputVaultPassphrase.value : '';
            const geminiApiKey = inputVaultGeminiKey ? inputVaultGeminiKey.value.trim() : '';
            const huggingFaceToken = inputVaultHfToken ? inputVaultHfToken.value.trim() : '';

            if (!passphrase || passphrase.length < 4) {
                setVaultFeedback('Enter a local passphrase (at least 4 characters) to encrypt your keys.', true);
                return;
            }
            if (!geminiApiKey && !huggingFaceToken) {
                setVaultFeedback('Enter at least one key (Gemini API Key or HuggingFace Token) to encrypt locally.', true);
                return;
            }

            try {
                await vault.saveKeys(passphrase, { geminiApiKey, huggingFaceToken });
                // Immediately clear sensitive inputs from DOM
                if (inputVaultPassphrase) inputVaultPassphrase.value = '';
                if (inputVaultGeminiKey) inputVaultGeminiKey.value = '';
                if (inputVaultHfToken) inputVaultHfToken.value = '';
                setVaultFeedback('Keys encrypted locally with AES-256-GCM and unlocked for this session.', false);
                renderVaultUI();
            } catch (err) {
                setVaultFeedback(err instanceof Error ? err.message : String(err), true);
            }
        });
    }

    if (btnVaultUnlock) {
        btnVaultUnlock.addEventListener('click', async () => {
            const vault = window.TesselForgeVault;
            if (!vault) return;
            const passphrase = inputVaultPassphrase ? inputVaultPassphrase.value : '';
            try {
                await vault.unlock(passphrase);
                if (inputVaultPassphrase) inputVaultPassphrase.value = '';
                setVaultFeedback('Local encrypted vault unlocked in memory for this session.', false);
                renderVaultUI();
            } catch (err) {
                setVaultFeedback(err instanceof Error ? err.message : String(err), true);
            }
        });
    }

    if (btnVaultLock) {
        btnVaultLock.addEventListener('click', () => {
            if (window.TesselForgeVault) window.TesselForgeVault.lock();
            if (inputVaultPassphrase) inputVaultPassphrase.value = '';
            setVaultFeedback('Vault locked. Decrypted keys cleared from memory.', false);
            renderVaultUI();
        });
    }

    if (btnVaultWipe) {
        btnVaultWipe.addEventListener('click', () => {
            if (window.TesselForgeVault) window.TesselForgeVault.wipe();
            if (inputVaultPassphrase) inputVaultPassphrase.value = '';
            if (inputVaultGeminiKey) inputVaultGeminiKey.value = '';
            if (inputVaultHfToken) inputVaultHfToken.value = '';
            setVaultFeedback('Local encrypted vault permanently deleted from browser storage.', false);
            renderVaultUI();
        });
    }

    if (window.TesselForgeVault && typeof window.TesselForgeVault.onChange === 'function') {
        window.TesselForgeVault.onChange(renderVaultUI);
    }

    refreshHealth();
    refreshProjects();
});
