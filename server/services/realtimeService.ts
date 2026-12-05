import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';

interface BroadcastEvent {
  type:
    | 'leaderboard:updated'
    | 'contest:enrolled'
    | 'payment:updated'
    | 'analytics:updated'
    | 'lobby:updated'
    | 'lobby:started'
    | 'connected';
  payload: unknown;
  timestamp: string;
}

class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<WebSocket>();

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (ws) => {
      this.clients.add(ws);
      const welcome: BroadcastEvent = {
        type: 'connected',
        payload: { activeConnections: this.clients.size },
        timestamp: new Date().toISOString(),
      };
      ws.send(JSON.stringify(welcome));

      ws.on('close', () => {
        this.clients.delete(ws);
      });
      ws.on('error', () => {
        this.clients.delete(ws);
      });
    });
  }

  getActiveCount(): number {
    return this.clients.size;
  }

  broadcast(type: BroadcastEvent['type'], payload: unknown): void {
    if (!this.wss) return;
    const message = JSON.stringify({
      type,
      payload,
      timestamp: new Date().toISOString(),
    });
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();
