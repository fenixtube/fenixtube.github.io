import { CONFIG } from './config.js';
import { normalizeContent } from './utils.js';

const API = 'https://api.github.com';
const TOKEN_KEY = 'ft_gh_token';
const USER_KEY = 'ft_gh_user';
const MAX_BLOB_BYTES = 95 * 1024 * 1024;

export class GitHubError extends Error {
  constructor(message, { status = 0, info = null } = {}) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.info = info;
  }
}

/* ------------------------------------------------------------------ */
/* Sessão do Estúdio (token fica somente neste navegador)              */
/* ------------------------------------------------------------------ */

export const auth = {
  token: null,
  login: null,
  remember: true,

  load() {
    try {
      const localToken = localStorage.getItem(TOKEN_KEY);
      const sessionToken = sessionStorage.getItem(TOKEN_KEY);
      if (localToken) {
        this.token = localToken;
        this.login = localStorage.getItem(USER_KEY) || null;
        this.remember = true;
      } else if (sessionToken) {
        this.token = sessionToken;
        this.login = sessionStorage.getItem(USER_KEY) || null;
        this.remember = false;
      } else {
        this.token = null;
        this.login = null;
      }
    } catch {
      this.token = null;
      this.login = null;
    }
    return this;
  },

  save(token, login, remember = true) {
    this.clear();
    this.token = token;
    this.login = login || null;
    this.remember = Boolean(remember);
    try {
      const storage = this.remember ? localStorage : sessionStorage;
      storage.setItem(TOKEN_KEY, token);
      if (login) storage.setItem(USER_KEY, login);
    } catch {
      /* armazenamento indisponível: sessão vale só enquanto a página estiver aberta */
    }
  },

  clear() {
    this.token = null;
    this.login = null;
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch {
      /* ignora */
    }
  },

  isAuthenticated() {
    return Boolean(this.token);
  },
};

auth.load();

/* ------------------------------------------------------------------ */
/* Requisições                                                         */
/* ------------------------------------------------------------------ */

function apiHeaders(token, extra = {}) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    ...extra,
  };
}

function mapGitHubError(status, info) {
  const message = info && typeof info.message === 'string' ? info.message : '';
  if (status === 401) {
    return 'Token do GitHub inválido ou expirado. Gere um novo token e conecte-se novamente.';
  }
  if (status === 403) {
    if (/rate limit/i.test(message)) {
      return 'Limite de requisições do GitHub atingido. Aguarde alguns minutos e tente novamente.';
    }
    if (/not accessible|personal access token|resource not accessible/i.test(message)) {
      return 'O token não tem permissão para gravar neste repositório. Verifique se a permissão "Contents" está como "Read and write".';
    }
    return 'O GitHub negou a operação (403). Verifique as permissões do token: "Contents: Read and write" neste repositório.';
  }
  if (status === 404) {
    return `Repositório ou arquivo não encontrado. Verifique se o token fine-grained foi criado com Resource owner ${CONFIG.owner} e acesso a ${CONFIG.owner}/${CONFIG.repo}.`;
  }
  if (status === 409) {
    return 'O repositório está vazio ou houve um conflito. Tente novamente em instantes.';
  }
  if (status === 422) {
    return `O GitHub recusou os dados enviados${message ? `: ${message}` : '.'} Se o arquivo for muito grande, use um link externo de vídeo.`;
  }
  if (status === 429) {
    return 'Muitas requisições em pouco tempo. Aguarde alguns instantes e tente novamente.';
  }
  if (status >= 500) {
    return 'O GitHub está com instabilidade no momento. Tente novamente em instantes.';
  }
  return `Erro do GitHub${status ? ` (${status})` : ''}${message ? `: ${message}` : '.'}`;
}

async function ghFetch(token, path, { method = 'GET', body, headers = {}, raw = false } = {}) {
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers: {
        ...apiHeaders(token, headers),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new GitHubError('Não foi possível conectar ao GitHub. Verifique sua internet e tente novamente.');
  }

  if (!response.ok) {
    let info = null;
    try {
      info = await response.json();
    } catch {
      info = null;
    }
    throw new GitHubError(mapGitHubError(response.status, info), { status: response.status, info });
  }

  if (raw) return response.text();
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new GitHubError('Resposta inesperada do GitHub.');
  }
}

