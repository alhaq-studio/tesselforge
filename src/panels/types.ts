/**
 * src/panels/types.ts
 * Bidirectional Host-Webview RPC protocol types, ViewportMetrics, and configuration schemas.
 */

export interface ViewportMetrics {
    /** Total number of triangles/faces across all meshes in the scene */
    triangles: number;
    /** Total number of vertices across all meshes in the scene */
    vertices: number;
    /** Total number of submeshes / mesh instances */
    submeshes: number;
    /** Alias for submeshes / total meshes */
    meshes?: number;
    /** Total count of unique materials */
    materials?: number;
    /** Total count of active textures */
    textures: number;
    /** Maximum texture dimension (e.g. 2048 for a 2048x2048 texture) */
    textureMaxDimension: number;
    /** Array of string representations of texture resolutions (e.g., ['1024x1024', '512x512']) */
    textureResolutions?: string[];
    /** Estimated or exact file payload size in bytes */
    estimatedFileSize: number;
    /** Estimated file size in megabytes */
    estimatedFileSizeMB?: number;
    /** Number of estimated GPU draw calls */
    drawCalls: number;
    /** Number of unique geometry buffers */
    geometries?: number;
    /** Estimated geometry memory consumption in bytes */
    geometriesMemoryBytes?: number;
    /** Estimated texture memory consumption in bytes */
    texturesMemoryBytes?: number;
    /** Bounding box dimensions in world units (meters) */
    dimensions: { x: number; y: number; z: number };
}

export interface ViewportConfig {
    /** Enable OrbitControls smooth damping */
    enableDamping: boolean;
    /** Damping factor for inertia (default: 0.05) */
    dampingFactor: number;
    /** Tone mapping algorithm for realistic PBR rendering */
    toneMapping: 'ACESFilmic' | 'Linear' | 'Reinhard' | 'Cineon' | 'AgX';
    /** Tone mapping exposure multiplier (default: 1.0) */
    exposure: number;
    /** Whether the ground grid helper is visible */
    showGrid: boolean;
    /** Whether the XYZ coordinate axes helper is visible */
    showAxes: boolean;
    /** Whether wireframe rendering mode is globally active */
    wireframe: boolean;
    /** Viewport clear/background color (hex or CSS string) */
    backgroundColor: string | number;
    /** Enable automatic turntable rotation */
    autoRotate: boolean;
    /** Speed of turntable rotation (default: 2.0) */
    autoRotateSpeed?: number;
    /** Camera vertical field of view in degrees (default: 45) */
    fov: number;
    /** Enable procedural IBL / RoomEnvironment lighting */
    environmentLighting: boolean;
    /** Environment reflection blur factor */
    environmentBlur: number;
    /** Enable soft shadow maps */
    shadows: boolean;
    /** Maximum device pixel ratio cap (default: 2.0 for GPU efficiency) */
    maxPixelRatio: number;
}

/**
 * Messages dispatched from VS Code Extension Host -> Webview 3D Viewport
 */
export type HostToWebviewMessage =
    | { type: 'loadModel'; glbBase64: string; fileName: string; fileSize: number; urdfMeshMap?: Record<string, { mimeType: string; base64: string }> }
    | { type: 'attachToChatResult'; ok: boolean; mode?: 'chat' | 'clipboard'; error?: string }
    | { type: 'loadGlbBinary'; payload: { buffer: ArrayBuffer | Uint8Array | string; filename: string } }
    | { type: 'evalProceduralCode'; code: string; prompt: string }
    | { type: 'loadProceduralCode'; code: string; prompt: string }
    | { type: 'executeProceduralScript'; payload: { script: string; prompt: string } }
    | { type: 'setWireframe'; enabled?: boolean; payload?: { enabled: boolean } }
    | { type: 'toggleWireframe' }
    | { type: 'setViewportMode'; mode: 'preview' | 'studio' | 'wireframe'; payload?: { mode: 'preview' | 'studio' | 'wireframe' } }
    | { type: 'resetCamera' }
    | { type: 'setGridVisibility'; visible?: boolean; payload?: { visible: boolean } }
    | { type: 'setAxesVisibility'; visible?: boolean; payload?: { visible: boolean } }
    | { type: 'setAutoRotate'; enabled?: boolean; payload?: { enabled: boolean } }
    | { type: 'showLoading'; message?: string; payload?: { message: string } }
    | { type: 'hideLoading' }
    | { type: 'showError'; message: string; details?: string }
    | { type: 'reportError'; payload: { message: string; details?: string } }
    | { type: 'highlightMesh'; meshName?: string; highlight?: boolean }
    | { type: 'updateSettings'; settings: Partial<ViewportConfig> }
    | { type: 'exportModel'; format?: 'glb' | 'gltf' | 'obj' | 'stl' | 'ply' | 'usdz' | 'html' | 'js' | 'json' }
    | { type: 'requestExportGlb' }
    | { type: 'exportCompleted'; success: boolean; filePath: string; fileName: string; error?: string }
    | { type: 'refineCompleted'; code: string; prompt: string; modelName?: string }
    | { type: 'loadOptimizedModel'; glbBase64: string; fileName: string; fileSize: number; stats?: any }
    | { type: 'workspaceAssetsLoaded'; assets: any[] }
    | { type: 'batchOptimizationProgress'; current: number; total: number; fileName: string }
    | { type: 'batchOptimizationCompleted'; results: Array<{ fileName: string; originalSize: number; optimizedSize: number; savedRatio: number; success: boolean; error?: string }>; totalSavedBytes: number }
    | { type: 'userManualGenerated'; success: boolean; filePath: string; error?: string }
    | { type: 'settingsLoaded'; runtime: 'extension' | 'web' | 'desktop'; settings: Record<string, unknown> }
    | { type: 'settingsSaved'; success: boolean; error?: string }
    | { type: 'openSettings'; tab?: 'providers' | 'optimization' }
    | { type: 'providerTestResult'; providerId?: string; ok: boolean; status?: number; latencyMs?: number; message: string };

