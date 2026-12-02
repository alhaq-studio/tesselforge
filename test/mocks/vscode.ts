/**
 * test/mocks/vscode.ts
 * High-fidelity in-memory headless mock of the VS Code Extension API.
 */
import * as path from 'path';

export class MockUri {
  public readonly scheme: string;
  public readonly authority: string;
  public readonly path: string;
  public readonly query: string;
  public readonly fragment: string;
  public readonly fsPath: string;

  constructor(scheme: string, authority: string, pathStr: string, query = '', fragment = '') {
    this.scheme = scheme;
    this.authority = authority;
    this.path = pathStr.replace(/\\/g, '/');
    this.query = query;
    this.fragment = fragment;
    this.fsPath = path.normalize(pathStr);
  }

  public static file(filePath: string): MockUri {
    return new MockUri('file', '', filePath);
  }

  public static parse(value: string): MockUri {
    try {
      const u = new URL(value);
      return new MockUri(u.protocol.replace(':', ''), u.host, u.pathname, u.search, u.hash);
    } catch {
      return new MockUri('file', '', value);
    }
  }

  public static joinPath(base: MockUri, ...pathSegments: string[]): MockUri {
    const joined = path.posix.join(base.path, ...pathSegments.map(s => s.replace(/\\/g, '/')));
    return new MockUri(base.scheme, base.authority, joined);
  }

  public toString(): string {
    return `${this.scheme}://${this.authority}${this.path}`;
  }

  public with(change: { scheme?: string; authority?: string; path?: string; query?: string; fragment?: string }): MockUri {
    return new MockUri(
      change.scheme ?? this.scheme,
      change.authority ?? this.authority,
      change.path ?? this.path,
      change.query ?? this.query,
      change.fragment ?? this.fragment
    );
  }
}

export class MockEventEmitter<T = any> {
  private _listeners: Array<(e: T) => any> = [];

  public get event(): (listener: (e: T) => any) => MockDisposable {
    return (listener: (e: T) => any) => {
      this._listeners.push(listener);
      return new MockDisposable(() => {
        const index = this._listeners.indexOf(listener);
        if (index >= 0) this._listeners.splice(index, 1);
      });
    };
  }

  public fire(data: T): void {
    for (const listener of [...this._listeners]) {
      listener(data);
    }
  }

  public dispose(): void {
    this._listeners = [];
  }
}

export class MockDisposable {
  private _callOnDispose: () => any;
  public isDisposed = false;

  constructor(callOnDispose: () => any) {
    this._callOnDispose = callOnDispose;
  }

  public static from(...disposables: { dispose(): any }[]): MockDisposable {
    return new MockDisposable(() => {
      for (const d of disposables) {
        if (d && typeof d.dispose === 'function') d.dispose();
      }
    });
  }

  public dispose(): any {
    if (!this.isDisposed) {
      this.isDisposed = true;
      return this._callOnDispose();
    }
  }
}

export const ViewColumn = {
  Active: -1,
  Beside: -2,
  One: 1,
  Two: 2,
  Three: 3
} as const;
export type ViewColumn = (typeof ViewColumn)[keyof typeof ViewColumn];

export const FileType = {
  Unknown: 0,
  File: 1,
  Directory: 2,
  SymbolicLink: 64
} as const;
export type FileType = (typeof FileType)[keyof typeof FileType];

export const ProgressLocation = {
  SourceControl: 1,
  Window: 10,
  Notification: 15
} as const;
export type ProgressLocation = (typeof ProgressLocation)[keyof typeof ProgressLocation];

export const ConfigurationTarget = {
  Global: 1,
  Workspace: 2,
  WorkspaceFolder: 3
} as const;
export type ConfigurationTarget = (typeof ConfigurationTarget)[keyof typeof ConfigurationTarget];


export class MockOutputChannel {
  public name: string;
  public lines: string[] = [];
  public isDisposed = false;

  constructor(name: string) {
    this.name = name;
  }

