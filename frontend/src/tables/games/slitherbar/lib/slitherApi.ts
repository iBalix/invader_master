/**
 * Client REST de Slither Bar (routes /public/slitherbar, X-Hostname
 * automatique via publicApi). La partie elle-même passe par le WebSocket
 * (cf. engine/net.ts) : le REST ne porte que l'arène (création, join,
 * départ, invitation) et le classement du bar.
 */

import { publicApi, BACKEND_URL } from '../../../lib/tablesApi';
import type {
  BarRecordItem,
  CreateSlitherInput,
  SlitherAction,
  SlitherCreateResponse,
  SlitherJoinResponse,
  SlitherLobbyItem,
  SlitherStateResponse,
} from './slitherTypes';

export const slitherApi = {
  async lobby(): Promise<SlitherLobbyItem[]> {
    const { data } = await publicApi.get('/slitherbar/sessions');
    const list = data?.items ?? data;
    return Array.isArray(list) ? (list as SlitherLobbyItem[]) : [];
  },

  async create(input: CreateSlitherInput): Promise<SlitherCreateResponse> {
    const { data } = await publicApi.post('/slitherbar/sessions', input);
    return data.data as SlitherCreateResponse;
  },

  async state(idOrCode: string, playerToken?: string | null): Promise<SlitherStateResponse> {
    const { data } = await publicApi.get(`/slitherbar/${idOrCode}/state`, {
      params: playerToken ? { playerToken } : undefined,
    });
    return data.data as SlitherStateResponse;
  },

  async join(
    idOrCode: string,
    body: { pseudo?: string; skin?: number; playerToken?: string },
  ): Promise<SlitherJoinResponse> {
    const { data } = await publicApi.post(`/slitherbar/${idOrCode}/join`, body);
    return data.data as SlitherJoinResponse;
  },

  async action(idOrCode: string, body: { playerToken: string; action: SlitherAction }): Promise<SlitherStateResponse> {
    const { data } = await publicApi.post(`/slitherbar/${idOrCode}/action`, body);
    return data.data as SlitherStateResponse;
  },

  async records(limit = 10): Promise<BarRecordItem[]> {
    const { data } = await publicApi.get('/slitherbar/records', { params: { limit } });
    const list = data?.items ?? data;
    return Array.isArray(list) ? (list as BarRecordItem[]) : [];
  },
};

/** extrait la clé d'erreur i18n d'une erreur axios (fallback réseau) */
export function slitherErrorKey(err: unknown): string {
  const maybe = err as { response?: { data?: { message?: string } } };
  const message = maybe.response?.data?.message;
  if (typeof message === 'string' && message.startsWith('error_')) return message;
  return 'error_network';
}

/**
 * URL du WebSocket de l'arène, dérivée de l'URL du backend (http -> ws).
 * Le jeton n'est envoyé qu'en query string de l'upgrade (jamais loggé côté serveur).
 */
export function slitherWsUrl(sessionId: string, playerToken?: string | null): string {
  const base = BACKEND_URL.replace(/\/$/, '').replace(/^http/i, 'ws');
  const params = new URLSearchParams({ session: sessionId });
  if (playerToken) params.set('token', playerToken);
  return `${base}/ws/slitherbar?${params.toString()}`;
}
