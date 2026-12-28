import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// The finished VR data kept on the device (vr-prep-cache.js) is invalidated ONLY by VR_PREP_VERSION (docs/vr-view.js); the build number is not part of the keys.
// So when the code that GENERATES that data changes, VR_PREP_VERSION must be bumped, or devices keep reading data made by the old code.
// This test hashes the generating sources (the worker steps and what they call, and the entry format). When the hash changes:
//   - the output of the preparation changed (or the entry format)  -> bump VR_PREP_VERSION in docs/vr-view.js, then add a line "<new version>: '<new hash>'" below;
//   - only comments / names changed, the output is the same        -> you may add the new hash under the SAME version (replace its line) - say why in the commit.
// Not covered: the page-side steps of prepareVrData inside docs/vr-view.js (reading the slices, the processing mask, the analysis index); bump by hand when those change what is stored.
const SOURCES = ['vr-volume-prep.js', 'point-cls.js', 'distance-field.js', 'vr-brick-occupancy.js', 'gpu-runs.js', 'vr-prep-cache.js'];
const KNOWN_HASHES = {
  14: '510ee865338a04eb', // (vr-volume-prep.js has a new worker job 'slot' (vr-slot-exchange.js: a segment without a GPU slot takes a hidden one's inside a session; its result is never stored); the jobs 'volume' and 'cls', which make the stored data, are untouched: byte-identical, hash re-recorded under the same version) Byte-identical optional reuse of the proven full raw brick table; removal of unused source extrema; n733: the value-range thin-keep is removed (applyThinCls gets no marks, prepRun makes none; the half bricks are computeBricksOf again): the classification bytes of a value-range slot are those of 12 / 731; the mask / child thin-keep stays
  13: '9442a16a6af69f68', // (preview-733 merge: the sources of n731-thin-keep / organ-fix2 and n731-perf together; perf's prep changes are byte-identical, hash re-recorded under the same version) n731: on the 256 copy every thin structure keeps at least one voxel: vr-volume-prep.js halveRangeOf / sourceRangeInit / applyThinCls / thinKeepOf (a segment's value range, from the block extremes not stored: exact marks of the SOURCE voxels, thinMarksInit / thinMarksAdd; the half bricks come from the block extremes), thinHuData (clsDiag); an earlier change: the shape bytes use the hard mask (edit.hard), thinKeepOf restores only vanished pieces, buildEditMaskOf / buildChildIndexOf with thinKeep (a mask, a child); the bytes of the entries of 12 are different
  12: '8c75acfb92755b65', // n730 integration: both changes of the two entries that were each numbered 11 (their own hashes are dropped: that state never existed together). (a): distance-field.js euclideanDistanceBytes (the exact Euclidean distance to the seeds, floored; was 0.3 x chamfer 3-4-5) replaces chamferDistanceBytes in the worker and in buildDistanceBytes: the stored distance bytes are longer (never above the true distance); morph3 is shared by the seed passes (b) (n730): the processing masks of the classified slots are smoothed in the worker (vr-volume-prep.js smoothEditMaskOf, partFieldOf of the part cut), and point-cls.js folds the mask byte as the smaller of the range value and the mask value (a 0 / 255 mask: the old bytes); the edit bytes and the classification bytes differ from 10's
  3: '537024a77ad091c7',
  5: '5e53f21df1612fef', // the list entries carry segMask (the prepared slot bits). (child segments): the new buildChildIndexOf + a `child` field of the worker answer, present only when child items were sent; the output WITHOUT child segments is byte-identical to before, and an entry made with children has its own key (the child items are an extra hashed `child` part), so no old entry can be mistaken for it: same version
  4: '18ca6924fc9d55f1', // buildRegionIndexOf keeps every result (up to 255) in ids / list, the 14-colour cap only limits the colour index of the histogram (a result of the 15th colour used to be dropped)
  6: '6685a3b5640ff73e', // buildRegionIndexOf on a reduced grid fills the coarse voxels still 0 from the source block they cover (second pass; the first pass is never overwritten); same grid: byte-identical
  10: 'add8a4cf55c4857b', // (coordinator: an inner item must lose no voxel when the outer one is hidden): gpuOwnerSlices on a reduced grid gives a grid voxel to the item with fewer voxels (then later) among those with ANY voxel in it (was: the most voxels)
  9: '939c1fd2bc2d6c02', // (an item inside another keeps its shape when the outer one is hidden): the hide index gives an overlapped voxel to the item with FEWER voxels (gpu-runs.js gpuOwnerOrder), on a reduced grid the source holders are counted per grid voxel (gpuOwnerSlices); the worker sends each index as ONE RG array (packIndexRg: rg, no ids / hide), stored as regionRg / childRg
  8: 'd650c44cc5a102c7', // (hiding a region / child left holes in its neighbours): buildRegionIndexOf / buildChildIndexOf also return `hide`, the index the hidden test reads (never grown / dilated; on a reduced grid gpu-runs.js gpuOwnerSlices: the item with the most source voxels in a grid voxel); the worker sends it, the cache stores it (regionHide / childHide)
  7: '45fa0c2b82f52933', // buildRegionIndexOf grows ids (not the colour index data) by one voxel into its 6 face neighbours on every grid (a voxel still 0 takes the largest = latest result's id): the shader's NEAREST colour read just behind the surface no longer lands on index 0 (grey streaks on sample7)
};

const read = f => readFileSync(new URL('../../docs/' + f, import.meta.url), 'utf8');
// the cache-busting "?v=<date>-build<N>" of the import lines changes with every build number: it is not part of the code's behaviour
const normalize = text => text.replace(/\r\n/g, '\n').replace(/\?v=[0-9]+-build[0-9]+/g, '');
const sourcesHash = () => { const h = createHash('sha256'); for (const f of SOURCES) h.update(f + '\n' + normalize(read(f)) + '\n'); return h.digest('hex').slice(0, 16); };
const currentVersion = () => { const m = /const VR_PREP_VERSION=(\d+);/.exec(read('vr-view.js')); if (!m) throw new Error('VR_PREP_VERSION not found in docs/vr-view.js'); return +m[1]; };

describe('VR_PREP_VERSION guard', () => {
  it('the generating sources match the hash recorded for the current VR_PREP_VERSION', () => {
    const v = currentVersion(), now = sourcesHash();
    expect(KNOWN_HASHES, `VR_PREP_VERSION is ${v}: add "${v}: '${now}'" to KNOWN_HASHES in tests/unit/vr-prep-version-guard.test.js`).toHaveProperty(String(v));
    expect(now, `The code that makes the VR data (${SOURCES.join(', ')}) changed but VR_PREP_VERSION is still ${v}. Bump VR_PREP_VERSION in docs/vr-view.js (otherwise devices keep reading data made by the old code), then record "${v + 1}: '${now}'" in KNOWN_HASHES. (Only comments changed? Replace the hash of version ${v} with '${now}'.)`).toBe(KNOWN_HASHES[v]);
  });

  it('the build number is not part of a cache key', () => {
    const src = read('vr-view.js');
    for (const line of src.split('\n')) if (/prep:VR_PREP_VERSION/.test(line) && /partsOf\(/.test(line)) expect(line, 'build must not be a key part').not.toContain('APP_BUILD');
  });
});
