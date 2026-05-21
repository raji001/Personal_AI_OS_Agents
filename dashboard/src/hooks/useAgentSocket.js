import { useEffect, useRef, useState, useCallback } from 'react';

const WS_URL = `ws://${window.location.hostname}:3001`;

export function useAgentSocket() {
  const ws = useRef(null);
  const [connected, setConnected] = useState(false);
  const [events, setEvents] = useState([]);

  const addEvent = useCallback((event) => {
    setEvents(prev => [...prev.slice(-499), { ...event, ts: Date.now() }]);
  }, []);

  useEffect(() => {
    function connect() {
      const socket = new WebSocket(WS_URL);
      ws.current = socket;

      socket.onopen = () => setConnected(true);
      socket.onclose = () => {
        setConnected(false);
        setTimeout(connect, 3000); // auto-reconnect
      };
      socket.onerror = () => socket.close();
      socket.onmessage = (e) => {
        try { addEvent(JSON.parse(e.data)); } catch { /* ignore malformed */ }
      };
    }
    connect();
    return () => ws.current?.close();
  }, [addEvent]);

  return { connected, events };
}
