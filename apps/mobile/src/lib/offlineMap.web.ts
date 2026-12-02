export const worldStyle = {};
export const raiseCache = () => undefined;
export const offlineState = async (): Promise<'none' | 'ready'> => 'none';
export const downloadWorld = async (_onProgress: (percent: number) => void): Promise<void> => {};
export const removeWorld = async (): Promise<void> => {};
