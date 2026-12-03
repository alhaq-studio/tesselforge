import { GoogleGenerativeAI } from '@google/generative-ai';
import { GeminiGenerationOptions, GenerationResult } from './types';
import { Logger } from '../core/Logger';

const SYSTEM_PROMPT = `You are an expert 3D artist and Three.js programmer.
When given a description of a 3D object, you MUST respond with ONLY a valid JavaScript code block.

Rules:
1. Write a single function called \`createModel\` that takes \`THREE\` as its only parameter.
2. The function must return a \`THREE.Group\` containing the complete 3D model.
3. Use standard Three.js geometries: BoxGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, TorusGeometry, ExtrudeGeometry, LatheGeometry, BufferGeometry.
4. Use PBR materials: MeshStandardMaterial or MeshPhysicalMaterial with realistic roughness (0.2-0.8) and metalness (0.0-1.0).
5. Use semantic colors (e.g., brown for wood, grey for stone, green for foliage, blue for water).
6. Center the model at origin (0, 0, 0) with the base resting on y = 0.
7. Call geometry.computeVertexNormals() on any custom BufferGeometry.
8. SEMANTIC NAMING MANDATE: Every single \`THREE.Mesh\` and sub-\`THREE.Group\` MUST be explicitly assigned a unique, semantic \`.name\` in snake_case (e.g. \`apex_pyramidion\`, \`granite_shaft\`, \`pedestal_base\`, \`runic_inlay_top\`, \`support_strut_left\`). Never leave a mesh unnamed.
9. Group sub-components logically under the root THREE.Group.
10. Keep the model lightweight (under 5000 triangles).
11. Do NOT use any imports, require statements, or external assets.
12. Output ONLY the code enclosed in \`\`\`javascript ... \`\`\`. Do NOT include any introductory or concluding conversational text.

Example response format:
\`\`\`javascript
function createModel(THREE) {
    const group = new THREE.Group();
    group.name = "ancient_obelisk";
    
    const baseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(2, 0.5, 2),
        new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.8 })
    );
    baseMesh.name = "pedestal_base";
    group.add(baseMesh);
    
    return group;
}
\`\`\``;

function normalizeCode(code: string): string {
    let clean = code.trim();

    // 1. If function is named anything other than createModel, rename it
    clean = clean.replace(
        /(?:function\s+|const\s+)(?:createMesh|createScene|generateMesh|buildModel|generateModel)\s*(?:=\s*(?:function)?\s*)?\(([^)]*)\)/g,
        'function createModel($1)'
    );

    // 2. If it is raw statements without an enclosing function, wrap it
    const hasFunction = /function\s+createModel\s*\(/.test(clean);
    if (!hasFunction) {
        clean = `function createModel(THREE) {\n${clean}\nif (typeof group !== 'undefined') return group;\nreturn null;\n}`;
    }

    return clean;
}

