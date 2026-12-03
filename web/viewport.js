/**
 * media/viewport/viewport.js
 * Three.js WebGL 3D Viewport Engine, OrbitControls, Procedural IBL, Live Inspector HUD, and Host-Webview Bridge.
 */

(function () {
    'use strict';

    // Acquire VS Code API
    let vscode = null;
    try {
        if (typeof acquireVsCodeApi === 'function') {
            vscode = acquireVsCodeApi();
        }
    } catch (e) {
        console.warn('[TesselForge] acquireVsCodeApi not available in standalone mode');
    }

    function postMessage(msg) {
        if (vscode && typeof vscode.postMessage === 'function') {
            vscode.postMessage(msg);
        } else {
            console.log('[Webview -> Host]', msg);
        }
    }

    function log(level, message) {
        postMessage({ type: 'log', level, message });
    }

    // Viewport State
    const state = {
        viewportMode: 'studio', // 'preview' | 'studio' | 'wireframe'
        wireframe: false,
        showGrid: true,
        showAxes: true,
        autoRotate: false,
        autoRotateSpeed: 2.0,
        currentModel: null,
        currentModelName: 'Default PBR Showcase',
        knownByteSize: 0,
        disposed: false
    };

    // In-memory registry of all generated & imported assets for this tab
    const assetLibrary = [];
    let activeAssetId = null;
    let currentlyEditingAssetId = null;

    // DOM Elements
    const canvas = document.getElementById('viewport-canvas');
    const container = document.getElementById('viewport-root');
    const hudCard = document.getElementById('inspector-hud');
    const hudBody = document.getElementById('inspector-content');
    const btnToggleHud = document.getElementById('btn-toggle-hud');
    const btnModePreview = document.getElementById('btn-mode-preview');
    const btnModeStudio = document.getElementById('btn-mode-studio');
    const btnModeWireframe = document.getElementById('btn-mode-wireframe');
    const btnWireframe = document.getElementById('btn-wireframe');
    const btnResetCamera = document.getElementById('btn-reset-camera');
    const btnGrid = document.getElementById('btn-grid');
    const btnAxes = document.getElementById('btn-axes');
    const btnAutoRotate = document.getElementById('btn-auto-rotate');
    const btnImportFile = document.getElementById('btn-import-file');
    const btnToggleShelf = document.getElementById('btn-toggle-shelf');
    const shelfCount = document.getElementById('shelf-count');
    const localFileInput = document.getElementById('local-file-input');
    const assetShelf = document.getElementById('asset-shelf');
    const btnCloseShelf = document.getElementById('btn-close-shelf');
    const shelfItemsList = document.getElementById('shelf-items-list');
    const codeEditorModal = document.getElementById('code-editor-modal');
    const editorModalTitle = document.getElementById('editor-modal-title');
    const btnCloseEditor = document.getElementById('btn-close-editor');
    const codeEditorTextarea = document.getElementById('code-editor-textarea');
    const editorErrorBadge = document.getElementById('editor-error-badge');
    const btnApplyCode = document.getElementById('btn-apply-code');
    const btnExport = document.getElementById('btn-export');
    const btnOpenGenerate = document.getElementById('btn-open-generate');
    const btnOpenSettings = document.getElementById('btn-open-settings');
    const settingsModal = document.getElementById('settings-modal');
    const btnCloseSettings = document.getElementById('btn-close-settings');
    const settingsRuntimeBadge = document.getElementById('settings-runtime-badge');
    const tabSettingsProviders = document.getElementById('tab-settings-providers');
    const tabSettingsOptimization = document.getElementById('tab-settings-optimization');
    const panelSettingsProviders = document.getElementById('panel-settings-providers');
    const panelSettingsOptimization = document.getElementById('panel-settings-optimization');
    const providersListEl = document.getElementById('providers-list');
    const providerFormHeading = document.getElementById('provider-form-heading');
    const providerTestStatus = document.getElementById('provider-test-status');
    const providerEditId = document.getElementById('provider-edit-id');
    const providerNameInput = document.getElementById('provider-name');
    const providerKindSelect = document.getElementById('provider-kind');
    const providerProtocolSelect = document.getElementById('provider-protocol');
    const providerModelInput = document.getElementById('provider-model');
    const providerBaseUrlInput = document.getElementById('provider-base-url');
    const providerApiKeyInput = document.getElementById('provider-api-key');
    const btnToggleProviderKey = document.getElementById('btn-toggle-provider-key');
    const providerIsLocalInput = document.getElementById('provider-is-local');
    const btnProviderCancel = document.getElementById('btn-provider-cancel');
    const btnProviderTest = document.getElementById('btn-provider-test');
    const btnProviderSave = document.getElementById('btn-provider-save');
    const inputAutoOptimize = document.getElementById('input-auto-optimize');
    const inputDracoCompression = document.getElementById('input-draco-compression');
    const selectTextureFormat = document.getElementById('select-texture-format');
    const inputMaxPayloadMb = document.getElementById('input-max-payload-mb');
    const btnClearSettings = document.getElementById('btn-clear-settings');
    const btnSaveSettings = document.getElementById('btn-save-settings');
    const selectProviderA = document.getElementById('select-provider-a');
    const btnManageApisA = document.getElementById('btn-manage-apis-a');
    const btnManageApisB = document.getElementById('btn-manage-apis-b');
    const generateModal = document.getElementById('generate-modal');
    const btnCloseModal = document.getElementById('btn-close-modal');
    const tabModeA = document.getElementById('tab-mode-a');
    const tabModeB = document.getElementById('tab-mode-b');
    const panelModeA = document.getElementById('panel-mode-a');
    const panelModeB = document.getElementById('panel-mode-b');
    const btnGenerateA = document.getElementById('btn-generate-a');
    const btnGenerateB = document.getElementById('btn-generate-b');
    const promptModeA = document.getElementById('prompt-mode-a');
    const promptModeB = document.getElementById('prompt-mode-b');
    const selectEndpointB = document.getElementById('select-endpoint-b');
    const loadingOverlay = document.getElementById('loading-overlay');
    const loadingText = document.getElementById('loading-message');
    const notificationBanner = document.getElementById('notification-banner');
    const notificationText = document.getElementById('notification-text');
    const btnDismissNotification = document.getElementById('btn-dismiss-notification');
    const submeshFloatingBadge = document.getElementById('submesh-floating-badge');
    const badgeMeshName = document.getElementById('badge-mesh-name');
    const badgeMeshType = document.getElementById('badge-mesh-type');
    const refineTargetPill = document.getElementById('refine-target-pill');
    const refineTargetName = document.getElementById('refine-target-name');
    const btnClearTarget = document.getElementById('btn-clear-target');

    // Side Drawer Elements
    const sideDrawer = document.getElementById('side-drawer');
    const btnToggleDrawer = document.getElementById('btn-toggle-drawer');
    const drawerResizeHandle = document.getElementById('drawer-resize-handle');
    const sceneTree = document.getElementById('scene-tree');
    const btnSceneRefresh = document.getElementById('btn-scene-refresh');
    const drawerTabScene = document.getElementById('drawer-tab-scene');
    const drawerTabMaterial = document.getElementById('drawer-tab-material');
    const drawerTabLibrary = document.getElementById('drawer-tab-library');
    const drawerPanelScene = document.getElementById('drawer-panel-scene');
    const drawerPanelMaterial = document.getElementById('drawer-panel-material');
    const drawerPanelLibrary = document.getElementById('drawer-panel-library');

    // HUD Metric Elements
    const elModelName = document.getElementById('metric-model-name');
    const elTriangles = document.getElementById('metric-triangles');
    const elVertices = document.getElementById('metric-vertices');
    const elMeshes = document.getElementById('metric-meshes');
    const elMaterials = document.getElementById('metric-materials');
    const elTextures = document.getElementById('metric-textures');
    const elDimensions = document.getElementById('metric-dimensions');
    const elDrawcalls = document.getElementById('metric-drawcalls');
    const elFilesize = document.getElementById('metric-filesize');
    const elMemory = document.getElementById('metric-memory');

    // Standalone Three.js Compatibility Engine Setup
    let THREE = (typeof window !== 'undefined' && window.THREE) || (typeof globalThis !== 'undefined' && globalThis.THREE) || null;
    let renderer, scene, camera, controls, transformControls = null, selectedMesh = null, selectionBox = null, pointerDownPos = { x: 0, y: 0 }, lastClickTime = 0, lastClickedObject = null, gridHelper, axesHelper, rootModelGroup;
    let keyLight, fillLight, hemiLight, dirLight;
    let pulsedMesh = null, pulseRestoreTimer = null, originalEmissive = null, originalEmissiveIntensity = null;
    let isGridSnapping = false, physicsSimRunning = false;
    let isRenderScheduled = false, isOrbiting = false, isTransformDragging = false;
    const physicsVelocities = new Map();
    const physicsInitialStates = new Map();

    /**
     * GPU Buffer & Geometry Cache for Rapid Primitive Spawning
     */
    const geometryPool = new Map();
    function getPooledPrimitiveGeometry(type) {
        if (!THREE) return null;
        const key = (type || 'box').toLowerCase();
        if (geometryPool.has(key)) {
            return geometryPool.get(key);
        }
        let geom = null;
        switch (key) {
            case 'box': geom = new THREE.BoxGeometry(1, 1, 1); break;
            case 'sphere': geom = new THREE.SphereGeometry(0.5, 32, 24); break;
            case 'cylinder': geom = new THREE.CylinderGeometry(0.5, 0.5, 1, 32); break;
            case 'cone': geom = new THREE.ConeGeometry(0.5, 1, 32); break;
            case 'torus': geom = new THREE.TorusGeometry(0.5, 0.18, 16, 32); break;
            case 'plane': geom = new THREE.PlaneGeometry(4, 4); break;
            default: geom = new THREE.BoxGeometry(1, 1, 1); break;
        }
        geometryPool.set(key, geom);
        return geom;
    }

    /**
     * Undo / Redo History Stack Engine (30-State Capacity)
     */
    class HistoryManager {
        constructor(maxStates = 30) {
            this.maxStates = maxStates;
            this.undoStack = [];
            this.redoStack = [];
            this.isRestoring = false;
        }

        pushState(code) {
            if (this.isRestoring) return;
            if (!code || typeof code !== 'string') return;

            if (this.undoStack.length > 0) {
                const last = this.undoStack[this.undoStack.length - 1];
                if (last === code) return;
            }

            this.undoStack.push(code);
            if (this.undoStack.length > this.maxStates) {
                this.undoStack.shift();
            }
            this.redoStack = [];
            this.updateUI();
        }

        undo() {
            if (this.undoStack.length <= 1) return null;
            const current = this.undoStack.pop();
            this.redoStack.push(current);
            const previous = this.undoStack[this.undoStack.length - 1];
            this.updateUI();
            return previous;
        }

        redo() {
            if (this.redoStack.length === 0) return null;
            const next = this.redoStack.pop();
            this.undoStack.push(next);
            this.updateUI();
            return next;
        }

        canUndo() {
            return this.undoStack.length > 1;
        }

        canRedo() {
            return this.redoStack.length > 0;
        }

        updateUI() {
            const btnUndo = document.getElementById('btn-history-undo');
            const btnRedo = document.getElementById('btn-history-redo');
            const btnDrawerUndo = document.getElementById('btn-drawer-undo');
            const btnDrawerRedo = document.getElementById('btn-drawer-redo');

            const canU = this.canUndo();
            const canR = this.canRedo();

            if (btnUndo) btnUndo.disabled = !canU;
            if (btnRedo) btnRedo.disabled = !canR;
            if (btnDrawerUndo) btnDrawerUndo.disabled = !canU;
            if (btnDrawerRedo) btnDrawerRedo.disabled = !canR;
        }
    }

    const historyManager = new HistoryManager(30);

    function performUndo() {
        const code = historyManager.undo();
        if (code) {
            applyHistoryCode(code);
            showNotification('Undo', 'info');
        }
    }

    function performRedo() {
        const code = historyManager.redo();
        if (code) {
            applyHistoryCode(code);
            showNotification('Redo', 'info');
        }
    }

    function applyHistoryCode(code) {
        historyManager.isRestoring = true;
        try {
            evalProceduralCode(code, state.currentModelName || 'Procedural Asset');
            if (codeEditorTextarea) {
                codeEditorTextarea.value = code;
            }
            if (state.activeAsset) {
                state.activeAsset.code = code;
            }
            requestRender();
        } finally {
            historyManager.isRestoring = false;
        }
    }

    /**
     * NaN Coordinate & Non-Finite Transform Shielding
     */
    function sanitizeObjectTransforms(obj) {
        if (!obj) return;
        if (obj.position) {
            if (!Number.isFinite(obj.position.x)) obj.position.x = 0;
            if (!Number.isFinite(obj.position.y)) obj.position.y = 0;
            if (!Number.isFinite(obj.position.z)) obj.position.z = 0;
        }
        if (obj.rotation) {
            if (!Number.isFinite(obj.rotation.x)) obj.rotation.x = 0;
            if (!Number.isFinite(obj.rotation.y)) obj.rotation.y = 0;
            if (!Number.isFinite(obj.rotation.z)) obj.rotation.z = 0;
        }
        if (obj.scale) {
            if (!Number.isFinite(obj.scale.x) || obj.scale.x <= 0) obj.scale.x = 1;
            if (!Number.isFinite(obj.scale.y) || obj.scale.y <= 0) obj.scale.y = 1;
            if (!Number.isFinite(obj.scale.z) || obj.scale.z <= 0) obj.scale.z = 1;
        }
    }

    /**
     * X-Ray Gizmo Visibility & Unoccluded Depth Peeling
     */
    function enableGizmoXRay(tc) {
        if (!tc) return;
        tc.size = 1.25;
        const obj3d = (typeof tc.getHelper === 'function') ? tc.getHelper() : (tc._root || tc._gizmo || tc);
        if (obj3d && typeof obj3d.traverse === 'function') {
            obj3d.traverse((child) => {
                if (child.material) {
                    const mats = Array.isArray(child.material) ? child.material : [child.material];
                    mats.forEach(m => {
                        m.depthTest = false;
                        m.depthWrite = false;
                        m.transparent = true;
                    });
                }
                child.renderOrder = 9999;
            });
        }
    }

    /**
     * Safely updates TransformControls gizmo matrix
     */
    function updateTransformGizmoMatrix() {
        if (!transformControls) return;
        if (typeof transformControls.updateMatrixWorld === 'function') {
            try { transformControls.updateMatrixWorld(); } catch (_) {}
        }
        const helper = (typeof transformControls.getHelper === 'function') ? transformControls.getHelper() : (transformControls._root || transformControls);
        if (helper && typeof helper.updateMatrixWorld === 'function') {
            try { helper.updateMatrixWorld(); } catch (_) {}
        }
    }

    /**
     * Creates an expansive, unending multi-tier ground grid spanning 1600m across the horizon
     */
    function createUnendingGroundGrid() {
        if (!THREE) return null;
        const gridGroup = new THREE.Group();
        gridGroup.name = 'unending_ground_grid';

        // 1. Fine High-Density Precision Grid (20m, 0.5m subdivisions)
        const fineGrid = new THREE.GridHelper(20, 40, 0x38bdf8, 0x334155);
        if (fineGrid.material) {
            fineGrid.material.transparent = true;
            fineGrid.material.opacity = 0.85;
            fineGrid.material.depthWrite = false;
        }
        fineGrid.position.y = 0;
        gridGroup.add(fineGrid);

        // 2. Medium Sector Grid (100m, 1m subdivisions)
        const medGrid = new THREE.GridHelper(100, 100, 0x38bdf8, 0x242a38);
        if (medGrid.material) {
            medGrid.material.transparent = true;
            medGrid.material.opacity = 0.55;
            medGrid.material.depthWrite = false;
        }
        medGrid.position.y = -0.0005;
        gridGroup.add(medGrid);

        // 3. Vast Macro Horizon Grid (600m, 10m major grid lines reaching the horizon)
        const macroGrid = new THREE.GridHelper(600, 60, 0x38bdf8, 0x181c26);
        if (macroGrid.material) {
            macroGrid.material.transparent = true;
            macroGrid.material.opacity = 0.35;
            macroGrid.material.depthWrite = false;
        }
        macroGrid.position.y = -0.001;
        gridGroup.add(macroGrid);

        // 4. Far Cosmic Infinity Grid (1600m, 20m ultra-wide grid lines)
        const infinityGrid = new THREE.GridHelper(1600, 80, 0x0284c7, 0x0f172a);
        if (infinityGrid.material) {
            infinityGrid.material.transparent = true;
            infinityGrid.material.opacity = 0.18;
            infinityGrid.material.depthWrite = false;
        }
        infinityGrid.position.y = -0.0015;
        gridGroup.add(infinityGrid);

        return gridGroup;
    }

    /**
     * Ultra-Responsive Real-Time Render Engine (Instantaneous 60fps Loop)
     */
    function requestRender() {
        if (!isRenderScheduled) {
            isRenderScheduled = true;
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(renderFrame);
            } else if (typeof renderFrame === 'function') {
                renderFrame();
            }
        }
    }

    function shouldRenderContinuously() {
        return true;
    }

    function renderFrame() {
        isRenderScheduled = false;
        if (state.disposed) return;

        if (physicsSimRunning) {
            tickPhysicsSimulation();
        }

        if (controls) {
            controls.update();
        }

        if (selectionBox && selectionBox.visible) {
            selectionBox.update();
        }

        updateFloatingBadge();

        if (renderer && scene && camera) {
            renderer.render(scene, camera);
        }

        if (shouldRenderContinuously() && typeof requestAnimationFrame === 'function') {
            requestRender();
        }
    }

    /**
     * Initializes the Three.js 3D WebGL Viewport
     */
    function initViewport() {
        if (!canvas) return;

        if (!THREE) {
            THREE = (typeof window !== 'undefined' && window.THREE) || (typeof globalThis !== 'undefined' && globalThis.THREE) || null;
        }

        const width = container.clientWidth || window.innerWidth;
        const height = container.clientHeight || window.innerHeight;

        // If THREE.js is loaded from bundle or global
        if (THREE) {
            // 1. Dark Studio Background & Neutral Renderer
            renderer = new THREE.WebGLRenderer({
                canvas,
                antialias: true,
                powerPreference: 'high-performance',
                preserveDrawingBuffer: true
            });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.setSize(width, height, false);
            renderer.setClearColor(0x14151a, 1);
            renderer.outputColorSpace = THREE.SRGBColorSpace || 'srgb';
            renderer.toneMapping = THREE.ACESFilmicToneMapping || 4;
            renderer.toneMappingExposure = 1.0;
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFSoftShadowMap || 2;

            // Scene
            scene = new THREE.Scene();
            scene.background = new THREE.Color(0x14151a); // Dark sleek studio background

            // Camera
            camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 1000);
            camera.position.set(3, 2.5, 4);

            // OrbitControls
            if (THREE.OrbitControls) {
                controls = new THREE.OrbitControls(camera, renderer.domElement);
                controls.enableDamping = true;
                controls.dampingFactor = 0.05;
                controls.screenSpacePanning = true;
                controls.minDistance = 0.1;
                controls.maxDistance = 800;
                controls.target.set(0, 0, 0);

                controls.addEventListener('change', () => requestRender());
                controls.addEventListener('start', () => { isOrbiting = true; requestRender(); });
                controls.addEventListener('end', () => { isOrbiting = false; requestRender(); });
            }

            // TransformControls for Sub-mesh Manipulation (X-Ray Gizmo + Ghosting Transparency)
            if (THREE.TransformControls) {
                transformControls = new THREE.TransformControls(camera, renderer.domElement);
                transformControls.size = 1.25;
                if (typeof transformControls.setTranslationSnap === 'function') {
                    transformControls.setTranslationSnap(0.25);
                }
                if (typeof transformControls.setRotationSnap === 'function' && THREE.MathUtils) {
                    transformControls.setRotationSnap(THREE.MathUtils.degToRad(15));
                }
                if (typeof transformControls.setScaleSnap === 'function') {
                    transformControls.setScaleSnap(0.25);
                }

                enableGizmoXRay(transformControls);

                transformControls.addEventListener('dragging-changed', (event) => {
                    isTransformDragging = !!event.value;
                    if (controls) {
                        controls.enabled = !event.value;
                    }
                    if (event.value) {
                        // Drag Start: Dynamic Transform Ghosting (transparency on drag)
                        if (selectedMesh && selectedMesh.material) {
                            const mats = Array.isArray(selectedMesh.material) ? selectedMesh.material : [selectedMesh.material];
                            selectedMesh.userData._dragOriginalMats = mats.map(m => ({
                                opacity: m.opacity !== undefined ? m.opacity : 1.0,
                                transparent: m.transparent !== undefined ? m.transparent : false,
                                depthWrite: m.depthWrite !== undefined ? m.depthWrite : true
                            }));
                            mats.forEach(m => {
                                m.transparent = true;
                                m.opacity = 0.45;
                                m.needsUpdate = true;
                            });
                        }
                    } else {
                        // Drag Release: Restore original material opacity & commit AST code
                        if (selectedMesh && selectedMesh.material && selectedMesh.userData._dragOriginalMats) {
                            const mats = Array.isArray(selectedMesh.material) ? selectedMesh.material : [selectedMesh.material];
                            mats.forEach((m, idx) => {
                                const orig = selectedMesh.userData._dragOriginalMats[idx];
                                if (orig) {
                                    m.opacity = orig.opacity;
                                    m.transparent = orig.transparent;
                                    m.depthWrite = orig.depthWrite;
                                    m.needsUpdate = true;
                                }
                            });
                            delete selectedMesh.userData._dragOriginalMats;
                        }
                        if (selectedMesh) {
                            sanitizeObjectTransforms(selectedMesh);
                            selectedMesh.updateMatrixWorld(true);
                        }
                        if (selectionBox && selectionBox.visible) {
                            selectionBox.update();
                        }
                        updateSelectedMeshHud();
                        syncSceneHierarchyToCode({ immediateHistory: true });
                    }
                    requestRender();
                });
                transformControls.addEventListener('change', () => {
                    if (selectedMesh) {
                        sanitizeObjectTransforms(selectedMesh);
                    }
                    updateSelectedMeshHud();
                    if (selectionBox && selectionBox.visible) {
                        selectionBox.update();
                    }
                    requestRender();
                });
                const helperObj = (typeof transformControls.getHelper === 'function') ? transformControls.getHelper() : transformControls;
                scene.add(helperObj);
            }

            // Helpers (Expansive Infinite Multi-Tier Ground Grid)
            gridHelper = createUnendingGroundGrid();
            if (gridHelper) {
                scene.add(gridHelper);
            }

            axesHelper = new THREE.AxesHelper(1.5);
            scene.add(axesHelper);

            // 2 & 3. Studio Lighting (IBL + Balanced Studio Lights)
            setupLighting();

            // Root container for user models
            rootModelGroup = new THREE.Group();
            rootModelGroup.name = 'user_model_root';
            scene.add(rootModelGroup);

            // Default Solid PBR Showcase (Wireframe OFF by default)
            loadDefaultShowcase();

            // Animation Loop
            animate();
        } else {
            // Standalone Canvas Fallback Renderer for environments without global THREE
            initFallbackCanvasRenderer();
        }

        // Resize Handling with ResizeObserver & Window Resize
        window.addEventListener('resize', resizeViewport);
        if (window.ResizeObserver && container) {
            const resizeObserver = new ResizeObserver(resizeViewport);
            resizeObserver.observe(container);
        }

        setupUIEvents();
        postMessage({ type: 'webviewReady' });
        postMessage({ type: 'ready' });
        postMessage({ type: 'requestSettings' });
        log('info', 'TesselForge 3D Viewport initialized successfully.');
    }

    /**
     * Lighting Setup (IBL Reflections + Balanced Key, Fill, Back, and Ambient Lights)
     */
    function setupLighting() {
        if (!THREE || !scene) return;

        // 2. IBL Reflection Environment (Lighting ONLY, not background)
        if (THREE.RoomEnvironment && THREE.PMREMGenerator && renderer) {
            try {
                const pmremGenerator = new THREE.PMREMGenerator(renderer);
                pmremGenerator.compileEquirectangularShader();
                const roomEnv = new THREE.RoomEnvironment();
                scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
                roomEnv.dispose();
                pmremGenerator.dispose();
            } catch (e) {
                console.warn('[TesselForge] RoomEnvironment setup skipped:', e);
            }
        }

        // Ambient & Hemisphere Base Light
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        scene.add(ambientLight);

        const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444455, 0.5);
        hemiLight.position.set(0, 20, 0);
        scene.add(hemiLight);

        // 3. Balanced Key & Fill Lights
        keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
        keyLight.position.set(5, 12, 7);
        keyLight.castShadow = true;
        if (keyLight.shadow && keyLight.shadow.mapSize) {
            keyLight.shadow.mapSize.width = 1024;
            keyLight.shadow.mapSize.height = 1024;
            keyLight.shadow.bias = -0.0001;
        }
        scene.add(keyLight);

        fillLight = new THREE.DirectionalLight(0x90b0ff, 0.4);
        fillLight.position.set(-5, 3, -5);
        scene.add(fillLight);

        const backLight = new THREE.DirectionalLight(0x7aa2f7, 0.6);
        backLight.position.set(-5, 5, -5);
        scene.add(backLight);
    }

    /**
     * Safe Camera Reset (Prevents NaN/Division by zero)
     */
    function safeResetCamera() {
        if (camera) {
            camera.position.set(3, 2.5, 4);
            camera.lookAt(0, 0, 0);
        }
        if (controls) {
            controls.target.set(0, 0, 0);
            controls.update();
        }
    }

    /**
     * Creates and attaches the default aesthetic PBR Showcase model (solid surfaces)
     */
    function loadDefaultShowcase() {
        if (!THREE || !rootModelGroup) return;

        clearCurrentModel();

        const showcaseGroup = new THREE.Group();
        showcaseGroup.name = 'default_pbr_showcase';

        // Pedestal Cylinder (Solid PBR)
        const cylGeom = new THREE.CylinderGeometry(0.9, 1.0, 0.12, 32);
        const cylMat = new THREE.MeshStandardMaterial({
            color: 0x27272a,
            roughness: 0.8,
            metalness: 0.2,
            wireframe: false
        });
        const pedestalMesh = new THREE.Mesh(cylGeom, cylMat);
        pedestalMesh.position.y = 0.06;
        pedestalMesh.receiveShadow = true;
        showcaseGroup.add(pedestalMesh);

        // Metallic PBR Sphere (Solid Smooth Volume)
        const sphereGeom = new THREE.SphereGeometry(0.5, 48, 32);
        const sphereMat = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            roughness: 0.2,
            metalness: 0.85,
            wireframe: false
        });
        const sphereMesh = new THREE.Mesh(sphereGeom, sphereMat);
        sphereMesh.position.y = 0.65;
        sphereMesh.castShadow = true;
        sphereMesh.receiveShadow = true;
        showcaseGroup.add(sphereMesh);

        rootModelGroup.add(showcaseGroup);
        state.currentModel = showcaseGroup;
        state.currentModelName = 'Default PBR Showcase';
        state.knownByteSize = 32768; // 32 KB

        const defaultId = 'showcase_default';
        activeAssetId = defaultId;
        assetLibrary.push({
            id: defaultId,
            name: 'Default PBR Showcase',
            type: 'procedural',
            code: `function createModel(THREE) {\n    const group = new THREE.Group();\n    const cylGeom = new THREE.CylinderGeometry(0.9, 1.0, 0.12, 32);\n    const cylMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.8, metalness: 0.2 });\n    const pedestal = new THREE.Mesh(cylGeom, cylMat);\n    pedestal.position.y = 0.06;\n    pedestal.receiveShadow = true;\n    group.add(pedestal);\n    const sphereGeom = new THREE.SphereGeometry(0.5, 48, 32);\n    const sphereMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.85 });\n    const sphere = new THREE.Mesh(sphereGeom, sphereMat);\n    sphere.position.y = 0.65;\n    sphere.castShadow = true;\n    sphere.receiveShadow = true;\n    group.add(sphere);\n    return group;\n}`,
            status: 'ready',
            error: null,
            timestamp: new Date().toLocaleTimeString(),
            modelGroup: showcaseGroup
        });

        // 1. Pre-built Realistic Procedural Terrain
        
        // Photorealistic World: River, Bridge, Two Lands & Trees
        const photorealisticWorldCode = "function createModel(THREE) {\n    const root = new THREE.Group();\n    root.name = \"photorealistic_world_river_sanctuary\";\n\n    // ==========================================\n    // 1. PBR MASTER MATERIALS (Photorealistic Subtle Roughness)\n    // ==========================================\n    const grassMaterial = new THREE.MeshStandardMaterial({\n        color: 0x3b6e22,\n        roughness: 0.88,\n        metalness: 0.04,\n        flatShading: true\n    });\n\n    const soilCliffMaterial = new THREE.MeshStandardMaterial({\n        color: 0x4a3728,\n        roughness: 0.94,\n        metalness: 0.06,\n        flatShading: true\n    });\n\n    const riverbedMaterial = new THREE.MeshStandardMaterial({\n        color: 0x222421,\n        roughness: 0.92,\n        metalness: 0.12\n    });\n\n    const riverWaterMaterial = new THREE.MeshPhysicalMaterial({\n        color: 0x0f6f8a,\n        transmission: 0.82,\n        opacity: 0.92,\n        transparent: true,\n        roughness: 0.06,\n        metalness: 0.08,\n        ior: 1.333,\n        reflectivity: 0.9\n    });\n\n    const weatheredStoneMaterial = new THREE.MeshStandardMaterial({\n        color: 0x585754,\n        roughness: 0.86,\n        metalness: 0.14,\n        flatShading: true\n    });\n\n    const mossStoneMaterial = new THREE.MeshStandardMaterial({\n        color: 0x3d4733,\n        roughness: 0.90,\n        metalness: 0.08,\n        flatShading: true\n    });\n\n    const timberDarkMaterial = new THREE.MeshStandardMaterial({\n        color: 0x422a18,\n        roughness: 0.78,\n        metalness: 0.05\n    });\n\n    const timberPlankMaterial = new THREE.MeshStandardMaterial({\n        color: 0x5a3d24,\n        roughness: 0.72,\n        metalness: 0.04\n    });\n\n    const oakFoliageMaterial = new THREE.MeshStandardMaterial({\n        color: 0x2e5c1e,\n        roughness: 0.84,\n        metalness: 0.02,\n        flatShading: true\n    });\n\n    const pineFoliageMaterial = new THREE.MeshStandardMaterial({\n        color: 0x183c28,\n        roughness: 0.80,\n        metalness: 0.03,\n        flatShading: true\n    });\n\n    const birchFoliageMaterial = new THREE.MeshStandardMaterial({\n        color: 0x4d7c2a,\n        roughness: 0.82,\n        metalness: 0.02,\n        flatShading: true\n    });\n\n    const birchBarkMaterial = new THREE.MeshStandardMaterial({\n        color: 0xd6d1c4,\n        roughness: 0.82,\n        metalness: 0.08\n    });\n\n    const ironLanternMaterial = new THREE.MeshStandardMaterial({\n        color: 0x1f2124,\n        roughness: 0.35,\n        metalness: 0.85\n    });\n\n    const lanternGlowMaterial = new THREE.MeshStandardMaterial({\n        color: 0xffb03a,\n        emissive: 0xff8c00,\n        emissiveIntensity: 2.2,\n        roughness: 0.15,\n        metalness: 0.1\n    });\n\n    // ==========================================\n    // 2. BASE & RIVERBED BASIN\n    // ==========================================\n    const basinGeometry = new THREE.BoxGeometry(14.0, 0.4, 10.0);\n    const riverbedMesh = new THREE.Mesh(basinGeometry, riverbedMaterial);\n    riverbedMesh.name = \"riverbed_basin_foundation\";\n    riverbedMesh.position.set(0, 0.2, 0);\n    riverbedMesh.receiveShadow = true;\n    root.add(riverbedMesh);\n\n    // ==========================================\n    // 3. WEST LANDMASS (Left Island / Undulating Grassy Ridge)\n    // ==========================================\n    const westLandGroup = new THREE.Group();\n    westLandGroup.name = \"west_landmass_ridge\";\n\n    // West Cliff Base\n    const westBaseGeom = new THREE.BoxGeometry(5.2, 0.9, 9.4);\n    const westBaseMesh = new THREE.Mesh(westBaseGeom, soilCliffMaterial);\n    westBaseMesh.name = \"west_cliff_substructure\";\n    westBaseMesh.position.set(-4.3, 0.65, 0);\n    westBaseMesh.receiveShadow = true;\n    westBaseMesh.castShadow = true;\n    westLandGroup.add(westBaseMesh);\n\n    // West Topography Grassy Plane\n    const westGridSegsX = 14;\n    const westGridSegsZ = 18;\n    const westTerrainGeom = new THREE.PlaneGeometry(5.2, 9.4, westGridSegsX, westGridSegsZ);\n    westTerrainGeom.rotateX(-Math.PI / 2);\n    const westPos = westTerrainGeom.attributes.position;\n\n    for (let i = 0; i < westPos.count; i++) {\n        const x = westPos.getX(i);\n        const z = westPos.getZ(i);\n        // Organic knolls and cliff drop towards river (x ~ 2.6 is river edge)\n        const distToRiver = (2.6 - x) / 5.2; // 0 at river edge, 1 at far west\n        const knoll = Math.sin(x * 1.8 + 0.5) * Math.cos(z * 1.2) * 0.42 + Math.sin(z * 2.5) * 0.18;\n        const elevation = 1.1 + (distToRiver * 0.75) + knoll;\n        westPos.setY(i, elevation);\n    }\n    westTerrainGeom.computeVertexNormals();\n\n    const westGrassyMesh = new THREE.Mesh(westTerrainGeom, grassMaterial);\n    westGrassyMesh.name = \"west_grassy_meadow_surface\";\n    westGrassyMesh.position.set(-4.3, 0, 0);\n    westGrassyMesh.receiveShadow = true;\n    westGrassyMesh.castShadow = true;\n    westLandGroup.add(westGrassyMesh);\n\n    root.add(westLandGroup);\n\n    // ==========================================\n    // 4. EAST LANDMASS (Right Island / Forest Bluff)\n    // ==========================================\n    const eastLandGroup = new THREE.Group();\n    eastLandGroup.name = \"east_landmass_bluff\";\n\n    // East Cliff Base\n    const eastBaseGeom = new THREE.BoxGeometry(5.2, 0.9, 9.4);\n    const eastBaseMesh = new THREE.Mesh(eastBaseGeom, soilCliffMaterial);\n    eastBaseMesh.name = \"east_cliff_substructure\";\n    eastBaseMesh.position.set(4.3, 0.65, 0);\n    eastBaseMesh.receiveShadow = true;\n    eastBaseMesh.castShadow = true;\n    eastLandGroup.add(eastBaseMesh);\n\n    // East Topography Grassy Plane\n    const eastGridSegsX = 14;\n    const eastGridSegsZ = 18;\n    const eastTerrainGeom = new THREE.PlaneGeometry(5.2, 9.4, eastGridSegsX, eastGridSegsZ);\n    eastTerrainGeom.rotateX(-Math.PI / 2);\n    const eastPos = eastTerrainGeom.attributes.position;\n\n    for (let i = 0; i < eastPos.count; i++) {\n        const x = eastPos.getX(i);\n        const z = eastPos.getZ(i);\n        // Elevation rises towards the east\n        const distToRiver = (x + 2.6) / 5.2;\n        const hill = Math.cos(x * 1.5 - 0.2) * Math.sin(z * 1.4) * 0.48 + Math.cos(z * 2.8) * 0.15;\n        const elevation = 1.15 + (distToRiver * 0.85) + hill;\n        eastPos.setY(i, elevation);\n    }\n    eastTerrainGeom.computeVertexNormals();\n\n    const eastGrassyMesh = new THREE.Mesh(eastTerrainGeom, grassMaterial);\n    eastGrassyMesh.name = \"east_grassy_bluff_surface\";\n    eastGrassyMesh.position.set(4.3, 0, 0);\n    eastGrassyMesh.receiveShadow = true;\n    eastGrassyMesh.castShadow = true;\n    eastLandGroup.add(eastGrassyMesh);\n\n    root.add(eastLandGroup);\n\n    // ==========================================\n    // 5. PHOTOREALISTIC WATER SURFACE & RIVER DETAILS\n    // ==========================================\n    const waterGeom = new THREE.PlaneGeometry(3.6, 9.4, 16, 24);\n    waterGeom.rotateX(-Math.PI / 2);\n    const waterPos = waterGeom.attributes.position;\n    for (let i = 0; i < waterPos.count; i++) {\n        const x = waterPos.getX(i);\n        const z = waterPos.getZ(i);\n        const wave = Math.sin(z * 3.5 + x * 2.0) * 0.025 + Math.cos(x * 4.0 - z * 2.2) * 0.015;\n        waterPos.setY(i, 0.72 + wave);\n    }\n    waterGeom.computeVertexNormals();\n\n    const riverMesh = new THREE.Mesh(waterGeom, riverWaterMaterial);\n    riverMesh.name = \"river_sanctuary_water_surface\";\n    riverMesh.position.set(0, 0, 0);\n    riverMesh.receiveShadow = true;\n    root.add(riverMesh);\n\n    // Riverbed Stepping Boulders & Rocks\n    const boulderCoords = [\n        [-1.6, 0.75, -2.8, 0.45],\n        [-1.4, 0.72, 2.2, 0.38],\n        [1.5, 0.74, -1.8, 0.42],\n        [1.4, 0.73, 3.1, 0.35],\n        [-0.3, 0.68, -3.5, 0.28],\n        [0.4, 0.66, 3.8, 0.32],\n        [-1.7, 0.85, 0.2, 0.48],\n        [1.7, 0.82, -0.4, 0.52]\n    ];\n\n    const rocksGroup = new THREE.Group();\n    rocksGroup.name = \"riverbank_weathered_boulders\";\n    boulderCoords.forEach(([bx, by, bz, br], idx) => {\n        const bGeom = new THREE.DodecahedronGeometry(br, 1);\n        const bMat = (idx % 2 === 0) ? weatheredStoneMaterial : mossStoneMaterial;\n        const boulder = new THREE.Mesh(bGeom, bMat);\n        boulder.name = `river_boulder_${idx + 1}`;\n        boulder.position.set(bx, by, bz);\n        boulder.rotation.set(idx * 0.4, idx * 0.8, idx * 0.3);\n        boulder.scale.set(1.1, 0.75, 0.95);\n        boulder.castShadow = true;\n        boulder.receiveShadow = true;\n        rocksGroup.add(boulder);\n    });\n    root.add(rocksGroup);\n\n    // ==========================================\n    // 6. ARCHED STONE & TIMBER BRIDGE\n    // ==========================================\n    const bridgeGroup = new THREE.Group();\n    bridgeGroup.name = \"arched_stone_timber_bridge\";\n    bridgeGroup.position.set(0, 0, 0);\n\n    // Left & Right Stone Abutments\n    const leftAbutmentGeom = new THREE.BoxGeometry(0.8, 0.9, 1.6);\n    const leftAbutment = new THREE.Mesh(leftAbutmentGeom, weatheredStoneMaterial);\n    leftAbutment.name = \"bridge_abutment_west\";\n    leftAbutment.position.set(-1.85, 0.85, 0);\n    leftAbutment.castShadow = true;\n    leftAbutment.receiveShadow = true;\n    bridgeGroup.add(leftAbutment);\n\n    const rightAbutmentGeom = new THREE.BoxGeometry(0.8, 0.9, 1.6);\n    const rightAbutment = new THREE.Mesh(rightAbutmentGeom, weatheredStoneMaterial);\n    rightAbutment.name = \"bridge_abutment_east\";\n    rightAbutment.position.set(1.85, 0.85, 0);\n    rightAbutment.castShadow = true;\n    rightAbutment.receiveShadow = true;\n    bridgeGroup.add(rightAbutment);\n\n    // Arched Support Beams Underneath Deck\n    const archBeamGeom = new THREE.BoxGeometry(3.6, 0.12, 0.18);\n    const northBeam = new THREE.Mesh(archBeamGeom, timberDarkMaterial);\n    northBeam.name = \"bridge_structural_beam_north\";\n    northBeam.position.set(0, 1.15, 0.65);\n    northBeam.castShadow = true;\n    bridgeGroup.add(northBeam);\n\n    const southBeam = new THREE.Mesh(archBeamGeom, timberDarkMaterial);\n    southBeam.name = \"bridge_structural_beam_south\";\n    southBeam.position.set(0, 1.15, -0.65);\n    southBeam.castShadow = true;\n    bridgeGroup.add(southBeam);\n\n    // Individual Curved Wooden Planks\n    const numPlanks = 18;\n    const plankLength = 3.6;\n    const plankWidth = 0.18;\n    const plankDepth = 1.4;\n\n    for (let i = 0; i < numPlanks; i++) {\n        const t = (i / (numPlanks - 1)) * 2 - 1; // -1 to 1\n        const px = t * (plankLength * 0.48);\n        // Parabolic arch formula\n        const py = 1.38 - (t * t * 0.28);\n        const rotZ = -t * 0.15; // Planks tilt along arch\n\n        const pGeom = new THREE.BoxGeometry(plankWidth, 0.07, plankDepth);\n        const plank = new THREE.Mesh(pGeom, timberPlankMaterial);\n        plank.name = `bridge_plank_${i + 1}`;\n        plank.position.set(px, py, 0);\n        plank.rotation.z = rotZ;\n        plank.castShadow = true;\n        plank.receiveShadow = true;\n        bridgeGroup.add(plank);\n    }\n\n    // Bridge Handrail Posts & Rails\n    const postPositions = [\n        [-1.6, 0.62], [-0.8, 0.65], [0, 0.66], [0.8, 0.65], [1.6, 0.62],\n        [-1.6, -0.62], [-0.8, -0.65], [0, -0.66], [0.8, -0.65], [1.6, -0.62]\n    ];\n\n    postPositions.forEach(([posPx, posPz], idx) => {\n        const t = posPx / 1.7;\n        const baseY = 1.38 - (t * t * 0.28);\n        const postGeom = new THREE.CylinderGeometry(0.04, 0.05, 0.65, 8);\n        const post = new THREE.Mesh(postGeom, timberDarkMaterial);\n        post.name = `bridge_handrail_post_${idx + 1}`;\n        post.position.set(posPx, baseY + 0.32, posPz);\n        post.castShadow = true;\n        bridgeGroup.add(post);\n\n        // Lanterns on Entry Posts\n        if (idx === 0 || idx === 4) {\n            const lanternHousing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), ironLanternMaterial);\n            lanternHousing.name = `bridge_lantern_housing_${idx + 1}`;\n            lanternHousing.position.set(posPx, baseY + 0.74, posPz);\n            bridgeGroup.add(lanternHousing);\n\n            const lanternCore = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), lanternGlowMaterial);\n            lanternCore.name = `bridge_lantern_glow_${idx + 1}`;\n            lanternCore.position.set(posPx, baseY + 0.74, posPz);\n            bridgeGroup.add(lanternCore);\n        }\n    });\n\n    // Longitudinal Rails\n    const railGeom = new THREE.BoxGeometry(3.6, 0.06, 0.08);\n    const northRail = new THREE.Mesh(railGeom, timberDarkMaterial);\n    northRail.name = \"bridge_handrail_top_north\";\n    northRail.position.set(0, 1.76, 0.63);\n    northRail.castShadow = true;\n    bridgeGroup.add(northRail);\n\n    const southRail = new THREE.Mesh(railGeom, timberDarkMaterial);\n    southRail.name = \"bridge_handrail_top_south\";\n    southRail.position.set(0, 1.76, -0.63);\n    southRail.castShadow = true;\n    bridgeGroup.add(southRail);\n\n    root.add(bridgeGroup);\n\n    // ==========================================\n    // 7. REALISTIC PROCEDURAL TREES & FOLIAGE\n    // ==========================================\n    const treesGroup = new THREE.Group();\n    treesGroup.name = \"photorealistic_forest_trees\";\n\n    // Helper: Build an Ancient Broadleaf Oak\n    function createAncientOak(x, z, scale, namePrefix) {\n        const tree = new THREE.Group();\n        tree.name = `${namePrefix}_ancient_oak`;\n        tree.position.set(x, 1.45, z);\n        tree.scale.set(scale, scale, scale);\n\n        // Gnarled Trunk with base flare\n        const trunkGeom = new THREE.CylinderGeometry(0.22, 0.38, 1.6, 10);\n        const trunk = new THREE.Mesh(trunkGeom, timberDarkMaterial);\n        trunk.name = `${namePrefix}_oak_trunk`;\n        trunk.position.y = 0.8;\n        trunk.rotation.z = 0.06;\n        trunk.castShadow = true;\n        trunk.receiveShadow = true;\n        tree.add(trunk);\n\n        // Lateral Branches\n        const branchAngles = [0, Math.PI * 0.65, Math.PI * 1.3];\n        branchAngles.forEach((ang, bIdx) => {\n            const bGeom = new THREE.CylinderGeometry(0.08, 0.14, 0.9, 7);\n            const branch = new THREE.Mesh(bGeom, timberDarkMaterial);\n            branch.name = `${namePrefix}_oak_branch_${bIdx + 1}`;\n            branch.position.set(Math.cos(ang) * 0.3, 1.4, Math.sin(ang) * 0.3);\n            branch.rotation.set(Math.sin(ang) * 0.6, 0, Math.cos(ang) * 0.6);\n            branch.castShadow = true;\n            tree.add(branch);\n        });\n\n        // Volumetric Foliage Canopy (Multi-Cluster Organic Canopy)\n        const canopyClusters = [\n            [0, 2.2, 0, 0.95],\n            [-0.6, 1.9, 0.4, 0.72],\n            [0.6, 1.85, -0.4, 0.68],\n            [0.3, 2.0, 0.6, 0.65],\n            [-0.4, 2.35, -0.3, 0.75],\n            [0, 2.6, 0, 0.62]\n        ];\n\n        canopyClusters.forEach(([cx, cy, cz, cr], cIdx) => {\n            const leafGeom = new THREE.IcosahedronGeometry(cr, 1);\n            const leafMesh = new THREE.Mesh(leafGeom, oakFoliageMaterial);\n            leafMesh.name = `${namePrefix}_oak_canopy_cluster_${cIdx + 1}`;\n            leafMesh.position.set(cx, cy, cz);\n            leafMesh.rotation.set(cIdx * 0.7, cIdx * 1.1, cIdx * 0.4);\n            leafMesh.castShadow = true;\n            leafMesh.receiveShadow = true;\n            tree.add(leafMesh);\n        });\n\n        return tree;\n    }\n\n    // Helper: Build an Alpine Scots Pine Tree\n    function createAlpinePine(x, z, scale, namePrefix) {\n        const tree = new THREE.Group();\n        tree.name = `${namePrefix}_alpine_pine`;\n        tree.position.set(x, 1.5, z);\n        tree.scale.set(scale, scale, scale);\n\n        // Slender Tall Trunk\n        const trunkGeom = new THREE.CylinderGeometry(0.10, 0.18, 2.4, 8);\n        const trunk = new THREE.Mesh(trunkGeom, timberDarkMaterial);\n        trunk.name = `${namePrefix}_pine_trunk`;\n        trunk.position.y = 1.2;\n        trunk.castShadow = true;\n        trunk.receiveShadow = true;\n        tree.add(trunk);\n\n        // Tiered Conifer Foliage Layers\n        const tiers = [\n            { y: 1.3, r: 0.85, h: 0.8 },\n            { y: 1.8, r: 0.70, h: 0.75 },\n            { y: 2.3, r: 0.52, h: 0.65 },\n            { y: 2.75, r: 0.35, h: 0.55 },\n            { y: 3.15, r: 0.18, h: 0.45 }\n        ];\n\n        tiers.forEach((t, tIdx) => {\n            const coneGeom = new THREE.ConeGeometry(t.r, t.h, 7);\n            const cone = new THREE.Mesh(coneGeom, pineFoliageMaterial);\n            cone.name = `${namePrefix}_pine_tier_${tIdx + 1}`;\n            cone.position.y = t.y;\n            cone.rotation.y = tIdx * 0.5;\n            cone.castShadow = true;\n            cone.receiveShadow = true;\n            tree.add(cone);\n        });\n\n        return tree;\n    }\n\n    // Helper: Build a River Birch Tree\n    function createRiverBirch(x, z, scale, namePrefix) {\n        const tree = new THREE.Group();\n        tree.name = `${namePrefix}_river_birch`;\n        tree.position.set(x, 1.25, z);\n        tree.scale.set(scale, scale, scale);\n\n        // Leaning White Bark Trunk\n        const trunkGeom = new THREE.CylinderGeometry(0.09, 0.15, 1.8, 8);\n        const trunk = new THREE.Mesh(trunkGeom, birchBarkMaterial);\n        trunk.name = `${namePrefix}_birch_trunk`;\n        trunk.position.set(0.15, 0.9, 0);\n        trunk.rotation.z = -0.16; // Leans slightly towards the river\n        trunk.castShadow = true;\n        trunk.receiveShadow = true;\n        tree.add(trunk);\n\n        // Birch Soft Leaf Masses\n        const clusters = [\n            [0.35, 1.7, 0, 0.65],\n            [0.6, 2.1, 0.2, 0.55],\n            [0.1, 2.2, -0.3, 0.52],\n            [0.4, 2.55, 0, 0.45]\n        ];\n\n        clusters.forEach(([cx, cy, cz, cr], cIdx) => {\n            const leafMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 1), birchFoliageMaterial);\n            leafMesh.name = `${namePrefix}_birch_foliage_${cIdx + 1}`;\n            leafMesh.position.set(cx, cy, cz);\n            leafMesh.castShadow = true;\n            leafMesh.receiveShadow = true;\n            tree.add(leafMesh);\n        });\n\n        return tree;\n    }\n\n    // Plant trees on Left Landmass\n    treesGroup.add(createAncientOak(-4.6, -1.8, 1.15, \"tree_west_1\"));\n    treesGroup.add(createRiverBirch(-2.6, 2.2, 1.05, \"tree_west_2\"));\n    treesGroup.add(createAlpinePine(-5.2, 2.4, 0.95, \"tree_west_3\"));\n\n    // Plant trees on Right Landmass\n    treesGroup.add(createAlpinePine(4.8, -2.2, 1.25, \"tree_east_1\"));\n    treesGroup.add(createAlpinePine(5.4, -0.5, 1.05, \"tree_east_2\"));\n    treesGroup.add(createAncientOak(4.4, 2.0, 1.1, \"tree_east_3\"));\n    treesGroup.add(createRiverBirch(2.8, -2.6, 0.9, \"tree_east_4\"));\n\n    // Undergrowth Bushes\n    const bushPositions = [\n        [-3.2, 1.3, -0.8, 0.35],\n        [-2.4, 1.15, 0.9, 0.3],\n        [3.0, 1.2, 0.8, 0.38],\n        [3.6, 1.35, -1.2, 0.32]\n    ];\n    bushPositions.forEach(([bx, by, bz, br], bIdx) => {\n        const bushGeom = new THREE.DodecahedronGeometry(br, 1);\n        const bush = new THREE.Mesh(bushGeom, oakFoliageMaterial);\n        bush.name = `riverbank_wild_bush_${bIdx + 1}`;\n        bush.position.set(bx, by, bz);\n        bush.castShadow = true;\n        bush.receiveShadow = true;\n        treesGroup.add(bush);\n    });\n\n    root.add(treesGroup);\n\n    return root;\n}";

        const terrainCode = `function createModel(THREE) {
    const group = new THREE.Group();
    group.name = 'realistic_terrain_surface';

    const size = 6;
    const segments = 48;
    const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
    geometry.rotateX(-Math.PI / 2);

    const pos = geometry.attributes.position;
    const colors = [];
    const colorLow = new THREE.Color(0x2d4a22);
    const colorMid = new THREE.Color(0x6b705c);
    const colorHigh = new THREE.Color(0xdde5b6);

    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const y1 = Math.sin(x * 1.2) * Math.cos(z * 1.2) * 0.45;
        const y2 = Math.sin(x * 2.5 + 1.2) * Math.cos(z * 2.5) * 0.22;
        const y3 = Math.sin(x * 5.0) * Math.cos(z * 5.0) * 0.08;
        const distFromCenter = Math.sqrt(x * x + z * z);
        const falloff = Math.max(0, 1 - (distFromCenter / (size * 0.5)));
        const height = (y1 + y2 + y3 + 0.3) * falloff;
        pos.setY(i, height);

        const t = Math.min(Math.max((height + 0.1) / 0.8, 0), 1);
        const vertexColor = t < 0.5 ? colorLow.clone().lerp(colorMid, t * 2) : colorMid.clone().lerp(colorHigh, (t - 0.5) * 2);
        colors.push(vertexColor.r, vertexColor.g, vertexColor.b);
    }

    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        metalness: 0.1,
        flatShading: true
    });

    const terrainMesh = new THREE.Mesh(geometry, terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = true;
    group.add(terrainMesh);

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x4a4e51, roughness: 0.9, metalness: 0.15 });
    const rockPositions = [[-1.2, 0.4, -0.8], [0.8, 0.5, 0.5], [-0.5, 0.3, 1.2], [1.4, 0.3, -1.0]];
    rockPositions.forEach(([rx, ry, rz]) => {
        const rockGeom = new THREE.DodecahedronGeometry(0.2, 1);
        const rock = new THREE.Mesh(rockGeom, rockMat);
        rock.position.set(rx, ry, rz);
        rock.castShadow = true;
        group.add(rock);
    });

    return group;
}`;

        // 2. Pre-built Realistic Animated Water Surface
        const waterCode = `function createModel(THREE) {
    const group = new THREE.Group();
    group.name = 'realistic_water_surface';

    const basinGeom = new THREE.CylinderGeometry(2.2, 2.0, 0.4, 32);
    const basinMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.9, metalness: 0.1 });
    const basin = new THREE.Mesh(basinGeom, basinMat);
    basin.position.y = -0.2;
    basin.receiveShadow = true;
    group.add(basin);

    const waterGeom = new THREE.PlaneGeometry(3.8, 3.8, 48, 48);
    waterGeom.rotateX(-Math.PI / 2);
    const pos = waterGeom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const wave = Math.sin(x * 3.0) * 0.06 + Math.cos(z * 2.5) * 0.05 + Math.sin((x + z) * 4.0) * 0.03;
        pos.setY(i, wave);
    }
    waterGeom.computeVertexNormals();

    const waterMat = new THREE.MeshPhysicalMaterial({
        color: 0x0ea5e9,
        transmission: 0.75,
        opacity: 0.92,
        transparent: true,
        roughness: 0.12,
        metalness: 0.05,
        ior: 1.333,
        reflectivity: 0.9
    });

    const waterMesh = new THREE.Mesh(waterGeom, waterMat);
    waterMesh.position.y = 0.02;
    waterMesh.receiveShadow = true;
    group.add(waterMesh);

    const padMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 });
    const padCoords = [[-0.8, -0.6], [0.6, 0.8], [-0.3, 0.9]];
    padCoords.forEach(([px, pz]) => {
        const padGeom = new THREE.CylinderGeometry(0.22, 0.22, 0.01, 16);
        const pad = new THREE.Mesh(padGeom, padMat);
        pad.position.set(px, 0.08, pz);
        group.add(pad);
    });

    return group;
}`;

        // 3. Pre-built Realistic Pine Trees & Forest
        const pineTreeCode = `function createModel(THREE) {
    const group = new THREE.Group();
    group.name = 'realistic_pine_trees';

    const groundGeom = new THREE.CylinderGeometry(2.4, 2.5, 0.2, 32);
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x283618, roughness: 0.9 });
    const ground = new THREE.Mesh(groundGeom, groundMat);
    ground.position.y = -0.1;
    ground.receiveShadow = true;
    group.add(ground);

    function createPine(x, z, scale) {
        const tree = new THREE.Group();
        tree.position.set(x, 0, z);
        tree.scale.set(scale, scale, scale);

        const trunkGeom = new THREE.CylinderGeometry(0.08, 0.14, 0.9, 8);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x582f0e, roughness: 0.85 });
        const trunk = new THREE.Mesh(trunkGeom, trunkMat);
        trunk.position.y = 0.45;
        trunk.castShadow = true;
        tree.add(trunk);

        const needleMat = new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.7, flatShading: true });
        const tiers = [
            { y: 0.8, r: 0.65, h: 0.6 },
            { y: 1.2, r: 0.52, h: 0.55 },
            { y: 1.55, r: 0.38, h: 0.5 },
            { y: 1.85, r: 0.22, h: 0.45 }
        ];
        tiers.forEach(t => {
            const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), needleMat);
            cone.position.y = t.y;
            cone.castShadow = true;
            tree.add(cone);
        });
        return tree;
    }

    group.add(createPine(0, 0, 1.2));
    group.add(createPine(-1.0, -0.6, 0.85));
    group.add(createPine(0.9, -0.7, 0.95));
    group.add(createPine(-0.6, 0.8, 0.75));

    return group;
}`;

        // 4. Pre-built Ancient Stone Obelisk
        const obeliskCode = `function createModel(THREE) {
    const group = new THREE.Group();
    group.name = 'ancient_stone_obelisk';

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.75, metalness: 0.15 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.18, metalness: 0.92 });

    const plinth1 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, 1.6), stoneMat);
    plinth1.position.y = 0.075;
    plinth1.receiveShadow = true;
    group.add(plinth1);

    const plinth2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 1.2), stoneMat);
    plinth2.position.y = 0.25;
    plinth2.castShadow = true;
    group.add(plinth2);

    const shaftGeom = new THREE.CylinderGeometry(0.24, 0.42, 2.8, 4);
    shaftGeom.rotateY(Math.PI / 4);
    const shaft = new THREE.Mesh(shaftGeom, stoneMat);
    shaft.position.y = 1.75;
    shaft.castShadow = true;
    group.add(shaft);

    const pyrGeom = new THREE.ConeGeometry(0.34, 0.5, 4);
    pyrGeom.rotateY(Math.PI / 4);
    const pyramidion = new THREE.Mesh(pyrGeom, goldMat);
    pyramidion.position.y = 3.4;
    pyramidion.castShadow = true;
    group.add(pyramidion);

    return group;
}`;

        // 5. Pre-built Cyberpunk Energy Beacon
        const cyberpunkCode = `function createModel(THREE) {
    const group = new THREE.Group();
    group.name = 'cyberpunk_energy_core';

    const metalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.9 });
    const glowMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 2.5,
        roughness: 0.1,
        metalness: 0.8
    });

    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 16, 48), metalMat);
    ring1.position.y = 1.2;
    ring1.rotation.x = Math.PI / 3;
    group.add(ring1);

    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.05, 16, 48), glowMat);
    ring2.position.y = 1.2;
    ring2.rotation.y = Math.PI / 4;
    group.add(ring2);

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.35, 32, 32), glowMat);
    core.position.y = 1.2;
    group.add(core);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 0.5, 8), metalMat);
    base.position.y = 0.25;
    group.add(base);

    return group;
}`;

        // Instantiate preset model groups on demand
        function buildPresetGroup(codeStr) {
            try {
                const fn = new Function('THREE', `${codeStr}\nreturn createModel(THREE);`);
                return fn(THREE);
            } catch (e) {
                return null;
            }
        }

        
        assetLibrary.push({
            id: 'preset_world_river_bridge',
            name: 'River Bridge Sanctuary (Two Lands)',
            type: 'procedural',
            code: photorealisticWorldCode,
            status: 'ready',
            error: null,
            timestamp: 'World Preset',
            modelGroup: buildPresetGroup(photorealisticWorldCode)
        });
        assetLibrary.push({
            id: 'preset_terrain',
            name: '🏞️ Mountain Terrain & Surfaces',
            type: 'procedural',
            code: terrainCode,
            status: 'ready',
            error: null,
            timestamp: 'Preset',
            modelGroup: buildPresetGroup(terrainCode)
        });

        assetLibrary.push({
            id: 'preset_water',
            name: '🌊 Aquatic Water & Waves',
            type: 'procedural',
            code: waterCode,
            status: 'ready',
            error: null,
            timestamp: 'Preset',
            modelGroup: buildPresetGroup(waterCode)
        });

        assetLibrary.push({
            id: 'preset_pinetree',
            name: '🌲 Pine Forest & Trees',
            type: 'procedural',
            code: pineTreeCode,
            status: 'ready',
            error: null,
            timestamp: 'Preset',
            modelGroup: buildPresetGroup(pineTreeCode)
        });

        assetLibrary.push({
            id: 'preset_obelisk',
            name: '🏛️ Ancient Stone Obelisk',
            type: 'procedural',
            code: obeliskCode,
            status: 'ready',
            error: null,
            timestamp: 'Preset',
            modelGroup: buildPresetGroup(obeliskCode)
        });

        assetLibrary.push({
            id: 'preset_cyberpunk',
            name: '⚡ Cyberpunk Energy Core',
            type: 'procedural',
            code: cyberpunkCode,
            status: 'ready',
            error: null,
            timestamp: 'Preset',
            modelGroup: buildPresetGroup(cyberpunkCode)
        });

        fitCameraToObject(showcaseGroup);
        if (state.viewportMode === 'studio') {
            selectSubMesh(sphereMesh);
        }
        updateLiveMetrics(showcaseGroup, state.knownByteSize);
        updateAssetShelfUI();
    }

    /**
     * Auto-frames the camera to center and fit any 3D model snugly
     */
    function fitCameraToObject(object) {
        if (!THREE || !camera || !controls || !object) return;

        const box = new THREE.Box3().setFromObject(object);
        if (box.isEmpty()) return;

        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());

        const maxDim = Math.max(size.x, size.y, size.z, 0.1);
        const fov = camera.fov * (Math.PI / 180);
        let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.5;
        cameraZ = Math.max(cameraZ, 0.8);

        camera.position.set(center.x + cameraZ * 0.5, center.y + cameraZ * 0.4, center.z + cameraZ);
        camera.lookAt(center);
        controls.target.copy(center);
        controls.update();
    }

    // Alias frameObject for compatibility
    const frameObject = fitCameraToObject;

    /**
     * Resizes viewport canvas and updates camera aspect ratio without stretching
     */
    function resizeViewport() {
        if (!container) return;
        const width = container.clientWidth || window.innerWidth;
        const height = container.clientHeight || window.innerHeight;

        if (width === 0 || height === 0) return;

        if (camera) {
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
        }
        if (renderer) {
            renderer.setSize(width, height, false);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        }
    }

    const handleResize = resizeViewport;

    /**
     * 3-Tier Viewport Mode Architecture:
     * - 'preview': Pure clean 3D rendering. Gizmos, selection outlines, floating badges, and refine bar are hidden.
     * - 'studio': Full interactive authoring environment with raycasting, sub-mesh selection, TransformControls, floating 3D part labels, and AI Refine bar.
     * - 'wireframe': Unlit topology view showing edge loops and polygon tessellation.
     */
    function setViewportMode(mode) {
        if (mode !== 'preview' && mode !== 'studio' && mode !== 'wireframe') {
            mode = 'studio';
        }
        state.viewportMode = mode;

        const btnPrev = document.getElementById('btn-mode-preview');
        const btnStud = document.getElementById('btn-mode-studio');
        const btnWire = document.getElementById('btn-mode-wireframe');

        if (btnPrev) btnPrev.classList.toggle('active', mode === 'preview');
        if (btnStud) btnStud.classList.toggle('active', mode === 'studio');
        if (btnWire) btnWire.classList.toggle('active', mode === 'wireframe');

        if (container) {
            container.classList.remove('mode-preview', 'mode-studio', 'mode-wireframe');
            container.classList.add(`mode-${mode}`);
        }
        if (document.body) {
            document.body.classList.remove('mode-preview', 'mode-studio', 'mode-wireframe');
            document.body.classList.add(`mode-${mode}`);
        }

        if (mode === 'preview') {
            deselectSubMesh();
            setWireframeInternal(false);
        } else if (mode === 'studio') {
            setWireframeInternal(false);
            if (!selectedMesh && state.currentModel) {
                let firstMesh = null;
                state.currentModel.traverse((c) => {
                    if (!firstMesh && c.isMesh) firstMesh = c;
                });
                if (firstMesh) selectSubMesh(firstMesh);
            }
        } else if (mode === 'wireframe') {
            deselectSubMesh();
            setWireframeInternal(true);
        }

        requestRender();
        log('info', `Switched viewport mode to: ${mode}`);
        return mode;
    }

    /**
     * Non-destructive Wireframe Toggle Engine (Integrates with 3-tier mode system)
     */
    function setWireframeMode(enabled) {
        const nextEnabled = typeof enabled === 'boolean' ? enabled : (state.viewportMode !== 'wireframe');
        if (nextEnabled) {
            setViewportMode('wireframe');
        } else {
            setViewportMode('studio');
        }
        return state.wireframe;
    }

    function setWireframeInternal(enabled) {
        state.wireframe = enabled;
        if (!THREE || !rootModelGroup) return state.wireframe;

        rootModelGroup.traverse((child) => {
            if (child.isMesh && child.material) {
                const materials = Array.isArray(child.material) ? child.material : [child.material];
                materials.forEach((mat) => {
                    if (mat) {
                        mat.wireframe = state.wireframe;
                        mat.needsUpdate = true;
                    }
                });
            }
        });
        return state.wireframe;
    }

    /**
     * Live Inspector HUD Metrics Calculation
     */
    function updateLiveMetrics(modelNode, knownByteSize) {
        let triangles = 0;
        let vertices = 0;
        let submeshes = 0;
        let geometriesCount = 0;
        let materialsCount = 0;
        let rawGeometryBytes = 0;
        let rawTextureBytes = 0;
        let maxTextureDim = 0;

        const uniqueMaterials = new Set();
        const uniqueGeometries = new Set();
        const textures = new Set();
        const textureResolutions = [];

        let box = { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
        let dims = { x: 0, y: 0, z: 0 };

        if (THREE && modelNode) {
            modelNode.traverse((child) => {
                if (child.isMesh) {
                    submeshes++;
                    const geom = child.geometry;
                    if (geom) {
                        uniqueGeometries.add(geom);
                        if (geom.index) {
                            triangles += geom.index.count / 3;
                            rawGeometryBytes += geom.index.array ? geom.index.array.byteLength : 0;
                        } else if (geom.attributes && geom.attributes.position) {
                            triangles += geom.attributes.position.count / 3;
                        }

                        if (geom.attributes && geom.attributes.position) {
                            vertices += geom.attributes.position.count;
                        }

                        if (geom.attributes) {
                            for (const name in geom.attributes) {
                                if (geom.attributes[name] && geom.attributes[name].array) {
                                    rawGeometryBytes += geom.attributes[name].array.byteLength;
                                }
                            }
                        }
                    }

                    if (child.material) {
                        const mats = Array.isArray(child.material) ? child.material : [child.material];
                        mats.forEach((m) => {
                            if (m) {
                                uniqueMaterials.add(m);
                                const textureSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
                                textureSlots.forEach((slot) => {
                                    const tex = m[slot];
                                    if (tex && tex.isTexture && !textures.has(tex)) {
                                        textures.add(tex);
                                        const img = tex.image;
                                        if (img && img.width && img.height) {
                                            maxTextureDim = Math.max(maxTextureDim, img.width, img.height);
                                            textureResolutions.push(`${img.width}x${img.height}`);
                                            rawTextureBytes += img.width * img.height * 4;
                                        }
                                    }
                                });
                            }
                        });
                    }
                }
            });

            geometriesCount = uniqueGeometries.size;
            materialsCount = uniqueMaterials.size;

            const b3 = new THREE.Box3().setFromObject(modelNode);
            if (!b3.isEmpty()) {
                const s = b3.getSize(new THREE.Vector3());
                dims = {
                    x: Number(s.x.toFixed(2)),
                    y: Number(s.y.toFixed(2)),
                    z: Number(s.z.toFixed(2))
                };
            }
        } else if (modelNode && modelNode.metrics) {
            // Direct metrics pass
            return applyMetricsToDOM(modelNode.metrics);
        }

        let estimatedFileSize = 0;
        if (knownByteSize && knownByteSize > 0) {
            estimatedFileSize = knownByteSize;
        } else {
            // Compressed GLTF estimate
            const estimatedBytes = (rawGeometryBytes * 0.35) + (rawTextureBytes * 0.2) + 1024;
            estimatedFileSize = Math.max(1024, Math.round(estimatedBytes));
        }

        const metrics = {
            triangles: Math.round(triangles),
            vertices,
            submeshes,
            meshes: submeshes,
            materials: materialsCount,
            textures: textures.size,
            textureMaxDimension: maxTextureDim,
            textureResolutions: [...new Set(textureResolutions)],
            estimatedFileSize,
            estimatedFileSizeMB: Number((estimatedFileSize / (1024 * 1024)).toFixed(2)),
            drawCalls: submeshes,
            geometries: geometriesCount,
            geometriesMemoryBytes: rawGeometryBytes,
            texturesMemoryBytes: rawTextureBytes,
            dimensions: dims
        };

        applyMetricsToDOM(metrics);
        refreshSceneTree();

        postMessage({ type: 'modelMetricsUpdated', metrics, payload: metrics });
        postMessage({ type: 'metricsUpdated', metrics });
        return metrics;
    }

    function applyMetricsToDOM(metrics) {
        if (elModelName) elModelName.textContent = state.currentModelName || 'Model';
        if (elTriangles) elTriangles.textContent = (metrics.triangles || 0).toLocaleString();
        if (elVertices) elVertices.textContent = (metrics.vertices || 0).toLocaleString();
        if (elMeshes) elMeshes.textContent = (metrics.submeshes || metrics.meshes || 0).toLocaleString();
        if (elMaterials) elMaterials.textContent = (metrics.materials || 0).toLocaleString();
        if (elTextures) elTextures.textContent = (metrics.textures || 0).toLocaleString();
        if (elDrawcalls) elDrawcalls.textContent = (metrics.drawCalls || 0).toLocaleString();
        if (elDimensions && metrics.dimensions) {
            elDimensions.textContent = `${metrics.dimensions.x} × ${metrics.dimensions.y} × ${metrics.dimensions.z} m`;
        }

        const kb = Math.round(metrics.estimatedFileSize / 1024);
        if (elFilesize) {
            if (kb > 1024) {
                elFilesize.textContent = `${(kb / 1024).toFixed(2)} MB`;
            } else {
                elFilesize.textContent = `${kb} KB`;
            }
        }

        const totalMemKB = Math.round(((metrics.geometriesMemoryBytes || 0) + (metrics.texturesMemoryBytes || 0)) / 1024);
        if (elMemory) {
            elMemory.textContent = totalMemKB > 0 ? `${totalMemKB} KB GPU` : `${kb} KB`;
        }
    }

    /**
     * Deep WebGL Resource Cleanup
     */
    function disposeHierarchy(node) {
        if (!node) return;
        node.traverse((child) => {
            if (child.isMesh) {
                if (child.geometry && typeof child.geometry.dispose === 'function') {
                    child.geometry.dispose();
                }
                if (child.material) {
                    const mats = Array.isArray(child.material) ? child.material : [child.material];
                    mats.forEach((mat) => {
                        if (!mat) return;
                        ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((slot) => {
                            if (mat[slot] && typeof mat[slot].dispose === 'function') {
                                mat[slot].dispose();
                            }
                        });
                        if (typeof mat.dispose === 'function') {
                            mat.dispose();
                        }
                    });
                }
            }
        });
    }

    function clearCurrentModel() {
        if (state.currentModel && rootModelGroup) {
            rootModelGroup.remove(state.currentModel);
            disposeHierarchy(state.currentModel);
            state.currentModel = null;
        }
    }

    /**
     * Creates a GLTFLoader configured with MeshoptDecoder and DRACOLoader for compressed GLB files
     */
    function createConfiguredGLTFLoader() {
        if (!THREE || !THREE.GLTFLoader) return null;
        const loader = new THREE.GLTFLoader();

        // 1. Meshopt Decoder (EXT_meshopt_compression)
        const meshopt = THREE.MeshoptDecoder || (typeof window !== 'undefined' && window.MeshoptDecoder) || (typeof globalThis !== 'undefined' && globalThis.MeshoptDecoder);
        if (meshopt && typeof loader.setMeshoptDecoder === 'function') {
            loader.setMeshoptDecoder(meshopt);
        }

        // 2. Google Draco Loader (KHR_draco_mesh_compression)
        if (THREE.DRACOLoader && typeof loader.setDRACOLoader === 'function') {
            try {
                const dracoLoader = new THREE.DRACOLoader();
                dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
                dracoLoader.setDecoderConfig({ type: 'js' });
                loader.setDRACOLoader(dracoLoader);
            } catch (dErr) {
                console.warn('[TesselForge] DRACOLoader setup warning:', dErr);
            }
        }

        return loader;
    }

    /**
     * Loads a .glb binary model from Base64 string
     */
    function loadModelFromBase64(glbBase64, fileName, fileSize) {
        return loadGlbModel(glbBase64, fileName, fileSize);
    }

    function loadGlbModel(glbBase64, fileName, fileSize = 0) {
        showLoading(`Loading ${fileName || '3D model'}...`);
        try {
            const binaryString = window.atob(glbBase64);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }

            const loader = createConfiguredGLTFLoader();
            if (loader) {
                loader.parse(
                    bytes.buffer,
                    '',
                    (gltf) => {
                        clearCurrentModel();
                        const model = gltf.scene || (gltf.scenes && gltf.scenes[0]) || gltf;
                        rootModelGroup.add(model);
                        state.currentModel = model;
                        state.currentModelName = fileName || 'Imported Model';
                        state.knownByteSize = fileSize || bytes.byteLength;

                        const id = `glb_${Date.now()}`;
                        activeAssetId = id;
                        assetLibrary.unshift({
                            id,
                            name: fileName || 'Imported Model',
                            type: 'binary_glb',
                            buffer: bytes,
                            status: 'ready',
                            error: null,
                            timestamp: new Date().toLocaleTimeString(),
                            modelGroup: model
                        });

                        if (state.wireframe) {
                            setWireframeMode(true);
                        }

                        frameObject(model);
                        const metrics = updateLiveMetrics(model, state.knownByteSize);
                        updateAssetShelfUI();
                        hideLoading();
                        postMessage({ type: 'modelLoaded', fileName: state.currentModelName, metrics });
                        log('info', `Successfully loaded model: ${fileName}`);
                    },
                    (error) => {
                        hideLoading();
                        showNotification(`Failed to parse 3D model: ${error.message || error}`, 'error');
                        postMessage({ type: 'modelError', error: error.message || String(error) });
                        log('error', `GLTF parse error: ${error.message || error}`);
                    }
                );
            } else {
                // Fallback simulation
                state.currentModelName = fileName || 'Imported Model';
                state.knownByteSize = fileSize || bytes.byteLength;
                hideLoading();
                const metrics = updateLiveMetrics(null, state.knownByteSize);
                postMessage({ type: 'modelLoaded', fileName: state.currentModelName, metrics });
            }
        } catch (err) {
            hideLoading();
            showNotification(`Error decoding model binary: ${err.message}`);
            postMessage({ type: 'modelError', error: err.message });
            log('error', `Model load error: ${err.message}`);
        }
    }

    /**
     * Sanitizes and extracts executable JavaScript from raw procedural code
     */
    /**
     * Transpiles and strips TypeScript annotations, interfaces, and types into executable JavaScript
     */
    function transpileTypeScript(rawCode) {
        if (!rawCode || typeof rawCode !== 'string') return '';
        let code = rawCode;

        // 1. Strip markdown code fences
        const fencedMatch = code.match(/```(?:typescript|ts|tsx|javascript|js)?\s*\n?([\s\S]*?)```/i);
        if (fencedMatch && fencedMatch[1]) {
            code = fencedMatch[1];
        } else {
            code = code.replace(/^```(?:typescript|ts|tsx|javascript|js)?\s*/i, '').replace(/\s*```$/i, '');
        }

        // 2. Strip imports and export modifiers that aren't executable in the runtime sandbox
        code = code.replace(/^import\s+type\s+.*?;?\s*$/gm, '');
        code = code.replace(/^import\s+.*?from\s+['"][^'"]+['"];?\s*$/gm, '');
        code = code.replace(/^import\s+['"][^'"]+['"];?\s*$/gm, '');
        code = code.replace(/^export\s+default\s+.*?;?\s*$/gm, '');
        code = code.replace(/^export\s+(function|const|let|var|class)/gm, '$1');

        // 3. Fast path: if code already parses as valid JavaScript, do NOT run regex TypeScript stripping
        try {
            new Function('THREE', 'scene', code);
            return code;
        } catch {
            // Contains TypeScript syntax — strip TS-only constructs carefully below
        }

        // 4. Remove interface and type alias declarations (line-anchored to avoid object literals)
        code = code.replace(/^[ \t]*(?:export\s+)?interface\s+[A-Za-z_$][\w$<>]*\s*\{[\s\S]*?^\}/gm, '');
        code = code.replace(/^[ \t]*(?:export\s+)?type\s+[A-Za-z_$][\w$<>]*\s*=[\s\S]*?;/gm, '');

        // 5. Remove TypeScript type assertions (strict word boundary on 'as')
        code = code.replace(/\bas\s+(?:const|any|unknown|never|THREE\.[A-Za-z0-9_$.<>[\]]+|[A-Z][A-Za-z0-9_$.<>[\]]*)/g, '');
        code = code.replace(/:\s*typeof\s+import\([^)]+\)/g, '');

        // 6. Remove return type annotations on functions/arrows: `): THREE.Group {`
        code = code.replace(/\)\s*:\s*(?:THREE\.[A-Za-z0-9_]+|[A-Za-z_][A-Za-z0-9_$.<>[\]|\s]*)\s*(\{|=>)/g, ') $1');

        // 7. Remove variable declaration type annotations: `const x: THREE.Mesh =`
        code = code.replace(/\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*:\s*(?:THREE\.[A-Za-z0-9_]+|[A-Za-z_][A-Za-z0-9_$.<>[\]|\s]*)(?=\s*=)/g, '$1 $2');

        // 8. Remove parameter type annotations inside function parameter lists: `function foo(THREE: any, x: number)`
        code = code.replace(/(function\s+[A-Za-z_$][\w$]*\s*\()([^)]*)(\))/g, (_, open, params, close) => {
            const strippedParams = params.replace(/([A-Za-z_$][\w$]*)\??\s*:\s*[^,=)]+/g, '$1');
            return open + strippedParams + close;
        });

        return code;
    }

    /**
     * Sanitizes and extracts executable JavaScript from raw procedural or TypeScript code
     */
    function sanitizeProceduralCode(rawCode) {
        if (!rawCode || typeof rawCode !== 'string') return '';
        let code = transpileTypeScript(rawCode).trim();

        // Strip conversational preambles before function definition
        const fnIndex = code.search(/(?:function\s+|const\s+|let\s+|var\s+|class\s+)/);
        if (fnIndex > 0) {
            code = code.substring(fnIndex);
        }

        return code.trim();
    }

    /**
     * Safely loads an Object3D/Group into the active viewport scene
     */
    function loadModelGroupIntoScene(group, name, id, byteSize = 0) {
        clearCurrentModel();
        rootModelGroup.add(group);
        state.currentModel = group;
        state.currentModelName = name || 'Imported Model';
        state.knownByteSize = byteSize;
        activeAssetId = id;

        if (state.wireframe) {
            setWireframeMode(true);
        }

        fitCameraToObject(group);
        const metrics = updateLiveMetrics(group, byteSize);
        updateAssetShelfUI();
        return metrics;
    }

    /**
     * Evaluates parametric procedural Three.js JavaScript / TypeScript code non-destructively
     */
    function evalProceduralCode(code, prompt = 'Custom Asset', assetId = null) {
        showLoading(`Generating procedural geometry for "${prompt || 'custom code'}"...`);
        const id = assetId || `asset_${Date.now()}`;
        let generatedGroup = null;
        let evalError = null;

        try {
            if (!THREE) {
                THREE = (typeof window !== 'undefined' && window.THREE) || (typeof globalThis !== 'undefined' && globalThis.THREE) || null;
            }
            if (!THREE || !rootModelGroup) {
                throw new Error('Three.js engine is not ready for procedural rendering');
            }

            const cleanCode = sanitizeProceduralCode(code);
            if (!cleanCode) {
                throw new Error('Could not extract valid procedural JavaScript/TypeScript code');
            }

            const procGroup = new THREE.Group();
            procGroup.name = 'gemini_procedural_model';

            // Universal execution wrapper
            const sandboxScript = `
                "use strict";
                ${cleanCode}

                if (typeof createModel === 'function') {
                    return createModel(THREE);
                } else if (typeof createMesh === 'function') {
                    return createMesh(THREE);
                } else if (typeof createScene === 'function') {
                    return createScene(THREE);
                } else if (typeof generateMesh === 'function') {
                    return generateMesh(THREE);
                } else if (typeof buildModel === 'function') {
                    return buildModel(THREE);
                } else if (typeof group !== 'undefined' && group && group.isObject3D) {
                    return group;
                }
                return null;
            `;

            let factoryFn;
            try {
                factoryFn = new Function('THREE', 'scene', sandboxScript);
            } catch (compileErr) {
                console.error('[TesselForge] Compilation error:', compileErr, '\nSource Code:\n', cleanCode);
                throw compileErr;
            }

            const result = factoryFn(THREE, scene);
            if (!result || (!result.isObject3D && !(result instanceof THREE.Object3D))) {
                throw new Error('createModel(THREE) did not return a valid THREE.Group or THREE.Object3D');
            }

            procGroup.add(result);
            generatedGroup = procGroup;
        } catch (err) {
            evalError = err.message || String(err);
            console.error('[TesselForge] Procedural execution error:', err);
        }

        // Save to Asset Library regardless of error status
        const existingIndex = assetLibrary.findIndex(a => a.id === id);
        const assetEntry = {
            id,
            name: prompt || 'Procedural Asset',
            type: 'procedural',
            code,
            status: evalError ? 'error' : 'ready',
            error: evalError,
            timestamp: new Date().toLocaleTimeString(),
            modelGroup: generatedGroup
        };

        if (existingIndex >= 0) {
            assetLibrary[existingIndex] = assetEntry;
        } else {
            assetLibrary.unshift(assetEntry);
        }

        updateAssetShelfUI();
        hideLoading();

        if (evalError) {
            showNotification(`Code contains errors: ${evalError}. Script preserved in Asset Shelf.`, 'error');
            postMessage({ type: 'codeError', error: evalError });
            postMessage({ type: 'codeExecuted', success: false, error: evalError });
            log('error', `Procedural eval error: ${evalError}`);
            return; // PRESERVE CURRENT SCENE - DO NOT WIPE PREVIOUS MODEL!
        }

        // If successful, safely replace the viewport model
        const metrics = loadModelGroupIntoScene(generatedGroup, prompt ? `Procedural: ${prompt}` : 'Procedural Model', id);
        showNotification(`Successfully rendered "${prompt}"`, 'success');
        postMessage({ type: 'codeExecuted', success: true });
        postMessage({ type: 'modelLoaded', fileName: state.currentModelName, metrics });
        log('info', `Procedural code executed successfully for "${prompt}"`);
    }

    /**
     * Local File Importer & Drag-and-Drop Handler
     */
    function initFileImporter() {
        if (btnImportFile && localFileInput) {
            btnImportFile.addEventListener('click', () => localFileInput.click());
            localFileInput.addEventListener('change', (e) => {
                if (e.target && e.target.files && e.target.files.length) {
                    handleIncomingFiles(e.target.files);
                    localFileInput.value = '';
                }
            });
        }

        if (container) {
            container.addEventListener('dragover', (e) => {
                e.preventDefault();
                container.classList.add('drag-active');
            });

            container.addEventListener('dragleave', (e) => {
                if (e.target === container) {
                    container.classList.remove('drag-active');
                }
            });

            container.addEventListener('drop', (e) => {
                e.preventDefault();
                container.classList.remove('drag-active');
                if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
                    handleIncomingFiles(e.dataTransfer.files);
                }
            });
        }
    }

    async function handleIncomingFiles(fileList) {
        for (const file of fileList) {
            const ext = file.name.split('.').pop().toLowerCase();
            if (ext === 'glb' || ext === 'gltf') {
                const buffer = await file.arrayBuffer();
                loadGlbBufferIntoLibrary(new Uint8Array(buffer), file.name);
            } else if (ext === 'obj') {
                const text = await file.text();
                loadObjTextIntoLibrary(text, file.name);
            } else if (ext === 'stl') {
                const buffer = await file.arrayBuffer();
                loadStlBufferIntoLibrary(buffer, file.name);
            } else if (ext === 'ply') {
                const buffer = await file.arrayBuffer();
                loadPlyBufferIntoLibrary(buffer, file.name);
            } else if (ext === 'json') {
                const text = await file.text();
                loadJsonSceneIntoLibrary(text, file.name);
            } else if (ext === 'js' || ext === 'ts' || ext === 'tsx') {
                const codeText = await file.text();
                evalProceduralCode(codeText, file.name);
            } else {
                showNotification(`Unsupported file type: .${ext}`, 'error');
            }
        }
    }

    function loadGlbBufferIntoLibrary(uint8Array, fileName) {
        const loader = createConfiguredGLTFLoader();
        if (!loader) {
            showNotification('GLTFLoader is required to parse .glb files.', 'error');
            return;
        }

        showLoading(`Importing ${fileName}...`);

        loader.parse(
            uint8Array.buffer,
            '',
            (gltf) => {
                hideLoading();
                const id = `glb_${Date.now()}`;
                const model = gltf.scene || (gltf.scenes && gltf.scenes[0]) || gltf;

                assetLibrary.unshift({
                    id,
                    name: fileName,
                    type: 'binary_glb',
                    buffer: uint8Array,
                    status: 'ready',
                    error: null,
                    timestamp: new Date().toLocaleTimeString(),
                    modelGroup: model
                });

                const metrics = loadModelGroupIntoScene(model, fileName, id, uint8Array.byteLength);
                showNotification(`Imported ${fileName}`, 'success');
                postMessage({ type: 'modelLoaded', fileName, metrics });
            },
            (error) => {
                hideLoading();
                showNotification(`Failed to parse ${fileName}: ${error.message || error}`, 'error');
                postMessage({ type: 'modelError', error: error.message || String(error) });
            }
        );
    }

    function loadObjTextIntoLibrary(text, fileName) {
        if (!THREE || !THREE.OBJLoader) {
            showNotification('OBJLoader is required to parse .obj files.', 'error');
            return;
        }
        showLoading(`Importing ${fileName}...`);
        try {
            const loader = new THREE.OBJLoader();
            const group = loader.parse(text);
            hideLoading();
            const id = `obj_${Date.now()}`;
            assetLibrary.unshift({
                id,
                name: fileName,
                type: 'obj',
                status: 'ready',
                error: null,
                timestamp: new Date().toLocaleTimeString(),
                modelGroup: group
            });
            const metrics = loadModelGroupIntoScene(group, fileName, id, text.length);
            showNotification(`Imported ${fileName}`, 'success');
            postMessage({ type: 'modelLoaded', fileName, metrics });
        } catch (err) {
            hideLoading();
            showNotification(`Failed to parse ${fileName}: ${err.message || err}`, 'error');
        }
    }

    function loadStlBufferIntoLibrary(buffer, fileName) {
        if (!THREE || !THREE.STLLoader) {
            showNotification('STLLoader is required to parse .stl files.', 'error');
            return;
        }
        showLoading(`Importing ${fileName}...`);
        try {
            const loader = new THREE.STLLoader();
            const geometry = loader.parse(buffer);
            const material = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.2 });
            const mesh = new THREE.Mesh(geometry, material);
            mesh.name = fileName.replace(/\.stl$/i, '');
            const group = new THREE.Group();
            group.add(mesh);
            hideLoading();
            const id = `stl_${Date.now()}`;
            assetLibrary.unshift({
                id,
                name: fileName,
                type: 'stl',
                status: 'ready',
                error: null,
                timestamp: new Date().toLocaleTimeString(),
                modelGroup: group
            });
            const metrics = loadModelGroupIntoScene(group, fileName, id, buffer.byteLength);
            showNotification(`Imported ${fileName}`, 'success');
            postMessage({ type: 'modelLoaded', fileName, metrics });
        } catch (err) {
            hideLoading();
            showNotification(`Failed to parse ${fileName}: ${err.message || err}`, 'error');
        }
    }

    function loadPlyBufferIntoLibrary(buffer, fileName) {
        if (!THREE || !THREE.PLYLoader) {
            showNotification('PLYLoader is required to parse .ply files.', 'error');
            return;
        }
        showLoading(`Importing ${fileName}...`);
        try {
            const loader = new THREE.PLYLoader();
            const geometry = loader.parse(buffer);
            let material;
            if (geometry.hasAttribute('color')) {
                material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
            } else {
                material = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.2 });
            }
            let object;
            if (geometry.index || (geometry.attributes && geometry.attributes.position && geometry.attributes.position.count > 0)) {
                object = new THREE.Mesh(geometry, material);
            } else {
                object = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.05, vertexColors: true }));
            }
            const group = new THREE.Group();
            group.add(object);
            hideLoading();
            const id = `ply_${Date.now()}`;
            assetLibrary.unshift({
                id,
                name: fileName,
                type: 'ply',
                status: 'ready',
                error: null,
                timestamp: new Date().toLocaleTimeString(),
                modelGroup: group
            });
            const metrics = loadModelGroupIntoScene(group, fileName, id, buffer.byteLength);
            showNotification(`Imported ${fileName}`, 'success');
            postMessage({ type: 'modelLoaded', fileName, metrics });
        } catch (err) {
            hideLoading();
            showNotification(`Failed to parse ${fileName}: ${err.message || err}`, 'error');
        }
    }

    function loadJsonSceneIntoLibrary(jsonText, fileName) {
        showLoading(`Importing ${fileName}...`);
        try {
            const loader = new THREE.ObjectLoader();
            const parsedJson = JSON.parse(jsonText);
            const obj = loader.parse(parsedJson);
            hideLoading();
            const id = `json_${Date.now()}`;
            const group = (obj instanceof THREE.Group) ? obj : new THREE.Group().add(obj);
            assetLibrary.unshift({
                id,
                name: fileName,
                type: 'json_scene',
                status: 'ready',
                error: null,
                timestamp: new Date().toLocaleTimeString(),
                modelGroup: group
            });
            const metrics = loadModelGroupIntoScene(group, fileName, id, jsonText.length);
            showNotification(`Imported ${fileName}`, 'success');
            postMessage({ type: 'modelLoaded', fileName, metrics });
        } catch (err) {
            hideLoading();
            showNotification(`Failed to parse ${fileName}: ${err.message || err}`, 'error');
        }
    }

    /**
     * UI Updates for the Categorized 3D Asset Library & History Drawer
     */
    let activeCategoryFilter = 'all';
    let assetSearchQuery = '';
    let assetSortOrder = 'newest';

    // Thumbnail storage cache
    function getThumbnailsCache() {
        try {
            return JSON.parse(localStorage.getItem('tesselforge_thumbnails_v1') || '{}');
        } catch (e) {
            return {};
        }
    }

    function saveThumbnailToCache(id, dataUrl) {
        try {
            const cache = getThumbnailsCache();
            cache[id] = dataUrl;
            localStorage.setItem('tesselforge_thumbnails_v1', JSON.stringify(cache));
        } catch (e) {
            // Storage quota
        }
    }

    /**
     * Dynamic Thumbnail Baking: captures high-fidelity offscreen WebGL snapshot
     */
    function captureSceneThumbnail(assetId) {
        if (!renderer || !scene || !camera) return null;
        try {
            renderer.render(scene, camera);
            const dataUrl = renderer.domElement.toDataURL('image/webp', 0.65);
            if (dataUrl && dataUrl.length > 50) {
                const targetId = assetId || activeAssetId;
                if (targetId) {
                    const asset = assetLibrary.find(a => a.id === targetId);
                    if (asset) {
                        asset.thumbnail = dataUrl;
                    }
                    saveThumbnailToCache(targetId, dataUrl);
                    updateAssetThumbnailsDOM();
                }
                return dataUrl;
            }
        } catch (err) {
            console.warn('[TesselForge] Failed to capture thumbnail:', err);
        }
        return null;
    }

    function updateAssetThumbnailsDOM() {
        const cache = getThumbnailsCache();
        shelfItemsList.querySelectorAll('.asset-card').forEach(card => {
            const id = card.dataset.id;
            const asset = assetLibrary.find(a => a.id === id);
            const thumbUrl = (asset && asset.thumbnail) || cache[id];
            if (thumbUrl) {
                const thumbWrap = card.querySelector('.asset-card-thumb-wrap');
                if (thumbWrap && !thumbWrap.querySelector('img')) {
                    thumbWrap.innerHTML = `<img src="${thumbUrl}" class="asset-card-thumb-img" alt="${(asset && asset.name) || '3D Asset'}" loading="lazy" />`;
                }
            }
        });
    }

    function handleWorkspaceAssetsLoaded(workspaceAssets) {
        if (!Array.isArray(workspaceAssets)) return;
        const cache = getThumbnailsCache();

        workspaceAssets.forEach(wsAsset => {
            const existingIdx = assetLibrary.findIndex(a => a.id === wsAsset.id || a.fileName === wsAsset.fileName || a.relativePath === wsAsset.relativePath);
            
            const assetEntry = {
                id: wsAsset.id,
                name: wsAsset.name,
                fileName: wsAsset.fileName,
                relativePath: wsAsset.relativePath,
                extension: wsAsset.extension,
                format: wsAsset.format,
                type: wsAsset.type,
                category: wsAsset.category || 'General 3D',
                sizeBytes: wsAsset.sizeBytes || 0,
                sizeFormatted: wsAsset.sizeFormatted || `${((wsAsset.sizeBytes || 0) / 1024).toFixed(1)} KB`,
                modifiedTimeMs: wsAsset.modifiedTimeMs || Date.now(),
                modifiedFormatted: wsAsset.modifiedFormatted || 'Recent',
                tags: wsAsset.tags || [wsAsset.format.toUpperCase()],
                code: wsAsset.code,
                thumbnail: cache[wsAsset.id] || null,
                status: 'ready',
                error: null,
                timestamp: wsAsset.modifiedFormatted || 'Workspace',
                isWorkspaceAsset: true
            };

            if (existingIdx >= 0) {
                assetLibrary[existingIdx] = { ...assetLibrary[existingIdx], ...assetEntry };
            } else {
                assetLibrary.push(assetEntry);
            }
        });

        updateAssetShelfUI();
    }

    function updateCategoryCounts() {
        const countCatAll = document.getElementById('count-cat-all');
        const countCatNature = document.getElementById('count-cat-nature');
        const countCatScifi = document.getElementById('count-cat-scifi');
        const countCatArch = document.getElementById('count-cat-arch');
        const countCatPbr = document.getElementById('count-cat-pbr');
        const countCatCode = document.getElementById('count-cat-code');

        let allCount = assetLibrary.length;
        let natureCount = 0;
        let scifiCount = 0;
        let archCount = 0;
        let pbrCount = 0;
        let codeCount = 0;

        assetLibrary.forEach(a => {
            const cat = a.category || 'General 3D';
            if (cat === 'Nature & World') natureCount++;
            else if (cat === 'Sci-Fi & Tech') scifiCount++;
            else if (cat === 'Architecture & Props') archCount++;
            else if (cat === 'PBR & Materials') pbrCount++;
            else if (cat === 'Procedural Code' || a.type === 'procedural') codeCount++;
        });

        if (countCatAll) countCatAll.textContent = String(allCount);
        if (countCatNature) countCatNature.textContent = String(natureCount);
        if (countCatScifi) countCatScifi.textContent = String(scifiCount);
        if (countCatArch) countCatArch.textContent = String(archCount);
        if (countCatPbr) countCatPbr.textContent = String(pbrCount);
        if (countCatCode) countCatCode.textContent = String(codeCount);
    }

    function updateAssetShelfUI() {
        if (!shelfItemsList) return;
        if (shelfCount) {
            shelfCount.textContent = String(assetLibrary.length);
        }

        updateCategoryCounts();
        const cache = getThumbnailsCache();

        shelfItemsList.innerHTML = '';

        if (assetLibrary.length === 0) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'text-muted';
            emptyEl.style.padding = '18px 8px';
            emptyEl.style.fontSize = '11px';
            emptyEl.style.textAlign = 'center';
            emptyEl.innerHTML = '<i data-lucide="folder-open" style="width:20px; height:20px; margin-bottom:4px; opacity:0.5;"></i><br>No 3D assets found in library.';
            shelfItemsList.appendChild(emptyEl);
            if (typeof lucide !== 'undefined') lucide.createIcons();
            return;
        }

        // Filter items
        let filtered = assetLibrary.filter(asset => {
            // Category Filter
            if (activeCategoryFilter !== 'all') {
                if (activeCategoryFilter === 'Procedural Code') {
                    if (asset.category !== 'Procedural Code' && asset.type !== 'procedural' && asset.format !== 'js') return false;
                } else if (asset.category !== activeCategoryFilter) {
                    return false;
                }
            }

            // Search Query Filter
            if (assetSearchQuery.trim()) {
                const q = assetSearchQuery.toLowerCase();
                const matchName = (asset.name || '').toLowerCase().includes(q);
                const matchFile = (asset.fileName || asset.relativePath || '').toLowerCase().includes(q);
                const matchCat = (asset.category || '').toLowerCase().includes(q);
                const matchFormat = (asset.format || asset.extension || '').toLowerCase().includes(q);
                const matchTags = (asset.tags || []).some(t => t.toLowerCase().includes(q));
                if (!matchName && !matchFile && !matchCat && !matchFormat && !matchTags) {
                    return false;
                }
            }

            return true;
        });

        // Sort items
        filtered.sort((a, b) => {
            if (assetSortOrder === 'newest') {
                return (b.modifiedTimeMs || 0) - (a.modifiedTimeMs || 0);
            } else if (assetSortOrder === 'name') {
                return (a.name || '').localeCompare(b.name || '');
            } else if (assetSortOrder === 'size_desc') {
                return (b.sizeBytes || 0) - (a.sizeBytes || 0);
            } else if (assetSortOrder === 'size_asc') {
                return (a.sizeBytes || 0) - (b.sizeBytes || 0);
            } else if (assetSortOrder === 'format') {
                return (a.format || '').localeCompare(b.format || '');
            } else if (assetSortOrder === 'category') {
                return (a.category || '').localeCompare(b.category || '');
            }
            return 0;
        });

        if (filtered.length === 0) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'text-muted';
            emptyEl.style.padding = '18px 8px';
            emptyEl.style.fontSize = '11px';
            emptyEl.style.textAlign = 'center';
            emptyEl.innerHTML = '<i data-lucide="filter" style="width:20px; height:20px; margin-bottom:4px; opacity:0.5;"></i><br>No assets match current filters.';
            shelfItemsList.appendChild(emptyEl);
            if (typeof lucide !== 'undefined') lucide.createIcons();
            return;
        }

        filtered.forEach((asset) => {
            const cardEl = document.createElement('div');
            cardEl.className = `asset-card ${asset.status === 'error' ? 'item-error' : ''} ${asset.id === activeAssetId ? 'item-active' : ''}`;
            cardEl.dataset.id = asset.id;

            const formatClass = `badge-${(asset.format || 'glb').toLowerCase()}`;
            const tagsHtml = (asset.tags || [asset.format || 'GLB']).map(t => `<span class="asset-tag-pill">${t}</span>`).join('');
            const thumbUrl = asset.thumbnail || cache[asset.id];

            const thumbMarkup = thumbUrl 
                ? `<div class="asset-card-thumb-wrap"><img src="${thumbUrl}" class="asset-card-thumb-img" alt="${asset.name}" loading="lazy" /></div>`
                : `<div class="asset-card-thumb-wrap"><div class="asset-thumb-placeholder"><i data-lucide="${asset.type === 'procedural' ? 'file-code-2' : 'box'}"></i><span>${(asset.format || '3D').toUpperCase()}</span></div></div>`;

            cardEl.innerHTML = `
                ${thumbMarkup}
                <div class="asset-card-header">
                    <div class="asset-card-title-group">
                        <span class="asset-format-badge ${formatClass}">${(asset.format || 'GLB').toUpperCase()}</span>
                        <span class="asset-card-title" title="${asset.name}">${asset.name}</span>
                    </div>
                    <span class="asset-card-category" style="font-size:9px; color:#38bdf8; background:rgba(56,189,248,0.1); padding:1px 5px; border-radius:3px;">
                        ${asset.category || '3D Asset'}
                    </span>
                </div>
                <div class="asset-card-meta-row">
                    <span>${asset.sizeFormatted || ((asset.sizeBytes || 0) / 1024).toFixed(1) + ' KB'}</span>
                    <span>${asset.modifiedFormatted || asset.timestamp || 'Ready'}</span>
                </div>
                <div class="asset-card-tags">
                    ${tagsHtml}
                </div>
                <div class="asset-card-actions">
                    ${asset.type === 'procedural' || asset.code ? `<button class="btn-edit" data-id="${asset.id}" title="Edit Script"><i data-lucide="edit-3"></i> Edit</button>` : ''}
                    <button class="btn-view" data-id="${asset.id}" title="Load in Viewport"><i data-lucide="eye"></i> View</button>
                    ${asset.status === 'ready' ? `<button class="btn-export-shelf" data-id="${asset.id}" title="Quick Export GLB"><i data-lucide="save"></i> Export</button>` : ''}
                    ${asset.isWorkspaceAsset ? `<button class="btn-delete-workspace" data-id="${asset.id}" data-path="${asset.relativePath || ''}" title="Delete File"><i data-lucide="trash-2"></i></button>` : `<button class="btn-delete" data-id="${asset.id}" title="Remove from list"><i data-lucide="x"></i></button>`}
                </div>
            `;

            shelfItemsList.appendChild(cardEl);
        });

        // Wire event listeners on cards
        shelfItemsList.querySelectorAll('.btn-view').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = e.currentTarget.dataset.id;
                loadAssetById(id);
            });
        });

        shelfItemsList.querySelectorAll('.asset-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target.closest('button')) return;
                const id = card.dataset.id;
                loadAssetById(id);
            });
        });

        shelfItemsList.querySelectorAll('.btn-export-shelf').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = e.currentTarget.dataset.id;
                const asset = assetLibrary.find(a => a.id === id);
                if (!asset) return;
                if (asset.id !== activeAssetId) {
                    loadAssetById(id);
                }
                exportSceneToFormat('glb');
            });
        });

        shelfItemsList.querySelectorAll('.btn-edit').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = e.currentTarget.dataset.id;
                const asset = assetLibrary.find(a => a.id === id);
                if (asset) openCodeEditorModal(asset);
            });
        });

        shelfItemsList.querySelectorAll('.btn-delete-workspace').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const path = e.currentTarget.dataset.path;
                if (confirm(`Delete "${path}" from workspace?`)) {
                    if (vscode) {
                        vscode.postMessage({ type: 'deleteWorkspaceAsset', filePath: path });
                    }
                }
            });
        });

        shelfItemsList.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = e.currentTarget.dataset.id;
                const idx = assetLibrary.findIndex(a => a.id === id);
                if (idx >= 0) {
                    assetLibrary.splice(idx, 1);
                    updateAssetShelfUI();
                }
            });
        });

        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }
    }

    function loadAssetById(id) {
        const asset = assetLibrary.find(a => a.id === id);
        if (!asset) return;

        if (asset.type === 'procedural' && asset.code) {
            evalProceduralCode(asset.code, asset.name, asset.id);
            showNotification(`Loaded "${asset.name}" into viewport`, 'info');
            setTimeout(() => captureSceneThumbnail(asset.id), 250);
        } else if (asset.isWorkspaceAsset && asset.relativePath && vscode) {
            vscode.postMessage({
                type: 'loadWorkspaceAsset',
                filePath: asset.relativePath,
                format: asset.format
            });
            showNotification(`Loading "${asset.name}" from workspace...`, 'info');
            setTimeout(() => captureSceneThumbnail(asset.id), 500);
        } else if (asset.modelGroup) {
            loadModelGroupIntoScene(asset.modelGroup, asset.name, asset.id, asset.buffer ? asset.buffer.byteLength : 0);
            showNotification(`Loaded "${asset.name}" into viewport`, 'info');
            setTimeout(() => captureSceneThumbnail(asset.id), 250);
        }
    }

    // Attach search and filter controls
    const inputSearchAssets = document.getElementById('input-search-assets');
    const btnClearSearch = document.getElementById('btn-clear-search');
    const selectSortAssets = document.getElementById('select-sort-assets');
    const btnRefreshAssets = document.getElementById('btn-refresh-assets');
    const btnBatchOptimize = document.getElementById('btn-batch-optimize');

    if (inputSearchAssets) {
        inputSearchAssets.addEventListener('input', (e) => {
            assetSearchQuery = e.target.value;
            if (btnClearSearch) {
                btnClearSearch.classList.toggle('hidden', !assetSearchQuery);
            }
            updateAssetShelfUI();
        });
    }

    if (btnClearSearch) {
        btnClearSearch.addEventListener('click', () => {
            if (inputSearchAssets) inputSearchAssets.value = '';
            assetSearchQuery = '';
            btnClearSearch.classList.add('hidden');
            updateAssetShelfUI();
        });
    }

    if (selectSortAssets) {
        selectSortAssets.addEventListener('change', (e) => {
            assetSortOrder = e.target.value;
            updateAssetShelfUI();
        });
    }

    if (btnRefreshAssets) {
        btnRefreshAssets.addEventListener('click', () => {
            if (vscode) {
                vscode.postMessage({ type: 'requestWorkspaceAssets' });
                showNotification('Rescanning 3d-assets folder...', 'info');
            } else {
                updateAssetShelfUI();
            }
        });
    }

    if (btnBatchOptimize) {
        btnBatchOptimize.addEventListener('click', () => {
            if (vscode) {
                if (confirm('Run Batch Draco & WebP compression across all 3D models in 3d-assets/?')) {
                    vscode.postMessage({ type: 'requestBatchOptimize' });
                    showNotification('Starting batch Draco optimization...', 'info');
                }
            } else {
                showNotification('Batch Draco compression is fully active in the VS Code extension.', 'info');
            }
        });
    }

    // Category chips listeners
    document.querySelectorAll('#asset-category-filters .category-chip').forEach(chip => {
        chip.addEventListener('click', (e) => {
            document.querySelectorAll('#asset-category-filters .category-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            activeCategoryFilter = chip.dataset.category || 'all';
            updateAssetShelfUI();
        });
    });

    // Request workspace assets on startup
    if (vscode) {
        setTimeout(() => {
            vscode.postMessage({ type: 'requestWorkspaceAssets' });
        }, 100);
    }

    function openCodeEditorModal(asset) {
        if (!codeEditorModal || !codeEditorTextarea) return;
        currentlyEditingAssetId = asset.id;
        if (editorModalTitle) {
            editorModalTitle.textContent = `Edit Script: ${asset.name}`;
        }
        codeEditorTextarea.value = asset.code || '';
        if (editorErrorBadge) {
            if (asset.error) {
                editorErrorBadge.textContent = `Error: ${asset.error}`;
                editorErrorBadge.classList.remove('hidden');
            } else {
                editorErrorBadge.classList.add('hidden');
            }
        }
        codeEditorModal.classList.remove('hidden');

        // If currently minimized, auto-expand so user can edit
        const editorWindow = document.getElementById('code-editor-window');
        if (editorWindow && editorWindow.classList.contains('minimized')) {
            editorWindow.classList.remove('minimized');
            const btnMinimize = document.getElementById('btn-minimize-editor');
            if (btnMinimize) {
                btnMinimize.textContent = '🗕';
                btnMinimize.title = 'Minimize Editor';
            }
        }
    }

    /**
     * Converts an ArrayBuffer to a Base64 string safely using chunking
     */
    function arrayBufferToBase64(buffer) {
        let binary = '';
        const bytes = new Uint8Array(buffer);
        const len = bytes.byteLength;
        const chunkSize = 0x8000; // 32KB chunks
        for (let i = 0; i < len; i += chunkSize) {
            const sub = bytes.subarray(i, Math.min(i + chunkSize, len));
            binary += String.fromCharCode.apply(null, sub);
        }
        return window.btoa(binary);
    }

    /**
     * Helper to dispatch exported file data to host and trigger direct browser download in standalone mode
     */
    function dispatchExportResult(fileName, format, payload) {
        postMessage({
            type: 'modelExported',
            format: format,
            fileName: fileName,
            ...payload
        });
        postMessage({
            type: 'exportGlbReady',
            suggestedName: fileName,
            fileName: fileName,
            ...payload
        });
        postMessage({
            type: 'exportReady',
            fileName: fileName,
            format: format,
            ...payload
        });

        // Client-Side Browser Direct Download (Triggers native browser file download)
        if (typeof document !== 'undefined' && document.body) {
            try {
                let blob = null;
                if (payload.dataBase64 || payload.glbBase64) {
                    const b64 = payload.dataBase64 || payload.glbBase64;
                    const byteChars = window.atob(b64);
                    const byteNumbers = new Array(byteChars.length);
                    for (let i = 0; i < byteChars.length; i++) {
                        byteNumbers[i] = byteChars.charCodeAt(i);
                    }
                    const byteArray = new Uint8Array(byteNumbers);
                    blob = new Blob([byteArray], { type: 'application/octet-stream' });
                } else if (payload.buffer) {
                    const arr = payload.buffer instanceof Uint8Array ? payload.buffer : new Uint8Array(payload.buffer);
                    blob = new Blob([arr], { type: 'application/octet-stream' });
                } else if (payload.textContent !== undefined && payload.textContent !== null) {
                    let mimeType = 'text/plain;charset=utf-8';
                    if (format === 'html') mimeType = 'text/html;charset=utf-8';
                    else if (format === 'json') mimeType = 'application/json;charset=utf-8';
                    else if (format === 'js' || format === 'ts' || format === 'tsx') mimeType = 'application/javascript;charset=utf-8';
                    blob = new Blob([payload.textContent], { type: mimeType });
                }

                if (blob) {
                    const downloadUrl = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = downloadUrl;
                    a.download = fileName;
                    a.style.display = 'none';
                    document.body.appendChild(a);
                    a.click();
                    setTimeout(() => {
                        if (a.parentNode) a.parentNode.removeChild(a);
                        URL.revokeObjectURL(downloadUrl);
                    }, 1000);
                }
            } catch (dlErr) {
                console.warn('[TesselForge] Browser direct download warning:', dlErr);
            }
        }

        showNotification(`Exported ${fileName} successfully!`);
        log('info', `Model exported successfully: ${fileName} (${format})`);
    }

    /**
     * Handles exporter errors uniformly
     */
    function handleExportError(formatName, error) {
        hideLoading();
        const msg = error && error.message ? error.message : String(error);
        showNotification(`${formatName} export failed: ${msg}`, 'error');
        log('error', `${formatName} exporter error: ${msg}`);
    }

    /**
     * Serializes any active 3D scene hierarchy into clean procedural Three.js JavaScript or TypeScript code
     */
    function serializeSceneGraphToProceduralCode(rootGroup, format = 'js') {
        const isTS = format === 'ts';
        const modelName = state.currentModelName || 'Synthesized 3D Model';
        const timestamp = new Date().toISOString();

        let meshIndex = 0;
        const meshDeclarations = [];

        function traverseNode(node, parentVar) {
            if (!node || node === rootModelGroup) {
                if (node && node.children) {
                    node.children.forEach(child => traverseNode(child, parentVar));
                }
                return;
            }

            if (node.isMesh) {
                const idx = meshIndex++;
                const geomVar = `geom_${idx}`;
                const matVar = `mat_${idx}`;
                const meshVar = `mesh_${idx}`;
                const nameStr = JSON.stringify(node.name || `Mesh_${idx}`);

                // 1. Geometry reconstruction
                let geomCode = `new THREE.BoxGeometry(1, 1, 1)`;
                const geom = node.geometry;
                if (geom) {
                    const geomType = geom.type || 'BufferGeometry';
                    const p = geom.parameters || {};
                    if (geomType.includes('Box') || geomType === 'BoxGeometry') {
                        geomCode = `new THREE.BoxGeometry(${p.width ?? 1}, ${p.height ?? 1}, ${p.depth ?? 1})`;
                    } else if (geomType.includes('Sphere') || geomType === 'SphereGeometry') {
                        geomCode = `new THREE.SphereGeometry(${p.radius ?? 0.5}, ${p.widthSegments ?? 32}, ${p.heightSegments ?? 16})`;
                    } else if (geomType.includes('Cylinder') || geomType === 'CylinderGeometry') {
                        geomCode = `new THREE.CylinderGeometry(${p.radiusTop ?? 0.5}, ${p.radiusBottom ?? 0.5}, ${p.height ?? 1}, ${p.radialSegments ?? 32})`;
                    } else if (geomType.includes('TorusKnot') || geomType === 'TorusKnotGeometry') {
                        geomCode = `new THREE.TorusKnotGeometry(${p.radius ?? 0.4}, ${p.tube ?? 0.15}, ${p.tubularSegments ?? 64}, ${p.radialSegments ?? 16})`;
                    } else if (geomType.includes('Torus') || geomType === 'TorusGeometry') {
                        geomCode = `new THREE.TorusGeometry(${p.radius ?? 0.5}, ${p.tube ?? 0.2}, ${p.radialSegments ?? 16}, ${p.tubularSegments ?? 48})`;
                    } else if (geomType.includes('Cone') || geomType === 'ConeGeometry') {
                        geomCode = `new THREE.ConeGeometry(${p.radius ?? 0.5}, ${p.height ?? 1}, ${p.radialSegments ?? 32})`;
                    } else if (geomType.includes('Octahedron') || geomType === 'OctahedronGeometry') {
                        geomCode = `new THREE.OctahedronGeometry(${p.radius ?? 0.6})`;
                    } else if (geomType.includes('Plane') || geomType === 'PlaneGeometry') {
                        geomCode = `new THREE.PlaneGeometry(${p.width ?? 1}, ${p.height ?? 1})`;
                    } else if (geom.attributes && geom.attributes.position) {
                        geomCode = `new THREE.BoxGeometry(1, 1, 1) /* BufferGeometry (${geom.attributes.position.count} vertices) */`;
                    }
                }

                // 2. Material reconstruction
                const mat = node.material;
                let colorHex = '0x38bdf8';
                let roughness = 0.3;
                let metalness = 0.5;
                let clearcoat = 0.0;
                let wireframe = false;

                if (mat) {
                    if (mat.color && typeof mat.color.getHexString === 'function') {
                        colorHex = '0x' + mat.color.getHexString();
                    }
                    if (typeof mat.roughness === 'number') roughness = Number(mat.roughness.toFixed(2));
                    if (typeof mat.metalness === 'number') metalness = Number(mat.metalness.toFixed(2));
                    if (typeof mat.clearcoat === 'number') clearcoat = Number(mat.clearcoat.toFixed(2));
                    if (mat.wireframe) wireframe = true;
                }

                const matProps = [
                    `color: ${colorHex}`,
                    `roughness: ${roughness}`,
                    `metalness: ${metalness}`
                ];
                if (clearcoat > 0) matProps.push(`clearcoat: ${clearcoat}`);
                if (wireframe) matProps.push(`wireframe: true`);

                const px = Number((node.position.x || 0).toFixed(3));
                const py = Number((node.position.y || 0).toFixed(3));
                const pz = Number((node.position.z || 0).toFixed(3));
                const rx = Number((node.rotation.x || 0).toFixed(3));
                const ry = Number((node.rotation.y || 0).toFixed(3));
                const rz = Number((node.rotation.z || 0).toFixed(3));
                const sx = Number((node.scale.x || 1).toFixed(3));
                const sy = Number((node.scale.y || 1).toFixed(3));
                const sz = Number((node.scale.z || 1).toFixed(3));

                meshDeclarations.push(`    // Sub-Mesh: ${node.name || 'Part ' + idx}`);
                meshDeclarations.push(`    const ${geomVar} = ${geomCode};`);
                meshDeclarations.push(`    const ${matVar} = new THREE.MeshStandardMaterial({ ${matProps.join(', ')} });`);
                meshDeclarations.push(`    const ${meshVar} = new THREE.Mesh(${geomVar}, ${matVar});`);
                meshDeclarations.push(`    ${meshVar}.name = ${nameStr};`);
                if (px !== 0 || py !== 0 || pz !== 0) {
                    meshDeclarations.push(`    ${meshVar}.position.set(${px}, ${py}, ${pz});`);
                }
                if (rx !== 0 || ry !== 0 || rz !== 0) {
                    meshDeclarations.push(`    ${meshVar}.rotation.set(${rx}, ${ry}, ${rz});`);
                }
                if (sx !== 1 || sy !== 1 || sz !== 1) {
                    meshDeclarations.push(`    ${meshVar}.scale.set(${sx}, ${sy}, ${sz});`);
                }
                meshDeclarations.push(`    ${meshVar}.castShadow = true;`);
                meshDeclarations.push(`    ${meshVar}.receiveShadow = true;`);
                meshDeclarations.push(`    ${parentVar}.add(${meshVar});\n`);
            } else if (node.isGroup || (node.children && node.children.length > 0)) {
                const idx = meshIndex++;
                const groupVar = `subGroup_${idx}`;
                meshDeclarations.push(`    const ${groupVar} = new THREE.Group();`);
                meshDeclarations.push(`    ${groupVar}.name = ${JSON.stringify(node.name || 'Group_' + idx)};`);
                if (node.position.x !== 0 || node.position.y !== 0 || node.position.z !== 0) {
                    meshDeclarations.push(`    ${groupVar}.position.set(${Number(node.position.x.toFixed(3))}, ${Number(node.position.y.toFixed(3))}, ${Number(node.position.z.toFixed(3))});`);
                }
                meshDeclarations.push(`    ${parentVar}.add(${groupVar});\n`);
                node.children.forEach(child => traverseNode(child, groupVar));
            }
        }

        const targetRoot = (rootGroup && rootGroup.children && rootGroup.children.length > 0) ? rootGroup : state.currentModel;
        if (targetRoot) {
            traverseNode(targetRoot, 'group');
        }

        if (meshDeclarations.length === 0) {
            meshDeclarations.push(`    // Default procedural placeholder mesh`);
            meshDeclarations.push(`    const defaultGeom = new THREE.BoxGeometry(1, 1, 1);`);
            meshDeclarations.push(`    const defaultMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.8 });`);
            meshDeclarations.push(`    const defaultMesh = new THREE.Mesh(defaultGeom, defaultMat);`);
            meshDeclarations.push(`    defaultMesh.position.set(0, 0.5, 0);`);
            meshDeclarations.push(`    group.add(defaultMesh);\n`);
        }

        if (isTS) {
            return `/**
 * ${modelName} - Procedural TypeScript Three.js Model
 * Exported by TesselForge Studio on ${timestamp}
 *
 * Usage:
 *   import * as THREE from 'three';
 *   import { createModel } from './model';
 *   const model = createModel(THREE);
 *   scene.add(model);
 */

import * as THREE from 'three';

export function createModel(THREE: typeof import('three')): THREE.Group {
    const group: THREE.Group = new THREE.Group();
    group.name = ${JSON.stringify(modelName)};

${meshDeclarations.join('\n')}
    return group;
}

export default createModel;
`;
        }

        return `/**
 * ${modelName} - Procedural Three.js Model
 * Exported by TesselForge Studio on ${timestamp}
 *
 * Usage:
 *   import * as THREE from 'three';
 *   const model = createModel(THREE);
 *   scene.add(model);
 */

import * as THREE from 'three';

export function createModel(THREE) {
    const group = new THREE.Group();
    group.name = ${JSON.stringify(modelName)};

${meshDeclarations.join('\n')}
    return group;
}

export default createModel;
`;
    }

    /**
     * Serializes any active 3D scene hierarchy into a clean declarative React Three Fiber component (.tsx)
     */
    function serializeSceneGraphToR3F(rootGroup) {
        const rawName = state.currentModelName || 'SynthesizedModel';
        const componentName = rawName.replace(/[^a-zA-Z0-9]/g, '') || 'SynthoModel';
        const timestamp = new Date().toISOString();

        const elements = [];

        function traverseR3F(node, indent = '      ') {
            if (!node || node === rootModelGroup) {
                if (node && node.children) {
                    node.children.forEach(child => traverseR3F(child, indent));
                }
                return;
            }

            if (node.isMesh) {
                const name = node.name || 'Part';
                const px = Number((node.position.x || 0).toFixed(3));
                const py = Number((node.position.y || 0).toFixed(3));
                const pz = Number((node.position.z || 0).toFixed(3));
                const rx = Number((node.rotation.x || 0).toFixed(3));
                const ry = Number((node.rotation.y || 0).toFixed(3));
                const rz = Number((node.rotation.z || 0).toFixed(3));
                const sx = Number((node.scale.x || 1).toFixed(3));
                const sy = Number((node.scale.y || 1).toFixed(3));
                const sz = Number((node.scale.z || 1).toFixed(3));

                const props = [`name=${JSON.stringify(name)}`];
                if (px !== 0 || py !== 0 || pz !== 0) props.push(`position={[${px}, ${py}, ${pz}]}`);
                if (rx !== 0 || ry !== 0 || rz !== 0) props.push(`rotation={[${rx}, ${ry}, ${rz}]}`);
                if (sx !== 1 || sy !== 1 || sz !== 1) props.push(`scale={[${sx}, ${sy}, ${sz}]}`);
                props.push(`castShadow receiveShadow`);

                let geomTag = `<boxGeometry args={[1, 1, 1]} />`;
                const geom = node.geometry;
                if (geom) {
                    const geomType = geom.type || 'BufferGeometry';
                    const p = geom.parameters || {};
                    if (geomType.includes('Box') || geomType === 'BoxGeometry') {
                        geomTag = `<boxGeometry args={[${p.width ?? 1}, ${p.height ?? 1}, ${p.depth ?? 1}]} />`;
                    } else if (geomType.includes('Sphere') || geomType === 'SphereGeometry') {
                        geomTag = `<sphereGeometry args={[${p.radius ?? 0.5}, ${p.widthSegments ?? 32}, ${p.heightSegments ?? 16}]} />`;
                    } else if (geomType.includes('Cylinder') || geomType === 'CylinderGeometry') {
                        geomTag = `<cylinderGeometry args={[${p.radiusTop ?? 0.5}, ${p.radiusBottom ?? 0.5}, ${p.height ?? 1}, ${p.radialSegments ?? 32}]} />`;
                    } else if (geomType.includes('TorusKnot') || geomType === 'TorusKnotGeometry') {
                        geomTag = `<torusKnotGeometry args={[${p.radius ?? 0.4}, ${p.tube ?? 0.15}, ${p.tubularSegments ?? 64}, ${p.radialSegments ?? 16}]} />`;
                    } else if (geomType.includes('Torus') || geomType === 'TorusGeometry') {
                        geomTag = `<torusGeometry args={[${p.radius ?? 0.5}, ${p.tube ?? 0.2}, ${p.radialSegments ?? 16}, ${p.tubularSegments ?? 48}]} />`;
                    } else if (geomType.includes('Cone') || geomType === 'ConeGeometry') {
                        geomTag = `<coneGeometry args={[${p.radius ?? 0.5}, ${p.height ?? 1}, ${p.radialSegments ?? 32}]} />`;
                    } else if (geomType.includes('Octahedron') || geomType === 'OctahedronGeometry') {
                        geomTag = `<octahedronGeometry args={[${p.radius ?? 0.6}]} />`;
                    }
                }

                const mat = node.material;
                let colorStr = '#38bdf8';
                let roughness = 0.3;
                let metalness = 0.5;
                let clearcoat = 0.0;
                let wireframe = false;

                if (mat) {
                    if (mat.color && typeof mat.color.getHexString === 'function') {
                        colorStr = '#' + mat.color.getHexString();
                    }
                    if (typeof mat.roughness === 'number') roughness = Number(mat.roughness.toFixed(2));
                    if (typeof mat.metalness === 'number') metalness = Number(mat.metalness.toFixed(2));
                    if (typeof mat.clearcoat === 'number') clearcoat = Number(mat.clearcoat.toFixed(2));
                    if (mat.wireframe) wireframe = true;
                }

                const matProps = [`color="${colorStr}"`, `roughness={${roughness}}`, `metalness={${metalness}}`];
                if (clearcoat > 0) matProps.push(`clearcoat={${clearcoat}}`);
                if (wireframe) matProps.push(`wireframe`);

                elements.push(`${indent}<mesh ${props.join(' ')}>`);
                elements.push(`${indent}  ${geomTag}`);
                elements.push(`${indent}  <meshStandardMaterial ${matProps.join(' ')} />`);
                elements.push(`${indent}</mesh>`);
            } else if (node.isGroup || (node.children && node.children.length > 0)) {
                elements.push(`${indent}<group name=${JSON.stringify(node.name || 'Group')}>`);
                node.children.forEach(child => traverseR3F(child, indent + '  '));
                elements.push(`${indent}</group>`);
            }
        }

        const targetRoot = (rootModelGroup && rootModelGroup.children && rootModelGroup.children.length > 0) ? rootModelGroup : state.currentModel;
        if (targetRoot) {
            traverseR3F(targetRoot, '      ');
        }

        if (elements.length === 0) {
            elements.push(`      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>`);
            elements.push(`        <boxGeometry args={[1, 1, 1]} />`);
            elements.push(`        <meshStandardMaterial color="#38bdf8" roughness={0.2} metalness={0.8} />`);
            elements.push(`      </mesh>`);
        }

        return `/**
 * ${rawName} - React Three Fiber (R3F) Component
 * Exported by TesselForge Studio on ${timestamp}
 *
 * Usage:
 *   import { Canvas } from '@react-three/fiber';
 *   import { ${componentName} } from './${componentName}';
 *
 *   export default function Scene() {
 *     return (
 *       <Canvas shadows camera={{ position: [3, 2, 4], fov: 45 }}>
 *         <ambientLight intensity={0.6} />
 *         <directionalLight position={[5, 8, 5]} castShadow />
 *         <${componentName} />
 *       </Canvas>
 *     );
 *   }
 */

import React, { useRef } from 'react';
import * as THREE from 'three';

export interface ${componentName}Props {
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number] | number;
  [key: string]: any;
}

export function ${componentName}(props: ${componentName}Props) {
  const groupRef = useRef<THREE.Group>(null);

  return (
    <group ref={groupRef} {...props} dispose={null}>
${elements.join('\n')}
    </group>
  );
}

export default ${componentName};
`;
    }

    /**
     * Exports Standalone Interactive HTML 3D Web Viewer
     */
    function exportInteractiveHtmlViewer(baseSlug) {
        if (!THREE.GLTFExporter) {
            showNotification('GLTFExporter module missing for HTML bundling.');
            return;
        }

        const exporter = new THREE.GLTFExporter();
        exporter.parse(
            state.currentModel,
            (result) => {
                hideLoading();
                const glbBase64 = arrayBufferToBase64(result);
                const rawName = state.currentModelName || 'TesselForge 3D Model';
                const safeName = rawName.replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const triangles = state.metrics.triangleCount.toLocaleString();
                const vertices = state.metrics.vertexCount.toLocaleString();
                const meshes = state.metrics.meshCount.toLocaleString();

                const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${safeName} - TesselForge 3D Viewer</title>
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
        body {
            background-color: #0b0f19;
            color: #f1f5f9;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            overflow: hidden;
            width: 100vw;
            height: 100vh;
        }
        #canvas-container {
            width: 100%;
            height: 100%;
            position: absolute;
            top: 0;
            left: 0;
        }
        .hud-header {
            position: absolute;
            top: 16px;
            left: 16px;
            background: rgba(15, 23, 42, 0.85);
            backdrop-filter: blur(16px);
            border: 1px solid rgba(255, 255, 255, 0.12);
            border-radius: 10px;
            padding: 12px 18px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
            pointer-events: auto;
            z-index: 10;
        }
        .hud-title {
            font-size: 16px;
            font-weight: 700;
            color: #06b6d4;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .hud-subtitle {
            font-size: 11px;
            color: #94a3b8;
            margin-top: 2px;
        }
        .hud-controls {
            position: absolute;
            bottom: 16px;
            left: 50%;
            transform: translateX(-50%);
            background: rgba(15, 23, 42, 0.85);
            backdrop-filter: blur(16px);
            border: 1px solid rgba(255, 255, 255, 0.12);
            border-radius: 30px;
            padding: 6px 14px;
            display: flex;
            gap: 8px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
            z-index: 10;
        }
        .btn-ctrl {
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid rgba(255, 255, 255, 0.12);
            color: #f1f5f9;
            padding: 6px 14px;
            border-radius: 20px;
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.15s ease;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .btn-ctrl:hover {
            background: rgba(6, 182, 212, 0.25);
            border-color: #06b6d4;
            color: #fff;
        }
        .btn-ctrl.active {
            background: #06b6d4;
            color: #000;
            border-color: #06b6d4;
        }
        .stats-badge {
            position: absolute;
            top: 16px;
            right: 16px;
            background: rgba(15, 23, 42, 0.85);
            backdrop-filter: blur(16px);
            border: 1px solid rgba(255, 255, 255, 0.12);
            border-radius: 10px;
            padding: 10px 14px;
            font-family: monospace;
            font-size: 11px;
            color: #94a3b8;
            line-height: 1.5;
            z-index: 10;
        .stats-badge span { color: #06b6d4; font-weight: bold; }
    </style>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"><\/script>
    <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"><\/script>
    <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"><\/script>
    <script src="https://cdn.jsdelivr.net/npm/meshoptimizer@0.18.1/meshopt_decoder.js"><\/script>
</head>
<body>
    <div id="canvas-container"></div>
    <div class="hud-header">
        <div class="hud-title">⚡ ${safeName}</div>
        <div class="hud-subtitle">Exported from TesselForge 3D Studio</div>
    </div>
    <div class="stats-badge">
        Triangles: <span>${triangles}</span><br>
        Vertices: <span>${vertices}</span><br>
        Objects: <span>${meshes}</span>
    </div>
    <div class="hud-controls">
        <button id="btn-autorotate" class="btn-ctrl"><i data-lucide="rotate-cw"></i> Auto Rotate</button>
        <button id="btn-wireframe" class="btn-ctrl"><i data-lucide="box"></i> Wireframe</button>
        <button id="btn-reset" class="btn-ctrl"><i data-lucide="target"></i> Reset View</button>
    </div>

    <script>
        const GLB_BASE64 = "${glbBase64}";

        const container = document.getElementById('canvas-container');
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0b0f19);

        const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
        camera.position.set(5, 5, 5);

        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.2;
        renderer.outputEncoding = THREE.sRGBEncoding;
        container.appendChild(renderer.domElement);

        const controls = new THREE.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.05;

        const hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 1.2);
        scene.add(hemiLight);

        const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.8);
        dirLight1.position.set(10, 15, 10);
        scene.add(dirLight1);

        const dirLight2 = new THREE.DirectionalLight(0x06b6d4, 0.8);
        dirLight2.position.set(-10, -5, -10);
        scene.add(dirLight2);

        const gridGroup = new THREE.Group();
        const fineGrid = new THREE.GridHelper(20, 40, 0x06b6d4, 0x334155);
        if (fineGrid.material) { fineGrid.material.transparent = true; fineGrid.material.opacity = 0.85; fineGrid.material.depthWrite = false; }
        const medGrid = new THREE.GridHelper(100, 100, 0x06b6d4, 0x1e293b);
        if (medGrid.material) { medGrid.material.transparent = true; medGrid.material.opacity = 0.5; medGrid.material.depthWrite = false; }
        const macroGrid = new THREE.GridHelper(600, 60, 0x06b6d4, 0x0f172a);
        if (macroGrid.material) { macroGrid.material.transparent = true; macroGrid.material.opacity = 0.25; macroGrid.material.depthWrite = false; }
        gridGroup.add(fineGrid);
        gridGroup.add(medGrid);
        gridGroup.add(macroGrid);
        scene.add(gridGroup);

        let currentModel = null;
        let isWireframe = false;

        function base64ToArrayBuffer(base64) {
            const binary_string = window.atob(base64);
            const len = binary_string.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) {
                bytes[i] = binary_string.charCodeAt(i);
            }
            return bytes.buffer;
        }

        const loader = new THREE.GLTFLoader();
        if (typeof MeshoptDecoder !== 'undefined') {
            loader.setMeshoptDecoder(MeshoptDecoder);
        }
        const buffer = base64ToArrayBuffer(GLB_BASE64);
        loader.parse(buffer, '', (gltf) => {
            currentModel = gltf.scene;
            scene.add(currentModel);

            const box = new THREE.Box3().setFromObject(currentModel);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            currentModel.position.sub(center);

            const maxDim = Math.max(size.x, size.y, size.z);
            const fov = camera.fov * (Math.PI / 180);
            let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.8;
            camera.position.set(cameraZ * 0.8, cameraZ * 0.6, cameraZ);
            camera.lookAt(0, 0, 0);
            controls.target.set(0, 0, 0);
            controls.update();
        });

        const btnAutoRotate = document.getElementById('btn-autorotate');
        btnAutoRotate.addEventListener('click', () => {
            controls.autoRotate = !controls.autoRotate;
            btnAutoRotate.classList.toggle('active', controls.autoRotate);
        });

        const btnWireframe = document.getElementById('btn-wireframe');
        btnWireframe.addEventListener('click', () => {
            isWireframe = !isWireframe;
            btnWireframe.classList.toggle('active', isWireframe);
            if (currentModel) {
                currentModel.traverse((child) => {
                    if (child.isMesh && child.material) {
                        if (Array.isArray(child.material)) {
                            child.material.forEach(m => m.wireframe = isWireframe);
                        } else {
                            child.material.wireframe = isWireframe;
                        }
                    }
                });
            }
        });

        const btnReset = document.getElementById('btn-reset');
        btnReset.addEventListener('click', () => {
            if (currentModel) {
                const box = new THREE.Box3().setFromObject(currentModel);
                const size = box.getSize(new THREE.Vector3());
                const maxDim = Math.max(size.x, size.y, size.z);
                const fov = camera.fov * (Math.PI / 180);
                let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.8;
                camera.position.set(cameraZ * 0.8, cameraZ * 0.6, cameraZ);
                camera.lookAt(0, 0, 0);
                controls.target.set(0, 0, 0);
            }
        });

        window.addEventListener('resize', () => {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
        });

        function animate() {
            requestAnimationFrame(animate);
            controls.update();
            renderer.render(scene, camera);
        }
        animate();
    <\\/script>
</body>
</html>`.replace(/<\\\\\/script>/g, '</script>');

                const fileName = `${baseSlug}.html`;
                dispatchExportResult(fileName, 'html', { textContent: htmlContent });
            },
            (err) => handleExportError('HTML', err),
            { binary: true, embedImages: true, onlyVisible: true, truncateDrawRange: true }
        );
    }

    /**
     * Exports Procedural Three.js JavaScript Source Code
     */
    function exportProceduralScript(baseSlug) {
        let scriptCode = '';
        if (state.activeAsset && state.activeAsset.code) {
            scriptCode = state.activeAsset.code;
        } else if (codeEditorTextarea && codeEditorTextarea.value.trim()) {
            scriptCode = codeEditorTextarea.value.trim();
        }

        let outputContent = '';
        const timestamp = new Date().toISOString();
        const modelName = state.currentModelName || 'Procedural 3D Model';

        if (scriptCode) {
            outputContent = `/**
 * ${modelName} - Procedural Three.js 3D Model
 * Exported by TesselForge Studio on ${timestamp}
 *
 * Usage:
 *   import * as THREE from 'three';
 *   const model = createModel(THREE);
 *   scene.add(model);
 */

import * as THREE from 'three';

${scriptCode}

export default createModel;
`;
        } else {
            outputContent = serializeSceneGraphToProceduralCode(rootModelGroup || state.currentModel, 'js');
        }

        hideLoading();
        const fileName = `${baseSlug}.js`;
        dispatchExportResult(fileName, 'js', { textContent: outputContent });
    }

    /**
     * Exports Procedural TypeScript Source Code
     */
    function exportTypeScriptScript(baseSlug) {
        let scriptCode = '';
        if (state.activeAsset && state.activeAsset.code) {
            scriptCode = state.activeAsset.code;
        } else if (codeEditorTextarea && codeEditorTextarea.value.trim()) {
            scriptCode = codeEditorTextarea.value.trim();
        }

        let outputContent = '';
        const timestamp = new Date().toISOString();
        const modelName = state.currentModelName || 'Procedural 3D Model';

        if (scriptCode) {
            outputContent = `/**
 * ${modelName} - Procedural TypeScript Three.js Model
 * Exported by TesselForge Studio on ${timestamp}
 *
 * Usage:
 *   import * as THREE from 'three';
 *   const model = createModel(THREE);
 *   scene.add(model);
 */

import * as THREE from 'three';

${scriptCode}

export default createModel;
`;
        } else {
            outputContent = serializeSceneGraphToProceduralCode(rootModelGroup || state.currentModel, 'ts');
        }

        hideLoading();
        const fileName = `${baseSlug}.ts`;
        dispatchExportResult(fileName, 'ts', { textContent: outputContent });
    }

    /**
     * Exports React Three Fiber JSX/TSX Component
     */
    function exportReactThreeFiber(baseSlug) {
        const outputContent = serializeSceneGraphToR3F(rootModelGroup || state.currentModel);
        hideLoading();
        const fileName = `${baseSlug}.tsx`;
        dispatchExportResult(fileName, 'tsx', { textContent: outputContent });
    }

    /**
     * Multi-Format Exporter for 3D Models & Raw Web/Code Formats
     * Supports: GLB, GLTF, OBJ, STL, PLY, USDZ, HTML, JS, TS, TSX, JSON
     */
    function exportSceneToFormat(format = 'glb') {
        if (!state.currentModel) {
            showNotification('No active 3D model in scene to export.');
            return;
        }

        const rawName = state.currentModelName || 'tesselforge_model';
        const baseSlug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'tesselforge_model';
        const fmt = (format || 'glb').toLowerCase();

        switch (fmt) {
            case 'glb': {
                if (!THREE || !THREE.GLTFExporter) {
                    showNotification('GLTFExporter module missing from bundle.');
                    return;
                }
                showLoading('Exporting binary GLB...');
                const exporter = new THREE.GLTFExporter();
                exporter.parse(
                    state.currentModel,
                    (result) => {
                        hideLoading();
                        const base64 = arrayBufferToBase64(result);
                        const fileName = `${baseSlug}.glb`;
                        dispatchExportResult(fileName, 'glb', { glbBase64: base64, dataBase64: base64 });
                    },
                    (err) => handleExportError('GLB', err),
                    { binary: true, embedImages: true, onlyVisible: true, truncateDrawRange: true }
                );
                break;
            }

            case 'gltf': {
                if (!THREE || !THREE.GLTFExporter) {
                    showNotification('GLTFExporter module missing from bundle.');
                    return;
                }
                showLoading('Exporting JSON GLTF...');
                const exporter = new THREE.GLTFExporter();
                exporter.parse(
                    state.currentModel,
                    (result) => {
                        hideLoading();
                        const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
                        const fileName = `${baseSlug}.gltf`;
                        dispatchExportResult(fileName, 'gltf', { textContent: text });
                    },
                    (err) => handleExportError('GLTF', err),
                    { binary: false, embedImages: true, onlyVisible: true, truncateDrawRange: true }
                );
                break;
            }

            case 'obj': {
                if (!THREE || !THREE.OBJExporter) {
                    showNotification('OBJExporter module missing from bundle.');
                    return;
                }
                showLoading('Exporting Wavefront OBJ...');
                try {
                    const exporter = new THREE.OBJExporter();
                    const result = exporter.parse(state.currentModel);
                    hideLoading();
                    const fileName = `${baseSlug}.obj`;
                    dispatchExportResult(fileName, 'obj', { textContent: result });
                } catch (err) {
                    handleExportError('OBJ', err);
                }
                break;
            }

            case 'stl': {
                if (!THREE || !THREE.STLExporter) {
                    showNotification('STLExporter module missing from bundle.');
                    return;
                }
                showLoading('Exporting binary STL...');
                try {
                    const exporter = new THREE.STLExporter();
                    const result = exporter.parse(state.currentModel, { binary: true });
                    hideLoading();
                    const fileName = `${baseSlug}.stl`;
                    if (result instanceof DataView || result instanceof ArrayBuffer) {
                        const buffer = result instanceof DataView ? result.buffer : result;
                        dispatchExportResult(fileName, 'stl', { dataBase64: arrayBufferToBase64(buffer) });
                    } else {
                        dispatchExportResult(fileName, 'stl', { textContent: result });
                    }
                } catch (err) {
                    handleExportError('STL', err);
                }
                break;
            }

            case 'ply': {
                if (!THREE || !THREE.PLYExporter) {
                    showNotification('PLYExporter module missing from bundle.');
                    return;
                }
                showLoading('Exporting Polygon PLY...');
                try {
                    const exporter = new THREE.PLYExporter();
                    exporter.parse(
                        state.currentModel,
                        (result) => {
                            hideLoading();
                            const fileName = `${baseSlug}.ply`;
                            if (result instanceof ArrayBuffer) {
                                dispatchExportResult(fileName, 'ply', { dataBase64: arrayBufferToBase64(result) });
                            } else {
                                dispatchExportResult(fileName, 'ply', { textContent: result });
                            }
                        },
                        { binary: true }
                    );
                } catch (err) {
                    handleExportError('PLY', err);
                }
                break;
            }

            case 'usdz': {
                if (!THREE || !THREE.USDZExporter) {
                    showNotification('USDZExporter module missing from bundle.');
                    return;
                }
                showLoading('Exporting Apple USDZ...');
                try {
                    const exporter = new THREE.USDZExporter();
                    exporter.parse(state.currentModel).then((result) => {
                        hideLoading();
                        const fileName = `${baseSlug}.usdz`;
                        const buf = (result instanceof Uint8Array || result instanceof ArrayBuffer)
                            ? (result instanceof Uint8Array ? result.buffer : result)
                            : new TextEncoder().encode(String(result)).buffer;
                        dispatchExportResult(fileName, 'usdz', { dataBase64: arrayBufferToBase64(buf) });
                    }).catch((err) => handleExportError('USDZ', err));
                } catch (err) {
                    handleExportError('USDZ', err);
                }
                break;
            }

            case 'html': {
                showLoading('Generating Standalone Interactive HTML Viewer...');
                exportInteractiveHtmlViewer(baseSlug);
                break;
            }

            case 'js': {
                showLoading('Exporting Procedural Three.js Script...');
                exportProceduralScript(baseSlug);
                break;
            }

            case 'ts': {
                showLoading('Exporting Procedural TypeScript Script...');
                exportTypeScriptScript(baseSlug);
                break;
            }

            case 'tsx': {
                showLoading('Exporting React Three Fiber Component...');
                exportReactThreeFiber(baseSlug);
                break;
            }

            case 'json': {
                showLoading('Exporting Three.js Scene JSON...');
                try {
                    const json = JSON.stringify(state.currentModel.toJSON(), null, 2);
                    hideLoading();
                    const fileName = `${baseSlug}.scene.json`;
                    dispatchExportResult(fileName, 'json', { textContent: json });
                } catch (err) {
                    handleExportError('JSON', err);
                }
                break;
            }

            default:
                exportSceneToFormat('glb');
                break;
        }
    }

    /**
     * Sub-Mesh Picking and Shift+Mouse Direct Canvas Manipulation System
     */
    function initMeshPicking() {
        if (!canvas) return;

        let isShiftCanvasDragging = false;
        let lastShiftMousePos = { x: 0, y: 0 };

        canvas.addEventListener('pointerdown', (e) => {
            pointerDownPos = { x: e.clientX, y: e.clientY };
            if (canvas && typeof canvas.focus === 'function') {
                canvas.focus();
            }

            if (e.shiftKey && selectedMesh && state.viewportMode === 'studio') {
                isShiftCanvasDragging = true;
                lastShiftMousePos = { x: e.clientX, y: e.clientY };
                if (controls) controls.enabled = false;
                try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
            }
        });

        canvas.addEventListener('pointermove', (e) => {
            if (!isShiftCanvasDragging || !selectedMesh || !camera || !THREE) return;
            const dx = e.clientX - lastShiftMousePos.x;
            const dy = e.clientY - lastShiftMousePos.y;
            lastShiftMousePos = { x: e.clientX, y: e.clientY };

            const mode = transformControls ? transformControls.getMode() : 'translate';

            if (mode === 'translate') {
                const camRight = new THREE.Vector3();
                const camUp = new THREE.Vector3();
                camera.matrixWorld.extractBasis(camRight, camUp, new THREE.Vector3());
                const dist = Math.max(1.0, camera.position.distanceTo(selectedMesh.position));
                const speed = 0.003 * dist;
                selectedMesh.position.addScaledVector(camRight, dx * speed);
                selectedMesh.position.addScaledVector(camUp, -dy * speed);
            } else if (mode === 'rotate') {
                selectedMesh.rotation.y += dx * 0.02;
            } else if (mode === 'scale') {
                const factor = Math.max(0.05, 1.0 - dy * 0.015);
                selectedMesh.scale.multiplyScalar(factor);
            }

            sanitizeObjectTransforms(selectedMesh);
            updateSelectedMeshHud();
            if (selectionBox && selectionBox.visible) selectionBox.update();
            updateTransformGizmoMatrix();
            requestRender();
        });

        const handlePointerEnd = (e) => {
            if (isShiftCanvasDragging) {
                isShiftCanvasDragging = false;
                if (controls) controls.enabled = true;
                try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
                if (selectedMesh) {
                    sanitizeObjectTransforms(selectedMesh);
                    syncSceneHierarchyToCode({ immediateHistory: true });
                }
                requestRender();
                return;
            }

            if (state.viewportMode !== 'studio') return; // Only active in Studio mode

            const dx = Math.abs(e.clientX - pointerDownPos.x);
            const dy = Math.abs(e.clientY - pointerDownPos.y);
            if (dx > 4 || dy > 4) return; // Ignore drag/orbit

            const rect = canvas.getBoundingClientRect();
            const mouse = new THREE.Vector2(
                ((e.clientX - rect.left) / rect.width) * 2 - 1,
                -((e.clientY - rect.top) / rect.height) * 2 + 1
            );

            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(mouse, camera);

            const targetGroup = rootModelGroup || state.currentModel;
            if (targetGroup) {
                const intersects = raycaster.intersectObjects(targetGroup.children, true);
                if (intersects.length > 0) {
                    const hit = intersects[0].object;
                    const now = Date.now();
                    const isDoubleClick = (now - lastClickTime < 350) && (lastClickedObject === hit);
                    lastClickTime = now;
                    lastClickedObject = hit;

                    if (isDoubleClick && hit.parent && hit.parent !== rootModelGroup && hit.parent !== scene) {
                        selectSubMesh(hit.parent);
                    } else {
                        selectSubMesh(hit);
                    }
                } else {
                    lastClickTime = 0;
                    lastClickedObject = null;
                    deselectSubMesh();
                }
            }
        };

        canvas.addEventListener('pointerup', handlePointerEnd);
        canvas.addEventListener('pointercancel', handlePointerEnd);
    }

    function selectSubMesh(object) {
        if (!object || state.viewportMode !== 'studio') return;
        selectedMesh = object;

        if (transformControls) {
            transformControls.attach(object);
            enableGizmoXRay(transformControls);
        }

        if (canvas && typeof canvas.focus === 'function') {
            canvas.focus();
        }

        // Cyan Selection Outline (BoxHelper)
        if (THREE && scene) {
            if (!selectionBox) {
                selectionBox = new THREE.BoxHelper(object, 0x06b6d4);
                scene.add(selectionBox);
            } else {
                selectionBox.setFromObject(object);
                selectionBox.visible = true;
            }
        }

        updateSelectedMeshHud();
        updateRefinementTargetPill();
        updateFloatingBadge();
        updateMaterialStudioUI();
        syncViewportSelectionToCode(object.name);

        // Sync Scene Tree selection highlight
        if (sceneTree) {
            sceneTree.querySelectorAll('.scene-tree-node').forEach(node => {
                if (node.__threeObject === object || (object.name && node.getAttribute('data-mesh-name') === object.name)) {
                    node.classList.add('selected');
                } else {
                    node.classList.remove('selected');
                }
            });
        }

        postMessage({
            type: 'meshSelected',
            meshName: object.name || 'unnamed_mesh',
            position: [object.position.x, object.position.y, object.position.z],
            rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
            scale: [object.scale.x, object.scale.y, object.scale.z]
        });

        requestRender();
        log('info', `Selected sub-mesh: ${object.name || object.type || 'Object3D'}`);
    }

    function deselectSubMesh() {
        selectedMesh = null;
        if (transformControls) {
            transformControls.detach();
        }
        if (selectionBox) {
            selectionBox.visible = false;
        }
        const badge = document.getElementById('submesh-floating-badge');
        if (badge) badge.classList.add('hidden');
        if (sceneTree) {
            sceneTree.querySelectorAll('.scene-tree-node').forEach(node => node.classList.remove('selected'));
        }
        updateSelectedMeshHud();
        updateRefinementTargetPill();
        updateMaterialStudioUI();
        requestRender();
    }

    function callLucideIcons() { if (typeof lucide !== "undefined") { setTimeout(() => lucide.createIcons(), 50); } }

    function updateFloatingBadge() {
        const badge = document.getElementById('submesh-floating-badge');
        if (!badge) return;

        if (!selectedMesh || state.viewportMode !== 'studio' || !camera || !renderer || !THREE) {
            badge.classList.add('hidden');
            return;
        }

        const box = new THREE.Box3().setFromObject(selectedMesh);
        const center = new THREE.Vector3();
        box.getCenter(center);
        center.y = box.max.y; // Pin at apex of object

        const projected = center.clone().project(camera);

        if (projected.z > 1 || projected.z < -1) {
            badge.classList.add('hidden');
            return;
        }

        const width = container.clientWidth || window.innerWidth;
        const height = container.clientHeight || window.innerHeight;

        const screenX = (projected.x * 0.5 + 0.5) * width;
        const screenY = (-projected.y * 0.5 + 0.5) * height;

        badge.style.left = `${Math.round(screenX)}px`;
        badge.style.top = `${Math.round(screenY)}px`;

        const nameEl = document.getElementById('badge-mesh-name');
        const typeEl = document.getElementById('badge-mesh-type');
        if (nameEl) nameEl.textContent = selectedMesh.name || 'unnamed_submesh';
        if (typeEl) typeEl.textContent = selectedMesh.isGroup ? 'Group' : 'Mesh';

        badge.classList.remove('hidden');
    }

    function updateRefinementTargetPill() {
        const targetPill = document.getElementById('refine-target-pill');
        const targetName = document.getElementById('refine-target-name');
        if (!targetPill) return;

        if (selectedMesh && selectedMesh.name) {
            targetPill.classList.remove('hidden');
            if (targetName) targetName.textContent = selectedMesh.name;
        } else {
            targetPill.classList.add('hidden');
        }
    }

    function updateSelectedMeshHud() {
        const nameEl = document.getElementById('selected-mesh-name');
        const dimEl = document.getElementById('selected-mesh-dimensions');

        const sliderPosX = document.getElementById('slider-pos-x');
        const inputPosX = document.getElementById('input-pos-x');
        const sliderPosY = document.getElementById('slider-pos-y');
        const inputPosY = document.getElementById('input-pos-y');
        const sliderPosZ = document.getElementById('slider-pos-z');
        const inputPosZ = document.getElementById('input-pos-z');

        const sliderRotX = document.getElementById('slider-rot-x');
        const inputRotX = document.getElementById('input-rot-x');
        const sliderRotY = document.getElementById('slider-rot-y');
        const inputRotY = document.getElementById('input-rot-y');
        const sliderRotZ = document.getElementById('slider-rot-z');
        const inputRotZ = document.getElementById('input-rot-z');

        const sliderScaleX = document.getElementById('slider-scale-x');
        const inputScaleX = document.getElementById('input-scale-x');
        const sliderScaleY = document.getElementById('slider-scale-y');
        const inputScaleY = document.getElementById('input-scale-y');
        const sliderScaleZ = document.getElementById('slider-scale-z');
        const inputScaleZ = document.getElementById('input-scale-z');

        const selPhysicsType = document.getElementById('select-physics-type');
        const selPhysicsCollider = document.getElementById('select-physics-collider');
        const inputPhysicsMass = document.getElementById('input-physics-mass');
        const sliderPhysicsRestitution = document.getElementById('slider-physics-restitution');
        const labelPhysicsRestitution = document.getElementById('label-physics-restitution');
        const sliderPhysicsFriction = document.getElementById('slider-physics-friction');
        const labelPhysicsFriction = document.getElementById('label-physics-friction');

        if (!selectedMesh) {
            if (nameEl) nameEl.textContent = 'None (click mesh)';
            if (dimEl) dimEl.textContent = '0.00 × 0.00 × 0.00 m';

            if (sliderPosX) sliderPosX.value = 0.0;
            if (inputPosX) inputPosX.value = 0.0;
            if (sliderPosY) sliderPosY.value = 0.0;
            if (inputPosY) inputPosY.value = 0.0;
            if (sliderPosZ) sliderPosZ.value = 0.0;
            if (inputPosZ) inputPosZ.value = 0.0;

            if (sliderRotX) sliderRotX.value = 0;
            if (inputRotX) inputRotX.value = 0;
            if (sliderRotY) sliderRotY.value = 0;
            if (inputRotY) inputRotY.value = 0;
            if (sliderRotZ) sliderRotZ.value = 0;
            if (inputRotZ) inputRotZ.value = 0;

            if (sliderScaleX) sliderScaleX.value = 1.0;
            if (inputScaleX) inputScaleX.value = 1.0;
            if (sliderScaleY) sliderScaleY.value = 1.0;
            if (inputScaleY) inputScaleY.value = 1.0;
            if (sliderScaleZ) sliderScaleZ.value = 1.0;
            if (inputScaleZ) inputScaleZ.value = 1.0;

            if (selPhysicsType) selPhysicsType.value = 'none';
            if (selPhysicsCollider) selPhysicsCollider.value = 'auto';
            if (inputPhysicsMass) inputPhysicsMass.value = 1.0;
            if (sliderPhysicsRestitution) sliderPhysicsRestitution.value = 0.3;
            if (labelPhysicsRestitution) labelPhysicsRestitution.textContent = '0.3';
            if (sliderPhysicsFriction) sliderPhysicsFriction.value = 0.5;
            if (labelPhysicsFriction) labelPhysicsFriction.textContent = '0.5';
            return;
        }

        const name = selectedMesh.name || selectedMesh.type || 'Sub-Mesh';
        if (nameEl) nameEl.textContent = name;

        // Shape selector sync
        const selShape = document.getElementById('select-submesh-shape');
        if (selShape && selectedMesh.geometry) {
            const geomType = selectedMesh.geometry.type || '';
            if (geomType.includes('Box')) selShape.value = 'box';
            else if (geomType.includes('Sphere')) selShape.value = 'sphere';
            else if (geomType.includes('Cylinder')) selShape.value = 'cylinder';
            else if (geomType.includes('Cone')) selShape.value = 'cone';
            else if (geomType.includes('Torus')) selShape.value = 'torus';
            else if (geomType.includes('Plane')) selShape.value = 'plane';
        }

        // Position inputs sync
        const px = Number(selectedMesh.position.x.toFixed(2));
        const py = Number(selectedMesh.position.y.toFixed(2));
        const pz = Number(selectedMesh.position.z.toFixed(2));

        if (sliderPosX && document.activeElement !== sliderPosX) sliderPosX.value = Math.min(10, Math.max(-10, px));
        if (inputPosX && document.activeElement !== inputPosX) inputPosX.value = px;
        if (sliderPosY && document.activeElement !== sliderPosY) sliderPosY.value = Math.min(15, Math.max(-5, py));
        if (inputPosY && document.activeElement !== inputPosY) inputPosY.value = py;
        if (sliderPosZ && document.activeElement !== sliderPosZ) sliderPosZ.value = Math.min(10, Math.max(-10, pz));
        if (inputPosZ && document.activeElement !== inputPosZ) inputPosZ.value = pz;

        // Rotation inputs sync
        const rx = Math.round(selectedMesh.rotation.x * (180 / Math.PI)) % 360;
        const ry = Math.round(selectedMesh.rotation.y * (180 / Math.PI)) % 360;
        const rz = Math.round(selectedMesh.rotation.z * (180 / Math.PI)) % 360;

        const normRx = (rx < 0 ? rx + 360 : rx);
        const normRy = (ry < 0 ? ry + 360 : ry);
        const normRz = (rz < 0 ? rz + 360 : rz);

        if (sliderRotX && document.activeElement !== sliderRotX) sliderRotX.value = normRx;
        if (inputRotX && document.activeElement !== inputRotX) inputRotX.value = rx;
        if (sliderRotY && document.activeElement !== sliderRotY) sliderRotY.value = normRy;
        if (inputRotY && document.activeElement !== inputRotY) inputRotY.value = ry;
        if (sliderRotZ && document.activeElement !== sliderRotZ) sliderRotZ.value = normRz;
        if (inputRotZ && document.activeElement !== inputRotZ) inputRotZ.value = rz;

        // Dimension calculation
        if (THREE) {
            const box = new THREE.Box3().setFromObject(selectedMesh);
            if (!box.isEmpty() && dimEl) {
                const size = box.getSize(new THREE.Vector3());
                dimEl.textContent = `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} m`;
            }
        }

        // Scale inputs sync
        const sx = Number(selectedMesh.scale.x.toFixed(2));
        const sy = Number(selectedMesh.scale.y.toFixed(2));
        const sz = Number(selectedMesh.scale.z.toFixed(2));

        if (sliderScaleX && document.activeElement !== sliderScaleX) sliderScaleX.value = Math.min(5, Math.max(0.1, sx));
        if (inputScaleX && document.activeElement !== inputScaleX) inputScaleX.value = sx;
        if (sliderScaleY && document.activeElement !== sliderScaleY) sliderScaleY.value = Math.min(5, Math.max(0.1, sy));
        if (inputScaleY && document.activeElement !== inputScaleY) inputScaleY.value = sy;
        if (sliderScaleZ && document.activeElement !== sliderScaleZ) sliderScaleZ.value = Math.min(5, Math.max(0.1, sz));
        if (inputScaleZ && document.activeElement !== inputScaleZ) inputScaleZ.value = sz;

        // Physics values sync
        if (!selectedMesh.userData) selectedMesh.userData = {};
        if (!selectedMesh.userData.physics) {
            selectedMesh.userData.physics = {
                bodyType: 'none',
                collider: 'auto',
                mass: 1.0,
                restitution: 0.3,
                friction: 0.5
            };
        }

        const phys = selectedMesh.userData.physics;
        if (selPhysicsType && document.activeElement !== selPhysicsType) selPhysicsType.value = phys.bodyType || 'none';
        if (selPhysicsCollider && document.activeElement !== selPhysicsCollider) selPhysicsCollider.value = phys.collider || 'auto';
        if (inputPhysicsMass && document.activeElement !== inputPhysicsMass) inputPhysicsMass.value = phys.mass || 1.0;
        if (sliderPhysicsRestitution && document.activeElement !== sliderPhysicsRestitution) sliderPhysicsRestitution.value = phys.restitution !== undefined ? phys.restitution : 0.3;
        if (labelPhysicsRestitution) labelPhysicsRestitution.textContent = String(sliderPhysicsRestitution ? sliderPhysicsRestitution.value : 0.3);
        if (sliderPhysicsFriction && document.activeElement !== sliderPhysicsFriction) sliderPhysicsFriction.value = phys.friction !== undefined ? phys.friction : 0.5;
        if (labelPhysicsFriction) labelPhysicsFriction.textContent = String(sliderPhysicsFriction ? sliderPhysicsFriction.value : 0.5);
    }

    function setGizmoMode(mode) {
        if (!transformControls) return;
        transformControls.setMode(mode);
        enableGizmoXRay(transformControls);

        const btnTranslate = document.getElementById('btn-gizmo-translate');
        const btnRotate = document.getElementById('btn-gizmo-rotate');
        const btnScale = document.getElementById('btn-gizmo-scale');

        if (btnTranslate) btnTranslate.classList.toggle('active', mode === 'translate');
        if (btnRotate) btnRotate.classList.toggle('active', mode === 'rotate');
        if (btnScale) btnScale.classList.toggle('active', mode === 'scale');
        requestRender();
    }

    /**
     * Bidirectional Code <-> Viewport Highlighting
     */
    function syncViewportSelectionToCode(meshName) {
        if (!meshName || !codeEditorTextarea) return;
        const code = codeEditorTextarea.value;
        if (!code) return;

        const searchPatterns = [
            `name = "${meshName}"`,
            `name = '${meshName}'`,
            `"${meshName}"`,
            `'${meshName}'`,
            meshName
        ];

        let foundIndex = -1;
        let matchLength = meshName.length;

        for (const pat of searchPatterns) {
            const idx = code.indexOf(pat);
            if (idx !== -1) {
                foundIndex = idx;
                matchLength = pat.length;
                break;
            }
        }

        if (foundIndex !== -1) {
            codeEditorTextarea.focus();
            codeEditorTextarea.setSelectionRange(foundIndex, foundIndex + matchLength);
            const linesBefore = code.substring(0, foundIndex).split('\n').length;
            const lineHeight = 18;
            codeEditorTextarea.scrollTop = Math.max(0, (linesBefore - 3) * lineHeight);
        }
    }

    function initBidirectionalCodeSync() {
        if (!codeEditorTextarea) return;

        const handleCursorMove = () => {
            if (!state.currentModel) return;
            const cursorPos = codeEditorTextarea.selectionStart;
            const code = codeEditorTextarea.value;
            if (!code) return;

            const start = Math.max(0, cursorPos - 60);
            const end = Math.min(code.length, cursorPos + 60);
            const snippet = code.substring(start, end);

            const matches = snippet.match(/["']([a-zA-Z0-9_-]+)["']/g);
            if (matches) {
                for (const m of matches) {
                    const cleanName = m.replace(/["']/g, '');
                    let foundObj = null;
                    state.currentModel.traverse((child) => {
                        if (!foundObj && child.name && child.name.toLowerCase() === cleanName.toLowerCase()) {
                            foundObj = child;
                        }
                    });

                    if (foundObj && foundObj !== pulsedMesh) {
                        pulseMeshHighlight(foundObj);
                        break;
                    }
                }
            }
        };

        codeEditorTextarea.addEventListener('keyup', handleCursorMove);
        codeEditorTextarea.addEventListener('click', handleCursorMove);
    }

    function pulseMeshHighlight(mesh) {
        if (!mesh || !mesh.isMesh || !mesh.material) return;
        if (pulseRestoreTimer) {
            clearTimeout(pulseRestoreTimer);
            if (pulsedMesh && pulsedMesh.material && originalEmissive) {
                const mat = Array.isArray(pulsedMesh.material) ? pulsedMesh.material[0] : pulsedMesh.material;
                if (mat && mat.emissive) {
                    mat.emissive.copy(originalEmissive);
                    mat.emissiveIntensity = originalEmissiveIntensity;
                    mat.needsUpdate = true;
                }
            }
        }

        pulsedMesh = mesh;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (!mat || !mat.emissive) return;

        originalEmissive = mat.emissive.clone();
        originalEmissiveIntensity = mat.emissiveIntensity || 1;

        mat.emissive.setHex(0x38bdf8);
        mat.emissiveIntensity = 0.8;
        mat.needsUpdate = true;

        pulseRestoreTimer = setTimeout(() => {
            if (mesh && mat && originalEmissive) {
                mat.emissive.copy(originalEmissive);
                mat.emissiveIntensity = originalEmissiveIntensity;
                mat.needsUpdate = true;
            }
            pulsedMesh = null;
        }, 800);
    }

    /**
     * Collapsible Side Drawer (Scene Outliner + Asset Library)
     */
    function toggleSideDrawer(forceState) {
        if (!sideDrawer) return;
        let collapsed;
        if (typeof forceState === 'boolean') {
            collapsed = !forceState;
            sideDrawer.classList.toggle('collapsed', collapsed);
        } else {
            collapsed = sideDrawer.classList.toggle('collapsed');
        }
        if (btnToggleDrawer) {
            btnToggleDrawer.classList.toggle('drawer-open', !collapsed);
        }
        const backdrop = document.getElementById('drawer-backdrop');
        if (backdrop) {
            backdrop.classList.toggle('hidden', collapsed);
        }
    }

    function initSideDrawer() {
        // Toggle button & Mobile Backdrop
        if (btnToggleDrawer) {
            btnToggleDrawer.addEventListener('click', () => toggleSideDrawer());
        }
        const backdrop = document.getElementById('drawer-backdrop');
        if (backdrop) {
            backdrop.addEventListener('click', () => toggleSideDrawer(false));
        }

        // Drawer Tabs [Scene, Material, Library]
        function switchDrawerTab(tab) {
            if (drawerTabScene) drawerTabScene.classList.toggle('active', tab === 'scene');
            if (drawerTabMaterial) drawerTabMaterial.classList.toggle('active', tab === 'material');
            if (drawerTabLibrary) drawerTabLibrary.classList.toggle('active', tab === 'library');

            if (drawerPanelScene) {
                drawerPanelScene.classList.toggle('hidden', tab !== 'scene');
                drawerPanelScene.classList.toggle('active', tab === 'scene');
            }
            if (drawerPanelMaterial) {
                drawerPanelMaterial.classList.toggle('hidden', tab !== 'material');
                drawerPanelMaterial.classList.toggle('active', tab === 'material');
                if (tab === 'material') {
                    updateMaterialStudioUI();
                }
            }
            if (drawerPanelLibrary) {
                drawerPanelLibrary.classList.toggle('hidden', tab !== 'library');
                drawerPanelLibrary.classList.toggle('active', tab === 'library');
            }
        }

        if (drawerTabScene) drawerTabScene.addEventListener('click', () => switchDrawerTab('scene'));
        if (drawerTabMaterial) drawerTabMaterial.addEventListener('click', () => switchDrawerTab('material'));
        if (drawerTabLibrary) drawerTabLibrary.addEventListener('click', () => switchDrawerTab('library'));

        // Refresh button
        if (btnSceneRefresh) {
            btnSceneRefresh.addEventListener('click', () => refreshSceneTree());
        }

        // Outliner Action Bar Buttons
        const btnAddPrim = document.getElementById('btn-add-primitive');
        const addPrimMenu = document.getElementById('add-primitive-menu');
        const btnDupMesh = document.getElementById('btn-duplicate-mesh');
        const btnDelMesh = document.getElementById('btn-delete-mesh');

        if (btnAddPrim && addPrimMenu) {
            btnAddPrim.addEventListener('click', (e) => {
                e.stopPropagation();
                addPrimMenu.classList.toggle('hidden');
            });

            document.addEventListener('click', (e) => {
                if (!addPrimMenu.contains(e.target) && e.target !== btnAddPrim) {
                    addPrimMenu.classList.add('hidden');
                }
            });

            const primBtns = addPrimMenu.querySelectorAll('.btn-primitive');
            primBtns.forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const pType = btn.getAttribute('data-primitive') || 'box';
                    addPrimitiveToScene(pType);
                });
            });
        }

        if (btnDupMesh) {
            btnDupMesh.addEventListener('click', () => duplicateSelectedMesh());
        }

        if (btnDelMesh) {
            btnDelMesh.addEventListener('click', () => deleteSelectedMesh());
        }

        // Right-edge resize handle for drawer width
        if (drawerResizeHandle && sideDrawer) {
            let isResizing = false;
            let startX = 0;
            let startWidth = 0;

            drawerResizeHandle.addEventListener('pointerdown', (e) => {
                isResizing = true;
                startX = e.clientX;
                startWidth = sideDrawer.offsetWidth;
                drawerResizeHandle.classList.add('active');
                document.body.style.cursor = 'ew-resize';
                document.body.style.userSelect = 'none';
                try { drawerResizeHandle.setPointerCapture(e.pointerId); } catch (_) {}
            });

            drawerResizeHandle.addEventListener('pointermove', (e) => {
                if (!isResizing) return;
                const delta = e.clientX - startX;
                const newWidth = Math.max(200, Math.min(420, startWidth + delta));
                sideDrawer.style.width = `${newWidth}px`;
            });

            const stopResize = (e) => {
                if (!isResizing) return;
                isResizing = false;
                drawerResizeHandle.classList.remove('active');
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                try {
                    if (e && e.pointerId && drawerResizeHandle.hasPointerCapture(e.pointerId)) {
                        drawerResizeHandle.releasePointerCapture(e.pointerId);
                    }
                } catch (_) {}
            };

            drawerResizeHandle.addEventListener('pointerup', stopResize);
            drawerResizeHandle.addEventListener('pointercancel', stopResize);
        }
    }

    /**
     * Scene Composition & Primitive Spawning Engine
     */
    function addPrimitiveToScene(type) {
        if (!THREE) return;

        const geom = getPooledPrimitiveGeometry(type);
        let defaultY = 0.5;

        switch (type) {
            case 'box':
            case 'sphere':
            case 'cylinder':
            case 'cone':
            case 'torus':
                defaultY = 0.5;
                break;
            case 'plane':
                defaultY = 0.0;
                break;
            default:
                defaultY = 0.5;
                break;
        }

        const colors = [0x38bdf8, 0xa855f7, 0x3b82f6, 0x10b981, 0xf59e0b, 0xec4899];
        const color = colors[Math.floor(Math.random() * colors.length)];
        const mat = new THREE.MeshStandardMaterial({
            color,
            roughness: 0.35,
            metalness: 0.25
        });

        const mesh = new THREE.Mesh(geom, mat);
        if (type === 'plane') {
            mesh.rotation.x = -Math.PI / 2;
        } else {
            mesh.position.y = defaultY;
        }

        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.name = `${type}_${Math.floor(Math.random() * 9000 + 1000)}`;

        // Attach Physics Metadata
        mesh.userData = {
            physics: {
                bodyType: type === 'plane' ? 'static' : 'dynamic',
                collider: type === 'plane' ? 'box' : (type === 'sphere' ? 'sphere' : (type === 'cylinder' ? 'cylinder' : 'box')),
                mass: type === 'plane' ? 0.0 : 1.0,
                restitution: 0.3,
                friction: 0.5
            }
        };

        if (!state.currentModel) {
            const root = new THREE.Group();
            root.name = 'scene_root';
            if (rootModelGroup) rootModelGroup.add(root);
            state.currentModel = root;
        }

        const targetParent = (selectedMesh && selectedMesh.isGroup) ? selectedMesh : state.currentModel;
        targetParent.add(mesh);

        selectSubMesh(mesh);
        updateLiveMetrics(state.currentModel, state.knownByteSize);
        refreshSceneTree();
        syncSceneHierarchyToCode({ immediateHistory: true });
        requestRender();

        const addMenu = document.getElementById('add-primitive-menu');
        if (addMenu) addMenu.classList.add('hidden');

        showNotification(`Added ${type} "${mesh.name}" to scene.`, 'success');
        log('info', `Added primitive: ${mesh.name}`);
    }

    function deleteSelectedMesh() {
        if (!selectedMesh) {
            showNotification('No mesh selected to remove.', 'warn');
            return;
        }

        const target = selectedMesh;
        const name = target.name || 'Selected Object';

        if (target === state.currentModel) {
            clearCurrentModel();
            deselectSubMesh();
            updateLiveMetrics(null, 0);
            refreshSceneTree();
            syncSceneHierarchyToCode({ immediateHistory: true });
            requestRender();
            showNotification('Cleared entire scene.', 'info');
            return;
        }

        if (target.parent) {
            target.parent.remove(target);
        }

        disposeHierarchy(target);
        deselectSubMesh();
        updateLiveMetrics(state.currentModel, state.knownByteSize);
        refreshSceneTree();
        syncSceneHierarchyToCode({ immediateHistory: true });
        requestRender();

        showNotification(`Deleted "${name}" from scene.`, 'info');
        log('info', `Deleted mesh: ${name}`);
    }

    function duplicateSelectedMesh() {
        if (!selectedMesh) {
            showNotification('No mesh selected to duplicate.', 'warn');
            return;
        }

        if (!THREE) return;

        let clone = null;
        if (selectedMesh.isMesh) {
            const geom = selectedMesh.geometry || getPooledPrimitiveGeometry('box');
            const mat = selectedMesh.material ? (selectedMesh.material.clone ? selectedMesh.material.clone() : selectedMesh.material) : new THREE.MeshStandardMaterial();
            clone = new THREE.Mesh(geom, mat);
            clone.castShadow = true;
            clone.receiveShadow = true;
        } else if (selectedMesh.isGroup || selectedMesh.isObject3D) {
            clone = selectedMesh.clone(true);
        }

        if (!clone) return;

        clone.name = `${selectedMesh.name || 'part'}_copy`;
        clone.position.copy(selectedMesh.position).add(new THREE.Vector3(0.35, 0, 0.35));
        clone.rotation.copy(selectedMesh.rotation);
        clone.scale.copy(selectedMesh.scale);

        if (selectedMesh.userData && selectedMesh.userData.physics) {
            clone.userData = { physics: JSON.parse(JSON.stringify(selectedMesh.userData.physics)) };
        }

        const targetParent = selectedMesh.parent || state.currentModel;
        if (targetParent) {
            targetParent.add(clone);
        }

        selectSubMesh(clone);
        updateLiveMetrics(state.currentModel, state.knownByteSize);
        refreshSceneTree();
        syncSceneHierarchyToCode({ immediateHistory: true });
        requestRender();

        showNotification(`Duplicated "${selectedMesh.name}".`, 'success');
        log('info', `Duplicated mesh: ${clone.name}`);
    }

    /**
     * Interactive Position, Rotation, Scale, Alignment, Snapping, and Physics Controls
     */
    function initInspectorTransformAndPhysicsControls() {
        // Position Inputs
        const sliderPosX = document.getElementById('slider-pos-x');
        const inputPosX = document.getElementById('input-pos-x');
        const sliderPosY = document.getElementById('slider-pos-y');
        const inputPosY = document.getElementById('input-pos-y');
        const sliderPosZ = document.getElementById('slider-pos-z');
        const inputPosZ = document.getElementById('input-pos-z');

        const btnAlignGround = document.getElementById('btn-align-ground');
        const btnCenterOrigin = document.getElementById('btn-center-origin');
        const btnResetPos = document.getElementById('btn-reset-pos');

        // Rotation Inputs
        const sliderRotX = document.getElementById('slider-rot-x');
        const inputRotX = document.getElementById('input-rot-x');
        const sliderRotY = document.getElementById('slider-rot-y');
        const inputRotY = document.getElementById('input-rot-y');
        const sliderRotZ = document.getElementById('slider-rot-z');
        const inputRotZ = document.getElementById('input-rot-z');

        const btnRot90Y = document.getElementById('btn-rot-90-y');
        const btnResetRot = document.getElementById('btn-reset-rot');

        // Scale Inputs
        const sliderScaleX = document.getElementById('slider-scale-x');
        const inputScaleX = document.getElementById('input-scale-x');
        const sliderScaleY = document.getElementById('slider-scale-y');
        const inputScaleY = document.getElementById('input-scale-y');
        const sliderScaleZ = document.getElementById('slider-scale-z');
        const inputScaleZ = document.getElementById('input-scale-z');
        const toggleUniform = document.getElementById('toggle-uniform-scale');
        const btnResetScale = document.getElementById('btn-reset-scale');

        // Snap and Physics
        const btnToggleSnap = document.getElementById('btn-toggle-snap');
        const btnTogglePhysicsSim = document.getElementById('btn-toggle-physics-sim');

        const selPhysicsType = document.getElementById('select-physics-type');
        const selPhysicsCollider = document.getElementById('select-physics-collider');
        const inputPhysicsMass = document.getElementById('input-physics-mass');
        const sliderPhysicsRestitution = document.getElementById('slider-physics-restitution');
        const labelPhysicsRestitution = document.getElementById('label-physics-restitution');
        const sliderPhysicsFriction = document.getElementById('slider-physics-friction');
        const labelPhysicsFriction = document.getElementById('label-physics-friction');

        const btnHudDup = document.getElementById('btn-hud-duplicate');
        const btnHudDel = document.getElementById('btn-hud-delete');

        if (btnHudDup) btnHudDup.addEventListener('click', () => duplicateSelectedMesh());
        if (btnHudDel) btnHudDel.addEventListener('click', () => deleteSelectedMesh());

        // --- Shape & Geometry Switcher ---
        const selectSubmeshShape = document.getElementById('select-submesh-shape');
        if (selectSubmeshShape) {
            selectSubmeshShape.addEventListener('change', (e) => {
                if (!selectedMesh || !THREE) return;
                const shapeType = e.target.value;
                const newGeom = getPooledPrimitiveGeometry(shapeType);
                if (newGeom) {
                    selectedMesh.geometry = newGeom.clone ? newGeom.clone() : newGeom;
                    if (selectedMesh.userData && selectedMesh.userData.physics) {
                        selectedMesh.userData.physics.collider = shapeType === 'plane' ? 'box' : (shapeType === 'sphere' ? 'sphere' : (shapeType === 'cylinder' ? 'cylinder' : 'box'));
                    }
                    selectedMesh.updateMatrixWorld(true);
                    if (selectionBox && selectionBox.visible) selectionBox.update();
                    updateSelectedMeshHud();
                    updateLiveMetrics(state.currentModel, state.knownByteSize);
                    refreshSceneTree();
                    syncSceneHierarchyToCode({ immediateHistory: true });
                    requestRender();
                    showNotification(`Swapped geometry to ${shapeType.toUpperCase()}`, 'info');
                }
            });
        }

        // --- Position Manipulation ---
        function applyPosition(axis, val) {
            if (!selectedMesh) return;
            const num = Number(val);
            if (Number.isFinite(num)) {
                selectedMesh.position[axis] = num;
                sanitizeObjectTransforms(selectedMesh);
                selectedMesh.updateMatrixWorld(true);
                if (selectionBox && selectionBox.visible) selectionBox.update();
                updateTransformGizmoMatrix();
                updateSelectedMeshHud();
                syncSceneHierarchyToCode();
                requestRender();
            }
        }

        if (sliderPosX) sliderPosX.addEventListener('input', (e) => applyPosition('x', e.target.value));
        if (inputPosX) {
            inputPosX.addEventListener('input', (e) => applyPosition('x', e.target.value));
            inputPosX.addEventListener('change', (e) => applyPosition('x', e.target.value));
        }
        if (sliderPosY) sliderPosY.addEventListener('input', (e) => applyPosition('y', e.target.value));
        if (inputPosY) {
            inputPosY.addEventListener('input', (e) => applyPosition('y', e.target.value));
            inputPosY.addEventListener('change', (e) => applyPosition('y', e.target.value));
        }
        if (sliderPosZ) sliderPosZ.addEventListener('input', (e) => applyPosition('z', e.target.value));
        if (inputPosZ) {
            inputPosZ.addEventListener('input', (e) => applyPosition('z', e.target.value));
            inputPosZ.addEventListener('change', (e) => applyPosition('z', e.target.value));
        }

        // Quick Align to Ground (Y=0)
        if (btnAlignGround) {
            btnAlignGround.addEventListener('click', () => {
                if (!selectedMesh || !THREE) return;
                const box = new THREE.Box3().setFromObject(selectedMesh);
                if (!box.isEmpty()) {
                    const minY = box.min.y;
                    selectedMesh.position.y -= minY;
                    sanitizeObjectTransforms(selectedMesh);
                    selectedMesh.updateMatrixWorld(true);
                    if (selectionBox && selectionBox.visible) selectionBox.update();
                    updateTransformGizmoMatrix();
                    updateSelectedMeshHud();
                    syncSceneHierarchyToCode();
                    requestRender();
                    showNotification(`Aligned "${selectedMesh.name}" to ground.`, 'info');
                }
            });
        }

        // Center on X=0, Z=0
        if (btnCenterOrigin) {
            btnCenterOrigin.addEventListener('click', () => {
                if (!selectedMesh || !THREE) return;
                selectedMesh.position.x = 0;
                selectedMesh.position.z = 0;
                sanitizeObjectTransforms(selectedMesh);
                selectedMesh.updateMatrixWorld(true);
                if (selectionBox && selectionBox.visible) selectionBox.update();
                updateTransformGizmoMatrix();
                updateSelectedMeshHud();
                syncSceneHierarchyToCode();
                requestRender();
                showNotification(`Centered "${selectedMesh.name}" on origin.`, 'info');
            });
        }

        // Reset Pos
        if (btnResetPos) {
            btnResetPos.addEventListener('click', () => {
                if (!selectedMesh) return;
                selectedMesh.position.set(0, 0, 0);
                sanitizeObjectTransforms(selectedMesh);
                selectedMesh.updateMatrixWorld(true);
                if (selectionBox && selectionBox.visible) selectionBox.update();
                updateTransformGizmoMatrix();
                updateSelectedMeshHud();
                syncSceneHierarchyToCode();
                requestRender();
            });
        }

        // --- Rotation Manipulation ---
        function applyRotation(axis, deg) {
            if (!selectedMesh) return;
            const num = Number(deg);
            if (Number.isFinite(num)) {
                selectedMesh.rotation[axis] = (num * Math.PI) / 180;
                sanitizeObjectTransforms(selectedMesh);
                selectedMesh.updateMatrixWorld(true);
                if (selectionBox && selectionBox.visible) selectionBox.update();
                updateTransformGizmoMatrix();
                updateSelectedMeshHud();
                syncSceneHierarchyToCode();
                requestRender();
            }
        }

        if (sliderRotX) sliderRotX.addEventListener('input', (e) => applyRotation('x', e.target.value));
        if (inputRotX) {
            inputRotX.addEventListener('input', (e) => applyRotation('x', e.target.value));
            inputRotX.addEventListener('change', (e) => applyRotation('x', e.target.value));
        }
        if (sliderRotY) sliderRotY.addEventListener('input', (e) => applyRotation('y', e.target.value));
        if (inputRotY) {
            inputRotY.addEventListener('input', (e) => applyRotation('y', e.target.value));
            inputRotY.addEventListener('change', (e) => applyRotation('y', e.target.value));
        }
        if (sliderRotZ) sliderRotZ.addEventListener('input', (e) => applyRotation('z', e.target.value));
        if (inputRotZ) {
            inputRotZ.addEventListener('input', (e) => applyRotation('z', e.target.value));
            inputRotZ.addEventListener('change', (e) => applyRotation('z', e.target.value));
        }

        if (btnRot90Y) {
            btnRot90Y.addEventListener('click', () => {
                if (!selectedMesh) return;
                selectedMesh.rotation.y += Math.PI / 2;
                sanitizeObjectTransforms(selectedMesh);
                selectedMesh.updateMatrixWorld(true);
                if (selectionBox && selectionBox.visible) selectionBox.update();
                updateTransformGizmoMatrix();
                updateSelectedMeshHud();
                syncSceneHierarchyToCode();
                requestRender();
            });
        }

        if (btnResetRot) {
            btnResetRot.addEventListener('click', () => {
                if (!selectedMesh) return;
                selectedMesh.rotation.set(0, 0, 0);
                sanitizeObjectTransforms(selectedMesh);
                selectedMesh.updateMatrixWorld(true);
                if (selectionBox && selectionBox.visible) selectionBox.update();
                updateTransformGizmoMatrix();
                updateSelectedMeshHud();
                syncSceneHierarchyToCode();
                requestRender();
            });
        }

        // --- Scale Manipulation ---
        function applyScale(axis, value) {
            if (!selectedMesh) return;
            const v = Math.max(0.01, Number(value) || 1.0);
            const isUniform = toggleUniform && toggleUniform.checked;

            if (isUniform) {
                selectedMesh.scale.set(v, v, v);
            } else {
                selectedMesh.scale[axis] = v;
            }

            sanitizeObjectTransforms(selectedMesh);
            selectedMesh.updateMatrixWorld(true);
            if (selectionBox && selectionBox.visible) selectionBox.update();
            updateTransformGizmoMatrix();
            updateSelectedMeshHud();
            syncSceneHierarchyToCode();
            requestRender();
        }

        // X Scale
        if (sliderScaleX) sliderScaleX.addEventListener('input', (e) => applyScale('x', e.target.value));
        if (inputScaleX) {
            inputScaleX.addEventListener('input', (e) => applyScale('x', e.target.value));
            inputScaleX.addEventListener('change', (e) => applyScale('x', e.target.value));
        }

        // Y Scale
        if (sliderScaleY) sliderScaleY.addEventListener('input', (e) => applyScale('y', e.target.value));
        if (inputScaleY) {
            inputScaleY.addEventListener('input', (e) => applyScale('y', e.target.value));
            inputScaleY.addEventListener('change', (e) => applyScale('y', e.target.value));
        }

        // Z Scale
        if (sliderScaleZ) sliderScaleZ.addEventListener('input', (e) => applyScale('z', e.target.value));
        if (inputScaleZ) {
            inputScaleZ.addEventListener('input', (e) => applyScale('z', e.target.value));
            inputScaleZ.addEventListener('change', (e) => applyScale('z', e.target.value));
        }

        // Reset Scale
        if (btnResetScale) {
            btnResetScale.addEventListener('click', () => {
                if (selectedMesh) {
                    selectedMesh.scale.set(1, 1, 1);
                    sanitizeObjectTransforms(selectedMesh);
                    selectedMesh.updateMatrixWorld(true);
                    if (selectionBox && selectionBox.visible) selectionBox.update();
                    updateTransformGizmoMatrix();
                    updateSelectedMeshHud();
                    syncSceneHierarchyToCode();
                    requestRender();
                }
            });
        }

        // --- Grid Snapping Toggle ---
        if (btnToggleSnap) {
            btnToggleSnap.addEventListener('click', () => toggleSnapping());
        }

        // --- Physics Simulation Toggle & Reset ---
        if (btnTogglePhysicsSim) {
            btnTogglePhysicsSim.addEventListener('click', () => togglePhysicsSimulation());
        }
        const btnResetPhysicsSim = document.getElementById('btn-reset-physics-sim');
        if (btnResetPhysicsSim) {
            btnResetPhysicsSim.addEventListener('click', () => resetPhysicsSimulation());
        }

        // Physics Listeners
        function updatePhysicsProp(key, val) {
            if (!selectedMesh) return;
            if (!selectedMesh.userData) selectedMesh.userData = {};
            if (!selectedMesh.userData.physics) {
                selectedMesh.userData.physics = {
                    bodyType: 'none',
                    collider: 'auto',
                    mass: 1.0,
                    restitution: 0.3,
                    friction: 0.5
                };
            }
            selectedMesh.userData.physics[key] = val;
            syncSceneHierarchyToCode();
        }

        if (selPhysicsType) selPhysicsType.addEventListener('change', (e) => updatePhysicsProp('bodyType', e.target.value));
        if (selPhysicsCollider) selPhysicsCollider.addEventListener('change', (e) => updatePhysicsProp('collider', e.target.value));
        if (inputPhysicsMass) inputPhysicsMass.addEventListener('input', (e) => updatePhysicsProp('mass', Number(e.target.value) || 1.0));
        if (sliderPhysicsRestitution) {
            sliderPhysicsRestitution.addEventListener('input', (e) => {
                const val = Number(e.target.value);
                if (labelPhysicsRestitution) labelPhysicsRestitution.textContent = String(val);
                updatePhysicsProp('restitution', val);
            });
        }
        if (sliderPhysicsFriction) {
            sliderPhysicsFriction.addEventListener('input', (e) => {
                const val = Number(e.target.value);
                if (labelPhysicsFriction) labelPhysicsFriction.textContent = String(val);
                updatePhysicsProp('friction', val);
            });
        }
    }

    /**
     * AST Code Reverse-Sync Engine: Generates Three.js Procedural Code from the 3D Scene Graph
     */
    function generateProceduralScriptFromScene() {
        if (!state.currentModel) {
            return `// TesselForge Procedural 3D Scene\nfunction createModel(THREE) {\n    const group = new THREE.Group();\n    return group;\n}`;
        }

        const lines = [
            '// TesselForge Live Procedural 3D Scene',
            '// Generated with Bi-directional AST Code Reverse-Sync',
            'function createModel(THREE) {',
            '    const group = new THREE.Group();',
            ''
        ];

        let meshCount = 0;
        const usedVarNames = new Set(['group', 'THREE', 'scene']);
        state.currentModel.traverse((child) => {
            if (!child.isMesh) return;
            meshCount++;
            let baseVar = child.name ? child.name.replace(/[^a-zA-Z0-9_]/g, '_') : `mesh_${meshCount}`;
            if (!baseVar || /^[0-9]/.test(baseVar)) {
                baseVar = `mesh_${meshCount}_${baseVar}`;
            }
            let varName = baseVar;
            let suffix = 2;
            while (usedVarNames.has(varName)) {
                varName = `${baseVar}_${suffix++}`;
            }
            usedVarNames.add(varName);

            const geomType = child.geometry ? (child.geometry.type || 'BoxGeometry') : 'BoxGeometry';
            const mat = Array.isArray(child.material) ? (child.material[0] || {}) : (child.material || {});
            const colorHex = (mat.color && typeof mat.color.getHexString === 'function') ? '#' + mat.color.getHexString() : '#38bdf8';
            const roughness = mat.roughness !== undefined ? mat.roughness : 0.35;
            const metalness = mat.metalness !== undefined ? mat.metalness : 0.25;

            lines.push(`    // --- Sub-Mesh: ${String(child.name || varName).replace(/[\r\n]+/g, ' ')} ---`);
            
            // Geometry Constructor mapping
            let geomCall = 'new THREE.BoxGeometry(1, 1, 1)';
            if (geomType.includes('Sphere')) {
                geomCall = 'new THREE.SphereGeometry(0.5, 32, 24)';
            } else if (geomType.includes('Cylinder')) {
                geomCall = 'new THREE.CylinderGeometry(0.5, 0.5, 1, 32)';
            } else if (geomType.includes('Cone')) {
                geomCall = 'new THREE.ConeGeometry(0.5, 1, 32)';
            } else if (geomType.includes('Torus')) {
                geomCall = 'new THREE.TorusGeometry(0.5, 0.18, 16, 32)';
            } else if (geomType.includes('Plane')) {
                geomCall = 'new THREE.PlaneGeometry(4, 4)';
            } else if (THREE && typeof THREE[geomType] === 'function') {
                geomCall = `new THREE.${geomType}()`;
            }

            const hasPhysical = Boolean(
                mat.isMeshPhysicalMaterial ||
                (mat.clearcoat > 0) ||
                (mat.transmission > 0) ||
                (mat.ior !== undefined && mat.ior !== 1.5)
            );
            const matClass = hasPhysical ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial';

            const matProps = [
                `color: '${colorHex}'`,
                `roughness: ${roughness}`,
                `metalness: ${metalness}`
            ];
            if (mat.emissive && typeof mat.emissive.getHexString === 'function' && mat.emissive.getHex() > 0) {
                const emissiveHex = '#' + mat.emissive.getHexString();
                const emissiveIntensity = mat.emissiveIntensity !== undefined ? mat.emissiveIntensity : 1.0;
                matProps.push(`emissive: '${emissiveHex}'`);
                matProps.push(`emissiveIntensity: ${emissiveIntensity}`);
            }
            if (mat.wireframe) {
                matProps.push(`wireframe: true`);
            }
            if (THREE && mat.side === THREE.DoubleSide) {
                matProps.push(`side: THREE.DoubleSide`);
            } else if (THREE && mat.side === THREE.BackSide) {
                matProps.push(`side: THREE.BackSide`);
            }
            if (hasPhysical) {
                if (mat.clearcoat) matProps.push(`clearcoat: ${mat.clearcoat}`);
                if (mat.transmission) {
                    matProps.push(`transmission: ${mat.transmission}`);
                    matProps.push(`thickness: ${mat.thickness !== undefined ? mat.thickness : 0.5}`);
                }
                if (mat.ior && mat.ior !== 1.5) matProps.push(`ior: ${mat.ior}`);
            }

            lines.push(`    const geom_${varName} = ${geomCall};`);
            lines.push(`    const mat_${varName} = new THREE.${matClass}({`);
            lines.push(`        ${matProps.join(',\n        ')}`);
            lines.push(`    });`);

            lines.push(`    const ${varName} = new THREE.Mesh(geom_${varName}, mat_${varName});`);
            lines.push(`    ${varName}.name = ${JSON.stringify(child.name || varName)};`);
            lines.push(`    ${varName}.position.set(${Number(child.position.x.toFixed(3))}, ${Number(child.position.y.toFixed(3))}, ${Number(child.position.z.toFixed(3))});`);
            lines.push(`    ${varName}.rotation.set(${Number(child.rotation.x.toFixed(3))}, ${Number(child.rotation.y.toFixed(3))}, ${Number(child.rotation.z.toFixed(3))});`);
            lines.push(`    ${varName}.scale.set(${Number(child.scale.x.toFixed(3))}, ${Number(child.scale.y.toFixed(3))}, ${Number(child.scale.z.toFixed(3))});`);
            lines.push(`    ${varName}.castShadow = true;`);
            lines.push(`    ${varName}.receiveShadow = true;`);

            if (child.userData && child.userData.physics) {
                lines.push(`    ${varName}.userData = { physics: ${JSON.stringify(child.userData.physics)} };`);
            }

            lines.push(`    group.add(${varName});`);
            lines.push('');
        });

        lines.push('    return group;');
        lines.push('}');
        return lines.join('\n');
    }

    let isInternalCodeReverseSync = false;
    let historyDebounceTimer = null;
    function syncSceneHierarchyToCode(options = {}) {
        if (isInternalCodeReverseSync) return;
        const generatedScript = generateProceduralScriptFromScene();

        if (codeEditorTextarea && document.activeElement !== codeEditorTextarea) {
            codeEditorTextarea.value = generatedScript;
        }

        if (state.activeAsset) {
            state.activeAsset.code = generatedScript;
        }

        if (options.immediateHistory) {
            if (historyDebounceTimer) clearTimeout(historyDebounceTimer);
            historyManager.pushState(generatedScript);
        } else {
            if (historyDebounceTimer) clearTimeout(historyDebounceTimer);
            historyDebounceTimer = setTimeout(() => {
                historyManager.pushState(generatedScript);
            }, 300);
        }

        requestRender();
    }

    /**
     * Visual PBR Material Studio & Texture Tuning Event Wiring
     */
    function initMaterialStudio() {
        const inputMatColor = document.getElementById('input-mat-color');
        const inputMatColorHex = document.getElementById('input-mat-color-hex');
        const sliderMatRoughness = document.getElementById('slider-mat-roughness');
        const valMatRoughness = document.getElementById('val-mat-roughness');
        const sliderMatMetalness = document.getElementById('slider-mat-metalness');
        const valMatMetalness = document.getElementById('val-mat-metalness');

        const inputMatEmissive = document.getElementById('input-mat-emissive');
        const sliderMatEmissive = document.getElementById('slider-mat-emissive');
        const valMatEmissive = document.getElementById('val-mat-emissive');

        const selectMatSide = document.getElementById('select-mat-side');
        const toggleMatWireframe = document.getElementById('toggle-mat-wireframe');

        const sliderMatClearcoat = document.getElementById('slider-mat-clearcoat');
        const valMatClearcoat = document.getElementById('val-mat-clearcoat');
        const sliderMatTransmission = document.getElementById('slider-mat-transmission');
        const valMatTransmission = document.getElementById('val-mat-transmission');
        const sliderMatIor = document.getElementById('slider-mat-ior');
        const valMatIor = document.getElementById('val-mat-ior');

        // Base Color
        if (inputMatColor) {
            inputMatColor.addEventListener('input', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                const hex = e.target.value;
                if (inputMatColorHex) inputMatColorHex.value = hex;
                if (selectedMesh.material.color) {
                    selectedMesh.material.color.set(hex);
                    selectedMesh.material.needsUpdate = true;
                    syncSceneHierarchyToCode();
                }
            });
        }

        if (inputMatColorHex) {
            inputMatColorHex.addEventListener('change', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                let val = e.target.value.trim();
                if (!val.startsWith('#')) val = '#' + val;
                if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                    if (inputMatColor) inputMatColor.value = val;
                    if (selectedMesh.material.color) {
                        selectedMesh.material.color.set(val);
                        selectedMesh.material.needsUpdate = true;
                        syncSceneHierarchyToCode();
                    }
                }
            });
        }

        // Roughness
        if (sliderMatRoughness) {
            sliderMatRoughness.addEventListener('input', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                const v = Math.min(1.0, Math.max(0.0, Number(e.target.value) || 0.0));
                if (valMatRoughness) valMatRoughness.textContent = v.toFixed(2);
                selectedMesh.material.roughness = v;
                selectedMesh.material.needsUpdate = true;
                syncSceneHierarchyToCode();
            });
        }

        // Metalness
        if (sliderMatMetalness) {
            sliderMatMetalness.addEventListener('input', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                const v = Math.min(1.0, Math.max(0.0, Number(e.target.value) || 0.0));
                if (valMatMetalness) valMatMetalness.textContent = v.toFixed(2);
                selectedMesh.material.metalness = v;
                selectedMesh.material.needsUpdate = true;
                syncSceneHierarchyToCode();
            });
        }

        // Emissive
        if (inputMatEmissive) {
            inputMatEmissive.addEventListener('input', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                if (selectedMesh.material.emissive) {
                    selectedMesh.material.emissive.set(e.target.value);
                    selectedMesh.material.needsUpdate = true;
                    syncSceneHierarchyToCode();
                }
            });
        }

        if (sliderMatEmissive) {
            sliderMatEmissive.addEventListener('input', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                const v = Math.min(5.0, Math.max(0.0, Number(e.target.value) || 0.0));
                if (valMatEmissive) valMatEmissive.textContent = v.toFixed(1);
                selectedMesh.material.emissiveIntensity = v;
                selectedMesh.material.needsUpdate = true;
                syncSceneHierarchyToCode();
            });
        }

        // Side
        if (selectMatSide) {
            selectMatSide.addEventListener('change', (e) => {
                if (!selectedMesh || !selectedMesh.material || !THREE) return;
                const sideMap = { 'FrontSide': THREE.FrontSide, 'BackSide': THREE.BackSide, 'DoubleSide': THREE.DoubleSide };
                selectedMesh.material.side = sideMap[e.target.value] || THREE.FrontSide;
                selectedMesh.material.needsUpdate = true;
                syncSceneHierarchyToCode();
            });
        }

        // Wireframe
        if (toggleMatWireframe) {
            toggleMatWireframe.addEventListener('change', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                selectedMesh.material.wireframe = e.target.checked;
                selectedMesh.material.needsUpdate = true;
                syncSceneHierarchyToCode();
            });
        }

        function ensurePhysicalMaterial(mesh) {
            if (!mesh || !mesh.material || !THREE || !THREE.MeshPhysicalMaterial) {
                return mesh ? mesh.material : null;
            }
            const current = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
            if (!current || current.isMeshPhysicalMaterial) {
                return current;
            }
            const physParams = {
                name: current.name || '',
                color: current.color ? current.color.clone() : new THREE.Color(0x38bdf8),
                roughness: current.roughness !== undefined ? current.roughness : 0.35,
                metalness: current.metalness !== undefined ? current.metalness : 0.25,
                emissive: current.emissive ? current.emissive.clone() : new THREE.Color(0x000000),
                emissiveIntensity: current.emissiveIntensity !== undefined ? current.emissiveIntensity : 1.0,
                side: current.side !== undefined ? current.side : THREE.FrontSide,
                wireframe: !!current.wireframe,
                transparent: !!current.transparent,
                opacity: current.opacity !== undefined ? current.opacity : 1.0,
                depthWrite: current.depthWrite !== undefined ? current.depthWrite : true,
                flatShading: !!current.flatShading,
                vertexColors: !!current.vertexColors,
                envMapIntensity: current.envMapIntensity !== undefined ? current.envMapIntensity : 1.0,
                clearcoat: 0.0,
                transmission: 0.0,
                ior: 1.5,
                thickness: 0.5
            };
            const mapProps = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap', 'alphaMap'];
            mapProps.forEach((prop) => {
                if (current[prop]) physParams[prop] = current[prop];
            });
            const physMat = new THREE.MeshPhysicalMaterial(physParams);
            if (typeof current.dispose === 'function') {
                current.dispose();
            }
            if (Array.isArray(mesh.material)) {
                mesh.material[0] = physMat;
            } else {
                mesh.material = physMat;
            }
            return physMat;
        }

        // Clearcoat
        if (sliderMatClearcoat) {
            sliderMatClearcoat.addEventListener('input', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                const v = Math.min(1.0, Math.max(0.0, Number(e.target.value) || 0.0));
                if (valMatClearcoat) valMatClearcoat.textContent = v.toFixed(2);
                const physMat = ensurePhysicalMaterial(selectedMesh);
                if (!physMat) return;
                physMat.clearcoat = v;
                physMat.needsUpdate = true;
                syncSceneHierarchyToCode();
            });
        }

        // Transmission
        if (sliderMatTransmission) {
            sliderMatTransmission.addEventListener('input', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                const v = Math.min(1.0, Math.max(0.0, Number(e.target.value) || 0.0));
                if (valMatTransmission) valMatTransmission.textContent = v.toFixed(2);
                const physMat = ensurePhysicalMaterial(selectedMesh);
                if (!physMat) return;
                physMat.transmission = v;
                if (v > 0 && (!physMat.thickness || physMat.thickness <= 0)) {
                    physMat.thickness = 0.5;
                }
                physMat.needsUpdate = true;
                syncSceneHierarchyToCode();
            });
        }

        // IOR
        if (sliderMatIor) {
            sliderMatIor.addEventListener('input', (e) => {
                if (!selectedMesh || !selectedMesh.material) return;
                const v = Math.min(2.33, Math.max(1.0, Number(e.target.value) || 1.5));
                if (valMatIor) valMatIor.textContent = v.toFixed(2);
                const physMat = ensurePhysicalMaterial(selectedMesh);
                if (!physMat) return;
                physMat.ior = v;
                physMat.needsUpdate = true;
                syncSceneHierarchyToCode();
            });
        }
    }

    function updateMaterialStudioUI() {
        const badge = document.getElementById('mat-target-badge');
        const emptyState = document.getElementById('mat-no-selection');
        const controlsGroup = document.getElementById('mat-controls-group');

        if (!selectedMesh || !selectedMesh.material) {
            if (badge) badge.textContent = 'None';
            if (emptyState) emptyState.classList.remove('hidden');
            if (controlsGroup) controlsGroup.classList.add('hidden');
            return;
        }

        const mat = selectedMesh.material;
        if (badge) badge.textContent = selectedMesh.name || 'Sub-Mesh';
        if (emptyState) emptyState.classList.add('hidden');
        if (controlsGroup) controlsGroup.classList.remove('hidden');

        const inputMatColor = document.getElementById('input-mat-color');
        const inputMatColorHex = document.getElementById('input-mat-color-hex');
        const sliderMatRoughness = document.getElementById('slider-mat-roughness');
        const valMatRoughness = document.getElementById('val-mat-roughness');
        const sliderMatMetalness = document.getElementById('slider-mat-metalness');
        const valMatMetalness = document.getElementById('val-mat-metalness');

        const inputMatEmissive = document.getElementById('input-mat-emissive');
        const sliderMatEmissive = document.getElementById('slider-mat-emissive');
        const valMatEmissive = document.getElementById('val-mat-emissive');

        const selectMatSide = document.getElementById('select-mat-side');
        const toggleMatWireframe = document.getElementById('toggle-mat-wireframe');

        const sliderMatClearcoat = document.getElementById('slider-mat-clearcoat');
        const valMatClearcoat = document.getElementById('val-mat-clearcoat');
        const sliderMatTransmission = document.getElementById('slider-mat-transmission');
        const valMatTransmission = document.getElementById('val-mat-transmission');
        const sliderMatIor = document.getElementById('slider-mat-ior');
        const valMatIor = document.getElementById('val-mat-ior');

        // Sync values from material
        if (mat.color && typeof mat.color.getHexString === 'function') {
            const hex = '#' + mat.color.getHexString();
            if (inputMatColor) inputMatColor.value = hex;
            if (inputMatColorHex) inputMatColorHex.value = hex;
        }

        const roughness = mat.roughness !== undefined ? mat.roughness : 0.35;
        if (sliderMatRoughness) sliderMatRoughness.value = roughness;
        if (valMatRoughness) valMatRoughness.textContent = Number(roughness).toFixed(2);

        const metalness = mat.metalness !== undefined ? mat.metalness : 0.25;
        if (sliderMatMetalness) sliderMatMetalness.value = metalness;
        if (valMatMetalness) valMatMetalness.textContent = Number(metalness).toFixed(2);

        if (mat.emissive && typeof mat.emissive.getHexString === 'function') {
            const hex = '#' + mat.emissive.getHexString();
            if (inputMatEmissive) inputMatEmissive.value = hex;
        }
        const emissiveIntensity = mat.emissiveIntensity !== undefined ? mat.emissiveIntensity : 0.0;
        if (sliderMatEmissive) sliderMatEmissive.value = emissiveIntensity;
        if (valMatEmissive) valMatEmissive.textContent = Number(emissiveIntensity).toFixed(1);

        if (selectMatSide && THREE) {
            if (mat.side === THREE.DoubleSide) selectMatSide.value = 'DoubleSide';
            else if (mat.side === THREE.BackSide) selectMatSide.value = 'BackSide';
            else selectMatSide.value = 'FrontSide';
        }

        if (toggleMatWireframe) toggleMatWireframe.checked = !!mat.wireframe;

        const clearcoat = mat.clearcoat !== undefined ? mat.clearcoat : 0.0;
        if (sliderMatClearcoat) sliderMatClearcoat.value = clearcoat;
        if (valMatClearcoat) valMatClearcoat.textContent = Number(clearcoat).toFixed(2);

        const transmission = mat.transmission !== undefined ? mat.transmission : 0.0;
        if (sliderMatTransmission) sliderMatTransmission.value = transmission;
        if (valMatTransmission) valMatTransmission.textContent = Number(transmission).toFixed(2);

        const ior = mat.ior !== undefined ? mat.ior : 1.5;
        if (sliderMatIor) sliderMatIor.value = ior;
        if (valMatIor) valMatIor.textContent = Number(ior).toFixed(2);
    }

    /**
     * Studio Environment Lighting Controls & Background Preset Swatches
     */
    function initEnvironmentLightingControls() {
        const inputKeyColor = document.getElementById('input-light-key-color');
        const sliderKey = document.getElementById('slider-light-key');
        const valKey = document.getElementById('val-light-key');

        const inputFillColor = document.getElementById('input-light-fill-color');
        const sliderFill = document.getElementById('slider-light-fill');
        const valFill = document.getElementById('val-light-fill');

        const sliderExposure = document.getElementById('slider-env-exposure');
        const valExposure = document.getElementById('val-env-exposure');

        if (inputKeyColor) {
            inputKeyColor.addEventListener('input', (e) => {
                if (keyLight) keyLight.color.set(e.target.value);
            });
        }
        if (sliderKey) {
            sliderKey.addEventListener('input', (e) => {
                const v = Math.min(5.0, Math.max(0.0, Number(e.target.value) || 1.2));
                if (valKey) valKey.textContent = v.toFixed(1);
                if (keyLight) keyLight.intensity = v;
            });
        }

        if (inputFillColor) {
            inputFillColor.addEventListener('input', (e) => {
                if (fillLight) fillLight.color.set(e.target.value);
            });
        }
        if (sliderFill) {
            sliderFill.addEventListener('input', (e) => {
                const v = Math.min(5.0, Math.max(0.0, Number(e.target.value) || 0.4));
                if (valFill) valFill.textContent = v.toFixed(1);
                if (fillLight) fillLight.intensity = v;
            });
        }

        if (sliderExposure) {
            sliderExposure.addEventListener('input', (e) => {
                const v = Math.min(3.0, Math.max(0.1, Number(e.target.value) || 1.0));
                if (valExposure) valExposure.textContent = v.toFixed(2);
                if (renderer) renderer.toneMappingExposure = v;
                requestRender();
            });
        }

        // Background Swatches
        const bgBtns = document.querySelectorAll('.btn-bg-preset');
        bgBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                const colorHex = btn.getAttribute('data-bg') || '#09090b';
                setBackgroundColor(colorHex);
            });
        });
    }

    /**
     * Camera Viewplanes Engine (Top, Front, Right, Isometric)
     */
    function setCameraView(view) {
        if (!camera || !THREE) return;
        const tgt = (controls && controls.target) ? controls.target.clone() : new THREE.Vector3(0, 0, 0);
        const dist = Math.max(2.0, camera.position.distanceTo(tgt));

        switch (view) {
            case 'top':
                camera.position.set(tgt.x, tgt.y + dist, tgt.z + 0.0001);
                camera.up.set(0, 0, -1);
                break;
            case 'front':
                camera.position.set(tgt.x, tgt.y, tgt.z + dist);
                camera.up.set(0, 1, 0);
                break;
            case 'right':
                camera.position.set(tgt.x + dist, tgt.y, tgt.z);
                camera.up.set(0, 1, 0);
                break;
            case 'iso':
            default: {
                const d = dist * 0.57735;
                camera.position.set(tgt.x + d, tgt.y + d, tgt.z + d);
                camera.up.set(0, 1, 0);
                break;
            }
        }

        camera.lookAt(tgt);
        if (controls) controls.update();
        requestRender();
        showNotification(`Switched camera to ${view.toUpperCase()} view`, 'info');
    }

    let isOrthographicProjection = false;
    function toggleCameraProjection() {
        if (!camera || !renderer) return;
        isOrthographicProjection = !isOrthographicProjection;
        const label = document.getElementById('label-cam-projection');
        if (label) {
            label.textContent = isOrthographicProjection ? 'Orthographic (Plan)' : 'Perspective (3D)';
        }
        showNotification(`Camera Projection: ${isOrthographicProjection ? 'Orthographic' : 'Perspective'}`, 'info');
        requestRender();
    }

    /**
     * Studio Lighting Presets Engine
     */
    function setLightingPreset(preset) {
        if (!THREE || !scene) return;

        const presetBtns = document.querySelectorAll('[data-light-preset]');
        presetBtns.forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-light-preset') === preset);
        });

        if (preset === 'cyberpunk') {
            if (keyLight) { keyLight.color.set('#ff007f'); keyLight.intensity = 2.0; keyLight.position.set(5, 10, 6); }
            if (fillLight) { fillLight.color.set('#00f0ff'); fillLight.intensity = 1.5; fillLight.position.set(-6, 2, -4); }
            if (hemiLight) { hemiLight.color.set('#220033'); hemiLight.groundColor.set('#001122'); hemiLight.intensity = 0.8; }
            showNotification('Applied Cyberpunk Neon Lighting', 'info');
        } else if (preset === 'sun') {
            if (keyLight) { keyLight.color.set('#fff8e7'); keyLight.intensity = 2.5; keyLight.position.set(1, 16, 2); }
            if (fillLight) { fillLight.color.set('#87ceeb'); fillLight.intensity = 0.5; fillLight.position.set(-4, 3, -4); }
            if (hemiLight) { hemiLight.color.set('#fffcee'); hemiLight.groundColor.set('#443322'); hemiLight.intensity = 0.7; }
            showNotification('Applied High Sun Lighting', 'info');
        } else if (preset === 'flat') {
            if (keyLight) { keyLight.color.set('#ffffff'); keyLight.intensity = 0.8; keyLight.position.set(0, 10, 10); }
            if (fillLight) { fillLight.color.set('#ffffff'); fillLight.intensity = 0.8; fillLight.position.set(0, -10, -10); }
            if (hemiLight) { hemiLight.color.set('#ffffff'); hemiLight.groundColor.set('#ffffff'); hemiLight.intensity = 1.0; }
            showNotification('Applied Flat Neutral Lighting', 'info');
        } else {
            // Default Studio 3-Point
            if (keyLight) { keyLight.color.set('#ffffff'); keyLight.intensity = 1.2; keyLight.position.set(5, 12, 7); }
            if (fillLight) { fillLight.color.set('#90b0ff'); fillLight.intensity = 0.4; fillLight.position.set(-5, 3, -5); }
            if (hemiLight) { hemiLight.color.set('#ffffff'); hemiLight.groundColor.set('#444455'); hemiLight.intensity = 0.5; }
            showNotification('Applied Studio 3-Point Lighting', 'info');
        }

        // Sync Material drawer sliders if open
        const sliderKey = document.getElementById('slider-light-key');
        const valKey = document.getElementById('val-light-key');
        const sliderFill = document.getElementById('slider-light-fill');
        const valFill = document.getElementById('val-light-fill');
        if (keyLight && sliderKey) { sliderKey.value = keyLight.intensity; if (valKey) valKey.textContent = keyLight.intensity.toFixed(1); }
        if (fillLight && sliderFill) { sliderFill.value = fillLight.intensity; if (valFill) valFill.textContent = fillLight.intensity.toFixed(1); }

        requestRender();
    }

    function toggleSoftShadows(enabled) {
        if (!THREE || !renderer) return;
        renderer.shadowMap.type = enabled ? (THREE.PCFSoftShadowMap || 2) : (THREE.BasicShadowMap || 0);
        if (keyLight && keyLight.shadow) {
            keyLight.shadow.radius = enabled ? 2.5 : 1.0;
            keyLight.shadow.needsUpdate = true;
        }
        showNotification(`Soft Shadows: ${enabled ? 'Enabled' : 'Disabled'}`, 'info');
        requestRender();
    }

    /**
     * Background Color & Transparency Engine
     */
    function setBackgroundColor(colorHex) {
        if (!THREE) return;
        if (scene) {
            scene.background = new THREE.Color(colorHex);
        }
        if (canvas) {
            canvas.style.backgroundColor = colorHex;
        }
        const bgBtns = document.querySelectorAll('.btn-bg-preset');
        bgBtns.forEach(b => {
            b.classList.toggle('active', b.getAttribute('data-bg') === colorHex);
        });
        requestRender();
    }

    function toggleBackgroundTransparency(enabled) {
        if (!THREE) return;
        if (enabled) {
            if (scene) scene.background = null;
            if (renderer) renderer.setClearColor(0x000000, 0);
            if (canvas) canvas.style.backgroundColor = 'transparent';
            showNotification('Transparent background enabled', 'info');
        } else {
            setBackgroundColor('#09090b');
            showNotification('Solid background restored', 'info');
        }
        requestRender();
    }

    function toggleSnapping() {
        isGridSnapping = !isGridSnapping;
        const btn = document.getElementById('btn-toggle-snap');
        if (btn) btn.classList.toggle('active', isGridSnapping);

        if (transformControls) {
            if (isGridSnapping) {
                transformControls.setTranslationSnap(0.25);
                transformControls.setRotationSnap((15 * Math.PI) / 180);
                transformControls.setScaleSnap(0.1);
                showNotification('Grid Snapping enabled (0.25m / 15°).', 'info');
            } else {
                transformControls.setTranslationSnap(null);
                transformControls.setRotationSnap(null);
                transformControls.setScaleSnap(null);
                showNotification('Grid Snapping disabled.', 'info');
            }
        }
    }

    function syncPhysicsButtonsUI() {
        const btnDrawer = document.getElementById('btn-toggle-physics-sim');
        const btnToolbar = document.getElementById('btn-toolbar-physics');

        if (btnDrawer) {
            btnDrawer.classList.toggle('playing', physicsSimRunning);
            btnDrawer.innerHTML = physicsSimRunning ? '<i data-lucide="pause"></i> Pause' : '<i data-lucide="play"></i> Play';
            if (typeof lucide !== 'undefined') lucide.createIcons({ root: btnDrawer });
        }

        if (btnToolbar) {
            btnToolbar.classList.toggle('active', physicsSimRunning);
            btnToolbar.classList.toggle('playing', physicsSimRunning);
            const label = btnToolbar.querySelector('.btn-label');
            if (label) label.textContent = physicsSimRunning ? 'Pause' : 'Physics';
            const icon = btnToolbar.querySelector('.icon');
            if (icon) {
                icon.innerHTML = physicsSimRunning ? '<i data-lucide="pause"></i>' : '<i data-lucide="play"></i>';
                if (typeof lucide !== 'undefined') lucide.createIcons({ root: icon });
            }
        }
    }

    function togglePhysicsSimulation() {
        physicsSimRunning = !physicsSimRunning;
        syncPhysicsButtonsUI();

        if (physicsSimRunning) {
            // Snapshot initial positions and reset velocities
            if (state.currentModel) {
                state.currentModel.traverse((child) => {
                    if (child.isMesh && child.userData && child.userData.physics) {
                        if (!physicsInitialStates.has(child)) {
                            physicsInitialStates.set(child, {
                                pos: child.position.clone(),
                                rot: child.rotation.clone()
                            });
                        }
                        physicsVelocities.set(child, new THREE.Vector3(0, 0, 0));
                    }
                });
            }
            requestRender();
            showNotification('Multi-body physics simulation active.', 'info');
        } else {
            showNotification('Physics simulation paused.', 'info');
        }
    }

    function resetPhysicsSimulation() {
        physicsSimRunning = false;
        syncPhysicsButtonsUI();

        physicsInitialStates.forEach((stateSnap, mesh) => {
            if (mesh && mesh.parent) {
                mesh.position.copy(stateSnap.pos);
                mesh.rotation.copy(stateSnap.rot);
            }
        });
        physicsVelocities.clear();

        if (selectedMesh) updateSelectedMeshHud();
        if (selectionBox && selectionBox.visible) selectionBox.update();
        requestRender();
        showNotification('Reset physics simulation to initial state.', 'info');
    }

    function tickPhysicsSimulation() {
        if (!physicsSimRunning || !state.currentModel || !THREE) return;

        const dt = 1 / 60;
        const gravity = -9.81;
        const meshes = [];

        state.currentModel.traverse((child) => {
            if (child.isMesh && child.userData && child.userData.physics) {
                meshes.push(child);
            }
        });

        // 1. Gravity & Position Integration
        meshes.forEach((mesh) => {
            const phys = mesh.userData.physics;
            if (phys.bodyType === 'dynamic') {
                let vel = physicsVelocities.get(mesh);
                if (!vel) {
                    vel = new THREE.Vector3(0, 0, 0);
                    physicsVelocities.set(mesh, vel);
                }

                vel.y += gravity * dt;
                mesh.position.addScaledVector(vel, dt);

                // Ground plane collision (Y = 0)
                const box = new THREE.Box3().setFromObject(mesh);
                const halfH = Math.max(0.05, (box.max.y - box.min.y) / 2);
                const restY = halfH;

                if (mesh.position.y <= restY) {
                    mesh.position.y = restY;
                    const restitution = phys.restitution !== undefined ? phys.restitution : 0.3;
                    vel.y = -vel.y * restitution;

                    const friction = phys.friction !== undefined ? phys.friction : 0.5;
                    vel.x *= Math.max(0, 1 - friction * dt * 2);
                    vel.z *= Math.max(0, 1 - friction * dt * 2);

                    if (Math.abs(vel.y) < 0.15) {
                        vel.y = 0;
                    }
                }
            }
        });

        // 2. Inter-body Pairwise Collision Solver
        for (let i = 0; i < meshes.length; i++) {
            for (let j = i + 1; j < meshes.length; j++) {
                const meshA = meshes[i];
                const meshB = meshes[j];
                const physA = meshA.userData.physics;
                const physB = meshB.userData.physics;

                const isDynA = physA.bodyType === 'dynamic';
                const isDynB = physB.bodyType === 'dynamic';
                if (!isDynA && !isDynB) continue;

                const boxA = new THREE.Box3().setFromObject(meshA);
                const boxB = new THREE.Box3().setFromObject(meshB);

                if (boxA.intersectsBox(boxB)) {
                    const centerA = boxA.getCenter(new THREE.Vector3());
                    const centerB = boxB.getCenter(new THREE.Vector3());
                    const delta = new THREE.Vector3().subVectors(centerA, centerB);
                    const dist = delta.length();
                    const normal = dist > 0.001 ? delta.normalize() : new THREE.Vector3(0, 1, 0);

                    const sizeA = boxA.getSize(new THREE.Vector3());
                    const sizeB = boxB.getSize(new THREE.Vector3());
                    const overlapY = ((sizeA.y + sizeB.y) / 2) - Math.abs(centerA.y - centerB.y);

                    let velA = physicsVelocities.get(meshA) || new THREE.Vector3(0, 0, 0);
                    let velB = physicsVelocities.get(meshB) || new THREE.Vector3(0, 0, 0);

                    const massA = Number(physA.mass) || 1.0;
                    const massB = Number(physB.mass) || 1.0;
                    const e = Math.min(Number(physA.restitution || 0.3), Number(physB.restitution || 0.3));

                    const separation = Math.max(0.01, overlapY * 0.5);

                    if (isDynA && isDynB) {
                        meshA.position.addScaledVector(normal, separation);
                        meshB.position.addScaledVector(normal, -separation);

                        const relVel = new THREE.Vector3().subVectors(velA, velB);
                        const impulse = (-(1 + e) * relVel.dot(normal)) / ((1 / massA) + (1 / massB));
                        velA.addScaledVector(normal, impulse / massA);
                        velB.addScaledVector(normal, -impulse / massB);
                    } else if (isDynA && !isDynB) {
                        meshA.position.addScaledVector(normal, separation * 2);
                        velA.y = -velA.y * e;
                    } else if (!isDynA && isDynB) {
                        meshB.position.addScaledVector(normal, -separation * 2);
                        velB.y = -velB.y * e;
                    }
                }
            }
        }

        if (selectedMesh) {
            updateSelectedMeshHud();
            if (selectionBox && selectionBox.visible) selectionBox.update();
        }
    }

    function refreshSceneTree() {
        if (!sceneTree) return;

        if (!state.currentModel) {
            sceneTree.innerHTML = '<div class="scene-tree-empty"><i data-lucide="box" style="width:16px;height:16px;opacity:0.5;margin-bottom:4px;"></i><br>No model loaded yet</div>';
            if (typeof lucide !== 'undefined') lucide.createIcons({ root: sceneTree });
            return;
        }

        sceneTree.innerHTML = '';
        buildSceneTreeNode(state.currentModel, sceneTree, 0);
        if (typeof lucide !== 'undefined') {
            lucide.createIcons({ root: sceneTree });
        }
    }

    function buildSceneTreeNode(object, parentEl, depth) {
        if (!object) return;

        const node = document.createElement('div');
        node.className = 'scene-tree-node';
        node.style.paddingLeft = `${10 + depth * 14}px`;
        node.__threeObject = object;
        const displayName = object.name || object.type || 'Object3D';
        node.setAttribute('data-mesh-name', displayName);

        const hasChildren = object.children && object.children.length > 0;
        const isGroup = object.isGroup || (object.children && object.children.length > 0 && !object.isMesh);
        const isMesh = object.isMesh;
        const isLight = object.isLight;
        const isCamera = object.isCamera;

        let typeLabel = 'OBJ';
        let iconName = 'circle-dot';
        if (isGroup) {
            typeLabel = 'GRP';
            iconName = 'folder';
        } else if (isMesh) {
            typeLabel = 'MESH';
            iconName = 'box';
        } else if (isLight) {
            typeLabel = 'LIGHT';
            iconName = 'sun';
        } else if (isCamera) {
            typeLabel = 'CAM';
            iconName = 'camera';
        }

        // Toggle arrow for groups
        if (hasChildren) {
            const toggle = document.createElement('span');
            toggle.className = 'scene-tree-toggle expanded';
            toggle.innerHTML = '<i data-lucide="chevron-down"></i>';
            node.appendChild(toggle);
        } else {
            const spacer = document.createElement('span');
            spacer.className = 'scene-tree-spacer';
            spacer.style.width = '14px';
            spacer.style.display = 'inline-block';
            spacer.style.flexShrink = '0';
            node.appendChild(spacer);
        }

        const iconEl = document.createElement('span');
        iconEl.className = 'tree-icon';
        iconEl.innerHTML = `<i data-lucide="${iconName}"></i>`;
        node.appendChild(iconEl);

        const nameEl = document.createElement('span');
        nameEl.className = 'tree-name';
        nameEl.textContent = displayName;
        nameEl.title = displayName;
        node.appendChild(nameEl);

        const typeBadge = document.createElement('span');
        typeBadge.className = 'tree-type-badge';
        typeBadge.textContent = typeLabel;
        node.appendChild(typeBadge);

        // Highlight if selected
        if (selectedMesh === object) {
            node.classList.add('selected');
        }

        // Click to select in 3D viewport
        node.addEventListener('click', (e) => {
            e.stopPropagation();
            if (isMesh || isGroup) {
                selectSubMesh(object);
                // Switch to scene tab to show highlight
                if (sceneTree) {
                    sceneTree.querySelectorAll('.scene-tree-node').forEach(n => n.classList.remove('selected'));
                    node.classList.add('selected');
                }
                // Focus camera on the selected object
                if (state.currentModel && object.position) {
                    fitCameraToObject(object);
                }
            }
        });

        // Toggle children visibility
        const toggleBtn = node.querySelector('.scene-tree-toggle');
        if (toggleBtn && hasChildren) {
            toggleBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleBtn.classList.toggle('expanded');
                const isExpanded = toggleBtn.classList.contains('expanded');
                toggleBtn.innerHTML = isExpanded ? '<i data-lucide="chevron-down"></i>' : '<i data-lucide="chevron-right"></i>';
                if (typeof lucide !== 'undefined') lucide.createIcons({ root: toggleBtn });
                const childContainer = node.nextElementSibling;
                if (childContainer && childContainer.classList.contains('scene-tree-children')) {
                    childContainer.style.display = isExpanded ? '' : 'none';
                }
            });
        }

        parentEl.appendChild(node);

        // Recursively build children
        if (hasChildren) {
            const childContainer = document.createElement('div');
            childContainer.className = 'scene-tree-children';
            object.children.forEach(child => {
                buildSceneTreeNode(child, childContainer, depth + 1);
            });
            parentEl.appendChild(childContainer);
        }
    }

    /**
     * In-Viewport AI Refinement Bar (Delta Prompting with Target Injection)
     */
    function initRefinementBar() {
        const inputRefine = document.getElementById('input-refine-prompt');
        const btnSubmitRefine = document.getElementById('btn-submit-refine');
        const refinePills = document.querySelectorAll('.refine-pill');
        const btnClear = document.getElementById('btn-clear-target');

        refinePills.forEach(pill => {
            pill.addEventListener('click', () => {
                const prompt = pill.getAttribute('data-prompt') || pill.textContent;
                if (inputRefine) inputRefine.value = prompt;
                submitRefinement(prompt);
            });
        });

        if (btnClear) {
            btnClear.addEventListener('click', () => {
                deselectSubMesh();
            });
        }

        if (btnSubmitRefine && inputRefine) {
            btnSubmitRefine.addEventListener('click', () => {
                const prompt = inputRefine.value.trim();
                if (prompt) submitRefinement(prompt);
            });

            inputRefine.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const prompt = inputRefine.value.trim();
                    if (prompt) submitRefinement(prompt);
                }
            });
        }
    }

    function submitRefinement(prompt) {
        if (!prompt || prompt.trim().length === 0) {
            showNotification('Please enter a refinement prompt.', 'warning');
            return;
        }

        let currentScript = '';
        if (state.activeAsset && state.activeAsset.code) {
            currentScript = state.activeAsset.code;
        } else if (codeEditorTextarea && codeEditorTextarea.value.trim()) {
            currentScript = codeEditorTextarea.value.trim();
        }

        const targetMeshName = selectedMesh ? (selectedMesh.name || '') : undefined;
        const targetLog = targetMeshName ? ` on [${targetMeshName}]` : '';

        showLoading(`Gemini AI is refining model${targetLog} with: "${prompt}"...`);
        postMessage({
            type: 'requestRefine',
            prompt: prompt.trim(),
            currentScript,
            targetMeshName,
            modelName: state.currentModelName || 'Refined Model'
        });
    }

    /**
     * UI Dialog and Event Wiring
     */
    function setupUIEvents() {
        // Wire up Sub-mesh picking, Refinement Bar & Code Sync
        initMeshPicking();
        initRefinementBar();
        initBidirectionalCodeSync();
        initInspectorTransformAndPhysicsControls();
        initMaterialStudio();
        initEnvironmentLightingControls();
        initHelpModal();

        // 3-Tier Viewport Mode Switcher Buttons [Preview, Studio, Wireframe]
        const btnPrev = document.getElementById('btn-mode-preview');
        const btnStud = document.getElementById('btn-mode-studio');
        const btnWire = document.getElementById('btn-mode-wireframe');

        if (btnPrev) btnPrev.addEventListener('click', () => setViewportMode('preview'));
        if (btnStud) btnStud.addEventListener('click', () => setViewportMode('studio'));
        if (btnWire) btnWire.addEventListener('click', () => setViewportMode('wireframe'));

        // Gizmo Mode Buttons
        const btnGizmoTranslate = document.getElementById('btn-gizmo-translate');
        const btnGizmoRotate = document.getElementById('btn-gizmo-rotate');
        const btnGizmoScale = document.getElementById('btn-gizmo-scale');

        if (btnGizmoTranslate) btnGizmoTranslate.addEventListener('click', () => setGizmoMode('translate'));
        if (btnGizmoRotate) btnGizmoRotate.addEventListener('click', () => setGizmoMode('rotate'));
        if (btnGizmoScale) btnGizmoScale.addEventListener('click', () => setGizmoMode('scale'));

        // Global Keyboard Shortcuts [F1/?, 1, 2, 3, W, E, R, S, G, F, Esc, Tab, Del, Ctrl+D, Shift+A, Arrow Keys, +/-, Q/E]
        window.addEventListener('keydown', (e) => {
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
            if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;

            if (e.key === 'F1' || e.key === '?' || (e.shiftKey && e.key === '/')) {
                e.preventDefault();
                if (typeof window.toggleHelpModal === 'function') {
                    window.toggleHelpModal();
                }
                return;
            }

            if (e.key === '1') {
                e.preventDefault();
                setViewportMode('preview');
            } else if (e.key === '2') {
                e.preventDefault();
                setViewportMode('studio');
            } else if (e.key === '3') {
                e.preventDefault();
                setViewportMode('wireframe');
            } else if ((e.key === 'w' || e.key === 'W') && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                setGizmoMode('translate');
            } else if ((e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && !e.altKey && (!transformControls || transformControls.getMode() !== 'rotate' || !selectedMesh)) {
                e.preventDefault();
                setGizmoMode('rotate');
            } else if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                setGizmoMode('scale');
            } else if ((e.key === 's' || e.key === 'S') && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                toggleSnapping();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                deselectSubMesh();
            } else if ((e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
                e.preventDefault();
                if (btnGrid) btnGrid.click();
            } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                if (selectedMesh) {
                    frameObject(selectedMesh);
                } else if (state.currentModel) {
                    frameObject(state.currentModel);
                }
            } else if (e.key === 'Tab') {
                e.preventDefault();
                toggleSideDrawer();
            } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
                e.preventDefault();
                performUndo();
            } else if ((e.ctrlKey || e.metaKey) && ((e.key === 'y' || e.key === 'Y') || (e.shiftKey && (e.key === 'z' || e.key === 'Z')))) {
                e.preventDefault();
                performRedo();
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                deleteSelectedMesh();
            } else if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
                e.preventDefault();
                duplicateSelectedMesh();
            } else if (e.shiftKey && (e.key === 'A' || e.key === 'a')) {
                e.preventDefault();
                const addMenu = document.getElementById('add-primitive-menu');
                if (addMenu) addMenu.classList.toggle('hidden');
            } else if (e.code === 'Numpad7') {
                e.preventDefault();
                setCameraView('top');
            } else if (e.code === 'Numpad1') {
                e.preventDefault();
                setCameraView('front');
            } else if (e.code === 'Numpad3') {
                e.preventDefault();
                setCameraView('right');
            } else if (selectedMesh && state.viewportMode === 'studio') {
                // --- Standard Transform Resets [Alt+G, Alt+R, Alt+S, Shift+G / End] ---
                if (e.altKey && (e.key === 'g' || e.key === 'G')) {
                    e.preventDefault();
                    selectedMesh.position.set(0, 0, 0);
                    sanitizeObjectTransforms(selectedMesh);
                    updateSelectedMeshHud();
                    if (selectionBox && selectionBox.visible) selectionBox.update();
                    updateTransformGizmoMatrix();
                    syncSceneHierarchyToCode({ immediateHistory: true });
                    requestRender();
                    showNotification('Reset Position to (0, 0, 0)', 'info');
                } else if (e.altKey && (e.key === 'r' || e.key === 'R')) {
                    e.preventDefault();
                    selectedMesh.rotation.set(0, 0, 0);
                    sanitizeObjectTransforms(selectedMesh);
                    updateSelectedMeshHud();
                    if (selectionBox && selectionBox.visible) selectionBox.update();
                    updateTransformGizmoMatrix();
                    syncSceneHierarchyToCode({ immediateHistory: true });
                    requestRender();
                    showNotification('Reset Rotation to (0°, 0°, 0°)', 'info');
                } else if (e.altKey && (e.key === 's' || e.key === 'S')) {
                    e.preventDefault();
                    selectedMesh.scale.set(1.0, 1.0, 1.0);
                    sanitizeObjectTransforms(selectedMesh);
                    updateSelectedMeshHud();
                    if (selectionBox && selectionBox.visible) selectionBox.update();
                    updateTransformGizmoMatrix();
                    syncSceneHierarchyToCode({ immediateHistory: true });
                    requestRender();
                    showNotification('Reset Scale to (1.0, 1.0, 1.0)', 'info');
                } else if ((e.shiftKey && (e.key === 'g' || e.key === 'G')) || e.key === 'End') {
                    e.preventDefault();
                    if (THREE) {
                        const bbox = new THREE.Box3().setFromObject(selectedMesh);
                        if (isFinite(bbox.min.y)) {
                            selectedMesh.position.y -= bbox.min.y;
                        } else {
                            selectedMesh.position.y = 0.5;
                        }
                    } else {
                        selectedMesh.position.y = 0.0;
                    }
                    sanitizeObjectTransforms(selectedMesh);
                    updateSelectedMeshHud();
                    if (selectionBox && selectionBox.visible) selectionBox.update();
                    updateTransformGizmoMatrix();
                    syncSceneHierarchyToCode({ immediateHistory: true });
                    requestRender();
                    showNotification('Dropped object flush to ground (Y = 0.0)', 'info');
                } else {
                    // --- Precision Arrow-Key Nudging & Scale/Rotation (+/-, Q/E) ---
                    const step = isGridSnapping ? 0.25 : 0.05;
                    let didNudge = false;

                    if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        selectedMesh.position.x -= step;
                        didNudge = true;
                    } else if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        selectedMesh.position.x += step;
                        didNudge = true;
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        if (e.shiftKey) {
                            selectedMesh.position.y += step;
                        } else {
                            selectedMesh.position.z -= step;
                        }
                        didNudge = true;
                    } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        if (e.shiftKey) {
                            selectedMesh.position.y -= step;
                        } else {
                            selectedMesh.position.z += step;
                        }
                        didNudge = true;
                    } else if (e.key === 'PageUp') {
                        e.preventDefault();
                        selectedMesh.position.y += (isGridSnapping ? 1.0 : 0.5);
                        didNudge = true;
                    } else if (e.key === 'PageDown') {
                        e.preventDefault();
                        selectedMesh.position.y -= (isGridSnapping ? 1.0 : 0.5);
                        didNudge = true;
                    } else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
                        e.preventDefault();
                        const scaleDelta = isGridSnapping ? 0.25 : 0.05;
                        selectedMesh.scale.multiplyScalar(1.0 + scaleDelta);
                        didNudge = true;
                    } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
                        e.preventDefault();
                        const scaleDelta = isGridSnapping ? 0.25 : 0.05;
                        selectedMesh.scale.multiplyScalar(Math.max(0.05, 1.0 - scaleDelta));
                        didNudge = true;
                    } else if (e.key === 'q' || e.key === 'Q') {
                        e.preventDefault();
                        const rotStep = isGridSnapping ? (15 * Math.PI / 180) : (5 * Math.PI / 180);
                        selectedMesh.rotation.y -= rotStep;
                        didNudge = true;
                    } else if ((e.key === 'e' || e.key === 'E') && transformControls && transformControls.getMode() === 'rotate') {
                        e.preventDefault();
                        const rotStep = isGridSnapping ? (15 * Math.PI / 180) : (5 * Math.PI / 180);
                        selectedMesh.rotation.y += rotStep;
                        didNudge = true;
                    }

                    if (didNudge) {
                        sanitizeObjectTransforms(selectedMesh);
                        updateSelectedMeshHud();
                        if (selectionBox && selectionBox.visible) selectionBox.update();
                        updateTransformGizmoMatrix();
                        syncSceneHierarchyToCode();
                        requestRender();
                    }
                }
            }
        });

        // History Undo / Redo Toolbar & Drawer Buttons
        const btnHistUndo = document.getElementById('btn-history-undo');
        const btnHistRedo = document.getElementById('btn-history-redo');
        const btnDrawUndo = document.getElementById('btn-drawer-undo');
        const btnDrawRedo = document.getElementById('btn-drawer-redo');

        if (btnHistUndo) btnHistUndo.addEventListener('click', () => performUndo());
        if (btnHistRedo) btnHistRedo.addEventListener('click', () => performRedo());
        if (btnDrawUndo) btnDrawUndo.addEventListener('click', () => performUndo());
        if (btnDrawRedo) btnDrawRedo.addEventListener('click', () => performRedo());

        // Toolbar Physics Simulation Button
        const btnToolbarPhysics = document.getElementById('btn-toolbar-physics');
        if (btnToolbarPhysics) {
            btnToolbarPhysics.addEventListener('click', () => togglePhysicsSimulation());
        }

        // Wireframe Legacy Button (if present)
        if (btnWireframe) {
            btnWireframe.addEventListener('click', () => setWireframeMode());
        }

        // Reset Camera (Fit)
        if (btnResetCamera) {
            btnResetCamera.addEventListener('click', () => {
                if (state.currentModel) {
                    fitCameraToObject(state.currentModel);
                } else {
                    safeResetCamera();
                }
            });
        }

        // Grid Toggle
        if (btnGrid) {
            btnGrid.addEventListener('click', () => {
                state.showGrid = !state.showGrid;
                if (gridHelper) gridHelper.visible = state.showGrid;
                btnGrid.classList.toggle('active', state.showGrid);
                requestRender();
            });
        }

        // Axes Toggle
        if (btnAxes) {
            btnAxes.addEventListener('click', () => {
                state.showAxes = !state.showAxes;
                if (axesHelper) axesHelper.visible = state.showAxes;
                btnAxes.classList.toggle('active', state.showAxes);
                requestRender();
            });
        }

        // Auto Rotate
        if (btnAutoRotate) {
            btnAutoRotate.addEventListener('click', () => {
                state.autoRotate = !state.autoRotate;
                if (controls) controls.autoRotate = state.autoRotate;
                btnAutoRotate.classList.toggle('active', state.autoRotate);
                requestRender();
            });
        }

        // Dropdown Exclusivity & Event Handlers
        function closeAllToolbarDropdowns() {
            const allDropdownMenus = [
                document.getElementById('camera-views-dropdown-menu'),
                document.getElementById('lighting-dropdown-menu'),
                document.getElementById('bg-dropdown-menu'),
                document.getElementById('export-dropdown-menu'),
                document.getElementById('add-primitive-menu')
            ];
            allDropdownMenus.forEach(dd => {
                if (dd) dd.classList.add('hidden');
            });
            document.querySelectorAll('.dropdown-trigger').forEach(btn => {
                btn.classList.remove('active');
            });
        }

        function wireDropdown(triggerId, menuId) {
            const trigger = document.getElementById(triggerId);
            const menu = document.getElementById(menuId);
            if (!trigger || !menu) return;

            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                const wasHidden = menu.classList.contains('hidden');
                closeAllToolbarDropdowns();
                if (wasHidden) {
                    menu.classList.remove('hidden');
                    trigger.classList.add('active');
                }
            });

            menu.addEventListener('click', (e) => {
                e.stopPropagation();
            });
        }

        wireDropdown('btn-camera-views', 'camera-views-dropdown-menu');
        wireDropdown('btn-lighting-presets', 'lighting-dropdown-menu');
        wireDropdown('btn-bg-presets', 'bg-dropdown-menu');
        wireDropdown('btn-export', 'export-dropdown-menu');

        // Close dropdowns on outside click
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.dropdown-container') && !e.target.closest('.add-primitive-menu')) {
                closeAllToolbarDropdowns();
            }
        });

        // Camera Views Menu Actions
        const viewBtns = document.querySelectorAll('[data-view]');
        viewBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const view = btn.getAttribute('data-view');
                if (view) setCameraView(view);
                closeAllToolbarDropdowns();
            });
        });

        const btnCamProjection = document.getElementById('btn-cam-projection');
        if (btnCamProjection) {
            btnCamProjection.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleCameraProjection();
            });
        }

        // Lighting Presets Menu Actions
        const lightPresetBtns = document.querySelectorAll('[data-light-preset]');
        lightPresetBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const preset = btn.getAttribute('data-light-preset');
                if (preset) setLightingPreset(preset);
            });
        });

        const toggleSoftShadowsInput = document.getElementById('toggle-soft-shadows');
        if (toggleSoftShadowsInput) {
            toggleSoftShadowsInput.addEventListener('change', (e) => {
                e.stopPropagation();
                toggleSoftShadows(e.target.checked);
            });
        }

        // Background Presets Menu Actions
        const bgBtns = document.querySelectorAll('.btn-bg-preset');
        bgBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const colorHex = btn.getAttribute('data-bg') || '#09090b';
                setBackgroundColor(colorHex);
            });
        });

        const toggleBgTransparentInput = document.getElementById('toggle-bg-transparent');
        if (toggleBgTransparentInput) {
            toggleBgTransparentInput.addEventListener('change', (e) => {
                e.stopPropagation();
                toggleBackgroundTransparency(e.target.checked);
            });
        }

        // Multi-Format Export Dropdown Menu Options
        const exportDropdown = document.getElementById('export-dropdown-menu');
        if (exportDropdown) {
            const exportOptionBtns = exportDropdown.querySelectorAll('.export-option-btn');
            exportOptionBtns.forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const fmt = btn.getAttribute('data-format') || 'glb';
                    closeAllToolbarDropdowns();
                    exportSceneToFormat(fmt);
                });
            });
        }

        // Minimizing Inspector HUD
        if (btnToggleHud && hudBody) {
            btnToggleHud.addEventListener('click', () => {
                const isHidden = hudBody.style.display === 'none';
                hudBody.style.display = isHidden ? 'flex' : 'none';
                btnToggleHud.textContent = isHidden ? '_' : '+';
            });
        }

        // AI Generation Modal
        if (btnOpenGenerate && generateModal) {
            btnOpenGenerate.addEventListener('click', () => {
                generateModal.classList.remove('hidden');
            });
        }

        if (btnCloseModal && generateModal) {
            btnCloseModal.addEventListener('click', () => {
                generateModal.classList.add('hidden');
            });
        }

        // Modal Tabs
        if (tabModeA && tabModeB && panelModeA && panelModeB) {
            tabModeA.addEventListener('click', () => {
                tabModeA.classList.add('active');
                tabModeB.classList.remove('active');
                panelModeA.classList.remove('hidden');
                panelModeB.classList.add('hidden');
            });

            tabModeB.addEventListener('click', () => {
                tabModeB.classList.add('active');
                tabModeA.classList.remove('active');
                panelModeB.classList.remove('hidden');
                panelModeA.classList.add('hidden');
            });
        }

        // Generate Buttons
        if (btnGenerateA && promptModeA) {
            btnGenerateA.addEventListener('click', () => {
                const prompt = promptModeA.value.trim();
                if (!prompt) return;
                const selectedId = selectProviderA ? selectProviderA.value : state.activeProceduralProviderId;
                state.activeProceduralProviderId = selectedId;
                const provider = getProviderById(selectedId);
                generateModal.classList.add('hidden');
                showLoading(`Generating procedural 3D model (${provider ? provider.name : 'Gemini'})...`);
                postMessage({
                    type: 'requestGenerate',
                    mode: 'gemini',
                    prompt,
                    providerId: selectedId,
                    provider: provider || undefined
                });
                postMessage({
                    type: 'requestAiGeneration',
                    payload: { mode: 'modeA', prompt }
                });
            });
        }

        if (btnGenerateB && promptModeB) {
            btnGenerateB.addEventListener('click', () => {
                const prompt = promptModeB.value.trim();
                const endpoint = selectEndpointB ? selectEndpointB.value : undefined;
                const selectedOpt = selectEndpointB && selectEndpointB.selectedOptions ? selectEndpointB.selectedOptions[0] : null;
                const providerId = selectedOpt ? selectedOpt.getAttribute('data-provider-id') : null;
                const provider = providerId ? getProviderById(providerId) : null;
                if (providerId) state.activeMeshProviderId = providerId;
                if (!prompt) return;
                generateModal.classList.add('hidden');
                showLoading(`Synthesizing 3D mesh (${provider ? provider.name : 'HuggingFace'})...`);
                postMessage({
                    type: 'requestGenerate',
                    mode: 'huggingface',
                    prompt,
                    endpoint,
                    providerId: providerId || undefined,
                    provider: provider || undefined
                });
                postMessage({
                    type: 'requestAiGeneration',
                    payload: { mode: 'modeB', prompt, endpoint }
                });
            });
        }

        // Settings & Custom AI Provider Manager
        const PROVIDER_PRESETS = {
            ollama: { name: 'Ollama Local', kind: 'procedural', protocol: 'openai-compat', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5-coder:7b', apiKey: '', isLocal: true },
            lmstudio: { name: 'LM Studio Local', kind: 'procedural', protocol: 'openai-compat', baseUrl: 'http://localhost:1234/v1', model: 'local-model', apiKey: '', isLocal: true },
            'openai-compat': { name: 'OpenAI-Compatible API', kind: 'procedural', protocol: 'openai-compat', baseUrl: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-3.5-sonnet', apiKey: '', isLocal: false },
            huggingface: { name: 'Custom HuggingFace Model', kind: 'mesh', protocol: 'huggingface', baseUrl: 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-2', model: 'TencentARC/Hunyuan3D-2', apiKey: '', isLocal: false },
            'custom-mesh': { name: 'Local Mesh HTTP Server', kind: 'mesh', protocol: 'custom-mesh-http', baseUrl: 'http://localhost:8000/generate', model: 'local-mesh', apiKey: '', isLocal: true },
            gemini: { name: 'Google Gemini', kind: 'procedural', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', apiKey: '', isLocal: false }
        };

        function getDefaultProviders() {
            return [
                { id: 'builtin-gemini', name: 'Google Gemini (Default)', kind: 'procedural', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', apiKey: '', isLocal: false, builtIn: true },
                { id: 'builtin-hf-hunyuan1', name: 'Hunyuan3D-1 (TencentARC)', kind: 'mesh', protocol: 'huggingface', baseUrl: 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1', model: 'TencentARC/Hunyuan3D-1', apiKey: '', isLocal: false, builtIn: true },
                { id: 'builtin-hf-hunyuan2', name: 'Hunyuan3D-2 (High Quality)', kind: 'mesh', protocol: 'huggingface', baseUrl: 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-2', model: 'TencentARC/Hunyuan3D-2', apiKey: '', isLocal: false, builtIn: true },
                { id: 'builtin-hf-triposr', name: 'TripoSR (StabilityAI Fast Mesh)', kind: 'mesh', protocol: 'huggingface', baseUrl: 'https://api-inference.huggingface.co/models/stabilityai/TripoSR', model: 'stabilityai/TripoSR', apiKey: '', isLocal: false, builtIn: true }
            ];
        }

        if (!Array.isArray(state.providers) || state.providers.length === 0) state.providers = getDefaultProviders();
        if (!state.activeProceduralProviderId) state.activeProceduralProviderId = 'builtin-gemini';
        if (!state.activeMeshProviderId) state.activeMeshProviderId = 'builtin-hf-hunyuan1';

        function getProviderById(id) {
            if (!id || !Array.isArray(state.providers)) return null;
            return state.providers.find(p => p.id === id) || null;
        }

        function resetProviderForm() {
            if (providerEditId) providerEditId.value = '';
            if (providerFormHeading) providerFormHeading.textContent = 'Add / Edit Provider';
            if (providerNameInput) providerNameInput.value = '';
            if (providerKindSelect) providerKindSelect.value = 'procedural';
            if (providerProtocolSelect) providerProtocolSelect.value = 'openai-compat';
            if (providerModelInput) providerModelInput.value = '';
            if (providerBaseUrlInput) providerBaseUrlInput.value = '';
            if (providerApiKeyInput) { providerApiKeyInput.value = ''; providerApiKeyInput.type = 'password'; }
            if (providerIsLocalInput) providerIsLocalInput.checked = false;
            if (providerTestStatus) { providerTestStatus.textContent = ''; providerTestStatus.className = 'provider-test-status hidden'; }
        }

        function loadProviderIntoForm(p) {
            if (!p) return;
            if (providerEditId) providerEditId.value = p.id || '';
            if (providerFormHeading) providerFormHeading.textContent = `Editing: ${p.name}`;
            if (providerNameInput) providerNameInput.value = p.name || '';
            if (providerKindSelect) providerKindSelect.value = p.kind || 'procedural';
            if (providerProtocolSelect) providerProtocolSelect.value = p.protocol || 'openai-compat';
            if (providerModelInput) providerModelInput.value = p.model || '';
            if (providerBaseUrlInput) providerBaseUrlInput.value = p.baseUrl || '';
            if (providerApiKeyInput) providerApiKeyInput.value = p.apiKey || '';
            if (providerIsLocalInput) providerIsLocalInput.checked = Boolean(p.isLocal);
            if (providerTestStatus) { providerTestStatus.textContent = ''; providerTestStatus.className = 'provider-test-status hidden'; }
        }

        function buildSettingsPayload() {
            const gemini = getProviderById('builtin-gemini');
            const hf = getProviderById('builtin-hf-hunyuan1') || (state.providers || []).find(p => p.protocol === 'huggingface');
            const customProviders = (state.providers || []).filter(p => !p.builtIn);
            return {
                geminiApiKey: gemini ? (gemini.apiKey || '') : '',
                geminiModel: gemini ? (gemini.model || 'gemini-2.5-flash') : 'gemini-2.5-flash',
                huggingFaceToken: hf ? (hf.apiKey || '') : '',
                huggingFaceEndpoint: hf ? (hf.baseUrl || 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1') : 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1',
                providers: state.providers,
                customProviders,
                autoOptimize: inputAutoOptimize ? inputAutoOptimize.checked : true,
                dracoCompression: inputDracoCompression ? inputDracoCompression.checked : true,
                textureFormat: selectTextureFormat ? selectTextureFormat.value : 'webp',
                maxPayloadMB: inputMaxPayloadMb ? parseFloat(inputMaxPayloadMb.value) || 5 : 5
            };
        }

        function syncProviderSelects() {
            const providers = state.providers || [];
            if (selectProviderA) {
                const prev = selectProviderA.value || state.activeProceduralProviderId;
                const procedural = providers.filter(p => p.kind === 'procedural');
                selectProviderA.innerHTML = '';
                procedural.forEach(p => {
                    const opt = document.createElement('option');
                    opt.value = p.id;
                    opt.textContent = `${p.name} (${p.model || p.protocol})`;
                    selectProviderA.appendChild(opt);
                });
                if (procedural.some(p => p.id === prev)) selectProviderA.value = prev;
                else if (procedural.length > 0) selectProviderA.value = procedural[0].id;
                state.activeProceduralProviderId = selectProviderA.value;
            }
            if (selectEndpointB) {
                const prevUrl = selectEndpointB.value;
                const meshProviders = providers.filter(p => p.kind === 'mesh');
                selectEndpointB.innerHTML = '';
                meshProviders.forEach(p => {
                    const opt = document.createElement('option');
                    opt.value = p.baseUrl || p.model || p.id;
                    opt.setAttribute('data-provider-id', p.id);
                    opt.textContent = `${p.name}${p.isLocal ? ' [Local]' : ''}`;
                    selectEndpointB.appendChild(opt);
                });
                if (prevUrl && Array.from(selectEndpointB.options).some(o => o.value === prevUrl)) {
                    selectEndpointB.value = prevUrl;
                }
            }
        }

        function renderProvidersList() {
            if (!providersListEl) return;
            providersListEl.innerHTML = '';
            (state.providers || []).forEach(p => {
                const card = document.createElement('div');
                card.className = 'provider-card';
                const info = document.createElement('div');
                info.className = 'provider-card-info';
                const titleRow = document.createElement('div');
                titleRow.className = 'provider-card-title-row';

                const nameSpan = document.createElement('span');
                nameSpan.className = 'provider-card-name';
                nameSpan.textContent = p.name;
                titleRow.appendChild(nameSpan);

                const locPill = document.createElement('span');
                locPill.className = `provider-pill ${p.isLocal ? 'pill-local' : 'pill-remote'}`;
                locPill.textContent = p.isLocal ? 'Local' : 'Remote';
                titleRow.appendChild(locPill);

                const kindPill = document.createElement('span');
                kindPill.className = `provider-pill ${p.kind === 'mesh' ? 'pill-mesh' : 'pill-procedural'}`;
                kindPill.textContent = p.kind === 'mesh' ? 'Mesh' : 'Code';
                titleRow.appendChild(kindPill);

                const keyPill = document.createElement('span');
                keyPill.className = 'provider-pill';
                keyPill.textContent = p.apiKey ? 'Key Set' : (p.isLocal ? 'No Key Needed' : 'No Key');
                titleRow.appendChild(keyPill);

                const meta = document.createElement('div');
                meta.className = 'provider-card-meta';
                meta.textContent = `${p.protocol} | ${p.model || '-'} | ${p.baseUrl || '-'}`;
                info.appendChild(titleRow);
                info.appendChild(meta);

                const actions = document.createElement('div');
                actions.className = 'provider-card-actions';

                const btnEdit = document.createElement('button');
                btnEdit.type = 'button';
                btnEdit.className = 'btn btn-secondary';
                btnEdit.textContent = 'Edit';
                btnEdit.addEventListener('click', () => loadProviderIntoForm(p));
                actions.appendChild(btnEdit);

                const btnTest = document.createElement('button');
                btnTest.type = 'button';
                btnTest.className = 'btn btn-secondary';
                btnTest.textContent = 'Test';
                btnTest.addEventListener('click', () => {
                    if (providerTestStatus) {
                        providerTestStatus.textContent = `Testing ${p.name}...`;
                        providerTestStatus.className = 'provider-test-status status-pending';
                    }
                    postMessage({ type: 'testProvider', provider: p });
                });
                actions.appendChild(btnTest);

                if (!p.builtIn) {
                    const btnDel = document.createElement('button');
                    btnDel.type = 'button';
                    btnDel.className = 'btn btn-secondary';
                    btnDel.textContent = 'Remove';
                    btnDel.addEventListener('click', () => {
                        state.providers = state.providers.filter(item => item.id !== p.id);
                        if (providerEditId && providerEditId.value === p.id) resetProviderForm();
                        renderProvidersList();
                        syncProviderSelects();
                        postMessage({ type: 'saveSettings', settings: buildSettingsPayload() });
                    });
                    actions.appendChild(btnDel);
                }

                card.appendChild(info);
                card.appendChild(actions);
                providersListEl.appendChild(card);
            });
        }

        function openSettingsModal(activeTab = 'providers') {
            if (!settingsModal) return;
            settingsModal.classList.remove('hidden');
            if (tabSettingsProviders && tabSettingsOptimization && panelSettingsProviders && panelSettingsOptimization) {
                const showProviders = activeTab !== 'optimization';
                tabSettingsProviders.classList.toggle('active', showProviders);
                tabSettingsOptimization.classList.toggle('active', !showProviders);
                panelSettingsProviders.classList.toggle('hidden', !showProviders);
                panelSettingsProviders.classList.toggle('active', showProviders);
                panelSettingsOptimization.classList.toggle('hidden', showProviders);
                panelSettingsOptimization.classList.toggle('active', !showProviders);
            }
            renderProvidersList();
            postMessage({ type: 'requestSettings' });
        }

        if (tabSettingsProviders && tabSettingsOptimization && panelSettingsProviders && panelSettingsOptimization) {
            tabSettingsProviders.addEventListener('click', () => {
                tabSettingsProviders.classList.add('active');
                tabSettingsOptimization.classList.remove('active');
                panelSettingsProviders.classList.remove('hidden');
                panelSettingsProviders.classList.add('active');
                panelSettingsOptimization.classList.add('hidden');
                panelSettingsOptimization.classList.remove('active');
            });
            tabSettingsOptimization.addEventListener('click', () => {
                tabSettingsOptimization.classList.add('active');
                tabSettingsProviders.classList.remove('active');
                panelSettingsOptimization.classList.remove('hidden');
                panelSettingsOptimization.classList.add('active');
                panelSettingsProviders.classList.add('hidden');
                panelSettingsProviders.classList.remove('active');
            });
        }

        document.querySelectorAll('.btn-preset-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                const preset = PROVIDER_PRESETS[btn.getAttribute('data-preset')];
                if (!preset) return;
                resetProviderForm();
                if (providerFormHeading) providerFormHeading.textContent = `New ${preset.name}`;
                if (providerNameInput) providerNameInput.value = preset.name;
                if (providerKindSelect) providerKindSelect.value = preset.kind;
                if (providerProtocolSelect) providerProtocolSelect.value = preset.protocol;
                if (providerModelInput) providerModelInput.value = preset.model;
                if (providerBaseUrlInput) providerBaseUrlInput.value = preset.baseUrl;
                if (providerIsLocalInput) providerIsLocalInput.checked = preset.isLocal;
            });
        });

        if (btnOpenSettings) btnOpenSettings.addEventListener('click', () => openSettingsModal('providers'));
        if (btnManageApisA) btnManageApisA.addEventListener('click', () => { if (generateModal) generateModal.classList.add('hidden'); openSettingsModal('providers'); });
        if (btnManageApisB) btnManageApisB.addEventListener('click', () => { if (generateModal) generateModal.classList.add('hidden'); openSettingsModal('providers'); });
        if (btnCloseSettings && settingsModal) btnCloseSettings.addEventListener('click', () => settingsModal.classList.add('hidden'));
        if (settingsModal) settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) settingsModal.classList.add('hidden'); });
        if (btnToggleProviderKey && providerApiKeyInput) btnToggleProviderKey.addEventListener('click', () => { providerApiKeyInput.type = providerApiKeyInput.type === 'password' ? 'text' : 'password'; });
        if (btnProviderCancel) btnProviderCancel.addEventListener('click', () => resetProviderForm());
        if (btnProviderTest) {
            btnProviderTest.addEventListener('click', () => {
                const candidate = {
                    id: (providerEditId && providerEditId.value) || 'draft-provider',
                    name: (providerNameInput && providerNameInput.value.trim()) || 'Custom Provider',
                    kind: providerKindSelect ? providerKindSelect.value : 'procedural',
                    protocol: providerProtocolSelect ? providerProtocolSelect.value : 'openai-compat',
                    model: providerModelInput ? providerModelInput.value.trim() : '',
                    baseUrl: providerBaseUrlInput ? providerBaseUrlInput.value.trim() : '',
                    apiKey: providerApiKeyInput ? providerApiKeyInput.value.trim() : '',
                    isLocal: providerIsLocalInput ? providerIsLocalInput.checked : false
                };
                if (providerTestStatus) {
                    providerTestStatus.textContent = `Testing ${candidate.name}...`;
                    providerTestStatus.className = 'provider-test-status status-pending';
                }
                postMessage({ type: 'testProvider', provider: candidate });
            });
        }
        if (btnProviderSave) {
            btnProviderSave.addEventListener('click', () => {
                const name = providerNameInput ? providerNameInput.value.trim() : '';
                const baseUrl = providerBaseUrlInput ? providerBaseUrlInput.value.trim() : '';
                const model = providerModelInput ? providerModelInput.value.trim() : '';
                const kind = providerKindSelect ? providerKindSelect.value : 'procedural';
                const protocol = providerProtocolSelect ? providerProtocolSelect.value : 'openai-compat';
                const apiKey = providerApiKeyInput ? providerApiKeyInput.value.trim() : '';
                const isLocal = providerIsLocalInput ? providerIsLocalInput.checked : false;
                if (!name || (!baseUrl && !model)) {
                    showNotification('Provider name and Base URL or Model ID are required.', 'warning');
                    return;
                }
                const existing = getProviderById(providerEditId ? providerEditId.value.trim() : '');
                if (existing) {
                    existing.name = name; existing.kind = kind; existing.protocol = protocol;
                    existing.baseUrl = baseUrl; existing.model = model; existing.apiKey = apiKey; existing.isLocal = isLocal;
                } else {
                    state.providers.push({ id: `custom-${Date.now()}`, name, kind, protocol, baseUrl, model, apiKey, isLocal, builtIn: false });
                }
                renderProvidersList();
                syncProviderSelects();
                resetProviderForm();
                postMessage({ type: 'saveSettings', settings: buildSettingsPayload() });
            });
        }
        if (btnClearSettings) {
            btnClearSettings.addEventListener('click', () => {
                state.providers = (state.providers || []).map(p => ({ ...p, apiKey: '' }));
                resetProviderForm();
                renderProvidersList();
                syncProviderSelects();
                postMessage({ type: 'saveSettings', settings: buildSettingsPayload() });
            });
        }
        if (btnSaveSettings) {
            btnSaveSettings.addEventListener('click', () => {
                postMessage({ type: 'saveSettings', settings: buildSettingsPayload() });
            });
        }
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && settingsModal && !settingsModal.classList.contains('hidden')) {
                settingsModal.classList.add('hidden');
            }
        });
        syncProviderSelects();

        // Dismiss Notification
        if (btnDismissNotification && notificationBanner) {
            btnDismissNotification.addEventListener('click', () => {
                notificationBanner.classList.add('hidden');
            });
        }

        // File Importer & Drag-and-Drop
        initFileImporter();

        // --- Side Drawer Toggle, Tabs, Resize & Scene Tree ---
        initSideDrawer();

        const btnNewScript = document.getElementById('btn-new-script');
        if (btnNewScript) {
            btnNewScript.addEventListener('click', () => {
                const newAsset = {
                    id: `custom_${Date.now()}`,
                    name: 'New Procedural Model',
                    type: 'procedural',
                    code: `function createModel(THREE) {\n    const group = new THREE.Group();\n    \n    // Create custom geometry & materials\n    const geom = new THREE.TorusKnotGeometry(0.6, 0.2, 64, 16);\n    const mat = new THREE.MeshStandardMaterial({\n        color: 0x38bdf8,\n        roughness: 0.2,\n        metalness: 0.8\n    });\n    \n    const mesh = new THREE.Mesh(geom, mat);\n    mesh.position.y = 0.8;\n    mesh.castShadow = true;\n    group.add(mesh);\n    \n    return group;\n}`,
                    status: 'ready',
                    error: null,
                    timestamp: new Date().toLocaleTimeString()
                };
                assetLibrary.unshift(newAsset);
                updateAssetShelfUI();
                openCodeEditorModal(newAsset);
                evalProceduralCode(newAsset.code, newAsset.name, newAsset.id);
            });
        }

        // Initialize Floating, Draggable, Resizable, and Minimizable Code Editor Window
        initFloatingEditorWindow();

        // Live Auto-Update as User Types in Code Editor
        const toggleLivePreview = document.getElementById('toggle-live-preview');
        let liveUpdateDebounceTimer = null;

        if (codeEditorTextarea) {
            codeEditorTextarea.addEventListener('input', () => {
                if (!toggleLivePreview || toggleLivePreview.checked) {
                    if (liveUpdateDebounceTimer) clearTimeout(liveUpdateDebounceTimer);
                    liveUpdateDebounceTimer = setTimeout(() => {
                        const editedCode = codeEditorTextarea.value;
                        const asset = assetLibrary.find(a => a.id === currentlyEditingAssetId);
                        const assetName = asset ? asset.name : 'Custom Asset';
                        evalProceduralCode(editedCode, assetName, currentlyEditingAssetId);
                        const updatedAsset = assetLibrary.find(a => a.id === currentlyEditingAssetId);
                        if (editorErrorBadge) {
                            if (updatedAsset && updatedAsset.error) {
                                editorErrorBadge.textContent = `Live Error: ${updatedAsset.error}`;
                                editorErrorBadge.classList.remove('hidden');
                            } else {
                                editorErrorBadge.classList.add('hidden');
                            }
                        }
                    }, 250);
                }
            });
        }

        if (btnApplyCode && codeEditorTextarea) {
            btnApplyCode.addEventListener('click', () => {
                const editedCode = codeEditorTextarea.value;
                const asset = assetLibrary.find(a => a.id === currentlyEditingAssetId);
                const assetName = asset ? asset.name : 'Custom Asset';
                evalProceduralCode(editedCode, assetName, currentlyEditingAssetId);
                const updatedAsset = assetLibrary.find(a => a.id === currentlyEditingAssetId);
                if (updatedAsset && updatedAsset.status === 'ready') {
                    if (codeEditorModal) codeEditorModal.classList.add('hidden');
                } else if (updatedAsset && updatedAsset.error && editorErrorBadge) {
                    editorErrorBadge.textContent = `Error: ${updatedAsset.error}`;
                    editorErrorBadge.classList.remove('hidden');
                }
            });
        }
    }

    /**
     * Initializes Dragging, Minimizing, Maximizing, and 8-Way Resizing for the Code Editor Window
     */
    function initFloatingEditorWindow() {
        const editorModal = document.getElementById('code-editor-modal');
        const editorWindow = document.getElementById('code-editor-window');
        const editorHeader = document.getElementById('editor-modal-header');
        const btnMinimize = document.getElementById('btn-minimize-editor');
        const btnMaximize = document.getElementById('btn-maximize-editor');
        const btnClose = document.getElementById('btn-close-editor');

        if (!editorWindow || !editorHeader) return;

        let isDragging = false;
        let isResizing = false;
        let resizeDir = '';
        let startX = 0, startY = 0;
        let startLeft = 0, startTop = 0;
        let startWidth = 0, startHeight = 0;
        let savedRectBeforeMax = null;

        // --- Minimize / Expand Toggle ---
        if (btnMinimize) {
            btnMinimize.addEventListener('click', (e) => {
                e.stopPropagation();
                const isMin = editorWindow.classList.toggle('minimized');
                btnMinimize.textContent = isMin ? '🗖' : '🗕';
                btnMinimize.title = isMin ? 'Expand Editor' : 'Minimize Editor';
            });
        }

        // --- Maximize / Restore Toggle ---
        if (btnMaximize) {
            btnMaximize.addEventListener('click', (e) => {
                e.stopPropagation();
                if (editorWindow.classList.contains('maximized')) {
                    editorWindow.classList.remove('maximized');
                    if (savedRectBeforeMax) {
                        editorWindow.style.left = `${savedRectBeforeMax.left}px`;
                        editorWindow.style.top = `${savedRectBeforeMax.top}px`;
                        editorWindow.style.width = `${savedRectBeforeMax.width}px`;
                        editorWindow.style.height = `${savedRectBeforeMax.height}px`;
                    }
                    btnMaximize.textContent = '🗖';
                    btnMaximize.title = 'Maximize';
                } else {
                    savedRectBeforeMax = {
                        left: editorWindow.offsetLeft,
                        top: editorWindow.offsetTop,
                        width: editorWindow.offsetWidth,
                        height: editorWindow.offsetHeight
                    };
                    editorWindow.classList.remove('minimized');
                    if (btnMinimize) {
                        btnMinimize.textContent = '🗕';
                        btnMinimize.title = 'Minimize Editor';
                    }
                    editorWindow.classList.add('maximized');
                    btnMaximize.textContent = '🗗';
                    btnMaximize.title = 'Restore Window';
                }
            });
        }

        // --- Close Button ---
        if (btnClose && editorModal) {
            btnClose.addEventListener('click', () => {
                editorModal.classList.add('hidden');
            });
        }

        // --- Dragging by Header ---
        editorHeader.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.btn-win-ctrl') || editorWindow.classList.contains('maximized')) return;
            isDragging = true;
            editorWindow.classList.add('is-dragging');

            const rect = editorWindow.getBoundingClientRect();
            startLeft = rect.left;
            startTop = rect.top;
            startX = e.clientX;
            startY = e.clientY;

            // Set explicit left/top to avoid layout snapping
            editorWindow.style.right = 'auto';
            editorWindow.style.bottom = 'auto';
            editorWindow.style.left = `${startLeft}px`;
            editorWindow.style.top = `${startTop}px`;

            try {
                editorHeader.setPointerCapture(e.pointerId);
            } catch (_) {}
        });

        editorHeader.addEventListener('pointermove', (e) => {
            if (!isDragging) return;
            const deltaX = e.clientX - startX;
            const deltaY = e.clientY - startY;

            const maxLeft = Math.max(10, window.innerWidth - editorWindow.offsetWidth - 10);
            const maxTop = Math.max(10, window.innerHeight - 40);

            const newLeft = Math.max(5, Math.min(startLeft + deltaX, maxLeft));
            const newTop = Math.max(5, Math.min(startTop + deltaY, maxTop));

            editorWindow.style.left = `${newLeft}px`;
            editorWindow.style.top = `${newTop}px`;
        });

        const stopDrag = (e) => {
            if (isDragging) {
                isDragging = false;
                editorWindow.classList.remove('is-dragging');
                try {
                    if (e && e.pointerId && editorHeader.hasPointerCapture(e.pointerId)) {
                        editorHeader.releasePointerCapture(e.pointerId);
                    }
                } catch (_) {}
            }
        };

        editorHeader.addEventListener('pointerup', stopDrag);
        editorHeader.addEventListener('pointercancel', stopDrag);

        // --- 8-Way Multi-Directional Resizing ---
        const resizeHandles = editorWindow.querySelectorAll('.win-resize-handle');
        resizeHandles.forEach((handle) => {
            handle.addEventListener('pointerdown', (e) => {
                if (editorWindow.classList.contains('maximized') || editorWindow.classList.contains('minimized')) return;
                isResizing = true;
                resizeDir = handle.dataset.direction || 'se';

                const rect = editorWindow.getBoundingClientRect();
                startLeft = rect.left;
                startTop = rect.top;
                startWidth = rect.width;
                startHeight = rect.height;
                startX = e.clientX;
                startY = e.clientY;

                editorWindow.style.right = 'auto';
                editorWindow.style.bottom = 'auto';
                editorWindow.style.left = `${startLeft}px`;
                editorWindow.style.top = `${startTop}px`;
                editorWindow.style.width = `${startWidth}px`;
                editorWindow.style.height = `${startHeight}px`;

                try {
                    handle.setPointerCapture(e.pointerId);
                } catch (_) {}
                e.stopPropagation();
            });

            handle.addEventListener('pointermove', (e) => {
                if (!isResizing) return;
                const deltaX = e.clientX - startX;
                const deltaY = e.clientY - startY;

                const minW = 300;
                const minH = 140;
                const maxW = window.innerWidth - 10;
                const maxH = window.innerHeight - 10;

                let newW = startWidth;
                let newH = startHeight;
                let newL = startLeft;
                let newT = startTop;

                // Horizontal resizing (East / West)
                if (resizeDir.includes('e')) {
                    newW = Math.max(minW, Math.min(startWidth + deltaX, maxW - startLeft));
                } else if (resizeDir.includes('w')) {
                    const proposedW = startWidth - deltaX;
                    if (proposedW >= minW && startLeft + deltaX >= 5) {
                        newW = proposedW;
                        newL = startLeft + deltaX;
                    }
                }

                // Vertical resizing (North / South)
                if (resizeDir.includes('s')) {
                    newH = Math.max(minH, Math.min(startHeight + deltaY, maxH - startTop));
                } else if (resizeDir.includes('n')) {
                    const proposedH = startHeight - deltaY;
                    if (proposedH >= minH && startTop + deltaY >= 5) {
                        newH = proposedH;
                        newT = startTop + deltaY;
                    }
                }

                editorWindow.style.width = `${newW}px`;
                editorWindow.style.height = `${newH}px`;
                editorWindow.style.left = `${newL}px`;
                editorWindow.style.top = `${newT}px`;
            });

            const stopResize = (e) => {
                if (isResizing) {
                    isResizing = false;
                    try {
                        if (e && e.pointerId && handle.hasPointerCapture(e.pointerId)) {
                            handle.releasePointerCapture(e.pointerId);
                        }
                    } catch (_) {}
                }
            };

            handle.addEventListener('pointerup', stopResize);
            handle.addEventListener('pointercancel', stopResize);
        });
    }

    /**
     * Initializes Interactive Help & User Guide Modal Dialog
     */
    function initHelpModal() {
        const helpModal = document.getElementById('help-modal');
        const btnOpenHelp = document.getElementById('btn-open-help');
        const btnCloseHelp = document.getElementById('btn-close-help-modal');
        const tabHotkeys = document.getElementById('help-tab-hotkeys');
        const tabFaq = document.getElementById('help-tab-faq');
        const panelHotkeys = document.getElementById('help-panel-hotkeys');
        const panelFaq = document.getElementById('help-panel-faq');
        const faqSearch = document.getElementById('help-faq-search');
        const faqContainer = document.getElementById('faq-accordion-container');
        const btnGenerateManual = document.getElementById('btn-generate-user-manual');

        function toggleHelp(show) {
            if (!helpModal) return;
            const isVisible = !helpModal.classList.contains('hidden');
            const target = (typeof show === 'boolean') ? show : !isVisible;
            if (target) {
                helpModal.classList.remove('hidden');
            } else {
                helpModal.classList.add('hidden');
            }
        }

        window.toggleHelpModal = toggleHelp;

        if (btnOpenHelp) btnOpenHelp.addEventListener('click', () => toggleHelp(true));
        if (btnCloseHelp) btnCloseHelp.addEventListener('click', () => toggleHelp(false));

        if (helpModal) {
            helpModal.addEventListener('click', (e) => {
                if (e.target === helpModal) toggleHelp(false);
            });
        }

        // Tab Switching
        if (tabHotkeys && tabFaq && panelHotkeys && panelFaq) {
            tabHotkeys.addEventListener('click', () => {
                tabHotkeys.classList.add('active');
                tabFaq.classList.remove('active');
                panelHotkeys.classList.remove('hidden');
                panelFaq.classList.add('hidden');
            });

            tabFaq.addEventListener('click', () => {
                tabFaq.classList.add('active');
                tabHotkeys.classList.remove('active');
                panelFaq.classList.remove('hidden');
                panelHotkeys.classList.add('hidden');
            });
        }

        // Live FAQ Instant Search Filter
        if (faqSearch && faqContainer) {
            faqSearch.addEventListener('input', () => {
                const query = faqSearch.value.toLowerCase().trim();
                const items = faqContainer.querySelectorAll('.faq-item');
                items.forEach(item => {
                    const text = item.textContent.toLowerCase();
                    if (!query || text.includes(query)) {
                        item.style.display = '';
                        if (query) item.setAttribute('open', '');
                    } else {
                        item.style.display = 'none';
                    }
                });
            });
        }

        // Workspace Documentation Generator
        if (btnGenerateManual) {
            btnGenerateManual.addEventListener('click', () => {
                postMessage({ type: 'generateUserManual' });
                showNotification('Generating TesselForge User Manual...', 'info');
            });
        }
    }

    /**
     * UI Notifications and Loading Spinners
     */
    function showLoading(msg) {
        if (loadingOverlay && loadingText) {
            loadingText.textContent = msg || 'Loading...';
            loadingOverlay.classList.remove('hidden');
        }
    }

    function hideLoading() {
        if (loadingOverlay) {
            loadingOverlay.classList.add('hidden');
        }
    }

    function showNotification(msg, type = 'info') {
        if (notificationBanner && notificationText) {
            notificationText.textContent = msg;
            const notifIcon = document.getElementById('notification-icon');
            notificationBanner.classList.remove('success', 'error', 'warn', 'hidden');
            notificationBanner.classList.add(type);
            if (notifIcon) {
                if (type === 'success') notifIcon.innerHTML = '<i data-lucide="check"></i>';
                else if (type === 'error') notifIcon.innerHTML = '<i data-lucide="x-circle"></i>';
                else if (type === 'warn') notifIcon.innerHTML = '<i data-lucide="alert-triangle"></i>';
                else notifIcon.innerHTML = '<i data-lucide="info"></i>';
                if (typeof lucide !== 'undefined') lucide.createIcons({ root: notifIcon });
            }
            notificationBanner.classList.remove('hidden');
            setTimeout(() => {
                notificationBanner.classList.add('hidden');
            }, 6000);
        }
    }

    /**
     * Animation Loop (Kickstarts on-demand render cycle)
     */
    function animate() {
        requestRender();
    }

    /**
     * Fallback 2D/3D Mock Canvas for test/headless runner
     */
    function initFallbackCanvasRenderer() {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        function renderFallback() {
            if (state.disposed) return;
            ctx.fillStyle = '#18181b';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // Draw grid lines
            if (state.showGrid) {
                ctx.strokeStyle = 'rgba(56, 189, 248, 0.15)';
                ctx.lineWidth = 1;
                for (let x = 0; x < canvas.width; x += 40) {
                    ctx.beginPath();
                    ctx.moveTo(x, 0);
                    ctx.lineTo(x, canvas.height);
                    ctx.stroke();
                }
                for (let y = 0; y < canvas.height; y += 40) {
                    ctx.beginPath();
                    ctx.moveTo(0, y);
                    ctx.lineTo(canvas.width, y);
                    ctx.stroke();
                }
            }

            // Draw wireframe/solid showcase sphere
            const cx = canvas.width / 2;
            const cy = canvas.height / 2;
            ctx.beginPath();
            ctx.arc(cx, cy, 60, 0, Math.PI * 2);
            if (state.wireframe) {
                ctx.strokeStyle = '#38bdf8';
                ctx.lineWidth = 2;
                ctx.stroke();
            } else {
                ctx.fillStyle = '#38bdf8';
                ctx.fill();
            }
        }

        renderFallback();
        updateLiveMetrics(null, 32768);
    }

    /**
     * Host Message Dispatcher
     */
    window.addEventListener('message', (event) => {
        const message = event.data;
        if (!message) return;

        switch (message.type) {
            case 'batchOptimizationProgress':
                showLoading(`Batch Draco Optimizer [${message.current}/${message.total}]: Compressing ${message.fileName}...`);
                break;

            case 'batchOptimizationCompleted':
                hideLoading();
                const totalSavedMB = ((message.totalSavedBytes || 0) / (1024 * 1024)).toFixed(2);
                showNotification(`Batch Draco Optimizer: Saved ${totalSavedMB} MB across ${message.results ? message.results.length : 0} models!`, 'info');
                break;
            case 'workspaceAssetsLoaded':
                if (Array.isArray(message.assets)) {
                    handleWorkspaceAssetsLoaded(message.assets);
                }
                break;
            case 'loadModel':
                loadModelFromBase64(message.glbBase64, message.fileName, message.fileSize);
                break;

            case 'loadGlbBinary':
                if (message.payload) {
                    loadModelFromBase64(message.payload.buffer, message.payload.filename);
                }
                break;

            case 'evalProceduralCode':
            case 'loadProceduralCode':
                evalProceduralCode(message.code, message.prompt);
                break;

            case 'executeProceduralScript':
                if (message.payload) {
                    evalProceduralCode(message.payload.script, message.payload.prompt);
                }
                break;

            case 'setViewportMode':
                if (message.payload && message.payload.mode) {
                    setViewportMode(message.payload.mode);
                } else if (message.mode) {
                    setViewportMode(message.mode);
                }
                break;

            case 'setWireframe':
                if (message.payload && typeof message.payload.enabled === 'boolean') {
                    setWireframeMode(message.payload.enabled);
                } else if (typeof message.enabled === 'boolean') {
                    setWireframeMode(message.enabled);
                } else {
                    setWireframeMode();
                }
                break;

            case 'toggleWireframe':
                setWireframeMode();
                break;

            case 'resetCamera':
                if (state.currentModel) {
                    fitCameraToObject(state.currentModel);
                } else {
                    safeResetCamera();
                }
                break;

            case 'setGridVisibility':
                state.showGrid = message.payload ? message.payload.visible : message.visible;
                if (gridHelper) gridHelper.visible = state.showGrid;
                if (btnGrid) btnGrid.classList.toggle('active', state.showGrid);
                break;

            case 'setAxesVisibility':
                state.showAxes = message.payload ? message.payload.visible : message.visible;
                if (axesHelper) axesHelper.visible = state.showAxes;
                if (btnAxes) btnAxes.classList.toggle('active', state.showAxes);
                break;

            case 'setAutoRotate':
                state.autoRotate = message.payload ? message.payload.enabled : message.enabled;
                if (controls) controls.autoRotate = state.autoRotate;
                if (btnAutoRotate) btnAutoRotate.classList.toggle('active', state.autoRotate);
                break;

            case 'showLoading':
                showLoading(message.message || (message.payload && message.payload.message));
                break;

            case 'hideLoading':
                hideLoading();
                break;

            case 'showError':
            case 'reportError':
                showNotification(message.message || (message.payload && message.payload.message) || 'Error occurred', 'error');
                break;

            case 'exportCompleted':
                if (message.success) {
                    showNotification(`Saved: ${message.fileName || 'model.glb'} (${message.filePath || ''})`, 'success');
                } else {
                    showNotification(`Export failed: ${message.error || 'Unknown error'}`, 'error');
                }
                break;

            case 'exportModel':
                exportSceneToFormat((message && message.format) || 'glb');
                break;

            case 'requestExportGlb':
                exportSceneToFormat('glb');
                break;

            case 'refineCompleted': {
                hideLoading();
                if (message.code) {
                    const refinedName = `${state.currentModelName || 'Model'} (Refined: ${message.prompt ? message.prompt.slice(0, 20) : 'Delta'}...)`;
                    evalProceduralCode(message.code, refinedName);
                    showNotification(`Model refined with: "${message.prompt}"`, 'success');
                    log('info', `Model refined successfully with prompt: "${message.prompt}"`);
                }
                break;
            }

            case 'loadOptimizedModel':
                loadModelFromBase64(message.glbBase64, message.fileName, message.fileSize);
                if (message.stats) {
                    log('info', `Loaded optimized model (${message.stats.compressionRatio || ''})`);
                }
                break;

            case 'updateSettings':
                if (message.settings) {
                    if (typeof message.settings.wireframe === 'boolean') setWireframeMode(message.settings.wireframe);
                    if (typeof message.settings.showGrid === 'boolean') {
                        state.showGrid = message.settings.showGrid;
                        if (gridHelper) gridHelper.visible = state.showGrid;
                    }
                    if (typeof message.settings.autoRotate === 'boolean') {
                        state.autoRotate = message.settings.autoRotate;
                        if (controls) controls.autoRotate = state.autoRotate;
                    }
                }
                break;

            case 'openSettings':
                openSettingsModal(message.tab === 'optimization' ? 'optimization' : 'providers');
                break;

            case 'settingsLoaded': {
                const cfg = message.settings || {};
                const runtimeLabel = message.runtime === 'extension'
                    ? 'VS Code Extension'
                    : (message.runtime === 'desktop' ? 'Desktop App' : 'Standalone Web App');
                if (settingsRuntimeBadge) settingsRuntimeBadge.textContent = runtimeLabel;
                const defaults = getDefaultProviders();
                let mergedProviders = Array.isArray(cfg.providers) && cfg.providers.length > 0
                    ? cfg.providers.map(p => ({ ...p }))
                    : defaults.map(p => ({ ...p }));
                if (Array.isArray(cfg.customProviders) && cfg.customProviders.length > 0) {
                    const existingIds = new Set(mergedProviders.map(p => p.id));
                    cfg.customProviders.forEach(cp => {
                        if (cp && cp.id && !existingIds.has(cp.id)) mergedProviders.push({ ...cp, builtIn: false });
                    });
                }
                mergedProviders = mergedProviders.map(p => {
                    if (p.id === 'builtin-gemini') {
                        return { ...p, apiKey: typeof cfg.geminiApiKey === 'string' ? cfg.geminiApiKey : p.apiKey, model: typeof cfg.geminiModel === 'string' && cfg.geminiModel ? cfg.geminiModel : p.model };
                    }
                    if (p.protocol === 'huggingface' && p.builtIn) {
                        return { ...p, apiKey: typeof cfg.huggingFaceToken === 'string' && cfg.huggingFaceToken ? cfg.huggingFaceToken : p.apiKey };
                    }
                    return p;
                });
                state.providers = mergedProviders;
                renderProvidersList();
                syncProviderSelects();
                if (inputAutoOptimize && typeof cfg.autoOptimize === 'boolean') inputAutoOptimize.checked = cfg.autoOptimize;
                if (inputDracoCompression && typeof cfg.dracoCompression === 'boolean') inputDracoCompression.checked = cfg.dracoCompression;
                if (selectTextureFormat && typeof cfg.textureFormat === 'string') selectTextureFormat.value = cfg.textureFormat;
                if (inputMaxPayloadMb && typeof cfg.maxPayloadMB === 'number') inputMaxPayloadMb.value = String(cfg.maxPayloadMB);
                break;
            }

            case 'providerTestResult': {
                const ok = Boolean(message.ok);
                const latency = typeof message.latencyMs === 'number' ? ` (${message.latencyMs}ms)` : '';
                const text = `${ok ? 'Connected' : 'Failed'}${latency}: ${message.message || ''}`;
                if (providerTestStatus) {
                    providerTestStatus.textContent = text;
                    providerTestStatus.className = `provider-test-status ${ok ? 'status-ok' : 'status-err'}`;
                }
                showNotification(text, ok ? 'success' : 'error');
                break;
            }

            case 'settingsSaved':
                if (message.success) showNotification('Settings saved.', 'success');
                else showNotification(message.error || 'Failed to save settings.', 'error');
                break;
        }
    });

    // Start on DOMContentLoaded or immediate
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initViewport);
    } else {
        initViewport();
    }
})();
setInterval(() => { if (typeof window.lucide !== 'undefined') window.lucide.createIcons(); }, 1000);
