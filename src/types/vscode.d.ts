declare module 'vscode' {
    export class Uri {
        readonly scheme: string;
        readonly authority: string;
        readonly path: string;
        readonly query: string;
        readonly fragment: string;
        readonly fsPath: string;
        static file(path: string): Uri;
        static parse(value: string, strict?: boolean): Uri;
        static joinPath(base: Uri, ...pathSegments: string[]): Uri;
        with(change: { scheme?: string; authority?: string; path?: string; query?: string; fragment?: string }): Uri;
        toString(skipEncoding?: boolean): string;
    }

    export class Disposable {
        constructor(callOnDispose: () => any);
        static from(...disposables: { dispose(): any }[]): Disposable;
        dispose(): any;
    }

    export interface Event<T> {
        (listener: (e: T) => any, thisArgs?: any, disposables?: Disposable[]): Disposable;
    }

    export class EventEmitter<T> {
        readonly event: Event<T>;
        fire(data: T): void;
        dispose(): void;
    }

    export interface CancellationToken {
        readonly isCancellationRequested: boolean;
        readonly onCancellationRequested: Event<any>;
    }

    export enum ViewColumn {
        Active = -1,
        Beside = -2,
        One = 1,
        Two = 2,
        Three = 3,
        Four = 4,
        Five = 5,
        Six = 6,
        Seven = 7,
        Eight = 8,
        Nine = 9
    }

    export enum FileType {
        Unknown = 0,
        File = 1,
        Directory = 2,
        SymbolicLink = 64
    }

    export interface FileStat {
        type: FileType;
        ctime: number;
        mtime: number;
        size: number;
    }

    export enum ConfigurationTarget {
        Global = 1,
        Workspace = 2,
        WorkspaceFolder = 3
    }

    export interface WorkspaceConfiguration {
        get<T>(section: string): T | undefined;
        get<T>(section: string, defaultValue: T): T;
        has(section: string): boolean;
        update(section: string, value: any, configurationTarget?: ConfigurationTarget | boolean): Thenable<void>;
    }

    export interface WorkspaceFolder {
        readonly uri: Uri;
        readonly name: string;
        readonly index: number;
    }

    export interface ConfigurationChangeEvent {
        affectsConfiguration(section: string, scope?: any): boolean;
    }

    export interface FileSystem {
        stat(uri: Uri): Thenable<FileStat>;
        readFile(uri: Uri): Thenable<Uint8Array>;
        writeFile(uri: Uri, content: Uint8Array): Thenable<void>;
        delete(uri: Uri, options?: { recursive?: boolean; useTrash?: boolean }): Thenable<void>;
        rename(source: Uri, target: Uri, options?: { overwrite?: boolean }): Thenable<void>;
        copy(source: Uri, target: Uri, options?: { overwrite?: boolean }): Thenable<void>;
        readDirectory(uri: Uri): Thenable<[string, FileType][]>;
        createDirectory(uri: Uri): Thenable<void>;
    }

    export namespace workspace {
        export const fs: FileSystem;
        export let workspaceFolders: readonly WorkspaceFolder[] | undefined;
        export function getConfiguration(section?: string, scope?: any): WorkspaceConfiguration;
        export const onDidChangeConfiguration: Event<ConfigurationChangeEvent>;
        export function asRelativePath(pathOrUri: string | Uri, includeWorkspaceFolder?: boolean): string;
    }

    export interface OutputChannel {
        readonly name: string;
        append(value: string): void;
        appendLine(value: string): void;
        clear(): void;
        show(preserveFocus?: boolean): void;
        hide(): void;
        dispose(): void;
    }

    export interface QuickPickItem {
        label: string;
        description?: string;
        detail?: string;
        picked?: boolean;
        alwaysShow?: boolean;
    }

    export interface QuickPickOptions {
        title?: string;
        placeHolder?: string;
        matchOnDescription?: boolean;
        matchOnDetail?: boolean;
        canPickMany?: boolean;
        ignoreFocusOut?: boolean;
    }

    export interface InputBoxOptions {
        title?: string;
        value?: string;
        prompt?: string;
        placeHolder?: string;
        password?: boolean;
        validateInput?(value: string): string | undefined | null | Thenable<string | undefined | null>;
    }

    export interface OpenDialogOptions {
        canSelectFiles?: boolean;
        canSelectFolders?: boolean;
        canSelectMany?: boolean;
        defaultUri?: Uri;
        filters?: { [name: string]: string[] };
        openLabel?: string;
        title?: string;
    }

    export enum ProgressLocation {
        SourceControl = 1,
        Window = 10,
        Notification = 15
    }

    export interface ProgressOptions {
        location: ProgressLocation | { viewId: string };
        title?: string;
        cancellable?: boolean;
    }

    export interface Progress<T> {
        report(value: T): void;
    }

    export interface WebviewOptions {
        enableScripts?: boolean;
        enableForms?: boolean;
        enableCommandUris?: boolean | readonly string[];
        localResourceRoots?: readonly Uri[];
        portMapping?: readonly any[];
    }

    export interface WebviewPanelOptions {
        enableFindWidget?: boolean;
        retainContextWhenHidden?: boolean;
    }

    export interface Webview {
        html: string;
        options: WebviewOptions;
        readonly onDidReceiveMessage: Event<any>;
        postMessage(message: any): Thenable<boolean>;
        asWebviewUri(localResource: Uri): Uri;
        cspSource: string;
    }

    export interface WebviewPanel {
        readonly viewType: string;
        title: string;
        readonly webview: Webview;
        readonly options: WebviewPanelOptions;
        readonly viewColumn?: ViewColumn;
        readonly active: boolean;
        readonly visible: boolean;
        readonly onDidDispose: Event<void>;
        readonly onDidChangeViewState: Event<any>;
        reveal(viewColumn?: ViewColumn, preserveFocus?: boolean): void;
        dispose(): any;
    }

    export interface WebviewPanelSerializer<T = unknown> {
        deserializeWebviewPanel(webviewPanel: WebviewPanel, state: T): Thenable<void>;
    }

    export namespace window {
        export let activeTextEditor: any;
        export function createOutputChannel(name: string, options?: any): OutputChannel;
        export function showInformationMessage<T extends string>(message: string, ...items: T[]): Thenable<T | undefined>;
        export function showWarningMessage<T extends string>(message: string, ...items: T[]): Thenable<T | undefined>;
        export function showErrorMessage<T extends string>(message: string, ...items: T[]): Thenable<T | undefined>;
        export function showQuickPick<T extends QuickPickItem>(items: readonly T[] | Thenable<readonly T[]>, options?: QuickPickOptions, token?: CancellationToken): Thenable<T | undefined>;
        export function showInputBox(options?: InputBoxOptions, token?: CancellationToken): Thenable<string | undefined>;
        export function showOpenDialog(options?: OpenDialogOptions): Thenable<Uri[] | undefined>;
        export function withProgress<R>(options: ProgressOptions, task: (progress: Progress<{ message?: string; increment?: number }>, token: CancellationToken) => Thenable<R>): Thenable<R>;
        export function createWebviewPanel(viewType: string, title: string, showOptions: ViewColumn | { readonly viewColumn: ViewColumn; readonly preserveFocus?: boolean }, options?: WebviewOptions & WebviewPanelOptions): WebviewPanel;
        export function registerWebviewPanelSerializer(viewType: string, serializer: WebviewPanelSerializer): Disposable;
    }

    export namespace commands {
        export function registerCommand(command: string, callback: (...args: any[]) => any, thisArgs?: any): Disposable;
        export function executeCommand<T = unknown>(command: string, ...rest: any[]): Thenable<T>;
        export function getCommands(filterInternal?: boolean): Thenable<string[]>;
    }

    export namespace env {
        export function openExternal(target: Uri): Thenable<boolean>;
        export const appName: string;
        export const clipboard: { writeText(value: string): Thenable<void> };
    }

    export interface ExtensionContext {
        readonly subscriptions: { dispose(): any }[];
        readonly extensionUri: Uri;
        readonly extensionPath: string;
        readonly storageUri: Uri | undefined;
        readonly globalStorageUri: Uri;
    }

    export namespace chat {
        export function createChatParticipant(id: string, handler: any): any;
    }
}
