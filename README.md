# Fênix Tube

Site de vídeos estático do canal **Fênix Flix**, publicado no GitHub Pages em
**[fenixtube.duckdns.org](https://fenixtube.duckdns.org/)** (o endereço
`fenixtube.github.io` redireciona para o domínio personalizado). O visual usa o
**tema Firebrick** (inspirado no add-on Fênix Flix), com tema escuro por padrão,
tema claro opcional e um **Estúdio** no próprio navegador para publicar, editar
e excluir vídeos sem precisar mexer em código.

- Site: https://fenixtube.duckdns.org/
- Repositório: https://github.com/fenixtube/fenixtube.github.io
- Catálogo: [`data/content.json`](data/content.json)
- Add-on Fênix Flix (projeto separado): https://fenixflix.github.io/team-fenix/

## O que o site tem

- Página inicial com vídeo em destaque, categorias e últimos vídeos.
- **Explorar** com filtro por categoria e ordenação (recentes, antigos, A–Z).
- Busca por título, descrição, categoria, tags e canal.
- Página **Assistir** com player incorporado (YouTube/Vimeo), player nativo para
  arquivos e links diretos, descrição, tags, vídeos relacionados e
  compartilhamento (WhatsApp, X, Facebook, Telegram, e-mail e cópia do link).
- Suporte a **vídeos verticais (Shorts, 9:16)**: links `/shorts/` do YouTube e
  arquivos verticais são detectados automaticamente e ganham capa, cartões,
  destaque e player no formato em pé, com selo **Short**.
- Página do canal com capa, avatar, bio, estatísticas e links.
- **Estúdio** (`/studio`) protegido por token do GitHub para publicar e gerenciar
  o catálogo.
- Tema escuro/claro, layout responsivo com menu lateral no celular, SEO básico,
  Open Graph e página 404 própria com fallback de rotas.

## Como publicar um vídeo (Estúdio)

1. Acesse **https://fenixtube.duckdns.org/studio** e clique em conectar.
2. Crie um **token fine-grained** na página
   [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new)
   logado na sua conta do GitHub (ex.: **@fenixflix**):
   - **Resource owner:** selecione a organização **`fenixtube`**.
   - **Token name:** `Fênix Tube Studio` (ou outro nome de sua preferência).
   - **Expiration:** escolha uma validade (ex.: 90 dias ou 1 ano).
   - **Repository access:** `Only select repositories` →
     `fenixtube/fenixtube.github.io`.
   - **Repository permissions:** `Contents` → **Read and write** (o GitHub marca
     `Metadata: Read-only` automaticamente).
   - Gere o token, copie e cole no Estúdio. Se a organização exigir aprovação de
     tokens fine-grained, aprove o token no GitHub antes de conectar.
3. No Estúdio, clique em **Novo vídeo**, preencha título, descrição, categoria,
   duração e tags, escolha a origem e publique.

O token fica salvo **somente no seu navegador** (`localStorage` ou
`sessionStorage`, conforme a opção “Lembrar neste dispositivo”) e é enviado
apenas para `api.github.com`. Ele nunca é gravado no repositório, no site ou em
logs. Para revogar o acesso, use **Sair** no Estúdio ou apague o token no GitHub.

### Origens de vídeo aceitas

| Origem | Exemplos | Onde fica o arquivo |
| --- | --- | --- |
| YouTube | `youtube.com/watch?v=…`, `youtu.be/…`, `youtube.com/shorts/…` (vertical), embed, live, com `t=` para iniciar em um tempo | Nada é enviado; usa o player do YouTube e a capa automática `i.ytimg.com` |
| Vimeo | `vimeo.com/123456789` | Nada é enviado; usa o player do Vimeo |
| Link direto | URL terminada em `.mp4`, `.m4v`, `.webm`, `.ogv`, `.ogg` ou `.mov` | O arquivo continua no servidor de origem |
| Arquivo enviado | MP4, M4V, WebM, OGV, OGG ou MOV de até **50 MB** | `media/videos/{id}.{ext}` no repositório |

Capas personalizadas (JPG, PNG, WebP ou GIF de até **5 MB**) são salvas em
`media/thumbs/{id}.{ext}`. Sem capa personalizada, o Estúdio usa a miniatura do
YouTube, o quadro capturado automaticamente do arquivo enviado ou uma arte
gerada com o título e a categoria do vídeo. Para arquivos verticais, o quadro
capturado e a arte gerada já saem em 9:16 (360×640). O Estúdio também traz a
opção **Vídeo vertical (Short)**, marcada sozinha ao colar um link do YouTube
Shorts ou ao enviar um arquivo em pé — dá para ajustar manualmente se preciso.

> Dica: links do YouTube, Vimeo e links diretos não ocupam espaço no
> repositório e são a melhor opção para vídeos longos. O limite de 50 MB para
> upload existe porque o commit é montado pelo navegador e o GitHub Pages não é
> um serviço de hospedagem de vídeos em larga escala.

### Como a publicação funciona

- O Estúdio lê sempre a versão mais recente de `data/content.json` pela API do
  GitHub antes de alterar qualquer coisa, evitando sobrescrever mudanças feitas
  em outro lugar.
- Catálogo, vídeo e capa são enviados em **um único commit atômico** na branch
  `main` usando a Git Data API (blobs → árvore → commit → atualização da ref sem
  `force`).
- Ao editar um vídeo que troca de arquivo, ou ao excluir um vídeo, os arquivos
  antigos em `media/` que não são mais usados são removidos no mesmo commit.
- O GitHub Pages costuma publicar o novo commit em **30 a 120 segundos**. O
  Estúdio mostra o catálogo atualizado na hora, mas visitantes do site público
  só veem a mudança depois que o Pages terminar de reconstruir. Recarregue a
  página com `Ctrl+F5` se necessário.
