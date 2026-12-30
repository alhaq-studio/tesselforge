export interface McpToolProperty {
    type: string;
    description?: string;
    enum?: string[];
    default?: unknown;
    items?: McpToolProperty;
    properties?: Record<string, McpToolProperty>;
    required?: string[];
}

export interface McpToolInputSchema {
    type: 'object';
    properties: Record<string, McpToolProperty>;
    required?: string[];
}

export interface McpToolDefinition {
    name: string;
    description: string;
    _meta?: Record<string, unknown>;
    inputSchema: McpToolInputSchema;
}

export interface McpGenerate3dInput {
    prompt: string;
    pipeline?: 'local' | 'gemini' | 'huggingface';
    model?: string;
    filename?: string;
    format?: 'glb' | 'gltf' | 'obj' | 'stl' | 'ply' | 'usdz' | 'html' | 'js' | 'json';
    optimize?: boolean;
}

export interface McpRefine3dInput {
    prompt: string;
    originalCode?: string;
    assetPath?: string;
    model?: string;
}

export interface McpExport3dInput {
    format: 'glb' | 'gltf' | 'obj' | 'stl' | 'ply' | 'usdz' | 'html' | 'js' | 'json';
    inputPath?: string;
    outputPath?: string;
}

export interface McpOptimize3dInput {
    inputPath: string;
    outputPath?: string;
    draco?: boolean;
    textureFormat?: 'webp' | 'png' | 'jpeg';
    maxTextureSize?: number;
}

export interface McpPreview3dInput {
    filePath: string;
}

export interface McpListAssetsInput {
    directory?: string;
}

