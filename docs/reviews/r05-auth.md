# R05 — email login and my matches security review

Static review of the working tree. Scenarios below are derived from the code, not reproduced against a deployment; no tests were run. Severity reflects impact and stated prerequisites. Line references are to this working tree.

## Findings

### R05-01 — High: login CSRF can give an attacker the victim's seats

**Location:** `server/src/app.ts:303-320`, `server/src/app.ts:277`.

An attacker requests a link for an email they control and gets a victim to navigate to it. Verification is a GET and is not bound to the requesting browser. The victim's `SameSite=Lax` owner cookie accompanies a top-level navigation. If the attacker's account has no owner yet, verification adopts that cookie's owner ID; the attacker can later authenticate with their own email and recover the victim's matches and PvP seats. An owner can also be adopted by another account because ownership is not checked for an existing account association.

**Smallest fix:** Bind the login flow to an unguessable nonce set in the initiating browser, require an intentional confirmation POST before consuming the token, and never adopt an owner already associated with another account without an authenticated, explicit transfer. Define account switching and anonymous-save adoption together; test cross-site navigation and two accounts sharing a browser.

### R05-02 — High: logout and session expiry do not revoke match access

**Location:** `server/src/app.ts:132-143`, `server/src/app.ts:169-173`, `server/src/app.ts:277`, `server/src/app.ts:324-335`; `server/src/auth-store.ts:5-6,51-56`.

Logout deletes and clears only the session cookie; the one-year owner cookie remains. Listing and match authorization trust that owner cookie without checking the session. On a shared browser, the next user can list and play the signed-out user's matches; access likewise persists after the 30-day session expires. A copied owner cookie also remains usable after logout, so clearing the browser cookie alone is insufficient revocation.

**Smallest fix:** Clear the owner cookie at logout and require a valid session mapped to the owner for account-owned matches, including listing and all match/room operations. Preserve anonymous play through a distinct, explicitly scoped anonymous-owner path; test logout, expiry, copied cookies, and anonymous adoption.

### R05-03 — High: missing public URL permits magic-link host injection

**Location:** `server/src/app.ts:82-87,287-297`; `server/src/main.ts:19-21`; `render.yaml:28-29`.

If `TC_PUBLIC_URL` is absent, the link uses the request Origin or, when absent, its Host. A direct client can omit Origin and supply an attacker-controlled Host while requesting a victim's email. If the deployment accepts or forwards that Host and the victim opens the message, the attacker receives the token and can redeem it. The application does not validate the fallback host; actual proxy routing was not verified. Deployment instructions ask for the variable, but startup does not enforce it.

**Smallest fix:** Require a validated, fixed HTTPS public URL at production startup and build emailed links only from that configured value. Never use request headers for production login URLs; verify proxy Host handling separately.

### R05-04 — Medium: unsolicited requests invalidate existing login links

**Location:** `server/src/auth-store.ts:20-27`; `server/src/app.ts:100-101,287-299`.

Anyone who knows an address can request up to five links per 15-minute window. Each request deletes the previous unused token, so a victim's already-delivered link stops working and the attacker can exhaust the victim's address quota. Deletion occurs before mail delivery, so even a failed send invalidates the previous link. The same endpoint can send unwanted mail.

**Smallest fix:** Allow a small bounded set of unexpired, independently single-use links rather than invalidating an existing usable link on request or delivery failure; add a conservative per-address resend cooldown and abuse controls. Test failed delivery and unsolicited repeated requests.

### R05-05 — Medium: mail limits are process-local and evict active counters

**Location:** `server/src/app.ts:95-101,290-292`; `server/src/limits.ts:2-5,10-23`.

Counters reset on restart and are independent across replicas. At 10,000 keys the limiter evicts its oldest entry even when still active. An attacker with enough distributed IPs and distinct addresses can evict a target's counter and resume sending, weakening mail-bomb and provider-cost protections.

**Smallest fix:** Use a shared atomic expiry-based limiter and a global mail-send budget; do not evict unexpired counters to admit arbitrary new keys. Reject or suppress sends safely at capacity and test multiple instances and capacity.

### R05-06 — Medium: link scanners can consume a login before the user

