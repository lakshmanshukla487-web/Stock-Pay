"""Starts Stock Pay.   python run.py

The first run creates a private Python environment, installs what is needed,
builds the website, sets up the database and asks you to create the lender
account. Later runs just start the server.

    python run.py --port 8080      use another port
    python run.py --lan            let phones on the same Wi-Fi open it
    python run.py --rebuild        build the website again after changing it
    python run.py --test           run the backend tests
"""
import argparse
import os
import secrets
import shutil
import socket
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND, FRONTEND = ROOT / "backend", ROOT / "frontend"
VENV = ROOT / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def run(*cmd, cwd=BACKEND, env=None):
    try:
        subprocess.run([str(c) for c in cmd], cwd=cwd, check=True, env={**os.environ, **(env or {})})
    except subprocess.CalledProcessError as exc:
        sys.exit(f"\nThis step failed: {' '.join(str(c) for c in cmd)}\nRead the message above, fix it and run again.")


def prepare_python():
    if sys.version_info < (3, 11):
        sys.exit("Stock Pay needs Python 3.11 or newer. Install it from python.org and run this again.")
    wanted = (BACKEND / "requirements.txt").read_text(encoding="utf-8")
    stamp = VENV / "installed.txt"
    if not PYTHON.exists():
        print("Creating a Python environment")
        run(sys.executable, "-m", "venv", VENV, cwd=ROOT)
    if not stamp.exists() or stamp.read_text(encoding="utf-8") != wanted:
        print("Installing Python packages")
        run(PYTHON, "-m", "pip", "install", "--quiet", "--disable-pip-version-check", "-r", "requirements.txt")
        stamp.write_text(wanted, encoding="utf-8")


def prepare_website(rebuild):
    if (FRONTEND / "dist" / "index.html").exists() and not rebuild:
        return
    npm = shutil.which("npm")
    if not npm:
        sys.exit("Building the website needs Node.js 20.19 or newer. Install it from nodejs.org and run this again.")
    if not (FRONTEND / "node_modules").exists():
        print("Installing website packages")
        run(npm, "ci", "--no-audit", "--no-fund", cwd=FRONTEND)
    print("Building the website")
    run(npm, "run", "build", cwd=FRONTEND)


def prepare_settings():
    env = BACKEND / ".env"
    if not env.exists():
        env.write_text(f"SECRET_KEY={secrets.token_urlsafe(50)}\nDEBUG=0\nHTTPS=0\n", encoding="utf-8")
        print("Created backend/.env with a fresh secret key")


def lan_address():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 80))
            return s.getsockname()[0]
        except OSError:
            return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--lan", action="store_true")
    ap.add_argument("--rebuild", action="store_true")
    ap.add_argument("--test", action="store_true")
    args = ap.parse_args()

    prepare_python()
    prepare_settings()
    if args.test:
        run(PYTHON, "manage.py", "test")
        return
    prepare_website(args.rebuild)
    run(PYTHON, "manage.py", "migrate", "--verbosity", "0")
    run(PYTHON, "manage.py", "create_lender", "--if-none")

    hosts, env = ["localhost", "127.0.0.1"], {}
    print(f"\nStock Pay is running at http://localhost:{args.port}")
    if args.lan:
        ip = lan_address()
        if ip:
            hosts.append(ip)
            print(f"On phones on this Wi-Fi: http://{ip}:{args.port}")
            print("Phone browsers block the camera on this address, so use a photo of the QR or type the UPI ID.")
    env["ALLOWED_HOSTS"] = ",".join(hosts)
    print("Press Ctrl+C to stop.\n")
    try:
        run(PYTHON, "-m", "waitress", f"--listen={'0.0.0.0' if args.lan else '127.0.0.1'}:{args.port}",
            "--threads=8", "config.wsgi:application", env=env)
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
