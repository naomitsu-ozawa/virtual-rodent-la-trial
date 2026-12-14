"""Package sample3-derived z,y,x masks as native VRL children; no image resampling."""
import argparse
from io import BytesIO
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

import numpy as np

DEMO = Path(__file__).resolve().parents[1] / "docs" / "demo"
SOURCE = DEMO / "sample3"
OUTPUT = DEMO / "mouse-head-anatomy"
# Keys, parent preset, displayed name and CSS colour. Order is the VRL tree order.
LAYERS = [
    ("brain", "soft", "脳相当領域（推定）", "#49c9ff"),
    ("cord", "soft", "脊柱管（脊髄の位置の目安）", "#ffbe43"),
    ("lungs", "lung", "肺（含気域）", "#ff6988"),
    ("airway", "lung", "気管・気管支（内腔）", "#36e2b6"),
]


def encode_runs(mask):
    """VRL project-file.js: little-endian VLR1; x1 is inclusive, offsets count words."""
    offsets = np.zeros(len(mask) + 1, dtype="<u4")
    data = BytesIO()
    for z, plane in enumerate(mask):
        if plane.any():
            edges = np.diff(plane, axis=1, prepend=False, append=False)
            y, x = np.nonzero(edges)
            triples = np.column_stack((y[::2], x[::2], x[1::2] - 1))
            data.write(triples.astype("<u4").tobytes())
        offsets[z + 1] = data.tell() // 4
    return b"VLR1" + len(mask).to_bytes(4, "little") + offsets.tobytes() + data.getvalue()


def build(neural, respiratory):
    with ZipFile(SOURCE / "project.vrlab") as original:
        project = json.loads(original.read("project.json"))
        bone = project["edits"]["bone"]
        files = {p: original.read(p) for p in bone.values()}
    ds = project["dataset"]
    shape = (ds["slices"], ds["rows"], ds["columns"])
    if ds["seriesUid"] != "2.25.68524723188991049048473848772636776587" or shape != (512, 512, 512):
        raise ValueError("Expected the original sample3 CT grid")
    project["edits"] = {"bone": bone}
    project["treeSegments"] = []
    project["segments"]["bone"]["enabled"] = False
    project["display"]["slices"] = {"axial": 305, "coronal": 175, "sagittal": 266}
    # Children are disjoint by construction. Parent keep masks are *exactly* their
    # union, not the original broad threshold. Bone remains an optional reference.
    project["segmentOptions"] = {"exclusive": "off", "order": ["soft", "lung", "bone", "fat", "contrast"]}
    occupied = np.zeros(shape, dtype=bool)
    for parent, path in (("soft", neural), ("lung", respiratory)):
        union = np.zeros(shape, dtype=bool)
        with np.load(path, allow_pickle=False) as masks:
            for key, preset, name, color in LAYERS:
                if preset != parent:
                    continue
                # Fail closed rather than silently shipping a missing or synthetic structure.
                if key not in masks:
                    raise ValueError(f"{path}: missing {key}; no project written")
                mask = masks[key]
                if mask.shape != shape or mask.dtype != np.bool_ or not mask.any():
                    raise ValueError(f"{path}: {key} must be a nonempty {shape} boolean z,y,x array")
                if any(np.any(a & b) for a, b in zip(mask, occupied)):
                    raise ValueError(f"{key} overlaps an earlier child; resolve it before packaging")
                union |= mask
                occupied |= mask
                runs = f"treesegments/seg-{len(project['treeSegments']) + 1}.bin"
                files[runs] = encode_runs(mask)
                project["treeSegments"].append(dict(parentKey=parent, name=name, color=color,
                                                     visible=True, colorOff=False, runs=runs))
                zs = np.flatnonzero(mask.any(axis=(1, 2)))
                print(f"{key}: {np.count_nonzero(mask)} voxels, z={zs[0]}..{zs[-1]}, clipped=0")
                del mask
        keep = f"edits/{parent}-keep.bin"
        files[keep] = encode_runs(union)
        project["edits"][parent] = {"keep": keep}
        # 16-bit unsigned, slope=1, intercept=-4000. No second HU/morphology cut.
        project["segments"][parent].update(active=True, enabled=True, min=-4000, max=61535,
            surfaceMm=0, thicknessMm=0, material="standard", opacity=1)
    # A build is not an app save; avoid reporting the original app's save time.
    project.pop("savedAt", None)
    out = BytesIO()
    with ZipFile(out, "w") as archive:
        for path, data in {"project.json": json.dumps(project, ensure_ascii=False, indent=1).encode(),
                           **files}.items():
            archive.writestr(ZipInfo(path), data, compress_type=ZIP_DEFLATED)
    (OUTPUT / "project.vrlab").write_bytes(out.getvalue())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("neural", type=Path, help="NPZ: brain and cord")
    parser.add_argument("respiratory", type=Path, help="NPZ: lungs and airway")
    args = parser.parse_args()
    build(args.neural, args.respiratory)
