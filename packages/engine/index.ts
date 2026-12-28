/**
 * @tesselforge/engine — single canonical shared entrypoint.
 *
 * Host adapters (IDE extension, standalone web app, Electron desktop wrapper,
 * Antigravity MCP App, and future ChatGPT adapter) must import shared engine
 * capabilities from here. No host SDK imports (vscode, electron, etc.) are
 * permitted in this package.
 */
export * from "../../src/engine/types";
export * from "../../src/engine/materials";
export * from "../../src/engine/manifoldBridge";
export * from "../../src/engine/logger";
export * from "../../src/engine/exportObj";
export * from "../../src/engine/viewportHtml";
