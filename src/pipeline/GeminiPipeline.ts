import { GoogleGenAI } from '@google/genai';
import {
    GeminiGenerationOptions,
    GeminiRefinementOptions,
    GenerationResult,
    GenerationTargetType,
    ProjectContextRecord
} from './types';
import { Logger } from '../core/Logger';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const FALLBACK_GEMINI_MODELS = [
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gemini-4-neon',
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
    'gemini-2.0-flash'
];

const GEMINI_4_MODELS = new Set([
    'gemini-4-hydrogen',
    'gemini-4-neon',
    'gemini-4-argon',
    'gemini-4-carbon'
]);

const MODEL_SYSTEM_PROMPT = `You are a master 3D technical artist and Three.js r170 procedural sculptor.
When given a description of a 3D model, respond with ONLY a valid JavaScript code block.

Engineering & Visual Craft Rules:
1. Write a single function \`function createModel(THREE)\` taking \`THREE\` as its only parameter and returning a \`THREE.Group\`.
2. Build rich composite assemblies (4 to 18 named sub-parts) — NEVER return a bare primitive cube or sphere. Combine \`ExtrudeGeometry\`, \`LatheGeometry\`, \`TubeGeometry\`, \`CylinderGeometry\`, \`TorusGeometry\`, \`CapsuleGeometry\`, \`SphereGeometry\`, \`BoxGeometry\`, and custom \`BufferGeometry\` with \`computeVertexNormals()\`.
3. PBR Material Contrast: Use \`THREE.MeshStandardMaterial\` (and \`THREE.MeshPhysicalMaterial\` for glass, clearcoat, water, or gemstones). Pair varied roughness and metalness values (e.g., matte wood 0.82 / metalness 0.0, brushed steel 0.28 / metalness 0.88, polished glass clearcoat 1.0 / transmission 0.75 / ior 1.5). Never put clearcoat/transmission/ior on MeshStandardMaterial.
4. Grounding & Proportions: Center the model on X = 0, Z = 0 with the lowest point resting cleanly on Y = 0. Set \`castShadow = true\` and \`receiveShadow = true\` on meshes.
5. Semantic Naming Mandate: Assign a unique snake_case \`.name\` to every \`THREE.Mesh\` and sub-\`THREE.Group\` (e.g., \`pedestal_base\`, \`brass_bezel_ring\`, \`glass_dome_canopy\`).
6. Keep total triangle count smooth and web-friendly (under 18,000 triangles).
7. Zero external URLs, zero \`import\` / \`require\` statements, zero DOM/network dependencies. Procedural CanvasTextures using \`document.createElement('canvas')\` are allowed only when guarded with \`typeof document !== 'undefined'\`.
8. Maintain full continuity with the active project brief and prior turns when project context is supplied.
9. Output ONLY the code inside \`\`\`javascript ... \`\`\`. No prose before or after.`;