  public append(value: string): void {
    if (this.lines.length === 0) this.lines.push(value);
    else this.lines[this.lines.length - 1] += value;
  }

  public appendLine(value: string): void {
    this.lines.push(value);
  }

  public clear(): void {
    this.lines = [];
  }

  public show(): void {}
  public hide(): void {}
  public dispose(): void {
    this.isDisposed = true;
  }
}

export class MockWebview {
  public html = '';
  public options: any = {};
  public cspSource = 'vscode-webview:';
  private _onDidReceiveMessage = new MockEventEmitter<any>();
  public messagesSentToWebview: any[] = [];

  public get onDidReceiveMessage() {
    return this._onDidReceiveMessage.event;
  }

  public async postMessage(message: any): Promise<boolean> {
    this.messagesSentToWebview.push(message);
    return true;
  }

  public asWebviewUri(localUri: MockUri): MockUri {
    return new MockUri('vscode-webview-resource', '', localUri.path);
  }

  // Test helper: simulate webview sending a message to the extension
  public simulateMessageFromWebview(message: any): void {
    this._onDidReceiveMessage.fire(message);
  }
}

export class MockWebviewPanel {
  public viewType: string;
  public title: string;
  public showOptions: any;
  public options: any;
  public webview: MockWebview;
  public visible = true;
  public active = true;
  public viewColumn: ViewColumn;
  private _onDidDispose = new MockEventEmitter<void>();
  public isDisposed = false;

  constructor(viewType: string, title: string, showOptions: any, options: any) {
    this.viewType = viewType;
    this.title = title;
    this.showOptions = showOptions;
    this.options = options;
    this.webview = new MockWebview();
    this.viewColumn = typeof showOptions === 'number' ? showOptions : (showOptions?.viewColumn ?? ViewColumn.One);
  }

  public get onDidDispose() {
    return this._onDidDispose.event;
  }

  public reveal(viewColumn?: ViewColumn): void {
    if (viewColumn !== undefined) this.viewColumn = viewColumn;
    this.visible = true;
    this.active = true;
  }

  public dispose(): void {
    if (!this.isDisposed) {
      this.isDisposed = true;
      this.visible = false;
      this.active = false;
      this._onDidDispose.fire();
      this._onDidDispose.dispose();
    }
  }
}

export class MockFileSystem {
  private files = new Map<string, Uint8Array>();
  private directories = new Set<string>();

  constructor() {
    this.directories.add('/');
  }

  private normalizeKey(uri: MockUri): string {
    return path.normalize(uri.fsPath).replace(/\\/g, '/');
  }

  public async stat(uri: MockUri): Promise<{ type: FileType; ctime: number; mtime: number; size: number }> {
    const key = this.normalizeKey(uri);
    if (this.files.has(key)) {
      const data = this.files.get(key)!;
      return {
        type: FileType.File,
        ctime: Date.now(),
        mtime: Date.now(),
        size: data.byteLength
      };
    }
    if (this.directories.has(key)) {
      return {
        type: FileType.Directory,
        ctime: Date.now(),
        mtime: Date.now(),
        size: 0
      };
    }
    const err: any = new Error(`File not found: ${uri.fsPath}`);
    err.code = 'FileNotFound';
    throw err;
  }

  public async readFile(uri: MockUri): Promise<Uint8Array> {
    const key = this.normalizeKey(uri);
    if (this.files.has(key)) {
      return this.files.get(key)!;
    }
    const err: any = new Error(`File not found: ${uri.fsPath}`);
    err.code = 'FileNotFound';
    throw err;
  }

  public async writeFile(uri: MockUri, content: Uint8Array): Promise<void> {
    const key = this.normalizeKey(uri);
    const parentDir = path.dirname(key);
    this.directories.add(parentDir);
    this.files.set(key, content);
  }

  public async createDirectory(uri: MockUri): Promise<void> {
    const key = this.normalizeKey(uri);
    let curr = key;
    while (curr && curr !== '/' && curr !== '.') {
      this.directories.add(curr);
      curr = path.dirname(curr);
    }
    this.directories.add(key);
  }