/* ------------------------------------------------------------------ */
/* Autenticação                                                        */
/* ------------------------------------------------------------------ */

export async function verifyToken(rawToken) {
  const token = String(rawToken ?? '').trim();
  if (token.length < 20) {
    throw new GitHubError('Informe um token de acesso válido do GitHub.');
  }
  const repo = await ghFetch(token, `/repos/${CONFIG.owner}/${CONFIG.repo}`);
  const permissions = repo?.permissions || {};
  const canWrite = Boolean(permissions.push || permissions.admin || permissions.maintain);
  if (!canWrite) {
    throw new GitHubError(
      `Este token não tem permissão de escrita no repositório ${CONFIG.owner}/${CONFIG.repo}. Gere o token com "Contents: Read and write".`,
      { status: 403 },
    );
  }
  let login = repo?.owner?.login || CONFIG.owner;
  try {
    const user = await ghFetch(token, '/user');
    if (user?.login) login = user.login;
  } catch {
    /* alguns tokens finos não permitem /user; segue com o dono do repositório */
  }
  return { login, repoFullName: repo?.full_name || `${CONFIG.owner}/${CONFIG.repo}` };
}

/* ------------------------------------------------------------------ */
/* Leitura e escrita no repositório (Git Data API: commit atômico)     */
/* ------------------------------------------------------------------ */

export async function fetchLatestContent(token) {
  const raw = await ghFetch(
    token,
    `/repos/${CONFIG.owner}/${CONFIG.repo}/contents/${CONFIG.contentPath}?ref=${encodeURIComponent(CONFIG.branch)}`,
    { raw: true, headers: { Accept: 'application/vnd.github.raw+json' } },
  );
  try {
    return JSON.parse(raw);
  } catch {
    throw new GitHubError('O arquivo data/content.json do repositório não contém um JSON válido.');
  }
}

function bytesToBase64(bytes) {
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Falha ao ler o arquivo.'));
    reader.readAsDataURL(blob);
  });
}

function dataByteLength(data) {
  if (typeof data === 'string') return new TextEncoder().encode(data).byteLength;
  if (data instanceof Blob) return data.size;
  if (data instanceof Uint8Array) return data.byteLength;
  return -1;
}

async function dataToBase64(data) {
  if (typeof data === 'string') return bytesToBase64(new TextEncoder().encode(data));
  if (data instanceof Blob) return blobToBase64(data);
  if (data instanceof Uint8Array) return bytesToBase64(data);
  throw new GitHubError('Tipo de arquivo não suportado para envio.');
}

function safeRepoPath(path) {
  const normalized = String(path ?? '').replace(/^\/+/, '').trim();
  if (normalized === CONFIG.contentPath) return normalized;
  if (/^media\/[A-Za-z0-9._/-]+$/.test(normalized) && !normalized.includes('..') && !normalized.includes('//')) {
    return normalized;
  }
  throw new GitHubError(`Caminho de arquivo não permitido: ${path}`);
}

function refPath() {
  const branch = CONFIG.branch.split('/').map(encodeURIComponent).join('/');
  return `heads/${branch}`;
}

/**
 * Cria um commit atômico com arquivos adicionados/atualizados e removidos.
 * upsert: [{ path, data: string | Blob | Uint8Array }]
 * remove: [path]
 */
