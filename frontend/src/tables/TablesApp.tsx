/**
 * Sous-application "Tables tactiles".
 *
 * Montee dans App.tsx sous /table/* SANS AuthProvider ni ProtectedRoute :
 * les tables ne sont pas connectees a un compte utilisateur, elles
 * s'identifient via leur hostname (X-Hostname header).
 *
 * Routes :
 *   /table              -> redirige vers /table/screensaver
 *   /table/setup        -> ecran de setup hostname (si jamais on y accede manuellement)
 *   /table/screensaver  -> ecran de veille
 *   /table/home         -> menu principal
 *   /table/menu         -> carte (commande)
 *   /table/games        -> liste jeux
 *   /table/play         -> partie quiz/battle jouee depuis la borne
 *   /table/games/solibar -> Soli Bar (Solitaire solo, sans lobby ni session)
 *   /table/games/barmined[/:level] -> Bar Mined (démineur solo, 100 % local, tactile uniquement)
 *   /table/games/snakeshots[/:mode] -> Snake & Shots (snake solo, tactile, classement du bar)
 *   /table/games/barman -> Bar-Man (manettes, master + duplication sur le slave)
 *   /table/games/slitherbar[/:sessionId] -> Slither Bar (arène multijoueur entre tables, serveur temps réel)
 *
 * Si aucun hostname n'est connu (URL ni localStorage), on force /table/setup.
 */

import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import TableLayout from './components/layout/TableLayout';
import SetupPage from './pages/SetupPage';
import ScreensaverPage from './pages/ScreensaverPage';
import HomePage from './pages/HomePage';
import MenuPage from './pages/MenuPage';
import GamesPage from './pages/GamesPage';
import InGamePage from './pages/InGamePage';
import TablePlayPage from './pages/TablePlayPage';
import ChessLobbyPage from './games/chess/pages/ChessLobbyPage';
import ChessGamePage from './games/chess/pages/ChessGamePage';
import BlackjackLobbyPage from './games/blackjack/pages/BlackjackLobbyPage';
import BlackjackGamePage from './games/blackjack/pages/BlackjackGamePage';
import FlapLobbyPage from './games/flappybar/pages/FlapLobbyPage';
import InvLobbyPage from './games/barinvaders/pages/InvLobbyPage';
import MinedLobbyPage from './games/barmined/pages/MinedLobbyPage';
import SnakeLobbyPage from './games/snakeshots/pages/SnakeLobbyPage';
import SlitherLobbyPage from './games/slitherbar/pages/SlitherLobbyPage';
import RetroLoader from './components/ui/RetroLoader';
import { useHostname } from './hooks/useHostname';
import { useSansZoom } from '../hooks/useSansZoom';

// La page de partie de Flappy Bar embarque Phaser : chargée à la demande pour
// ne pas alourdir le bundle des autres écrans (le lobby, lui, reste immédiat).
const FlapGamePage = lazy(() => import('./games/flappybar/pages/FlapGamePage'));
// Bar Invaders : la page de partie embarque la sim et le moteur de rendu, chargée à la demande
const InvGamePage = lazy(() => import('./games/barinvaders/pages/InvGamePage'));
// Soli Bar : jeu solo, aucune session serveur ; chargé à la demande lui aussi
const SoliGamePage = lazy(() => import('./games/solibar/pages/SoliGamePage'));
// Bar Mined (démineur solo) : la page de partie est chargée à la demande
const MinedGamePage = lazy(() => import('./games/barmined/pages/MinedGamePage'));
// Snake & Shots (snake solo) : la page de partie (moteur + canevas) est chargée à la demande
const SnakeGamePage = lazy(() => import('./games/snakeshots/pages/SnakeGamePage'));
// Bar-Man : jeu à la manette joué sur le master, la dalle du slave duplique son image
const BarManPage = lazy(() => import('./games/barman/pages/BarManPage'));
// Slither Bar : la page de partie embarque le moteur de rendu et le client réseau, chargée à la demande
const SlitherGamePage = lazy(() => import('./games/slitherbar/pages/SlitherGamePage'));

