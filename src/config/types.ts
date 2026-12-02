export type TextureFormat = 'webp' | 'png' | 'jpeg';

export interface SynthoMeshConfig {
    geminiApiKey: string;
    geminiModel: string;
    huggingFaceToken: string;
    huggingFaceEndpoint: string;
    assetsDirectory: string;
    autoOptimize: boolean;
    dracoCompression: boolean;
    textureFormat: TextureFormat;
    maxPayloadMB: number;
}

export type ConfigKey = keyof SynthoMeshConfig;
