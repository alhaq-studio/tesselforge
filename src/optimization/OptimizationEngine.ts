import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { draco, prune, dedup, textureCompress } from '@gltf-transform/functions';
import { OptimizationOptions, OptimizationResult } from './types';
import { Logger } from '../core/Logger';

/**
 * Optimizes a raw GLB binary buffer using gltf-transform v4 with:
 * - Draco geometry compression on vertex attributes
 * - Prune unused nodes/materials
 * - Deduplicate identical accessors
 * - Texture compression/resize via textureCompress
 */
export async function optimizeGlb(
    glbBuffer: Uint8Array,
    options: OptimizationOptions = {}
): Promise<OptimizationResult> {
    const startTime = Date.now();
    const originalSizeBytes = glbBuffer.byteLength;

    try {
        // Initialize IO with all glTF extensions support
        const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

        // Register draco3d encoder & decoder
        let dracoReady = false;
        try {
            // @ts-expect-error draco3d does not ship TypeScript declarations
            const draco3d = await import('draco3d');
            const createEncoder = draco3d.createEncoderModule || (draco3d as any).default?.createEncoderModule;
            const createDecoder = draco3d.createDecoderModule || (draco3d as any).default?.createDecoderModule;
            if (createEncoder && createDecoder) {
                const [encoder, decoder] = await Promise.all([createEncoder(), createDecoder()]);
                io.registerDependencies({
                    'draco3d.encoder': encoder,
                    'draco3d.decoder': decoder
                });
                dracoReady = true;
            }
        } catch (dracoLoadErr) {
            Logger.warn(`OptimizationEngine: Failed to load draco3d modules: ${dracoLoadErr}`);
        }

        // Read GLB binary into a gltf-transform Document
        const document = await io.readBinary(glbBuffer);

        // Build the transform pipeline
        const transforms: Parameters<typeof document.transform> = [];

        // 1. Prune unused nodes, materials, accessors
        if (options.enablePrune !== false) {
            transforms.push(prune());
            Logger.debug('OptimizationEngine: Prune transform queued.');
        }

        // 2. Deduplicate identical accessors and textures
        if (options.enableDedup !== false) {
            transforms.push(dedup());
            Logger.debug('OptimizationEngine: Dedup transform queued.');
        }

        // 3. Texture compression / resize (only when sharp encoder is available)
        let texturesProcessed = 0;
        const textures = document.getRoot().listTextures();
        if (textures.length > 0) {
            const maxTexSize = options.maxTextureSize || 1024;
            try {
                const sharpMod = await import('sharp').catch(() => null);
                const sharpFn = (sharpMod as any)?.default ?? sharpMod;
                if (typeof sharpFn === 'function') {
                    transforms.push(
                        textureCompress({
                            encoder: sharpFn,
                            resize: [maxTexSize, maxTexSize],
                        })
                    );
                    texturesProcessed = textures.length;
                    Logger.debug(`OptimizationEngine: Texture compress/resize queued (max ${maxTexSize}px).`);
                } else {
                    Logger.warn('OptimizationEngine: sharp encoder unavailable in standalone bundle; skipping textureCompress.');
                }
            } catch (texErr: unknown) {
                const msg = texErr instanceof Error ? texErr.message : String(texErr);
                Logger.warn(`OptimizationEngine: Texture compression setup skipped: ${msg}`);
            }
        }

        // 4. Apply Draco compression (only when draco3d WASM loaded)
        let dracoApplied = false;
        if (options.enableDraco !== false && dracoReady) {
            try {
                transforms.push(
                    draco({
                        method: 'edgebreaker',
                        encodeSpeed: 5,
                        decodeSpeed: 5,
                        quantizePosition: 14,
                        quantizeNormal: 10,
                        quantizeTexcoord: 12,
                        quantizeColor: 8,
                        quantizeGeneric: 12,
                    })
                );
                dracoApplied = true;
                Logger.debug('OptimizationEngine: Draco compression queued.');
            } catch (dracoErr: unknown) {
                const msg = dracoErr instanceof Error ? dracoErr.message : String(dracoErr);
                Logger.warn(`OptimizationEngine: Draco compression setup failed, skipping: ${msg}`);
            }
        }

        // Execute all transforms (redirect stdout console.log to stderr so JSON-RPC stdio stays clean)
        if (transforms.length > 0) {
            const origConsoleLog = console.log;
            const origConsoleInfo = console.info;
            console.log = (...a: unknown[]) => console.error(...a);
            console.info = (...a: unknown[]) => console.error(...a);
            try {
                await document.transform(...transforms);
            } finally {
                console.log = origConsoleLog;
                console.info = origConsoleInfo;
            }
        }

        // Write optimized Document back to GLB binary
        const optimizedGlb = await io.writeBinary(document);
        const optimizedSizeBytes = optimizedGlb.byteLength;
        const compressionRatio = originalSizeBytes > 0
            ? optimizedSizeBytes / originalSizeBytes
            : 1.0;
        const maxPayload = (options.maxPayloadMB || 5) * 1024 * 1024;

        Logger.info(
            `OptimizationEngine: ${(originalSizeBytes / 1024).toFixed(1)} KB → ${(optimizedSizeBytes / 1024).toFixed(1)} KB ` +
            `(${Math.round((1 - compressionRatio) * 100)}% reduction, Draco: ${dracoApplied})`
        );

        return {
            success: true,
            optimizedGlb: new Uint8Array(optimizedGlb),
            stats: {
                originalSizeBytes,
                optimizedSizeBytes,
                compressionRatio,
                dracoApplied,
                texturesProcessed,
                texturesSkipped: textures.length - texturesProcessed,
                payloadUnderBudget: optimizedSizeBytes <= maxPayload,
                durationMs: Date.now() - startTime
            }
        };
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`OptimizationEngine: Pipeline failed: ${errorMsg}`);

        // Graceful fallback: return the original buffer unchanged
        return {
            success: false,
            optimizedGlb: new Uint8Array(glbBuffer),
            stats: {
                originalSizeBytes,
                optimizedSizeBytes: originalSizeBytes,
                compressionRatio: 1.0,
                dracoApplied: false,
                texturesProcessed: 0,
                payloadUnderBudget: originalSizeBytes <= ((options.maxPayloadMB || 5) * 1024 * 1024),
                durationMs: Date.now() - startTime
            },
            error: errorMsg
        };
    }
}
