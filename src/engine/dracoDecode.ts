/**
 * Decodes KHR_draco_mesh_compression payloads for the Node-side glTF reader.
 */

export interface DecodedDracoMesh {
    positions: Float32Array;
    numComponents: number;
    indices: Uint32Array;
}

export type DracoMeshDecoder = (data: Uint8Array, positionAttributeId: number) => DecodedDracoMesh;

// draco3d does not ship TypeScript declarations.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DracoModule = any;

let decoderPromise: Promise<DracoMeshDecoder> | null = null;

function decodeMesh(draco: DracoModule, data: Uint8Array, positionAttributeId: number): DecodedDracoMesh {
    const decoder = new draco.Decoder();
    const buffer = new draco.DecoderBuffer();
    const mesh = new draco.Mesh();
    try {
        buffer.Init(new Int8Array(data.buffer, data.byteOffset, data.byteLength), data.byteLength);
        if (decoder.GetEncodedGeometryType(buffer) !== draco.TRIANGULAR_MESH) {
            throw new Error('Invalid Draco geometry: payload is not a triangle mesh.');
        }
        const status = decoder.DecodeBufferToMesh(buffer, mesh);
        if (!status.ok() || mesh.ptr === 0) {
            throw new Error(`Draco decoding failed: ${status.error_msg()}`);
        }

        const attribute = decoder.GetAttributeByUniqueId(mesh, positionAttributeId);
        if (!attribute || attribute.ptr === 0) {
            throw new Error('Invalid Draco geometry: POSITION attribute is missing.');
        }
        const numComponents: number = attribute.num_components();
        const numValues: number = mesh.num_points() * numComponents;
        const posBytes = numValues * Float32Array.BYTES_PER_ELEMENT;
        const posPtr = draco._malloc(posBytes);
        let positions: Float32Array;
        try {
            decoder.GetAttributeDataArrayForAllPoints(mesh, attribute, draco.DT_FLOAT32, posBytes, posPtr);
            positions = new Float32Array(draco.HEAPF32.buffer, posPtr, numValues).slice();
        } finally {
            draco._free(posPtr);
        }

        const numIndices: number = mesh.num_faces() * 3;
        const idxBytes = numIndices * Uint32Array.BYTES_PER_ELEMENT;
        const idxPtr = draco._malloc(idxBytes);
        let indices: Uint32Array;
        try {
            decoder.GetTrianglesUInt32Array(mesh, idxBytes, idxPtr);
            indices = new Uint32Array(draco.HEAPU32.buffer, idxPtr, numIndices).slice();
        } finally {
            draco._free(idxPtr);
        }
        return { positions, numComponents, indices };
    } finally {
        draco.destroy(mesh);
        draco.destroy(buffer);
        draco.destroy(decoder);
    }
}

export function getDracoMeshDecoder(): Promise<DracoMeshDecoder> {
    if (!decoderPromise) {
        decoderPromise = (async () => {
            try {
                // @ts-expect-error draco3d does not ship TypeScript declarations
                const draco3d = await import('draco3d');
                const createDecoder = draco3d.createDecoderModule || draco3d.default?.createDecoderModule;
                const draco: DracoModule = await createDecoder();
                return (data: Uint8Array, positionAttributeId: number) => decodeMesh(draco, data, positionAttributeId);
            } catch (err) {
                decoderPromise = null;
                const msg = err instanceof Error ? err.message : String(err);
                throw new Error(`Cannot read Draco-compressed glTF: decoder unavailable (${msg}).`);
            }
        })();
    }
    return decoderPromise;
}
