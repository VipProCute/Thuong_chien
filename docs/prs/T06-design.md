T06 UI design system and M1 screen mockups
Scope: docs/design/ (tokens.css, components.css, README.md, screens/00-06, assets/)
What: War-room look (ink navy HUD, warm paper, jade primary, amber attention, vermilion stock-out), Be Vietnam Pro, tc- component classes with all states, 7 static screens (setup map, DMS, ERP, HRMS, report, phone DMS, component gallery). GDD 3 gating applied: generic price index at 0 star, per-SKU price / wage / auto-replenishment shown locked with the star they need. Map has a raster art slot (1600x1120) over a 1000x700 viewBox for the Blender render.
Tests: coordinator viewed 01, 02 at 1440x900 and 06 at 390x844; designer's class check passes on every screen
Limits: 03 not re-viewed after the gating change; key handling and pin clicks described in README, not built (no JS); one inline onerror on the map art img
Worker: claude-sonnet-5-5 (Ponytail lite) - Reviewer: coordinator
