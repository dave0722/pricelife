/**
 * Shared 3D asset loaders for PriceLife Open World & future realism phases:
 * - KTX2Loader (Basis Universal GPU-compressed textures) served locally from /libs/basis/
 * - DRACOLoader (Draco-compressed GLB geometry) served locally from /libs/draco/
 * - MeshoptDecoder (EXT_meshopt_compression GLB geometry/animation)
 * Zero external CDN dependencies.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface ConfiguredLoaders {
  gltf: GLTFLoader;
  ktx2: KTX2Loader;
  draco: DRACOLoader;
  dispose(): void;
}

function normalizePath(p: string): string {
  const clean = p.replace(/\?v=.*$/, '');
  return clean.endsWith('/') ? clean : clean + '/';
}

/**
 * Create a GLTFLoader wired with local KTX2/Basis, Draco, and Meshopt decoders.
 * Callers must call dispose() when the WebGLRenderer is torn down.
 */
export function createConfiguredLoaders(
  renderer: THREE.WebGLRenderer,
  opts?: { basisPath?: string; dracoPath?: string },
): ConfiguredLoaders {
  const basisPath = normalizePath(opts?.basisPath ?? '/libs/basis/');
  const dracoPath = normalizePath(opts?.dracoPath ?? '/libs/draco/');

  const ktx2 = new KTX2Loader()
    .setTranscoderPath(basisPath)
    .detectSupport(renderer);

  const draco = new DRACOLoader()
    .setDecoderPath(dracoPath);

  const gltf = new GLTFLoader()
    .setKTX2Loader(ktx2)
    .setDRACOLoader(draco)
    .setMeshoptDecoder(MeshoptDecoder);

  return {
    gltf,
    ktx2,
    draco,
    dispose() {
      try { ktx2.dispose(); } catch { /* ignore */ }
      try { draco.dispose(); } catch { /* ignore */ }
    },
  };
}

/**
 * Load a KTX2 texture when available, falling back to a standard image URL (.webp/.jpg/.png)
 * if the .ktx2 variant fails or is not yet generated.
 */
export async function loadPbrTexture(
  url: string,
  ktx2: KTX2Loader | null,
  fallbackUrl?: string,
  opts?: { srgb?: boolean; repeat?: [number, number]; anisotropy?: number },
): Promise<THREE.Texture> {
  const applyOpts = (tex: THREE.Texture): THREE.Texture => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (opts?.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
    if (opts?.srgb) tex.colorSpace = THREE.SRGBColorSpace;
    if (opts?.anisotropy) tex.anisotropy = opts.anisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  if (ktx2 && url.endsWith('.ktx2')) {
    try {
      const tex = await ktx2.loadAsync(url);
      return applyOpts(tex);
    } catch {
      if (!fallbackUrl) throw new Error(`KTX2 texture load failed: ${url}`);
    }
  }

  const loader = new THREE.TextureLoader();
  const tex = await loader.loadAsync(fallbackUrl ?? url);
  return applyOpts(tex);
}
