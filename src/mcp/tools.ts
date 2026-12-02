import { McpToolDefinition } from './types';

export const SYNTHOMESH_MCP_TOOLS: McpToolDefinition[] = [
    {
        name: 'synthomesh_generate_3d',
        description: 'Generates a 3D asset (.glb) using Gemini procedural code or HuggingFace synthesis, optimizes it with Draco/WebP, and saves it into the workspace.',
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
                    description: 'Optional model variant (e.g., "gemini-2.0-flash", "TencentARC/Hunyuan3D-1").'
                },
                filename: {
                    type: 'string',
                    description: 'Optional filename for the saved .glb asset. Defaults to sanitized prompt slug.'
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
        name: 'synthomesh_optimize_3d',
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
        name: 'synthomesh_preview_3d',
        description: 'Opens or focuses the SynthoMesh Three.js Viewport Webview and loads the specified 3D model.',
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
        name: 'synthomesh_list_assets',
        description: 'Lists all 3D assets (.glb, .gltf) available in the workspace asset directory along with file sizes and timestamps.',
        inputSchema: {
            type: 'object',
            properties: {
                directory: {
                    type: 'string',
                    description: 'Optional custom assets directory path. Defaults to configured synthomesh.assetsDirectory.'
                }
            }
        }
    }
];
