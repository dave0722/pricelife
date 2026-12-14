// minimal canvas/document stub so world builders that paint sign textures run under bun (geometry only)
const ctx = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' || k === 'createImageData' ? (w = 1, h = 1) => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h }) : typeof k === 'string' ? () => {} : undefined), set: () => true });
(globalThis as any).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx }) };
