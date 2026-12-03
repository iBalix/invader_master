/**
 * Invader Master backend - Express server
 */

import './config/env.js';
import { createServer } from 'http';
import express from 'express';
import cors from 'cors';
import { authRoutes } from './routes/auth.js';
import { userRoutes } from './routes/users.js';
import { quizRoutes } from './routes/quizzes.js';
import { questionRoutes } from './routes/questions.js';
import { uploadRoutes } from './routes/upload.js';
import { importRoutes } from './routes/import.js';
import { menuCategoryRoutes } from './routes/menuCategories.js';
import { menuProductRoutes } from './routes/menuProducts.js';
import { menuTagRoutes } from './routes/menuTags.js';
import { carteSettingsRoutes } from './routes/carteSettings.js';
import { websiteSettingsRoutes } from './routes/websiteSettings.js';
import { gameCategoryRoutes } from './routes/gameCategories.js';
import { gameConsoleRoutes } from './routes/gameConsoles.js';
import { gameRoutes } from './routes/gameRoutes.js';
import { projectorConfigRoutes } from './routes/projectorConfig.js';
import { eventsRoutes } from './routes/events.js';
import { projectorV2ConfigRoutes, projectorV2PublicRoutes } from './routes/projectorV2Config.js';
import { tvConfigRoutes } from './routes/tvConfigs.js';
import { translationRoutes } from './routes/translations.js';
import { financeImportRoutes } from './routes/financeImport.js';
import { battleQuestionRoutes } from './routes/battleQuestions.js';
import { publicRoutes } from './routes/public.js';
import { gamePublicRoutes } from './routes/gamePublic.js';
import { chessPublicRoutes } from './routes/chessPublic.js';
import { blackjackPublicRoutes } from './routes/blackjackPublic.js';
import { flappybarPublicRoutes } from './routes/flappybarPublic.js';
import { barinvadersPublicRoutes } from './routes/barinvadersPublic.js';
import { solibarPublicRoutes } from './routes/solibarPublic.js';
import { snakeshotsPublicRoutes } from './routes/snakeshotsPublic.js';
import { slitherbarPublicRoutes } from './routes/slitherbarPublic.js';
import { tournamentPublicRoutes } from './routes/tournamentPublic.js';
import { competitionTemplateRoutes } from './routes/competitionTemplates.js';
import { gameSessionRoutes } from './routes/game.js';
import { tablesRoutes } from './routes/tables.js';
import { liveEventStateAuthRoutes, liveEventStatePublicRoutes } from './routes/liveEventState.js';
import { tableDevicesRoutes } from './routes/tableDevices.js';
import { tableScreensaverFeaturedRoutes } from './routes/tableScreensaverFeatured.js';
import { tableHomeFeaturedRoutes } from './routes/tableHomeFeatured.js';
import { tableFeaturedRoutes } from './routes/tableFeatured.js';
import { tablesSettingsRoutes } from './routes/tablesSettings.js';
import { designConfigRoutes } from './routes/designConfigs.js';
import { couponsRoutes } from './routes/coupons.js';
import { tableOrdersRoutes } from './routes/tableOrders.js';
import { barRoutes } from './routes/bar.js';
import { cashRoutes } from './routes/cash.js';
import { financeReportRoutes } from './routes/financeReport.js';
import { statsRoutes } from './routes/stats.js';
import { authMiddleware } from './middleware/auth.js';
import { rolePermissionRoutes } from './routes/rolePermissions.js';
import { staffPlanningRoutes } from './routes/staffPlanning.js';
import { initAgentBridge } from './websocket/agent-bridge.js';
import { attachUpgradeRouter } from './websocket/upgrade-router.js';
import { initFlappybarBridge } from './websocket/flappybar-bridge.js';
import { initBarinvadersBridge } from './websocket/barinvaders-bridge.js';
import { initBarmanBridge } from './websocket/barman-bridge.js';
import { initSlitherbarBridge } from './websocket/slitherbar-bridge.js';
import { startLaunchScheduler } from './services/tableLaunch.js';
import { BACKGROUND_JOBS_ENABLED } from './config/runtime.js';

const app = express();
const PORT = process.env.PORT ?? 3001;

const defaultCorsOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5173',
  'https://invadermaster-frontend-production.up.railway.app',
  // invader_admin (PHP) - dev local + MAMP
  'http://localhost',
  'http://localhost:80',
  'http://localhost:8888',
];

const corsOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((s) => s.trim())
  : defaultCorsOrigins;

