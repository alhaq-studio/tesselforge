import * as vscode from 'vscode';
import { SynthoMeshConfig, TextureFormat } from './types';
import { Logger } from '../core/Logger';

export class ConfigManager implements vscode.Disposable {
    private config: SynthoMeshConfig;
    private disposable: vscode.Disposable;
    private readonly onConfigChangedEmitter = new vscode.EventEmitter<SynthoMeshConfig>();
    public readonly onConfigChanged = this.onConfigChangedEmitter.event;

    constructor() {
        this.config = this.readConfig();
        this.disposable = vscode.workspace.onDidChangeConfiguration((e: vscode.ConfigurationChangeEvent) => {
            if (e.affectsConfiguration('synthomesh')) {
                const prev = this.config;
                this.config = this.readConfig();
                Logger.debug('SynthoMesh configuration updated', {
                    prev: this.sanitizeForLogging(prev),
                    updated: this.sanitizeForLogging(this.config)
                });
                this.onConfigChangedEmitter.fire(this.config);
            }
        });
    }

    private sanitizeForLogging(cfg: SynthoMeshConfig): Record<string, unknown> {
        return {
            ...cfg,
            geminiApiKey: cfg.geminiApiKey ? '***' : '',
            huggingFaceToken: cfg.huggingFaceToken ? '***' : ''
        };
    }

    private readConfig(): SynthoMeshConfig {
        const wsConfig = vscode.workspace.getConfiguration('synthomesh');
        const rawFormat = wsConfig.get<string>('textureFormat', 'webp');
        const textureFormat: TextureFormat = (rawFormat === 'png' || rawFormat === 'jpeg' || rawFormat === 'webp')
            ? rawFormat
            : 'webp';

        return {
            geminiApiKey: wsConfig.get<string>('geminiApiKey', '').trim(),
            geminiModel: wsConfig.get<string>('geminiModel', 'gemini-2.0-flash').trim(),
            huggingFaceToken: wsConfig.get<string>('huggingFaceToken', '').trim(),
            huggingFaceEndpoint: wsConfig.get<string>(
                'huggingFaceEndpoint',
                'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1'
            ).trim(),
            assetsDirectory: wsConfig.get<string>('assetsDirectory', '3d-assets').trim(),
            autoOptimize: wsConfig.get<boolean>('autoOptimize', true),
            dracoCompression: wsConfig.get<boolean>('dracoCompression', true),
            textureFormat,
            maxPayloadMB: wsConfig.get<number>('maxPayloadMB', 5.0)
        };
    }

    public getConfig(): Readonly<SynthoMeshConfig> {
        return this.config;
    }

    public get geminiApiKey(): string {
        return this.config.geminiApiKey;
    }

    public get geminiModel(): string {
        return this.config.geminiModel;
    }

    public get huggingFaceToken(): string {
        return this.config.huggingFaceToken;
    }

    public get huggingFaceEndpoint(): string {
        return this.config.huggingFaceEndpoint;
    }

    public get assetsDirectory(): string {
        return this.config.assetsDirectory || '3d-assets';
    }

    public get autoOptimize(): boolean {
        return this.config.autoOptimize;
    }

    public get dracoCompression(): boolean {
        return this.config.dracoCompression;
    }

    public get textureFormat(): TextureFormat {
        return this.config.textureFormat;
    }

    public get maxPayloadMB(): number {
        return this.config.maxPayloadMB;
    }

    public async updateConfig<K extends keyof SynthoMeshConfig>(
        key: K,
        value: SynthoMeshConfig[K],
        target: vscode.ConfigurationTarget = vscode.ConfigurationTarget.Global
    ): Promise<void> {
        const wsConfig = vscode.workspace.getConfiguration('synthomesh');
        await wsConfig.update(key, value, target);
        this.config = this.readConfig();
    }

    public dispose(): void {
        this.disposable.dispose();
        this.onConfigChangedEmitter.dispose();
    }
}