function extractCodeBlock(text: string): string | null {
    if (!text || typeof text !== 'string') return null;

    // 1. Standard fenced code blocks
    const fencedMatches = [...text.matchAll(/```(?:javascript|js)?\s*\n?([\s\S]*?)```/g)];
    if (fencedMatches.length > 0) {
        for (const match of fencedMatches) {
            const candidate = match[1].trim();
            if (candidate.length > 10) {
                return normalizeCode(candidate);
            }
        }
    }

    // 2. Unclosed fenced code block (token cutoff)
    const unclosedMatch = text.match(/```(?:javascript|js)?\s*\n?([\s\S]+)$/);
    if (unclosedMatch && unclosedMatch[1]) {
        const candidate = unclosedMatch[1].trim();
        if (candidate.length > 10) {
            return normalizeCode(candidate);
        }
    }

    // 3. Raw function declaration
    const declIndex = text.search(/(?:function\s+|const\s+|let\s+|var\s+)/);
    if (declIndex !== -1) {
        const candidate = text.substring(declIndex).trim();
        return normalizeCode(candidate);
    }

    if (text.includes('THREE')) {
        return normalizeCode(text.trim());
    }

    return null;
}

export async function generateWithGemini(
    options: GeminiGenerationOptions
): Promise<GenerationResult> {
    const { prompt, apiKey, modelName, temperature } = options;

    if (!apiKey) {
        return {
            success: false,
            mode: 'gemini',
            error: 'Gemini API key is not configured. Set "tesselforge.geminiApiKey" in VS Code settings.'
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
        const targetModel = (modelName && modelName.trim().length > 0)
            ? modelName.trim()
            : 'gemini-3.7-flash';

        Logger.info(`GeminiPipeline: Generating 3D code for "${prompt}" targeting model ${targetModel}`);
        const genAI = new GoogleGenerativeAI(apiKey);

        // Candidate cascade: starts with target model, falls back across all active 3.x/2.5 tiers
        const candidateModels = [
            targetModel,
            'gemini-3.7-flash',
            'gemini-3.5-flash',
            'gemini-3.6-flash',
            'gemini-3.1-flash-lite',
            'gemini-flash-latest'
        ];
        const uniqueModels = [...new Set(candidateModels)];

        let responseText = '';
        let primaryError: string | null = null;
        const errors: string[] = [];

        for (const modelToTry of uniqueModels) {
            try {
                if (modelToTry !== targetModel) {
                    Logger.warn(`GeminiPipeline: Cascading to model "${modelToTry}"...`);
                }

                try {
                    const model = genAI.getGenerativeModel({
                        model: modelToTry,
                        systemInstruction: SYSTEM_PROMPT,
                        generationConfig: {
                            temperature: temperature ?? 0.7,
                            maxOutputTokens: 8192,
                        }
                    });

                    const result = await model.generateContent(`Create a 3D model of: ${prompt}`);
                    responseText = result.response.text();
                } catch (subErr) {
                    // Fallback to inline system prompt for models that do not support systemInstruction
                    Logger.debug(`GeminiPipeline: Retrying "${modelToTry}" with inlined prompt...`);
                    const model = genAI.getGenerativeModel({
                        model: modelToTry,
                        generationConfig: {
                            temperature: temperature ?? 0.7,
                            maxOutputTokens: 8192,
                        }
                    });

                    const inlinedPrompt = `${SYSTEM_PROMPT}\n\nTask: Create a 3D model of: ${prompt}`;
                    const result = await model.generateContent(inlinedPrompt);
                    responseText = result.response.text();
                }

                if (responseText && responseText.trim().length > 0) {
                    Logger.info(`GeminiPipeline: Generation succeeded with model "${modelToTry}".`);
                    break;
                }
            } catch (err: unknown) {
                const errStr = err instanceof Error ? err.message : String(err);
                if (!primaryError) primaryError = errStr;
                errors.push(`${modelToTry}: ${errStr}`);
                Logger.warn(`GeminiPipeline: Model "${modelToTry}" failed (${errStr.slice(0, 120)}).`);
                continue;
            }
        }

        if (!responseText) {
            const displayError = primaryError || errors.join('; ') || 'All Gemini models failed to respond.';
            Logger.error(`GeminiPipeline: All models exhausted. Last error: ${displayError}`);
            return {
                success: false,
                mode: 'gemini',
                error: `Gemini API error: ${displayError}`
            };
        }

        const code = extractCodeBlock(responseText);
        if (!code) {
            Logger.warn('GeminiPipeline: Could not extract valid code block from response.');
            return {
                success: false,
                mode: 'gemini',
                error: 'Failed to extract valid Three.js code from Gemini response.'
            };
        }

        Logger.info(`GeminiPipeline: Successfully prepared ${code.length} chars of Three.js procedural code.`);
        return {
            success: true,
            mode: 'gemini',
            code
        };
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`GeminiPipeline: Unhandled generation failure: ${errorMsg}`);
        return {
            success: false,
            mode: 'gemini',
            error: `Gemini API error: ${errorMsg}`
        };
    }
}

const REFINEMENT_SYSTEM_PROMPT = `You are an expert 3D artist and Three.js programmer specializing in procedural asset modification.
You will be provided with an EXISTING \`createModel(THREE)\` function and a REFINEMENT REQUEST from the user.

Rules:
1. Modify the existing \`createModel(THREE)\` code to satisfy the user's refinement request.
2. Maintain the overall structure, base geometry, and function signature \`function createModel(THREE)\`.
3. Preserve or assign semantic snake_case names (\`.name = "..."\`) for all \`THREE.Mesh\` and sub-\`THREE.Group\` nodes.
4. You may add, replace, or customize geometries, sub-components, materials (MeshStandardMaterial, MeshPhysicalMaterial), colors, roughness, metalness, textures, or wireframes.
5. The model must remain centered at origin (0, 0, 0) with the base resting on y = 0.
6. Keep triangles optimized (< 5000 triangles).
7. Output ONLY the updated JavaScript function enclosed in \`\`\`javascript ... \`\`\`. Do NOT include any conversational text.`;

export async function refineWithGemini(
    options: import('./types').GeminiRefinementOptions
): Promise<GenerationResult> {
    const { originalCode, refinementPrompt, targetMeshName, apiKey, modelName, temperature } = options;

    if (!apiKey) {
        return {
            success: false,
            mode: 'gemini',
            error: 'Gemini API key is not configured. Set "tesselforge.geminiApiKey" in VS Code settings.'
        };
    }

    if (!refinementPrompt || refinementPrompt.trim().length === 0) {
        return {
            success: false,
            mode: 'gemini',
            error: 'Refinement prompt cannot be empty.'
        };
    }

    if (!originalCode || originalCode.trim().length === 0) {
        return generateWithGemini({
            prompt: refinementPrompt,
            apiKey,
            modelName,
            temperature
        });
    }

    try {
        const targetModel = (modelName && modelName.trim().length > 0)
            ? modelName.trim()
            : 'gemini-3.7-flash';

        const targetLog = targetMeshName ? ` [Target: "${targetMeshName}"]` : '';
        Logger.info(`GeminiPipeline: Refining 3D code${targetLog} with prompt "${refinementPrompt}" targeting model ${targetModel}`);
        const genAI = new GoogleGenerativeAI(apiKey);

        const candidateModels = [
            targetModel,
            'gemini-3.7-flash',
            'gemini-3.5-flash',
            'gemini-3.6-flash',
            'gemini-3.1-flash-lite',
            'gemini-flash-latest'
        ];
        const uniqueModels = [...new Set(candidateModels)];

        let responseText = '';
        let primaryError: string | null = null;
        const errors: string[] = [];

        let targetContext = '';
        if (targetMeshName && targetMeshName.trim()) {
            targetContext = `\nFOCUSED TARGET SUB-COMPONENT: "${targetMeshName.trim()}"\nApply your modifications specifically to the mesh or group named "${targetMeshName.trim()}" while ensuring harmonious integration with the rest of the model.\n`;
        }

        const userPrompt = `EXISTING 3D SCRIPT:
\`\`\`javascript
${originalCode}
\`\`\`
${targetContext}
USER REFINEMENT REQUEST:
${refinementPrompt}

Please output ONLY the updated createModel(THREE) function in a \`\`\`javascript code block.`;

        for (const modelToTry of uniqueModels) {
            try {
                if (modelToTry !== targetModel) {
                    Logger.warn(`GeminiPipeline: Cascading refinement to model "${modelToTry}"...`);
                }

                try {
                    const model = genAI.getGenerativeModel({
                        model: modelToTry,
                        systemInstruction: REFINEMENT_SYSTEM_PROMPT,
                        generationConfig: {
                            temperature: temperature ?? 0.6,
                            maxOutputTokens: 8192,
                        }
                    });

                    const result = await model.generateContent(userPrompt);
                    responseText = result.response.text();
                } catch (subErr) {
                    Logger.debug(`GeminiPipeline: Retrying refinement with inlined prompt for "${modelToTry}"...`);
                    const model = genAI.getGenerativeModel({
                        model: modelToTry,
                        generationConfig: {
                            temperature: temperature ?? 0.6,
                            maxOutputTokens: 8192,
                        }
                    });

                    const inlinedPrompt = `${REFINEMENT_SYSTEM_PROMPT}\n\n${userPrompt}`;
                    const result = await model.generateContent(inlinedPrompt);
                    responseText = result.response.text();
                }

                if (responseText && responseText.trim().length > 0) {
                    Logger.info(`GeminiPipeline: Refinement succeeded with model "${modelToTry}".`);
                    break;
                }
            } catch (err: unknown) {
                const errStr = err instanceof Error ? err.message : String(err);
                if (!primaryError) primaryError = errStr;
                errors.push(`${modelToTry}: ${errStr}`);
                Logger.warn(`GeminiPipeline: Refinement model "${modelToTry}" failed (${errStr.slice(0, 120)}).`);
                continue;
            }
        }

        if (!responseText) {
            const displayError = primaryError || errors.join('; ') || 'All Gemini models failed to respond.';
            Logger.error(`GeminiPipeline: All refinement models exhausted. Last error: ${displayError}`);
            return {
                success: false,
                mode: 'gemini',
                error: `Gemini API error: ${displayError}`
            };
        }

        const code = extractCodeBlock(responseText);
        if (!code) {
            Logger.warn('GeminiPipeline: Could not extract valid code block from refinement response.');
            return {
                success: false,
                mode: 'gemini',
                error: 'Failed to extract valid Three.js code from Gemini refinement response.'
            };
        }

        Logger.info(`GeminiPipeline: Successfully refined ${code.length} chars of Three.js procedural code.`);
        return {
            success: true,
            mode: 'gemini',
            code
        };
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`GeminiPipeline: Unhandled refinement failure: ${errorMsg}`);
        return {
            success: false,
            mode: 'gemini',
            error: `Gemini API error: ${errorMsg}`
        };
    }
}

