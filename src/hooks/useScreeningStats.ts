import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

export function useScreeningStats<T>(eventId: number, studentClass: string,
  section: string, gender: string, enabled = true) {
  const [stats, setStats] = useState<T | null>(null);
  const [statsLoading, setLoading] = useState(false);
  const [statsError, setError] = useState(false);
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    if (!enabled) return;
    const params = new URLSearchParams();
    if (studentClass) params.set('student_class', studentClass);
    if (section) params.set('section', section);
    if (gender) params.set('gender', gender);
    setStats(null);
    setError(false);
    let controller: AbortController | undefined;
    let pending = false;
    let disposed = false;
    const load = async () => {
      if (disposed) return;
      if (controller) {
        pending = true;
        return;
      }
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 15000);
      setLoading(true);
      try {
        const response = await fetch(`/api/events/${eventId}/stats?${params}`,
          { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Statistics unavailable');
        const data = await response.json();
        if (!Array.isArray(data?.records) || !Array.isArray(data?.staff)) throw new Error('Invalid statistics');
        if (!disposed) {
          setStats(data);
          setError(false);
        }
      } catch {
        if (!disposed) setError(true);
      } finally {
        clearTimeout(timeout);
        controller = undefined;
        if (!disposed) {
          setLoading(false);
          if (pending) {
            pending = false;
            void load();
          }
        }
      }
    };
    refresh.current = load;
    void load();
    const socket = io(window.location.origin);
    const changed = (data?: { event_id?: number | string }) => {
      if (!data?.event_id || Number(data.event_id) === eventId) void load();
    };
    for (const event of ['exam_saved', 'student_created', 'students_bulk_created']) {
      socket.on(event, changed);
    }
    socket.on('connect', load);
    window.addEventListener('focus', load);
    const timer = setInterval(() => {
      if (!socket.connected && !document.hidden) void load();
    }, 30000);
    return () => {
      disposed = true;
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener('focus', load);
      socket.disconnect();
    };
  }, [eventId, studentClass, section, gender, enabled]);

  return { stats, statsLoading, statsError, fetchStats: () => refresh.current() };
}
