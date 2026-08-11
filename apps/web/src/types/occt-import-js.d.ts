// Minimal types for occt-import-js (ships no declarations). Emscripten/WASM
// OpenCASCADE importer: a default-exported factory returning the module.
declare module 'occt-import-js' {
  interface OcctMesh {
    attributes?: {
      position?: { array: number[] };
      normal?: { array: number[] };
    };
    index?: { array: number[] };
  }
  interface OcctResult {
    success: boolean;
    meshes?: OcctMesh[];
  }
  interface OcctModule {
    ReadStepFile(content: Uint8Array, params: unknown): OcctResult;
    ReadIgesFile(content: Uint8Array, params: unknown): OcctResult;
    ReadBrepFile(content: Uint8Array, params: unknown): OcctResult;
  }
  type OcctFactory = (opts?: { wasmBinary?: Uint8Array }) => Promise<OcctModule>;
  const factory: OcctFactory;
  export default factory;
}
