import { McpToolDefinition } from './types';

export const ALL_MCP_EXPORT_FORMATS = [
    'glb',
    'gltf',
    'obj',
    'stl',
    'ply',
    'usdz',
    'html',
    'js',
    'ts',
    'tsx',
    'json'
];

export const TESSELFORGE_MCP_TOOLS: McpToolDefinition[] = [
    {
        name: 'tesselforge_generate_3d',
        description: 'Generates a 3D model or full 3D world/environment (.glb, .gltf, .obj, .stl, .ply, .usdz, .html, .js, .ts, .tsx, .json) using project-aware Gemini procedural synthesis or HuggingFace neural mesh inference.',
        inputSchema: {
            type: 'object',
            properties: {
                prompt: {
                    type: 'string',
                    description: 'Text description of the 3D model or 3D world to create (e.g., "a sunlit alpine river valley with stone arch bridge and pine forest").'
                },
                generationType: {
                    type: 'string',
                    enum: ['model', 'world'],
                    default: 'model',
                    description: 'Select "model" for a composite standalone 3D asset or "world" for a full terrain/environment scene.'
                },
                projectId: {
                    type: 'string',
                    description: 'Optional project context ID to maintain multi-turn design continuity across generations.'
                },
                stylePreset: {
                    type: 'string',
                    description: 'Optional art direction preset (e.g., "realistic-pbr", "stylized-lowpoly", "cyberpunk-neon", "architectural-cad").'
                },
                pipeline: {
                    type: 'string',
                    enum: ['gemini', 'huggingface'],
                    default: 'gemini',
                    description: 'Generation pipeline to use: "gemini" for parametric Three.js code, "huggingface" for neural mesh synthesis.'
                },
                model: {
                    type: 'string',
                    description: 'Optional model variant (default: "gemini-4-hydrogen", fallback: "gemini-3.1-flash-lite").'
                },
                filename: {
                    type: 'string',
                    description: 'Optional filename for saving the generated asset into 3d-assets/.'
                },
                format: {
                    type: 'string',
                    enum: ALL_MCP_EXPORT_FORMATS,
                    default: 'js',
                    description: 'Target export file format.'
                },
                optimize: {
                    type: 'boolean',
                    default: true,
                    description: 'Whether to run gltf-transform Draco and WebP optimization for binary GLB assets.'
                }
            },
            required: ['prompt']
        }
    },
    {
        name: 'tesselforge_refine_3d',
        description: 'Applies targeted natural language delta modifications to an existing procedural Three.js model or 3D world within the active project context using Gemini.',
        inputSchema: {
            type: 'object',
            properties: {
                prompt: {
                    type: 'string',
                    description: 'The natural language refinement request (e.g., "Add glowing gold engravings and mossy stone trim").'
                },
                projectId: {
                    type: 'string',
                    description: 'Optional project context ID whose active script and conversation history should be refined.'
                },
                targetMeshName: {
                    type: 'string',
                    description: 'Optional snake_case sub-mesh or group name to focus modifications on.'
                },
                originalCode: {
                    type: 'string',
                    description: 'Optional existing createModel(THREE) source code to refine. If omitted, uses the project active script.'
                },
                assetPath: {
                    type: 'string',
                    description: 'Optional path to existing .js procedural script in 3d-assets/ to read and refine.'
                },
                model: {
                    type: 'string',
                    description: 'Optional Gemini model variant (default: "gemini-4-hydrogen").'
                }
            },
            required: ['prompt']
        }
    },
    {
        name: 'tesselforge_project_context',
        description: 'Manages persistent project-based 3D design contexts (list projects, create a new model/world project, inspect active project history, switch active project, or reset context).',
        inputSchema: {
            type: 'object',
            properties: {
                action: {
                    type: 'string',
                    enum: ['list', 'create', 'get', 'set_active', 'reset'],
                    description: 'Project context operation to perform.'
                },
                projectId: {
                    type: 'string',
                    description: 'Project ID for get, set_active, or reset operations.'
                },
                name: {
                    type: 'string',
                    description: 'Project display name when creating a new project.'
                },
                mode: {
                    type: 'string',
                    enum: ['model', 'world'],
                    default: 'model',
                    description: 'Default generation mode for a new project.'
                },
                stylePreset: {
                    type: 'string',
                    description: 'Art direction style preset for a new project.'
                },
                description: {
                    type: 'string',
                    description: 'Creative brief or architectural notes persisted across all turns of the project.'
                }
            },
            required: ['action']
        }
    },
    {
        name: 'tesselforge_export_3d',
        description: 'Exports or converts 3D assets across all 11 supported formats: GLB, GLTF, OBJ, STL, PLY, Apple USDZ, Interactive HTML Viewer, JS, TS, React Three Fiber TSX, and Three.js Scene JSON.',
        inputSchema: {
            type: 'object',
            properties: {
                format: {
                    type: 'string',
                    enum: ALL_MCP_EXPORT_FORMATS,
                    description: 'Target export format.'
                },
                inputPath: {
                    type: 'string',
                    description: 'Optional path to input asset in 3d-assets/. If omitted, exports the active viewport or project model.'
                },
                outputPath: {
                    type: 'string',
                    description: 'Optional custom output filename within 3d-assets/.'
                }
            },
            required: ['format']
        }
    },
    {
        name: 'tesselforge_optimize_3d',
        description: 'Applies Draco geometry compression and texture pruning on an existing 3D asset (.glb/.gltf) inside 3d-assets/ for web delivery.',
        inputSchema: {
            type: 'object',
            properties: {
                inputPath: {
                    type: 'string',
                    description: 'Workspace-relative path to the .glb/.gltf file inside 3d-assets/ to optimize.'
                },
                outputPath: {
                    type: 'string',
                    description: 'Optional output path inside 3d-assets/. If omitted, optimizes in-place.'
                },
                draco: {
                    type: 'boolean',
                    default: true,
                    description: 'Enable Draco vertex compression.'
                },
                textureFormat: {
                    type: 'string',
                    enum: ['webp', 'png', 'jpeg'],
                    default: 'webp',
                    description: 'Target format for texture transcoding.'
                },
                maxTextureSize: {
                    type: 'number',
                    default: 1024,
                    description: 'Maximum texture width and height in pixels.'
                }
            },
            required: ['inputPath']
        }
    },
    {
        name: 'tesselforge_preview_3d',
        description: 'Returns the interactive preview URL and metadata for a 3D asset in the TesselForge Studio Viewport.',
        _meta: {
            ui: { resourceUri: 'ui://tesselforge/viewport.html' },
            'com.google.antigravity/ui': {
                entrypoints: [
                    { type: 'aux_pane', title: 'TesselForge Viewport' },
                    { type: 'global', title: 'TesselForge' }
                ]
            }
        },
        inputSchema: {
            type: 'object',
            properties: {
                filePath: {
                    type: 'string',
                    description: 'Path to the 3D asset inside 3d-assets/ to preview.'
                }
            },
            required: ['filePath']
        }
    },
    {
        name: 'tesselforge_list_assets',
        description: 'Lists all 3D assets (.glb, .gltf, .obj, .stl, .ply, .usdz, .html, .js, .ts, .tsx, .json) available in 3d-assets/ with categories, sizes, and timestamps.',
        inputSchema: {
            type: 'object',
            properties: {
                directory: {
                    type: 'string',
                    description: 'Optional subdirectory inside 3d-assets/.'
                }
            }
        }
    },
    {
        name: 'tesselforge_build_part',
        description: 'Builds a watertight parametric 3D primitive locally using the zero-API-key manifold-3d WASM kernel and returns bounds, vertex/triangle counts, and material metadata.',
        inputSchema: {
            type: 'object',
            properties: {
                partId: {
                    type: 'string',
                    description: 'Identifier for the part (e.g. "bracket.left").'
                },
                primitive: {
                    type: 'string',
                    enum: ['box', 'cylinder', 'sphere'],
                    default: 'box',
                    description: 'Parametric primitive to generate via manifold-3d.'
                },
                width: { type: 'number', default: 1.0, description: 'Width (X) for box.' },
                height: { type: 'number', default: 1.0, description: 'Height (Y) for box or cylinder.' },
                depth: { type: 'number', default: 1.0, description: 'Depth (Z) for box.' },
                radius: { type: 'number', default: 0.5, description: 'Radius for cylinder or sphere.' },
                material: {
                    type: 'string',
                    enum: ['satinBlackEnamel', 'brushedSteel', 'polishedNickel', 'agedBrass'],
                    default: 'brushedSteel',
                    description: 'Shared PBR material preset.'
                }
            },
            required: ['partId']
        }
    },
    {
        name: 'tesselforge_boolean',
        description: 'Runs a watertight CSG boolean operation (union, difference, or intersection) on two existing solid references built by tesselforge_build_part or tesselforge_boolean using manifold-3d WASM. Stores the new solid under outId for chaining and writes an .obj to 3d-assets/.',
        inputSchema: {
            type: 'object',
            properties: {
                op: {
                    type: 'string',
                    enum: ['union', 'difference', 'intersection'],
                    description: 'Boolean CSG operation to perform.'
                },
                a: {
                    type: 'string',
                    description: 'First solid ID (base solid).'
                },
                b: {
                    type: 'string',
                    description: 'Second solid ID (tool/operand solid).'
                },
                outId: {
                    type: 'string',
                    description: 'ID for the resulting solid (stored for chaining and exported as 3d-assets/<outId>.obj).'
                },
                material: {
                    type: 'string',
                    enum: ['satinBlackEnamel', 'brushedSteel', 'polishedNickel', 'agedBrass'],
                    default: 'brushedSteel',
                    description: 'Shared PBR material preset metadata.'
                }
            },
            required: ['op', 'a', 'b', 'outId']
        }
    },
    {
        name: 'tesselforge_transform',
        description: 'Transforms (translates, rotates in degrees, or scales) an existing solid in the registry using manifold-3d WASM, stores the new solid under outId for chaining with tesselforge_boolean, and writes an .obj to 3d-assets/.',
        inputSchema: {
            type: 'object',
            properties: {
                solidId: {
                    type: 'string',
                    description: 'Existing solid ID to transform.'
                },
                outId: {
                    type: 'string',
                    description: 'ID for the transformed solid (stored for chaining and exported as 3d-assets/<outId>.obj).'
                },
                translate: {
                    type: 'array',
                    items: { type: 'number' },
                    description: 'Translation vector [x, y, z].'
                },
                rotate: {
                    type: 'array',
                    items: { type: 'number' },
                    description: 'Rotation angles in degrees [rx, ry, rz].'
                },
                scale: {
                    type: 'array',
                    items: { type: 'number' },
                    description: 'Scale factors [sx, sy, sz].'
                },
                material: {
                    type: 'string',
                    enum: ['satinBlackEnamel', 'brushedSteel', 'polishedNickel', 'agedBrass'],
                    default: 'brushedSteel',
                    description: 'Shared PBR material preset metadata.'
                }
            },
            required: ['solidId', 'outId']
        }
    }
];
