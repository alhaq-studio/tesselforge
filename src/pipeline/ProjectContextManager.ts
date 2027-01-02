import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import {
    GenerationTargetType,
    ProjectContextRecord,
    ProjectSummary,
    ProjectTurn
} from './types';

const PROJECTS_STORE_FILENAME = '.tesselforge-projects.json';
const MAX_HISTORY_TURNS = 16;
const MAX_SCRIPT_CHARS = 60_000;
const MAX_SNIPPET_CHARS = 3_500;

interface ProjectsStoreFile {
    version: 1;
    activeProjectId: string;
    projects: ProjectContextRecord[];
}

function sanitizeProjectId(id: string): string {
    return id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
}

function makeDefaultProject(nowIso: string): ProjectContextRecord {
    return {
        id: 'default-studio',
        name: 'Default Studio Project',
        mode: 'model',
        stylePreset: 'realistic-pbr',
        description: 'Persistent TesselForge 3D workspace project context.',
        activeScript: '',
        sceneSummary: '',
        assets: [],
        history: [],
        createdAt: nowIso,
        updatedAt: nowIso
    };
}

/**
 * Manages persistent project-scoped context for multi-turn Gemini 3D model and world synthesis.
 * Never stores API keys or credentials.
 */
export class ProjectContextManager {
    private readonly storePath: string;
    private readonly assetsDir: string;

    private readonly prepareAssetsDir?: () => void;
    private pendingStore: ProjectsStoreFile | null = null;

    /** With prepareAssetsDir, the store stays in memory until the first real write. */
    constructor(assetsDir: string, prepareAssetsDir?: () => void) {
        this.prepareAssetsDir = prepareAssetsDir;
        this.assetsDir = path.resolve(assetsDir);
        this.storePath = path.join(this.assetsDir, PROJECTS_STORE_FILENAME);
    }

    private ensureAssetsDir(): void {
        if (this.prepareAssetsDir) {
            this.prepareAssetsDir();
            return;
        }
        if (!fs.existsSync(this.assetsDir)) {
            fs.mkdirSync(this.assetsDir, { recursive: true });
        }
    }

    private loadStore(): ProjectsStoreFile {
        if (!this.prepareAssetsDir) this.ensureAssetsDir();
        if (fs.existsSync(this.storePath)) {
            try {
                const raw = fs.readFileSync(this.storePath, 'utf8');
                const parsed = JSON.parse(raw) as Partial<ProjectsStoreFile>;
                if (Array.isArray(parsed.projects) && parsed.projects.length > 0) {
                    const activeProjectId = typeof parsed.activeProjectId === 'string' &&
                        parsed.projects.some((p) => p.id === parsed.activeProjectId)
                        ? parsed.activeProjectId
                        : parsed.projects[0].id;
                    return {
                        version: 1,
                        activeProjectId,
                        projects: parsed.projects
                    };
                }
            } catch {
                // Recover cleanly if file is malformed
            }
        }

        if (this.pendingStore) return this.pendingStore;
        const now = new Date().toISOString();
        const defaultProject = makeDefaultProject(now);
        const initial: ProjectsStoreFile = {
            version: 1,
            activeProjectId: defaultProject.id,
            projects: [defaultProject]
        };
        if (this.prepareAssetsDir) {
            this.pendingStore = initial;
        } else {
            this.saveStore(initial);
        }
        return initial;
    }