function LazyFallback() {
  return (
    <div className="flex h-full items-center justify-center">
      <RetroLoader />
    </div>
  );
}

function HostnameGuard({ children }: { children: React.ReactNode }) {
  const identity = useHostname();
  const location = useLocation();
  if (!identity && !location.pathname.startsWith('/table/setup')) {
    return <Navigate to="/table/setup" replace />;
  }
  return <>{children}</>;
}

/**
 * Marque le document en mode kiosque tant qu'on est sous /table/*.
 *
 * Sur dalle tactile, un appui maintenu puis glisse faisait bouger tout l'ecran
 * et decouvrait une bande blanche sur les bords : c'est le rebond elastique du
 * navigateur, plus le fait que le document lui-meme pouvait defiler de quelques
 * pixels (`w-screen` valant 100vw, barre de defilement comprise, il suffit d'une
 * barre verticale pour creer un debordement horizontal). Les regles associees
 * dans index.css coupent les deux, et peignent le fond du document dans la
 * teinte du theme pour qu'aucune bande claire ne puisse apparaitre.
 *
 * Pose sur <html> et non en dur dans le CSS global : le back-office garde son
 * defilement normal, seules les bornes sont verrouillees.
 */
function useKioskDocument(): void {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('tables-kiosk');
    return () => root.classList.remove('tables-kiosk');
  }, []);
}

export default function TablesApp() {
  useKioskDocument();
  useSansZoom();
  return (
    <Routes>
      <Route path="setup" element={<SetupPage />} />

      <Route
        element={
          <HostnameGuard>
            <TableLayout />
          </HostnameGuard>
        }
      >
        <Route index element={<Navigate to="/table/screensaver" replace />} />
        <Route path="screensaver" element={<ScreensaverPage />} />
        <Route path="home" element={<HomePage />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="games" element={<GamesPage />} />
        <Route path="games/chess" element={<ChessLobbyPage />} />
        <Route path="games/chess/:sessionId" element={<ChessGamePage />} />
        <Route path="games/blackjack" element={<BlackjackLobbyPage />} />
        <Route path="games/blackjack/:sessionId" element={<BlackjackGamePage />} />
        <Route
          path="games/flappybar"
          element={
            <Suspense fallback={<LazyFallback />}>
              <FlapLobbyPage />
            </Suspense>
          }
        />
        <Route
          path="games/flappybar/:sessionId"
          element={
            <Suspense fallback={<LazyFallback />}>
              <FlapGamePage />
            </Suspense>
          }
        />
        <Route path="games/barinvaders" element={<InvLobbyPage />} />
        <Route
          path="games/barinvaders/:sessionId"
          element={
            <Suspense fallback={<LazyFallback />}>
              <InvGamePage />
            </Suspense>
          }
        />
        <Route
          path="games/barman"
          element={
            <Suspense fallback={<LazyFallback />}>
              <BarManPage />
            </Suspense>
          }
        />
        <Route
          path="games/solibar"
          element={
            <Suspense fallback={<LazyFallback />}>
              <SoliGamePage />
            </Suspense>
          }
        />
        <Route path="games/barmined" element={<MinedLobbyPage />} />
        <Route
          path="games/barmined/:level"
          element={
            <Suspense fallback={<LazyFallback />}>
              <MinedGamePage />
            </Suspense>
          }
        />
        <Route path="games/snakeshots" element={<SnakeLobbyPage />} />
        <Route
          path="games/snakeshots/:mode"
          element={
            <Suspense fallback={<LazyFallback />}>
              <SnakeGamePage />
            </Suspense>
          }
        />
        <Route path="games/slitherbar" element={<SlitherLobbyPage />} />
        <Route
          path="games/slitherbar/:sessionId"
          element={
            <Suspense fallback={<LazyFallback />}>
              <SlitherGamePage />
            </Suspense>
          }
        />
        <Route path="in-game" element={<InGamePage />} />
        <Route path="play" element={<TablePlayPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/table/screensaver" replace />} />
    </Routes>
  );
}
