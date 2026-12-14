// Export only VRL sample3, in its actual volume order, for the two segmentation scripts.
// Usage: node tools/export-mouse-head-ct.mjs /tmp/ct.i32
import {open, readFile} from 'node:fs/promises';
import {parseDicomHeader, parsedSliceMeta, groupSeries} from '../docs/dicom.js';
import {decodeSourceSlice} from '../docs/volume-io.js';

const output = process.argv[2];
if (!output) throw new Error('Specify an unused output path for the 512 MiB raw CT (.i32)');
const base = new URL('../docs/demo/sample3/', import.meta.url);
const index = JSON.parse(await readFile(new URL('index.json', base), 'utf8'));
const slices = [];
for (const name of index.files) {
  const url = new URL(name, base);
  const file = new Blob([await readFile(url)]);
  const meta = parsedSliceMeta(file, await parseDicomHeader(file));
  if (!meta || meta.rows !== 512 || meta.columns !== 512 ||
      meta.seriesUid !== '2.25.68524723188991049048473848772636776587' ||
      meta.slope !== 1 || meta.intercept !== -4000)
    throw new Error('Unexpected sample3 data: ' + name);
  // Keep only the small header; load the pixels again in sorted order.
  slices.push({...meta, file: null, url});
}
const series = groupSeries(slices);
if (series.length !== 1 || series[0].slices.length !== 512 ||
    series[0].slices.some((slice, i) => slice !== slices[i]))
  throw new Error('Expected exactly 512 slices in sample3 index order');
const handle = await open(output, 'wx');
try {
  const plane = Buffer.alloc(512 * 512 * 4);
  for (const slice of series[0].slices) {
    const file = new Blob([await readFile(slice.url)]);
    const data = await decodeSourceSlice({...slice, file});
    for (let j = 0; j < data.length; j++) plane.writeInt32LE(data[j], j * 4);
    await handle.writeFile(plane);
  }
} finally {
  await handle.close();
}
