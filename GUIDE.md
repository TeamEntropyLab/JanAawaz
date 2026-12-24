# JanAawaz: step-by-step guide

## A. Run it

**1. Get access to the speech model (once).** Sign in to Hugging Face, open
`huggingface.co/DOAIxILPRL-KU/nepalienglish-codemix-model-small`, accept the conditions, and create a read token.

**2. Start the worker (Python 3.10+).**

    cd ai-worker
    python -m venv .venv
    source .venv/bin/activate          # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    cp .env.example .env               # set HF_TOKEN and OFFICER_PASSCODE
    python -m unittest discover tests  # should end with OK
    python scripts/download_models.py  # about 1 GB for speech, plus the embedding model
    uvicorn main:app --host 127.0.0.1 --port 8000

Use one worker only, because data is held in memory.

**3. Start the frontend (second terminal).**

    cd Frontend
    npm install                        # not "npm ci": the map library changed
    cp .env.example .env.local
    npm run typecheck
    npm run dev

**4. Open** http://localhost:3000 (citizen) and http://localhost:3000/officer (officer).

## B. How a complaint travels
1. The citizen enters a Nepali mobile number. The demo code is **111111** (no SMS is sent).
2. They record (or type). The browser sends the raw audio to `/complaints/transcribe`. It is decoded in memory,
   cut into pieces of 30 s or less, transcribed, and discarded.
3. The model writes what was said, in mixed Nepali and English. It does not translate. The citizen can correct the text.
4. They tap the Leaflet map (Nepal only) or use their location. That gives latitude and longitude.
5. The review screen calls `/complaints/duplicates` and shows nearby similar issues.
6. On submit the worker picks category and severity from the keyword list, makes the embedding, applies the
   merge rule (FORMULAS.md) and returns a Research ID. The citizen's "same" or "different" answer chooses among
   valid matches but never overrides the rule.
7. The citizen follows progress with the Research ID.

## C. Officer
1. Sign in with `OFFICER_PASSCODE` (if unset, a temporary one is printed in the worker's log).
2. **Queue:** urgent issues are on top, with a red border. The list refreshes every 8 seconds.
3. Click an issue to see its arithmetic, every report in it, matched keywords, distance and similarity.
4. **Unmerge** takes one report out; the others stay together. **Undo last move** puts it back.
5. **Merge this issue into** joins two issues by hand, even if the automatic rule would not.
6. **Save status** applies to every report in the issue. Resolved or rejected issues move to "closed",
   and new reports no longer join them. To reopen one, set "under review" or "in progress".
7. **Keywords:** add, edit or delete. Open reports are re-scored and re-ordered at once; grouping is not changed.
8. **Formulas:** the rules with the values currently in use.

## D. Where to add the database
Everything is stored by `ai-worker/store.py`. The large comment at the top lists suggested tables, and the
keyword section marks each method with its query and leaves space for your code.
1. Write a class with the same methods as `MemoryStore`.
2. In `ai-worker/main.py`, change `store = MemoryStore()` to your class.
3. Move OTP codes and sessions (marked `SESSION STORE` in `service.py`) to the database or Redis.
4. Set a fixed `PHONE_HASH_PEPPER`, or one person will look like a different person after a restart.
5. `Service` holds one lock in one process. Before running several workers, make merge and unmerge database transactions.
6. `_groups()` reads every report each time. With many reports, query by `group_id` and pre-filter by location.

## E. Before real use
- Replace the demo OTP with an SMS provider, and the shared passcode with per-officer accounts.
- The similarity threshold 0.72 is a starting value. Test it on real code-mixed complaints.
- Keyword matching does not understand negation: "no fire" still counts as fire. Officers should read urgent items.
- The Nepal outline is approximate. Use an official boundary file if the exact border matters.
- OpenStreetMap's public tile server has a usage policy; set `NEXT_PUBLIC_TILE_URL` to your own provider.
- Set `AI_WORKER_API_KEY` (same value in both env files) before exposing the worker through a tunnel.
