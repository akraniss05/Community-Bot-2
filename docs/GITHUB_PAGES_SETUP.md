# LiveryLab: GitHub Pages + DBase

## Architecture (current)
- https://livery-lab.app – original public site AND original dashboard frontend on GitHub Pages.
- https://livery-lab.app/dashboard/ – server selection and modules. Server and module identifiers are client-side query parameters, so GitHub Pages can serve all routes.
- https://livery-lab.app/invite/ – public bot invitation.
- https://public-api.livery-lab.app – HTTPS API and Discord OAuth callback, connected to DBase. This is not a second website.
- DBase runs the Discord bot and API; PostgreSQL (Neon) and Redis (Upstash) remain unchanged.
- The API permits credentialed CORS only from https://livery-lab.app. OAuth state, sessions, CSRF and ticket-only approval remain server-side.

## 1. GitHub Pages
https://github.com/akraniss05/Community-Bot-2/settings/pages
Source: GitHub Actions. Custom domain: livery-lab.app. Enforce HTTPS. Existing GitHub Pages DNS A records at @ and www CNAME stay unchanged. Do not assign the API hostname to GitHub.
The old dashboard.livery-lab.app subdomain is no longer needed for frontend navigation.

## 2. DBase variables
Keep your existing Discord credentials, owner and support guild IDs, PostgreSQL, Redis and encryption/session keys unchanged. Replace the old PUBLIC_URL entry (do not duplicate it) and add FRONTEND_URL:
```dotenv
PUBLIC_URL=https://public-api.livery-lab.app
FRONTEND_URL=https://livery-lab.app
```
The root Dockerfile already supplies these defaults but existing DBase variables override them. The default internal API port is 4000, and the optional existing Next server listens on 3000. No production secrets go in GitHub.

## 3. Expose only the API
Option A: if DBase provides a public HTTPS reverse proxy, map public-api.livery-lab.app to the container's port 3000, which proxies /api internally. Use the actual provider-supplied DNS target. Do not guess its IP.
Option B: if DBase allows outgoing TCP port 7844, use the built-in optional Cloudflare connector. At https://one.dash.cloudflare.com/ create a remotely managed Cloudflared tunnel in Networks / Connectors / Tunnels. Name it LiveryLab-API. Select Docker. Copy only the tunnel token into a private DBase environment variable called TUNNEL_TOKEN. In the tunnel's public application route choose subdomain api, domain livery-lab.app, service type HTTP, URL 127.0.0.1:4000. Cloudflare creates the API DNS record automatically. Do not attach Cloudflare Access authentication to the public Discord OAuth/API route; the app already has authentication. Do not cache API responses at Cloudflare. Do not expose PostgreSQL or Redis through the tunnel.
Redeploy DBase with the root Dockerfile. The tunnel connector starts only when TUNNEL_TOKEN is set, and uses outbound HTTP/2. If the provider blocks port 7844, the tunnel cannot connect; contact DBase for a public HTTPS endpoint. No Render service is required.
Verify https://public-api.livery-lab.app/api/public/status before testing login.

## 4. Discord OAuth2
In the application at https://discord.com/developers/applications add https://public-api.livery-lab.app/api/auth/callback under OAuth2 Redirects.
The frontend initiates authentication against the API, which redirects back to the static frontend after login.
Keep the bot public and enable Server Members and Message Content intents as required.
To make the invite independent of API connectivity, add the public application ID (not the secret/token) as repository Actions variable DISCORD_CLIENT_ID at https://github.com/akraniss05/Community-Bot-2/settings/variables/actions. Run the Pages workflow again. If absent, the invite page obtains the URL from /api/public/config once the API is reachable.

## 5. Ticket approval
OWNER_DISCORD_IDS automatically unlocks the operator. Other users remain pending. Configure SUPPORT_GUILD_ID and a ticket category exactly named Dashboard-Freigabe in the integrated ticket module. Authorized admins approve from /admin/ using the actual open ticket channel link. Tickets must belong to the applicant and official support server. No approval based on an arbitrary link or third-party ticket system.

## 6. Verification
Check GitHub Actions for the static export and CI. Then test the public pages, API status, Discord login, owner rights, a non-owner ticket request and server configuration on a test guild. Static build success does not prove that the private DBase deployment, Cloudflare tunnel or real Discord login works.


## DBase deployment update
The root Dockerfile now serves Fastify directly on PORT=3000, without a second Next.js server or Cloudflare Tunnel. The private Redis process is local by default (REDIS_MODE=local); old REDIS_URL values are ignored in this mode. This Redis is only used for ephemeral messages and bot status; PostgreSQL remains the durable database. Keep your existing PostgreSQL and Discord credentials. External Redis is optional via REDIS_MODE=external with a correct REDIS_URL. Configure the provider's existing HTTPS proxy to port 3000. Bot failure no longer takes the API down; logs include [DATABASE], [REDIS], [API] and [BOT] startup markers. Use a single DBase container, not multiple replicas. START_BOT defaults to true.
