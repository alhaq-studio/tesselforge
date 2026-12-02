## 2026-08-16T01:14:44Z
You are the Sub-Orchestrator for Milestone 2 (M2: Webview 3D Viewport Panel, Three.js Engine, OrbitControls, Environment Lighting, Wireframe Toggle, Live Inspector HUD, Host-Webview Bridge).
Your Working Directory is: /media/habib/Dev/PROJECTS/SynthoMesh/.agents/sub_orch_m2/
Your Scope: Milestone M2 as defined in /media/habib/Dev/PROJECTS/SynthoMesh/PROJECT.md.

Input Sources (Mandatory):
- Read /media/habib/Dev/PROJECTS/SynthoMesh/ORIGINAL_REQUEST.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/PROJECT.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/.agents/explorer_viewport/analysis.md
- Read /media/habib/Dev/PROJECTS/SynthoMesh/TEST_READY.md

Your responsibilities:
1. Initialize your BRIEFING.md, SCOPE.md, progress.md, and GATE_STATUS.md in your working directory.
2. Execute the iteration loop:
   a. Dispatch Worker (teamwork_preview_worker) with mandatory integrity warning to implement:
      - `src/panels/ViewportPanel.ts` (Panel lifecycle, ViewColumn.Beside, retainContextWhenHidden, CSP nonces, webview URI resolution, message handlers, model loading, error display)
      - `src/panels/types.ts` (Complete HostToWebviewMessage, WebviewToHostMessage, ViewportMetrics)
      - `media/viewport/index.html` (Complete Webview UI: canvas container, glassmorphic HUD overlay, generation modal/inputs, wireframe button, reset camera, loading indicator, error toast)
      - `media/viewport/viewport.css` (Glassmorphic VS Code themed design, responsive canvas, typography, badge counters)
      - `media/viewport/viewport.js` (Three.js WebGLRenderer, OrbitControls with damping, RoomEnvironment + PMREMGenerator procedural IBL lighting, default PBR metallic/roughness sphere & pedestal, non-destructive wireframe scene traversal, live inspector metrics calculator computing exact polygons/vertices/textures/file-size, GLTFLoader with Draco support, GLTFExporter for procedural code geometry capture, postMessage bridge)
      - `scripts/build-webview.js` if assets need packaging
      - Verify clean compilation with `npm run compile` and verify test suite passes with `npm test`.
   b. Dispatch 2 Reviewers (teamwork_preview_reviewer) in parallel to review WebGL performance, memory leaks (disposal traversal), CSP security, and interface compliance.
   c. Dispatch 2 Challengers (teamwork_preview_challenger) to empirically test Webview messaging RPC, metrics accuracy across complex geometries, wireframe state persistence, and error handling.
   d. Dispatch 1 Forensic Auditor (teamwork_preview_auditor) to verify authentic implementation and ensure zero dummy/facade implementations or hardcoded metrics.
   e. Evaluate Gate in GATE_STATUS.md. (Auditor clean is binary veto. All reviewers must APPROVE. All challengers must confirm correctness.)
3. When the gate passes, write handoff.md and send completion message to parent orchestrator.
