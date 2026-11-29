# Demo DICOM (sample4, trabecular bone)

Practice dataset (512 x 512 x 512, Rigaku R_mCT2, 0.05 mm isotropic, about 25.6 mm cube). Chosen as 「骨梁」 in the 練習データ chooser (sample1 is 「ラット腹部」, sample2 is 「マウス腹部」, sample3 is 「マウス頭部」). The slices are listed in `index.json`; the files were renamed to `Sample_4_0001.dcm` … `Sample_4_0512.dcm` (contents unchanged).

Header check: PatientName "Sample", PatientID "1"; institution / physician / operator / station / serial fields are empty; the original file name appears only in ImageComments.

## Bundled project (optional)

The practice project (`project.vrlab`, saved from this dataset: bone segment, window 492 / 2259) is bundled next to `index.json` and applied when the dataset is opened (its fingerprint must match). To replace it, save a project from this dataset, rename it to `project.vrlab` and put it here.
