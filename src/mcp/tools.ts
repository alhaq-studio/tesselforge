import { McpToolDefinition } from './types';

export const TESSELFORGE_MCP_TOOLS: McpToolDefinition[] = [
    {
        name: 'tesselforge_generate_3d',
        description: 'Generates a 3D asset (.glb, .gltf, .obj, .stl, .ply, .usdz, .html, .js, .json) using Gemini procedural code or HuggingFace synthesis, optimizes it with Draco/WebP, and saves it into the workspace.',
        inputSchema: {
            type: 'object',
            properties: {
                prompt: {
                    type: 'string',
                    description: 'Text description of the 3D model to create (e.g., "a low-poly medieval barrel with iron bands").'
                },
                pipeline: {
                    type: 'string',
                    enum: ['gemini', 'huggingface'],
                    default: 'gemini',
                    description: 'Generation pipeline to use: "gemini" for parametric Three.js code, "huggingface" for neural mesh synthesis.'
                },
                model: {
                    type: 'string',
                    description: 'Optional model variant (e.g., "gemini-3.7-flash", "TencentARC/Hunyuan3D-1").'
                },
                filename: {
                    type: 'string',
                    description: 'Optional filename for the saved asset. Defaults to sanitized prompt slug.'
                },
                format: {
                    type: 'string',
                    enum: ['glb', 'gltf', 'obj', 'stl', 'ply', 'usdz', 'html', 'js', 'json'],
                    default: 'glb',
                    description: 'Target export file format.'
                },
                optimize: {
                    type: 'boolean',
                    default: true,
                    description: 'Whether to run gltf-transform Draco and WebP optimization.'
                }
            },
            required: ['prompt']
        }
    },
    {
        name: 'tesselforge_refine_3d',
        description: 'Applies targeted natural language delta modifications to an existing procedural Three.js 3D model using Gemini without rewriting from scratch.',
        inputSchema: {
            type: 'object',
            properties: {
                prompt: {
                    type: 'string',
                    description: 'The natural language refinement request (e.g., "Add glowing gold engravings and runic inlays", "Make crystalline").'
                },
                originalCode: {
                    type: 'string',
                    description: 'Optional existing createModel(THREE) source code to refine. If omitted, uses active workspace/viewport model.'
                },
                assetPath: {
                    type: 'string',
                    description: 'Optional path to existing .js procedural script to read and refine.'
                },
                model: {
                    type: 'string',
                    description: 'Optional Gemini model variant (e.g., "gemini-3.7-flash").'
                }
            },
            required: ['prompt']
        }
    },
    {
        name: 'tesselforge_export_3d',
        description: 'Exports or converts 3D assets to standard formats (GLB, JSON GLTF, Wavefront OBJ, STL 3D-printing, PLY, Apple USDZ AR, Standalone HTML, Procedural JS, Scene JSON).',
        inputSchema: {
            type: 'object',
            properties: {
                format: {
                    type: 'string',
                    enum: ['glb', 'gltf', 'obj', 'stl', 'ply', 'usdz', 'html', 'js', 'json'],
                    description: 'Target export format.'
                },
                inputPath: {
                    type: 'string',
                    description: 'Optional path to input asset (.glb, .gltf, .js). If omitted, exports the active viewport model.'
                },
                outputPath: {
                    type: 'string',
                    description: 'Optional custom output file path.'
                }
            },
            required: ['format']
        }
    },
    {
        name: 'tesselforge_optimize_3d',
        description: 'Applies Draco geometry compression and WebP texture downscaling on an existing 3D asset (.glb/.gltf) to enforce a <5MB web payload.',
        inputSchema: {
            type: 'object',
            properties: {
                inputPath: {
                    type: 'string',
                    description: 'Workspace-relative or absolute path to the .glb/.gltf file to optimize.'
                },
                outputPath: {
                    type: 'string',
                    description: 'Optional output path. If omitted, optimizes in-place.'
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
        description: 'Opens or focuses the TesselForge Three.js Viewport Webview and loads the specified 3D model.',
        inputSchema: {
            type: 'object',
            properties: {
                filePath: {
                    type: 'string',
                    description: 'Path to the .glb/.gltf model to preview.'
                }
            },
            required: ['filePath']
        }
    },
    {
        name: 'tesselforge_list_assets',
        description: 'Lists all 3D assets (.glb, .gltf, .obj, .stl, .ply, .usdz, .html, .js, .json) available in the workspace asset directory along with file sizes and timestamps.',
        inputSchema: {
            type: 'object',
            properties: {
                directory: {
                    type: 'string',
                    description: 'Optional custom assets directory path. Defaults to configured tesselforge.assetsDirectory.'
                }
            }
        }
    }
];

