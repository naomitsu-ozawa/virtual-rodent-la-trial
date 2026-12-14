"""Estimate the visible aerated lungs and tracheobronchial lumen in VRL sample3.

Usage (NumPy and SciPy):
    node tools/export-mouse-head-ct.mjs /tmp/ct.i32
    python tools/segment-mouse-head-respiratory.py /tmp/ct.i32 /tmp/respiratory.npz

This scan's rescaled values are not a transferable HU calibration. Thresholds,
seeds and crop bounds are specific to the stored sample. No pleural envelope,
bronchial walls, gas-free tissue or anatomy beyond the field is inferred.
All indices use VRL's native zero-based (z, row, column) axes.
"""

import argparse
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi


SHAPE = (512, 512, 512)
# z=0 is the caudal crop boundary; stop at visible trachea before the larynx.
ROI = np.s_[0:231, 40:430, 62:470]
N_CHEST = 125  # includes the carina and both apices
TRACHEA = (150, 314, 260)
CARINA = (123, 310, 270)
BRONCHI = ((65, 232, 192), (65, 253, 330))
LUNG_SEEDS = ((70, 250, 155), (70, 250, 370))


def local(point):
    return tuple(i - axis.start for i, axis in zip(point, ROI))


def grow(region, point):
    """Select only the six-connected region containing a checked CT landmark."""
    seed = np.zeros(region.shape, dtype=bool)
    if not region[local(point)]:
        raise ValueError(f"Landmark {point} outside region. Check sample and order.")
    seed[local(point)] = True
    return ndi.binary_propagation(seed, mask=region)


def segment(ct):
    volume = ct[ROI]
    # The low-density core is continuous through both main bronchi. A looser
    # threshold alone propagates into the peripheral lung at partial volumes.
    core = grow(volume < -920, TRACHEA)
    # z spacing is twice the in-plane spacing: radius ~0.10 mm in physical space.
    dz, dy, dx = np.ogrid[-1:2, -2:3, -2:3]
    ball = 4 * dz**2 + dy**2 + dx**2 <= 6
    airway = ndi.binary_dilation(core, structure=ball) & (volume < -740)
    if not all(airway[local(p)] for p in BRONCHI):
        raise ValueError("Airway did not reach both bronchial landmarks.")

    # Exclude surrounding air and unrelated gas bubbles by connectivity to the
    # carina. Remove a margin around the airway core to disconnect both lungs.
    chest = grow(volume[:N_CHEST] < -640, CARINA)
    chest &= ~ndi.binary_dilation(core[:N_CHEST], structure=ball, iterations=2)
    side_a, side_b = (grow(chest, point) for point in LUNG_SEEDS)
    if (side_a & side_b).any():
        raise ValueError("Unexpected bridge between the two lung fields.")
    lungs = side_a | side_b

    if (airway[:N_CHEST] & lungs).any():
        raise ValueError("Respiratory labels overlap.")
    if any(m[:, [0, -1], :].any() or m[:, :, [0, -1]].any() for m in (lungs, airway)):
        raise ValueError("Region reached a lateral crop edge.")
    # Regression anchors for this exact series, not anatomical validation.
    counts = (int(side_a.sum()), int(side_b.sum()), int(airway.sum()))
    if counts != (1062901, 1252074, 215169):
        raise ValueError(f"Unexpected sample3 component sizes: {counts}")

    result = {}
    for key, region in (("lungs", lungs), ("airway", airway)):
        mask = np.zeros(SHAPE, dtype=bool)
        mask[ROI][: len(region)] = region
        result[key] = mask
        z = np.flatnonzero(region.any(axis=(1, 2)))
        print(f"{key}: {region.sum()} voxels, z={z.min()}..{z.max()}")
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("ct", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    if args.ct.stat().st_size != np.prod(SHAPE) * 4:
        cli.error("Expected a 512³ signed little-endian int32 volume from the VRL exporter.")
    ct = np.memmap(args.ct, dtype="<i4", mode="r", shape=SHAPE)
    masks = segment(ct)
    with args.output.open("xb") as stream:
        np.savez_compressed(stream, **masks)


if __name__ == "__main__":
    main()
