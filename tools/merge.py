# Merges checkpoints the way Forge's Checkpoint Merger does: Weighted sum = A * (1 - M) + B * M; Add difference = A + (B - C) * M.
# Studio runs it with Forge's own Python, so torch and safetensors come from Forge's venv and nothing else is installed.
# Progress goes to stdout as JSON lines ({"text", "pct"}); the last line is {"done": path} or {"error": words for the user}.
# Tensors are read one at a time (safetensors are memory-mapped), so only the result has to fit in memory. The result keeps A's
# keys (its UNet prefix made "model.diffusion_model.", as Forge does, so differently packed files of one kind still merge) and
# each tensor's own dtype; the maths is done in float32. It is written next to its final name as .part and renamed when done.
import argparse
import json
import os
import sys


def say(**k):
    print(json.dumps(k), flush=True)


def prefix(keys):  # huggingface_guess.unet_prefix_from_state_dict, inlined; None: no known prefix, the keys stay as they are
    for p in ("model.diffusion_model.", "net."):
        if sum(1 for k in keys if k.startswith(p)) > 5:
            return p
    return None


class Source:
    """One checkpoint, read tensor by tensor. keys: its names with the UNet prefix normalized; meta: its own metadata (str -> str)."""

    def __init__(self, path):
        self.path = path
        self.f = None
        self.sd = None
        if path.lower().endswith((".safetensors", ".sft")):
            from safetensors import safe_open
            self.f = safe_open(path, framework="pt", device="cpu")
            raw = list(self.f.keys())
            self.meta = {k: v for k, v in (self.f.metadata() or {}).items() if isinstance(k, str) and isinstance(v, str)}
        else:
            import torch
            sd = torch.load(path, map_location="cpu", weights_only=True)
            if isinstance(sd, dict) and "state_dict" in sd and isinstance(sd["state_dict"], dict):
                sd = sd["state_dict"]
            self.sd = {k: v for k, v in sd.items() if hasattr(v, "shape")}
            raw = list(self.sd.keys())
            self.meta = {}
        p = prefix(raw)
        self.map = {("model.diffusion_model." + k[len(p):] if p and k.startswith(p) else k): k for k in raw}
        self.keys = list(self.map)

    def get(self, key):
        raw = self.map[key]
        return self.f.get_tensor(raw) if self.f is not None else self.sd[raw]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--a", required=True)
    ap.add_argument("--b", required=True)
    ap.add_argument("--c", default="")
    ap.add_argument("--method", choices=["sum", "diff"], default="sum")
    ap.add_argument("--m", type=float, default=0.5)
    ap.add_argument("--out", required=True)
    ap.add_argument("--no-meta", action="store_true")
    o = ap.parse_args()
    try:
        import torch
        from safetensors.torch import save_file
    except ImportError as e:
        say(error=f"Forge's Python is missing {e.name}: start Forge once so it installs what it needs")
        return 2

    m = o.m
    say(text="Reading the files", pct=0)
    A, B = Source(o.a), Source(o.b)
    C = Source(o.c) if o.method == "diff" else None
    steps = len(A.keys) + (len(B.keys) if C else 0)
    done = 0
    every = max(1, steps // 100)

    def tick(text):
        nonlocal done
        done += 1
        if done % every == 0:
            say(text=text, pct=round(done * 98 / steps, 1))

    def same_shape(x, y, k, names):
        if x.shape != y.shape:
            raise ValueError(f"{names} differ at {k}: {tuple(x.shape)} vs {tuple(y.shape)}. They are not the same kind of model")

    meta = {}
    if not o.no_meta:
        for s in (A, B) + ((C,) if C else ()):
            meta.update(s.meta)
        recipe = {"type": "Forge Studio", "method": "weighted sum" if o.method == "sum" else "add difference", "multiplier": m,
                  "a": os.path.basename(o.a), "b": os.path.basename(o.b), **({"c": os.path.basename(o.c)} if o.c else {})}
        meta["sd_merge_recipe"] = json.dumps(recipe)

    diff = {}  # Add difference: B - C first, in B's dtype, as Forge does
    if C:
        missing = 0
        for k in B.keys:
            b = B.get(k)
            if k in C.map:
                c = C.get(k)
                same_shape(b, c, k, "B and C")
                diff[k] = (b.float() - c.float()).to(b.dtype)
            else:
                diff[k] = torch.zeros_like(b)
                missing += 1
            tick("Working out B minus C")
        del C
        if missing > len(B.keys) * 0.25:
            raise ValueError("B and C are not the same kind of model: too many of their parts don't match")

    out, missing = {}, 0
    for k in A.keys:
        a = A.get(k)
        other = diff.pop(k, None) if o.method == "diff" else (B.get(k) if k in B.map else None)
        if other is None:
            missing += 1
            out[k] = a.contiguous()
        else:
            same_shape(a, other, k, "A and B")
            r = torch.add(a.float(), other.float(), alpha=m) if o.method == "diff" else torch.lerp(a.float(), other.float(), m)
            out[k] = r.to(a.dtype).contiguous()
        tick("Merging A and B")
    if missing > len(A.keys) * 0.25:
        raise ValueError("A and B are not the same kind of model: too many of their parts don't match")

    say(text="Saving", pct=99)
    part = o.out + ".part"
    save_file(out, part, metadata=meta or None)
    os.replace(part, o.out)
    say(done=o.out, pct=100)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except MemoryError:
        say(error="Not enough memory for this merge: close other programs, or merge smaller models")
        sys.exit(1)
    except Exception as e:  # the words reach the page as they are
        say(error=str(e) or type(e).__name__)
        sys.exit(1)
