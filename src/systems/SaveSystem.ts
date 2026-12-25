import type { WorldSnapshot } from '../world/DioramaScene';
import type { TrainStyle } from '../world/TrainSystem';
import type { TimePreset } from './Atmosphere';
import type { AudioChannelState } from './AudioSystem';

export interface SavePayload {
  version: 1;
  snapshot: WorldSnapshot;
  unlockedPostcards: string[];
  timePreset: TimePreset;
  rainEnabled?: boolean;
  snowEnabled?: boolean;
  trainSpeedMult?: number;
  muted?: boolean;
  audioChannels?: AudioChannelState;
  trainStyle?: TrainStyle;
  carsEnabled?: boolean;
  darkMode?: boolean;
}

const STORAGE_KEY = 'tiny-transit-and-tea-save-v1';

export class SaveSystem {
  public save(payload: SavePayload): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors silently
    }
  }

  public load(): SavePayload | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SavePayload>;
      if (parsed.version !== 1 || !parsed.snapshot) return null;
      return parsed as SavePayload;
    } catch {
      return null;
    }
  }

  public clear(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  public exportFile(payload: SavePayload): void {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tiny-transit-diorama.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  public async importFile(file: File): Promise<SavePayload> {
    const text = await file.text();
    const parsed = JSON.parse(text) as Partial<SavePayload>;
    if (parsed.version !== 1 || !parsed.snapshot) {
      throw new Error('Arquivo de maquete inválido.');
    }
    return parsed as SavePayload;
  }
}
