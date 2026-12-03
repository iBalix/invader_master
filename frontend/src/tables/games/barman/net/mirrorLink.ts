/**
 * Connexion au pont /ws/barman (backend/src/websocket/barman-bridge.ts), avec
 * reconnexion automatique : un hoquet du wifi du bar ne doit pas laisser le
 * slave figé. Le backend n'accepte la connexion que pendant une partie de
 * Bar-Man lancée par ordre sur la table. Un refus (4403) est quand même
 * réessayé : le slave peut se connecter une fraction de seconde avant que le
 * master ait réclamé l'ordre. La boucle s'arrête quand la page se démonte.
 */

import { BACKEND_URL } from '../../../lib/tablesApi';

export type MirrorRole = 'master' | 'slave';

const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 5000;
/** codes de fermeture du pont après lesquels on ne se reconnecte pas */
const FINAL_CODES = new Set([4400]);

export function mirrorWsUrl(tableId: string, role: MirrorRole, orderId: string): string {
  const base = BACKEND_URL.replace(/\/$/, '').replace(/^http/i, 'ws');
  const params = new URLSearchParams({ table: tableId, role, order: orderId });
  return `${base}/ws/barman?${params.toString()}`;
}

export class MirrorLink {
  private ws: WebSocket | null = null;
  private retry = RETRY_MIN_MS;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(
    private readonly url: string,
    private readonly onMessage: (data: unknown) => void,
  ) {
    this.connect();
  }

  get open(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  send(data: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(data));
  }

  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
  }

  private connect(): void {
    if (this.closed) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.schedule();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retry = RETRY_MIN_MS;
    };
    ws.onmessage = (e) => {
      try {
        this.onMessage(JSON.parse(String(e.data)));
      } catch {
        /* message illisible : ignoré */
      }
    };
    ws.onclose = (e) => {
      if (this.ws === ws) this.ws = null;
      // paramètres refusés : inutile d'insister
      if (FINAL_CODES.has(e.code)) return;
      this.schedule();
    };
  }

  private schedule(): void {
    if (this.closed || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect();
    }, this.retry);
    this.retry = Math.min(RETRY_MAX_MS, this.retry * 2);
  }
}