    private saveStore(store: ProjectsStoreFile): void {
        this.ensureAssetsDir();
        this.pendingStore = null;
        const tmpPath = `${this.storePath}.${process.pid}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
        fs.renameSync(tmpPath, this.storePath);
    }

    public toSummary(project: ProjectContextRecord): ProjectSummary {
        return {
            id: project.id,
            name: project.name,
            mode: project.mode,
            stylePreset: project.stylePreset,
            description: project.description,
            turnCount: project.history.length,
            assetCount: project.assets.length,
            hasActiveScript: project.activeScript.trim().length > 0,
            updatedAt: project.updatedAt
        };
    }

    public listProjects(): { activeProjectId: string; projects: ProjectSummary[] } {
        const store = this.loadStore();
        return {
            activeProjectId: store.activeProjectId,
            projects: store.projects
                .slice()
                .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
                .map((p) => this.toSummary(p))
        };
    }

    public getProject(projectId?: string): ProjectContextRecord {
        const store = this.loadStore();
        if (projectId) {
            const safeId = sanitizeProjectId(projectId);
            const found = store.projects.find((p) => p.id === safeId);
            if (found) return found;
        }
        const active = store.projects.find((p) => p.id === store.activeProjectId);
        return active || store.projects[0];
    }

    public createProject(input: {
        name: string;
        mode?: GenerationTargetType;
        stylePreset?: string;
        description?: string;
    }): ProjectContextRecord {
        const store = this.loadStore();
        const now = new Date().toISOString();
        const cleanName = (input.name || '').trim().slice(0, 80) || 'Untitled 3D Project';
        const slug = cleanName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 28) || 'project';
        const suffix = crypto.randomBytes(3).toString('hex');
        const id = `${slug}-${suffix}`;

        const record: ProjectContextRecord = {
            id,
            name: cleanName,
            mode: input.mode === 'world' ? 'world' : 'model',
            stylePreset: (input.stylePreset || 'realistic-pbr').trim().slice(0, 40),
            description: (input.description || '').trim().slice(0, 400),
            activeScript: '',
            sceneSummary: '',
            assets: [],
            history: [],
            createdAt: now,
            updatedAt: now
        };

        store.projects.push(record);
        store.activeProjectId = record.id;
        this.saveStore(store);
        return record;
    }

    public setActiveProject(projectId: string): ProjectContextRecord | null {
        const store = this.loadStore();
        const safeId = sanitizeProjectId(projectId);
        const found = store.projects.find((p) => p.id === safeId);
        if (!found) return null;
        store.activeProjectId = found.id;
        this.saveStore(store);
        return found;
    }

    public recordGenerationTurn(params: {
        projectId?: string;
        action: 'generate' | 'refine';
        generationType: GenerationTargetType;
        prompt: string;
        generatedCode: string;
        stylePreset?: string;
        sceneSummary?: string;
        assetFileName?: string;
    }): ProjectContextRecord {
        const store = this.loadStore();
        const safeId = params.projectId ? sanitizeProjectId(params.projectId) : store.activeProjectId;
        let project = store.projects.find((p) => p.id === safeId);
        if (!project) {
            project = store.projects.find((p) => p.id === store.activeProjectId) || store.projects[0];
        }

        const now = new Date().toISOString();
        const clippedCode = params.generatedCode.slice(0, MAX_SCRIPT_CHARS);
        const snippet = clippedCode.slice(0, MAX_SNIPPET_CHARS);

        const userTurn: ProjectTurn = {
            role: 'user',
            action: params.action,
            generationType: params.generationType,
            prompt: params.prompt.trim().slice(0, 2000),
            summary: `${params.action === 'refine' ? 'Refine' : 'Generate'} (${params.generationType}): ${params.prompt.trim().slice(0, 140)}`,
            timestamp: now
        };

        const modelTurn: ProjectTurn = {
            role: 'model',
            action: params.action,
            generationType: params.generationType,
            prompt: params.prompt.trim().slice(0, 200),
            summary: `Produced ${params.generationType} procedural script (${clippedCode.length} chars).`,
            codeSnippet: snippet,
            timestamp: now
        };

        project.mode = params.generationType;
        if (params.stylePreset && params.stylePreset.trim()) {
            project.stylePreset = params.stylePreset.trim().slice(0, 40);
        }
        project.activeScript = clippedCode;
        if (params.sceneSummary && params.sceneSummary.trim()) {
            project.sceneSummary = params.sceneSummary.trim().slice(0, 1500);
        }
        if (params.assetFileName && !project.assets.includes(params.assetFileName)) {
            project.assets.push(params.assetFileName);
        }

        project.history.push(userTurn, modelTurn);
        if (project.history.length > MAX_HISTORY_TURNS) {
            project.history = project.history.slice(-MAX_HISTORY_TURNS);
        }
        project.updatedAt = now;
        store.activeProjectId = project.id;

        this.saveStore(store);
        return project;
    }

    public attachAsset(projectId: string | undefined, fileName: string): ProjectContextRecord {
        const store = this.loadStore();
        const safeId = projectId ? sanitizeProjectId(projectId) : store.activeProjectId;
        const project = store.projects.find((p) => p.id === safeId)
            || store.projects.find((p) => p.id === store.activeProjectId)
            || store.projects[0];

        if (fileName && !project.assets.includes(fileName)) {
            project.assets.push(fileName);
            project.updatedAt = new Date().toISOString();
            this.saveStore(store);
        }
        return project;
    }

    public resetProjectContext(projectId: string): ProjectContextRecord | null {
        const store = this.loadStore();
        const safeId = sanitizeProjectId(projectId);
        const project = store.projects.find((p) => p.id === safeId);
        if (!project) return null;

        project.history = [];
        project.activeScript = '';
        project.sceneSummary = '';
        project.updatedAt = new Date().toISOString();
        this.saveStore(store);
        return project;
    }

    public deleteProject(projectId: string): boolean {
        const store = this.loadStore();
        const safeId = sanitizeProjectId(projectId);
        if (safeId === 'default-studio' || store.projects.length <= 1) {
            return false;
        }
        const before = store.projects.length;
        store.projects = store.projects.filter((p) => p.id !== safeId);
        if (store.projects.length === before) return false;
        if (store.activeProjectId === safeId) {
            store.activeProjectId = store.projects[0].id;
        }
        this.saveStore(store);
        return true;
    }
}