const WORLD_SYSTEM_PROMPT = `You are a master 3D environment artist and Three.js r170 procedural world builder.
When given a description of a 3D world, biome, or full scene, respond with ONLY a valid JavaScript code block.

World & Environment Architecture Rules:
1. Write a single function \`function createModel(THREE)\` taking \`THREE\` as its only parameter and returning a \`THREE.Group\` representing the complete 3D world.
2. Sculpted Terrain Foundation: Create a multi-octave terrain mesh (e.g. \`PlaneGeometry(60, 60, 64, 64)\` rotated \`-Math.PI / 2\` on X) with deterministic trigonometric/ridge height variation, vertex colors (\`vertexColors: true\`) blending elevation zones (shore/sand, meadow/grass, rocky cliff, snow peaks), and call \`terrainGeo.computeVertexNormals()\`.
3. Natural Perimeters: Frame the horizon organically using surrounding mountain ridges, treelines, rock outcrops, cliffs, or shoreline — NEVER enclose an outdoor world in flat box walls.
4. Instanced Foliage & Environmental Props: Use \`THREE.InstancedMesh\` for repeated trees, pines, boulders, grass tufts, lanterns, or structures with deterministic placement aligned accurately to the terrain height function \`getTerrainHeight(x, z)\`, slight random yaw/scale variation, and subtle per-instance color variation via \`setColorAt()\`.
5. Water & Landmarks: When fitting the prompt, include a translucent reflective water surface (\`MeshPhysicalMaterial\` or glossy low-roughness \`MeshStandardMaterial\`) and detailed composite hero landmarks (bridges, ruins, cottages, towers, shrines, docks, sci-fi relays) seated cleanly into the terrain with zero floating gaps.
6. Atmosphere Metadata: Attach \`group.userData.environment\` so the studio viewport automatically applies matching sky, horizon fog, and warm/cool lighting:
   \`group.userData.environment = { backgroundHex: '#101c2c', fogHex: '#101c2c', fogNear: 24, fogFar: 85, sunHex: '#fff1d6', sunIntensity: 1.8, hemiSkyHex: '#87b8e8', hemiGroundHex: '#334135' };\`
7. Semantic Naming Mandate: Every \`THREE.Mesh\`, \`THREE.InstancedMesh\`, and sub-\`THREE.Group\` MUST have a descriptive unique snake_case \`.name\`.
8. Keep world geometry responsive (under 45,000 triangles total) with zero external URLs or imports.
9. Maintain continuity with the active project brief, biome palette, and prior turns when project context is supplied.
10. Output ONLY the code inside \`\`\`javascript ... \`\`\`. No prose before or after.`;

const REFINEMENT_SYSTEM_PROMPT = `You are an expert 3D artist and Three.js r170 programmer specializing in project-aware procedural asset and world modification.
You receive an EXISTING \`createModel(THREE)\` script, optional project conversation history, and a REFINEMENT REQUEST.

Rules:
1. Modify the existing \`createModel(THREE)\` script to fulfill the refinement request while preserving project continuity, existing geometry harmony, and the \`function createModel(THREE)\` signature.
2. Preserve or assign unique semantic snake_case \`.name\` values for every \`THREE.Mesh\`, \`THREE.InstancedMesh\`, and \`THREE.Group\`.
3. Use \`THREE.MeshPhysicalMaterial\` whenever using \`clearcoat\`, \`transmission\`, or \`ior\` (never attach those to \`MeshStandardMaterial\`).
4. Keep single models grounded on Y = 0 and centered on X/Z = 0; for 3D worlds, preserve or refine \`group.userData.environment\` and keep all new props seated on the terrain height function.
5. Zero imports, zero require statements, zero external network assets.
6. Output ONLY the updated JavaScript code inside \`\`\`javascript ... \`\`\`. Do NOT include conversational text.`;

export function normalizeCode(code: string): string {
    let clean = code.trim();

    // Strip leading ES module imports or trailing exports that Gemini might occasionally emit
    clean = clean
        .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
        .replace(/^\s*export\s+default\s+createModel;?\s*$/gm, '')
        .replace(/^\s*export\s+(?=function\s+createModel)/gm, '')
        .trim();

    // If function is named anything other than createModel, rename it
    clean = clean.replace(
        /(?:function\s+|const\s+)(?:createMesh|createScene|createWorld|generateMesh|buildModel|generateModel|buildWorld)\s*(?:=\s*(?:function)?\s*)?\(([^)]*)\)/g,
        'function createModel($1)'
    );

    // If raw statements without an enclosing function, wrap it
    const hasFunction = /function\s+createModel\s*\(/.test(clean);
    if (!hasFunction) {
        clean = `function createModel(THREE) {\n${clean}\nif (typeof group !== 'undefined') return group;\nreturn null;\n}`;
    }

    return clean;
}