**Location:** `server/src/auth.ts:30-31`; `server/src/app.ts:303-322`.

An email security scanner that follows the link performs the consuming GET. The recipient subsequently sees a used-link result and cannot sign in with that email. This can happen without an attacker.

**Smallest fix:** Make GET render a non-consuming confirmation page and consume on an intentional, CSRF-protected POST. Coordinate with browser binding in R05-01 and test a scanner GET followed by the user's confirmation.

### R05-07 — Low: per-address throttling reveals recent login-request activity

**Location:** `server/src/app.ts:100-101,287-301`.

A requester gets a 429 when the address has exhausted its quota, regardless of requester IP, revealing that requests for that address recently occurred. This is not proof that an account exists: both new and existing addresses follow the same request path.

**Smallest fix:** Return a generic accepted response for address-specific throttling while silently suppressing delivery; keep explicit 429 responses for requester-IP/global limits and avoid a distinguishable timing path.

### R05-08 — Low: Origin check compares host without scheme

**Location:** `server/src/app.ts:82-87`.

The fallback compares `URL(origin).host` to the Host header, so `http://example.com` can pass for an HTTPS API at the same host and port. An attacker able to serve or intercept the HTTP origin can thereby pass this check. Requests with no Origin are deliberately allowed, so this hook is not authentication for non-browser clients.

**Smallest fix:** Compare complete, explicitly configured trusted origins including scheme and port, and document an intentional policy for missing Origin. Test the HTTP/HTTPS mismatch behind the actual proxy.

## Other checks

- Login and session tokens use 32 random bytes; stored tokens are SHA-256 hashes, not bearer values (`server/src/auth.ts:18-28`, `server/src/auth-store.ts:20-27,44-47`). Login expiry is 15 minutes; session expiry is 30 days. Token verification uses `timingSafeEqual` after a hash lookup (`server/src/auth.ts:41-52`). The lookup itself is not constant-time, but high-entropy tokens make guessing infeasible.
- Token consumption and owner assignment run in one transaction (`server/src/app.ts:307-316`); SQLite uses `BEGIN IMMEDIATE` and PostgreSQL uses a transaction advisory lock (`server/src/db.ts:48-53,93-103`). Concurrent verification through these adapters is serialized, provided all writers use that locking protocol. No concurrent test was run here.
- Verification mints a new random session rather than adopting a client-supplied session token (`server/src/auth-store.ts:44-48`); owner-cookie adoption has the separate fixation/CSRF problem in R05-01. Production cookie names use `__Host-`, Secure, HttpOnly, Path=/ and SameSite=Lax; development names omit Secure (`server/src/app.ts:73-79,277,319-320`).
- The development console mailer logs the complete live link and a masked email domain (`server/src/mailer-resend.ts:23-33`). Production fails startup when mail configuration is missing instead of using that fallback, assuming `NODE_ENV=production`; dev logs must be treated as secrets and must not be used for real accounts. The Resend mailer does not itself log message content, but external mail, proxy and access-log handling was not verified.
- The request path does not look up accounts, so there is no direct known-versus-unknown account response or database timing branch; provider timing and delivery failure differences were not measured. R05-07 concerns request activity, not account existence.
- Verify redirects only to fixed relative paths with a constrained result (`server/src/app.ts:303-322`); no user-controlled open redirect was found.
- Without a validly shaped owner cookie `/api/my/matches` returns an empty list; its query filters PvE ownership and PvP seats by that cookie (`server/src/app.ts:132-145`). No cross-owner query leak was found apart from the owner credential/adoption issues above. The web auth client uses same-origin API calls with credentials (`apps/web/src/api/client.ts:66-71,102-123`).

## Fix before go-live — ranked

1. Prevent login CSRF and unauthorized owner adoption (R05-01).
2. Enforce session-backed access to account-owned matches and complete logout/revocation (R05-02).
3. Require a fixed validated production public URL and verify proxy host handling (R05-03).
4. Make login confirmation scanner-safe (R05-06), coordinated with R05-01.
5. Protect existing links and strengthen shared mail-abuse limits (R05-04, R05-05).
6. Hide address-specific throttle state and enforce full-origin comparison (R05-07, R05-08).
