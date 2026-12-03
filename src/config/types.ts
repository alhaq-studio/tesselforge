export type TextureFormat = 'webp' | 'png' | 'jpeg';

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
}

export type ConfigKey = keyof TesselForgeConfig;