export function extractCodeBlock(text: string): string | null {
    if (!text || typeof text !== 'string') return null;

    // 1. Standard fenced code blocks
    const fencedMatches = [...text.matchAll(/```(?:javascript|js|ts)?\s*\n?([\s\S]*?)```/g)];
    if (fencedMatches.length > 0) {
        for (const match of fencedMatches) {
            const candidate = match[1].trim();
            if (candidate.length > 10) {
                return normalizeCode(candidate);
            }
        }
    }

    // 2. Unclosed fenced code block (token cutoff)
    const unclosedMatch = text.match(/```(?:javascript|js|ts)?\s*\n?([\s\S]+)$/);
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

export function validateProceduralSyntax(code: string): { valid: boolean; error?: string } {
    try {
        // Parse-only check (does not execute user code)
        new Function('THREE', `${code}\nreturn typeof createModel === 'function';`);
        return { valid: true };
    } catch (err: unknown) {
        return {
            valid: false,
            error: err instanceof Error ? err.message : String(err)
        };
    }
}

function createGeminiClient(apiKey: string): GoogleGenAI {
    return new GoogleGenAI({
        apiKey,
        httpOptions: {
            headers: {
                'User-Agent': 'aistudio-build',
            }
        }
    });
}

function resolveCandidateModels(modelName?: string): string[] {
    const requested = modelName && modelName.trim().length > 0 ? modelName.trim() : DEFAULT_GEMINI_MODEL;
    const isRetired = /^gemini-(1\.0|1\.5|pro$)/i.test(requested);
    const primary = isRetired ? DEFAULT_GEMINI_MODEL : requested;
    return [...new Set([primary, ...FALLBACK_GEMINI_MODELS])];
}

interface GeminiContentTurn {
    role: 'user' | 'model';
    parts: Array<{ text: string }>;
}

/**
 * Builds a structured multi-turn project conversation for Gemini so generation and refinement
 * preserve full project history, style directives, assets, and active scene state.
 */
export function buildProjectContents(params: {
    projectContext?: ProjectContextRecord;
    currentUserMessage: string;
    generationType: GenerationTargetType;
    stylePreset?: string;
    sceneSummary?: string;
}): GeminiContentTurn[] {
    const turns: GeminiContentTurn[] = [];
    const { projectContext, currentUserMessage, generationType, stylePreset, sceneSummary } = params;

    if (projectContext) {
        const projectBriefLines = [
            `ACTIVE PROJECT CONTEXT:`,
            `- Project Name: ${projectContext.name} (${projectContext.id})`,
            `- Primary Mode: ${generationType === 'world' ? '3D World / Environment' : '3D Model / Asset'}`,
            `- Art Direction / Style Preset: ${stylePreset || projectContext.stylePreset || 'realistic-pbr'}`
        ];
        if (projectContext.description) {
            projectBriefLines.push(`- Project Brief: ${projectContext.description}`);
        }
        if (projectContext.assets.length > 0) {
            projectBriefLines.push(`- Existing Project Assets: ${projectContext.assets.slice(-8).join(', ')}`);
        }
        if (sceneSummary || projectContext.sceneSummary) {
            projectBriefLines.push(`- Current Viewport Hierarchy Summary: ${sceneSummary || projectContext.sceneSummary}`);
        }

        turns.push({
            role: 'user',
            parts: [{ text: projectBriefLines.join('\n') }]
        });
        turns.push({
            role: 'model',
            parts: [{ text: `Understood. I will maintain consistent style, proportions, materials, and naming for project "${projectContext.name}".` }]
        });

        // Replay recent multi-turn project history (last 8 turns = 4 exchanges)
        const recentHistory = projectContext.history.slice(-8);
        for (const item of recentHistory) {
            if (item.role === 'user') {
                turns.push({
                    role: 'user',
                    parts: [{ text: `[Project History - ${item.action} ${item.generationType}]: ${item.prompt}` }]
                });
            } else {
                const snippet = item.codeSnippet
                    ? `${item.summary}\n\`\`\`javascript\n${item.codeSnippet}\n\`\`\``
                    : item.summary;
                turns.push({
                    role: 'model',
                    parts: [{ text: snippet }]
                });
            }
        }
    }

    turns.push({
        role: 'user',
        parts: [{ text: currentUserMessage }]
    });

    return turns;
}

