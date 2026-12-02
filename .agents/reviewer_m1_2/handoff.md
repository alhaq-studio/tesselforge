# Review Report: Milestone M1 — Extension Core & Antigravity MCP Integration (Reviewer 2)

## 1. Review Summary

**Verdict**: **REQUEST_CHANGES**  
**Integrity Mode**: Development  
**Review Scope**: M1 Deliverables (`src/extension.ts`, `src/storage/AssetStorage.ts`, `src/config/ConfigManager.ts`, `src/commands/`, `src/mcp/`, `src/chat/`, `SKILL.md`, `package.json`, `tsconfig.json`).

While the structural scaffolding, TypeScript compilation, command wiring, Antigravity `SKILL.md`, and MCP schema design are well-structured and cleanly compiled (`npm run compile` code 0, 157 tests passing), an adversarial and security-focused code audit revealed **2 Critical security vulnerabilities** (Path Traversal in `AssetStorage.resolveAssetUri` and Plaintext Secret Leakage in `ConfigManager`), as well as **1 Major test fidelity gap**.

---

## 2. Findings

### [Critical] Finding 1: Path Traversal & Prefix Collision Vulnerability in `AssetStorage.ts`
- **What**: 
  1. `AssetStorage.resolveAssetUri(filePath: string)` does not validate relative paths containing parent directory traversal tokens (`..`). When `filePath` is relative (e.g. `../../../../etc/passwd` or `../../outside_model.glb`), `path.isAbsolute(filePath)` evaluates to `false`, and the function directly returns `vscode.Uri.joinPath(workspaceFolders[0].uri, filePath)`. `vscode.Uri.joinPath` normalizes the path to an escape outside the workspace root without checking bounds.
  2. In `getAssetsDirectoryUri`, `listAssets`, and `resolveAssetUri`, path boundary verification uses `targetFsPath.startsWith(rootFsPath)`. This is vulnerable to prefix collision (e.g. `/home/user/workspace-private/secret` matches `/home/user/workspace`).
- **Where**: `/media/habib/Dev/PROJECTS/SynthoMesh/src/storage/AssetStorage.ts`, lines 45, 123, 166–176.
- **Why**: An attacker or external agent invoking MCP tools (`synthomesh_optimize_3d`, `synthomesh_preview_3d`) or Chat Participant commands (`@synthomesh /preview`) can supply a traversal path to read, preview, or overwrite arbitrary files on the user's host filesystem outside the active workspace.
- **Suggestion**:
  Update `resolveAssetUri` and directory check methods in `AssetStorage.ts` to compute relative path bounds using `path.relative`:
  ```typescript
  public resolveAssetUri(filePath: string): vscode.Uri {
      const workspaceFolders = vscode.workspace.workspaceFolders;
      if (!workspaceFolders || workspaceFolders.length === 0) {
          throw new Error('No active workspace folder is open.');
      }

      const rootFsPath = path.resolve(workspaceFolders[0].uri.fsPath);
      const candidateFsPath = path.isAbsolute(filePath)
          ? path.resolve(filePath)
          : path.resolve(rootFsPath, filePath);

      const rel = path.relative(rootFsPath, candidateFsPath);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
          throw new Error(`Security violation: Path "${filePath}" escapes workspace root.`);
      }

      return vscode.Uri.file(candidateFsPath);
  }
  ```
  And in `getAssetsDirectoryUri` / `listAssets`:
  ```typescript
  const rel = path.relative(rootFsPath, targetFsPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error(`Security violation: Configured assets directory "${rawConfigDir}" escapes workspace root.`);
  }
  ```

---

