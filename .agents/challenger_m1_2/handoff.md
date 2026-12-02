# Handoff Report: Challenger 2 — Milestone M1 Verification & Stress Testing

**Verdict**: **REQUEST_CHANGES**

---

## 1. Observation

### Build & Test Suite Verification
- Executed `npm run compile`: Exits with code 0 without any TypeScript compilation errors.
- Executed full test suite `node --experimental-strip-types --test test/suite/*.test.ts`: 204/204 tests passing across 53 test suites (including 45 tests in `test/suite/m1_stress.test.ts`).

### Empirical Code & Stress Testing Findings

#### Finding 1 (CRITICAL — Security / Path Traversal in Asset Storage & MCP)
- **File**: `src/storage/AssetStorage.ts`, Lines 160–176
- **Code**:
  ```typescript
  public resolveAssetUri(filePath: string): vscode.Uri {
      const workspaceFolders = vscode.workspace.workspaceFolders;
      if (!workspaceFolders || workspaceFolders.length === 0) {
          throw new Error('No active workspace folder is open.');
      }

      if (path.isAbsolute(filePath)) {
          const rootFsPath = path.resolve(workspaceFolders[0].uri.fsPath);
          const resolvedFsPath = path.resolve(filePath);
          if (!resolvedFsPath.startsWith(rootFsPath)) {
              throw new Error(`Security violation: Path "${filePath}" escapes workspace root.`);
          }
          return vscode.Uri.file(resolvedFsPath);
      }

      return vscode.Uri.joinPath(workspaceFolders[0].uri, filePath);
  }
  ```
- **Observed Behavior**:
  When `filePath` is a relative path (e.g. `../../tmp/secret_system_file.glb` or `../../../../etc/passwd`), `path.isAbsolute(filePath)` evaluates to `false`. Execution proceeds directly to `vscode.Uri.joinPath(workspaceFolders[0].uri, filePath)`, which resolves to a path outside the workspace without any containment verification.
- **Empirical Proof**:
  Running `mcpServer.executeTool('synthomesh_optimize_3d', { inputPath: '../../tmp/secret_system_file.glb', outputPath: '../../tmp/pwned.glb' })` successfully reads and writes files outside the workspace root without throwing a security violation.

#### Finding 2 (HIGH — Sibling Directory Prefix Collision)
- **File**: `src/storage/AssetStorage.ts`, Lines 167–171
- **Code**:
  ```typescript
  if (!resolvedFsPath.startsWith(rootFsPath)) {
      throw new Error(`Security violation: Path "${filePath}" escapes workspace root.`);
  }
  ```
- **Observed Behavior**:
  If the workspace root is `/mock/workspace`, an absolute path such as `/mock/workspace_sibling/secret.key` passes the check because `"/mock/workspace_sibling".startsWith("/mock/workspace")` is `true`. The boundary must require either an exact match or a trailing path separator (`rootFsPath + path.sep`).

#### Finding 3 (MEDIUM — Missing MCP Pipeline Enum Validation)
- **File**: `src/mcp/McpServer.ts`, Lines 63–70
- **Code**:
  ```typescript
  private async handleGenerate3d(args: McpGenerate3dInput): Promise<Record<string, unknown>> {
      if (!args.prompt || typeof args.prompt !== 'string' || args.prompt.trim().length === 0) {
          throw new Error('Invalid parameter: "prompt" is required and cannot be empty.');
      }

      const prompt = args.prompt.trim();
      const pipeline = args.pipeline || 'gemini';
  ```
- **Observed Behavior**:
  `SYNTHOMESH_MCP_TOOLS` specifies `pipeline: { type: 'string', enum: ['gemini', 'huggingface'], default: 'gemini' }`. However, `handleGenerate3d` accepts any arbitrary string (e.g. `pipeline: 'invalid_mode'`) without validating against the schema enum or rejecting with an invalid parameter error.

#### Finding 4 (MEDIUM — Unsafe Silent Fallback in ChatParticipant `/optimize`)
- **File**: `src/chat/ChatParticipant.ts`, Lines 96–105
- **Code**:
  ```typescript
  const targetAsset = filePath ? assets.find(a => a.relativePath.includes(filePath) || a.name.includes(filePath)) || assets[0] : assets[0];
  ```
