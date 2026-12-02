export interface GeminiGenerationOptions {
    prompt: string;
    apiKey: string;
    modelName?: string;
    temperature?: number;
}

export interface GeminiRefinementOptions {
    originalCode: string;
    refinementPrompt: string;
    targetMeshName?: string;
    apiKey: string;
    modelName?: string;
    temperature?: number;
}

export interface HuggingFaceGenerationOptions {
    prompt: string;
    token: string;
    endpoint: string;
    negativePrompt?: string;
    timeoutMs?: number;
}

export interface GenerationResult {
    success: boolean;
    mode: 'gemini' | 'huggingface';
    code?: string;
    glbBinary?: Uint8Array;
    error?: string;
}
