# Worker Task Assignment — Milestone M1 (Generation 2 Replacement)

## Context
Previous worker became unresponsive during build/dependency resolution. Source files were generated. You are the replacement worker to complete verification, compilation, and handoff.

## Target Files Owned
- package.json
- tsconfig.json
- .vscodeignore
- SKILL.md
- scripts/build-webview.js
- src/extension.ts
- src/core/Logger.ts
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
- Any necessary mock/types scaffolding in src/panels/, src/pipeline/, src/optimization/ so that M1 compiles cleanly with `npm run compile`.

## Input Sources (Mandatory)
- Read /media/habib/Dev/PROJECTS/SynthoMesh/ORIGINAL_REQUEST.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/PROJECT.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/.agents/spec_miner_core/analysis.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/.agents/sub_orch_m1/SCOPE.md

## Mandatory Integrity Warning
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A forensic auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Tasks
1. Inspect all existing source files in /media/habib/Dev/PROJECTS/SynthoMesh/.
2. Fix any missing exports, type errors, or syntax issues.
3. Run `npm install` to install all dependencies.
4. Run `npm run compile` to verify 0 TypeScript errors and clean compilation.
5. Write your detailed handoff report in /media/habib/Dev/PROJECTS/SynthoMesh/.agents/worker_m1_gen2/handoff.md.
6. Send a completion message back to the sub-orchestrator.
