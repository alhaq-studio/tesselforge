
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { PLYExporter } from 'three/examples/jsm/exporters/PLYExporter.js';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import URDFLoader from 'urdf-loader';

const fullThree = Object.assign({}, THREE, {
  OrbitControls,
  TransformControls,
  BufferGeometryUtils,
  GLTFLoader,
  DRACOLoader,
  MeshoptDecoder,
  OBJLoader,
  STLLoader,
  PLYLoader,
  URDFLoader,
  GLTFExporter,
  OBJExporter,
  STLExporter,
  PLYExporter,
  USDZExporter,
  RoomEnvironment
});

if (typeof window !== 'undefined') {
  window.THREE = fullThree;
  window.MeshoptDecoder = MeshoptDecoder;
  window.URDFLoader = URDFLoader;
}
if (typeof globalThis !== 'undefined') {
  globalThis.THREE = fullThree;
  globalThis.MeshoptDecoder = MeshoptDecoder;
  globalThis.URDFLoader = URDFLoader;
}
export default fullThree;
