import { Router } from 'express';
import { supabaseAdmin } from '../config/supabase.js';
import { authMiddleware } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';
import {
  isAgentConnected,
  sendCommand,
  getPingStatus,
  getLightStatus,
  supportsLights,
} from '../websocket/agent-bridge.js';
import { areLightsEnabled, sendManualCue, setLightsEnabled } from '../games/lights.js';
import { colonneInterfaceEnvPresente } from '../lib/tableDevicesColumns.js';

export const barRoutes = Router();

barRoutes.use(authMiddleware, requireRole('admin', 'salarie'));

// ── Agent status ────────────────────────────────────────────────────

barRoutes.get('/agent-status', (_req, res) => {
  res.json({ status: 'success', connected: isAgentConnected() });
});

// ── Execute command on local agent ──────────────────────────────────

barRoutes.post('/execute-command', async (req, res) => {
  try {
    const { command, targetName, gameName } = req.body;

    if (!command || !targetName) {
      res.status(400).json({ status: 'error', message: 'command et targetName requis' });
      return;
    }

    const result = await sendCommand(command, { targetName, gameName: gameName ?? '' });
    res.json({ status: 'success', result });
  } catch (err: any) {
    console.error('Execute command error:', err);
    res.status(503).json({ status: 'error', message: err.message ?? 'Erreur agent' });
  }
});

// ── Ping status ────────────────────────────────────────────────────

barRoutes.get('/ping-status', (_req, res) => {
  res.json({ status: 'success', results: getPingStatus() });
});

// ── Environnement qui sert chaque dalle ─────────────────────────────

/** Au-dela, la dalle n'est plus consideree comme affichee (battement : 30 s) */
const INTERFACE_FRESH_MS = 90_000;

/**
 * Pour chaque dalle vue recemment : l'environnement qui la sert ("production",
 * "staging"). Sert a signaler sur le plan les tables basculees sur staging.
 *
 * Une dalle absente de la reponse n'a pas donne signe de vie depuis 90 s :
 * eteinte, ou sur l'ancienne interface PHP, qui n'envoie aucun battement. La
 * fraicheur est jugee ICI, avec l'horloge de la base cote ecriture et celle du
 * serveur cote lecture, pas avec celle du navigateur de l'equipe.
 *
 * `tracked: false` tant que docs/migration-063-table-devices-interface-env.sql
 * n'est pas appliquee : l'interface ne doit alors rien affirmer, ni « staging »
 * ni « inconnue ».
 */