### [Critical] Finding 2: Plaintext Secret Leakage in Debug Logs (`ConfigManager.ts`)
- **What**: When the user updates any configuration setting in VS Code, `ConfigManager` logs both the previous and updated configuration objects in their entirety to `Logger.debug`. Because `this.config` contains `geminiApiKey` and `huggingFaceToken`, the user's unmasked API keys/tokens are written in plaintext to the `"SynthoMesh"` OutputChannel and terminal stdout via `JSON.stringify`.
- **Where**: `/media/habib/Dev/PROJECTS/SynthoMesh/src/config/ConfigManager.ts`, line 17:
  ```typescript
  Logger.debug('SynthoMesh configuration updated', { prev, updated: this.config });
  ```
- **Why**: Violates secure secret handling principles. Plaintext credentials written to VS Code Output Channels can be extracted by other extensions, captured in diagnostic dumps, or exposed during screen sharing and recordings.
- **Suggestion**:
  Sanitize or mask secrets before logging:
  ```typescript
  private sanitizeForLogging(cfg: SynthoMeshConfig): Record<string, unknown> {
      return {
          ...cfg,
          geminiApiKey: cfg.geminiApiKey ? '***' : '',
          huggingFaceToken: cfg.huggingFaceToken ? '***' : ''
      };
  }
  ```
  And update the listener:
  ```typescript
  Logger.debug('SynthoMesh configuration updated', {
      prev: this.sanitizeForLogging(prev),
      updated: this.sanitizeForLogging(this.config)
  });
  ```

---

### [Major] Finding 3: Test Suite Mock Disconnect in `mcp.test.ts`
- **What**: In `test/suite/mcp.test.ts`, tests for MCP tools (Feature 8) and Boundary Cases are executed against an inline mock class `MockMcpExecutor` (lines 65–132) instead of importing and testing the actual production `McpServer` and `SYNTHOMESH_MCP_TOOLS` from `src/mcp/`.
- **Where**: `/media/habib/Dev/PROJECTS/SynthoMesh/test/suite/mcp.test.ts`, lines 65–132, 184–236, 312–345.
- **Why**: Unit tests testing a duplicate mock class rather than production code mask real bugs (such as the path traversal issue above in `resolveAssetUri`).
- **Suggestion**: Import `McpServer` and `SYNTHOMESH_MCP_TOOLS` from `src/mcp/McpServer` and `src/mcp/tools` directly in `test/suite/mcp.test.ts` to verify production behavior.

---

### [Minor] Finding 4: Incomplete Subfolder Traversal Stripping in `AssetStorage.listAssets`
- **What**: `listAssets(subfolder?: string)` attempts to sanitize subfolders using `.replace(/^(\.\.[\/\\])+/, '')`, which only removes leading `..` but does not handle internal traversals such as `subfolder/../../etc`.
- **Where**: `/media/habib/Dev/PROJECTS/SynthoMesh/src/storage/AssetStorage.ts`, line 117.
- **Why**: While the subsequent prefix check acts as a secondary filter, using `path.relative` guarantees full protection against all variations of traversal strings.
- **Suggestion**: Use `path.relative(baseFsPath, targetFsPath)` for containment verification.

---

## 3. Verified Claims

| Feature / Claim | Verification Method | Status |
|-----------------|---------------------|--------|
| Clean TypeScript Compilation | Ran `npm run compile` (`tsc -p ./ && node scripts/build-webview.js`) | **PASS** (Exit 0, 0 errors) |
| Test Suite Execution | Ran `node --experimental-strip-types --test test/suite/*.test.ts` | **PASS** (157/157 tests pass) |
| Manifest Contributions | Inspected `package.json` contributes (5 commands, 9 settings, @synthomesh chat participant, explorer menus) | **PASS** |
| Empty Workspace Handling | Inspected error handling when `vscode.workspace.workspaceFolders` is empty or undefined | **PASS** (Clear error prompts thrown) |
| Missing API Keys Handling | Inspected `GenerateModelCommand.ts` for Gemini & HuggingFace missing credential dialogs | **PASS** (Prompts settings & external helper links) |
| Antigravity SKILL.md Standard | Verified `SKILL.md` YAML frontmatter, 4 MCP tool schemas, Three.js guidelines, and <5MB web optimization standards | **PASS** |

