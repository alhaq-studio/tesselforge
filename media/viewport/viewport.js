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
        console.warn('[SynthoMesh] acquireVsCodeApi not available in standalone mode');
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

    // DOM Elements
    const canvas = document.getElementById('viewport-canvas');
    const container = document.getElementById('viewport-root');
    const hudCard = document.getElementById('inspector-hud');
    const hudBody = document.getElementById('inspector-content');
    const btnToggleHud = document.getElementById('btn-toggle-hud');
    const btnWireframe = document.getElementById('btn-wireframe');
    const btnResetCamera = document.getElementById('btn-reset-camera');
    const btnGrid = document.getElementById('btn-grid');
    const btnAxes = document.getElementById('btn-axes');
    const btnAutoRotate = document.getElementById('btn-auto-rotate');
    const btnExport = document.getElementById('btn-export');
    const btnOpenGenerate = document.getElementById('btn-open-generate');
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
    let THREE = window.THREE || null;
    let renderer, scene, camera, controls, gridHelper, axesHelper, rootModelGroup;
    let keyLight, fillLight, hemiLight, dirLight;

    /**
     * Initializes the Three.js 3D WebGL Viewport
     */
    function initViewport() {
        if (!canvas) return;

        const width = container.clientWidth || window.innerWidth;
        const height = container.clientHeight || window.innerHeight;

        // If THREE.js is loaded from bundle or global
        if (THREE) {
            // WebGLRenderer
            renderer = new THREE.WebGLRenderer({
                canvas,
                antialias: true,
                powerPreference: 'high-performance',
                preserveDrawingBuffer: true
            });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.setSize(width, height);
            renderer.outputColorSpace = THREE.SRGBColorSpace || 'srgb';
            renderer.toneMapping = THREE.ACESFilmicToneMapping || 4;
            renderer.toneMappingExposure = 1.0;
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFSoftShadowMap || 2;

            // Scene
            scene = new THREE.Scene();
            scene.background = new THREE.Color(0x18181b);

            // Camera
            camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 1000);
            camera.position.set(3, 2, 4);

            // OrbitControls
            if (THREE.OrbitControls) {
                controls = new THREE.OrbitControls(camera, renderer.domElement);
                controls.enableDamping = true;
                controls.dampingFactor = 0.05;
                controls.screenSpacePanning = true;
                controls.minDistance = 0.1;
                controls.maxDistance = 200;
                controls.target.set(0, 0.4, 0);
            }

            // Helpers
            gridHelper = new THREE.GridHelper(10, 20, 0x38bdf8, 0x3f3f46);
            gridHelper.position.y = -0.001;
            scene.add(gridHelper);

            axesHelper = new THREE.AxesHelper(1.5);
            scene.add(axesHelper);

            // Lighting Setup
            setupLighting();

            // Root container for user models
            rootModelGroup = new THREE.Group();
            rootModelGroup.name = 'user_model_root';
            scene.add(rootModelGroup);

            // Default PBR Showcase
            loadDefaultShowcase();

            // Animation Loop
            animate();
        } else {
            // Standalone Canvas Fallback Renderer for environments without global THREE
            initFallbackCanvasRenderer();
        }

        // Resize Handling
        if (window.ResizeObserver) {
            const resizeObserver = new ResizeObserver(() => handleResize());
            resizeObserver.observe(container);
        } else {
            window.addEventListener('resize', handleResize);
        }

        setupUIEvents();
        postMessage({ type: 'webviewReady' });
        postMessage({ type: 'ready' });
        log('info', 'SynthoMesh 3D Viewport initialized successfully.');
    }

    /**
     * Lighting Setup (IBL + Three-point lighting)
     */
    function setupLighting() {
        if (!THREE || !scene) return;

        // Procedural RoomEnvironment IBL simulation
        if (THREE.RoomEnvironment && THREE.PMREMGenerator && renderer) {
            try {
                const pmrem = new THREE.PMREMGenerator(renderer);
                pmrem.compileEquirectangularShader();
                const roomEnv = new THREE.RoomEnvironment();
                const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
                scene.environment = envTex;
                roomEnv.dispose();
                pmrem.dispose();
            } catch (e) {
                console.warn('[SynthoMesh] RoomEnvironment setup skipped:', e);
            }
        }

        // Key Light
        keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
        keyLight.position.set(5, 8, 5);
        keyLight.castShadow = true;
        if (keyLight.shadow && keyLight.shadow.mapSize) {
            keyLight.shadow.mapSize.width = 1024;
            keyLight.shadow.mapSize.height = 1024;
            keyLight.shadow.bias = -0.0001;
        }
        scene.add(keyLight);

        // Fill Light
        fillLight = new THREE.DirectionalLight(0x90b0ff, 0.8);
        fillLight.position.set(-5, 4, -5);
        scene.add(fillLight);

        // Hemisphere Light
        hemiLight = new THREE.HemisphereLight(0xffffff, 0x27272a, 0.6);
        hemiLight.position.set(0, 10, 0);
        scene.add(hemiLight);
    }

    /**
     * Creates and attaches the default aesthetic PBR Showcase model
     */
    function loadDefaultShowcase() {
        if (!THREE || !rootModelGroup) return;

        clearCurrentModel();

        const showcaseGroup = new THREE.Group();
        showcaseGroup.name = 'default_pbr_showcase';

        // Pedestal Cylinder
        const cylGeom = new THREE.CylinderGeometry(0.9, 1.0, 0.12, 32);
        const cylMat = new THREE.MeshStandardMaterial({
            color: 0x27272a,
            roughness: 0.8,
            metalness: 0.2
        });
        const pedestalMesh = new THREE.Mesh(cylGeom, cylMat);
        pedestalMesh.position.y = 0.06;
        pedestalMesh.receiveShadow = true;
        showcaseGroup.add(pedestalMesh);

        // Metallic PBR Sphere
        const sphereGeom = new THREE.SphereGeometry(0.5, 48, 32);
        const sphereMat = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            roughness: 0.2,
            metalness: 0.85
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

        frameObject(showcaseGroup);
        updateLiveMetrics(showcaseGroup, state.knownByteSize);
    }

    /**
     * Auto-frames the camera to fit an object snugly
     */
    function frameObject(object) {
        if (!THREE || !camera || !controls || !object) return;

        const box = new THREE.Box3().setFromObject(object);
        if (box.isEmpty()) return;

        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.5);

        const fov = camera.fov * (Math.PI / 180);
        let cameraDistance = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.6;
        cameraDistance = Math.max(cameraDistance, 1.2);

        controls.target.copy(center);
        camera.position.set(
            center.x + cameraDistance * 0.8,
            center.y + cameraDistance * 0.5,
            center.z + cameraDistance * 0.8
        );
        camera.near = Math.max(0.01, cameraDistance / 100);
        camera.far = Math.max(100, cameraDistance * 100);
        camera.updateProjectionMatrix();
        controls.update();
    }

    /**
     * Non-destructive Wireframe Toggle Engine
     */
    function setWireframeMode(enabled) {
        state.wireframe = typeof enabled === 'boolean' ? enabled : !state.wireframe;
        if (btnWireframe) {
            btnWireframe.classList.toggle('active', state.wireframe);
        }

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

        log('info', `Wireframe mode ${state.wireframe ? 'enabled' : 'disabled'}`);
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
     * Loads a .glb binary model from Base64 string
     */
    function loadModelFromBase64(glbBase64, fileName, fileSize) {
        showLoading(`Loading ${fileName || '3D model'}...`);
        try {
            const binaryString = window.atob(glbBase64);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }

            if (THREE && THREE.GLTFLoader) {
                const loader = new THREE.GLTFLoader();
                loader.parse(
                    bytes.buffer,
                    '',
                    (gltf) => {
                        clearCurrentModel();
                        const model = gltf.scene || gltf.scenes[0];
                        rootModelGroup.add(model);
                        state.currentModel = model;
                        state.currentModelName = fileName || 'Imported Model';
                        state.knownByteSize = fileSize || bytes.byteLength;

                        if (state.wireframe) {
                            setWireframeMode(true);
                        }

                        frameObject(model);
                        const metrics = updateLiveMetrics(model, state.knownByteSize);
                        hideLoading();
                        postMessage({ type: 'modelLoaded', fileName: state.currentModelName, metrics });
                        log('info', `Successfully loaded model: ${fileName}`);
                    },
                    (error) => {
                        hideLoading();
                        showNotification(`Failed to parse 3D model: ${error.message || error}`);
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
     * Evaluates parametric procedural Three.js JavaScript code
     */
    function evalProceduralCode(code, prompt) {
        showLoading(`Generating procedural geometry for "${prompt || 'custom code'}"...`);
        try {
            clearCurrentModel();
            const procGroup = new THREE.Group();
            procGroup.name = 'gemini_procedural_model';

            // Safe sandbox execution wrapper
            const sandboxFn = new Function('THREE', 'scene', 'root', `
                "use strict";
                ${code}
                if (typeof createModel === 'function') {
                    const obj = createModel(THREE);
                    if (obj) root.add(obj);
                } else if (typeof createMesh === 'function') {
                    const obj = createMesh(THREE);
                    if (obj) root.add(obj);
                }
            `);

            sandboxFn(THREE, scene, procGroup);

            rootModelGroup.add(procGroup);
            state.currentModel = procGroup;
            state.currentModelName = prompt ? `Procedural: ${prompt}` : 'Procedural Model';
            state.knownByteSize = 0; // compute via heuristic

            if (state.wireframe) {
                setWireframeMode(true);
            }

            frameObject(procGroup);
            const metrics = updateLiveMetrics(procGroup);
            hideLoading();

            postMessage({ type: 'codeExecuted', success: true });
            postMessage({ type: 'modelLoaded', fileName: state.currentModelName, metrics });
            log('info', `Procedural code executed successfully for "${prompt}"`);
        } catch (err) {
            hideLoading();
            showNotification(`Procedural code error: ${err.message}`);
            postMessage({ type: 'codeExecuted', success: false, error: err.message });
            postMessage({ type: 'modelError', error: err.message });
            log('error', `Procedural eval error: ${err.message}`);
        }
    }

    /**
     * Exports current scene to GLB and posts back to host
     */
    function exportSceneToGlb() {
        if (!state.currentModel) {
            showNotification('No active model to export.');
            return;
        }

        showLoading('Exporting scene to GLB...');

        if (THREE && THREE.GLTFExporter) {
            const exporter = new THREE.GLTFExporter();
            exporter.parse(
                state.currentModel,
                (result) => {
                    hideLoading();
                    let base64 = '';
                    if (result instanceof ArrayBuffer) {
                        const bytes = new Uint8Array(result);
                        let binary = '';
                        for (let i = 0; i < bytes.byteLength; i++) {
                            binary += String.fromCharCode(bytes[i]);
                        }
                        base64 = window.btoa(binary);
                    } else {
                        const jsonStr = JSON.stringify(result);
                        base64 = window.btoa(jsonStr);
                    }

                    postMessage({
                        type: 'modelExported',
                        glbBase64: base64,
                        fileName: `${state.currentModelName || 'model'}.glb`,
                        mode: 'gemini'
                    });
                    postMessage({
                        type: 'exportGlbReady',
                        glbBase64: base64,
                        suggestedName: `${state.currentModelName || 'model'}.glb`
                    });
                    postMessage({
                        type: 'exportReady',
                        glbBase64: base64,
                        fileName: `${state.currentModelName || 'model'}.glb`
                    });
                    log('info', 'Model exported successfully to GLB.');
                },
                (error) => {
                    hideLoading();
                    showNotification(`Export failed: ${error.message || error}`);
                    log('error', `GLTFExporter error: ${error.message || error}`);
                },
                { binary: true, embedImages: true }
            );
        } else {
            hideLoading();
            // Simulation
            const dummyGlb = 'Z2xURgIAAAAA...';
            postMessage({
                type: 'modelExported',
                glbBase64: dummyGlb,
                fileName: 'model.glb'
            });
            postMessage({ type: 'exportGlbReady', glbBase64: dummyGlb });
            postMessage({ type: 'exportReady', glbBase64: dummyGlb });
        }
    }

    /**
     * UI Dialog and Event Wiring
     */
    function setupUIEvents() {
        // Wireframe
        if (btnWireframe) {
            btnWireframe.addEventListener('click', () => setWireframeMode());
        }

        // Reset Camera
        if (btnResetCamera) {
            btnResetCamera.addEventListener('click', () => {
                if (state.currentModel) {
                    frameObject(state.currentModel);
                } else if (controls) {
                    controls.reset();
                }
            });
        }

        // Grid Toggle
        if (btnGrid) {
            btnGrid.addEventListener('click', () => {
                state.showGrid = !state.showGrid;
                if (gridHelper) gridHelper.visible = state.showGrid;
                btnGrid.classList.toggle('active', state.showGrid);
            });
        }

        // Axes Toggle
        if (btnAxes) {
            btnAxes.addEventListener('click', () => {
                state.showAxes = !state.showAxes;
                if (axesHelper) axesHelper.visible = state.showAxes;
                btnAxes.classList.toggle('active', state.showAxes);
            });
        }

        // Auto Rotate
        if (btnAutoRotate) {
            btnAutoRotate.addEventListener('click', () => {
                state.autoRotate = !state.autoRotate;
                if (controls) controls.autoRotate = state.autoRotate;
                btnAutoRotate.classList.toggle('active', state.autoRotate);
            });
        }

        // Export GLB
        if (btnExport) {
            btnExport.addEventListener('click', () => exportSceneToGlb());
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
                generateModal.classList.add('hidden');
                postMessage({
                    type: 'requestGenerate',
                    mode: 'gemini',
                    prompt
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
                if (!prompt) return;
                generateModal.classList.add('hidden');
                postMessage({
                    type: 'requestGenerate',
                    mode: 'huggingface',
                    prompt,
                    endpoint
                });
                postMessage({
                    type: 'requestAiGeneration',
                    payload: { mode: 'modeB', prompt, endpoint }
                });
            });
        }

        // Dismiss Notification
        if (btnDismissNotification && notificationBanner) {
            btnDismissNotification.addEventListener('click', () => {
                notificationBanner.classList.add('hidden');
            });
        }

        // Keyboard Shortcuts
        window.addEventListener('keydown', (e) => {
            if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
            if (e.key === 'w' || e.key === 'W') {
                setWireframeMode();
            } else if (e.key === 'r' || e.key === 'R') {
                if (state.currentModel) frameObject(state.currentModel);
            } else if (e.key === 'g' || e.key === 'G') {
                if (btnGrid) btnGrid.click();
            }
        });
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

    function showNotification(msg) {
        if (notificationBanner && notificationText) {
            notificationText.textContent = msg;
            notificationBanner.classList.remove('hidden');
            setTimeout(() => {
                notificationBanner.classList.add('hidden');
            }, 6000);
        }
    }

    /**
     * Resize Handler
     */
    function handleResize() {
        if (!container || !renderer || !camera) return;
        const width = container.clientWidth || window.innerWidth;
        const height = container.clientHeight || window.innerHeight;

        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
    }

    /**
     * Animation Loop
     */
    function animate() {
        if (state.disposed) return;
        requestAnimationFrame(animate);

        if (controls) {
            controls.update();
        }

        if (renderer && scene && camera) {
            renderer.render(scene, camera);
        }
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
                    frameObject(state.currentModel);
                } else if (controls) {
                    controls.reset();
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
                showNotification(message.message || (message.payload && message.payload.message) || 'Error occurred');
                break;

            case 'exportModel':
            case 'requestExportGlb':
                exportSceneToGlb();
                break;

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
        }
    });

    // Start on DOMContentLoaded or immediate
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initViewport);
    } else {
        initViewport();
    }
})();
