"""Sample3 only: CT-constrained intracranial and spinal canal proxies.

Input is tools/export-mouse-head-ct.mjs output, ordered by VRL (z,y,x).
Run python tools/segment-mouse-head-neural.py ct.i32 masks.npz (NumPy, SciPy).
Not tissue labels: neither dura nor cord surface is resolved by this scan.
At the caudal edge of this crop only a portion of the thoracic canal is
included. The mask marks cord position; its volume is NOT spinal cord volume.
The interpolation limits spread across missing bony arches (e.g. z90).
"""
import argparse
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator

# Hand-picked canal centres and upper bounds from axial CT, in voxel units
# (z, x, y, rx, ry). At the thoracic end the oblique canal leaves the
# dorsal field; start only where bilateral bony landmarks can be followed.
# The transition is a teaching convention at the foramen magnum, not a
# claim that the exact medullary boundary can be read from bone CT.
JUNCTION = 232
LANDMARKS = [
    (15, 293, 1, 18, 29), (25, 291, 26, 18, 36),
    (40, 285, 90, 18, 39), (50, 280, 128, 18, 35),
    (60, 274, 163, 18, 27), (70, 270, 186, 19, 23),
    (80, 267, 206, 20, 21), (90, 264, 218, 20, 19),
    (100, 262, 230, 22, 18), (110, 260, 240, 24, 18),
    (120, 259, 248, 25, 18), (130, 257, 257, 28, 18),
    (140, 255, 257, 30, 17), (150, 255, 256, 31, 17),
    (160, 256, 249, 31, 19), (170, 258, 239, 31, 21),
    (180, 260, 225, 30, 23), (190, 264, 208, 29, 26),
    (200, 270, 192, 29, 28), (210, 272, 177, 30, 29),
    (220, 274, 163, 33, 30), (228, 274, 155, 38, 30),
    (235, 274, 148, 54, 39), (242, 274, 146, 72, 55),
    (250, 274, 137, 77, 61), (260, 274, 135, 98, 69),
    (275, 273, 139, 119, 81), (290, 271, 154, 127, 90),
    (310, 268, 168, 130, 95), (330, 265, 187, 121, 91),
    (345, 265, 201, 103, 79), (360, 264, 207, 88, 65),
    (370, 264, 216, 71, 55), (380, 263, 225, 54, 48),
    (390, 262, 226, 48, 37), (400, 261, 232, 39, 22),
    (404, 261, 235, 32, 14), (405, 261, 234, 23, 10),
]


def central_component(mask, seed):
    labels, _ = ndi.label(mask)
    selected = labels[seed]
    if not selected:
        raise ValueError('Expected interior seed not found; check sample identity and slice ordering.')
    return labels == selected


def extract(ct):
    masks = np.zeros(ct.shape, dtype=bool)
    anchors = np.asarray(LANDMARKS)
    centre = PchipInterpolator(anchors[:, 0], anchors[:, 1:], axis=0)
    # In spinal slices use conservative ellipses bounded by the canal.
    # For the larger vault, grow only inside the connected cranial cavity;
    # a 3-D opening seals foramina and thin extracranial pockets.
    start, stop = anchors[0, 0], anchors[-1, 0] + 1
    for z in range(start, stop):
        x, y, rx, ry = centre(z)
        yy, xx = np.ogrid[:512, :512]
        extent = ((xx - x) / rx)**2 + ((yy - y) / ry)**2 <= 1
        density = ndi.gaussian_filter(ct[z].astype(np.float32), 1.0)
        masks[z] = extent & (density < -345) & (density > -700)
    # Approximate 83 µm isotropic grid; any bone intersecting a block
    # keeps that coarse voxel out of the seed region.
    z0 = 223
    box = np.s_[z0:stop, 40:310, 120:420]
    block = masks[box]
    small = block.reshape(len(block), 135, 2, 150, 2).all(axis=(2, 4))
    interior = ndi.distance_transform_edt(small) > 6
    core = central_component(interior, (300-z0, 60, 75))
    opened = ndi.distance_transform_edt(~core) <= 7.0
    block[12:] &= opened[12:].repeat(2, axis=1).repeat(2, axis=2)
    for z in range(start, stop):
        # Exclude even isolated voxels in sample3's original bone preset.
        # Select the largest connected cross-section after this cut.
        masks[z] &= ct[z] < -330
        labels, count = ndi.label(masks[z])
        if count == 0:
            raise ValueError(f'Empty canal or vault at slice {z}')
        masks[z] = labels == (1 + np.argmax(np.bincount(labels.ravel())[1:]))
        if z > start and not (masks[z] & masks[z - 1]).any():
            raise ValueError(f'Discontinuity at slice {z}')
    return masks


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('volume', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    ct = np.memmap(args.volume, dtype='<i4', mode='r', shape=(512, 512, 512))
    brain = extract(ct)
    cord = np.zeros_like(brain)
    cord[:JUNCTION] = brain[:JUNCTION]
    brain[:JUNCTION] = False
    print('Brain / spinal canal voxel counts:', brain.sum(), cord.sum())
    np.savez_compressed(args.output, brain=brain, cord=cord)


if __name__ == '__main__':
    main()
