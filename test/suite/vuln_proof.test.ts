import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import { createRequire } from 'module';
import { vscode, MockUri } from '../mocks/vscode.ts';

const require = createRequire(import.meta.url);
const Module = require('module');
const origLoad = Module._load;
Module._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'vscode') {
    return vscode;
  }
  return origLoad.apply(this, arguments);
};

const { ConfigManager } = require('../../dist/config/ConfigManager.js');
const { AssetStorage } = require('../../dist/storage/AssetStorage.js');

describe('Empirical Verification of Path Traversal Remediation in resolveAssetUri', () => {
  beforeEach(() => {
    vscode.reset();
  });

  it('VULN-01: relative path traversal is strictly blocked in resolveAssetUri', () => {
    const configManager = new ConfigManager();
    const storage = new AssetStorage(configManager);

    const relativeAttack = '../../etc/passwd';
    assert.throws(
      () => storage.resolveAssetUri(relativeAttack),
      /Security violation: Path "\.\.\/\.\.\/etc\/passwd" escapes workspace root\./
    );
  });

  it('VULN-02: sibling prefix collision is strictly blocked in resolveAssetUri', () => {
    const configManager = new ConfigManager();
    const storage = new AssetStorage(configManager);

    const siblingAttack = '/mock/workspace_sibling/secret.key';
    assert.throws(
      () => storage.resolveAssetUri(siblingAttack),
      /Security violation: Path "\/mock\/workspace_sibling\/secret\.key" escapes workspace root\./
    );
  });

  it('VULN-03: assets directory configuration traversal is strictly blocked in getAssetsDirectoryUri', async () => {
    vscode.mockConfig.setMockValue('assetsDirectory', '../../../../var/log');
    const configManager = new ConfigManager();
    const storage = new AssetStorage(configManager);

    await assert.rejects(
      () => storage.getAssetsDirectoryUri(),
      /Security violation: Directory escapes workspace root\./
    );
  });
});
