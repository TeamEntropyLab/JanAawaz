# Cloudflare Tunnel Setup

Share your local JanAawaz backend with teammates via Cloudflare Tunnel (a quick tunnel that requires no configuration).

This is optional and only needed when:
- You want teammates to test your backend without cloning the repo
- You're hosting the AI models locally and want remote access
- You're developing and need to share a temporary public URL

**Prerequisites:**

- Backend is running on `localhost:8000`
- Cloudflare CLI tool (`cloudflared`) is installed

## Step 1: Install Cloudflare CLI

**Windows (PowerShell):**

```powershell
# Using Windows Package Manager (winget)
winget install Cloudflare.cloudflared

# Or download directly from:
# https://github.com/cloudflare/cloudflared/releases
```

**macOS:**

```bash
brew install cloudflare/cloudflare/cloudflared
```

**Linux:**

```bash
# Ubuntu/Debian
sudo apt-get install cloudflared

# Or download directly from:
# https://github.com/cloudflare/cloudflared/releases
```

**Verify installation:**

```bash
cloudflared --version
```

## Step 2: Start the Backend with Tunnel

From the `ai-worker/` directory:

```bash
python start_tunnel.py
```

**What this does:**

1. Starts the FastAPI backend on `localhost:8000`
2. Waits for it to be healthy (~10 seconds)
3. Launches Cloudflare quick tunnel
4. Displays the public URL (looks like: `https://abc123def456.trycloudflare.com`)
5. Shows the API key to give teammates

**Expected output:**

```
No database configured: data is kept in memory and LOST on restart
OFFICER_PASSCODE is not set. Temporary officer passcode: ZGkfxoysLTC1
AI_WORKER_API_KEY is empty: do not expose this service publicly

[waiting for backend to start...]

======================================================================
Send these two lines PRIVATELY to teammates (Frontend/.env.local):

API_BASE_URL=https://abc123def456.trycloudflare.com
AI_WORKER_API_KEY=your-api-key-here

Officer passcode: ZGkfxoysLTC1
======================================================================
Keep this window open. Ctrl+C stops the worker and the tunnel.
```

## Step 3: Share with Teammates

**Send privately (not in Slack/email permanently):**

1. `API_BASE_URL` — the tunnel URL (changes each time you restart)
2. `AI_WORKER_API_KEY` — the API key (also shown in backend logs)
3. `OFFICER_PASSCODE` — the officer console passcode

**Teammates configure their `Frontend/.env.local`:**

```env
API_BASE_URL=https://abc123def456.trycloudflare.com
AI_WORKER_API_KEY=your-api-key-here
```

Then restart the frontend: `npm run dev`

## Important Notes

**URL changes on restart:**
- Each time you run `python start_tunnel.py`, you get a NEW tunnel URL
- Teammates must update `API_BASE_URL` in their `.env.local` after you restart
- For permanent URLs, use Cloudflare Tunnel named tunnels (requires Cloudflare account)

**Keep the terminal open:**
- The tunnel keeps running in that terminal window
- Closing it disconnects all teammates
- Ctrl+C gracefully stops both backend and tunnel

**Security:**
- Never commit credentials to git
- The tunnel URL is public but requires the API key
- API key is generated randomly each run (unless set in `.env`)
- For production, use proper authentication and HTTPS

**Troubleshooting:**

| Issue | Solution |
|-------|----------|
| "cloudflared is not installed" | Install Cloudflare CLI (see Step 1) |
| "Port 8000 already in use" | Stop the existing backend or use a different port |
| "The worker did not start within 2 minutes" | Backend startup failed; check Python errors above |
| Tunnel connection drops | Restart `python start_tunnel.py` and share new URL |
| Teammates can't connect | Verify API key matches between `.env` files, check network firewall |

## Alternative: Permanent Cloudflare Tunnel

For a persistent tunnel URL that survives restarts, set up a named tunnel:

1. Create Cloudflare account and domain
2. Configure named tunnel in Cloudflare dashboard
3. Update `start_tunnel.py` to use named tunnel instead of quick tunnel

This is not covered here—refer to [Cloudflare Tunnel documentation](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/deploy-tunnels/).

## See Also

- `ai-worker/README.md` — Backend setup and configuration
- `docs/LOCAL_DEVELOPMENT.md` — Local development without tunnel
- `docs/ENVIRONMENT_VARIABLES.md` — Configuration reference
