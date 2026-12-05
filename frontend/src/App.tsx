/**
 * Routeur principal
 */

import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './hooks/useAuth';
import { PermissionsProvider } from './hooks/usePermissions';
import ProtectedRoute from './components/Auth/ProtectedRoute';
import MainLayout from './components/Layout/MainLayout';
import LoginPage from './components/Auth/LoginPage';
import Dashboard from './pages/Dashboard';
import QuizListPage from './pages/QuizListPage';
import QuizFormPage from './pages/QuizFormPage';
import CarteListPage from './pages/CarteListPage';
import CategoryFormPage from './pages/CategoryFormPage';
import CarteSettingsPage from './pages/CarteSettingsPage';
import WebsiteSettingsPage from './pages/WebsiteSettingsPage';
import GamesListPage from './pages/GamesListPage';
import GameFormPage from './pages/GameFormPage';
import ScreensConfigPage from './pages/ScreensConfigPage';
import EventsPage from './pages/EventsPage';
import CouponsPage from './pages/TablesTactiles/CouponsPage';
import OrdersPage from './pages/TablesTactiles/OrdersPage';
import TranslationsPage from './pages/TranslationsPage';
import UserManagementPage from './pages/UserManagementPage';
import ImportFinancesPage from './pages/ImportFinancesPage';
import BattleQuestionsPage from './pages/BattleQuestionsPage';
import ComingSoon from './pages/ComingSoon';
import BarManagementPage from './pages/BarManagementPage';
import CashManagementPage from './pages/CashManagementPage';
import StatsSalesPage from './pages/Stats/StatsSalesPage';
import StatsTreasuryPage from './pages/Stats/StatsTreasuryPage';
import StatsProfitabilityPage from './pages/Stats/StatsProfitabilityPage';
import StaffPlanningEventPage from './pages/Staff/StaffPlanningEventPage';
import EventAnimationsPage from './pages/EventAnimationsPage';
import StaffPlanningStaffPage from './pages/Staff/StaffPlanningStaffPage';
import TablesApp from './tables/TablesApp';
import PlayerApp from './game/player/PlayerApp';
import ScreenApp from './game/screen/ScreenApp';
import GameLabPage from './game/lab/GameLabPage';
import QuizLivePage from './pages/QuizLivePage';
import BattleLivePage from './pages/BattleLivePage';
import TournamentLivePage from './pages/TournamentLivePage';
import TournamentPlayerApp from './game/tournament/player/TournamentPlayerApp';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/*
          Sous-app "Tables tactiles" : routes publiques /table/*,
          PAS d'AuthProvider ni de ProtectedRoute (les bornes
          s'identifient via leur hostname et non via un compte utilisateur).
        */}
        <Route path="/table/*" element={<TablesApp />} />

        {/*
          Surfaces de jeu (quiz live) : publiques, sans auth.
          /play = téléphones joueurs, /screen/:hostname = projecteur + écrans bar.
        */}
        <Route path="/play" element={<PlayerApp />} />
        <Route path="/play/:code" element={<PlayerApp />} />
        {/* tournoi : le QR des TV du bar pointe ici (surface joueur dediee) */}
        <Route path="/tournoi" element={<TournamentPlayerApp />} />
        <Route path="/tournoi/:code" element={<TournamentPlayerApp />} />
        <Route path="/screen/:hostname" element={<ScreenApp />} />
        {/* laboratoire des ecrans du quiz : donnees factices, aucun effet */}
        <Route path="/game-lab" element={<GameLabPage />} />

        {/* Back-office : authentification + permissions requises */}
        <Route
          path="/*"
          element={
            <AuthProvider>
              <PermissionsProvider>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />

                  <Route
                    path="/"
                    element={
                      <ProtectedRoute>
                        <MainLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<Dashboard />} />
                    <Route path="gestion-bar" element={<BarManagementPage />} />
                    <Route path="contenus/quiz" element={<QuizListPage />} />
                    <Route path="contenus/quiz/new" element={<QuizFormPage />} />
                    <Route path="contenus/quiz/:id" element={<QuizFormPage />} />
                    <Route path="contenus/carte" element={<CarteListPage />} />
                    <Route path="contenus/carte/category/new" element={<CategoryFormPage />} />
                    <Route path="contenus/carte/category/:id" element={<CategoryFormPage />} />
                    <Route path="contenus/carte-v2/*" element={<Navigate to="/contenus/carte" replace />} />
                    <Route path="contenus/carte-settings" element={<CarteSettingsPage />} />
                    <Route path="contenus/jeux" element={<GamesListPage />} />
                    <Route path="contenus/jeux/game/new" element={<GameFormPage />} />
                    <Route path="contenus/jeux/game/:id" element={<GameFormPage />} />
                    <Route path="contenus/jeux-v2/*" element={<Navigate to="/contenus/jeux" replace />} />
                    <Route path="contenus/config-ecrans" element={<ScreensConfigPage />} />
                    <Route path="contenus/medias" element={<Navigate to="/contenus/config-ecrans" replace />} />
                    <Route path="contenus/evenements" element={<EventsPage />} />
                    <Route path="contenus/traductions" element={<TranslationsPage />} />
                    <Route path="site-web/parametres" element={<WebsiteSettingsPage />} />
                    <Route path="utilitaires/import-finances" element={<ImportFinancesPage />} />
                    <Route path="utilitaires/comptabilite" element={<CashManagementPage />} />
                    <Route path="stats" element={<Navigate to="/stats/ventes" replace />} />
                    <Route path="stats/ventes" element={<StatsSalesPage />} />
                    <Route path="stats/tresorerie" element={<StatsTreasuryPage />} />
                    <Route path="stats/rentabilite" element={<StatsProfitabilityPage />} />
                    <Route path="evenements/battle-questions" element={<BattleQuestionsPage />} />
                    <Route path="tables-tactiles/coupons" element={<CouponsPage />} />
                    <Route path="tables-tactiles/orders" element={<OrdersPage />} />
                    <Route path="evenements/animations" element={<EventAnimationsPage />} />
                    <Route path="staff/planning-event" element={<StaffPlanningEventPage />} />
                    <Route path="staff/planning-staff" element={<StaffPlanningStaffPage />} />
                    <Route path="users" element={<UserManagementPage />} />
                    <Route path="bientot" element={<ComingSoon />} />
                  </Route>

                  {/* Console GM plein ecran, HORS MainLayout : la sidebar fixe
                      de 256 px rendait la console inutilisable sur telephone,
                      or les gamemasters animent depuis leur telephone. */}
                  <Route
                    path="evenements/quiz-live"
                    element={
                      <ProtectedRoute>
                        <QuizLivePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="evenements/battle-live"
                    element={
                      <ProtectedRoute>
                        <BattleLivePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="evenements/gestionnaire"
                    element={
                      <ProtectedRoute>
                        <TournamentLivePage />
                      </ProtectedRoute>
                    }
                  />

                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </PermissionsProvider>
            </AuthProvider>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
