declare module 'mind-ar/dist/mindar-image.prod.js' {
  type Update = { type: 'processDone' } | { type: 'updateMatrix'; targetIndex: number; worldMatrix: number[] | null };
  export class Controller {
    constructor(options: { inputWidth: number; inputHeight: number; warmupTolerance?: number; missTolerance?: number; onUpdate: (update: Update) => void });
    addImageTargetsFromBuffer(data: ArrayBuffer): { dimensions: [number, number][] };
    getProjectionMatrix(): number[];
    dummyRun(input: HTMLVideoElement): void;
    processVideo(input: HTMLVideoElement): void;
    stopProcessVideo(): void;
    dispose(): void;
  }
}
