import importlib
import contextlib
import io
import json
import sys

def main():
    raw = sys.stdin.read(1_000_001)
    if len(raw) > 1_000_000:
        raise ValueError("input too large")
    item = json.loads(raw)
    if item.get("adapter") != "python-function":
        raise ValueError("adapter")
    module_name, function_name = item["entry"].split(":", 1)
    module = importlib.import_module(module_name)
    fn = getattr(module, function_name)
    with contextlib.redirect_stdout(io.StringIO()):
        result = fn(*item["args"])
    sys.stdout.write(json.dumps(result, separators=(",", ":")))

if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit(23)
