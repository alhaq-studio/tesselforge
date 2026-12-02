# Worker Task Assignment — Milestone M1

## Target Files Owned
- package.json
- tsconfig.json
- .vscodeignore
- SKILL.md
- src/extension.ts
- src/config/ConfigManager.ts
- src/config/types.ts
- src/commands/index.ts
- src/commands/OpenViewportCommand.ts
- src/commands/GenerateModelCommand.ts
- src/commands/OptimizeModelCommand.ts
- src/commands/PreviewAssetCommand.ts
- src/storage/AssetStorage.ts
- src/chat/ChatParticipant.ts
- src/mcp/McpServer.ts
- src/mcp/tools.ts
- src/mcp/types.ts
- src/core/Logger.ts (or logger utility)
- scripts/build-webview.js (if referenced by compile script, ensure it exists or handles graceful bundling)

## Input Specifications
- Read /media/habib/Dev/PROJECTS/SynthoMesh/ORIGINAL_REQUEST.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/PROJECT.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/.agents/spec_miner_core/analysis.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/.agents/sub_orch_m1/SCOPE.md

## Mandatory Requirements
1. DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A forensic auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.
2. Implement all M1 files cleanly with proper error handling, path sandboxing against path traversal attacks (preventing escaping workspace root), type safety, and lifecycle registration.
3. For downstream panel/pipeline imports in M1 (e.g. ViewportPanel or pipeline generators if referenced), provide clean structural interfaces / stubs so that M1 compiles independently with `npm run compile` with zero errors.
4. Run `npm install` to install all dependencies.
5. Run `npm run compile` and verify 0 TypeScript errors.
6. Write your detailed handoff report to `/media/habib/Dev/PROJECTS/SynthoMesh/.agents/worker_m1/handoff.md`.
