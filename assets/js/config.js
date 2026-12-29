/**
 * Configuração central do Fênix Tube.
 * O repositório abaixo é o destino das publicações feitas pelo Estúdio.
 */
export const CONFIG = Object.freeze({
  siteName: 'Fênix Tube',
  tagline: 'Vídeos que acendem.',
  version: '1.3.0',

  owner: 'fenixtube',
  repo: 'fenixtube.github.io',
  branch: 'main',
  contentPath: 'data/content.json',

  repoUrl: 'https://github.com/fenixtube/fenixtube.github.io',
  pagesUrl: 'https://fenixtube.duckdns.org/',
  profileUrl: 'https://github.com/fenixflix',
  tokenUrl: 'https://github.com/settings/personal-access-tokens/new',

  maxVideoUploadMb: 50,
  maxImageUploadMb: 5,

  defaultAvatar: '/assets/avatar.svg',
  defaultBanner: '/assets/banner.svg',

  categorySuggestions: [
    'Tutoriais',
    'Kodi & Add-ons',
    'Tecnologia',
    'Games',
    'Música',
    'Entretenimento',
    'Vlogs',
    'Notícias',
    'Outros',
  ],

  videoExtensions: ['mp4', 'm4v', 'webm', 'ogv', 'ogg', 'mov'],
  imageExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
});
