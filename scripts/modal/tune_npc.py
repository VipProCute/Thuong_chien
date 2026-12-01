"""Run `npm run tune-npc` (or any heavy npm command) on Modal CPUs with a hard dollar cap.

    python -m modal run --detach scripts/modal/tune_npc.py --iterations 300 --seeds 25 --cores 48 --budget-usd 10 [--resume]
    python -m modal run --detach scripts/modal/tune_npc.py --cmd "npm run experiment -w packages/test-harness -- g2-balance --seeds 50" --cores 16 --budget-usd 1

The code shipped is `git archive $TC_REF` (default HEAD), never the working tree, so a worker's
half-edited files cannot leak into a run. Checkpoints and logs live on the Modal Volume `tc-tune-npc`:
    python -m modal volume ls tc-tune-npc
    python -m modal volume get tc-tune-npc run-<sha>-<label>.log .   # one log per --label: parallel runs never share a file
    python -m modal run --detach scripts/modal/tune_npc.py --label pg --cmd "sh scripts/modal/pg-test.sh" --cores 4 --budget-usd 0.2
    python -m modal app stop -y <app-id>   # stop early; the checkpoint stays on the volume
The cap: Modal bills requested cores and memory per second, so timeout = budget / hourly rate.
"""
import io
import os
import subprocess
import tarfile
import tempfile
import threading
import time

import modal

CPU_USD_PER_CORE_HOUR = 0.0473  # `modal billing rates`, Function CPU, 2026-12-01
MEM_USD_PER_GIB_HOUR = 0.008
GIB_PER_CORE = 1  # node workers stay well under 1 GiB each

SRC = "/repo"
REF = os.environ.get("TC_REF", "HEAD")
if modal.is_local():
    SHA = subprocess.run(["git", "rev-parse", "--short", REF], capture_output=True, text=True, check=True).stdout.strip()
    TREE = tempfile.mkdtemp(prefix=f"tc-modal-{SHA}-")
    archive = subprocess.run(["git", "archive", "--format=tar", REF], capture_output=True, check=True).stdout
    with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
        tar.extractall(TREE, filter="data")
else:
    SHA, TREE = "remote", "/nonexistent"

image = (
    modal.Image.from_registry("node:25.0.0-bookworm-slim", add_python="3.12")
    .apt_install("postgresql")  # for scripts/modal/pg-test.sh
    .add_local_dir(TREE, SRC, copy=True)
    .run_commands(f"cd {SRC} && npm ci --ignore-scripts --no-audit --no-fund")
)
volume = modal.Volume.from_name("tc-tune-npc", create_if_missing=True)
app = modal.App("tc-tune-npc", image=image)


@app.function(volumes={"/ckpt": volume}, timeout=60)
def tune(sha: str, args: list, threads: int, label: str = "tune") -> int:
    os.makedirs("/ckpt/results", exist_ok=True)
    os.symlink("/ckpt/results", f"{SRC}/packages/test-harness/results")  # checkpoints and experiment results land on the volume
    # Modal restarts a preempted container with the same input: a retry must resume, not retrain from zero.
    marker, checkpoint = f"/ckpt/run-{sha}-{label}.started", "/ckpt/results/tune-npc/checkpoint.json"
    if "tune-npc" in args and "--resume" not in args and os.path.exists(marker) and os.path.exists(checkpoint):
        args = args + ["--resume"]
    open(marker, "w").close()
    env = {**os.environ, "TC_THREADS": str(threads)}
    stop = threading.Event()

    def commit_loop():  # persist checkpoint + log every minute; the timeout kill loses at most that
        while not stop.wait(60):
            volume.commit()

    threading.Thread(target=commit_loop, daemon=True).start()
    with open(f"/ckpt/run-{sha}-{label}.log", "a", encoding="utf-8") as log:
        log.write(f"\n=== {time.strftime('%Y-%m-%d %H:%M:%S')} sha={sha} {' '.join(args)} threads={threads}\n")
        proc = subprocess.Popen(args, cwd=SRC, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        for line in proc.stdout:
            print(line, end="", flush=True)
            log.write(f"{time.strftime('%H:%M:%S')} {line}")
            log.flush()
        code = proc.wait()
        log.write(f"=== exit {code}\n")
    stop.set()
    volume.commit()
    return code


@app.local_entrypoint()
def main(iterations: int = 300, seeds: int = 25, cores: int = 32, budget_usd: float = 5.0,
         threads: int = 0, resume: bool = False, cmd: str = "", label: str = "tune"):
    if budget_usd <= 0 or budget_usd > 25:
        raise SystemExit("budget-usd must be in (0, 25]: the user's cap for one run")
    hourly = cores * CPU_USD_PER_CORE_HOUR + cores * GIB_PER_CORE * MEM_USD_PER_GIB_HOUR
    timeout = min(24 * 3600, int(budget_usd / hourly * 3600))
    threads = threads or cores * 2  # a Modal core is 2 vCPU
    print(f"sha={SHA} cores={cores} threads={threads} ${hourly:.3f}/h timeout={timeout}s (max ${budget_usd:.2f})")
    args = cmd.split() if cmd else ["npm", "run", "tune-npc", "-w", "packages/test-harness", "--",
                                     "--iterations", str(iterations), "--seeds", str(seeds)] + (["--resume"] if resume else [])
    call = tune.with_options(cpu=cores, memory=cores * GIB_PER_CORE * 1024, timeout=timeout).spawn(SHA, args, threads, label)
    print(f"spawned {call.object_id}; logs: python -m modal app logs tc-tune-npc")
