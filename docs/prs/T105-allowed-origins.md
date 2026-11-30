T105 Allow the web app's origin behind a proxy (fix for T101 Origin check)
Scope: server/src/{app,main}.ts, server/test/hardening.test.ts, render.yaml
What: Found in the browser smoke: T101's Origin check returned 403 for every POST from the web app, because it reaches the API through a proxy (Vite in dev, Render rewrite in prod) so Origin never matches Host. ServerDeps gets allowedOrigins; main.ts reads TC_ALLOWED_ORIGINS (dev default http://localhost:5173 and 127.0.0.1:5173, prod default none); render.yaml sets it to the tc-web origin.
Tests: hardening 7 passed (new: configured origin allowed, other port denied); server typecheck clean; browser: create room works again.
Worker: Claude Opus (coordinator)
