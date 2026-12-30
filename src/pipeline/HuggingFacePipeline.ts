import { HuggingFaceGenerationOptions, GenerationResult } from './types';
import { Logger } from '../core/Logger';

/**
 * Well-known HuggingFace 3D model endpoints for the dropdown selector.
 */
export const HUGGINGFACE_3D_ENDPOINTS = [
    {
        id: 'stabilityai/TripoSR',
        name: 'TripoSR (Stability AI)',
        url: 'https://api-inference.huggingface.co/models/stabilityai/TripoSR'
    },
    {
        id: 'TencentARC/Hunyuan3D-1',
        name: 'Hunyuan3D (Tencent ARC)',
        url: 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1'
    },
    {
        id: 'openai/shap-e',
        name: 'Shap-E (OpenAI)',
        url: 'https://api-inference.huggingface.co/models/openai/shap-e'
    }
];

/**
 * Validates that a binary response looks like a valid GLB file.
 * GLB magic number: 0x46546C67 ("glTF" in ASCII, little-endian)
 */
function isValidGlb(buffer: Uint8Array): boolean {
    if (buffer.byteLength < 12) return false;
    // GLB magic: 0x67 0x6C 0x54 0x46 → "glTF"
    return (
        buffer[0] === 0x67 &&
        buffer[1] === 0x6C &&
        buffer[2] === 0x54 &&
        buffer[3] === 0x46
    );
}

/**
 * Generates a 3D mesh via HuggingFace Inference API.
 *
 * Sends a text prompt to the configured endpoint and expects a binary .glb response.
 * Falls back to JSON-wrapped base64 if the endpoint returns JSON.
 */
export async function generateWithHuggingFace(
    options: HuggingFaceGenerationOptions
): Promise<GenerationResult> {
    const { prompt, token, endpoint, timeoutMs } = options;

    if (!token) {
        return {
            success: false,
            mode: 'huggingface',
            error: 'HuggingFace access token is not configured. Set HUGGINGFACE_TOKEN in your environment (or "tesselforge.huggingFaceToken" in VS Code settings).'
        };
    }

    if (!prompt || prompt.trim().length === 0) {
        return {
            success: false,
            mode: 'huggingface',
            error: 'Prompt cannot be empty.'
        };
    }

    const apiUrl = endpoint || HUGGINGFACE_3D_ENDPOINTS[0].url;
    const timeout = timeoutMs || 120000; // 2 minute default timeout for 3D inference

    try {
        Logger.info(`HuggingFacePipeline: Sending prompt "${prompt}" to ${apiUrl}`);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json',
                'Accept': 'model/gltf-binary, application/octet-stream, application/json'
            },
            body: JSON.stringify({
                inputs: prompt,
                parameters: {
                    negative_prompt: options.negativePrompt || '',
                    output_format: 'glb'
                },
                options: {
                    wait_for_model: true,
                    use_cache: false
                }
            }),
            signal: controller.signal
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            let errorDetail: string;
            try {
                const errorBody = await response.json();
                errorDetail = (errorBody as Record<string, unknown>).error as string
                    || JSON.stringify(errorBody);
            } catch {
                errorDetail = `HTTP ${response.status} ${response.statusText}`;
            }

            // Handle specific HuggingFace error codes
            if (response.status === 503) {
                return {
                    success: false,
                    mode: 'huggingface',
                    error: `Model is loading on HuggingFace servers. Please try again in 30-60 seconds. (${errorDetail})`
                };
            }

            if (response.status === 401 || response.status === 403) {
                return {
                    success: false,
                    mode: 'huggingface',
                    error: `HuggingFace authentication failed. Please verify your access token. (${errorDetail})`
                };
            }

            return {
                success: false,
                mode: 'huggingface',
                error: `HuggingFace API error: ${errorDetail}`
            };
        }

        const contentType = response.headers.get('content-type') || '';

        // Case 1: Direct binary GLB response
        if (
            contentType.includes('model/gltf-binary') ||
            contentType.includes('application/octet-stream')
        ) {
            const arrayBuffer = await response.arrayBuffer();
            const glbBinary = new Uint8Array(arrayBuffer);

            if (glbBinary.byteLength < 20) {
                return {
                    success: false,
                    mode: 'huggingface',
                    error: 'HuggingFace returned an empty or too-small binary response.'
                };
            }

            if (!isValidGlb(glbBinary)) {
                Logger.warn('HuggingFacePipeline: Response does not have GLB magic header, attempting to use anyway.');
            }

            Logger.info(`HuggingFacePipeline: Received ${(glbBinary.byteLength / 1024).toFixed(1)} KB GLB binary.`);

            return {
                success: true,
                mode: 'huggingface',
                glbBinary
            };
        }

        // Case 2: JSON response (may contain base64-encoded model or download URL)
        if (contentType.includes('application/json')) {
            const jsonBody = await response.json() as Record<string, unknown>;

            // Some endpoints return base64-encoded GLB
            if (typeof jsonBody.data === 'string') {
                const binaryString = Buffer.from(jsonBody.data as string, 'base64');
                const glbBinary = new Uint8Array(binaryString);
                Logger.info(`HuggingFacePipeline: Decoded ${(glbBinary.byteLength / 1024).toFixed(1)} KB GLB from base64 JSON.`);
                return {
                    success: true,
                    mode: 'huggingface',
                    glbBinary
                };
            }

            // Some endpoints return a URL to download
            if (typeof jsonBody.url === 'string') {
                const downloadResp = await fetch(jsonBody.url as string, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (downloadResp.ok) {
                    const arrayBuffer = await downloadResp.arrayBuffer();
                    const glbBinary = new Uint8Array(arrayBuffer);
                    Logger.info(`HuggingFacePipeline: Downloaded ${(glbBinary.byteLength / 1024).toFixed(1)} KB GLB from redirect URL.`);
                    return {
                        success: true,
                        mode: 'huggingface',
                        glbBinary
                    };
                }
            }

            return {
                success: false,
                mode: 'huggingface',
                error: `Unexpected JSON response format from HuggingFace endpoint. Keys: ${Object.keys(jsonBody).join(', ')}`
            };
        }

        // Case 3: Unknown content type — try reading as binary anyway
        const arrayBuffer = await response.arrayBuffer();
        const glbBinary = new Uint8Array(arrayBuffer);

        if (glbBinary.byteLength > 20) {
            Logger.info(`HuggingFacePipeline: Received ${(glbBinary.byteLength / 1024).toFixed(1)} KB from content-type "${contentType}".`);
            return {
                success: true,
                mode: 'huggingface',
                glbBinary
            };
        }

        return {
            success: false,
            mode: 'huggingface',
            error: `HuggingFace returned unsupported content-type "${contentType}" with ${glbBinary.byteLength} bytes.`
        };
    } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
            return {
                success: false,
                mode: 'huggingface',
                error: `HuggingFace request timed out after ${timeout / 1000}s. 3D models may take longer to generate — try increasing the timeout.`
            };
        }

        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`HuggingFacePipeline: Generation failed: ${errorMsg}`);

        return {
            success: false,
            mode: 'huggingface',
            error: `HuggingFace pipeline error: ${errorMsg}`
        };
    }
}