---

## 4. Coverage Gaps & Attack Surface Stress-Test

| Attack Surface Angle | Stress Scenario | Result | Blast Radius |
|----------------------|-----------------|--------|--------------|
| Path Traversal (Relative `..`) | `assetStorage.resolveAssetUri('../../../../etc/passwd')` | **FAIL** (Vulnerability in `resolveAssetUri`) | **HIGH**: Arbitrary file access via MCP / Chat |
| Prefix Collision | Workspace `/app` vs target `/app-sibling/secret.glb` | **FAIL** (`startsWith` allows sibling folder) | **MEDIUM**: Sibling folder file leakage |
| Credential Leakage | Updating `synthomesh.geminiApiKey` in Settings | **FAIL** (Logged in plaintext to OutputChannel) | **HIGH**: Secret exposure in IDE logs |
| Workspace Null Dereference | Running commands when no folder is open | **PASS** (Gracefully caught & handled) | **NONE** |

---

## 5. 5-Component Handoff Report

### 1. Observation
- Compilation: `npm run compile` executed cleanly, creating `dist/extension.js` and compiling all TypeScript sources without errors.
- Code Inspection:
  - `src/storage/AssetStorage.ts:166-176`: Relative paths bypass root verification in `resolveAssetUri`.
  - `src/storage/AssetStorage.ts:45, 123`: `targetFsPath.startsWith(rootFsPath)` lacks trailing separator or `path.relative` checking.
  - `src/config/ConfigManager.ts:17`: `Logger.debug('SynthoMesh configuration updated', { prev, updated: this.config })` logs plaintext secrets.
  - `SKILL.md`: Valid YAML frontmatter with `name: synthomesh-3d` and complete documentation of all 4 MCP tools.
  - `package.json`: 5 commands, 9 config keys, 1 chat participant with 4 slash commands.

### 2. Logic Chain
1. Tracing the execution of `McpServer.handleOptimize3d(args)` with `args.inputPath = '../../secret.glb'` shows it calls `assetStorage.resolveAssetUri('../../secret.glb')`.
2. Because `path.isAbsolute('../../secret.glb')` is false, `resolveAssetUri` executes `vscode.Uri.joinPath(workspaceFolders[0].uri, filePath)` and returns a URI pointing outside the workspace without checking `startsWith` or `path.relative`.
3. Tracing `ConfigManager` configuration events shows `this.config` containing the user's `geminiApiKey` and `huggingFaceToken` passed directly to `Logger.debug`, which dumps the unmasked secrets to the OutputChannel.
4. Therefore, while core requirements R1 and R5 are scaffolded, these two security issues require changes before M1 can be approved.

### 3. Caveats
- AI pipeline network clients (Gemini SDK network calls, HuggingFace inference router) and Webview Three.js frontend runtime are scheduled for implementation in Milestones M2 and M3.

### 4. Conclusion
**REQUEST_CHANGES**: The M1 deliverables must resolve:
1. Path traversal vulnerability in `AssetStorage.ts` (enforce `path.relative` workspace sandboxing for all paths, relative and absolute).
2. Plaintext credential masking in `ConfigManager.ts` (prevent `geminiApiKey` and `huggingFaceToken` from leaking to `Logger.debug`).
3. Wire unit tests in `test/suite/mcp.test.ts` to test actual production `McpServer` and `SYNTHOMESH_MCP_TOOLS`.

### 5. Verification Method
1. **Compilation**:
   ```bash
   npm run compile
   ```
2. **Security Test Verification**:
   Verify that `resolveAssetUri('../../../../etc/passwd')` throws `Security violation` error.
   Verify that updating `ConfigManager` masks `geminiApiKey` and `huggingFaceToken` in debug logs.
3. **Test Suite**:
   ```bash
   node --experimental-strip-types --test test/suite/*.test.ts
   ```
