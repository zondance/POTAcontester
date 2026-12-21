import type { AdifMode } from '../types/models';

export type RigBridgeType = 'MANUAL' | 'SIMULATOR' | 'WEBSOCKET' | 'SERIAL';

export interface RigStateUpdate {
  freqKhz: number;
  mode: AdifMode;
}

export interface RigBridgeCallbacks {
  onUpdate: (update: RigStateUpdate) => void;
  onStatusChange: (connected: boolean, message: string) => void;
}

export interface RigBridgeAdapter {
  readonly type: RigBridgeType;
  connect(callbacks: RigBridgeCallbacks, endpoint?: string): void;
  disconnect(): void;
}

const SIM_SPOTS: RigStateUpdate[] = [
  { freqKhz: 14255.0, mode: 'SSB' },
  { freqKhz: 14044.5, mode: 'CW' },
  { freqKhz: 7248.0, mode: 'SSB' },
  { freqKhz: 7042.0, mode: 'CW' },
  { freqKhz: 21325.0, mode: 'SSB' },
];

export class RigBridgeController {
  private ws: WebSocket | null = null;
  private simTimer: ReturnType<typeof setInterval> | null = null;
  private simIdx = 0;
  private activeType: RigBridgeType = 'MANUAL';

  getType(): RigBridgeType {
    return this.activeType;
  }

  connect(type: RigBridgeType, callbacks: RigBridgeCallbacks, wsUrl = 'ws://localhost:4533'): void {
    this.disconnect();
    this.activeType = type;

    if (type === 'MANUAL') {
      callbacks.onStatusChange(false, 'Manual VFO');
      return;
    }

    if (type === 'SIMULATOR') {
      callbacks.onStatusChange(true, 'CAT Simulator Active');
      this.simIdx = 0;
      callbacks.onUpdate(SIM_SPOTS[0]);
      this.simTimer = setInterval(() => {
        this.simIdx = (this.simIdx + 1) % SIM_SPOTS.length;
        callbacks.onUpdate(SIM_SPOTS[this.simIdx]);
      }, 15000);
      return;
    }

    if (type === 'WEBSOCKET') {
      try {
        const ws = new WebSocket(wsUrl);
        this.ws = ws;
        callbacks.onStatusChange(false, `Connecting ${wsUrl}...`);
        ws.onopen = () => {
          callbacks.onStatusChange(true, `Hamlib WS (${wsUrl})`);
        };
        ws.onmessage = (evt) => {
          try {
            const payload = JSON.parse(String(evt.data)) as { freqKhz?: number; freqHz?: number; mode?: string };
            const freqKhz =
              typeof payload.freqKhz === 'number'
                ? payload.freqKhz
                : typeof payload.freqHz === 'number'
                  ? payload.freqHz / 1000
                  : null;
            if (freqKhz !== null) {
              const rawMode = (payload.mode ?? 'SSB').toUpperCase();
              const mode: AdifMode =
                rawMode === 'CW' || rawMode === 'CWR'
                  ? 'CW'
                  : rawMode === 'FM'
                    ? 'FM'
                    : rawMode === 'RTTY'
                      ? 'RTTY'
                      : rawMode === 'FT8'
                        ? 'FT8'
                        : 'SSB';
              callbacks.onUpdate({ freqKhz: Math.round(freqKhz * 10) / 10, mode });
            }
          } catch {
            // ignore non-JSON rig frames
          }
        };
        ws.onerror = () => {
          callbacks.onStatusChange(false, 'WS Bridge Unreachable');
        };
        ws.onclose = () => {
          if (this.activeType === 'WEBSOCKET') {
            callbacks.onStatusChange(false, 'WS Disconnected');
          }
        };
      } catch {
        callbacks.onStatusChange(false, 'WS Bridge Error');
      }
      return;
    }

    if (type === 'SERIAL') {
      const hasSerial = typeof navigator !== 'undefined' && 'serial' in navigator;
      if (!hasSerial) {
        callbacks.onStatusChange(false, 'Web Serial Unsupported');
      } else {
        callbacks.onStatusChange(false, 'Web Serial Stub Ready (CAT CI-V/Kenwood)');
      }
    }
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
    this.activeType = 'MANUAL';
  }
}

export const rigBridge = new RigBridgeController();
