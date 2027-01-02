# TesselForge architecture notes

## Antigravity plugin vs IDE viewport collision review

Review date: 2026-12-30.

This note records how the Cursor/VS Code IDE extension and the Antigravity plugin share viewport source while remaining isolated at runtime.

### 1. The plugin loads its own packaged runtime

The Antigravity plugin does **not** load the installed Cursor extension.

- Plugin MCP config runs `node ${PLUGIN_ROOT}/runtime/dist/mcp/McpStdioServer.js` from `~/.gemini/config/plugins/tesselforge`.
- Antigravity plugin directories (`~/.gemini/antigravity/plugins`, `~/.gemini/antigravity-cli/plugins`, `~/.gemini/antigravity-ide/plugins`) are symlinks to `~/.gemini/config/plugins`.
- Viewport HTML is inlined into that plugin bundle as `TESSELFORGE_VIEWPORT_HTML` and served as `ui://tesselforge/viewport.html`.
- The Cursor/VS Code extension is a separate install under `~/.cursor/extensions/alhaq-studio.tesselforge-0.2.0` and loads the viewport through `ViewportPanel`.

Because the two products read different files at runtime, IDE viewport fixes do not collide with plugin attach-to-chat while both are installed.

### 2. Both products share the same viewport HTML source module

At source level, both compile from `src/engine/viewportHtml.ts`:

- IDE: `src/panels/ViewportPanel.ts` `getWebviewHtml()` calls `getViewportHtml()`.
- Plugin/MCP App: `src/server/agentHub.ts` serves `TESSELFORGE_VIEWPORT_HTML`.

`npm run package:plugin` (`scripts/package-plugin.js`) compiles the current tree and copies `dist/` into the plugin runtime. A later plugin rebuild will therefore ship shared `viewportHtml.ts` changes. Compiling or installing the VSIX does not update the plugin by itself.

### 3. Attach-to-chat channels must stay isolated

The two hosts use different messaging channels and must not share mutable state:

| Host | Viewport surface | Attach-to-chat channel |
|---|---|---|
| Cursor/VS Code IDE | `ViewportPanel` webview | `acquireVsCodeApi().postMessage` to the extension host |
| Antigravity plugin | MCP App iframe `ui://tesselforge/viewport.html` | `window.parent.postMessage` JSON-RPC `ui/update-model-context` |

Rules:

- Plugin attach-to-chat must keep using the parent JSON-RPC path, including Antigravity `_meta['com.google.antigravity/ui']` pills.
- IDE attach-to-chat must use the VS Code API `postMessage` channel. VS Code/Cursor webviews delete `window.parent`, so the plugin path cannot work there.
- Do not route plugin attach messages through `ViewportPanel`.
- Do not make the IDE host handler the only attach path.
- Keep host detection (`acquireVsCodeApi` / `isVsCodeHost`) from sending plugin startup (`ui/initialize`, `tools/call`, `resources/read`) down the IDE channel.

There is no shared runtime message bus and no shared mutable attach state between the installed extension and the installed plugin.

### 4. Future shared-module changes must preserve both paths

Any future edit to `src/engine/viewportHtml.ts` must keep both host paths working:

- If `acquireVsCodeApi` is present, IDE messages use the VS Code API.
- If it is absent, the plugin MCP App keeps parent JSON-RPC, including attach-to-chat.
- Plugin-served HTML keeps the canonical MCP CSP from `getViewportHtml()`. IDE CSP replacement stays local to `ViewportPanel.getWebviewHtml()`.
- Do not serve `ViewportPanel.getWebviewHtml()` as `ui://tesselforge/viewport.html`.

IDE and plugin packages can be rebuilt and installed independently. Version skew is expected until each product is rebuilt; that skew does not overwrite the other product's files.
