#!/usr/bin/env node
/**
 * scripts/publish-ovsx.js
 * Local Open VSX publishing automation for TesselForge.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const args = new Set(process.argv.slice(2));
const isDryRun = args.has('--dry-run');
const skipPackage = args.has('--skip-package');
const createNamespace = args.has('--create-namespace');

function loadEnvFileToken(envPath) {
    if (!fs.existsSync(envPath)) {
        return '';
    }
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) {
            continue;
        }
        const match = line.match(/^OVSX_PAT\s*=\s*(.+)$/);
        if (match) {
            return match[1].trim().replace(/^(['"])(.*)\1$/, '$2');
        }
    }
    return '';
}

function resolveOvsxToken() {
    if (process.env.OVSX_PAT && process.env.OVSX_PAT.trim()) {
        return { token: process.env.OVSX_PAT.trim(), source: 'environment (OVSX_PAT)' };
    }
    const envPath = path.join(rootDir, '.env');
    const envToken = loadEnvFileToken(envPath);
    if (envToken) {
        return { token: envToken, source: '.env' };
    }
    const configTokenPath = path.join(os.homedir(), '.config', 'ovsx', 'token');
    if (fs.existsSync(configTokenPath)) {
        const fileToken = fs.readFileSync(configTokenPath, 'utf8').trim();
        if (fileToken) {
            return { token: fileToken, source: '~/.config/ovsx/token' };
        }
    }
    return { token: '', source: '' };
}

function resolveOvsxCommand() {
    const check = spawnSync('ovsx', ['--version'], { stdio: 'ignore' });
    if (!check.error && check.status === 0) {
        return { bin: 'ovsx', prefixArgs: [], mode: 'global ovsx' };
    }
    console.log('[INFO] Global ovsx not found; using npx --yes ovsx (or install with: npm install -g ovsx)');
    return { bin: 'npx', prefixArgs: ['--yes', 'ovsx'], mode: 'npx --yes ovsx' };
}

function main() {
    const pkgPath = path.join(rootDir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const vsixFilename = `${pkg.name}-${pkg.version}.vsix`;
    const vsixPath = path.join(rootDir, vsixFilename);

    const { token, source } = resolveOvsxToken();
    if (!token) {
        console.error('[ERROR] Missing Open VSX token. Set OVSX_PAT in env, .env, or ~/.config/ovsx/token.');
        process.exit(1);
    }

    const ovsx = resolveOvsxCommand();

    if (!skipPackage && !isDryRun) {
        console.log(`[INFO] Packaging ${vsixFilename} via vsce...`);
        const vsceBin = path.join(rootDir, 'node_modules', '@vscode', 'vsce', 'vsce');
        const pkgRes = spawnSync(process.execPath, [vsceBin, 'package'], {
            cwd: rootDir,
            stdio: 'inherit'
        });
        if (pkgRes.status !== 0) {
            console.error('[ERROR] Failed to package VSIX.');
            process.exit(pkgRes.status || 1);
        }
    }

    if (!fs.existsSync(vsixPath)) {
        console.error(`[ERROR] VSIX file not found: ${vsixFilename}`);
        process.exit(1);
    }

    if (isDryRun) {
        console.log(`[INFO] Publisher: ${pkg.publisher}`);
        console.log(`[INFO] VSIX: ${vsixFilename} (found)`);
        console.log(`[INFO] Token source: ${source} (loaded)`);
        console.log(`[INFO] CLI runner: ${ovsx.mode}`);
        console.log('[OK] Dry run passed');
        return;
    }

    if (createNamespace) {
        console.log(`[INFO] Creating Open VSX namespace "${pkg.publisher}"...`);
        const nsRes = spawnSync(
            ovsx.bin,
            [...ovsx.prefixArgs, 'create-namespace', pkg.publisher, '-p', token],
            { cwd: rootDir, stdio: 'inherit' }
        );
        if (nsRes.status !== 0) {
            console.error(`[ERROR] Failed to create namespace "${pkg.publisher}".`);
            process.exit(nsRes.status || 1);
        }
    }

    console.log(`[INFO] Publishing ${vsixFilename} to Open VSX (${pkg.publisher})...`);
    const pubRes = spawnSync(
        ovsx.bin,
        [...ovsx.prefixArgs, 'publish', vsixPath, '-p', token],
        { cwd: rootDir, stdio: 'inherit' }
    );
    if (pubRes.status !== 0) {
        console.error('[ERROR] Open VSX publish failed.');
        process.exit(pubRes.status || 1);
    }

    console.log(`[OK] Published ${vsixFilename} to Open VSX.`);
}

main();
