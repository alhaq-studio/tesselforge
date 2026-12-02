import { GoogleGenerativeAI } from '@google/generative-ai';
import { GeminiGenerationOptions, GenerationResult } from './types';
import { Logger } from '../core/Logger';

/**
 * System prompt that instructs Gemini to output parametric Three.js code
 * as a single `createModel(THREE)` function returning a THREE.Group.
 */
const SYSTEM_PROMPT = `You are a expert 3D artist and Three.js programmer.
When given a description of a 3D object, you MUST respond with ONLY a JavaScript code block.

Rules:
1. Write a single function called \`createModel\` that takes \`THREE\` as its only parameter.
2. The function must return a \`THREE.Group\` containing the complete 3D model.
3. Use standard Three.js geometries: BoxGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, TorusGeometry, ExtrudeGeometry, LatheGeometry, BufferGeometry.
4. Use PBR materials: MeshStandardMaterial or MeshPhysicalMaterial with realistic roughness (0.2–0.8) and metalness (0.0–1.0).
5. Use semantic colors (e.g., brown for wood, grey for stone, green for foliage).
6. Center the model at origin (0, 0, 0) with the base resting on y = 0.
7. Call geometry.computeVertexNormals() on any custom BufferGeometry.
8. Group sub-components logically under the root THREE.Group.
9. Keep the model lightweight (under 5000 triangles).
10. Do NOT use any imports, require statements, or external assets.
11. Do NOT include any explanation text — ONLY the code block.

Example response format:
\`\`\`javascript
function createModel(THREE) {
    const group = new THREE.Group();
    // ... geometry and materials ...
    return group;
}
\`\`\``;

/**
 * Extracts a JavaScript code block from Gemini's markdown-formatted response.
 */
function extractCodeBlock(text: string): string | null {
    // Try fenced code block first (```javascript ... ``` or ```js ... ``` or ``` ... ```)
    const fencedMatch = text.match(/```(?:javascript|js)?\s*\n([\s\S]*?)```/);
    if (fencedMatch && fencedMatch[1]) {
        return fencedMatch[1].trim();
    }

    // Try to find a raw function declaration
    const funcMatch = text.match(/(function\s+createModel\s*\([\s\S]*?\n})/);
    if (funcMatch && funcMatch[1]) {
        return funcMatch[1].trim();
    }

    // Last resort: if the entire response looks like code, use it
    if (text.includes('createModel') && text.includes('THREE')) {
        return text.trim();
    }

    return null;
}

/**
 * Generates parametric Three.js code via Google Gemini API.
 */
export async function generateWithGemini(
    options: GeminiGenerationOptions
): Promise<GenerationResult> {
    const { prompt, apiKey, modelName, temperature } = options;

    if (!apiKey) {
        return {
            success: false,
            mode: 'gemini',
            error: 'Gemini API key is not configured. Set "synthomesh.geminiApiKey" in VS Code settings.'
        };
    }

    if (!prompt || prompt.trim().length === 0) {
        return {
            success: false,
            mode: 'gemini',
            error: 'Prompt cannot be empty.'
        };
    }

    try {
        Logger.info(`GeminiPipeline: Generating 3D code for "${prompt}" using model ${modelName || 'gemini-2.0-flash'}`);

        const genAI = new GoogleGenerativeAI(apiKey);
        const targetModel = modelName || 'gemini-2.5-flash';
        let responseText = '';

        try {
            const model = genAI.getGenerativeModel({
                model: targetModel,
                systemInstruction: SYSTEM_PROMPT,
                generationConfig: {
                    temperature: temperature ?? 0.7,
                    maxOutputTokens: 4096,
                }
            });

            const result = await model.generateContent(
                `Create a 3D model of: ${prompt}`
            );
            responseText = result.response.text();
        } catch (err: unknown) {
            const errStr = err instanceof Error ? err.message : String(err);
            if (errStr.includes('404') || errStr.includes('no longer available') || errStr.includes('Not Found')) {
                const fallbackModel = targetModel === 'gemini-2.5-flash' ? 'gemini-1.5-flash' : 'gemini-2.5-flash';
                Logger.warn(`GeminiPipeline: Model "${targetModel}" unavailable (404). Retrying with fallback model "${fallbackModel}"...`);
                const fallbackGenModel = genAI.getGenerativeModel({
                    model: fallbackModel,
                    systemInstruction: SYSTEM_PROMPT,
                    generationConfig: {
                        temperature: temperature ?? 0.7,
                        maxOutputTokens: 4096,
                    }
                });
                const fallbackResult = await fallbackGenModel.generateContent(
                    `Create a 3D model of: ${prompt}`
                );
                responseText = fallbackResult.response.text();
            } else {
                throw err;
            }
        }

        if (!responseText || responseText.trim().length === 0) {
            return {
                success: false,
                mode: 'gemini',
                error: 'Gemini returned an empty response.'
            };
        }

        Logger.debug(`GeminiPipeline: Raw response length: ${responseText.length} chars`);

        // Extract the JavaScript code block
        const code = extractCodeBlock(responseText);
        if (!code) {
            Logger.warn('GeminiPipeline: Could not extract code block from response.');
            return {
                success: false,
                mode: 'gemini',
                error: 'Failed to extract valid Three.js code from Gemini response. The model may not have returned properly formatted code.'
            };
        }

        // Basic validation: check the code contains createModel
        if (!code.includes('createModel')) {
            Logger.warn('GeminiPipeline: Extracted code does not contain createModel function.');
            return {
                success: false,
                mode: 'gemini',
                error: 'Generated code does not contain a createModel function.'
            };
        }

        Logger.info(`GeminiPipeline: Successfully generated ${code.length} chars of Three.js code.`);

        return {
            success: true,
            mode: 'gemini',
            code
        };
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`GeminiPipeline: Generation failed: ${errorMsg}`);

        return {
            success: false,
            mode: 'gemini',
            error: `Gemini API error: ${errorMsg}`
        };
    }
}
