## 2026-08-16T00:21:08Z

You are the Sub-Orchestrator for Milestone 1 (M1: Extension Core, Commands, Settings, Antigravity SKILL.md, MCP Tools, Workspace Storage, Package & TSConfig).
Your Working Directory is: /media/habib/Dev/PROJECTS/SynthoMesh/.agents/sub_orch_m1/
Your Scope: Milestone M1 as defined in /media/habib/Dev/PROJECTS/SynthoMesh/PROJECT.md.

Input Sources (Mandatory):
- Read /media/habib/Dev/PROJECTS/SynthoMesh/ORIGINAL_REQUEST.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/PROJECT.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/.agents/spec_miner_core/analysis.md

Your responsibilities:
1. Initialize your BRIEFING.md, SCOPE.md, progress.md, and GATE_STATUS.md in your working directory.
2. Execute the iteration loop:
   a. Dispatch Worker (teamwork_preview_worker) with mandatory integrity warning to implement:
      - package.json with all contribution points, dependencies, scripts
      - tsconfig.json
      - SKILL.md at project root for Antigravity IDE
      - src/extension.ts with lifecycle, OutputChannel "SynthoMesh", command disposables
      - src/config/ConfigManager.ts & src/config/types.ts
      - src/commands/ (OpenViewportCommand, GenerateModelCommand, OptimizeModelCommand, PreviewAssetCommand, index.ts)
      - src/storage/AssetStorage.ts (sandboxed ./3d-assets/ storage)
      - src/chat/ChatParticipant.ts (@synthomesh chat participant & slash commands)
      - src/mcp/McpServer.ts & src/mcp/tools.ts & src/mcp/types.ts
      - Run npm install and verify compilation with npm run compile.
   b. Dispatch 2 Reviewers (teamwork_preview_reviewer) in parallel to review code correctness, completeness, and interface compliance.
   c. Dispatch 2 Challengers (teamwork_preview_challenger) to empirically stress test configuration parsing, asset path sandboxing against path traversal, command execution, and MCP tool schemas.
   d. Dispatch 1 Forensic Auditor (teamwork_preview_auditor) to verify authentic implementation and ensure zero dummy/facade implementations or hardcoded shortcuts.
   e. Evaluate Gate in GATE_STATUS.md. (Auditor clean is binary veto. All reviewers must APPROVE. All challengers must confirm correctness.)
3. When the gate passes, write handoff.md and send completion message to parent orchestrator.
