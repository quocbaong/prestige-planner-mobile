/**
 * Real-time Socket.IO Connection Manager for Prestige Planner Mobile
 *
 * Implements authoritative event synchronization between Mobile and Gateway Chat Service:
 * - Real-time incoming message dispatch ('message:new')
 * - Read receipt synchronization ('conversation:read')
 * - Active conversation metadata updates ('conversation:updated')
 * - Presence ping keep-alive ('presence:ping')
 * - Graceful fallback to Smart Polling on disconnect
 */

import { io, Socket } from 'socket.io-client';
import { GATEWAY_BASE_URL } from '../config/gateway';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import { getAccessToken } from './storage/tokenStorage';

type SocketEventHandler = (data: any) => void;

interface PresenceState {
  online: boolean;
  lastSeenAt: string | null;
}

const PRESENCE_PING_INTERVAL_MS = 25000;

class ChatSocketManager {
  private socket: Socket | null = null;
  private currentUserId: string | null = null;
  private listeners: Map<string, Set<SocketEventHandler>> = new Map();
  private presenceMap: Map<string, PresenceState> = new Map();
  private presenceTimer: ReturnType<typeof setInterval> | null = null;
  private subscriberCount = 0;

  private resolveSocketOrigin(): string {
    return GATEWAY_BASE_URL.replace(/\/api\/v1\/?$/, '');
  }

  /**
   * Acquire socket connection for the authenticated user.
   */
  public acquire(userId: string): () => void {
    if (!userId) {
      return () => {};
    }

    this.subscriberCount += 1;

    if (!this.socket || this.currentUserId !== userId) {
      this.initSocket(userId);
    } else if (!this.socket.connected) {
      this.socket.connect();
    }

    return () => {
      this.release();
    };
  }

  private release() {
    this.subscriberCount = Math.max(0, this.subscriberCount - 1);
    if (this.subscriberCount === 0 && this.socket) {
      this.clearPresence();
      this.socket.disconnect();
    }
  }

  private clearPresence() {
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
  }

  private startPresence() {
    this.clearPresence();
    this.presenceTimer = setInterval(() => {
      if (this.socket?.connected) {
        this.socket.emit('presence:ping', {});
      }
    }, PRESENCE_PING_INTERVAL_MS);
  }

  private initSocket(userId: string) {
    if (this.socket) {
      this.clearPresence();
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }

    this.currentUserId = userId;
    const origin = this.resolveSocketOrigin();

    try {
      this.socket = io(origin, {
        path: API_ENDPOINTS.CHAT.SOCKET_PATH,
        transports: ['websocket'],
        autoConnect: false,
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 8000,
        auth: (cb) => {
          getAccessToken()
            .then((token) => cb({ token: token || '' }))
            .catch(() => cb({ token: '' }));
        },
      });

      this.socket.on('connect', () => {
        this.startPresence();
        this.socket?.emit('presence:ping', {});
        this.emitLocal('socket:connected', { connected: true });
      });

      this.socket.on('disconnect', (reason) => {
        this.clearPresence();
        this.emitLocal('socket:disconnected', { reason });
      });

      // Server event hooks
      const serverEvents = [
        'message:new',
        'message:redacted',
        'conversation:read',
        'conversation:updated',
        'typing',
        'user:presence',
        'sync:required',
        'ai:status',
        'ticket:checked-in',
      ];

      for (const ev of serverEvents) {
        this.socket.on(ev, (payload) => {
          if (ev === 'user:presence' && payload?.userId) {
            this.presenceMap.set(String(payload.userId), {
              online: Boolean(payload.online),
              lastSeenAt: payload.lastSeenAt || null,
            });
          }
          this.emitLocal(ev, payload);
        });
      }

      this.socket.connect();
    } catch {
      // In environments where WebSocket is blocked, fallback handles smoothly
    }
  }

  /**
   * Subscribe to socket events.
   */
  public on(event: string, handler: SocketEventHandler): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler);

    return () => {
      this.off(event, handler);
    };
  }

  public off(event: string, handler: SocketEventHandler) {
    const set = this.listeners.get(event);
    if (set) {
      set.delete(handler);
      if (set.size === 0) {
        this.listeners.delete(event);
      }
    }
  }

  private emitLocal(event: string, payload: any) {
    const set = this.listeners.get(event);
    if (set) {
      for (const handler of set) {
        try {
          handler(payload);
        } catch {}
      }
    }
  }

  public isConnected(): boolean {
    return Boolean(this.socket?.connected);
  }

  public getUserPresence(userId: string): PresenceState | undefined {
    return this.presenceMap.get(String(userId));
  }
}

export const chatSocket = new ChatSocketManager();
