# Scope: Milestone M1 — Extension Core & Antigravity MCP Integration

## Milestone Description
Milestone 1 establishes the foundational infrastructure of SynthoMesh:
- Extension manifest (`package.json`) with all commands, configuration keys, chat participant, menus, categories, and dependencies.
- TypeScript compiler configuration (`tsconfig.json`) targeting ES2022/CommonJS with strict mode.
- Antigravity Agent Skill (`SKILL.md`) at workspace root providing capabilities, tool definitions, and prompting instructions.
- Extension entry point and lifecycle management (`src/extension.ts`) with dedicated `SynthoMesh` OutputChannel and disposable cleanup.
- Strongly-typed Configuration Manager (`src/config/ConfigManager.ts`, `src/config/types.ts`) supporting `geminiApiKey`, `huggingFaceToken`, `assetsDirectory`, `autoOptimize`, `dracoCompression`, `textureFormat`, `maxPayloadMB`.
- Command registry and handlers (`src/commands/`): `synthomesh.openViewport`, `synthomesh.generateModel`, `synthomesh.optimizeModel`, `synthomesh.previewAsset`, `synthomesh.openSettings`.
- Sandboxed workspace asset storage (`src/storage/AssetStorage.ts` / `src/core/AssetManager.ts`) with path traversal guards and collision-free filename generation.
- Antigravity Chat Participant (`src/chat/ChatParticipant.ts`) with slash commands (`/generate`, `/optimize`, `/preview`, `/help`).
- Model Context Protocol (MCP) Tool definitions & server (`src/mcp/McpServer.ts`, `src/mcp/tools.ts`, `src/mcp/types.ts`) exposing `synthomesh_generate_3d`, `synthomesh_optimize_3d`, `synthomesh_preview_3d`, `synthomesh_list_assets`.

## Deliverables & Write Ownership
The M1 Worker owns the following files exclusively:
- `package.json`
- `tsconfig.json`
- `.vscodeignore`
- `SKILL.md`
- `src/extension.ts`
- `src/config/ConfigManager.ts`
- `src/config/types.ts`
- `src/commands/index.ts`
- `src/commands/OpenViewportCommand.ts`
- `src/commands/GenerateModelCommand.ts`
- `src/commands/OptimizeModelCommand.ts`
- `src/commands/PreviewAssetCommand.ts`
- `src/storage/AssetStorage.ts`
- `src/chat/ChatParticipant.ts`
- `src/mcp/McpServer.ts`
- `src/mcp/tools.ts`
- `src/mcp/types.ts`

## Interface Contracts for M1
1. **Config Contract**:
   - `geminiApiKey: string`
   - `geminiModel: string` (default: `'gemini-2.0-flash'`)
   - `huggingFaceToken: string`
   - `huggingFaceEndpoint: string` (default: `'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1'`)
   - `assetsDirectory: string` (default: `'3d-assets'`)
   - `autoOptimize: boolean` (default: `true`)
   - `dracoCompression: boolean` (default: `true`)
   - `textureFormat: 'webp' | 'png' | 'jpeg'` (default: `'webp'`)
   - `maxPayloadMB: number` (default: `5.0`)

2. **Storage Contract**:
   - `getAssetsDirectoryUri(): Promise<vscode.Uri>` (sandboxed against path traversal outside workspace root)
   - `generateUniqueFilename(slug: string, ext?: string): Promise<string>`
   - `saveAsset(data: Uint8Array, filename: string): Promise<SaveAssetResult>`
   - `listAssets(): Promise<AssetInfo[]>`

3. **MCP Tool Contract**:
   - Tools: `synthomesh_generate_3d`, `synthomesh_optimize_3d`, `synthomesh_preview_3d`, `synthomesh_list_assets`
   - Strict JSON Schema validation, structured error codes.

4. **Chat Participant Contract**:
   - Participant ID: `synthomesh`
   - Slash commands: `generate`, `optimize`, `preview`, `help`

## Compilation & Verification Goal
- `npm install` runs cleanly.
- `npm run compile` produces zero TypeScript errors.
