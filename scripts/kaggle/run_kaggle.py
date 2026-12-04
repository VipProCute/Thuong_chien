"""Run a heavy npm command on a free Kaggle CPU notebook (4 cores, 12 h), like scripts/modal/tune_npc.py.

    TC_REF=<sha> python scripts/kaggle/run_kaggle.py push --label seat-par --cmd "npm run experiment -w packages/test-harness -- seat-par --seeds 1"
    python scripts/kaggle/run_kaggle.py status --label seat-par [--ref <sha>]
    python scripts/kaggle/run_kaggle.py fetch  --label seat-par [--ref <sha>] --out <dir>

Ships `git archive $TC_REF` (never the working tree) as a PRIVATE Kaggle dataset `tc-src-<sha>`, then pushes a
PRIVATE script notebook `tc-<label>-<sha>` that installs Node 25.0.0, runs `npm ci`, runs the command and leaves
run.log + results/ in its output. Needs the Kaggle CLI and the owner's token in ~/.kaggle/access_token.
Kaggle's free tier is the budget: nothing here can spend money.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import time

NODE = "25.0.0"
KERNEL = r'''
import glob, os, shutil, subprocess, tarfile, time
CMD = __CMD__
SRC = "/kaggle/tmp/repo"
os.makedirs(SRC, exist_ok=True)
archives = glob.glob("/kaggle/input/**/src.tar", recursive=True)
if archives:
    with tarfile.open(archives[0]) as tar: tar.extractall(SRC, filter="data")
else:  # Kaggle may unpack the archive on upload
    pkg = glob.glob("/kaggle/input/**/package.json", recursive=True)
    shutil.copytree(os.path.dirname(min(pkg, key=len)), SRC, dirs_exist_ok=True)
node = "/kaggle/tmp/node-v__NODE__-linux-x64"
if not os.path.exists(node):
    subprocess.run(f"cd /kaggle/tmp && curl -fsSL https://nodejs.org/dist/v__NODE__/node-v__NODE__-linux-x64.tar.xz | tar -xJ", shell=True, check=True)
env = {**os.environ, "PATH": f"{node}/bin:" + os.environ["PATH"], "TC_THREADS": str(os.cpu_count() or 4)}
subprocess.run("npm ci --ignore-scripts --no-audit --no-fund", shell=True, cwd=SRC, env=env, check=True)
os.makedirs("/kaggle/working/results", exist_ok=True)
os.symlink("/kaggle/working/results", f"{SRC}/packages/test-harness/results")
with open("/kaggle/working/run.log", "w", encoding="utf-8") as log:
    log.write(f"=== {time.strftime('%Y-%m-%d %H:%M:%S')} {CMD} threads={env['TC_THREADS']}\n")
    proc = subprocess.Popen(CMD, shell=True, cwd=SRC, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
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
    dataset = f"{owner}/tc-src-{sha}"
    with tempfile.TemporaryDirectory() as tmp:
        ds = os.path.join(tmp, "ds"); os.makedirs(ds)
        with open(os.path.join(ds, "src.tar"), "wb") as f:
            f.write(subprocess.run(["git", "archive", "--format=tar", a.ref], capture_output=True, check=True).stdout)
        json.dump({"title": f"tc-src-{sha}", "id": dataset, "licenses": [{"name": "CC0-1.0"}]}, open(os.path.join(ds, "dataset-metadata.json"), "w"))
        exists = subprocess.run([sys.executable, "-m", "kaggle.cli", "datasets", "status", dataset], capture_output=True, text=True)
        if "ready" not in exists.stdout.lower():
            kaggle("datasets", "create", "-p", ds)  # private unless --public
        for _ in range(60):  # a notebook pushed before the dataset is ready silently loses its input
            status = subprocess.run([sys.executable, "-m", "kaggle.cli", "datasets", "status", dataset], capture_output=True, text=True)
            if "ready" in status.stdout.lower():
                break
            time.sleep(10)
        else:
            raise SystemExit(f"dataset {dataset} not ready after 10 minutes")
        kd = os.path.join(tmp, "kernel"); os.makedirs(kd)
        open(os.path.join(kd, "run.py"), "w", encoding="utf-8").write(KERNEL.replace("__CMD__", repr(a.cmd)).replace("__NODE__", NODE))
        json.dump({"id": kernel, "title": f"tc-{a.label}-{sha}", "code_file": "run.py", "language": "python",
                   "kernel_type": "script", "is_private": True, "enable_gpu": False, "enable_internet": True,
                   "dataset_sources": [dataset], "competition_sources": [], "kernel_sources": []},
                  open(os.path.join(kd, "kernel-metadata.json"), "w"))
        kaggle("kernels", "push", "-p", kd)
    print(f"kernel {kernel}: python scripts/kaggle/run_kaggle.py status --label {a.label} --ref {sha}")


if __name__ == "__main__":
    main()
