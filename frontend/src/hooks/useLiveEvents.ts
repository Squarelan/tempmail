import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

export interface LiveEmailPayload {
  email_id?: string;
  mailbox_id?: string;
  full_address?: string;
  sender?: string;
  subject?: string;
  verification_code?: string;
}

interface UseLiveEventsOptions {
  enabled: boolean;
  onEmail?: (payload: LiveEmailPayload) => void;
  onMailbox?: (payload: Record<string, unknown>) => void;
}

/**
 * 通过一次性 Ticket 建立 SSE 实时事件流，断线自动指数退避重连
 */
export function useLiveEvents({ enabled, onEmail, onMailbox }: UseLiveEventsOptions) {
  const [connected, setConnected] = useState(false);
  const onEmailRef = useRef(onEmail);
  const onMailboxRef = useRef(onMailbox);
  onEmailRef.current = onEmail;
  onMailboxRef.current = onMailbox;

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }

    let cancelled = false;
    let es: EventSource | null = null;
    let retryTimer: number | null = null;
    let retryDelay = 1500;

    const connect = async () => {
      if (cancelled) return;
      try {
        const { ticket } = await api.createLiveTicket();
        if (cancelled) return;

        es = new EventSource(`/api/live?ticket=${encodeURIComponent(ticket)}`);

        es.addEventListener('ready', () => {
          retryDelay = 1500;
          setConnected(true);
        });

        es.addEventListener('email', (ev) => {
          try {
            const parsed = JSON.parse((ev as MessageEvent).data) as { payload?: LiveEmailPayload };
            if (parsed.payload) onEmailRef.current?.(parsed.payload);
          } catch {
            // 忽略畸形事件
          }
        });

        es.addEventListener('mailbox', (ev) => {
          try {
            const parsed = JSON.parse((ev as MessageEvent).data) as { payload?: Record<string, unknown> };
            if (parsed.payload) onMailboxRef.current?.(parsed.payload);
          } catch {
            // 忽略
          }
        });

        es.onerror = () => {
          setConnected(false);
          es?.close();
          es = null;
          if (!cancelled) {
            retryTimer = window.setTimeout(() => {
              retryDelay = Math.min(retryDelay * 2, 20_000);
              void connect();
            }, retryDelay);
          }
        };
      } catch {
        setConnected(false);
        if (!cancelled) {
          retryTimer = window.setTimeout(() => {
            retryDelay = Math.min(retryDelay * 2, 20_000);
            void connect();
          }, retryDelay);
        }
      }
    };

    void connect();

    return () => {
      cancelled = true;
      setConnected(false);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      es?.close();
    };
  }, [enabled]);

  return { connected };
}
