/**
 * Arènes Slither Bar du bar : topic realtime 'slitherbar:lobby' (signal de
 * relecture) + poll de secours 4 s + relecture au retour de veille. Même
 * modèle que les lobbys de Bar Invaders et Flappy Bar.
 */

import { useCallback, useEffect, useState } from 'react';
import { useRealtimeTopic } from '../../../hooks/useRealtimeTopic';
import { slitherApi } from '../lib/slitherApi';
import type { SlitherLobbyItem } from '../lib/slitherTypes';

const POLL_MS = 4_000;

export function useSlitherLobby() {
  const [items, setItems] = useState<SlitherLobbyItem[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      setItems(await slitherApi.lobby());
    } catch {
      // réseau : on garde la dernière liste connue, le poll réessaiera
    } finally {
      setLoading(false);
    }
  }, []);

  useRealtimeTopic('slitherbar:lobby', () => void reload());

  useEffect(() => {
    void reload();
    const interval = setInterval(() => void reload(), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [reload]);

  return { items, loading, reload };
}
