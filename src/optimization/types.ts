import { TextureFormat } from '../config/types';

export interface OptimizationOptions {
    enableDraco?: boolean;
    dracoCompressionLevel?: number;
    maxTextureSize?: number;
    textureFormat?: TextureFormat;
    convertToWebP?: boolean;
    enablePrune?: boolean;
    enableDedup?: boolean;
    maxPayloadMB?: number;
}

export interface OptimizationStats {
    originalSizeBytes: number;
    optimizedSizeBytes: number;
    compressionRatio: number;
    dracoApplied: boolean;
    texturesProcessed: number;
    texturesSkipped?: number;
    payloadUnderBudget: boolean;
    durationMs: number;
}

export interface OptimizationResult {
    success: boolean;
    optimizedGlb: Uint8Array;
    stats: OptimizationStats;
    error?: string;
}