- **Observed Behavior**:
  When a user invokes `@synthomesh /optimize non_existent_model.glb`, `assets.find()` returns `undefined`, which falls back silently to `assets[0]`. The command then optimizes and overwrites `assets[0]` instead of informing the user that the requested asset was not found.

---

## 2. Logic Chain

1. `SCOPE.md` (Interface Contracts) mandates:
   > "Sandboxed workspace asset storage (`src/storage/AssetStorage.ts`) with path traversal guards... `getAssetsDirectoryUri(): Promise<vscode.Uri>` (sandboxed against path traversal outside workspace root)".
2. In `AssetStorage.ts`, `resolveAssetUri()` is used by `McpServer.ts` (`synthomesh_optimize_3d`, `synthomesh_preview_3d`) and `ChatParticipant.ts` (`/preview`) to convert user/agent provided paths into VS Code Uris for file read/write operations.
3. Because `resolveAssetUri()` only performs validation if `path.isAbsolute(filePath)` is true, relative paths (`../../`) evade the boundary check completely.
4. Furthermore, the prefix check `resolvedFsPath.startsWith(rootFsPath)` does not enforce a directory separator, enabling access to adjacent sibling directories.
5. In `McpServer.ts`, `synthomesh_generate_3d` ignores the schema enum constraints on `pipeline`.
6. In `ChatParticipant.ts`, `/optimize` silently falls back to `assets[0]` on non-matching queries.
7. Therefore, M1 must receive targeted remediation before advancing to M2.

---

## 3. Caveats
- Network integration with actual Gemini and HuggingFace API endpoints is intentionally mocked / scaffolded in M1 and will be fully wired in M3.
- Webview Three.js rendering canvas will be implemented in M2; M1 provides the WebviewPanel manager, serializer, and message protocol.

---

## 4. Conclusion & Actionable Fixes

**Verdict**: **REQUEST_CHANGES**

### Required Action Items for Worker (Gen 3):
1. **Fix `AssetStorage.resolveAssetUri`**:
   Normalize and resolve both relative and absolute paths against `workspaceFolders[0].uri.fsPath`. Enforce strict containment:
   ```typescript
   public resolveAssetUri(filePath: string): vscode.Uri {
       const workspaceFolders = vscode.workspace.workspaceFolders;
       if (!workspaceFolders || workspaceFolders.length === 0) {
           throw new Error('No active workspace folder is open.');
       }

       const rootFsPath = path.resolve(workspaceFolders[0].uri.fsPath);
       const targetFsPath = path.isAbsolute(filePath)
           ? path.resolve(filePath)
           : path.resolve(rootFsPath, filePath);

       const rootWithSep = rootFsPath.endsWith(path.sep) ? rootFsPath : rootFsPath + path.sep;
       if (targetFsPath !== rootFsPath && !targetFsPath.startsWith(rootWithSep)) {
           throw new Error(`Security violation: Path "${filePath}" escapes workspace root.`);
       }

       return vscode.Uri.file(targetFsPath);
   }
   ```
2. **Validate Pipeline Enum in `McpServer.ts`**:
   In `handleGenerate3d`:
   ```typescript
   const pipeline = args.pipeline || 'gemini';
   if (pipeline !== 'gemini' && pipeline !== 'huggingface') {
       throw new Error(`Invalid parameter: "pipeline" must be "gemini" or "huggingface", received "${pipeline}".`);
   }
   ```
3. **Fix Fallback in `ChatParticipant.ts` `/optimize`**:
   If `filePath` is supplied but not found in `assets`, notify the user with markdown instead of optimizing `assets[0]`:
   ```typescript
   let targetAsset: AssetInfo | undefined;
   if (filePath) {
       targetAsset = assets.find(a => a.relativePath.includes(filePath) || a.name.includes(filePath));
       if (!targetAsset) {
           response.markdown(`\n\n❌ Asset **\`${filePath}\`** not found in workspace.`);
           return;
       }
   } else {
       targetAsset = assets[0];
   }
   ```

---

## 5. Verification Method

1. **Compile**:
   ```bash
   npm run compile
   ```
   *Expected*: Code 0, 0 TypeScript errors.

2. **Run All Unit & Stress Tests**:
   ```bash
   node --experimental-strip-types --test test/suite/*.test.ts
   ```
   *Expected*: All tests pass, including `test/suite/m1_stress.test.ts` and `test/suite/vuln_proof.test.ts`.
