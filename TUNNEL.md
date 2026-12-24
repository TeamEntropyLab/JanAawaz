# Run the models on your laptop, share them by tunnel

Only your laptop needs Python and the models. Teammates run just the website (Node.js).

## Part 1: put it on a new branch (you, once)

    git clone <your-repo-url>
    cd <repo-folder>
    git checkout -b local-models-tunnel

Remove the old versions of the two folders, so deleted files do not linger:

    git rm -r -q ai-worker Frontend

If your folders have other names, use those. Then unzip `janaawaz-tunnel-branch.zip` into the repo folder.
Refresh the lock file (the map library changed) and check the code:

    cd Frontend
    npm install
    npm run typecheck
    cd ..

Commit and push:

    git add -A
    git status          # no .env, .env.local, .venv or node_modules may be listed
    git commit -m "Run models locally and share through Cloudflare tunnel"
    git push -u origin local-models-tunnel

## Part 2: your laptop

**1. Install cloudflared** (once).

- Windows: `winget install --id Cloudflare.cloudflared`
- macOS: `brew install cloudflared`
- Linux: download from Cloudflare's "cloudflared downloads" page.

Open a new terminal afterwards and check `cloudflared --version`.

**2. Install the worker** (once).

    cd ai-worker
    python -m venv .venv
    source .venv/bin/activate        # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    cp .env.example .env             # Windows: copy .env.example .env

**3. Add your Hugging Face token.** Accept the terms on the model page
(`huggingface.co/DOAIxILPRL-KU/nepalienglish-codemix-model-small`), create a read token,
and set `HF_TOKEN=` in `ai-worker/.env`. Then download the models:

    python scripts/download_models.py

**4. Start** (every time):

    python start_tunnel.py

It creates any missing secrets, starts the worker, opens the tunnel and prints two lines to share.

## Part 3: teammates

    git clone <your-repo-url>
    cd <repo-folder>
    git checkout local-models-tunnel
    cd Frontend
    npm install
    cp .env.example .env.local       # Windows: copy .env.example .env.local

Paste your two lines into `.env.local`, then run `npm run dev` and open http://localhost:3000
(officer console: `/officer`).

## Good to know
- Your laptop must stay on, awake and online while others use it.
- The URL changes every time you restart. Send the new one; they update `.env.local` and restart `npm run dev`.
- Never commit `.env` or `.env.local`, and do not post the key in the repo, issues or a group that outsiders can read.
- Everyone shares one set of reports and keywords, and it resets when you stop the worker.
- Recordings and complaints travel through Cloudflare to your laptop. Use test data.
- A request that takes more than about 100 seconds is cut off by Cloudflare. Keep recordings short on a slow laptop.
- For an address that never changes, set up a "named tunnel" (needs a domain on Cloudflare).