export async function generateWithGemini(
    options: GeminiGenerationOptions
): Promise<GenerationResult> {
    const {
        prompt,
        apiKey,
        modelName,
        temperature,
        generationType = 'model',
        stylePreset,
        projectContext,
        sceneSummary
    } = options;

    if (!apiKey) {
        return {
            success: false,
            mode: 'gemini',
            generationType,
            error: 'Gemini API key is not configured. Add GEMINI_API_KEY in server secrets or unlock your local encrypted Key Vault.'
        };
    }

    if (!prompt || prompt.trim().length === 0) {
        return {
            success: false,
            mode: 'gemini',
            generationType,
            error: 'Prompt cannot be empty.'
        };
    }

    try {
        const uniqueModels = resolveCandidateModels(modelName);
        const targetModel = uniqueModels[0];
        const systemInstruction = generationType === 'world' ? WORLD_SYSTEM_PROMPT : MODEL_SYSTEM_PROMPT;

        const styleLine = stylePreset ? `\nVisual style preset: ${stylePreset}.` : '';
        const existingContinuity = projectContext && projectContext.activeScript
            ? `\nIf the request extends or complements the current project scene, harmonize materials, scale, and art style with the active project.`
            : '';

        const currentUserMessage = generationType === 'world'
            ? `Create a rich, cohesive 3D world / environment in Three.js for: ${prompt.trim()}${styleLine}${existingContinuity}\nInclude sculpted terrain, natural horizon framing, instanced foliage/props grounded on the terrain, hero landmarks, and group.userData.environment atmosphere settings.`
            : `Create a detailed, composite procedural 3D model in Three.js for: ${prompt.trim()}${styleLine}${existingContinuity}\nCenter on X/Z = 0 with base resting on Y = 0, use varied PBR materials, and give every sub-mesh a snake_case name.`;

        const contents = buildProjectContents({
            projectContext,
            currentUserMessage,
            generationType,
            stylePreset,
            sceneSummary
        });

        Logger.info(`GeminiPipeline: Generating ${generationType} for "${prompt.slice(0, 80)}" targeting model ${targetModel}`);
        const ai = createGeminiClient(apiKey);

        let responseText = '';
        let modelUsed = targetModel;
        let primaryError: string | null = null;
        const errors: string[] = [];

        for (const modelToTry of uniqueModels) {
            try {
                if (modelToTry !== targetModel) {
                    Logger.warn(`GeminiPipeline: Cascading to model "${modelToTry}"...`);
                }

                const config: Record<string, unknown> = {
                    systemInstruction
                };
                if (!GEMINI_4_MODELS.has(modelToTry) && typeof temperature === 'number') {
                    config.temperature = temperature;
                }

                const response = await ai.models.generateContent({
                    model: modelToTry,
                    contents,
                    config
                });
                responseText = response.text ?? '';

                if (responseText.trim().length > 0) {
                    modelUsed = modelToTry;
                    Logger.info(`GeminiPipeline: ${generationType} generation succeeded with model "${modelToTry}".`);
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
                generationType,
                error: `Gemini API error: ${displayError}`
            };
        }

        const code = extractCodeBlock(responseText);
        if (!code) {
            Logger.warn('GeminiPipeline: Could not extract valid code block from response.');
            return {
                success: false,
                mode: 'gemini',
                generationType,
                error: 'Failed to extract valid Three.js code from Gemini response.'
            };
        }

        const syntaxCheck = validateProceduralSyntax(code);
        if (!syntaxCheck.valid) {
            Logger.warn(`GeminiPipeline: Generated code failed syntax check: ${syntaxCheck.error}`);
            return {
                success: false,
                mode: 'gemini',
                generationType,
                error: `Generated Three.js script had a syntax error (${syntaxCheck.error}). Please retry.`
            };
        }

        Logger.info(`GeminiPipeline: Successfully prepared ${code.length} chars of Three.js ${generationType} code.`);
        return {
            success: true,
            mode: 'gemini',
            generationType,
            modelUsed,
            code
        };
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`GeminiPipeline: Unhandled generation failure: ${errorMsg}`);
        return {
            success: false,
            mode: 'gemini',
            generationType,
            error: `Gemini API error: ${errorMsg}`
        };
    }
}

