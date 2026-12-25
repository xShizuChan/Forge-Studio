# Forge Studio: the Background remover's helper. Runs in Forge's own Python (its venv has onnxruntime, numpy, PIL, and rembg once
# extinstall.mjs put it there), started by smartselect.mjs on first use and stopped after 10 idle minutes. Models stay loaded meanwhile, so
# only the first picture waits for one (Forge's own /rembg loads the model again for every picture). One JSON line in, one out:
#   {"op": "remove", "path": "...", "model": "birefnet-general"} -> the picture with its background removed (edges.py cleans its edges): a PNG, base64
#   {"op": "image", "path": "..."}            -> smart select: reads the picture and works out its "embedding" once (the slow part)
#   {"op": "point", "x": 12, "y": 34}         -> the region under that point: a white PNG, see-through outside it, base64
# Smart select is SAM (Segment Anything, ViT-B, quantized) through rembg's own model files. All models are kept in Forge's
# models\u2net folder (U2NET_HOME) and downloaded there the first time.
import sys, os, json, io, base64

INPUT = (684, 1024)  # rembg's SAM input size (height, width)


def out(obj):
    sys.stdout.write(json.dumps(obj) + "\n"); sys.stdout.flush()


def png(im):
    buf = io.BytesIO(); im.save(buf, "PNG"); return base64.b64encode(buf.getvalue()).decode()


def main():
    out({"ready": True})
    sam = rem = None  # (encoder, decoder); (model name, session): loaded on first use
    emb = size = matrix = None; here = os.path.dirname(os.path.abspath(__file__))
    for line in sys.stdin:
        line = line.strip().lstrip('﻿')
        if not line: continue
        try:
            q = json.loads(line)
            import numpy as np
            from PIL import Image, ImageOps
            if q.get("op") == "remove":
                from rembg import new_session, remove
                import onnxruntime as ort
                if not rem or rem[0] != q["model"]:
                    o = ort.SessionOptions(); o.enable_cpu_mem_arena = False  # memory back after each picture (BiRefNet: ~1.3 GB held, not ~15)
                    rem = None; rem = (q["model"], new_session(q["model"], sess_opts=o))
                im = ImageOps.exif_transpose(Image.open(q["path"])).convert("RGBA"); mask = remove(im, session=rem[1], only_mask=True); rgba, m = np.array(im), np.array(mask)
                try:
                    if here not in sys.path: sys.path.append(here); sys.dont_write_bytecode = True  # python -I leaves the folder out; no __pycache__ in Studio
                    from edges import cutout; rgba = cutout(rgba, m)
                except Exception:  # out of memory, no OpenCV: the model's outline as it is
                    rgba[..., 3] = (rgba[..., 3].astype(np.uint16) * m + 127) // 255; rgba[rgba[..., 3] == 0] = 0
                out({"image": png(Image.fromarray(rgba))})
            elif q.get("op") == "image":
                from rembg.sessions.sam import SamSession, warp_affine
                if not sam:
                    import onnxruntime as ort
                    sam = [ort.InferenceSession(p) for p in SamSession.download_models(sam_model="sam_vit_b_01ec64", sam_quant=True)]
                img = np.array(Image.open(q["path"]).convert("RGB"))
                size = img.shape[:2]
                s = min(INPUT[1] / img.shape[1], INPUT[0] / img.shape[0])
                matrix = np.array([[s, 0, 0], [0, s, 0], [0, 0, 1]])
                small = warp_affine(img, matrix[:2], INPUT)
                emb = sam[0].run(None, {sam[0].get_inputs()[0].name: small.astype(np.float32)})[0]
                out({"ok": True})
            elif q.get("op") == "point":
                from rembg.sessions.sam import apply_coords, transform_masks
                if emb is None: raise ValueError("no picture yet")
                coord = np.array([[[float(q["x"]), float(q["y"])], [0.0, 0.0]]])
                label = np.array([[1, -1]], dtype=np.float32)
                coord = apply_coords(coord, INPUT, 1024).astype(np.float32)  # as rembg does it
                coord = np.concatenate([coord, np.ones((1, 2, 1), dtype=np.float32)], axis=2)
                coord = np.matmul(coord, matrix.T)[:, :, :2].astype(np.float32)
                masks, scores, _ = sam[1].run(None, {"image_embeddings": emb, "point_coords": coord, "point_labels": label,
                    "mask_input": np.zeros((1, 1, 256, 256), np.float32), "has_mask_input": np.zeros(1, np.float32),
                    "orig_im_size": np.array(INPUT, np.float32)})
                m = transform_masks(masks, size, np.linalg.inv(matrix))[0]
                best = m[int(np.argmax(scores[0]))] if m.shape[0] > 1 else m[0]
                im = Image.new("L", (size[1], size[0]), 255); im.putalpha(Image.fromarray(((best > 0) * 255).astype(np.uint8)))
                out({"mask": png(im)})
            else:
                raise ValueError("unknown op")
        except Exception as e:
            out({"error": f"{type(e).__name__}: {e}" if isinstance(e, ImportError) else str(e)})


if __name__ == "__main__":
    main()
