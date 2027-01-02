import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface AssetsLocationEnv {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
    homeDir?: string;
}

/** Per-user assets folder shared by the plugin server and the IDE extension. */
export function getUserAssetsDir(opts: AssetsLocationEnv = {}): string {
    const env = opts.env || process.env;
    const platform = opts.platform || process.platform;
    const home = opts.homeDir || os.homedir();
    const p = platform === 'win32' ? path.win32 : path.posix;
    let dataDir: string;
    if (platform === 'win32') {
        dataDir = env['LOCALAPPDATA'] || p.join(home, 'AppData', 'Local');
    } else if (platform === 'darwin') {
        dataDir = p.join(home, 'Library', 'Application Support');
    } else {
        const xdg = env['XDG_DATA_HOME'];
        dataDir = xdg && p.isAbsolute(xdg) ? xdg : p.join(home, '.local', 'share');
    }
    return p.join(dataDir, 'tesselforge', '3d-assets');
}

function realOrResolved(target: string): string {
    try {
        return fs.realpathSync(target);
    } catch {
        return path.resolve(target);
    }
}

/** True when the server runs from <root>/runtime/dist/mcp and cwd is <root>. */
export function isPluginRootCwd(serverDir: string, cwd: string): boolean {
    const dir = realOrResolved(serverDir);
    const runtimeDir = path.resolve(dir, '..', '..');
    if (path.basename(dir) !== 'mcp' || path.basename(path.dirname(dir)) !== 'dist' || path.basename(runtimeDir) !== 'runtime') {
        return false;
    }
    return realOrResolved(cwd) === path.dirname(runtimeDir);
}

export function resolveStdioAssetsDir(opts: AssetsLocationEnv & { serverDir: string; cwd: string }): string {
    const env = opts.env || process.env;
    const explicit = env['TESSELFORGE_ASSETS_DIR']?.trim();
    if (explicit) return path.resolve(opts.cwd, explicit);
    const workspace = env['TESSELFORGE_WORKSPACE']?.trim();
    if (workspace) return path.resolve(opts.cwd, workspace, '3d-assets');
    if (isPluginRootCwd(opts.serverDir, opts.cwd)) return getUserAssetsDir(opts);
    return path.join(opts.cwd, '3d-assets');
}
