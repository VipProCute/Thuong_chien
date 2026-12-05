# Executed inside a Colab kernel by run_colab.sh: start one heavy npm command in the background and return at once.
import base64, os, subprocess
SHA, CMD = os.environ["TC_SHA"], base64.b64decode(os.environ["TC_CMD_B64"]).decode()
NODE, REPO = "26.14.0", "https://github.com/VipProCute/Thuong_chien.git"
if os.path.exists("/content/job.sh"):
    print("already started")
else:
    os.makedirs("/content/out/results", exist_ok=True)
    open("/content/job.sh", "w").write(f"""set -e
# A setup failure (fetch, npm ci) still ends the log with "=== exit", so the poller stops the VM.
trap 'echo "=== exit $?"' EXIT
cd /content
[ -d repo ] || {{ git init -q repo; git -C repo fetch -q --depth 1 {REPO} {SHA}; git -C repo checkout -q FETCH_HEAD; }}
[ -d node-v{NODE}-linux-x64 ] || curl -fsSL https://nodejs.org/dist/v{NODE}/node-v{NODE}-linux-x64.tar.xz | tar -xJ
export PATH=/content/node-v{NODE}-linux-x64/bin:$PATH TC_THREADS=$(nproc)
cd repo && npm ci --ignore-scripts --no-audit --no-fund
[ -L packages/test-harness/results ] || ln -s /content/out/results packages/test-harness/results
set +e
echo "=== start $(date -u +%FT%TZ) threads=$TC_THREADS sha={SHA} :: {CMD}"
{CMD}
""")
    subprocess.Popen("nohup bash /content/job.sh > /content/out/run.log 2>&1 &", shell=True)
    print("started")
