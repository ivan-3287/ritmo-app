// Ritmo — service worker (PWA).
// Cacheia apenas o "app shell" (HTML/CSS/JS/ícones/manifest) para o app abrir
// rápido e funcionar offline por um tempo.
//
// REGRA DE OURO: chamadas de API e de autenticação NUNCA passam pelo cache.
// - /api/* (Google Planilhas) sempre vai para a rede.
// - Qualquer origem diferente da do app (ex.: Supabase, *.supabase.co) sempre
//   vai para a rede. Isso protege o login do Supabase, que usa redirects e
//   tokens na URL/fragmento.
// - POST/PUT/DELETE e qualquer método que não seja GET nunca são cacheados.

const CACHE_NAME = 'ritmo-v1'

const APP_SHELL = [
  '/',
 '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/icon-180.png'
]

function isApiRequest(url) {
  return url.pathname.startsWith('/api/')
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // Fora da origem do app (Supabase, Google, etc.): rede, sem cache.
  if (url.origin !== self.location.origin) return

  // API do Ritmo (Planilha): rede, sem cache. Dado velho aqui seria pior
  // do que erro de rede — o app já trata offline com o fallback local.
  if (isApiRequest(url)) return

  // Navegação (abrir o app / voltar para "/"): tenta a rede primeiro e, se
  // falhar (offline), serve o shell em cache.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy))
          return response
        })
        .catch(() => caches.match('/index.html'))
    )
    return
  }

  // Arquivos estáticos do próprio app (JS/CSS/ícones/manifest):
  // serve do cache e atualiza em segundo plano (stale-while-revalidate).
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
        }
        return response
      }).catch(() => cached)
      return cached || network
    })
  )
})
