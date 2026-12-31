// Vidéos des matchs. Les fichiers restent chez YouTube, Google Drive, Twitch ou Streamable : le site garde leur lien et les lit dans sa page.
import { matches, watched } from './store.js';

// Vidéos d'un match : [{ id, url, name, game, show }] ; game : rang de la partie, ou null pour tout le match ; show : montrée aussi aux visiteurs
export function videosOf(m) {
  if (m.videos) return m.videos;
  // Liens enregistrés avec l'app 1.4.0 : un pour le match, ou un par partie
  return [m.vod && { id: 'match', url: m.vod, game: null }, ...(m.games || []).map((g, i) => g.vod && { id: `partie${i + 1}`, url: g.vod, game: m.games.length > 1 ? i : null })].filter(Boolean);
}

// Toutes celles du club, les plus récentes d'abord. Sans équipe choisie, celles des matchs observés aussi.
export const allVideos = (teamId) => [...matches(teamId), ...(teamId ? [] : watched())].sort((a, b) => (b.at || 0) - (a.at || 0)).flatMap((m) => videosOf(m).map((v) => ({ m, v })));