barRoutes.get('/table-interfaces', async (_req, res) => {
  try {
    if (!(await colonneInterfaceEnvPresente())) {
      res.json({ status: 'success', tracked: false, results: {} });
      return;
    }
    const since = new Date(Date.now() - INTERFACE_FRESH_MS).toISOString();
    const { data, error } = await supabaseAdmin
      .from('table_devices')
      .select('hostname, interface_env')
      .gte('last_seen_at', since)
      .not('interface_env', 'is', null);
    if (error) throw error;

    const results: Record<string, string> = {};
    for (const row of data ?? []) results[row.hostname] = row.interface_env;
    res.json({ status: 'success', tracked: true, results });
  } catch (err) {
    console.error('Table interfaces error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

// ── Lumieres Hue (pilotees par l'agent du bar) ──────────────────────

/** Etat consolide pour le badge des consoles GM */
barRoutes.get('/lights/status', (_req, res) => {
  const status = getLightStatus();
  res.json({
    status: 'success',
    data: {
      agentConnected: isAgentConnected(),
      supported: supportsLights(),
      enabled: areLightsEnabled(),
      agent: status,
    },
  });
});

/** Deux flashs visibles : checklist d'avant-soiree */
barRoutes.post('/lights/test', (_req, res) => {
  if (!supportsLights()) {
    res.status(503).json({ status: 'error', message: 'Agent lumiere indisponible' });
    return;
  }
  const sent = sendManualCue('test_ping');
  res.json({ status: 'success', data: { sent } });
});

/** Coupe-circuit : le GM doit pouvoir stopper les lumieres en pleine soiree
 *  sans toucher au jeu. A l'extinction, on repousse la scene de repos. */
barRoutes.post('/lights/enabled', (req, res) => {
  const { enabled } = req.body as { enabled?: boolean };
  if (typeof enabled !== 'boolean') {
    res.status(400).json({ status: 'error', message: 'enabled (booleen) requis' });
    return;
  }
  setLightsEnabled(enabled);
  if (!enabled) sendManualCue('idle');
  res.json({ status: 'success', data: { enabled } });
});

// ── Machine labels ──────────────────────────────────────────────────

barRoutes.get('/machine-labels', async (_req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('machine_labels')
      .select('machine_name, display_name, technical_name');

    if (error) throw error;

    const labels: Record<string, { display_name: string; technical_name: string }> = {};
    for (const row of data ?? []) {
      labels[row.machine_name] = {
        display_name: row.display_name,
        technical_name: row.technical_name,
      };
    }

    res.json({ status: 'success', labels });
  } catch (err) {
    console.error('Machine labels list error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

barRoutes.put('/machine-labels/:machineName', requireRole('admin'), async (req, res) => {
  try {
    const { machineName } = req.params;
    const { display_name, technical_name } = req.body;

    if (typeof display_name !== 'string' || typeof technical_name !== 'string') {
      res.status(400).json({ status: 'error', message: 'display_name et technical_name requis' });
      return;
    }

    const { error } = await supabaseAdmin
      .from('machine_labels')
      .upsert(
        { machine_name: machineName, display_name, technical_name },
        { onConflict: 'machine_name' },
      );

    if (error) throw error;

    res.json({ status: 'success' });
  } catch (err) {
    console.error('Machine label update error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

// ── Incidents CRUD ──────────────────────────────────────────────────

barRoutes.get('/incidents', async (req, res) => {
  try {
    let query = supabaseAdmin
      .from('bar_incidents')
      .select('*')
      .order('created_at', { ascending: false });

    if (req.query.resolved !== undefined) {
      query = query.eq('resolved', req.query.resolved === 'true');
    }
    if (req.query.machine) {
      query = query.eq('machine_name', req.query.machine);
    }

    const { data, error } = await query;
    if (error) throw error;

    res.json({ status: 'success', items: data ?? [] });
  } catch (err) {
    console.error('List incidents error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

barRoutes.get('/incidents/:machineName', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('bar_incidents')
      .select('*')
      .eq('machine_name', req.params.machineName)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({ status: 'success', items: data ?? [] });
  } catch (err) {
    console.error('List machine incidents error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

barRoutes.post('/incidents', async (req, res) => {
  try {
    const { machine_name, machine_type, reason, description } = req.body;

    if (!machine_name || !machine_type || !reason) {
      res.status(400).json({ status: 'error', message: 'machine_name, machine_type et reason requis' });
      return;
    }

    const { data, error } = await supabaseAdmin
      .from('bar_incidents')
      .insert({
        machine_name,
        machine_type,
        reason,
        description: description ?? null,
        created_by: req.user!.id,
      })
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({ status: 'success', incident: data });
  } catch (err) {
    console.error('Create incident error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

// ── Action logs ──────────────────────────────────────────────────────

barRoutes.get('/action-logs', async (req, res) => {
  try {
    const since = new Date();
    since.setDate(since.getDate() - 30);

    let query = supabaseAdmin
      .from('bar_action_logs')
      .select('*')
      .gte('created_at', since.toISOString())
      .order('created_at', { ascending: false });

    if (req.query.machine) {
      query = query.eq('machine_name', req.query.machine as string);
    }

    const { data, error } = await query;
    if (error) throw error;

    res.json({ status: 'success', items: data ?? [] });
  } catch (err) {
    console.error('List action logs error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

barRoutes.post('/action-logs', async (req, res) => {
  try {
    const { machine_name, action_label } = req.body;

    if (!machine_name || !action_label) {
      res.status(400).json({ status: 'error', message: 'machine_name et action_label requis' });
      return;
    }

    const { error } = await supabaseAdmin
      .from('bar_action_logs')
      .insert({ machine_name, action_label });

    if (error) throw error;

    res.status(201).json({ status: 'success' });
  } catch (err) {
    console.error('Create action log error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

barRoutes.patch('/incidents/:id/resolve', async (req, res) => {
  try {
    const resolved = Boolean(req.body.resolved);

    const { data, error } = await supabaseAdmin
      .from('bar_incidents')
      .update({
        resolved,
        resolved_at: resolved ? new Date().toISOString() : null,
        resolved_by: resolved ? req.user!.id : null,
      })
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) throw error;

    res.json({ status: 'success', incident: data });
  } catch (err) {
    console.error('Resolve incident error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});