  public async readDirectory(uri: MockUri): Promise<[string, FileType][]> {
    const key = this.normalizeKey(uri);
    const results: [string, FileType][] = [];
    const normalizedPrefix = key.endsWith('/') ? key : key + '/';

    for (const [filePath] of this.files) {
      if (filePath.startsWith(normalizedPrefix)) {
        const remainder = filePath.slice(normalizedPrefix.length);
        if (!remainder.includes('/')) {
          results.push([remainder, FileType.File]);
        }
      }
    }

    for (const dirPath of this.directories) {
      if (dirPath !== key && dirPath.startsWith(normalizedPrefix)) {
        const remainder = dirPath.slice(normalizedPrefix.length);
        if (!remainder.includes('/')) {
          results.push([remainder, FileType.Directory]);
        }
      }
    }

    return results;
  }

  public async delete(uri: MockUri, options?: { recursive?: boolean; useTrash?: boolean }): Promise<void> {
    const key = this.normalizeKey(uri);
    this.files.delete(key);
    this.directories.delete(key);
    if (options?.recursive) {
      const prefix = key.endsWith('/') ? key : key + '/';
      for (const f of [...this.files.keys()]) {
        if (f.startsWith(prefix)) this.files.delete(f);
      }
      for (const d of [...this.directories]) {
        if (d.startsWith(prefix)) this.directories.delete(d);
      }
    }
  }

  public clear(): void {
    this.files.clear();
    this.directories.clear();
    this.directories.add('/');
  }
}

export class MockWorkspaceConfiguration {
  private data: Record<string, any>;

  constructor(initialData: Record<string, any> = {}) {
    this.data = { ...initialData };
  }

  public get<T>(section: string, defaultValue?: T): T {
    if (this.data[section] !== undefined) {
      return this.data[section] as T;
    }
    return defaultValue as T;
  }

  public has(section: string): boolean {
    return this.data[section] !== undefined;
  }

  public async update(section: string, value: any): Promise<void> {
    this.data[section] = value;
  }

  public setMockValue(section: string, value: any): void {
    this.data[section] = value;
  }
}

export interface MockWorkspaceFolder {
  uri: MockUri;
  name: string;
  index: number;
}

export class MockVSCode {
  public Uri = MockUri;
  public EventEmitter = MockEventEmitter;
  public Disposable = MockDisposable;
  public ViewColumn = ViewColumn;
  public FileType = FileType;
  public ProgressLocation = ProgressLocation;
  public ConfigurationTarget = ConfigurationTarget;


  public commands = {
    registered: new Map<string, (...args: any[]) => any>(),
    registerCommand: (command: string, callback: (...args: any[]) => any) => {
      this.commands.registered.set(command, callback);
      return new MockDisposable(() => {
        this.commands.registered.delete(command);
      });
    },
    executeCommand: async (command: string, ...args: any[]) => {
      const handler = this.commands.registered.get(command);
      if (handler) {
        return handler(...args);
      }
      return undefined;
    },
    getCommands: async () => Array.from(this.commands.registered.keys())
  };

  public mockFs = new MockFileSystem();
  public mockConfig = new MockWorkspaceConfiguration({
    geminiApiKey: '',
    geminiModel: 'gemini-2.0-flash',
    huggingFaceToken: '',
    huggingFaceEndpoint: 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1',
    assetsDirectory: '3d-assets',
    autoOptimize: true,
    dracoCompression: true,
    textureFormat: 'webp',
    maxPayloadMB: 5.0
  });

  public workspaceFolders: MockWorkspaceFolder[] = [
    {
      uri: MockUri.file('/mock/workspace'),
      name: 'workspace',
      index: 0
    }
  ];

  public onDidChangeConfigurationEmitter = new MockEventEmitter<{ affectsConfiguration(sec: string): boolean }>();