- O site público busca `data/content.json?v=timestamp` sem cache e, fora do
  ambiente local, tenta o `raw.githubusercontent.com` como reserva caso o
  arquivo do Pages esteja temporariamente indisponível.

O catálogo traz o vídeo **Instalação Fenix** do canal. O campo `"demo": true`
continua disponível para marcar demonstrações (elas aparecem com selo próprio e
podem ser removidas de uma vez no Estúdio pelo botão **Remover demonstrações**).

## Estrutura do projeto

```text
.
├── index.html              # aplicação (página inicial e demais rotas)
├── 404.html                # cópia usada pelo GitHub Pages em rotas diretas
├── favicon.svg             # marca do Fênix Tube
├── data/
│   └── content.json        # catálogo do canal e dos vídeos
├── assets/
│   ├── css/                # base.css, public.css, studio.css
│   ├── js/                 # SPA em ES modules, sem build
│   │   ├── app.js          # shell, roteador e inicialização
│   │   ├── github.js       # API do GitHub e sessão do Estúdio
│   │   ├── studio-auth.js  # login e sincronização do Estúdio
│   │   ├── utils.js        # utilidades, URLs de vídeo, conteúdo
│   │   └── views/          # telas públicas e do Estúdio
│   ├── avatar.jpg          # avatar padrão do canal (arte Team Fênix)
│   ├── banner.jpg          # capa padrão do canal (arte Fênix)
│   ├── og-image.png        # imagem de compartilhamento (1200×630)
│   └── apple-touch-icon.png
├── media/                  # criado automaticamente ao enviar arquivos
│   ├── videos/
│   └── thumbs/
├── tools/
│   └── dev_server.py       # servidor local com fallback de rotas
├── .nojekyll               # desativa o processamento Jekyll no Pages
└── README.md
```

## Rotas do site

| Rota | Tela |
| --- | --- |
| `/` | Início |
| `/videos` | Explorar (aceita `?categoria=…&ordem=recentes\|antigos\|az`) |
| `/resultados?q=…` | Busca |
| `/watch/{id}` | Assistir |
| `/canal` | Canal |
| `/configuracoes` | Configurações (tema, status da conexão, links) |
| `/studio` | Estúdio (login ou painel de gerenciamento) |
| `/studio/novo` | Publicar novo vídeo |
| `/studio/editar/{id}` | Editar vídeo |
| `/studio/canal` | Editar canal (nome, @, bio, avatar e capa por URL) |

O roteamento usa History API. O GitHub Pages entrega `404.html` (cópia do app)
para rotas diretas como `/watch/meu-video`, e o roteador decide qual tela abrir.

## Edição manual do catálogo

O arquivo `data/content.json` pode ser editado diretamente no GitHub. O schema é:

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-29T12:00:00.000Z",
  "channel": {
    "name": "Fênix Flix",
    "handle": "@fenixflix",
    "bio": "Texto da bio",
    "avatar": "/assets/avatar.jpg",
    "banner": "/assets/banner.jpg",
    "links": [
      { "label": "GitHub", "url": "https://github.com/fenixflix" }
    ]
  },
  "videos": [
    {
      "id": "meu-video",
      "title": "Título do vídeo",
      "description": "Descrição com quebras de linha\n\nOutro parágrafo.",
      "videoUrl": "https://www.youtube.com/watch?v=XXXXXXXXXXX",
      "thumbnail": "",
      "duration": 754,
      "category": "Tutoriais",
      "tags": ["kodi", "add-on"],
      "publishedAt": "2026-12-29T15:00:00.000Z",
      "vertical": false,
      "demo": false
    }
  ]
}
```

Regras aplicadas ao carregar o catálogo:

- `id`: letras, números, ponto, hífen ou sublinhado (até 80 caracteres).
- `videoUrl`: link YouTube/Vimeo, link direto de vídeo ou caminho interno
  `/media/videos/…`.
- `thumbnail`: opcional; link `https://…` ou caminho interno `/media/thumbs/…`.
- `duration`: duração em segundos (número) ou `null`.
- `publishedAt`: data em ISO 8601.
- `category`: texto livre; categorias viram filtros e chips automaticamente.
- `tags`: lista de textos (até 12).
- `vertical`: `true` exibe o vídeo em formato vertical 9:16 (Short). Links
  `/shorts/` do YouTube ativam o formato automaticamente mesmo sem o campo.
- `demo`: `true` marca o vídeo como demonstração (aparece com selo e pode ser
  removido em lote no Estúdio).
- Links do canal (`channel.links`) aceitam apenas `http://` ou `https://`; a
  página do canal mostra no máximo 8.

## Desenvolvimento local

Não há etapa de build: os arquivos são servidos como estão. Para testar rotas
diretas como `/watch/instalacao-fenix`, use o servidor incluído (ele devolve
o app para rotas da SPA, sem cache):

```bash
python tools/dev_server.py
# abra http://127.0.0.1:8137/
```

Um `python -m http.server` comum também funciona para a página inicial e para
navegação interna, mas não faz o fallback de rotas diretas.

## Segurança e privacidade

- O site é 100% estático; não há backend, banco de dados nem coleta de dados.
- O token do GitHub nunca é incluído no código-fonte. Ele fica apenas no
  armazenamento local do navegador de quem conectou o Estúdio.
- Todo texto do catálogo é escapado antes de ser inserido no HTML; URLs de
  imagem, vídeo e links do canal são validadas antes do uso.
- Para publicar, use um token fine-grained com `Resource owner` `fenixtube`,
  acesso apenas ao repositório `fenixtube/fenixtube.github.io` e permissão
  `Contents: Read and write`.
- O site não usa cookies, analytics ou fontes externas.
