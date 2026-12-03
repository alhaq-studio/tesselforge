export type TextureFormat = 'webp' | 'png' | 'jpeg';

export interface AiProviderConfig {
    id: string;
    name: string;
    kind: 'procedural' | 'mesh';
    protocol: 'gemini' | 'openai-compat' | 'huggingface' | 'custom-mesh-http';
    baseUrl?: string;
    model?: string;
    apiKey?: string;
    isLocal?: boolean;
}

export interface TesselForgeConfig {
    geminiApiKey: string;
    geminiModel: string;
    huggingFaceToken: string;
    huggingFaceEndpoint: string;
    assetsDirectory: string;
    autoOptimize: boolean;
    dracoCompression: boolean;
    textureFormat: TextureFormat;
    maxPayloadMB: number;
    customProviders?: AiProviderConfig[];
}

export type ConfigKey = keyof TesselForgeConfig;
