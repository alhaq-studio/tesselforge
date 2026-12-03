
/**
 * TesselForge Web App Standalone Polyfill
 * Mocks the VS Code API so the viewport operates purely in the browser.
 */
window.acquireVsCodeApi = function() {
    console.log('[TesselForge Web] Mapped VS Code API to Standalone Browser Context');
    
    // Check if user set an API key in localStorage
    let geminiApiKey = localStorage.getItem('tesselforge_gemini_api_key') || '';
    
    return {
        postMessage: function(message) {
            console.log('[Webview -> Host (Mocked)]', message);
            
            if (message.type === 'requestGeneration') {
                if (!geminiApiKey) {
                    const key = prompt('TesselForge Web App\n\nEnter your Gemini API Key to generate procedural 3D models:\n(Key is stored locally in your browser)');
                    if (key) {
                        geminiApiKey = key.trim();
                        localStorage.setItem('tesselforge_gemini_api_key', geminiApiKey);
                    } else {
                        window.postMessage({ type: 'generationError', error: 'Gemini API Key is required for standalone generation.' }, '*');
                        return;
                    }
                }
                
                // We mock the generation by just showing a prompt, but a true standalone webapp 
                // would hit the Gemini REST API here.
                window.postMessage({ type: 'generationError', error: 'Web App Standalone API generation requires a backend proxy to prevent CORS issues. Please use the VS Code Extension for full AI generation, or host this with a serverless function.' }, '*');
            }
            
            if (message.type === 'requestOptimize') {
                window.postMessage({ type: 'optimizationError', error: 'Draco & WebP optimization requires native Node.js binaries available in the VS Code Extension.' }, '*');
            }
            
            if (message.type === 'saveCodeAsset' || message.type === 'saveGlbAsset') {
                // Mock saving by just downloading it locally in the browser
                if (message.format === 'glb' && message.buffer) {
                    const blob = new Blob([new Uint8Array(message.buffer)], { type: 'model/gltf-binary' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'export.glb';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                } else if (message.format === 'js' && message.code) {
                    const blob = new Blob([message.code], { type: 'application/javascript' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'model.js';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                }
                window.postMessage({ type: 'assetSaved' }, '*');
            }
        },
        setState: function(state) {
            localStorage.setItem('tesselforge_state', JSON.stringify(state));
        },
        getState: function() {
            try {
                return JSON.parse(localStorage.getItem('tesselforge_state'));
            } catch (e) {
                return undefined;
            }
        }
    };
};

// Dispatch messages that would normally come from the host
window.addEventListener('DOMContentLoaded', () => {
    // Hide drawer toggle if in standalone since we don't have the workspace explorer
    // but the drawer still works for local primitives!
});
