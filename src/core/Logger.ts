import type * as vscode from 'vscode';

export enum LogLevel {
    DEBUG = 'DEBUG',
    INFO = 'INFO',
    WARN = 'WARN',
    ERROR = 'ERROR'
}

export class Logger {
    private static outputChannel: vscode.OutputChannel | undefined;

    public static initialize(channel: vscode.OutputChannel): void {
        this.outputChannel = channel;
    }

    public static getChannel(): vscode.OutputChannel | undefined {
        return this.outputChannel;
    }

    public static log(level: LogLevel, message: string, data?: unknown): void {
        const timestamp = new Date().toISOString();
        let formatted = `[${timestamp}] [${level}] ${message}`;
        if (data !== undefined) {
            try {
                if (data instanceof Error) {
                    formatted += `\n${data.stack || data.message}`;
                } else if (typeof data === 'object') {
                    formatted += `\n${JSON.stringify(data, null, 2)}`;
                } else {
                    formatted += ` ${String(data)}`;
                }
            } catch {
                formatted += ` [Unserializable data]`;
            }
        }

        if (this.outputChannel) {
            this.outputChannel.appendLine(formatted);
        } else {
            console.error(formatted);
        }
    }

    public static debug(message: string, data?: unknown): void {
        this.log(LogLevel.DEBUG, message, data);
    }

    public static info(message: string, data?: unknown): void {
        this.log(LogLevel.INFO, message, data);
    }

    public static warn(message: string, data?: unknown): void {
        this.log(LogLevel.WARN, message, data);
    }

    public static error(message: string, data?: unknown): void {
        this.log(LogLevel.ERROR, message, data);
    }

    public static show(preserveFocus?: boolean): void {
        this.outputChannel?.show(preserveFocus);
    }
}
