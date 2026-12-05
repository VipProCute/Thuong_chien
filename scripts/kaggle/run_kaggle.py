"""Run a heavy npm command on a free Kaggle CPU notebook (4 cores, 12 h), like scripts/modal/tune_npc.py.

    TC_REF=<sha> python scripts/kaggle/run_kaggle.py push --label seat-par --cmd "npm run experiment -w packages/test-harness -- seat-par --seeds 1"
    python scripts/kaggle/run_kaggle.py status --label seat-par [--ref <sha>]
    python scripts/kaggle/run_kaggle.py fetch  --label seat-par [--ref <sha>] --out <dir>

Pushes a PRIVATE script notebook `tc-<label>-<sha>` that clones $TC_REF (must already be on GitHub) from the repo,
installs Node 26.14.0 (or --node), runs `npm ci`, runs the command and leaves run.log + results/ in its output.
Needs the Kaggle CLI and the owner's token in ~/.kaggle/access_token.
shortcut: clones without auth, so the repo must be public; if it goes private, read a GITHUB_TOKEN Kaggle secret.
Kaggle's free tier is the budget: nothing here can spend money.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile

NODE = "26.14.0"
REPO = "https://github.com/VipProCute/Thuong_chien.git"
KERNEL = r'''
import os, signal, subprocess, threading, time
CMD, SHA, REPO = __CMD__, __SHA__, __REPO__
START = time.time()
BUDGET_S = 11 * 3600 + 15 * 60  # Kaggle kills at 12 h and then keeps no output; stop first so run.log and results/ survive
SRC = "/kaggle/tmp/repo"
subprocess.run(["git", "init", "-q", SRC], check=True)
subprocess.run(["git", "-C", SRC, "fetch", "-q", "--depth", "1", REPO, SHA], check=True)
subprocess.run(["git", "-C", SRC, "checkout", "-q", "FETCH_HEAD"], check=True)
node = "/kaggle/tmp/node-v__NODE__-linux-x64"
if not os.path.exists(node):
    subprocess.run(f"cd /kaggle/tmp && curl -fsSL https://nodejs.org/dist/v__NODE__/node-v__NODE__-linux-x64.tar.xz | tar -xJ", shell=True, check=True)
env = {**os.environ, "PATH": f"{node}/bin:" + os.environ["PATH"], "TC_THREADS": str(os.cpu_count() or 4)}
subprocess.run("npm ci --ignore-scripts --no-audit --no-fund", shell=True, cwd=SRC, env=env, check=True)
os.makedirs("/kaggle/working/results", exist_ok=True)
os.symlink("/kaggle/working/results", f"{SRC}/packages/test-harness/results")
with open("/kaggle/working/run.log", "w", encoding="utf-8") as log:
    log.write(f"=== {time.strftime('%Y-%m-%d %H:%M:%S')} {CMD} threads={env['TC_THREADS']}\n")
    proc = subprocess.Popen(CMD, shell=True, cwd=SRC, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
    def stop():
        log.write(f"=== time budget reached after {(time.time() - START) / 3600:.2f} h: stopping (partial output kept)\n"); log.flush()
        os.killpg(proc.pid, signal.SIGTERM)
    timer = threading.Timer(max(60, BUDGET_S - (time.time() - START)), stop)
    timer.daemon = True  # must not keep the kernel alive after the command ends
    timer.start()
    for line in proc.stdout:
        print(line, end="", flush=True)
        log.write(f"{time.strftime('%H:%M:%S')} {line}"); log.flush()
    log.write(f"=== exit {proc.wait()}\n")
'''


def sh(args, **kw):
    print("+", " ".join(args), file=sys.stderr)
    return subprocess.run(args, check=True, text=True, **kw)


def user():
    out = subprocess.run([sys.executable, "-m", "kaggle.cli", "config", "view"], capture_output=True, text=True).stdout
    for line in out.splitlines():
        if line.strip().startswith("- username:"):
            return line.split(":", 1)[1].strip()
    raise SystemExit("Kaggle username unknown: run `kaggle config view`")


def kaggle(*args):
    return sh([sys.executable, "-m", "kaggle.cli", *args])


def main():
    p = argparse.ArgumentParser()
    p.add_argument("action", choices=["push", "status", "fetch"])
    p.add_argument("--label", required=True)
    p.add_argument("--cmd")
    p.add_argument("--ref", default=os.environ.get("TC_REF", "HEAD"))
    p.add_argument("--out", default=".")
    p.add_argument("--node", default=NODE)  # runtime-upgrade evidence (R21 S8) without installing it locally
    a = p.parse_args()
    sha = subprocess.run(["git", "rev-parse", "--short", a.ref], capture_output=True, text=True, check=True).stdout.strip()
    owner = user()
    kernel = f"{owner}/tc-{a.label}-{sha}".lower()
    if a.action == "status":
        return kaggle("kernels", "status", kernel)
    if a.action == "fetch":
        os.makedirs(a.out, exist_ok=True)
        return kaggle("kernels", "output", kernel, "-p", a.out)
    if not a.cmd:
        raise SystemExit("--cmd is required for push")
    full = subprocess.run(["git", "rev-parse", a.ref], capture_output=True, text=True, check=True).stdout.strip()
    if subprocess.run(["git", "branch", "-r", "--contains", full], capture_output=True, text=True).stdout.strip() == "":
        raise SystemExit(f"{sha} is not on GitHub yet: push it first")
    with tempfile.TemporaryDirectory() as tmp:
        kd = os.path.join(tmp, "kernel"); os.makedirs(kd)
        open(os.path.join(kd, "run.py"), "w", encoding="utf-8").write(KERNEL.replace("__CMD__", repr(a.cmd)).replace("__SHA__", repr(full)).replace("__REPO__", repr(REPO)).replace("__NODE__", a.node))
        json.dump({"id": kernel, "title": f"tc-{a.label}-{sha}", "code_file": "run.py", "language": "python",
                   "kernel_type": "script", "is_private": True, "enable_gpu": False, "enable_internet": True,
                   "dataset_sources": [], "competition_sources": [], "kernel_sources": []},
                  open(os.path.join(kd, "kernel-metadata.json"), "w"))
        kaggle("kernels", "push", "-p", kd)
    print(f"kernel {kernel}: python scripts/kaggle/run_kaggle.py status --label {a.label} --ref {sha}")


if __name__ == "__main__":
    main()
