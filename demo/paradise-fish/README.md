# Demo DICOM (paradise-fish, paradise fish whole-body microCT, 95 µm)

Practice dataset (97 x 482 x 175 voxels, 0.095 mm isotropic, 16-bit DICOM storing 8-bit values 0-255, 175 slices `CT_0001.dcm` … `CT_0175.dcm`). A contrast-enhanced microCT of a whole adult male paradise fish (*Macropodus opercularis*), specimen PF_5 of the micro-CT atlas of adult and post-metamorphic paradise fish. Chosen as 「パラダイスフィッシュ全身 microCT」 in the 練習データ chooser, under the separate group 「その他」 (Other); it is not one of the Lv0–Lv3 levels. The slices are listed in `index.json`.

The bundled project (`project.vrlab`) registers the atlas's 22 manual segmentations (brain parts, eye layers, lens, heart, liver, stomach, intestines, swim bladder, muscles, spinal cord, testis and others) as named child segments under the soft-tissue segment. The source has no skeleton segmentation, and the muscles segmentation covers the segmented muscle blocks (myomeres), not the whole trunk muscle volume.

## Credit and license

- Data: Viktória Parobková, Markéta Kaiser et al., https://www.ebi.ac.uk/biostudies/BioImages/studies/S-BIAD4318
- Data page: https://doi.org/10.6019/S-BIAD4318
- License: CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/ (see `LICENSE` in this folder)
- Changes: adult male specimen PF_5 selected; TIFF stack converted to DICOM and downsampled from 19 µm to 95 µm (5x5x5 block average); the 22 bundled STL segmentations were voxelized and registered as segments; 3D reconstruction and rendering in this app.

日本語:

- 出典: Viktória Parobková, Markéta Kaiser et al.（データ: 上記リンク）
- ライセンス: CC0 1.0（`LICENSE` 参照）
- 改変: 成体雄 PF_5 を選択し、TIFF スタックを DICOM に変換、19 µm から 95 µm に縮小（5×5×5 ブロック平均）。同梱の STL セグメンテーション 22 構造をボクセル化してセグメントとして登録。本アプリで 3D 再構成

The credit is also shown in the app while this dataset is open. The rest of the app is not covered by this license.

## Bundled project (optional)

The practice project (`project.vrlab`, saved from this dataset) is bundled next to `index.json` and applied when the dataset is opened (its fingerprint must match). To replace it, save a project from this dataset, rename it to `project.vrlab` and put it here.