// Bar Invaders : la fin de partie porte la liste des entrées de toute la partie
// (jusqu'à plusieurs centaines de ko sur une longue partie). Parseur dédié
// monté AVANT le global : une fois le corps lu, le parseur global le laisse passer.
app.use('/public/barinvaders', express.json({ limit: '1mb' }));
// journal des virages d'une longue partie de Snake & Shots
app.use('/public/snakeshots', express.json({ limit: '1mb' }));
app.use(express.json());

app.use('/public/game', cors(), gamePublicRoutes);
app.use('/public/chess', cors(), chessPublicRoutes);
app.use('/public/blackjack', cors(), blackjackPublicRoutes);
app.use('/public/flappybar', cors(), flappybarPublicRoutes);
app.use('/public/barinvaders', cors(), barinvadersPublicRoutes);
app.use('/public/solibar', cors(), solibarPublicRoutes);
app.use('/public/snakeshots', cors(), snakeshotsPublicRoutes);
app.use('/public/slitherbar', cors(), slitherbarPublicRoutes);
app.use('/public/tournament', cors(), tournamentPublicRoutes);
app.use('/public/projector-v2', cors(), projectorV2PublicRoutes);
app.use('/public', cors(), publicRoutes);
app.use('/public/tables', cors(), tablesRoutes);
app.use('/public/live-event', cors(), liveEventStatePublicRoutes);
app.use('/public/finance-report', cors(), financeReportRoutes);

app.get('/health', cors(), (_req, res) => {
  res.json({ status: 'ok' });
});

app.use(cors({ origin: corsOrigins, credentials: true }));

app.use('/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/import', importRoutes);
app.use('/api/menu-categories', menuCategoryRoutes);
app.use('/api/menu-products', menuProductRoutes);
app.use('/api/menu-tags', menuTagRoutes);
app.use('/api/carte-settings', carteSettingsRoutes);
app.use('/api/website-settings', websiteSettingsRoutes);
app.use('/api/game-categories', gameCategoryRoutes);
app.use('/api/game-consoles', gameConsoleRoutes);
app.use('/api/games', gameRoutes);
app.use('/api/projector-config', projectorConfigRoutes);
app.use('/api/projector-config/events', eventsRoutes); // alias retro-compat (projo.php legacy)
app.use('/api/events', eventsRoutes);
app.use('/api/projector-v2-config', projectorV2ConfigRoutes);
app.use('/api/live-event', liveEventStateAuthRoutes);
app.use('/api/tv-configs', tvConfigRoutes);
app.use('/api/translations', translationRoutes);
app.use('/api/finance-import', financeImportRoutes);
app.use('/api/battle-questions', battleQuestionRoutes);
app.use('/api/game', gameSessionRoutes);
app.use('/api/competition-templates', competitionTemplateRoutes);
app.use('/api/bar', barRoutes);
app.use('/api/cash', cashRoutes);
app.use('/api/stats', authMiddleware, statsRoutes);
app.use('/api/role-permissions', rolePermissionRoutes);
app.use('/api/staff', staffPlanningRoutes);
app.use('/api/table-devices', tableDevicesRoutes);
app.use('/api/table-screensaver-featured', tableScreensaverFeaturedRoutes);
app.use('/api/table-home-featured', tableHomeFeaturedRoutes);
app.use('/api/table-featured', tableFeaturedRoutes);
app.use('/api/tables-settings', tablesSettingsRoutes);
app.use('/api/design-configs', designConfigRoutes);
app.use('/api/coupons', couponsRoutes);
app.use('/api/table-orders', tableOrdersRoutes);

app.use((_req, res) => {
  res.status(404).json({ status: 'error', message: 'Not found' });
});

const server = createServer(app);
// un seul écouteur 'upgrade' pour tous les WebSocket : deux WebSocketServer
// attachés au même serveur HTTP se répondraient 400 l'un l'autre (cf. upgrade-router)
attachUpgradeRouter(server);
initAgentBridge(server);
initFlappybarBridge();
initBarinvadersBridge();
initBarmanBridge();
initSlitherbarBridge();

server.listen(PORT, () => {
  console.log(`[invader-backend] Listening on port ${PORT}`);
  // Les echeances des ordres de lancement vivent en base : ce ticker les relit,
  // donc un redemarrage en pleine soiree ne perd aucun lancement en cours.
  if (BACKGROUND_JOBS_ENABLED) {
    startLaunchScheduler();
  } else {
    console.log('[invader-backend] BACKGROUND_JOBS=off : travaux de fond coupes (staging)');
  }
});
