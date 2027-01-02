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

/** Formats tesselforge_export_3d can convert to from a .glb, .gltf, or .obj source. */
export const MCP_CONVERSION_FORMATS = ['glb', 'gltf', 'obj', 'stl', 'ply'];

export const TESSELFORGE_MCP_TOOLS: McpToolDefinition[] = [
    {
        name: 'tesselforge_generate_3d',
        description: 'Generates a 3D model or full 3D world/environment (.glb, .gltf, .obj, .stl, .ply, .usdz, .html, .js, .ts, .tsx, .json) using offline deterministic procedural world synthesis (pipeline: "local"), Gemini procedural Three.js code, or HuggingFace neural mesh inference.',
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
                    description: 'Select "model" for a composite standalone 3D asset or "world" for a full terrain/environment scene. pipeline="local" always produces and records a "world".'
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
                    enum: ['local', 'gemini', 'huggingface'],
                    default: 'gemini',
                    description: 'Generation pipeline: "local" for deterministic offline procedural world/terrain synthesis (zero API key), "gemini" for parametric Three.js code, "huggingface" for neural mesh synthesis.'
                },
                seed: {
                    type: 'number',
                    description: 'Optional deterministic seed for pipeline="local" procedural world generation.'
                },
                biome: {
                    type: 'string',
                    enum: ['alpine', 'desert', 'island', 'canyon', 'forest'],
                    description: 'Optional biome preset for pipeline="local" world generation (auto-inferred from prompt if omitted).'
                },
                worldSize: {
                    type: 'number',
                    default: 40,
                    description: 'Square world side length in meters for pipeline="local" (clamped 10..120, default: 40).'
                },
                model: {
                    type: 'string',
                    description: 'Optional model variant (default: "gemini-2.5-flash").'
                },
                filename: {
                    type: 'string',
                    description: 'Optional filename for saving the generated asset into 3d-assets/. Gemini output is always saved as a .js file.'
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
        description: 'Applies targeted natural language delta modifications to an existing procedural Three.js model or 3D world within the active project context using Gemini. The result is saved as a new .js file.',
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
                    description: 'Optional path to an existing .js procedural script inside 3d-assets/, relative or absolute (such as resolvedPath).'
                },
                filename: {
                    type: 'string',
                    description: 'Optional filename for the refined .js script. If omitted, a new name is chosen.'
                },
                model: {
                    type: 'string',
                    description: 'Optional Gemini model variant (default: "gemini-2.5-flash").'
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
        description: `Converts a .glb, .gltf, or .obj asset to one of these formats: ${MCP_CONVERSION_FORMATS.join(', ')}. Other listed formats can only be copied unchanged.`,
        inputSchema: {
            type: 'object',
            properties: {
                format: {
                    type: 'string',
                    enum: ALL_MCP_EXPORT_FORMATS,
                    description: `Target export format. Conversion supports: ${MCP_CONVERSION_FORMATS.join(', ')}.`
                },
                inputPath: {
                    type: 'string',
                    description: 'Path to the input asset, relative to 3d-assets/ or absolute. Required unless objContent is given.'
                },
                outputPath: {
                    type: 'string',
                    description: 'Optional destination path (supports ~/Downloads/..., ~/Desktop/..., absolute paths, or filenames inside 3d-assets/).'
                },
                objContent: {
                    type: 'string',
                    description: 'Optional serialized Wavefront OBJ geometry for exporting in-memory viewport scenes.'
                }
            },
            required: ['format']
        }
    },
    {
        name: 'tesselforge_optimize_3d',
        description: 'Applies Draco geometry compression, pruning, and deduplication to a .glb asset inside 3d-assets/. Textures are resized only when a texture encoder is available; otherwise the result includes a warning.',
        inputSchema: {
            type: 'object',
            properties: {
                inputPath: {
                    type: 'string',
                    description: 'Path to the .glb file inside 3d-assets/, relative or absolute (such as resolvedPath).'
                },
                outputPath: {
                    type: 'string',
                    description: 'Optional output path inside 3d-assets/, relative or absolute. If omitted, overwrites the input.'
                },
                draco: {
                    type: 'boolean',
                    default: true,
                    description: 'Enable Draco vertex compression.'
                },
                textureFormat: {
                    type: 'string',
                    enum: ['webp', 'png', 'jpeg'],
                    description: 'Ignored. Textures keep their original format.'
                },
                maxTextureSize: {
                    type: 'number',
                    default: 1024,
                    description: 'Maximum texture width and height in pixels, used only when a texture encoder is available.'
                }
            },
            required: ['inputPath']
        }
    },
    {
        name: 'tesselforge_preview_3d',
        description: 'Returns metadata and model data for previewing a 3D asset in the TesselForge viewport. Hosts with MCP App support open the interactive viewport. Otherwise use tesselforge_render_png for an image.',
        _meta: {
            ui: { resourceUri: 'ui://tesselforge/viewport.html' },
            'com.google.antigravity/ui': {
                entrypoints: [
                    { type: 'aux_pane', tabKey: 'resourceUri', title: 'TesselForge Viewport' },
                    { type: 'global', title: 'TesselForge' }
                ]
            }
        },
        inputSchema: {
            type: 'object',
            properties: {
                filePath: {
                    type: 'string',
                    description: 'Path to the 3D asset (relative to 3d-assets/ or absolute path to an existing model file) to preview.'
                },
                includeBytes: {
                    type: 'boolean',
                    description: 'When true, inline up to 5 MB of model bytes as base64 (used directly by the viewport iframe).'
                }
            },
            required: []
        }
    },
    {
        name: 'tesselforge_open_file',
        description: 'Host file-viewer entrypoint for workspace 3D files (.glb, .gltf, .obj, .stl, .ply) up to 10 MiB, streamed from the host via resources/read into the TesselForge Viewport MCP App.',
        _meta: {
            ui: { resourceUri: 'ui://tesselforge/viewport.html' },
            'com.google.antigravity/ui': {
                entrypoints: [
                    {
                        type: 'file',
                        title: 'TesselForge Viewport',
                        extensions: ['.glb', '.gltf', '.obj', '.stl', '.ply']
                    }
                ]
            }
        },
        inputSchema: {
            type: 'object',
            properties: {
                file: {
                    type: 'object',
                    description: 'Host-provided workspace file descriptor with name and resourceUri (antigravity-file://...).',
                    properties: {
                        name: { type: 'string' },
                        resourceUri: { type: 'string' },
                        mimeType: { type: 'string' },
                        sizeBytes: { type: 'integer' }
                    },
                    required: ['resourceUri']
                }
            },
            required: ['file']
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
        description: 'Builds a watertight parametric 3D primitive locally (box, cylinder, sphere via manifold-3d WASM; beveled roundedBox or involute spur gear via Three.js ExtrudeGeometry; optional wallThickness/openFace hollowing) and returns bounds, vertex/triangle counts, and material metadata.',
        inputSchema: {
            type: 'object',
            properties: {
                partId: {
                    type: 'string',
                    description: 'Identifier for the part (e.g. "bracket.left").'
                },
                primitive: {
                    type: 'string',
                    enum: ['box', 'cylinder', 'sphere', 'roundedBox', 'gear'],
                    default: 'box',
                    description: 'Parametric primitive to generate (manifold-3d for box/cylinder/sphere; beveled roundedBox or involute spur gear via Three.js ExtrudeGeometry).'
                },
                width: { type: 'number', default: 1.0, description: 'Width (X) for box or roundedBox.' },
                height: { type: 'number', default: 1.0, description: 'Height (Y) for box or roundedBox, length along cylinderAxis for cylinder, or face thickness for gear.' },
                depth: { type: 'number', default: 1.0, description: 'Depth (Z) for box or roundedBox.' },
                radius: { type: 'number', default: 0.5, description: 'Radius for cylinder or sphere.' },
                teeth: { type: 'number', default: 16, description: 'Number of teeth for primitive="gear" (clamped 6..120).' },
                module: { type: 'number', default: 0.01, description: 'Gear module for primitive="gear" (pitch radius = teeth * module / 2).' },
                boreRadius: { type: 'number', default: 0, description: 'Optional center shaft bore radius for primitive="gear" (0 = solid hub).' },
                pressureAngleDeg: { type: 'number', default: 20, description: 'Pressure angle in degrees for primitive="gear" (clamped 14.5..30).' },
                cylinderAxis: {
                    type: 'string',
                    enum: ['x', 'y', 'z'],
                    default: 'z',
                    description: 'Orientation axis for cylinder (default: "z" for manifold-3d backward compatibility).'
                },
                cornerRadius: { type: 'number', default: 0.08, description: 'Corner radius for roundedBox.' },
                bevel: { type: 'number', default: 0.02, description: 'Edge bevel size and thickness for roundedBox (bevelSegments: 2).' },
                wallThickness: {
                    type: 'number',
                    default: 0,
                    description: 'Optional positive wall thickness to hollow out the solid (0 = solid). Must be less than half the smallest dimension (or radius for cylinder/sphere).'
                },
                openFace: {
                    type: 'string',
                    enum: ['none', 'top', 'bottom', 'front', 'back', 'left', 'right'],
                    default: 'none',
                    description: 'Optional open face when wallThickness > 0 to create a hollow tray, cup, or open enclosure (default: "none" for closed hollow cavity).'
                },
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
                },
                expectedRevision: {
                    type: 'number',
                    description: 'Optional optimistic concurrency check: fails with a revision conflict error if activeSceneRevision differs.'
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
                },
                expectedRevision: {
                    type: 'number',
                    description: 'Optional optimistic concurrency check: fails with a revision conflict error if activeSceneRevision differs.'
                }
            },
            required: ['solidId', 'outId']
        }
    },
    {
        name: 'tesselforge_pattern',
        description: 'Batch-clones an existing solid or geometry in the registry into linear, grid, or radial arrays (<outPrefix>_0, <outPrefix>_1, ...) in a single call for fast assembly merging.',
        inputSchema: {
            type: 'object',
            properties: {
                solidId: {
                    type: 'string',
                    description: 'Source solid or geometry ID in the registry.'
                },
                outPrefix: {
                    type: 'string',
                    description: 'Prefix for cloned IDs (<outPrefix>_0, <outPrefix>_1, ...).'
                },
                mode: {
                    type: 'string',
                    enum: ['linear', 'grid', 'radial'],
                    description: 'Array pattern mode.'
                },
                count: {
                    type: 'number',
                    description: 'Number of instances (required for linear and radial modes).'
                },
                step: {
                    type: 'array',
                    items: { type: 'number' },
                    description: 'Translation step vector [dx, dy, dz] between linear instances.'
                },
                cols: {
                    type: 'number',
                    description: 'Number of columns along X for grid mode.'
                },
                rows: {
                    type: 'number',
                    description: 'Number of rows along Z for grid mode.'
                },
                stepX: {
                    type: 'number',
                    description: 'Column spacing along X for grid mode.'
                },
                stepZ: {
                    type: 'number',
                    description: 'Row spacing along Z for grid mode.'
                },
                stepY: {
                    type: 'number',
                    default: 0,
                    description: 'Row spacing along Y for vertical front-panel grids in mode="grid" (default: 0).'
                },
                radius: {
                    type: 'number',
                    description: 'Circle radius for radial mode.'
                },
                axis: {
                    type: 'string',
                    enum: ['x', 'y', 'z'],
                    default: 'y',
                    description: 'Rotation axis for radial mode (default: "y").'
                },
                startAngleDeg: {
                    type: 'number',
                    default: 0,
                    description: 'Start angle in degrees for radial mode (default: 0).'
                },
                endAngleDeg: {
                    type: 'number',
                    default: 360,
                    description: 'End angle in degrees for radial mode (default: 360).'
                },
                material: {
                    type: 'string',
                    enum: ['satinBlackEnamel', 'brushedSteel', 'polishedNickel', 'agedBrass'],
                    description: 'Optional PBR material preset override for all cloned instances.'
                },
                exportFiles: {
                    type: 'boolean',
                    default: false,
                    description: 'If true, exports .obj and .glb files for every cloned instance and updates live scene delta (default: false for fast merging).'
                }
            },
            required: ['solidId', 'outPrefix', 'mode']
        }
    },
    {
        name: 'tesselforge_merge',
        description: 'Combines multiple existing solids from the registry into a single multi-material binary glTF 2.0 (.glb) assembly in 3d-assets/<outId>.glb, preserving each part name and PBR material.',
        inputSchema: {
            type: 'object',
            properties: {
                outId: {
                    type: 'string',
                    description: 'Output assembly name (written as 3d-assets/<outId>.glb).'
                },
                solidIds: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'List of existing solid IDs in the registry to merge.'
                },
                materials: {
                    type: 'object',
                    description: 'Optional map of solidId -> material preset (satinBlackEnamel, brushedSteel, polishedNickel, agedBrass).'
                },
                emissive: {
                    type: 'object',
                    description: 'Optional map of solidId -> [r, g, b] emissive factors (0..1).'
                },
                textures: {
                    type: 'object',
                    description: 'Optional map of solidId -> path to a .png file (relative to 3d-assets/ or absolute) to embed as baseColorTexture.'
                },
                cleanupParts: {
                    type: 'boolean',
                    default: false,
                    description: 'If true, removes intermediate <solidId>.obj and <solidId>.glb files from 3d-assets/ after merging.'
                },
                expectedRevision: {
                    type: 'number',
                    description: 'Optional optimistic concurrency check: fails with a revision conflict error if activeSceneRevision differs.'
                }
            },
            required: ['outId', 'solidIds']
        }
    },
    {
        name: 'tesselforge_measure_and_check',
        description: 'Measures exact geometry properties (AABB bounds, surface area, tetrahedral signed volume, center of mass, estimated mass with fillFactor/shellThickness, watertight/open/non-manifold edge topology) and pairwise clearance/overlap checks (narrowPhase, minPenetration, ignorePrefixes, ignorePairs) for registered solids or a saved .glb/.gltf/.obj file.',
        inputSchema: {
            type: 'object',
            properties: {
                solidIds: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Optional list of solid/geometry IDs in the registry to measure. Omit along with filePath to inspect all registered solids.'
                },
                filePath: {
                    type: 'string',
                    description: 'Optional path to a .glb, .gltf, or .obj file (relative to 3d-assets/ or absolute path) to parse and inspect named meshes.'
                },
                materialDensityKgPerM3: {
                    type: 'number',
                    default: 2700,
                    description: 'Material density in kg/m^3 for estimated mass calculation (default: 2700 for aluminum).'
                },
                unitScaleToMeters: {
                    type: 'number',
                    default: 1,
                    description: 'Scale factor converting model units to meters (e.g. 0.01 for cm, 0.1 for dm, 1 for m).'
                },
                checkClearances: {
                    type: 'boolean',
                    default: true,
                    description: 'Whether to compute pairwise AABB clearance/overlap checks across parts (default: true; skipped if partCount > 160).'
                },
                fillFactor: {
                    type: 'number',
                    default: 1,
                    description: 'Optional solid volume fill multiplier in (0, 1] for mass estimation of thin-walled visual meshes (default: 1).'
                },
                shellThickness: {
                    type: 'number',
                    default: 0,
                    description: 'Optional wall thickness in model units (> 0) to estimate hollow thin-wall mass via min(volume, surfaceArea * shellThickness) per part.'
                },
                minPenetration: {
                    type: 'number',
                    default: 0,
                    description: 'Minimum overlap depth in model units to classify as status "overlap"; shallower overlaps are classified as "touching" (default: 0).'
                },
                narrowPhase: {
                    type: 'boolean',
                    default: true,
                    description: 'When true, runs exact triangle-triangle / containment narrow-phase checks on broad-phase AABB overlaps to filter rotated AABB-only false positives into status "aabb_only" (default: true).'
                },
                ignorePrefixes: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Optional list of part name prefixes to skip from pairwise overlap checks (e.g. ["key_", "lp_port_"]).'
                },
                ignorePairs: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Optional list of "partA:partB" pair strings to ignore from pairwise overlap checks.'
                },
                checkPrintability: {
                    type: 'boolean',
                    default: false,
                    description: 'When true, runs FDM 3D printability checks (bed fit, bed contact area, overhangs, connected components).'
                },
                printabilityOptions: {
                    type: 'object',
                    description: 'Optional overrides for printability analysis.',
                    properties: {
                        bedMm: { type: 'array', items: { type: 'number' }, description: 'Build volume [x, y, z] in mm (default [220, 220, 220]).' },
                        maxOverhangDeg: { type: 'number', description: 'Maximum overhang angle from horizontal before flagging (default 45).' },
                        minBedContactMm2: { type: 'number', description: 'Minimum bed contact area in mm^2 (default 25).' },
                        maxOverhangRatio: { type: 'number', description: 'Maximum allowed overhang surface area ratio (default 0.05).' }
                    }
                },
                pinBaseline: {
                    type: 'string',
                    description: 'Optional name to store a baseline snapshot of measured part bounds/volumes/positions for later diffing.'
                },
                diffBaseline: {
                    type: 'string',
                    description: 'Optional name of a previously pinned baseline snapshot to diff current parts against.'
                },
                declaredScope: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Optional list of part IDs expected to change during diffBaseline; any other change is reported in unexpectedScopeChanges.'
                }
            },
            required: []
        }
    },
    {
        name: 'tesselforge_simulate',
        description: 'Runs an offline deterministic rigid-body and articulated multibody physics simulation via Rapier3D WASM on explicit bodies[], registry solidIds[], or a saved .glb/.gltf/.obj file, supporting box/sphere/cylinder/convexHull/trimesh colliders and fixed/revolute/prismatic joints.',
        inputSchema: {
            type: 'object',
            properties: {
                bodies: {
                    type: 'array',
                    description: 'Explicit list of rigid body objects: { id, shape ("box"|"sphere"|"cylinder"|"convexHull"|"trimesh"), size?: [w,h,d], radius?, height?, vertices?: number[], indices?: number[], position: [x,y,z], rotationDeg?: [rx,ry,rz], mass?: number (0=fixed), restitution?: number, friction?: number }.',
                    items: {
                        type: 'object',
                        properties: {
                            id: { type: 'string' },
                            shape: {
                                type: 'string',
                                enum: ['box', 'sphere', 'cylinder', 'convexHull', 'trimesh']
                            },
                            size: { type: 'array', items: { type: 'number' } },
                            radius: { type: 'number' },
                            height: { type: 'number' },
                            vertices: { type: 'array', items: { type: 'number' } },
                            indices: { type: 'array', items: { type: 'number' } },
                            position: { type: 'array', items: { type: 'number' } },
                            rotationDeg: { type: 'array', items: { type: 'number' } },
                            mass: { type: 'number' },
                            restitution: { type: 'number' },
                            friction: { type: 'number' },
                            frictionCombineRule: {
                                type: 'string',
                                enum: ['average', 'min', 'multiply', 'max']
                            }
                        }
                    }
                },
                joints: {
                    type: 'array',
                    description: 'Optional articulated joints connecting bodies: { id?, type ("fixed"|"revolute"|"prismatic"), bodyA, bodyB, anchorA: [x,y,z], anchorB: [x,y,z], axis?: [x,y,z], limits?: [min,max], motor?: { target, stiffness, damping, maxForce? } }.',
                    items: {
                        type: 'object',
                        properties: {
                            id: { type: 'string' },
                            type: { type: 'string', enum: ['fixed', 'revolute', 'prismatic'] },
                            bodyA: { type: 'string' },
                            bodyB: { type: 'string' },
                            anchorA: { type: 'array', items: { type: 'number' } },
                            anchorB: { type: 'array', items: { type: 'number' } },
                            axis: { type: 'array', items: { type: 'number' } },
                            limits: { type: 'array', items: { type: 'number' } },
                            motor: {
                                type: 'object',
                                properties: {
                                    target: { type: 'number' },
                                    stiffness: { type: 'number' },
                                    damping: { type: 'number' },
                                    maxForce: { type: 'number' }
                                },
                                required: ['target', 'stiffness', 'damping']
                            }
                        }
                    }
                },
                colliderMode: {
                    type: 'string',
                    enum: ['box', 'convexHull', 'trimesh'],
                    default: 'box',
                    description: 'Collider type when loading bodies from filePath or solidIds (default: "box").'
                },
                solidIds: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Optional list of solid/geometry IDs in the registry to simulate using colliderMode ("box", "convexHull", or "trimesh").'
                },
                filePath: {
                    type: 'string',
                    description: 'Optional path to a .glb, .gltf, or .obj file (relative to 3d-assets/ or absolute path) to simulate each named mesh using colliderMode ("box", "convexHull", or "trimesh").'
                },
                gravity: {
                    type: 'array',
                    items: { type: 'number' },
                    description: 'Gravity vector [gx, gy, gz] in m/s^2 (default: [0, -9.81, 0]).'
                },
                steps: {
                    type: 'number',
                    default: 120,
                    description: 'Number of physics integration steps (clamped 1..1200, default: 120).'
                },
                dt: {
                    type: 'number',
                    default: 0.0166667,
                    description: 'Fixed timestep in seconds (clamped 0.001..0.05, default: 1/60).'
                },
                groundY: {
                    type: 'number',
                    default: 0,
                    description: 'Static ground plane elevation Y (default: 0; pass null at runtime to disable ground plane).'
                },
                recordKeyframes: {
                    type: 'boolean',
                    default: false,
                    description: 'If true, records sampled body poses over the simulation.'
                },
                keyframeStride: {
                    type: 'number',
                    default: 10,
                    description: 'Step interval between recorded keyframes when recordKeyframes is true (default: 10).'
                }
            },
            required: []
        }
    },
    {
        name: 'tesselforge_get_scene_delta',
        description: 'App-only polling tool returning the latest in-memory model snapshot when a newer scene revision exists.',
        _meta: {
            ui: { visibility: ['app'] }
        },
        inputSchema: {
            type: 'object',
            properties: {
                sinceRevision: {
                    type: 'number',
                    description: 'Last scene revision received by the viewport.'
                },
                sinceCmdSeq: {
                    type: 'number',
                    description: 'Last viewport command sequence number processed by the viewport.'
                },
                viewportState: {
                    type: 'object',
                    description: 'Optional live state reported by the mounted viewport (cameraPreset, sectionAxis, sectionOffset, explode, selectedPartId, jointValues).'
                }
            },
            required: []
        }
    },
    {
        name: 'tesselforge_render_png',
        description: 'Renders a 3D model (.glb, .gltf, .obj, or .urdf) to a PNG snapshot headlessly via the built-in TesselForge Three.js viewport and Chrome/Chromium SwiftShader WebGL. Supports single-view presets and 2x2 multi-angle contact sheets.',
        inputSchema: {
            type: 'object',
            properties: {
                filePath: {
                    type: 'string',
                    description: 'Path to the 3D asset (relative to 3d-assets/ or absolute path).'
                },
                outputPath: {
                    type: 'string',
                    description: 'Optional output .png path (defaults to 3d-assets/<basename>-render.png).'
                },
                width: {
                    type: 'number',
                    default: 1280,
                    description: 'Image width in pixels.'
                },
                height: {
                    type: 'number',
                    default: 720,
                    description: 'Image height in pixels.'
                },
                preset: {
                    type: 'string',
                    enum: ['iso', 'front', 'top', 'side'],
                    default: 'iso',
                    description: 'Camera preset angle.'
                },
                presets: {
                    type: 'array',
                    items: {
                        type: 'string',
                        enum: ['iso', 'front', 'top', 'side']
                    },
                    description: 'Optional list of up to 4 camera presets to render into a single 2x2 contact sheet PNG.'
                },
                contactSheet: {
                    type: 'boolean',
                    default: false,
                    description: 'When true, renders a 2x2 multi-angle contact sheet (defaults to ["iso","front","top","side"]).'
                },
                darkBackground: {
                    type: 'boolean',
                    default: false,
                    description: 'Use dark viewport background when rendering.'
                }
            },
            required: ['filePath']
        }
    },
    {
        name: 'tesselforge_delete_asset',
        description: 'Deletes a selected 3D asset file inside 3d-assets/ (app-only helper for the viewport Delete button).',
        _meta: {
            ui: { visibility: ['app'] }
        },
        inputSchema: {
            type: 'object',
            properties: {
                filePath: {
                    type: 'string',
                    description: 'Relative path inside 3d-assets/ to delete.'
                }
            },
            required: ['filePath']
        }
    },
    {
        name: 'tesselforge_status',
        description: 'Reports compact runtime readiness and capability status for TesselForge (manifold-3d, Rapier3D, Chrome headless renderer, assets dir, scene revision, key presence flags, and viewport telemetry). Never exposes secret key values.',
        inputSchema: {
            type: 'object',
            properties: {
                verbose: {
                    type: 'boolean',
                    default: false,
                    description: 'When true, includes extra diagnostics such as chrome binary path, registered solid/geometry counts, liveViewportState, and activeProjectId.'
                }
            },
            required: []
        }
    },
    {
        name: 'tesselforge_record_pick',
        description: 'App-only tool that records a 3D surface pick event from the interactive viewport into a bounded ring buffer (max 25 picks) and optionally updates liveViewportState.',
        _meta: {
            ui: { visibility: ['app'] }
        },
        inputSchema: {
            type: 'object',
            properties: {
                id: {
                    type: 'string',
                    description: 'Optional pick identifier (auto-generated if omitted).'
                },
                point: {
                    type: 'array',
                    items: { type: 'number' },
                    description: 'Picked world position [x, y, z].'
                },
                normal: {
                    type: 'array',
                    items: { type: 'number' },
                    description: 'Optional surface normal [nx, ny, nz] at the picked point.'
                },
                partId: {
                    type: 'string',
                    description: 'Name or ID of the picked mesh/part.'
                },
                label: {
                    type: 'string',
                    description: 'Optional human-readable annotation or label for the pick.'
                },
                viewportState: {
                    type: 'object',
                    description: 'Optional live viewport state snapshot captured at pick time.'
                }
            },
            required: ['point', 'partId']
        }
    },
    {
        name: 'tesselforge_viewport_control',
        description: 'Queues live interactive viewport commands (set_camera, set_section, set_explode, set_joint, isolate_part, reset_view) for the mounted TesselForge Viewport MCP App.',
        inputSchema: {
            type: 'object',
            properties: {
                commands: {
                    type: 'array',
                    description: 'Ordered list of viewport commands to enqueue.',
                    items: {
                        type: 'object',
                        properties: {
                            method: {
                                type: 'string',
                                enum: ['set_camera', 'set_section', 'set_explode', 'set_joint', 'isolate_part', 'reset_view']
                            },
                            options: {
                                type: 'object',
                                description: 'Optional method-specific parameters.'
                            }
                        },
                        required: ['method']
                    }
                }
            },
            required: ['commands']
        }
    },
    {
        name: 'tesselforge_viewport_inspect',
        description: 'Inspects the live mounted viewport state, active scene revision, recent user surface picks (max 25), and pending viewport command queue depth.',
        inputSchema: {
            type: 'object',
            properties: {},
            required: []
        }
    },
    {
        name: 'tesselforge_solve_ik',
        description: 'Solves analytical/numerical damped least-squares inverse kinematics (IK) and optional range-of-motion (ROM) workspace sweeps directly on a local URDF robot file.',
        inputSchema: {
            type: 'object',
            properties: {
                filePath: {
                    type: 'string',
                    description: 'Path to the .urdf file (relative to 3d-assets/ or absolute path).'
                },
                endEffectorLink: {
                    type: 'string',
                    description: 'Target end-effector link name in the URDF kinematic chain.'
                },
                targetPosition: {
                    type: 'array',
                    items: { type: 'number' },
                    description: 'Optional desired end-effector world position [x, y, z] in meters to solve IK for.'
                },
                qSeed: {
                    type: 'object',
                    description: 'Optional initial joint angle/position seed map (jointName -> number).'
                },
                toleranceM: {
                    type: 'number',
                    default: 0.002,
                    description: 'Convergence tolerance in meters (default: 0.002).'
                },
                maxIterations: {
                    type: 'number',
                    default: 150,
                    description: 'Maximum DLS iterations per restart.'
                },
                romSweep: {
                    type: 'boolean',
                    default: false,
                    description: 'When true, also runs a deterministic range-of-motion sweep returning workspaceBounds and perJointSummary.'
                }
            },
            required: ['filePath', 'endEffectorLink']
        }
    }
];
