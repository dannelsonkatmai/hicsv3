# Project memory

## Product intent & audience

- Web app (Vite + React) with user authentication backed by Supabase.
- Built as an offline-capable PWA: app assets are cached for offline use, which interacts with network-dependent flows like login.

## Brand personality & voice

- Errors and technical messages are translated into plain, friendly language with clear next steps rather than raw browser/network errors.

## Visual design & UX direction

- Login screen surfaces recoverable network failures via an explanatory message plus a primary "Reload app and retry" button that clears cached service-worker assets and reloads.

## Decisions, constraints & rationale

- Supabase is the auth/data backend; verified reachable server-side — "Failed to fetch" at login is a browser-side network issue (stale service worker cache, blocked preview connection, or interfering extensions).
- Login flow detects unreachable-backend conditions and offers a cache-clearing reload instead of surfacing the raw fetch error; this resolves the most common cause (stale offline copy intercepting requests).
- Authentication is required for app access; auth secrets live in secure storage/environment — never committed or hardcoded.

## Open questions & assumptions

- Assumption: preview-window connection blocking and extensions are residual causes; if "Failed to fetch" persists after reload, the preview environment's network path may need investigation.
- Not yet confirmed whether offline mode needs graceful handling for other networked flows beyond login (e.g., data sync, session refresh).