export async function commitFiles(token, { message, upsert = [], remove = [] }) {
  if (!message || typeof message !== 'string') throw new GitHubError('Mensagem de commit ausente.');
  if (!upsert.length && !remove.length) throw new GitHubError('Nada para publicar.');

  const upsertItems = upsert.map((item) => ({ path: safeRepoPath(item.path), data: item.data }));
  const removePaths = [...new Set(remove.map(safeRepoPath))];
  const upsertPaths = new Set(upsertItems.map((item) => item.path));
  for (const path of removePaths) {
    if (path === CONFIG.contentPath) throw new GitHubError('O catálogo não pode ser removido.');
    if (upsertPaths.has(path)) throw new GitHubError(`Conflito: ${path} está marcado para envio e remoção.`);
  }

  for (const item of upsertItems) {
    const size = dataByteLength(item.data);
    if (size > MAX_BLOB_BYTES) {
      throw new GitHubError('O arquivo ultrapassa o limite de 95 MB aceito pelo GitHub. Use um link externo de vídeo.');
    }
  }

  // 1) Referência atual (branch main)
  const ref = await ghFetch(token, `/repos/${CONFIG.owner}/${CONFIG.repo}/git/ref/${refPath()}`);
  const headSha = ref?.object?.sha;
  if (!headSha) throw new GitHubError('Não foi possível localizar a branch main do repositório.');

  // 2) Commit e árvore atuais
  const headCommit = await ghFetch(token, `/repos/${CONFIG.owner}/${CONFIG.repo}/git/commits/${headSha}`);
  const baseTreeSha = headCommit?.tree?.sha;
  if (!baseTreeSha) throw new GitHubError('Não foi possível ler a árvore de arquivos do repositório.');

  // 3) Blobs dos arquivos novos/atualizados
  const treeEntries = [];
  for (const item of upsertItems) {
    const base64 = await dataToBase64(item.data);
    const blob = await ghFetch(token, `/repos/${CONFIG.owner}/${CONFIG.repo}/git/blobs`, {
      method: 'POST',
      body: { content: base64, encoding: 'base64' },
    });
    if (!blob?.sha) throw new GitHubError(`Falha ao enviar o arquivo ${item.path}.`);
    treeEntries.push({ path: item.path, mode: '100644', type: 'blob', sha: blob.sha });
  }

  // 4) Remoções (sha: null)
  for (const path of removePaths) {
    treeEntries.push({ path, mode: '100644', type: 'blob', sha: null });
  }

  // 5) Nova árvore
  const newTree = await ghFetch(token, `/repos/${CONFIG.owner}/${CONFIG.repo}/git/trees`, {
    method: 'POST',
    body: { base_tree: baseTreeSha, tree: treeEntries },
  });
  if (!newTree?.sha) throw new GitHubError('Falha ao montar a nova árvore de arquivos.');

  // 6) Commit
  const newCommit = await ghFetch(token, `/repos/${CONFIG.owner}/${CONFIG.repo}/git/commits`, {
    method: 'POST',
    body: { message, tree: newTree.sha, parents: [headSha] },
  });
  if (!newCommit?.sha) throw new GitHubError('Falha ao criar o commit.');

  // 7) Atualiza a branch (sem force: se alguém publicou junto, o GitHub recusa e nada é perdido)
  const branch = CONFIG.branch.split('/').map(encodeURIComponent).join('/');
  try {
    await ghFetch(token, `/repos/${CONFIG.owner}/${CONFIG.repo}/git/refs/heads/${branch}`, {
      method: 'PATCH',
      body: { sha: newCommit.sha, force: false },
    });
  } catch (error) {
    if (error instanceof GitHubError && error.status === 422) {
      throw new GitHubError('O repositório foi atualizado por outra pessoa enquanto você publicava. Tente novamente.', { status: 422 });
    }
    throw error;
  }

  return {
    commitSha: newCommit.sha,
    commitUrl: `${CONFIG.repoUrl}/commit/${newCommit.sha}`,
  };
}

/**
 * Busca o conteúdo mais recente no GitHub, aplica a alteração e publica
 * (catálogo + arquivos de mídia) em um único commit.
 *
 * mutate(latestContent) deve retornar { content, extraFiles?, removePaths? }.
 */
export async function mutatePublishedContent(token, mutate, message) {
  const latestRaw = await fetchLatestContent(token);
  const latest = normalizeContent(latestRaw);
  const plan = await mutate(latest);
  if (!plan || !plan.content) throw new GitHubError('Operação inválida.');

  const finalContent = normalizeContent(plan.content);
  finalContent.updatedAt = new Date().toISOString();

  const upsert = [
    { path: CONFIG.contentPath, data: `${JSON.stringify(finalContent, null, 2)}\n` },
    ...(plan.extraFiles || []),
  ];
  const remove = (plan.removePaths || []).filter((p) => p && p !== CONFIG.contentPath);

  const result = await commitFiles(token, { message, upsert, remove });
  return {
    content: normalizeContent(JSON.parse(JSON.stringify(finalContent))),
    commitSha: result.commitSha,
    commitUrl: result.commitUrl,
  };
}
