# Project memory

## Product intent & audience

- Fanny: a Scramjet-based web proxy intended for in-browser use by general users (unblocking/browsing via a hosted web app).
- Hosted on Netlify; GitHub repo `fanny5566` is now connected to the workspace (user completed the remote step manually).
- Feature set: proxy browsing, collapsible sidebar, Chrome Web Store extension downloader/manager UI, settings with a backend engine switch (Scramjet ↔ Ultraviolet).
- Sidebar/branding intentionally excludes Music, AI, Playables, Marketplace, and Sign in entries.

## Brand personality & voice

- Playful, casual branding: cursive "fanny" wordmark paired with the "cfan" character logo image.
- Interface copy is simple and functional; deployment caveats are explained honestly in-app (e.g., transport server requirement).

## Visual design & UX direction

- Blue and white theme throughout; all text white.
- Layout now follows the "fern" reference composition (not its branding): compact top browser chrome, dark left tab rail, centered cursive Fanny lockup with the character image, rounded search bar, and a circular shortcut dock. Prior card-heavy home screen was replaced with this sparse browser-canvas style.
- Collapsible sidebar with a close control plus a way to reopen; Chrome Web Store button at top, extension manager shelf in the workspace.
- Icons via lucide-react; Tailwind styling; `@/` path alias.
- Responsive on desktop and mobile; linting, type checking, and production build pass.

## Decisions, constraints & rationale

- Framework: vite-react (Tailwind + lucide-react per `.bolt/prompt`).
- Fern reference guides layout/aesthetics only — Fern's logo/branding explicitly excluded; Fanny's own branding preserved.
- Engine switch is an explicit setting, not a hardcode: Scramjet default, Ultraviolet optional.
- Realistic constraint acknowledged: Scramjet/Ultraviolet require a separate HTTPS transport/service-worker proxy server; Netlify serves the UI shell only, with deployment notes embedded in-app.
- Netlify config: build command `npm run build`, publish directory `dist`.

## Open questions & assumptions

- Extension support is UI-level; whether actual extension injection into proxied pages is expected/safe (browser pages cannot load arbitrary Chrome extensions) is unresolved.
- Transport backend (hosting, URL, protocol) undecided; proxy browsing won't fully function until wired up.
- No authentication requirements identified so far.