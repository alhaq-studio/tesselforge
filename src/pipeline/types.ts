export type GenerationTargetType = 'model' | 'world';

export interface ProjectTurn {
    role: 'user' | 'model';
    action: 'generate' | 'refine';
    generationType: GenerationTargetType;
    prompt: string;
    summary: string;
    codeSnippet?: string;
    timestamp: string;
}

export interface ProjectContextRecord {
    id: string;
    name: string;
    mode: GenerationTargetType;
    stylePreset: string;
    description: string;
    activeScript: string;
    sceneSummary: string;
    assets: string[];
    history: ProjectTurn[];
    createdAt: string;
    updatedAt: string;
}

export interface ProjectSummary {
    id: string;
    name: string;
    mode: GenerationTargetType;
    stylePreset: string;
    description: string;
    turnCount: number;
    assetCount: number;
    hasActiveScript: boolean;
    updatedAt: string;
}

export interface GeminiGenerationOptions {
    prompt: string;
    apiKey: string;
    modelName?: string;
    temperature?: number;
    generationType?: GenerationTargetType;
    stylePreset?: string;
    projectContext?: ProjectContextRecord;
    sceneSummary?: string;
}

export interface GeminiRefinementOptions {
    originalCode: string;
    refinementPrompt: string;
    targetMeshName?: string;
    apiKey: string;
    modelName?: string;
    temperature?: number;
    generationType?: GenerationTargetType;
    projectContext?: ProjectContextRecord;
    sceneSummary?: string;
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
    generationType?: GenerationTargetType;
    code?: string;
    glbBinary?: Uint8Array;
    modelUsed?: string;
    error?: string;
}
