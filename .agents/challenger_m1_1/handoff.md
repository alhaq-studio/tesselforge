# Handoff Report: Milestone M1 Adversarial Verification & Stress Testing

## 1. Observation

### 1.1 Compilation Verification
- Command: `npm run compile` (`tsc -p ./ && node scripts/build-webview.js`)
- Result: Exit code 0, cleanly compiled TypeScript to `dist/`, prepared webview assets with 0 errors.

### 1.2 Empirical Stress Test Execution
- Developed and executed a 45-test empirical stress test suite (`test/suite/m1_stress.test.ts`) importing production modules directly (`dist/config/ConfigManager.js`, `dist/storage/AssetStorage.js`, `dist/mcp/McpServer.js`, `dist/commands/*.js`).
- Executed full project test suite (`node --experimental-strip-types --test test/suite/*.test.ts`):
  - 204/204 tests passing across 53 test suites.

### 1.3 Vulnerability Findings in `src/storage/AssetStorage.ts`
Empirical testing revealed two confirmed security vulnerabilities in `AssetStorage.ts`:

#### Finding 1 (High Severity): Relative Path Traversal Sandbox Escape in `resolveAssetUri`
- **Location**: `src/storage/AssetStorage.ts` lines 160–176:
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
  When `filePath` is relative with traversal components (e.g. `'../../etc/passwd'`), `path.isAbsolute(filePath)` is `false`. The security check is bypassed completely. `vscode.Uri.joinPath` produces `file:///etc/passwd`, allowing callers (such as MCP tools `synthomesh_optimize_3d`, `synthomesh_preview_3d`) to read/overwrite arbitrary files outside the workspace.
- **Empirical Proof**: Verified in `test/suite/vuln_proof.test.ts` (`VULN-01`).

#### Finding 2 (Medium Severity): Sibling Directory Traversal via Prefix Matching
- **Location**: `src/storage/AssetStorage.ts`:
  - Line 45: `if (!targetFsPath.startsWith(rootFsPath))` in `getAssetsDirectoryUri()`
  - Line 123: `if (!targetFsPath.startsWith(baseFsPath))` in `listAssets()`
  - Line 169: `if (!resolvedFsPath.startsWith(rootFsPath))` in `resolveAssetUri()`
- **Observed Behavior**:
  `targetFsPath.startsWith(rootFsPath)` does not enforce path segment boundaries. If `rootFsPath` is `/mock/workspace`, paths like `/mock/workspace_sibling/secret.key` or `/mock/workspace-other/database.sqlite` evaluate `startsWith('/mock/workspace')` to `true`, escaping the intended workspace root.
- **Empirical Proof**: Verified in `test/suite/vuln_proof.test.ts` (`VULN-02`).

---

## 2. Logic Chain

1. **Test Construction**:
   We wrote empirical adversarial test cases in `test/suite/m1_stress.test.ts` and `test/suite/vuln_proof.test.ts` targeting `ConfigManager`, `AssetStorage`, `McpServer`, and extension commands.
2. **Execution & Evidence**:
   - `ConfigManager`:
     - Default configuration values match requirements exactly (`geminiModel`: `'gemini-2.0-flash'`, `assetsDirectory`: `'3d-assets'`, `autoOptimize`: `true`, `maxPayloadMB`: `5.0`).
     - Configuration update listeners fire reliably and deliver updated settings.
     - `textureFormat` sanitization falls back safely to `'webp'` on invalid input.
     - Whitespace trimming works across all string fields.
   - `AssetStorage`:
     - Filename sanitization handles unicode, emojis, symbol-only prompts, and long prompts (truncated to 40 chars) properly.
     - Filename collision increments sequentially (`model.glb`, `model_1.glb`, ... `model_50.glb`) without collision.
     - Asset listing cleanly filters non-3D files (`.png`, `.blend`, `.txt`, `.json`) and sorts by `modifiedTimeMs` descending.
     - **Vulnerability**: Path traversal with relative strings (`../../etc/passwd`) or sibling prefix paths (`/mock/workspace_sibling/model.glb`) bypassed the sandbox checks in `resolveAssetUri` and directory verification.
3. **Impact Assessment**:
   Because `resolveAssetUri` is consumed by MCP tools (`synthomesh_optimize_3d`, `synthomesh_preview_3d`) and extension commands, an external agent or prompt could access or overwrite sensitive system files outside the workspace root.

---

## 3. Caveats

- Downstream AI inference APIs (Gemini `@google/generative-ai` network calls and HuggingFace binary streaming) and Three.js Webview renderer DOM rendering are scheduled for full implementation in Milestones M2 and M3. M1 provides the verified architectural wiring and type safety.
- Reviewer is constrained to review-only and did not modify production code in `src/storage/AssetStorage.ts`.

---

## 4. Conclusion

**Verdict: REQUEST_CHANGES**

Milestone 1 architecture, TypeScript compilation (`npm run compile`), configuration management, command wiring, chat participant, and MCP server are well-structured and functional. However, **`src/storage/AssetStorage.ts` requires a security patch** to resolve the two confirmed path traversal bypasses before M1 can be approved:

### Recommended Fix for Worker:
In `src/storage/AssetStorage.ts`:
1. Use `path.relative` or path boundary checking for all security containment validations:
   ```typescript
   private isInsideDirectory(parentFsPath: string, candidateFsPath: string): boolean {
       const relative = path.relative(parentFsPath, candidateFsPath);
       return !relative.startsWith('..') && !path.isAbsolute(relative);
   }
   ```
2. In `resolveAssetUri(filePath: string)`:
   ```typescript
   public resolveAssetUri(filePath: string): vscode.Uri {
       const workspaceFolders = vscode.workspace.workspaceFolders;
       if (!workspaceFolders || workspaceFolders.length === 0) {
           throw new Error('No active workspace folder is open.');
       }

       const rootFsPath = path.resolve(workspaceFolders[0].uri.fsPath);
       const resolvedFsPath = path.isAbsolute(filePath)
           ? path.resolve(filePath)
           : path.resolve(rootFsPath, filePath);

       if (!this.isInsideDirectory(rootFsPath, resolvedFsPath)) {
           throw new Error(`Security violation: Path "${filePath}" escapes workspace root.`);
       }

       return vscode.Uri.file(resolvedFsPath);
   }
   ```
3. In `getAssetsDirectoryUri()` and `listAssets()`:
   Replace `!targetFsPath.startsWith(rootFsPath)` with `!this.isInsideDirectory(rootFsPath, targetFsPath)`.

---

## 5. Verification Method

### 1. Build Verification
```bash
npm run compile
```
*Expected*: Exits with code 0.

### 2. Full Test Suite & Vulnerability Verification
```bash
node --experimental-strip-types --test test/suite/*.test.ts
```
*Expected*: All 204 tests pass.

### 3. Vulnerability Proof Script
```bash
node --experimental-strip-types --test test/suite/vuln_proof.test.ts
```
*Demonstrates*: Both VULN-01 and VULN-02 bypasses.
