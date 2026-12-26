import { useEffect, useState } from 'react';
import { site } from './config/site';
import { loadSteamData, loadSteamProfile, loadSteamStatus, staticSteamProfile } from './lib/steam';
import smoothScroll from './lib/smoothScroll';
import Nav, { SectionIndicator } from './components/Nav';
import Hero from './components/Hero';
import SteamSection from './components/SteamSection';
import SocialsSection from './components/SocialsSection';
import MusicPlayer from './components/MusicPlayer';
import Cursor from './components/Cursor';

export default function App() {
  const [steam, setSteam] = useState(() => staticSteamProfile());
  const [steamLive, setSteamLive] = useState(false);
  const [steamChecking, setSteamChecking] = useState(true);

  useEffect(() => {
    let alive = true;

    const applyGames = (data) => {
      if (!alive || !data) return;
      setSteam((prev) => {
        // Не перетираем более свежие данные старыми (бывает, что GitHub
        // ещё отдаёт файл из кэша после обновления)
        const fresh =
          !data.updatedAt || !prev.updatedAt
            ? true
            : new Date(data.updatedAt) >= new Date(prev.updatedAt);
        if (!fresh) return prev;
        return {
          ...prev,
          games: data.games,
          updatedAt: data.updatedAt || prev.updatedAt,
        };
      });
      setSteamLive(true);
    };

    // 1) Свежие игры и часы с GitHub (бот обновляет их каждый час)
    loadSteamData().then(applyGames);

    // 2) Свежий статус и аватар из GitHub (обновляется каждые 5 минут)
    loadSteamStatus().then((status) => {
      if (!alive || !status) return;
      setSteam((prev) => ({
        ...prev,
        onlineState: status.state,
        stateMessage: status.stateMessage || status.state,
        avatarFull: status.avatar || prev.avatarFull,
        name: status.name || prev.name,
      }));
      setSteamLive(true);
      setSteamChecking(false);
    });

    // 3) Дополнительно пробуем профиль напрямую (бывает точнее по времени).
    //    Игры и часы отсюда НЕ берём — в XML они без обложек и прогресса.
    loadSteamProfile().then((data) => {
      if (!alive || !data) {
        setSteamChecking(false);
        return;
      }
      const { games, ...rest } = data;
      setSteam((prev) => ({ ...prev, ...rest, name: data.vanity || data.id64 }));
      setSteamLive(true);
      setSteamChecking(false);
    });

    // Если вкладка открыта долго — раз в 10 минут подтягиваем свежие часы
    const timer = setInterval(() => loadSteamData().then(applyGames), 10 * 60 * 1000);

    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  // Плавная инерционная прокрутка
  useEffect(() => {
    smoothScroll.init();
    return () => smoothScroll.destroy();
  }, []);

  return (
    <div className="app">
      <Cursor />
      <Nav sections={site.sections} />
      <SectionIndicator />
      <main className="app-main">
        <Hero steam={steam} steamLive={steamLive} steamChecking={steamChecking} />
        {site.steam.enabled && (
          <SteamSection steam={steam} steamLive={steamLive} steamChecking={steamChecking} />
        )}
        <SocialsSection steam={steam} />
      </main>
      <MusicPlayer />
      <footer className="footer">
        <div className="container footer-inner">
          <span className="footer-copy">
            © {new Date().getFullYear()} {site.name}
          </span>
          <span className="footer-dot" aria-hidden="true" />
          <span className="footer-copy footer-muted">built with react + vite</span>
        </div>
      </footer>
    </div>
  );
}
