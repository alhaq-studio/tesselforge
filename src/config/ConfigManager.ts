import * as vscode from 'vscode';
import { TesselForgeConfig, TextureFormat, AiProviderConfig } from './types';
import { Logger } from '../core/Logger';

export class ConfigManager implements vscode.Disposable {
    private config: TesselForgeConfig;
    private disposable: vscode.Disposable;
    private readonly onConfigChangedEmitter = new vscode.EventEmitter<TesselForgeConfig>();
    public readonly onConfigChanged = this.onConfigChangedEmitter.event;

    constructor() {
        this.config = this.readConfig();
        this.disposable = vscode.workspace.onDidChangeConfiguration((e: vscode.ConfigurationChangeEvent) => {
            if (e.affectsConfiguration('tesselforge')) {
                const prev = this.config;
                this.config = this.readConfig();
                Logger.debug('TesselForge configuration updated', {
                    prev: this.sanitizeForLogging(prev),
                    updated: this.sanitizeForLogging(this.config)
                });
                this.onConfigChangedEmitter.fire(this.config);
            }
        });
    }

    private sanitizeForLogging(cfg: TesselForgeConfig): Record<string, unknown> {
        return {
            ...cfg,
            geminiApiKey: cfg.geminiApiKey ? '***' : '',
            huggingFaceToken: cfg.huggingFaceToken ? '***' : ''
        };
    }

    private readConfig(): TesselForgeConfig {
        const wsConfig = vscode.workspace.getConfiguration('tesselforge');
        const rawFormat = wsConfig.get<string>('textureFormat', 'webp');
        const textureFormat: TextureFormat = (rawFormat === 'png' || rawFormat === 'jpeg' || rawFormat === 'webp')
            ? rawFormat
            : 'webp';

        return {
            geminiApiKey: wsConfig.get<string>('geminiApiKey', '').trim(),
            geminiModel: wsConfig.get<string>('geminiModel', 'gemini-3.7-flash').trim(),
            huggingFaceToken: wsConfig.get<string>('huggingFaceToken', '').trim(),
            huggingFaceEndpoint: wsConfig.get<string>(
                'huggingFaceEndpoint',
                'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1'
            ).trim(),
            assetsDirectory: wsConfig.get<string>('assetsDirectory', '3d-assets').trim(),
            autoOptimize: wsConfig.get<boolean>('autoOptimize', true),
            dracoCompression: wsConfig.get<boolean>('dracoCompression', true),
            textureFormat,
            maxPayloadMB: wsConfig.get<number>('maxPayloadMB', 5.0),
            customProviders: wsConfig.get<AiProviderConfig[]>('customProviders', [])
        };
    }

    public getConfig(): Readonly<TesselForgeConfig> {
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

    public async updateConfig<K extends keyof TesselForgeConfig>(
        key: K,
        value: TesselForgeConfig[K],
        target: vscode.ConfigurationTarget = vscode.ConfigurationTarget.Global
    ): Promise<void> {
        const wsConfig = vscode.workspace.getConfiguration('tesselforge');
        await wsConfig.update(key, value, target);
        this.config = this.readConfig();
    }

    public dispose(): void {
        this.disposable.dispose();
        this.onConfigChangedEmitter.dispose();
    }
}
