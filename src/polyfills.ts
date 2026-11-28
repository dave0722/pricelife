// Must be imported before anything else (see index.ts).
// Some libraries assume Node's `process` helpers; Hermes/React Native only provide a minimal `process`.
const p: any = (globalThis as any).process ?? ((globalThis as any).process = { env: {} });
if (typeof p.emitWarning !== 'function') p.emitWarning = () => {};
export {};