/**
 * Messages dispatched from Webview 3D Viewport -> VS Code Extension Host
 */
export type WebviewToHostMessage =
    | { type: 'webviewReady' }
    | { type: 'ready' }
    | { type: 'modelLoaded'; fileName: string; metrics: ViewportMetrics }
    | { type: 'modelError'; error: string; details?: string }
    | { type: 'logError'; payload: { message: string; stack?: string } }
    | { type: 'modelExported'; format?: string; glbBase64?: string; dataBase64?: string; textContent?: string; prompt?: string; fileName?: string; mode?: 'gemini' | 'huggingface' }
    | { type: 'exportGlbReady'; payload?: { buffer?: ArrayBuffer | Uint8Array; glbBase64?: string; dataBase64?: string; textContent?: string; suggestedName?: string }; buffer?: ArrayBuffer | Uint8Array; suggestedName?: string }
    | { type: 'exportReady'; glbBase64?: string; dataBase64?: string; textContent?: string; fileName?: string; format?: string }
    | { type: 'modelMetricsUpdated'; metrics: ViewportMetrics; payload?: ViewportMetrics }
    | { type: 'metricsUpdated'; metrics: ViewportMetrics }
    | { type: 'codeExecuted'; success: boolean; error?: string }
    | { type: 'codeError'; error?: string; message?: string }
    | { type: 'meshSelected'; meshName: string; position?: [number, number, number]; rotation?: [number, number, number]; scale?: [number, number, number] }
    | { type: 'requestGenerate'; mode: 'gemini' | 'huggingface'; prompt: string; endpoint?: string; providerId?: string; provider?: Record<string, unknown> }
    | { type: 'requestAiGeneration'; payload: { mode: 'modeA' | 'modeB'; prompt: string; endpoint?: string } }
    | { type: 'requestRefine'; prompt: string; currentScript?: string; modelName?: string; targetMeshName?: string; providerId?: string; provider?: Record<string, unknown> }
    | { type: 'requestOptimize'; glbBase64: string; fileName: string }
    | { type: 'requestBatchOptimize' }
    | { type: 'requestWorkspaceAssets' }
    | { type: 'attachToChat'; label: string; context: string }
    | { type: 'loadWorkspaceAsset'; filePath?: string; relativePath?: string; format?: string; fileName?: string }
    | { type: 'deleteWorkspaceAsset'; filePath?: string; relativePath?: string }
    | { type: 'saveAssetToWorkspace'; payload?: { buffer?: ArrayBuffer; glbBase64?: string; subfolder?: string; filename?: string }; buffer?: ArrayBuffer; glbBase64?: string; filename?: string }
    | { type: 'generateUserManual' }
    | { type: 'requestSettings' }
    | { type: 'saveSettings'; settings: Record<string, unknown> }
    | { type: 'testProvider'; provider: Record<string, unknown> }
    | { type: 'log'; level: 'info' | 'warn' | 'error'; message: string }
    | { type: 'viewportOverride'; action: 'wireframe' | 'resetCamera'; wireframe?: boolean; cameraPreset?: string; viewportState?: Record<string, unknown> };
