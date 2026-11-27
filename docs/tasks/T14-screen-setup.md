# T14 — Setup screen: choose region and category (route `setup`, mockup `docs/design/screens/01-setup-map.html`)

Follow `docs/tasks/SCREEN-RULES.md`. GDD §4.1 (182–202), §9 "Góc nhìn thành phố" (776).

- City map: three layers exactly as the mockup — flat SVG base, `<img className="tc-map__art" src="/assets/an-phu-map.png" alt="">` (hide on error via React state, not inline onerror), interactive SVG with region polygons and outlet pins from `content.regions/clusters/outlets` positions (1000×700 viewBox, see README table). Locked regions (`open: false`) are visible but not selectable, with the lock look.
- Tap/click or keyboard (Tab + Enter) a region → side panel with its public stats (households, outlet count, weekly rent) and market-trait card as in the mockup.
- Category picker under the map: `content.categories`, one selected.
- "Sẵn sàng" calls `startMatch(view.state.matchId, { regionId, categoryId })` from `apps/web/src/api/client.ts`, then `props.refresh()`. Disabled until both are chosen; shows pending state; shows the API error message inline on failure.
- Competitor positions are NOT shown before start (GDD: revealed only after everyone has chosen).
- Selectors to test: open-region filter, pin positions → percent coordinates inside the 1000×700 frame, the "ready enabled" rule.
