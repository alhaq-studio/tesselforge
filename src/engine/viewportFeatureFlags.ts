/**
 * Shared viewport feature flags.
 *
 * These defaults stay off so the canonical viewport keeps OrbitControls-only
 * behavior until a host later maps user-facing settings onto this object.
 * Plugin, IDE, desktop, and web callers of getViewportHtml() currently receive
 * the default-off HTML unless they pass an explicit features override.
 */

export interface ViewportFeatureFlags {
    /**
     * Enables gizmos, TransformControls, physics playback, and undo/redo
     * in the shared viewport HTML.
     */
    studioAuthoringTools: boolean;
}

/** Stable settings key for a later user-facing toggle. Hosts do not read this yet. */
export const STUDIO_AUTHORING_TOOLS_SETTING_KEY = 'studioAuthoringTools';

export const DEFAULT_VIEWPORT_FEATURE_FLAGS: ViewportFeatureFlags = {
    studioAuthoringTools: false
};

function readBooleanFlag(value: unknown, fallback: boolean): boolean {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === 1 || value === '1') return true;
    if (value === 'false' || value === 0 || value === '0') return false;
    return fallback;
}

/**
 * Resolve viewport feature flags from an optional settings-like object.
 * Unknown or missing values keep the default-off behavior.
 */
export function resolveViewportFeatureFlags(
    settings?: Partial<ViewportFeatureFlags> | Record<string, unknown> | null
): ViewportFeatureFlags {
    const source = settings && typeof settings === 'object' ? settings : {};
    return {
        studioAuthoringTools: readBooleanFlag(
            (source as Record<string, unknown>)[STUDIO_AUTHORING_TOOLS_SETTING_KEY],
            DEFAULT_VIEWPORT_FEATURE_FLAGS.studioAuthoringTools
        )
    };
}
