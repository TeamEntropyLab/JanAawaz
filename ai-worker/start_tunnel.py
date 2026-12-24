"""Run the models on THIS computer and share them through a Cloudflare quick tunnel.

    python start_tunnel.py          (Ctrl+C stops both)
"""
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENV = HERE / ".env"
PORT = os.getenv("PORT", "8000")
URL = re.compile(r"https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com")


def read_env() -> dict:
    values = {}
    for line in ENV.read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()
    return values


def prepare_env() -> dict:
    """Create .env if needed and fill in any missing secret, so the tunnel is never open unprotected."""
    if not ENV.exists():
        ENV.write_text((HERE / ".env.example").read_text(encoding="utf-8"), encoding="utf-8")
    text = ENV.read_text(encoding="utf-8")
    for key, size in (("AI_WORKER_API_KEY", 32), ("PHONE_HASH_PEPPER", 32), ("OFFICER_PASSCODE", 9)):
        if not read_env().get(key):
            line = f"{key}={secrets.token_urlsafe(size)}"
            text, found = re.subn(rf"(?m)^{key}=.*$", lambda _: line, text)
            if not found:
                text = text.rstrip("\n") + "\n" + line + "\n"
            ENV.write_text(text, encoding="utf-8")
    return read_env()


def healthy() -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=2) as response:
            return response.status == 200
    except OSError:
        return False


def main():
    if not shutil.which("cloudflared"):
        sys.exit("cloudflared is not installed. See TUNNEL.md, step 1.")
    env = prepare_env()
    if not env.get("HF_TOKEN"):
        print("Note: HF_TOKEN is empty in .env. Voice transcription fails unless the model is already cached.")
    if not (env.get("SUPABASE_URL") and env.get("SUPABASE_SECRET_KEY")):
        print("WARNING: no Supabase values in .env. Reports will be LOST when this stops.")
    if env.get("OTP_MODE") != "mock":
        print("WARNING: OTP_MODE=mock is missing in .env, so nobody can sign in.")
    if healthy():
        sys.exit(f"Something is already running on port {PORT}. Stop it first.")

    processes = [subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", PORT], cwd=HERE)]
    try:
        for _ in range(120):
            if healthy():
                break
            if processes[0].poll() is not None:
                sys.exit("The worker stopped. Read the error printed above.")
            time.sleep(1)
        else:
            sys.exit("The worker did not start within 2 minutes.")

        tunnel = subprocess.Popen(
            ["cloudflared", "tunnel", "--url", f"http://127.0.0.1:{PORT}"],
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
        processes.append(tunnel)

        def watch():
            shown = False
            for line in tunnel.stdout:  # keep draining so cloudflared never blocks
                match = URL.search(line)
                if match and not shown:
                    shown = True
                    print("\n" + "=" * 70)
                    print("Send these two lines PRIVATELY to teammates (Frontend/.env.local):\n")
                    print(f"API_BASE_URL={match.group()}")
                    print(f"AI_WORKER_API_KEY={env['AI_WORKER_API_KEY']}")
                    print(f"\nOfficer passcode: {env['OFFICER_PASSCODE']}")
                    print("=" * 70 + "\nKeep this window open. Ctrl+C stops the worker and the tunnel.\n")
                elif not shown and (" ERR " in line or "failed" in line.lower()):
                    print(line.rstrip())

        threading.Thread(target=watch, daemon=True).start()
        while all(p.poll() is None for p in processes):
            time.sleep(1)
        print("The worker or the tunnel stopped.")
    except KeyboardInterrupt:
        print("\nStopping.")
    finally:
        for process in processes:
            process.terminate()


if __name__ == "__main__":
    main()