  public workspace = {
    workspaceFolders: this.workspaceFolders,
    fs: this.mockFs,
    getConfiguration: (section?: string) => {
      return this.mockConfig;
    },
    onDidChangeConfiguration: (listener: any) => this.onDidChangeConfigurationEmitter.event(listener),
    asRelativePath: (pathOrUri: MockUri | string) => {
      const p = typeof pathOrUri === 'string' ? pathOrUri : pathOrUri.fsPath;
      const wsRoot = this.workspaceFolders[0]?.uri.fsPath ?? '/mock/workspace';
      if (p.startsWith(wsRoot)) {
        return path.relative(wsRoot, p).replace(/\\/g, '/');
      }
      return p;
    }
  };

  public createdOutputChannels: MockOutputChannel[] = [];
  public createdWebviewPanels: MockWebviewPanel[] = [];
  public infoMessages: string[] = [];
  public warningMessages: string[] = [];
  public errorMessages: string[] = [];
  public quickPickAnswer: any = undefined;
  public inputBoxAnswer: string | undefined = undefined;
  public openDialogAnswer: MockUri[] | undefined = undefined;

  public window = {
    activeTextEditor: undefined as any,
    createOutputChannel: (name: string) => {
      const ch = new MockOutputChannel(name);
      this.createdOutputChannels.push(ch);
      return ch;
    },
    showInformationMessage: async (msg: string, ...items: string[]) => {
      this.infoMessages.push(msg);
      return items[0];
    },
    showWarningMessage: async (msg: string, ...items: string[]) => {
      this.warningMessages.push(msg);
      return items[0];
    },
    showErrorMessage: async (msg: string, ...items: string[]) => {
      this.errorMessages.push(msg);
      return items[0];
    },
    showQuickPick: async (items: any[], options?: any) => {
      if (this.quickPickAnswer !== undefined) return this.quickPickAnswer;
      return items[0];
    },
    showInputBox: async (options?: any) => {
      return this.inputBoxAnswer;
    },
    showOpenDialog: async (options?: any) => {
      return this.openDialogAnswer;
    },
    withProgress: async (options: any, task: (progress: any, token: any) => Promise<any>) => {
      const progress = { report: (val: any) => {} };
      const token = { isCancellationRequested: false };
      return task(progress, token);
    },
    createWebviewPanel: (viewType: string, title: string, showOptions: any, options: any) => {
      const panel = new MockWebviewPanel(viewType, title, showOptions, options);
      this.createdWebviewPanels.push(panel);
      return panel;
    },
    registerWebviewPanelSerializer: (viewType: string, serializer: any) => {
      return new MockDisposable(() => {});
    }
  };

  public env = {
    openExternal: async (uri: MockUri) => true
  };

  public registeredChatParticipants = new Map<string, any>();
  public chat = {
    createChatParticipant: (id: string, handler: any) => {
      const participant = {
        id,
        handler,
        iconPath: undefined as any,
        dispose: () => {
          this.registeredChatParticipants.delete(id);
        }
      };
      this.registeredChatParticipants.set(id, participant);
      return participant;
    }
  };

  public createExtensionContext(): any {
    return {
      subscriptions: [] as { dispose(): any }[],
      extensionUri: MockUri.file('/mock/extension'),
      extensionPath: '/mock/extension',
      storageUri: MockUri.file('/mock/storage'),
      globalStorageUri: MockUri.file('/mock/global_storage')
    };
  }

  public reset(): void {
    this.commands.registered.clear();
    this.mockFs.clear();
    this.createdOutputChannels = [];
    this.createdWebviewPanels = [];
    this.infoMessages = [];
    this.warningMessages = [];
    this.errorMessages = [];
    this.quickPickAnswer = undefined;
    this.inputBoxAnswer = undefined;
    this.openDialogAnswer = undefined;
    this.registeredChatParticipants.clear();
    this.workspaceFolders = [
      {
        uri: MockUri.file('/mock/workspace'),
        name: 'workspace',
        index: 0
      }
    ];
    this.workspace.workspaceFolders = this.workspaceFolders;
  }
}

export const vscode = new MockVSCode();
