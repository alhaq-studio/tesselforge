# Project Execution Plan: SynthoMesh

## Overview
SynthoMesh is an end-to-end VS Code & Antigravity IDE extension for generating, previewing, and optimizing 3D assets using Three.js, Gemini API, HuggingFace inference, and gltf-transform.

## Phase 0: Survey & Scoping
- Survey 1: Extension Core, Commands, Settings, Antigravity SKILL.md, and MCP Tool entry points.
- Survey 2: Webview 3D Viewport architecture (Three.js, OrbitControls, environment lighting, wireframe, inspector metrics, CSP/webview security).
- Survey 3: Dual AI Pipeline (Gemini Mode A + HuggingFace Mode B) & gltf-transform optimization engine (Draco, WebP/KTX2 texture resize/conversion, target <5MB).
- Synthesize into global `PROJECT.md` with Feature Inventory and Interface Contracts.

## Phase 1: Dual Track Initiation
- **E2E Testing Track**: Build testing infrastructure, automated unit/integration test harness, Tier 1 (feature), Tier 2 (boundaries), Tier 3 (combinations), Tier 4 (real-world workflows). Publish `TEST_INFRA.md` and `TEST_READY.md`.
- **Implementation Track**:
  - Milestone 1: Extension Core, Configuration, Command registrations, Antigravity SKILL.md & MCP Server/Tool integration.
  - Milestone 2: Webview Three.js Viewport Panel with OrbitControls, PBR/HDRI lighting, wireframe mode, and live model inspector.
  - Milestone 3: Dual AI Generation Pipeline (Gemini parametric code generator + HuggingFace inference streaming & GLB parsing).
  - Milestone 4: Web Optimization Engine (gltf-transform Draco compression, texture downscaling/conversion to WebP, payload gating).
  - Milestone 5: Extension Packaging, build scripts, tsconfig, package.json contributions, vsce compilation.
  - Milestone 6: Final E2E Test Suite Pass (100% passing) + Adversarial Coverage Hardening (Tier 5).

## Verification Gates
Each milestone follows: Explorer -> Worker -> Reviewer -> Challenger -> Forensic Auditor -> Gate Status Evaluation.
Clean audit is a hard binary requirement.