export async function refineWithGemini(
    options: GeminiRefinementOptions
): Promise<GenerationResult> {
    const {
        originalCode,
        refinementPrompt,
        targetMeshName,
        apiKey,
        modelName,
        temperature,
        generationType = 'model',
        projectContext,
        sceneSummary
    } = options;

    if (!apiKey) {
        return {
            success: false,
            mode: 'gemini',
            generationType,
            error: 'Gemini API key is not configured. Add GEMINI_API_KEY in server secrets or unlock your local encrypted Key Vault.'
        };
    }

    if (!refinementPrompt || refinementPrompt.trim().length === 0) {
        return {
            success: false,
            mode: 'gemini',
            generationType,
            error: 'Refinement prompt cannot be empty.'
        };
    }

    const baseScript = (originalCode && originalCode.trim().length > 0)
        ? originalCode
        : (projectContext?.activeScript || '');

    if (!baseScript || baseScript.trim().length === 0) {
        return generateWithGemini({
            prompt: refinementPrompt,
            apiKey,
            modelName,
            temperature,
            generationType,
            projectContext,
            sceneSummary
        });
    }

    try {
        const uniqueModels = resolveCandidateModels(modelName);
        const targetModel = uniqueModels[0];

        const targetLog = targetMeshName ? ` [Target: "${targetMeshName}"]` : '';
        Logger.info(`GeminiPipeline: Refining ${generationType}${targetLog} with prompt "${refinementPrompt.slice(0, 80)}" targeting model ${targetModel}`);
        const ai = createGeminiClient(apiKey);

        let responseText = '';
        let modelUsed = targetModel;
        let primaryError: string | null = null;
        const errors: string[] = [];

        let targetContext = '';
        if (targetMeshName && targetMeshName.trim()) {
            targetContext = `\nFOCUSED TARGET SUB-COMPONENT: "${targetMeshName.trim()}"\nApply your modifications specifically to the mesh or group named "${targetMeshName.trim()}" while maintaining harmony with the surrounding project scene.\n`;
        }

        const currentUserMessage = `EXISTING 3D SCRIPT:
\`\`\`javascript
${baseScript}
\`\`\`
${targetContext}
USER REFINEMENT REQUEST:
${refinementPrompt.trim()}

Output ONLY the updated createModel(THREE) function in a \`\`\`javascript code block.`;

        const contents = buildProjectContents({
            projectContext,
            currentUserMessage,
            generationType,
            sceneSummary
        });

        for (const modelToTry of uniqueModels) {
            try {
                if (modelToTry !== targetModel) {
                    Logger.warn(`GeminiPipeline: Cascading refinement to model "${modelToTry}"...`);
                }

                const config: Record<string, unknown> = {
                    systemInstruction: REFINEMENT_SYSTEM_PROMPT
                };
                if (!GEMINI_4_MODELS.has(modelToTry) && typeof temperature === 'number') {
                    config.temperature = temperature;
                }

                const response = await ai.models.generateContent({
                    model: modelToTry,
                    contents,
                    config
                });
                responseText = response.text ?? '';

                if (responseText.trim().length > 0) {
                    modelUsed = modelToTry;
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
                generationType,
                error: `Gemini API error: ${displayError}`
            };
        }

        const code = extractCodeBlock(responseText);
        if (!code) {
            Logger.warn('GeminiPipeline: Could not extract valid code block from refinement response.');
            return {
                success: false,
                mode: 'gemini',
                generationType,
                error: 'Failed to extract valid Three.js code from Gemini refinement response.'
            };
        }

        const syntaxCheck = validateProceduralSyntax(code);
        if (!syntaxCheck.valid) {
            Logger.warn(`GeminiPipeline: Refined code failed syntax check: ${syntaxCheck.error}`);
            return {
                success: false,
                mode: 'gemini',
                generationType,
                error: `Refined Three.js script had a syntax error (${syntaxCheck.error}). Please retry.`
            };
        }

        Logger.info(`GeminiPipeline: Successfully refined ${code.length} chars of Three.js procedural code.`);
        return {
            success: true,
            mode: 'gemini',
            generationType,
            modelUsed,
            code
        };
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`GeminiPipeline: Unhandled refinement failure: ${errorMsg}`);
        return {
            success: false,
            mode: 'gemini',
            generationType,
            error: `Gemini API error: ${errorMsg}`
        };
    }
}
