# Executed inside the Colab kernel: progress of the background job (ROW lines counted, not printed).
import os, shutil
log = "/content/out/run.log"
lines = open(log, encoding="utf-8", errors="replace").read().splitlines() if os.path.exists(log) else []
rows = sum(line.startswith("ROW ") for line in lines)
print("\n".join([line for line in lines if not line.startswith("ROW ")][-6:]))
print(f"ROWS {rows}")
done = [line for line in lines if line.startswith("=== exit")]
if done or os.environ.get("TC_ZIP") or (lines and "npm ERR" in lines[-1]):
    shutil.make_archive("/content/out", "zip", "/content/out")
    print(f"DONE {done[-1] if done else 'setup failed'} zip={os.path.getsize('/content/out.zip')}")
