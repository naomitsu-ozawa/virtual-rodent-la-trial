// VR view. WebXR immersive-vr with WebGL2: Quest has no
// XRGPUBinding, WebGL2 + XRWebGLLayer reached 90 fps there.
// Only drawing and controller input are VR-specific. The data is the same as
// the WebGPU volume: gpuVolumeTarget() (filters applied when the 3D view has
// them), volumeTexturePlan / reduceSliceArea / packedRgSlice / packCtSlice for
// the rg8-packed u16 texture, segmentState for thresholds and colours. The
// fragment shader is a GLSL port of volumeShader() (medical-volume.js): same
// segment test, 6-step hit refinement, gradient normal and shading constants.
// Not shown yet: processed edits, cuts, section view, MPR planes.
import { effectiveFlag } from './debug-flags.js?v=20261215-build9022';
import * as THREE from './vendor/three@0.186.0/build/three.module.js';
import { reduceSliceArea, packedRgSlice, packCtSlice, gpuRunsForTexture } from './medical-volume.js?v=20261215-build9022';
import { ensureSegmentBaseRuns } from './segment-runs.js?v=20261215-build9022';
import { gpuVolumeTarget, gpuVolumeEditDescriptors, volumeCache, volumeCacheBudget, volumeCacheBudgetInfo } from './gpu-volume-data.js?v=20261215-build9022';
import { pruneOtherFilterSettings } from './gpu-volume-cache.js?v=20261215-build9022';
import { CHUNK as VR_PACK_CHUNK, packEntry, storeEntry, loadEntry, pruneSiblings, removeOldBuilds, storeStatus, noteStore, partsOf, keyOfParts, explainMiss, isStandardOpen, copyPackedSlice } from './vr-prep-cache.js?v=20261215-build9022';
import { vrStateSignature } from './vr-data-key.js?v=20261215-build9022'; // the state of the page now, to tell whether a practice level is still in its standard state //: the finished VR data is kept on the device (vr-prep-cache.js)
import { SEGMENT_PRESET_ORDER, gpuSegmentOrder, segmentHasProcessedMask, segmentState, segmentEditState, segmentSourceSignature, segmentShadeRange, segmentShadeSpan, setSegmentShadeEnd, resetSegmentShadeRange, shadeDataRange, applyShadeAutoHistograms, onShadeAutoChange } from './segments.js?v=20261215-build9022'; import { segmentById, childRenderEntries, onChildRenderChange, setChildLook } from './segments.js?v=20261215-build9022'; import { setShadeAutoPageHeld } from './segments.js?v=20261215-build9022';
import { sceneState, analysisRegions, activeSeries } from './state.js?v=20261215-build9022';
import { datasetFingerprint, unpackProject } from './project-file.js?v=20261215-build9022';
import { PAIR_UNIFORMS, pairUniforms, pairShapeShown, pairOffsetX, pairBoxHas, pairSectionOwnerIn, planeNearerPartner, grabTargetOf, pairGrabPlan, PLANE_PARK_W, pairShownMask, pairHeldMask, pairSlotShown, createAtlasIndex, atlasPrimary } from './vr-pair-view.js?v=20261215-build9022'; // stage 2 of the sample pairs: the partner volume drawn beside the primary (the rules; the GPU side is the `pair` block of startVrView)
import { PART_GLSL, PART_OWN, partBoxHas, partScrollKeeps, partSectionHolderOf, partSectionStartOf, partSectionPark, PART_OUT_M, PART_ANIM_MS, partUniforms, partSame, regionSlotMask, patchRegionLutMany, patchChildLutMany, anyHiddenIn, partBoundsOf, partBoundsAllOf, partSpreadDist, PART_ALL_X, PART_ALL_W, partProxyBox, partRayRange, partKeepVoxelOf, hideIndexPlane, partOwnRegionLut, partOwnChildLut, partHideOnlyRegionLut, partHideOnlyChildLut, PART_TEXT, PART_BTN_X, PART_RESTORE_W, runPartField, partFieldPlain, partFieldBoxOf, PART_FIELD, partFieldCodesAsync, createPartSetRunner, partPoolWorkersOf, partOccOf, partBodyHidOf, partFieldNeedsOwn, partFieldMap, markCutRegionLut, markCutChildLut, partBakeBoxOf, partBakeSlots, partBakeCrop, partBakeRewrite, partBakeRewriteMoved, bakeRegionLut, bakeChildLut, bakeRegionAnyHidden, bakeChildAnyHidden } from './vr-part-view.js?v=20261215-build9022'; // an earlier change: regions / child segments taken out of the body (the rules; the GPU side is the `part` block of startVrView)
import { partBakeStep } from './vr-part-bake-step-compare-1234.js?v=compare-1234';
import { partnerInputs, unitsPerMmOfSeries, resultRepresentativeVoxel } from './vr-pair-data.js?v=20261215-build9022';
import { findSamplePartners, loadSamplePartnerFiles, loadSamplePartnerProject, loadSamplePairs } from './data-load-compare-1242.js?v=compare-1242';
import { samplePartners } from './sample-sets.js?v=20261215-build9022';
import { analysisRunsContain } from './run-length.js?v=20261215-build9022';
import { createPairStore, isPairId } from './vr-pair-store.js?v=20261215-build9022'; // stage 3: the partner's own points / distances
import { loadPartnerName, practiceSeriesName } from './sample-registry.js?v=20261215-build9022'; // the sample pair row of the menu (stage 3): which partner the open dataset has (sample-pairs.json) and its name (the partner's sample.json)
import { parseFiles, groupSeries } from './dicom.js?v=20261215-build9022';
import { HAND_PICK_TOL, sectionRayHit, recordVrPoint, resolveTriggerTarget, volumeGripAllowed, pressDragSection, createTriggerPress, dragShouldStart, DRAG_RECORD, sectionFollowStart, sectionFollowStep, sectionWristTurn, snapPlaneCenterIntoBox, rayLocalPlaneX, squareBandContains, squareContains, createHoverPulse, qMul, qInv, qRot, qAngleDeg, clampPlaneCenter, HAPTIC, normalizePointMode, surfaceVoxelFromHit, voxelToLocal, voxelSize, createStickGate, deleteSelected, createUndoStack, applyUndo, pointIsHidden } from './vr-point.js?v=20261215-build9022';
import { createVrPointMarkers, createSurfaceCursor } from './vr-point-markers.js?v=20261215-build9022';
import { createAnchorDots, dotBehindCard, ANCHOR_DOT_DIAMETER_M, LEG_WIDTH_M, LEG_MIN_ANGLE } from './vr-anchor-dots.js?v=20261215-build9022'; // the dot at the foot of a pinned label's leader
import { createLabelBatch } from './vr-label-batch.js?v=20261215-build9022-coldscan1'; // the name cards and their legs drawn in a few calls
import { buildClsData } from './point-cls.js?v=20261215-build9022';
import { createHiddenClsManager } from './hidden-cls-state.js?v=20261215-build9022';
import { onDatasetChange } from './dataset-reset.js?v=20261215-build9022';
import { shadeRangeStep, shadeValueAt, shadePosOf, createShadeAutoScheduler } from './cap-shade.js?v=20261215-build9022'; // the per-segment shading range (slider positions <-> data values);: the scheduler of the auto range
import { STEP_PRESS, stepClamp, createStepHold } from './value-step.js?v=20261215-build9022'; // ＋ / − of the data-value sliders: 10 per press, hold repeats and speeds up to 100
import { formatCtValue } from './utils.js?v=20261215-build9022';
import { createHoldTracker, createHoldRing, HOLD_RING_RADIUS, HOLD_RING_MIN_DIST } from './vr-hold-ring.js?v=20261215-build9022';
import { WHEEL_ITEMS, DEFAULT_WHEEL, normalizeWheelItems, migrateWheelSectionFlip, setWheelItem, moveWheelItem, clearWheelItem, createRingMenu, createWheelStick, createButtonPress } from './vr-ring.js?v=20261215-build9022';
import { getComments, getMarkersShown, onCommentsChange, commentMatchesSeries, commentTarget, removeComment, restoreComment, updateCommentPosition, updateCommentText, updateCommentColor } from './comments.js?v=20261215-build9022';
import { POINT_PALETTE, pointColor, normalizeColor } from './point-colors.js?v=20261215-build9022';
import { combineClassificationDistance, fourthChannelBytes } from './distance-field.js?v=20261215-build9022';
export { WebGlVolumeRenderer, webglVolumeEnabled } from './webgl-volume.js?v=20261215-build9022-pagebricks1'; // the page's WebGL volume (no WebGPU) is handed to app.js through this module's existing lazy load
import { makeChildPrefixGate, recoverChildPrefixIdle } from './vr-child-prefix-compare-1279.js?v=compare-1279';
import { BRICK as PREP_BRICK, thinHuData, computeBricksOf, halveData, buildEditMaskOf, buildChildIndexOf, packIndexRg, createVolumePrep } from './vr-volume-prep-compare-1279.js?v=compare-1279'; // the heavy pure steps of the preparation (bricks, the 256 copy, classification, distance field) run in a worker
import { createSwapGuard, runDataSwap, createUploadQueue, createSettleGate, createFrameGapMonitor, swapPlan, SWAP_STAGES, SETTLE_TIMEOUT_MS, LOAD_TIMEOUT_MS, CACHE_READ_TIMEOUT_MS, VR_STORE_FLUSH_MS, saveShouldWait, withTimeout } from './vr-data-switch-compare-1264.js?v=compare-1264'; // switching the data inside a running session
import { classifiedAt, marchClassificationHitInfo } from './vr-pick.js?v=20261215-build9022';
import { VR_TARGET_SIDE, volumeMeta, editDescsOf, regionItemsOf, childItemsOf, classifyStateOf, shownMask as shownMaskOf, shownRegions as shownRegionsOf, shownChildren as shownChildrenOf } from './vr-prep-inputs.js?v=20261215-build9022'; // stage 1 of the sample pairs: what the preparation reads is ONE object (inp); the page's own is pageInputs below
import { createSkipBuild, createSkipState, skipGrid, skipUsable } from './vr-skip-occupancy.js?v=20261215-build9022'; // the creep-skip occupancy bits of the combined texture (VR max-zoom cost)
import { createSegCutField } from './vr-segcut-field-compare-1271.js?v=compare-1271'; // PROTOTYPE (selective section): the cut side's field, built in a worker
import { createComboRebuild } from './vr-combo-rebuild-compare-1271.js?v=compare-1271';
import { hideBitsOn, hideBitsSame, hideBitsAny } from './vr-hide-field.js?v=20261215-build9022'; // the distance field of the visible content while a result / child is hidden //: the combined texture rebuilt off the frame when the shown segments change
import { setBusySlot, reportBusyProgress } from './progress-modal.js?v=20261215-build9022';
import { tr } from './i18n.js?v=20261215-build9022';
import { regionCustomName, regionChipTitle } from './region-name.js?v=20261215-build9022'; // the shared region name rule (name, else ID <atlas id>)
// ONE name rule for a result in every list (the 3D chip, the VR tree rows, the VR 解析 tab, the かんたん menu): "<number>. <name | ID <atlasId> | the segment names joined with +>" (region-name.js regionChipTitle)
const vrChipTitle=r=>{const g=analysisRegions.find(x=>x.id===r.rid);return g?regionChipTitle(g,tr):r.rid+'. '+r.segmentKeys.map(k=>tr(k)||k).join('+')};
import { wrapMenuText, stackMenuRows } from './vr-menu-text.js?v=20261215-build9022';
import { activeEventLevel, levelForSample, chooseEventLevel, levelSwitchItems, sampleHasLevel, levelSwitchTargets, canSwitchData, EVENT_LEVELS, datasetForSample, datasetLabel, eventModeOn, missionLines, simpleMenuSegments, triggerModeRow, labelTargets, triggerMode, TRIGGER_AT_START, resetPress, resetArmed, RESET_ARM_MS, simpleMenuLayout, SIMPLE_MENU, sliceOpacityValue, sliceDrawState, sliderHitTest, sliderGrabOffset, sliderValueAt, KNOB_GRAB_PX } from './event-mode.js?v=20261215-build9022'; // 体験会モード - the chosen level's mission on the help board, the かんたん menu
import { VIEW_TOGGLE_ID, VIEW_TOGGLE_BUTTON, SECTION_DELETE_ID, createViewToggle, createDoublePress, ringIdsFor } from './vr-view-toggle.js?v=20261215-build9022';
import { vrSpacingNote, vrVolumeText } from './vr-spacing-note.js?v=20261215-build9022';
import { NORM_LONG, physicalExtentsMm, longestMm, realMagnification, realHolderScale, startHolderScale, tutorialHolderScale, smallForTutorial, TUT_VOLUME_FWD, TUT_VOLUME_DOWN, magnificationText, createScaleTag, clampScale, pinchScale, scaleLimits, oversizeNote, planeFrameLocalScale, planeTagLocalScale, scaleLineText, scalePosOf, posToScale, scaleStep, viewTabScaleLayout } from './vr-real-scale-compare-1243.js?v=compare-1243';
import { createAutoQuality, autoFloor, STEP_LEVELS, STEP_CHOICES, stepChoiceScale, marchStep } from './vr-auto-quality.js?v=20261215-build9022';
import { createVrHuLine } from './vr-hu-line.js?v=20261215-build9022';
import { huMenuTexts, voxelFromHits } from './vr-hu-line-core.js?v=20261215-build9022';
import { setHuLineDeferred } from './hu-line-model.js?v=20261215-build9022';
import { createVrMeasure, LABEL_LIT_SCALE } from './vr-measure.js?v=20261215-build9022';
import { resetUserState } from './event-fresh.js?v=20261215-build9022'; // 最初から in the tutorial (practice data only, see tutorial-ui.js resetTutorialAll)
import { tutorialModeOn, createTutorialVr, createSlideViewer, panelTabs, TAB_H, PAGE_H, layoutLevelSlide, levelBoardH, menuAnnotation, menuTargetRect } from './tutorial-vr.js?v=20261215-build9022'; // チュートリアル on the help board (only made when tutorialMode is on);: the read-only guide, the level slide, the menu pointer
import { levelSlide, createSlideImages } from './tutorial-slides.js?v=20261215-build9022'; // the 体験会 level slides (ev board: the slide's picture)
import { vrInitialScaleOf } from './sample-registry.js?v=20261215-build9022';
import { TUT_SAMPLE } from './tutorial-data.js?v=20261215-build9022'; // the live tutorial runs on its practice data only
import { emit, scaleChanged, poseMoved } from './tutorial-signal.js?v=20261215-build9022'; // tutorial: one-line signals at the action sites (no-op without a listener)
import { horizAngleDeg } from './tutorial-orient.js?v=20261215-build9022'; // the tutorial's entry guidance (look right / left): head turn toward a board
import { createControllerHints, createEdgeArrow, createBoardArrow, boardSide, edgeArrowShown } from './tutorial-3d.js?v=20261215-build9022'; // the tutorial's 3D guides (controller button, edge arrow, arrow over the menu)
import { MAX_SECTION_PLANES, MAX_DEDICATED_SECTIONS, canAddDedicatedSection, sharedSectionInterval, nextPlaneColor, frameDepthTest, ARROW_LEN, ARROW_FLASH_MS, arrowFade, arrowShown, tagBehindTissue, sectionPage, pageOfPlane, SECTION_ROWS_PER_PAGE, FLING_UNDO_MS, FLING_DEBUG_MS, createVelocityTracker, flingDecision, frameOutOfView, outOfViewNow, createOutOfViewTracker, outOfViewRelease, flingDebugLines, capVelocity, flyStep, makeSectionSnapshot, restorePlan, createSectionUndo, undoButtonPlace } from './vr-section-frame.js?v=20261215-build9022';
import { createUndoButton } from './vr-undo-button.js?v=20261215-build9022';
import { createFlingDebugTag } from './vr-fling-debug.js?v=20261215-build9022';
import { EMPTY_PINCH, isHand, wristScrollGain, wristScrollSign, wristScrollKeep, NEAR_KINDS, boxDist, centeredBoxDist, squareOutlineDist, pickNearGrab, HAND_RAY_MODES, normalizeHandRay } from './vr-hand.js?v=20261215-build9022'; // hand tracking (Quest 3): pure helpers
import { createHandInput, HAND_LABEL_MOVE_M } from './vr-hand-view-compare-1247.js?v=compare-1247'; // the hand's ray, wrist menu, fingertips
import { LABEL_HIDE_DEFAULT, normalizeLabelHide, gpuOcclusionActive, depthVoxelSize, boardVisible, GHOST_ALPHA, EMBEDDED_ALPHA, occludedPass, pinMaterialState } from './vr-depth.js?v=20261215-build9022';
import { highlightColor, highlightIndex, createHighlightTracker, anyLit } from './region-highlight.js?v=20261215-build9022';
import { pinLine, pinPlaceLimited, pinPulledIntoTissue, pinDue, pinJudge, createScaleSettle, createLabelThinner, setLeaderIfMoved, createFaceCache, clippedAt, rayCovered, CARD_W0, CARD_H0, cardLayout, cardHalfW, cardHalfH } from './vr-label-occlusion.js?v=20261215-build9022';
import { brickOccupancy, writeBrickOccupancy } from './vr-brick-occupancy.js?v=20261215-build9022';
import { createProbeGate } from './measure-label.js?v=20261215-build9022';
import { recoverCachedClassSupport, tagClassSupportTexture, ctShadedSupport, supportProjectionOk, intersectSupportScissor } from './vr-ct-scissor.js?v=20261215-build9022-switchsupport1';
import { sliceIndex, sliceRange, boxFromRange, createSegScan, segScanStart, segScanStep, segsSubset, segsFromUniforms, contentKeyChanged, KEY_LEN, createContentBox } from './vr-content-box.js?v=20261215-build9022'; // the proxy box = the box of what can be drawn
import { regionVisible, setRegionVisible, onRegionVisibleChange, regionHidden, setRegionHidden, onRegionHiddenChange, regionLutAlpha, regionLutHiddenSlots, hiddenRegionVoxelOf, anyHiddenVoxel } from './region-visibility.js?v=20261215-build9022';
import { buildSegmentTree, pageTreeLines, ellipsize } from './segment-tree.js?v=20261215-build9022';
import { setRegionLabel, setRegionLabelOffset, withOffset, surfaceAnchor, voxelFromLocalVr, clampVoxel, labelLocal, offsetForLocal, vrVoxelStep, rectEdgePoint, leaderVisible, labelSegmentsShown, glowRid, keepLengthFactor, scaledStep, normalizeLabelOverlap, thinActive, LABEL_OVERLAP_MODES } from './analysis-label.js?v=20261215-build9022';
import { childLabelItem, childLabelItems, childLabelItemById, hasChildLabels, childLabelTitle, childVolumeMm3, childKeyAtHit, hitLabelRids, labelToggle, pairShifts } from './child-labels.js?v=20261215-build9022'; // a child segment's name label (hover card, pinned card) is the analysis label's, kept on the child
import { childByKey } from './child-segments.js?v=20261215-build9022';
import { hiddenShapeCount, showAllHiddenShapes } from './segments.js?v=20261215-build9022'; // stage 3: 「すべて表示（隠 N）」 of the かんたん menu
import { ringState, regionRingItems, partRingItems, regionRingName, applyRingItem, ringTargetOf } from './region-ring.js?v=20261215-build9022'; // stage 3: the long-press ring of a region / a child
import { createVrSelfCheck, selfCheckTexts } from './vr-self-check.js?v=20261215-build9022'; // 詳細 > 自己診断 (automated frame-time scenarios)
import { createScaleGuard, createFoveaGuard, createFlapGuard, variantFallback } from './vr-flicker-guard.js?v=20261215-build9022'; // flicker safety guard
import { eyeMetrics, volumeScissors, capFromPpv, capFromBudget, nextCap, foveaRect, outsideFovea, ringFovea, foveaWorth, foveaThreshold, foveaPixelSaving, qualityText, FOVEA_K, CAP_MIN, addVolumeEye, boxCoversView, pairComposites } from './vr-render-scale.js?v=20261215-build9022'; // data-resolution render scale + offscreen foveation
import { getMeasureStart, startMeasure, cancelMeasure, pickMeasureEnd, onMeasureStartChange, removeMeasurement, restoreMeasurements, measurementsOfPoint, seriesSpacing } from './measurements.js?v=20261215-build9022';
import { APP_BUILD } from './version.js?v=20261215-build9022';
import { wc, ww } from './ui-shell.js?v=20261215-build9022';
import { VOLUME_FWD, VOLUME_DOWN, MENU_OFFSET, HELP_OFFSET, HU_PANEL_OFFSET, EV_OFFSET, EV_WIDTH, EV_RES, MENU_WIDTH, MENU_CANVAS, HELP_WIDTH, HELP_RES, HIST_OFFSET, HIST_WIDTH, FOLLOW_ANGLE, FOLLOW_DIST } from './vr-layout.js?v=20261215-build9022';
import { onHistogramChange, getHistogramRange, getHistogramLog, setHistogramLog, setHistogramRange } from './histogram-ui.js?v=20261215-build9022';
import { createVrLabelHistogram, UNLABELED_COLOR, labelSlot, labelRegion } from './vr-label-histogram.js?v=20261215-build9022';
import { rangeRes } from './vr-histogram-layout.js?v=20261215-build9022';
import { dataAxis } from './segments.js?v=20261215-build9022'; // the histogram axis of the data (histogram.js axisFor + the series' value step)
import { getHuMode, setHuMode, HU_MODE_FILTERED, HU_MODE_RAW } from './effective-hu.js?v=20261215-build9022';
import { createVrHistogramPanel } from './vr-histogram-panel.js?v=20261215-build9022';
import { createXrTiming } from './vr-xr-timing.js?v=20261215-build9022';
import { createDrawDiagnostics, createPartLog, partLogFileName, PART_LOG_KEY } from './vr-part-log.js?v=20261215-build9022'; // the part-cut diagnostic log (kept in memory during the session, offered as a text file after it)
import { lightingGLSL, lightingVertexGLSL, materialVec, MATERIALS, materialKey, CUT_GAIN, DEPTH_FADE } from './lighting.js?v=20261215-build9022'; // one lighting model for the desktop volume, this VR / AR volume and the 3D-view meshes

const BG=new THREE.Color(0.035,0.045,0.05);
const BRICK=PREP_BRICK;
// gives the main thread back (an XR frame callback, input) between the slices of a long step inside a running session; scheduler.yield where the browser has it, else a timer
const yieldMain=()=>globalThis.scheduler?.yield?globalThis.scheduler.yield():new Promise(r=>setTimeout(r,0));
// 512 per side, like the default 3D plan: VR_TARGET_SIDE, vr-prep-inputs.js

export async function vrSupported(mode='immersive-vr'){
 try{return !!navigator.xr&&await navigator.xr.isSessionSupported(mode)}catch{return false}
}

export const vertexShader=`
uniform vec3 halfExt;
out vec3 vPos;
out vec3 vOrigin;
out vec3 vLightOff; // the shared headlight (lighting.js) in object space: the eye's right / up axes (rows of viewMatrix, per eye in XR) turned into the volume's frame, so a grabbed or flipped volume keeps its light above the viewer
void main(){
 vPos=position*halfExt;
 mat4 invModel=inverse(modelMatrix);
 vOrigin=(invModel*vec4(cameraPosition,1.0)).xyz;
 ${lightingVertexGLSL('invModel')}
 gl_Position=projectionMatrix*modelViewMatrix*vec4(vPos,1.0);
}`;

export const fragmentShader=`
precision highp float;
precision highp sampler3D;
precision highp usampler3D;
// VRL_MEDIUMP (Quest 3, default; ?vrprec=highp or the debug switch turns it off: VR_MEDIUMP below) = fp16 (Adreno 740: twice the ALU rate, half the
// registers) for the per-step segment values qc / f0..f3 / curF (q - 0.5 is taken in highp, so the sign of the 0.5 test stays exact), the shading results,
// the composited colour acc and the result index texture regionTex (nearest, 0..14). highp stays on everything along the ray (t, tcO / tcD, positions,
// depth, the jump dd), on the HU path (vol / sliceVol rg8-packed u16, bricks, distTex) and on every filtered value tested against 0.5: q / qm / fm / gQ
// (clsTex, cls4Tex) and editTex. Measured with fp16 emulated (packHalf2x16 round trip; SwiftShader runs mediump at fp32): a classification byte rounded to
// fp16 flips the 0.5 test where a thin segment only just crosses it (golden fat-sheet scene: 7.5 % of the drawn pixels > 2/255), editTex the same on a
// mask-only segment (0.4 %); with those highp: all golden scenes 0.06 % > 2/255 (isolated pixels on the fat sheets, the secant on fp16 f), practice data
// 0 % (max 2/255, no banding through translucent layers). Without the define VRL_MP = highp: the same program as before. VRL_SEG_OFF: a disabled
// segment's offset (1e9 overflows fp16; 4 > any |q - 0.5|)
#ifdef VRL_MEDIUMP
#define VRL_MP mediump
#define VRL_SEG_OFF 4.0
#else
#define VRL_MP highp
#define VRL_SEG_OFF 1e9
#endif
uniform sampler3D vol;
uniform sampler3D bricks; // per 8^3 brick: R, G = HU min / max; B = occupancy nibble of the mask-only segments
uniform vec3 halfExt;
uniform vec3 texDims;
uniform vec3 brickDims;
uniform float stepSize;
const float ACC_STOP=0.95; // rays stop once 95 % opaque (was 98.5 %): dense fat saturates early, so fewer steps
// diagnostics: 0 normal, 1 box only (no marching), 2 loop
// count heat map (blue = few iterations, red = 1024 or more), 3 no shading at
// hits (no refinement, no gradient), 4 no empty-space skipping
uniform int diag;
// perf (N1): limOn = 1 in the body's own pass of the low-resolution path, drawn after the parts: limTex is a copy of the depth they wrote, and the march ends just past it (a sample behind it can only give a hit that the depth test rejects: the rays are opaque, NoBlending)
uniform int limOn;
uniform highp sampler2D limTex;
uniform vec3 calib; // slope, intercept, signedBias
uniform vec4 segA[4]; // min, max, opacity, enabled
uniform vec4 segC[4]; // rgb, w=1: simple display (no refinement, no gradient)
uniform vec4 segM[4]; // material of the segment (lighting.js materialVec): ambient, spec, shininess, spare
// CT shading of the SLICE (setting ctShade, menu: スライスの塗り 単色 / CT濃淡, default CT濃淡). Solid (0) = exactly the slice as before the setting existed, nothing below changes it.
// CT shading (1), slice opacity above 0 %: the CT image with the segment's tint over it, but the tint colour is the segment colour x the CT value (the same ctLumHU as the slice-hidden case: the segment's own shading range ctShadeRange, floor 0.35, the one rule of docs/cap-shade.js; no separate tint formula and no fixed span), so a strong tint keeps the shading instead of covering it.
// At 0 % opacity (sliceSegOnly = 1, set by the host with sliceOpacity 1; also when the slice is cleared by the thumbstick click) only the segments' own region is drawn on the plane, no grey CT image, nothing outside it:
// solid = the flat segment colour at sliceTint opacity; CT shading = segment colour x CT value at the fixed opacity SEG_ALPHA (not tied to sliceTint, so the shading reads at the default 45 % too).
// ctLumHU (slice opacity 0 %, the slice image hidden) reads the value through the segment's OWN shading range (ctShadeRange[slot] = lower, upper; the host sets it every frame from segments.js segmentShadeRange: the segment's min..max cut to the data, or the range the user set in 濃淡の範囲): below the lower end = the darkest, above the upper end = the brightest, for every kind of data (no data-type test; the slice image's window sliceWindow only draws the slice image; docs/cap-shade.js has the same maths in JS). It is floored at CT_SHADE_MIN (0.35, fixed as before) so a low value never goes black. ctShadeBright is a gamma on that factor (pow(lum,1/b)): above 1 it lifts the dark end most and leaves the top at 1, so the bright end never clips; below 1 it darkens. ctShadeContrast then spreads that value about the middle of its range (pivot = (min+1)/2, min = CT_SHADE_MIN^(1/b)) by the factor c, clamped to 0.05..1: above 1 the dark and bright parts move apart again after the gamma has pulled them together; exactly 1 returns the gamma value untouched. The 3D surface and the cut-face cap always keep the flat segment colour.
uniform float sliceSegOnly;
uniform float ctShade;
uniform float ctShadeBright; // setting ctShadeBright (menu: 濃淡の明るさ 50..200 %, default 180 %): gamma on the CT factor, 1 = as before
uniform vec2 ctShadeRange[4]; // each segment slot's shading range (lower, upper), data values (ctLumHU only)
uniform float ctShadeContrast; // setting ctShadeContrast (menu: 濃淡のコントラスト 50..200 %, default 170 %): spread of the CT factor about the middle of its range, 1 = as before (the value is returned unchanged)
#define CT_SHADE_MIN 0.35 // the darkest level of the shading factor (fixed)
#define SEG_ALPHA 0.95 // 0 % + CT shading: the fill's opacity, whatever sliceTint is (the shader source is a plain template, so event-mode.js SLICE_SEG_ALPHA is checked equal by a unit test)
// hand-held section, object space: the kept side is
// dot(cutPlane.xyz,p) >= cutPlane.w (the far side from the eye). cutOn clips
// the volume; sliceOpacity > 0 draws the oblique CT slice on the plane,
// resampled every frame from sliceVol (the 512 data) with the app's window
// processed segments / edits: the same keep/exclude runs the
// WebGPU volume uses (gpuVolumeEditDescriptors), rasterised to RGBA, channel s
// = 1 where segment s is allowed (only for segments in editMask). Linear
// filtering + 0.5 gives a smooth boundary instead of voxel steps (diagnostic
// switch in 詳細: smooth / nearest / off)
uniform int editMask;
// segments decided by their mask alone (Closing / hole filling can add voxels outside the HU range)
uniform int editMaskOnly;
uniform sampler3D editTex;
// up to SECTION_PLANES sections: planeCount planes, bit i of planeCut = plane
// i clips (its removed half is dot(n,p) < w); every plane shows its slice,
// composited in depth order inside the kept interval. Only the planeCount planes in use are tested (the per-ray loops skip i >= planeCount)
#ifdef VRL_SEGCUT_LIMIT
#define SECTION_PLANES VRL_SEGCUT_LIMIT
const int planeCount=SECTION_PLANES;
#if defined(VRL_SHARED_INTERVAL) && defined(VRL_NO_GENERAL) && !defined(VRL_NO_EVENTS)
#define VRL_VISIBLE_CUTS
#endif
#else
#define SECTION_PLANES 10
uniform int planeCount;
#endif
#if defined(VRL_SEGCUT) && defined(VRL_SEGCUT_LIMIT) && SECTION_PLANES == 1 && defined(VRL_NO_GENERAL) && defined(VRL_OPAQUE) && !defined(VRL_NO_EVENTS) && !defined(VRL_CHILDREN) && !defined(VRL_REGIONS) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL)
#define VRL_SINGLE_PLAIN_CUT
#endif
uniform vec4 cutPlanes[SECTION_PLANES];
uniform int planeCut;
uniform float sliceOpacity;
// capOn paints the cut face flat in the segment colour (lit by the
// plane normal, as the app's section cap); sliceTint > 0 colours the slice
// where a visible segment is (same test as the volume, mask included)
uniform int capOn;
#ifdef VRL_SEGCUT
// PROTOTYPE (selective section): segPlane[i] = what plane i cuts. 0 = every slot (an ordinary section, its clip bit in planeCut); 1 + s = slot s only (a dedicated plane: on a slot of segCutKids its child
// segments, childTex G > 0, are kept; G is read only with VRL_CHILDREN); 16 + c = child segment c only (G = c). The host does not set a dedicated plane's clip bit. Several planes act at once: a voxel is cut
// when any plane that targets it has it on its cut side (and an ordinary section's clip still cuts everything: AND)
uniform int segPlane[SECTION_PLANES];uniform int segCutMask;uniform int segCutKids;
// segKidsAll: bit s = every child segment of slot s has a dedicated plane of its own (the march may then start where slot s and its children are first kept; see the start below)
uniform int segKidsAll;
// segCutField = the distance field of the slot of segCutMask (one bit, 0 = no field) with that slot's own voxels (no child) hidden (the bytes of the other shown slots and the kept children as seeds;
// tools/vr-step-count.mjs --section): the jump distance of a sample where that slot is cut (the other targets' tissue counts as present there: their samples are rejected one by one)
uniform sampler3D segCutField;
#if defined(VRL_CHILDREN) && defined(VRL_NOHIDE) && defined(VRL_NO_GENERAL) && defined(VRL_OPAQUE) && (!defined(VRL_SEGCUT_LIMIT)||defined(VRL_FIXED_CUT_QUEUE)) && !defined(VRL_NO_EVENTS) && !defined(VRL_REGIONS) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL)
#define VRL_C3_CELLS
#endif
#if (defined(VRL_OPAQUE)&&!defined(VRL_CHILDREN)) || defined(VRL_C3_CELLS)
uniform int segCutSkip;
uniform highp usampler3D segCutSkipTex;
#endif
#endif
uniform float sliceTint;
uniform vec2 sliceWindow; // center, width
uniform float sliceAir; // HU at or below which the slice is transparent
// surface search 1 = fast (2 secant guesses + 1 bisection on the
// interpolated value), 0 = exact (6 bisections)
uniform int refine;
uniform sampler3D sliceVol;
in vec3 vPos;
in vec3 vOrigin;
in vec3 vLightOff;
out highp vec4 outColor;
${lightingGLSL()}// the depth of the first thing the ray shows (a surface hit or the cut face) is written to gl_FragDepth, so lines / labels drawn later are depth tested against the tissue
// (a label behind it is clipped at the outline). The same two matrices as the vertex shader's gl_Position. Pixels without a hit keep the box face's depth (gl_FragCoord.z, as before),
// a ray that shows nothing is discarded (no depth, AR stays see-through). depthBias() (object space, = depthBias in vr-depth.js: DEPTH_BIAS_RAY * the voxel's extent along the ray + DEPTH_BIAS_MIN * voxelMin) pushes the
// written depth behind the surface so things lying ON it (points at voxel centres / lines recorded on a surface or a cut face, also with an anisotropic spacing) stay in front.
uniform mat4 projectionMatrix;
uniform mat4 modelViewMatrix;
const float DEPTH_BIAS_RAY=0.5;
const float DEPTH_BIAS_MIN=1.5;
float gDepthT=-1.0;
void depthMark(float tt,float a){if(gDepthT<0.0&&a>0.02)gDepthT=tt;}
vec2 hitBox(vec3 o,vec3 d){
 vec3 inv=1.0/d;vec3 a=(-halfExt-o)*inv;vec3 b=(halfExt-o)*inv;
 vec3 lo=min(a,b);vec3 hi=max(a,b);
 return vec2(max(lo.x,max(lo.y,lo.z)),min(hi.x,min(hi.y,hi.z)));
}
// entry-face normal: the box face the ray enters through, as the OUTWARD unit normal (object space; the camera is outside the box). A surface hit on that face itself (tissue reaches the edge of the volume: a
// cropped / cut scan) has no iso-surface there, so the one-sided gradient is only noise and the face rendered as a porous granular patch with the inside showing through (sample2 / sample3).
// main() flat-shades a hit within one step of the entry face with this normal (faceEnd); the six gradient fetches are not made for it.
vec3 entryFaceNormal(vec3 o,vec3 d){
 vec3 inv=1.0/d;vec3 a=(-halfExt-o)*inv;vec3 b=(halfExt-o)*inv;
 vec3 lo=min(a,b);
 vec3 n=vec3(0.0);
 if(lo.x>=lo.y&&lo.x>=lo.z)n.x=-sign(d.x);else if(lo.y>=lo.z)n.y=-sign(d.y);else n.z=-sign(d.z);
 return n;
}
// content box (vr-content-box.js), object space centre / half extents; boxH.x = 0: none. A ray that misses it is discarded at once (it
// crosses only air: the box holds everything that can be drawn) and the march ends at its exit. The proxy geometry stays the full box: the ray
// direction is interpolated from the proxy's faces and the march is sensitive to its last bit (a different proxy re-phases the jumps), so the
// entry, the ray parameter and every sample position stay those of the full box: a ray that is not discarded renders exactly as before
// (tools/vr-render-golden.mjs, content-box proof). boxEntry = 1 (reference only, not used by the app) also starts the march at the content box
uniform vec3 boxC;
uniform vec3 boxH;
uniform int boxEntry;
uniform vec3 segBoxC, segBoxH;
vec2 hitContent(vec3 o,vec3 d){
 bool segBox=boxEntry==0&&segBoxH.x>0.0;vec3 c=segBox?segBoxC:boxC,h=segBox?segBoxH:boxH;
 vec3 inv=1.0/d;vec3 a=(c-h-o)*inv;vec3 b=(c+h-o)*inv;
 vec3 lo=min(a,b);vec3 hi=max(a,b);
 return vec2(max(lo.x,max(lo.y,lo.z)),min(hi.x,min(hi.y,hi.z)));
}
vec3 gInv=vec3(0.0); // 0.5 / halfExt, set once in main (was three divisions per call)
vec3 texCoord(vec3 p){return vec3(p.x*gInv.x+0.5,0.5-p.y*gInv.y,p.z*gInv.z+0.5);}
// analysis results: the result index per voxel (0 none, 1..255 = the result's position in the list,: one index PER RESULT, it used to be one per colour, 1..14), read only where a
// colour is chosen (surface hit, cut face, slice tint), never per step; the hit is sampled a little inside the surface.
// Compiled only with VRL_REGIONS (a session without results runs the shader as before: the branch alone cost
// about 14 % on SwiftShader)
#ifdef VRL_REGIONS
uniform VRL_MP sampler3D regionTex;
// the look-up table of the results, 256 x 1 float RGBA, texel i = result i: rgb = its colour (the working colour space), a = the segments it is drawn on (bit s for segment slot s) when it is SHOWN, 0 when it is hidden.
// Showing / hiding a result rewrites its texel (4 KB), nothing else: the index texture and every prepared byte stay as they are.
// a colour applies only to a surface of a segment its results belong to (the bits of a); the colour is read 0.75 voxel inside the hit on the
// 256³ grid, so next to a fat result a soft-tissue surface used to take the fat result's colour
uniform highp sampler2D regionLut;
uniform int regionAnyHidden; // an earlier change: 1 = at least one result is hidden (its shape): only then is regionHiddenAt read at all (0 = nothing hidden: the reads are skipped, the picture is the same)
// view-perf (n730): VRL_NOHIDE = the program of a session state in which NOTHING is hidden (regionAnyHidden = childAnyHidden = 0, no part taken out). The two uniforms read as the
// constant 0 and the two hidden tests as false, so the branches that only these gate in the loops (passH, prevHid, hideGrad, ...) are removed by the compiler instead of being compiled and skipped at run time (what the tables' other bits do, e.g. a child's colour bits, is untouched).
// With nothing hidden those uniforms ARE 0 and those tests ARE false (the tables have no hide bit: regionLutHiddenSlots / row 1 a = 0, the uniforms are made from the same tables), so the picture is the program's
// without the define, bit for bit. The host draws with it only in that state (vr-view.js hideFreeOf) and with the program without it otherwise.
#ifdef VRL_NOHIDE
#define regionAnyHidden 0
#endif
vec3 regionColor(vec3 p,vec3 base,int s){
 int i=int(texture(regionTex,clamp(texCoord(p),vec3(0.0),vec3(0.999999))).r*255.0+0.5);
 if(i<1)return base;
 vec4 e=texelFetch(regionLut,ivec2(i,0),0);
 if(regionAnyHidden!=0&&((int(e.a+0.5)>>(8+s))&1)==1){int j=int(texture(regionTex,clamp(texCoord(p),vec3(0.0),vec3(0.999999))).g*255.0+0.5);if(j<1||j==i)return base;e=texelFetch(regionLut,ivec2(j,0),0);} // an earlier change: the colour index's result is HIDDEN here (its index is grown / nearest on a reduced grid): the voxel is drawn as the hide index's own result
 return ((int(e.a+0.5)>>s)&1)==1?e.rgb:base;
}
// an earlier change: a HIDDEN result (region.hidden, the shape) is drawn like a hidden child segment: its voxels are no hit (the ray goes on), no cut face, no slice tint, on the
// slots of its own segments only. Bits 8..11 of its texel's a = the slots it is hidden on (region-visibility.js regionLutAlpha; a hidden result has no colour bits). Read only at a candidate hit / cut face / slice pixel, never per step.
// an earlier change: read from the texture's G channel = the HIDE index (vr-volume-prep.js hideIndexOf: never grown, so a hidden result does not take a voxel layer of its neighbours); R = the colour index above
bool regionHiddenAt(vec3 tc,int s){
#ifdef VRL_NOHIDE
 return false;
#endif
 int i=int(texture(regionTex,clamp(tc,vec3(0.0),vec3(0.999999))).g*255.0+0.5);
 if(i<1)return false;
 return ((int(texelFetch(regionLut,ivec2(i,0),0).a+0.5)>>(8+s))&1)==1;
}
int regionVis(vec3 p,int si){if(si<0||regionAnyHidden==0)return si;return regionHiddenAt(texCoord(p),si)?-1:si;}
#else
vec3 regionColor(vec3 p,vec3 base,int s){return base;}
#endif
// ==== CHILD SEGMENTS, block A: compiled only with VRL_CHILDREN (a session whose data has child segments). Separate from the results above: its own index texture childTex and look-up table childLut.
// childTex: 0 = none, 1..255 = the child segment's index per voxel (nearest, the same <= 256 grid as regionTex). childLut: 256 x 3 RGBA32F (row 2 = the child's material ambient / spec / shininess and its opacity), texel i = child i. Row 0: rgb = its colour (working colour space), a = the parent's slot
// bits (bit s) while it is SHOWN, 0 while hidden. Row 1: lower, upper (its own cut-face shading range, data values), flatMask (bit s: shown in the simple / flat mode), hiddenMask (bit s: HIDDEN = INVISIBLE: a hit on it is
// no hit, the ray goes on). A child's colour replaces its parent's inside its voxels (below the results' colour: where a result and a child overlap the result's colour still shows; a result hidden = its colour only).
// regionColor / sliceColor are re-pointed to the child-aware versions by #define AFTER their definitions (their own text and every anchor stays as before); without VRL_CHILDREN none of this is compiled.
#ifdef VRL_CHILDREN
uniform VRL_MP sampler3D childTex;
uniform highp sampler2D childLut;
int childIdAt(vec3 tc){return int(texture(childTex,clamp(tc,vec3(0.0),vec3(0.999999))).r*255.0+0.5);}
#ifndef VRL_PART
ivec2 childIdsAt(vec3 tc){return ivec2(texture(childTex,clamp(tc,vec3(0.0),vec3(0.999999))).rg*255.0+vec2(0.5));}
#endif
int childHideIdAt(vec3 tc){return int(texture(childTex,clamp(tc,vec3(0.0),vec3(0.999999))).g*255.0+0.5);} // an earlier change: the hide index (G), see childHiddenAt
uniform int childAnyHidden; // an earlier change: 1 = at least one child segment is hidden (as regionAnyHidden): only then is the per-sample hidden test of the loops read (hideAnyOn)
#ifdef VRL_NOHIDE
#define childAnyHidden 0
#endif
vec4 childRow(vec3 tc){int i=childIdAt(tc);return i<1?vec4(0.0):texelFetch(childLut,ivec2(i,1),0);}
vec3 childBase(vec3 p,vec3 base,int s){
 int i=childIdAt(texCoord(p));
 if(i<1)return base;
 vec4 e=texelFetch(childLut,ivec2(i,0),0);
 if(((int(e.a+0.5)>>s)&1)==0&&((int(texelFetch(childLut,ivec2(i,1),0).a+0.5)>>s)&1)==1){int j=childHideIdAt(texCoord(p));if(j<1||j==i)return base;e=texelFetch(childLut,ivec2(j,0),0);} // an earlier change: the colour index's child is HIDDEN here (dilated on a reduced grid): the voxel is drawn as the hide index's own child
 return ((int(e.a+0.5)>>s)&1)==1?e.rgb:base;
}
vec3 regionColorC(vec3 p,vec3 base,int s){return regionColor(p,childBase(p,base,s),s);}
#if !defined(VRL_PART) && !defined(VRL_NO_EVENTS) && !defined(VRL_SEGCUT_LIMIT) && !defined(VRL_SHARED_INTERVAL) && !defined(VRL_FIXED_CUT_QUEUE)
#define VRL_CAP_CHILD_LOOK
// Ordered caps use the same point for hidden ownership, child appearance,
// and its colour. Do not reuse these nearest indices across different points.
vec3 capRegionColor(vec3 p,vec3 base,int s){return regionColor(p,base,s);}
#endif
#define regionColor(p,base,s) regionColorC(p,base,s)
// the hit's opacity and material come from the child shown there (childLut row 2 = ambient, spec, shininess, opacity): segA / segM are re-pointed to global per-fragment copies (set from the uniforms at the start of main, rewritten at each
// candidate hit by childLook), so every read below (alpha, the lighting's material, the cut face) sees the child's own values; the uniforms themselves are read through uSegA / uSegM
vec4 segAC[4];vec4 segMC[4];
void initSegCopies(){for(int i=0;i<4;i++){segAC[i]=segA[i];segMC[i]=segM[i];}}
vec4 uSegA(int i){return segA[i];}
vec4 uSegM(int i){return segM[i];}
#define segA segAC
#define segM segMC
void childLook(int ci,int s){
 if(ci>0&&((int(texelFetch(childLut,ivec2(ci,0),0).a+0.5)>>s)&1)==1){vec4 m=texelFetch(childLut,ivec2(ci,2),0);segAC[s].z=m.w;segMC[s]=vec4(m.xyz,0.0);}
 else{segAC[s].z=uSegA(s).z;segMC[s]=uSegM(s);}
}
// a HIDDEN child (row 1 hiddenMask, bit s) hides its voxels, without exception: a hidden segment is invisible and not counted. an earlier change: which child a voxel belongs to for HIDING is the texture's G channel
// (the hide index, vr-volume-prep.js hideIndexOf: not dilated, so a hidden child does not take a voxel layer of its neighbours); R (childIdAt) stays the colour / material / flat-mode index
bool childHiddenAt(vec3 tc,int s){
#ifdef VRL_NOHIDE
 return false;
#endif
 int i=childHideIdAt(tc);
 if(i<1)return false;
 return ((int(texelFetch(childLut,ivec2(i,1),0).a+0.5)>>s)&1)==1;
}
int childVis(vec3 p,int si){if(si<0)return si;return childHiddenAt(texCoord(p),si)?-1:si;}
// an earlier change: the child whose look (material / opacity) a cut face or a slice pixel takes on slot s: the colour index's (R), but where that child is HIDDEN on s (R is dilated on a reduced grid) the hide index's own (G),
// 0 = none (the segment's own look) when that is the same child: the rule of childBase's colour. Nothing hidden: R, as before.
int childLookIdAt(vec3 tc,int s){
 int i=childIdAt(tc);
 if(i>=1&&((int(texelFetch(childLut,ivec2(i,0),0).a+0.5)>>s)&1)==0&&((int(texelFetch(childLut,ivec2(i,1),0).a+0.5)>>s)&1)==1){int j=childHideIdAt(tc);return j==i?0:j;}
 return i;
}
#ifndef VRL_PART
#ifdef VRL_CAP_CHILD_LOOK
int capChildLook(vec3 p,int s,out vec3 base){
 base=vec3(0.0);
 if(s<0)return s;
 ivec2 ids=childIdsAt(texCoord(p));
 int r=ids.x,g=ids.y;
 vec4 ge=vec4(0.0);
#ifndef VRL_NOHIDE
 if(g>0){
  ge=texelFetch(childLut,ivec2(g,1),0);
  if(((int(ge.a+0.5)>>s)&1)==1)return -1;
 }
#endif
 vec4 col=r>0?texelFetch(childLut,ivec2(r,0),0):vec4(0.0);
 bool shown=((int(col.a+0.5)>>s)&1)==1;
 if(!shown&&r>0){
#ifdef VRL_NOHIDE
  vec4 re=texelFetch(childLut,ivec2(r,1),0);
#else
  vec4 re=r==g?ge:texelFetch(childLut,ivec2(r,1),0);
#endif
  if(((int(re.a+0.5)>>s)&1)==1){
   r=r==g?0:g;
   col=r>0?texelFetch(childLut,ivec2(r,0),0):vec4(0.0);
   shown=((int(col.a+0.5)>>s)&1)==1;
  }
 }
 if(shown){
  vec4 m=texelFetch(childLut,ivec2(r,2),0);
  segAC[s].z=m.w;segMC[s]=vec4(m.xyz,0.0);
  base=col.rgb;
 }else{
  segAC[s].z=uSegA(s).z;segMC[s]=uSegM(s);
  base=segC[s].rgb;
 }
 return s;
}
#endif
void childHitAt(vec3 tc,int slot,inout ivec2 ids,out bool hidden,inout bool simple){
 if(ids.x<0)ids=childIdsAt(tc);
 int r=ids.x,g=ids.y;
 vec4 re=r<1?vec4(0.0):texelFetch(childLut,ivec2(r,1),0);
 vec4 ge=vec4(0.0);bool haveG=false;
 hidden=false;
#ifndef VRL_NOHIDE
 if(g>=1){
  ge=g==r?re:texelFetch(childLut,ivec2(g,1),0);haveG=true;
  hidden=((int(ge.a+0.5)>>slot)&1)==1;
 }
#endif
 if(!hidden&&((int(re.a+0.5)>>slot)&1)==1){
  if(!haveG)ge=g<1?vec4(0.0):g==r?re:texelFetch(childLut,ivec2(g,1),0);
  r=g;re=ge;
 }
 if(((int(re.b+0.5)>>slot)&1)==1)simple=true;
 childLook(r,slot);
}
#endif
#endif
// ==== end of CHILD SEGMENTS block A ====
// an earlier change: VRL_HIDE = something can be hidden (a child segment or a result): the loops' "a hit on a hidden voxel is no hit" code is compiled with it. Made here from the two data defines (no new program set).
#ifdef VRL_CHILDREN
#define VRL_HIDE
#endif
#ifdef VRL_REGIONS
#ifndef VRL_HIDE
#define VRL_HIDE
#endif
#endif
${PART_GLSL}
// an earlier change: hideAt = the voxel at tc is a HIDDEN part (a hidden child or a hidden result) of slot s, the same test as passH in the loops.
// hideGrad = the gradient of that hidden indicator over one voxel of the index grid (central differences, pointing INTO the hidden part, object space), for the cut a hidden part leaves (as the WebGPU volume's
// regionHiddenNormal / hiddenChildNormal). Both are read only on a ray that has just passed a hidden part (prevHid / hitHid below), never otherwise.
#ifdef VRL_HIDE
// hideVMode = 1 when the combined texture's alpha holds the distance field of the VISIBLE content (vr-hide-field.js: min(ordinary field, field of the segment
// without its hidden parts), complete, built for exactly the current hidden state on the shown slots). The ray may then jump from a sample inside a hidden part (the field sees the cut the part leaves), so the no-jump rule after a hidden
// sample (prevHid, below) is off. 0 (the default, any rebuild running, a hidden state the bytes were not built for) keeps the rule: the bytes are never above the ordinary field, so the rule is safe with them. The programs of a
// detached part (partKind 1 / 2: its cut is not in the hide index) and the partner keep the rule always. n731 perf ③: the body while parts are out (partKind 0) drops it too when hideVMode is 1, which the host sets then only
// while the bytes were built with the body's cut as a hidden source (vr-part-view.js partBodyHidOf: voxels the field surely hides) for exactly the field the body reads
uniform int hideVMode;
#ifdef VRL_PART
bool hideFieldOk(){return partKind==0&&hideVMode>0;}
#else
bool hideFieldOk(){return hideVMode>0;}
#endif
bool hideAnyOn(){ // something is hidden (a uniform each: no texture read)
#ifdef VRL_REGIONS
 if(regionAnyHidden!=0)return true;
#endif
#ifdef VRL_CHILDREN
 if(childAnyHidden!=0)return true;
#endif
 return false;
}
bool hideAt(vec3 tc,int s){
#ifdef VRL_CHILDREN
 if(childHiddenAt(tc,s))return true;
#endif
#ifdef VRL_REGIONS
 if(regionAnyHidden!=0&&regionHiddenAt(tc,s))return true;
#endif
 return false;
}
vec3 hideGrad(vec3 tc,int s){
#ifdef VRL_CHILDREN
 vec3 d=1.0/max(vec3(textureSize(childTex,0)),vec3(1.0));
#else
 vec3 d=1.0/max(vec3(textureSize(regionTex,0)),vec3(1.0));
#endif
#ifdef VRL_PART
 // an earlier change: at the cut of a part (the field near its 0.5 level) the normal is the field's gradient (smooth), pointing into what is hidden: the field's rise in the body (it hides the part), its fall in a part
 // only ON the field's cut (within about half a voxel of its 0.5 level, where the bisection puts a hit on it): a hidden part's own cut beside it keeps its normal below
 {vec4 a=partFieldA[s],b=partFieldB[s];float f0=partFieldAt(tc,a,b); // slot s's field (a part: its share of it, the seams too; 0 where slot s has none)
  if(abs(f0-0.5)<0.08){vec3 g=vec3(partFieldAt(tc+vec3(d.x,0.0,0.0),a,b)-partFieldAt(tc-vec3(d.x,0.0,0.0),a,b),partFieldAt(tc+vec3(0.0,d.y,0.0),a,b)-partFieldAt(tc-vec3(0.0,d.y,0.0),a,b),partFieldAt(tc+vec3(0.0,0.0,d.z),a,b)-partFieldAt(tc-vec3(0.0,0.0,d.z),a,b));
   if(partKind!=0)g=-g;vec3 vx=2.0*halfExt*d;return vec3(g.x/max(vx.x,1e-6),-g.y/max(vx.y,1e-6),g.z/max(vx.z,1e-6));}}
#endif
 vec3 g=vec3(0.0); // (n730): the six neighbour reads in one loop (one hideAt in the compiled program per hideGrad instead of six: compile time), the same 0 / 1 differences as before
 for(int a=0;a<6;a++){vec3 e=a<2?vec3(1.0,0.0,0.0):(a<4?vec3(0.0,1.0,0.0):vec3(0.0,0.0,1.0));bool p=(a&1)==0;if(hideAt(p?tc+e*d:tc-e*d,s))g+=p?e:-e;}
 vec3 voxel=2.0*halfExt*d;
 return vec3(g.x/max(voxel.x,1e-6),-g.y/max(voxel.y,1e-6),g.z/max(voxel.z,1e-6));
}
#endif
float huAt(vec3 tc0){
 vec3 tc=clamp(tc0,vec3(0.0),vec3(0.999999));
 vec2 q=texture(vol,tc).rg*255.0;
 return (q.x+q.y*256.0-calib.z)*calib.x+calib.y;
}
// brightness factor (CT_SHADE_MIN..1) at a given HU through the segment's own shading range ctShadeRange[s], used by sliceColor only (the slice-hidden fill and, since this change, the tint over the visible slice image); 1 when the setting is off or segment s is shown in the simple (flat) mode
float ctLumHU(float hu,int s){
 if(ctShade<0.5||diag==3||segC[s].w>0.5)return 1.0; // diag 3 = 陰影なし (flat): no CT factor either
 vec2 rg=ctShadeRange[s];float t=clamp((hu-rg.x)/max(rg.y-rg.x,1e-3),0.0,1.0); // the segment's own shading range
 float g=1.0/max(ctShadeBright,0.1),l=pow(mix(CT_SHADE_MIN,1.0,t),g);
 if(ctShadeContrast==1.0)return l; // 100 % = the gamma value itself, bit for bit
 float p=0.5*(pow(CT_SHADE_MIN,g)+1.0);return clamp(p+(l-p)*ctShadeContrast,0.05,1.0);
}
bool editAllows(int s,vec3 tc){
 if(((editMask>>s)&1)==0)return true;
 return texture(editTex,clamp(tc,vec3(0.0),vec3(0.999999)))[s]>=0.5;
}
// ==== CHILD SEGMENTS, block A2 (after ctLumHU): the shading factor at the object position p. Where a child segment is shown on slot s: its OWN range (childLut row 1: lower, upper) and its flat mode, else ctLumHU as always. Used by sliceColorC (block B)
// and by the WebGL page's cut-face shading (webgl-volume.js capShadeF) when it takes child segments in. Compiled only with VRL_CHILDREN.
#ifdef VRL_CHILDREN
#define CT_LUM_SLOT ctLumHU
float ctLumAt(vec3 p,float hu,int s){
 int i=childIdAt(texCoord(p));
 if(i<1)return CT_LUM_SLOT(hu,s);
 if(((int(texelFetch(childLut,ivec2(i,0),0).a+0.5)>>s)&1)==0)return CT_LUM_SLOT(hu,s);
 vec4 e=texelFetch(childLut,ivec2(i,1),0);
 if(ctShade<0.5||diag==3||((int(e.b+0.5)>>s)&1)==1)return 1.0;
 float t=clamp((hu-e.x)/max(e.y-e.x,1e-3),0.0,1.0);
 float g=1.0/max(ctShadeBright,0.1),l=pow(mix(CT_SHADE_MIN,1.0,t),g);
 if(ctShadeContrast==1.0)return l;
 float p0=0.5*(pow(CT_SHADE_MIN,g)+1.0);return clamp(p0+(l-p0)*ctShadeContrast,0.05,1.0);
}
#endif
// ==== end of CHILD SEGMENTS block A2 ====
// precomputed classification: per segment, 0.5 + (HU distance
// inside its range)/2048, folded with the processing mask, one byte each.
// The trilinear value crosses 0.5 where the HU crosses the threshold (linear
// map), so one fetch replaces HU decode + range test + mask fetch.
uniform int useCls;
uniform sampler3D clsTex;
uniform ivec4 clsChan; // channel of each segment (-1: none); only active segments are stored
// with four stored segments the combined texture (channels 0..2 + distance alpha) cannot hold the fourth one; its
// classification bytes come from this R8 texture (VRL_CLS4 variants, chan 3): read into q.a after the alpha served the jump test
uniform sampler3D cls4Tex;
// exact creep skip (docs/vr-skip-occupancy.js). One bit per dual cell (the trilinear footprint c0..c0+1 of a sample) of the combined texture, 4x4x4 cells per texel (RG32UI,
// bit = x + 4y + 16z, low word z 0..1): set when every shown channel is below 0.5 and the alpha byte is <= 2 at all eight corners, i.e. when the loop below would classify the sample as
// outside every shown segment without a jump. Such a sample costs no clsTex fetch (the texel is read once per block, then bits). useSkip is 0 until the bits describe exactly the texture the GPU holds.
uniform int useSkip;
uniform highp usampler3D skipTex;
// distance field: per segment channel (same layout as clsTex) a
// lower bound, in voxels, of the distance to the voxels around that
// segment's surface (distance-field.js). With useDist > 0 the ray jumps
// (d - 2) voxels whenever the smallest enabled distance d is at least 3
// (sphere tracing: no surface can lie inside the jump), and samples at the
// fine step only near surfaces. voxelMin = object-space size of the smallest
// voxel side of that grid. Nearest sampling.
uniform sampler3D distTex;
uniform int useDist;
uniform int distInCls; // the combined distance field (min over the shown segments) is the classification texture's alpha: one fetch per step
uniform float voxelMin;
uniform vec3 voxelSize; // object-space voxel size per axis (the coarser of the rendered grid and the data grid), for the depth bias
float depthBias(vec3 d){return DEPTH_BIAS_RAY*dot(abs(d),voxelSize)+DEPTH_BIAS_MIN*voxelMin;}
float distAt(vec3 tc){
 vec4 q=texture(distTex,clamp(tc,vec3(0.0),vec3(0.999999)))*255.0;float m=255.0;
 for(int s=0;s<4;s++){int c=clsChan[s];if(c>=0&&segA[s].w>0.5)m=min(m,q[c]);}
 return m;
}
// the value the last segmentIndexAt sampled: HU, or the
// classification vector; the surface search reuses it as the outside sample
float gHu=0.0;vec4 gQ=vec4(0.0);
int segmentIndexFromQ(vec4 q){
 gQ=q;
 for(int s=0;s<4;s++){int c=clsChan[s];if(c>=0&&segA[s].w>0.5&&q[c]>=0.5)return s;}
 return -1;
}
bool rawSegmentMember(int s,float v,vec3 tc){
 vec4 a=segA[s];
 return a.w>0.5&&(((editMaskOnly>>s)&1)==1||(v>=a.x&&v<=a.y))&&editAllows(s,tc);
}
int segmentIndexAt(vec3 tc){
 if(useCls>0){
  vec4 q=texture(clsTex,clamp(tc,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
  q.a=texture(cls4Tex,clamp(tc,vec3(0.0),vec3(0.999999))).r;
#endif
  return segmentIndexFromQ(q);
 }
 float v=huAt(tc);gHu=v;
 for(int s=0;s<4;s++)if(rawSegmentMember(s,v,tc))return s;
 return -1;
}
// signed distance-like value of segment s at the last sample: >= 0 inside
float segValue(int s);
// the largest enabled-segment value at the last sample (negative when the sample is in no segment)
float maxSegValue(){float m=-1e9;for(int s=0;s<4;s++)if(segA[s].w>0.5)m=max(m,segValue(s));return m;}
float segValue(int s){if(useCls>0){int c=clsChan[s];return c>=0?gQ[c]-0.5:-1.0;}vec4 a=segA[s];return gHu<a.x?gHu-a.x:a.y-gHu;}
// 0 = no enabled segment in the brick, 1 = mixed, 2+s = every
// sample in the brick is segment s (range holds the brick's min..max, no
// earlier enabled segment overlaps, no processing mask on s): a ray already
// inside s crosses it without sampling. Bricks carry one voxel of overlap.
// a mask-only segment is a candidate of the brick only when the brick holds a voxel of its mask
// (occupancy bit s in the B channel), not for every brick: the HU range says nothing about such a segment
int brickClass(vec3 tc){
 vec3 mm=texture(bricks,clamp(tc,vec3(0.0),vec3(0.999999))).rgb;int occ=int(mm.z+0.5);
 for(int s=0;s<4;s++){vec4 a=segA[s];if(a.w>0.5&&(((editMaskOnly>>s)&1)==1?((occ>>s)&1)==1:(a.y>=mm.x&&a.x<=mm.y))){if(mm.x>=a.x&&mm.y<=a.y&&((editMask>>s)&1)==0)return 2+s;return 1;}}
 return 0;
}
bool brickMayContain(vec3 tc){return brickClass(tc)>0;}
// distance along dir (object space) to leave the current brick
float brickExit(vec3 tc,vec3 dir){
 vec3 dtc=vec3(dir.x/(2.0*halfExt.x),-dir.y/(2.0*halfExt.y),dir.z/(2.0*halfExt.z));
 vec3 cell=floor(clamp(tc,vec3(0.0),vec3(0.999999))*brickDims);
 float best=1e20;
 for(int i=0;i<3;i++){
  if(abs(dtc[i])>1e-8){
   float edge=(dtc[i]>0.0?cell[i]+1.0:cell[i])/brickDims[i];
   float dt=(edge-tc[i])/dtc[i];
   if(dt>1e-7)best=min(best,dt);
  }
 }
 return best;
}
float sliceHU(vec3 p){
 vec2 q=texture(sliceVol,clamp(texCoord(p),vec3(0.0),vec3(0.999999))).rg*255.0;
 return (q.x+q.y*256.0-calib.z)*calib.x+calib.y;
}
float sliceGray(vec3 p){
 return clamp((sliceHU(p)-(sliceWindow.x-0.5*sliceWindow.y))/max(sliceWindow.y,1e-3),0.0,1.0);
}
// gloss trial: the slice fill (slice opacity 0 %) of a tissue-look segment (segM.w > 0.5: skin / muscle / fat) is lit like its surface: the plane's normal (the plane under p: the cutPlanes entry p lies on), turned to the viewer, no rim, the highlight at CUT_GLOSS of the surface's (lighting.js vrlRealCut). col already has the CT shading in it and keeps it. Any other segment gets col back untouched.
vec3 sliceLook(vec3 p,vec3 col,int si,vec3 rd,vec3 ro){
#ifdef VRL_CHILDREN
 childLook(childLookIdAt(texCoord(p),si),si); // an earlier change: as the colour (childLookIdAt)
#endif
 vec4 m=segM[si];
 if(m.w<0.5||m.w>3.5)return col; // 0 = plain, 4..9 = the older looks (lighting.js REAL_WEAK / REAL_TRIAL): no cut-face look
 int bi=0;float bd=1e30;
 for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;float dd=abs(dot(cutPlanes[i].xyz,p)-cutPlanes[i].w);if(dd<bd){bd=dd;bi=i;}}
 return vrlRealCut(col,cutPlanes[bi].xyz,-rd,vLightOff,vrlDepth01(dot(p-ro,rd),ro,halfExt));
}
// the slice is transparent at or below sliceAir HU (air by default; raise it to hide fat
// as well), before any tint; it reaches the set opacity 10 HU above the threshold
vec4 sliceColorOf(vec3 p,vec3 rd,vec3 ro,int knownSlot){
 float hu=sliceHU(p),a=smoothstep(sliceAir,sliceAir+10.0,hu);
 #define FILLSLOT (knownSlot>=-1?knownSlot:((ctShade>0.5||sliceTint>0.0)?segmentIndexAt(texCoord(p)):-1))
 if(sliceSegOnly>0.5){int si=FILLSLOT;if(si<0)return vec4(0.0);vec4 sr=vec4(regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),ctShade>0.5?SEG_ALPHA:sliceTint);sr.rgb=sliceLook(p,sr.rgb,si,rd,ro);return sr;} // 0 % opacity: the segments' region only, no air floor, no grey CT image
#undef FILLSLOT
 if(a<=0.0)return vec4(0.0);
 float g=clamp((hu-(sliceWindow.x-0.5*sliceWindow.y))/max(sliceWindow.y,1e-3),0.0,1.0);
 if(sliceTint>0.0){int si=knownSlot>=-1?knownSlot:segmentIndexAt(texCoord(p));if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),sliceTint),a);}
 return vec4(vec3(g),a);
}
#define sliceColor(p,rd,ro) sliceColorOf(p,rd,ro,-2)
// ==== HIDDEN RESULTS, slice: sliceColor of a session with results and no child segment: a hidden result has no fill / tint on the plane (the grey CT image stays), as a hidden child (block B below);
// re-pointed by #define, sliceColor itself is unchanged. With child segments block B does the same (its CHILD_REG_VIS)
// an earlier change: under VRL_PART the fill / tint of the lines below (their #ifdef VRL_PART copy) is only where a part's OWN tissue is (partCapVis: the part's field and tables, as its cut face and its hits); the grey CT image is not touched. The body (partKind 0) and a program without VRL_PART draw the original line
#ifdef VRL_REGIONS
#ifndef VRL_CHILDREN
vec4 sliceColorR(vec3 p,vec3 rd,vec3 ro,int knownSlot){
#define REGION_SLOT (knownSlot>=-1?knownSlot:segmentIndexAt(texCoord(p)))
 float hu=sliceHU(p),a=smoothstep(sliceAir,sliceAir+10.0,hu);
#ifdef VRL_PART
 if(sliceSegOnly>0.5){int si=(ctShade>0.5||sliceTint>0.0)?partCapVis(p,regionVis(p,REGION_SLOT)):-1;if(si<0)return vec4(0.0);vec4 sr=vec4(regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),ctShade>0.5?SEG_ALPHA:sliceTint);sr.rgb=sliceLook(p,sr.rgb,si,rd,ro);return sr;} // 0 % opacity: the segments' region only, no air floor, no grey CT image
#else
 if(sliceSegOnly>0.5){int si=(ctShade>0.5||sliceTint>0.0)?regionVis(p,REGION_SLOT):-1;if(si<0)return vec4(0.0);vec4 sr=vec4(regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),ctShade>0.5?SEG_ALPHA:sliceTint);sr.rgb=sliceLook(p,sr.rgb,si,rd,ro);return sr;} // 0 % opacity: the segments' region only, no air floor, no grey CT image
#endif
 if(a<=0.0)return vec4(0.0);
 float g=clamp((hu-(sliceWindow.x-0.5*sliceWindow.y))/max(sliceWindow.y,1e-3),0.0,1.0);
#ifdef VRL_PART
 if(sliceTint>0.0){int si=partCapVis(p,regionVis(p,REGION_SLOT));if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),sliceTint),a);}
#else
 if(sliceTint>0.0){int si=regionVis(p,REGION_SLOT);if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),sliceTint),a);}
#endif
 return vec4(vec3(g),a);
}
#undef REGION_SLOT
#undef sliceColor
#define sliceColor(p,rd,ro) sliceColorR(p,rd,ro,-2)
#endif
#endif
// ==== CHILD SEGMENTS, block B: sliceColor with the child segments (a hidden child has no fill / tint on the plane, a shown child shades through its own range); re-pointed by #define, sliceColor itself is unchanged ====
#ifdef VRL_CHILDREN
#ifdef VRL_REGIONS
#define CHILD_REG_VIS(p,si) regionVis(p,si)
#else
#define CHILD_REG_VIS(p,si) (si)
#endif
vec4 sliceColorC(vec3 p,vec3 rd,vec3 ro,int rawSlot){
 #define SLICE_RAW_SLOT (rawSlot>=-1?rawSlot:segmentIndexAt(texCoord(p)))
 float hu=sliceHU(p),a=smoothstep(sliceAir,sliceAir+10.0,hu);
#ifdef VRL_PART
 if(sliceSegOnly>0.5){int si=(ctShade>0.5||sliceTint>0.0)?childVis(p,partCapVis(p,CHILD_REG_VIS(p,SLICE_RAW_SLOT))):-1;if(si<0)return vec4(0.0);vec4 sr=vec4(regionColor(p,segC[si].rgb,si)*ctLumAt(p,hu,si),ctShade>0.5?SEG_ALPHA:sliceTint);sr.rgb=sliceLook(p,sr.rgb,si,rd,ro);return sr;} // 0 % opacity: the segments' region only, no air floor, no grey CT image
#else
 if(sliceSegOnly>0.5){int si=(ctShade>0.5||sliceTint>0.0)?childVis(p,CHILD_REG_VIS(p,SLICE_RAW_SLOT)):-1;if(si<0)return vec4(0.0);vec4 sr=vec4(regionColor(p,segC[si].rgb,si)*ctLumAt(p,hu,si),ctShade>0.5?SEG_ALPHA:sliceTint);sr.rgb=sliceLook(p,sr.rgb,si,rd,ro);return sr;} // 0 % opacity: the segments' region only, no air floor, no grey CT image
#endif
 if(a<=0.0)return vec4(0.0);
 float g=clamp((hu-(sliceWindow.x-0.5*sliceWindow.y))/max(sliceWindow.y,1e-3),0.0,1.0);
#ifdef VRL_PART
 if(sliceTint>0.0){int si=childVis(p,partCapVis(p,CHILD_REG_VIS(p,SLICE_RAW_SLOT)));if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumAt(p,hu,si),sliceTint),a);}
#else
 if(sliceTint>0.0){int si=childVis(p,CHILD_REG_VIS(p,SLICE_RAW_SLOT));if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumAt(p,hu,si),sliceTint),a);}
#endif
 return vec4(vec3(g),a);
}
#undef SLICE_RAW_SLOT
#undef sliceColor
#define sliceColor(p,rd,ro) sliceColorC(p,rd,ro,-2)
#endif
// ==== end of CHILD SEGMENTS block B ====
float gHuMean=0.0; // set by gradientAt (see there)
// gradient normal. Central differences (six fetches) by default. VRL_TETRA = tetrahedral (four fetches at (+,-,-) (-,-,+) (-,+,-) (+,+,+)
// voxels): measured on the synthetic fat volume it changes ~98 % of the shaded pixels and looks noisier, and it saves 2 fetches per ray only, so it is off.
#ifdef VRL_TETRA
vec3 gradientAt(vec3 tc){
 vec3 d=1.0/max(texDims,vec3(1.0));
 float a=huAt(tc+vec3(d.x,-d.y,-d.z)),b=huAt(tc+vec3(-d.x,-d.y,d.z)),c=huAt(tc+vec3(-d.x,d.y,-d.z)),e=huAt(tc+d);
 gHuMean=(a+b+c+e)*0.25;
 float gx=a-b-c+e,gy=-a-b+c+e,gz=-a+b-c+e;
 vec3 voxel=2.0*halfExt/max(texDims,vec3(1.0));
 vec3 g=vec3(gx/max(voxel.x,1e-6),-gy/max(voxel.y,1e-6),gz/max(voxel.z,1e-6));
 float l=length(g);return l<1e-6?vec3(0.0,0.0,1.0):g/l;
}
#else
vec3 gradientAt(vec3 tc){
 vec3 d=1.0/max(texDims,vec3(1.0));
 float xp=huAt(tc+vec3(d.x,0.0,0.0)),xm=huAt(tc-vec3(d.x,0.0,0.0)),yp=huAt(tc+vec3(0.0,d.y,0.0)),ym=huAt(tc-vec3(0.0,d.y,0.0)),zp=huAt(tc+vec3(0.0,0.0,d.z)),zm=huAt(tc-vec3(0.0,0.0,d.z));
 gHuMean=(xp+xm+yp+ym+zp+zm)*(1.0/6.0); // the mean of the fetches the gradient needs anyway = the HU at the hit, to tell which threshold of the segment's range the surface is (the outward normal of a hit behind a translucent layer)
 float gx=xp-xm;
 float gy=yp-ym;
 float gz=zp-zm;
 vec3 voxel=2.0*halfExt/max(texDims,vec3(1.0));
 vec3 g=vec3(gx/max(voxel.x,1e-6),-gy/max(voxel.y,1e-6),gz/max(voxel.z,1e-6));
 float l=length(g);return l<1e-6?vec3(0.0,0.0,1.0):g/l;
}
#endif
// (n730): where the surface of slot s IS its processing mask (the classification folds the mask in: a soft 0..4095 segment kept by an atlas mask has no HU edge at all) the HU
// gradient above is only the tissue's own contrast (MRI: 28 degrees off the surface on average, measured on the SIGMA rat brain), so the shading was blotchy. Like the cut of a detached part (hideGrad, an earlier change) the normal is the gradient of the mask's
// FIELD there: editTex channel s, the smoothed bytes of vr-volume-prep.js smoothEditMaskOf, read LINEAR, within 0.08 of its 0.5 level (the hit lies on that level where the mask is what cuts). Elsewhere (a surface of the HU range, the mask far from
// the hit, the slot without a mask, editTex nearest / off) the HU gradient as before, so a scene without a mask renders as it did. gHuMean = -1e9: a hit behind a translucent layer takes -n (the field rises inward: the outward normal).
// ONE function, one copy of its reads: the four call sites below are re-pointed to it by the #define (their text and every anchor stay as they are; idx = the slot of the hit there). n731 fix2: compiled in EVERY program (VR and AR,
// useCls 1 and 0, with and without child segments, the detached parts' VRL_PART programs, mediump / fp16 on the Quest): it was only with VRL_CHILDREN, so a session without child segments (the mouse whole body) drew the organs by the HU gradient.
// The masks' bytes are smoothed for every session (vr-volume-prep.js prep), so editTex IS the field here; the PC's WebGL volume re-points the reads to its own field texture (webgl-volume.js CHILD_SHADER_PATCHES -> FIELD_SHADER_PATCHES).
// n740: the body drawn while the cut of the parts out is BAKED into clsTex (vr-part-view.js partBakeCls: the ordinary program, no VRL_PART). bakeCut (bit s) = slot s is baked; its cut is lit as the VRL_PART body lights it
// (hideGrad: the gradient of the parts' field where the hit is within 0.08 of the field's 0.5 level, pointing into the cut, not flipped), from the same field (bakeField .. bakeFieldB = the body's partField .. partFieldB).
// bakeCut 0 (nothing baked: every state without a baked cut) never reads the field: the picture is the one before. Compiled only where a baked body is drawn: VRL_HIDE (a part needs results or child segments)
// + VRL_NO_GENERAL (the combined texture) and not VRL_PART; nested #ifdef only (the shader has no #if expressions: tests/helpers/glsl-preprocess.js)
#ifdef VRL_HIDE
#ifdef VRL_NO_GENERAL
#ifndef VRL_PART
#define VRL_BAKE_CUT
#endif
#endif
#endif
#ifdef VRL_BAKE_CUT
uniform int bakeCut;
uniform sampler3D bakeField;
uniform vec3 bakeFieldScale;
uniform vec3 bakeFieldOff;
uniform vec4 bakeFieldA[4];
uniform vec4 bakeFieldB[4];
float bakeFieldAt(vec3 tc,vec4 a,vec4 b){vec3 u=tc*bakeFieldScale+bakeFieldOff;if(any(lessThan(u,vec3(0.0)))||any(greaterThan(u,vec3(1.0))))return 0.0;vec4 m=texture(bakeField,u)*a+b;return min(min(m.x,m.y),min(m.z,m.w));}
vec3 bakeGrad(vec3 tc,int s){
#ifdef VRL_CHILDREN
 vec3 d=1.0/max(vec3(textureSize(childTex,0)),vec3(1.0));
#else
 vec3 d=1.0/max(vec3(textureSize(regionTex,0)),vec3(1.0));
#endif
 vec4 a=bakeFieldA[s],b=bakeFieldB[s];if(abs(bakeFieldAt(tc,a,b)-0.5)>=0.08)return vec3(0.0);
 vec3 g=vec3(bakeFieldAt(tc+vec3(d.x,0.0,0.0),a,b)-bakeFieldAt(tc-vec3(d.x,0.0,0.0),a,b),bakeFieldAt(tc+vec3(0.0,d.y,0.0),a,b)-bakeFieldAt(tc-vec3(0.0,d.y,0.0),a,b),bakeFieldAt(tc+vec3(0.0,0.0,d.z),a,b)-bakeFieldAt(tc-vec3(0.0,0.0,d.z),a,b));
 vec3 vx=2.0*halfExt*d;vec3 bn=vec3(g.x/max(vx.x,1e-6),-g.y/max(vx.y,1e-6),g.z/max(vx.z,1e-6));return ((bakeCut>>4)&1)==1?-bn:bn; // bit 4 of bakeCut: a detached part drawn on its own baked bytes (the field falls out of the part: the normal is the other way), 0 for the body
}
#endif
vec3 gradientAtS(vec3 tc,int s){
#ifdef VRL_BAKE_CUT
 if(s>=0&&((bakeCut>>s)&1)==1){vec3 bn=bakeGrad(tc,s);if(dot(bn,bn)>0.0){gHuMean=1e9;return normalize(bn);}} // n740: the baked cut (gHuMean 1e9: never flipped, as the cut face)
#endif
 if(s>=0&&((editMask>>s)&1)==1){
  // n731: the band is +-0.3 of the 0.5 level (was 0.08: a hit outside it fell back to the noisy HU gradient) and the whole normal below is computed in explicit highp (VRL_MEDIUMP: Quest runs mediump at fp16).
  // md: a mask-only slot (its surface IS the mask: no band, and a zero gradient is the flat normal below, never the HU gradient). A slot whose surface is its HU range (the hit far outside the band) keeps the HU gradient: that edge is the range's.
  highp vec3 dd=1.0/max(vec3(textureSize(editTex,0)),vec3(1.0)),tq=clamp(tc,vec3(0.0),vec3(0.999999));
  bool md=((editMaskOnly>>s)&1)==1;
  if(md||abs(texture(editTex,tq)[s]-0.5)<0.3){
   highp vec3 g=vec3(0.0);
   for(int k=0;k<3;k++){highp vec3 o=vec3(k==0?dd.x:0.0,k==1?dd.y:0.0,k==2?dd.z:0.0);g[k]=texture(editTex,clamp(tc+o,vec3(0.0),vec3(0.999999)))[s]-texture(editTex,clamp(tc-o,vec3(0.0),vec3(0.999999)))[s];}
   highp vec3 vx=2.0*halfExt*dd;highp vec3 n=vec3(g.x/max(vx.x,1e-6),-g.y/max(vx.y,1e-6),g.z/max(vx.z,1e-6));
   highp float l=length(n);gHuMean=-1e9;if(l>1e-6)return n/l;return vec3(0.0,0.0,1.0);
  }
 }
 return gradientAt(tc);
}
#define gradientAt(tc) gradientAtS(tc,idx)
#ifdef VRL_SEGCUT
#if defined(VRL_CHILDREN) && defined(VRL_NO_GENERAL) && !defined(VRL_SHARED_INTERVAL) && !defined(VRL_SEGCUT_LIMIT) && !defined(VRL_FIXED_CUT_QUEUE) && !defined(VRL_NO_EVENTS)
#define VRL_CHILD_CROSS_MEMO
#endif
// PROTOTYPE (selective section): the ray's dedicated planes (set at the start of main): sgM = the slots a dedicated plane cuts, [sgS[s], sgE[s]] = where slot s is kept; sgK = a plane cuts a child segment,
// [sgKS, sgKE] = where every such child is kept (outside it a sample reads the hide index G and tests the planes of its child)
#ifdef VRL_SHARED_INTERVAL
// All planes cut the same visible preset. Keep the intersection once per ray.
float cutS=-1e30,cutE=1e30;
#else
int sgM=0;vec4 sgS=vec4(-1e30),sgE=vec4(1e30);bool sgK=false;float sgKS=-1e30,sgKE=1e30,sgKF=1e30; // sgKF = the first crossing where a child plane's kept side begins (-1e30: one is kept from the ray start)
#endif
float segShownW(int s){return segA[s].w;}
// The upper nibble of the flat-mode value is immutable slot ownership;
// visibility and colour overrides do not change a child's parent.
#ifdef VRL_CHILDREN
bool sectionChildBelongs(int child,int slot){
 return child>0&&((int(texelFetch(childLut,ivec2(child,1),0).b+0.5)>>(4+slot))&1)==1;
}
#endif
// child c's voxel at pos (model space) is on the cut side of a plane that targets c
bool segKidCut(int c,vec3 pos){for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if(segPlane[i]==16+c&&dot(cutPlanes[i].xyz,pos)-cutPlanes[i].w<0.0)return true;}return false;}
// a voxel of slot s at ray parameter tt (texture coordinate tc, position pos) is cut by a dedicated plane
bool segCutAt(int s,float tt,vec3 tc,vec3 pos){
#ifdef VRL_SHARED_INTERVAL
 return ((segCutMask>>s)&1)==1&&(tt<cutS||tt>cutE);
#else
 bool cut=((sgM>>s)&1)==1&&(tt<sgS[s]||tt>sgE[s]);
#ifdef VRL_CHILDREN
 bool ko=sgK&&(tt<sgKS||tt>sgKE),kk=cut&&((segCutKids>>s)&1)==1;
 if(kk||ko){int j=childHideIdAt(tc);if(sectionChildBelongs(j,s)){if(kk)cut=false;if(!cut&&ko)cut=segKidCut(j,pos);}}
#endif
 return cut;
#endif
}
#if defined(VRL_CHILDREN) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL)
// Reuse the same packed R/G cell if the surviving sample also takes a
// child material. Position, exact plane dot, and child masks are unchanged.
bool segCutAtHit(int slot,float tt,vec3 tc,vec3 pos,inout ivec2 ids){
 bool cut=((sgM>>slot)&1)==1&&(tt<sgS[slot]||tt>sgE[slot]);
 bool ko=sgK&&(tt<sgKS||tt>sgKE),kk=cut&&((segCutKids>>slot)&1)==1;
 if(kk||ko){if(ids.x<0)ids=childIdsAt(tc);int j=ids.y;if(sectionChildBelongs(j,slot)){if(kk)cut=false;if(!cut&&ko)cut=segKidCut(j,pos);}}
 return cut;
}
#endif
// segmentIndexAt has already read the vector once. Reuse it on both
// sides of a boundary; the side test, not a new texture sample, changes.
bool sectionSlotMember(int s,vec3 tc){
#ifndef VRL_NO_GENERAL
 if(useCls<=0)return rawSegmentMember(s,gHu,tc);
#endif
 return segShownW(s)>0.5&&segValue(s)>=0.0;
}
int keptSectionSlot(int first,float tt,vec3 tc,vec3 p){
 if(first<0||!segCutAt(first,tt,tc,p))return first;
 for(int s=first+1;s<4;s++)if(sectionSlotMember(s,tc)&&!segCutAt(s,tt,tc,p))return s;
 return -1;
}
// Evaluate open-sided limits at this crossing, not at offset sample
// points. Adjacent representable crossings still own separate events.
bool intervalCutsSide(float tt,float enterT,float exitT,bool after){
 return after?(tt<enterT||tt>=exitT):(tt<=enterT||tt>exitT);
}
#ifdef VRL_CHILD_CROSS_MEMO
// Bit 0 is the open limit immediately before the event; bit 1 is after.
int intervalCutPair(float tt,float lo,float hi){
 return (tt<=lo||tt>hi?1:0)|(tt<lo||tt>=hi?2:0);
}
#if defined(VRL_CHILDREN) && !defined(VRL_SHARED_INTERVAL)
int childSectionCutPair(int child,float tt,vec3 o,vec3 dir,float crossing[SECTION_PLANES]){
 int cut=0;
 for(int i=0;i<SECTION_PLANES;i++){
  if(i>=planeCount)break;
  if(segPlane[i]!=16+child)continue;
  vec4 pl=cutPlanes[i];float slope=dot(pl.xyz,dir);
  if(abs(slope)<=1e-8){
   if(dot(pl.xyz,o)-pl.w<0.0)return 3;
  }else{
   float cr=crossing[i];
   cut|=slope>0.0?((tt<=cr?1:0)|(tt<cr?2:0)):((tt>cr?1:0)|(tt>=cr?2:0));
   if(cut==3)break;
  }
 }
 return cut;
}
#endif
// Owners before and after, followed by their cut masks. Both sides share
// one lazy child ID/LUT read and at most one matching-plane scan per event.
ivec4 sectionSideOwners(int first,float tt,vec3 tc,vec3 o,vec3 dir,float crossing[SECTION_PLANES],int sides){
 ivec4 owners=ivec4(-1,-1,0,0);
 if(first<0)return owners;
#if defined(VRL_CHILDREN) && !defined(VRL_SHARED_INTERVAL)
 int childParents=-1,childCut=-1,child=0;
 int childGate=sgK?intervalCutPair(tt,sgKS,sgKE):0;
#endif
 for(int s=first;s<4;s++){
  if(s!=first&&!(sectionSlotMember(s,tc)))continue;
#ifdef VRL_SHARED_INTERVAL
  int cut=((segCutMask>>s)&1)==1?intervalCutPair(tt,cutS,cutE):0;
#else
  int cut=((sgM>>s)&1)==1?intervalCutPair(tt,sgS[s],sgE[s]):0;
#ifdef VRL_CHILDREN
  int replace=childGate|(((segCutKids>>s)&1)==1?cut:0);
  if(replace!=0){
   if(childParents<0){
    child=childHideIdAt(tc);
    childParents=child>0?(int(texelFetch(childLut,ivec2(child,1),0).b+0.5)>>4)&15:0;
   }
   if(((childParents>>s)&1)==1){
    if(childGate!=0&&childCut<0)childCut=childSectionCutPair(child,tt,o,dir,crossing);
    cut=(cut&~replace)|(childGate!=0?childCut&childGate:0);
   }
  }
#endif
#endif
  if((sides&1)!=0&&(cut&1)==0){owners.x=s;owners.z=cut;sides&=~1;}
  if((sides&2)!=0&&(cut&2)==0){owners.y=s;owners.w=cut;sides&=~2;}
  if(sides==0)break;
 }
 return owners;
}
int sectionCapSlot(vec3 p,float tt,vec3 o,vec3 dir,float crossing[SECTION_PLANES],bool ordinary){
 vec3 tc=texCoord(p);int first=segmentIndexAt(tc);
 if(ordinary)return keptSectionSlot(first,tt,tc,p);
 ivec4 owners=sectionSideOwners(first,tt,tc,o,dir,crossing,2);
 return (owners.w&1)!=0?owners.y:-1;
}
#else
bool sectionCutsSide(int s,float tt,vec3 tc,vec3 o,vec3 dir,float crossing[SECTION_PLANES],bool after){
#ifdef VRL_SHARED_INTERVAL
 return ((segCutMask>>s)&1)==1&&intervalCutsSide(tt,cutS,cutE,after);
#else
 bool cut=((sgM>>s)&1)==1&&intervalCutsSide(tt,sgS[s],sgE[s],after);
#ifdef VRL_CHILDREN
 bool childSide=sgK&&intervalCutsSide(tt,sgKS,sgKE,after);
 bool keepsChild=cut&&((segCutKids>>s)&1)==1;
 if(childSide||keepsChild){
  int child=childHideIdAt(tc);
  if(sectionChildBelongs(child,s)){
   if(!childSide)return false;
   for(int i=0;i<SECTION_PLANES;i++){
    if(i>=planeCount)break;
    if(segPlane[i]!=16+child)continue;
    vec4 pl=cutPlanes[i];float slope=dot(pl.xyz,dir);
    if(abs(slope)<=1e-8){
     if(dot(pl.xyz,o)-pl.w<0.0)return true;
    }else{
     float cr=crossing[i];
     if(slope>0.0?(after?tt<cr:tt<=cr):(after?tt>=cr:tt>cr))return true;
    }
   }
   return false;
  }
 }
#endif
 return cut;
#endif
}
int sectionSideSlot(int first,float tt,vec3 tc,vec3 o,vec3 dir,float crossing[SECTION_PLANES],bool after){
 if(first<0||!sectionCutsSide(first,tt,tc,o,dir,crossing,after))return first;
 for(int s=first+1;s<4;s++)if(sectionSlotMember(s,tc)&&!sectionCutsSide(s,tt,tc,o,dir,crossing,after))return s;
 return -1;
}
int sectionCapSlot(vec3 p,float tt,vec3 o,vec3 dir,float crossing[SECTION_PLANES],bool ordinary){
 vec3 tc=texCoord(p);int first=segmentIndexAt(tc);
 if(ordinary)return keptSectionSlot(first,tt,tc,p);
 int si=sectionSideSlot(first,tt,tc,o,dir,crossing,true);
 return si>=0&&sectionCutsSide(si,tt,tc,o,dir,crossing,false)?si:-1;
}
#endif
// the first crossing after tmin where the ray enters the kept side of a dedicated plane (its cut face, if any, lies there): 1e30 / pi -1 = none. The arithmetic of the plane loop
#ifdef VRL_C3_CELLS
// A group only certifies the uncut visible parent and the nearest child
// index. Every other visible parent must be cut throughout this tile.
bool localParentsCut(float nearT,float farT){
 for(int s=0;s<4;s++){
  if(((sgM>>s)&1)==0||segShownW(s)<=0.5)continue;
  if(!(farT<sgS[s]||nearT>sgE[s]))return false;
 }
 return true;
}
#endif
float segFace(float tmin,float crossings[SECTION_PLANES],int entering,out int pi){
 float best=1e30;pi=-1;
 if(entering==0)return best;
 for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if((entering&(1<<i))==0)continue;float cr=crossings[i];if(cr>tmin&&cr<best){best=cr;pi=i;}}
 return best;
}
#ifdef VRL_SHARED_INTERVAL
// Fixed-size compare/exchange. Drop only exact duplicates; distinct crossings
// inside the 1e-5 tolerance may still contribute more than one slice.
void insertSlice(inout float head,inout float candidate){
 float rest=head==candidate?1e30:max(head,candidate);
 head=min(head,candidate);candidate=rest;
}
#endif
#if defined(VRL_SHARED_INTERVAL) || defined(VRL_FIXED_CUT_QUEUE)
float takeSharedSlice(inout vec4 queue){
 float current=queue.x;
 queue=vec4(queue.yzw,1e30);
 return current;
}
#endif
// PROTOTYPE: a dedicated plane's slice only on its target's tissue (the cut face's test: the tissue at the crossing is cut on one side and kept on the other); a crossing of an ordinary plane keeps its whole slice
#ifdef VRL_FIXED_CUT_QUEUE
// Stable scalar compare/exchange, preserving the first exact tie (including signed zero).
void insertDedicatedSlice(inout float head,inout float candidate){
 if(head>candidate){float old=head;head=candidate;candidate=old;}
 else if(head==candidate)candidate=1e30;
}
#endif
#if !defined(VRL_SEGCUT_LIMIT) && !defined(VRL_NO_EVENTS) && !defined(VRL_SHARED_INTERVAL) && !defined(VRL_FIXED_CUT_QUEUE)
#define VRL_ORDINARY_CROSS_RANGE
// Ray-local endpoints of the actual ordinary crossings. Both are exact
// values from crossT: only an interior value can need the exact scan.
vec2 gOrdCrossRange=vec2(1e30,-1e30);
#endif
#if defined(VRL_NO_GENERAL) && !defined(VRL_PART) && !defined(VRL_NO_EVENTS) && !defined(VRL_SEGCUT_LIMIT) && !defined(VRL_SHARED_INTERVAL) && !defined(VRL_FIXED_CUT_QUEUE)
#define VRL_ORDERED_RANKS
// Per-ray ordered crossing records. Rank bitsets keep independent slice
// and cap cursors, without sorting an additional float array or scanning
// the plane list after every cap. Four-bit identifiers hold cap planes.
int qSliceRanks=0,qCapRanks=0,qOrdRanks=0,qDedRanks=0,qActiveRank=-1;
highp uvec2 qCapKeys=uvec2(0u);
int qFirst(int bits){
 if(bits==0)return SECTION_PLANES;
 int n=0;
 if((bits&255)==0){n+=8;bits>>=8;}
 if((bits&15)==0){n+=4;bits>>=4;}
 if((bits&3)==0){n+=2;bits>>=2;}
 return n+((bits&1)==0?1:0);
}
int qInsertBit(int bits,int low){return (bits&low)|((bits&~low)<<1);}
void qInsertRank(int rank){
 int low=(1<<rank)-1;
 qSliceRanks=qInsertBit(qSliceRanks,low);qCapRanks=qInsertBit(qCapRanks,low);
 qOrdRanks=qInsertBit(qOrdRanks,low);qDedRanks=qInsertBit(qDedRanks,low);
 if(rank<8){
  highp uint m=(1u<<uint(rank*4))-1u;
  qCapKeys.y=(qCapKeys.y<<4u)|(qCapKeys.x>>28u);
  qCapKeys.x=(qCapKeys.x&m)|((qCapKeys.x&~m)<<4u);
 }else{
  highp uint m=(1u<<uint((rank-8)*4))-1u;
  qCapKeys.y=(qCapKeys.y&m)|((qCapKeys.y&~m)<<4u);
 }
}
void qSetCap(int rank,int plane){
 highp uint offset=uint((rank&7)*4);
 highp uint bits=15u<<offset,p=uint(plane)<<offset;
 if(rank<8)qCapKeys.x=(qCapKeys.x&~bits)|p;
 else qCapKeys.y=(qCapKeys.y&~bits)|p;
}
int qCap(int rank){
 highp uint word=rank<8?qCapKeys.x:qCapKeys.y;
 return int((word>>uint((rank&7)*4))&15u);
}
#endif
bool segSliceShown(float ts,vec3 o,vec3 dir,float dl,float ct[SECTION_PLANES],out int rawSlot
#ifdef VRL_CHILD_CROSS_MEMO
 ,bool wantCapOwner,out int tiedCapOwner
#endif
 ){
#ifdef VRL_CHILD_CROSS_MEMO
 tiedCapOwner=-2;
#endif
 rawSlot=-2; // ordinary plane or a route without a sampled crossing
#ifdef VRL_SHARED_INTERVAL
 bool before=intervalCutsSide(ts,cutS,cutE,false),after=intervalCutsSide(ts,cutS,cutE,true);
 if(before==after)return false;
 int ci=segmentIndexAt(texCoord(o+dir*ts));rawSlot=ci;
 return ci>=0&&((segCutMask>>ci)&1)==1;
#else
 #ifndef VRL_FIXED_CUT_QUEUE
 bool ordinary=false;
#ifdef VRL_ORDERED_RANKS
 if(qActiveRank>=0)ordinary=(qOrdRanks&(1<<qActiveRank))!=0;
 else
#endif
#ifdef VRL_ORDINARY_CROSS_RANGE
 if(ts>-1e30&&ts<1e30){
  ordinary=ts==gOrdCrossRange.x||ts==gOrdCrossRange.y;
  if(!ordinary&&ts>gOrdCrossRange.x&&ts<gOrdCrossRange.y){
   for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if(segPlane[i]==0&&ct[i]==ts){ordinary=true;break;}}
  }
 }else
#endif
 for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if(segPlane[i]==0&&ct[i]==ts){ordinary=true;break;}}
 #endif
 vec3 p=o+dir*ts;vec3 tc=texCoord(p);int ci=segmentIndexAt(tc);rawSlot=ci;
 #ifndef VRL_FIXED_CUT_QUEUE
 if(ordinary){
  rawSlot=keptSectionSlot(ci,ts,tc,p);
  if(ci<0||rawSlot>=0){
#ifdef VRL_CHILD_CROSS_MEMO
   if(wantCapOwner){
    ivec4 owns=sectionSideOwners(ci,ts,tc,o,dir,ct,2);
    tiedCapOwner=(owns.w&1)!=0?owns.y:-1;
   }
#endif
   return true;
  }
  // A coincident dedicated plane can own a slice even where the ordinary
  // fill is suppressed. Otherwise keep the ordinary section's prior rule.
  bool tied=false;
#ifdef VRL_ORDERED_RANKS
  if(qActiveRank>=0)tied=(qDedRanks&(1<<qActiveRank))!=0;
  else
#endif
  for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if(ct[i]==ts&&segPlane[i]>0&&segPlane[i]!=16){tied=true;break;}}
  if(!tied)return false;
 }
 #endif
#ifdef VRL_CHILD_CROSS_MEMO
 ivec4 owners=sectionSideOwners(ci,ts,tc,o,dir,ct,3);
 if(wantCapOwner)tiedCapOwner=(owners.w&1)!=0?owners.y:-1;
 if(owners.x==owners.y)return false;
 if((owners.w&1)!=0){rawSlot=owners.y;return true;}
 if((owners.z&2)!=0){rawSlot=owners.x;return true;}
#else
 int before=sectionSideSlot(ci,ts,tc,o,dir,ct,false);
 int after=sectionSideSlot(ci,ts,tc,o,dir,ct,true);
 if(before==after)return false;
 if(after>=0&&sectionCutsSide(after,ts,tc,o,dir,ct,false)){rawSlot=after;return true;}
 if(before>=0&&sectionCutsSide(before,ts,tc,o,dir,ct,true)){rawSlot=before;return true;}
#endif
 return false;
#endif
}
// Test a dedicated slice before reading HU, tint and material for its pixels.
#ifdef VRL_CHILD_CROSS_MEMO
vec4 segSliceColorAndCap(float ts,vec3 o,vec3 dir,float dl,float ct[SECTION_PLANES],out int rawSlot,bool wantCapOwner,out int tiedCapOwner){
#else
vec4 segSliceColorWithSlot(float ts,vec3 o,vec3 dir,float dl,float ct[SECTION_PLANES],out int rawSlot){
#endif
 rawSlot=-2;
#ifdef VRL_VISIBLE_CUTS
 return sliceColor(o+dir*ts,dir,o);
#else
 bool showSlice=segSliceShown(ts,o,dir,dl,ct,rawSlot
#ifdef VRL_CHILD_CROSS_MEMO
 ,wantCapOwner,tiedCapOwner
#endif
 );
#ifdef VRL_CHILDREN
 // Rejected cuts contribute no tint, HU or material. Every subsequent
 // surface/cap sets childLook for its own slot before reading the material.
 if(!showSlice)return vec4(0.0);
 return sliceColorC(o+dir*ts,dir,o,rawSlot);
#else
 if(!showSlice)return vec4(0.0);
 #ifdef VRL_REGIONS
 return sliceColorR(o+dir*ts,dir,o,rawSlot);
 #else
 return sliceColorOf(o+dir*ts,dir,o,rawSlot);
 #endif
#endif
#endif
}
#ifdef VRL_CHILD_CROSS_MEMO
vec4 segSliceColorWithSlot(float ts,vec3 o,vec3 dir,float dl,float ct[SECTION_PLANES],out int rawSlot){
 int unused;
 return segSliceColorAndCap(ts,o,dir,dl,ct,rawSlot,false,unused);
}
#endif
vec4 segSliceColor(float ts,vec3 o,vec3 dir,float dl,float ct[SECTION_PLANES]){
 int rawSlot;return segSliceColorWithSlot(ts,o,dir,dl,ct,rawSlot);
}

#endif // VRL_SEGCUT

// Ordinary-only and selective draws share the same event depth ordering.
// Commit a slice or cap only when it is no farther than the confirmed
// surface bracket. The no-events material never compiles the scheduler.
#if !defined(VRL_SEGCUT_LIMIT) && !defined(VRL_NO_EVENTS) && !defined(VRL_SHARED_INTERVAL) && !defined(VRL_FIXED_CUT_QUEUE)
#define VRL_ORDERED_CUT
#ifdef VRL_SEGCUT
int gCutWitness=0;
#ifdef VRL_NO_GENERAL
#ifndef VRL_PART
// The refinement asks only if this hit slot still wins here. Slots
// after it can never change the answer. Keep the sample's gQ handoff.
bool refinementKeepsSlot(int idx,vec4 q,float tt,vec3 tc,vec3 pt){
 gQ=q;
 int c=clsChan[idx];
 if(c<0||!(segA[idx].w>0.5)||!(q[c]>=0.5))return false;
 for(int s=0;s<3;s++){
  if(s>=idx)break;
  int a=clsChan[s];
  if(a>=0&&segA[s].w>0.5&&q[a]>=0.5&&!segCutAt(s,tt,tc,pt))return false;
 }
 return !segCutAt(idx,tt,tc,pt);
}
#endif
#endif
#ifndef VRL_NO_GENERAL
// One filtered edit texel at this point, loaded only when a visible
// HU/mask-only member needs it. Do not share it between points/events.
int rawKeptSlotWithEdit(float tt,vec3 tc,vec3 p){
 float hu=huAt(tc);gHu=hu;
 vec4 e=vec4(0.0);bool sampled=false;
 for(int s=0;s<4;s++){
  vec4 a=segA[s];
  if(a.w<=0.5)continue;
  if(((editMaskOnly>>s)&1)==0&&!(hu>=a.x&&hu<=a.y))continue;
  if(((editMask>>s)&1)!=0){
   if(!sampled){e=texture(editTex,clamp(tc,vec3(0.0),vec3(0.999999)));sampled=true;}
   if(!(e[s]>=0.5))continue;
  }
  if(!segCutAt(s,tt,tc,p))return s;
 }
 return -1;
}
#endif
#endif
void drainSectionEvents(float through,float endT,vec3 o,vec3 dir,float dl,
 float ts[SECTION_PLANES],float crossing[SECTION_PLANES],int entering,int n,
 inout int next,inout float ct,inout int cpi,inout VRL_MP vec4 acc,
 inout int lastIndex,out float lastCap){
 lastCap=-1.0;float lastSlice=-1e30;
#ifdef VRL_CHILD_CROSS_MEMO
 int tiedCapOwner=-2;
#endif
 for(int j=0;j<2*SECTION_PLANES+1;j++){
  if(acc.a>ACC_STOP&&!(ct>=0.0&&ct==lastSlice))break;
  float sliceAt=next<n?ts[next]:1e30,capAt=ct>=0.0?ct:1e30;
  if(sliceAt<=capAt){
   if(!(sliceAt<=min(through,endT+1e-5)))break;
#ifdef VRL_ORDERED_RANKS
   qActiveRank=next;qSliceRanks&=~(1<<next);next=qFirst(qSliceRanks);
#else
   next++;
#endif
   lastSlice=sliceAt;
#ifdef VRL_CHILD_CROSS_MEMO
   int rawSlot;
   bool sameCap=ct==sliceAt&&cpi>=0&&segPlane[cpi]>0;
   VRL_MP vec4 sc=segSliceColorAndCap(sliceAt,o,dir,dl,crossing,rawSlot,sameCap,tiedCapOwner);
#elif defined(VRL_SEGCUT)
   VRL_MP vec4 sc=segSliceColor(sliceAt,o,dir,dl,crossing);
#else
   VRL_MP vec4 sc=sliceColor(o+dir*sliceAt,dir,o);
#endif
#ifdef VRL_ORDERED_RANKS
   qActiveRank=-1;
#endif
   VRL_MP float a=(1.0-acc.a)*sliceOpacity*sc.a;
#ifdef VRL_SEGCUT
   if(diag==9&&a>0.02){
    // Mixed ordinary/dedicated or two coincident dedicated events cannot
    // prove which plane contributed. Accept only a unique owner.
    int owner=-1;
    for(int i=0;i<SECTION_PLANES;i++){
     if(i>=planeCount)break;
     if(crossing[i]!=sliceAt)continue;
     if(owner>=0){owner=-1;break;} owner=i;
    }
    if(owner>=0&&segPlane[owner]>0&&segPlane[owner]!=16)gCutWitness|=1<<owner;
   }
#endif
   acc=vec4(acc.rgb+sc.rgb*a,acc.a+a);
   continue;
  }
  if(!(capAt<=min(through,endT)))break;
  int plane=cpi;vec3 cp=o+dir*capAt;
#ifdef VRL_SEGCUT
#ifdef VRL_CHILD_CROSS_MEMO
  // The slice used this same position, classification and child-G ownership.
  // It updates appearance only, not an ownership input. Keep cap ordering,
  // visibility and material handling below exactly as before.
  int ci=capAt==lastSlice&&tiedCapOwner>=-1?tiedCapOwner:sectionCapSlot(cp,capAt,o,dir,crossing,segPlane[plane]==0);
#else
  int ci=sectionCapSlot(cp,capAt,o,dir,crossing,segPlane[plane]==0);
#endif
#else
  ct=-1.0;cpi=-1;
  int ci=segmentIndexAt(texCoord(cp));
#endif
#ifdef VRL_REGIONS
  ci=regionVis(cp,ci);
#endif
#ifdef VRL_PART
  ci=partCapVis(cp,ci);
#endif
#ifdef VRL_CAP_CHILD_LOOK
  vec3 capBase;ci=capChildLook(cp,ci,capBase);
#elif defined(VRL_CHILDREN)
  ci=childVis(cp,ci);
  if(ci>=0)childLook(childLookIdAt(texCoord(cp),ci),ci);
#endif
  if(ci>=0){
#ifdef VRL_CAP_CHILD_LOOK
  vec3 col=mix(capRegionColor(cp,capBase,ci),vec3(1.0),0.22);
#else
  vec3 col=mix(regionColor(cp,segC[ci].rgb,ci),vec3(1.0),0.22);
#endif
  float depth=vrlDepth01(capAt,o,halfExt);
  VRL_MP vec3 lit=
#ifdef VRL_SEGCUT
    segPlane[plane]>0&&segPlane[plane]!=16?col*(1.0-${DEPTH_FADE}*depth)*${CUT_GAIN}:
#endif
    vrlRealCut(col,cutPlanes[plane].xyz,-dir,vLightOff,depth);
  VRL_MP float a=(1.0-acc.a)*clamp(segA[ci].z,0.03,1.0);
#ifdef VRL_SEGCUT
  if(diag==9&&a>0.02){
   int target=segPlane[plane];
   bool sameOwner=target==ci+1;
#ifdef VRL_CHILDREN
   if(target>16){
    int child=childHideIdAt(texCoord(cp));
    sameOwner=child==target-16&&sectionChildBelongs(child,ci);
   }
#endif
   if(sameOwner){
    for(int i=0;i<SECTION_PLANES;i++){
     if(i>=planeCount)break;
     if(i!=plane&&crossing[i]==capAt){sameOwner=false;break;}
    }
    if(sameOwner)gCutWitness|=1<<plane;
   }
  }
#endif
  acc=vec4(acc.rgb+lit*a,acc.a+a);depthMark(capAt,a);
  lastIndex=ci;lastCap=capAt;
  }
#ifdef VRL_SEGCUT
  // A later cap is strictly behind capAt; it cannot be tied with the last
  // slice once this cap has been processed. No successor is needed after
  // the ray is terminal.
  if(acc.a>ACC_STOP){ct=-1.0;cpi=-1;break;}
#ifdef VRL_ORDERED_RANKS
  int rank=qFirst(qCapRanks);
  if(rank<SECTION_PLANES){
   qCapRanks&=~(1<<rank);cpi=qCap(rank);ct=crossing[cpi];
  }else{ct=-1.0;cpi=-1;}
#else
  int pi;float ft=segFace(capAt,crossing,entering,pi);
  ct=pi>=0&&ft<=endT?ft:-1.0;cpi=pi;
#endif
#endif
 }
}
#endif
#if defined(VRL_PART) && defined(VRL_HIDE)
// Match the deferred march: select the first classified slot kept by its
// dedicated planes, then test that slot's cutout/hidden state.
int hiddenRecoverySlot(VRL_MP vec4 f,float tt,vec3 tc,vec3 p){
 for(int s=0;s<4;s++){
  if(!(f[s]>=0.0))continue;
#ifdef VRL_SEGCUT
  if(segCutAt(s,tt,tc,p))continue;
#endif
  return hideAt(tc,s)?-1:s;
 }
 return -1;
}
#endif
#if defined(VRL_ORDERED_RANKS) && defined(VRL_CHILDREN) && defined(VRL_OPAQUE) && !defined(VRL_VISIBLE_CUTS) && SECTION_PLANES <= 10
uniform highp vec4 prefixChildLo; // w=1 resident union of R/G support, 2 no R/G, 0 unknown
uniform highp vec3 prefixChildHi;
bool prefixMissesChildren(vec3 tcO,vec3 tcD,float lo,float hi){
 if(prefixChildLo.w<0.5)return false;
 if(prefixChildLo.w>1.5)return true;
 // Cover float/evaluation margins and nearest R/G support. An edge
 // occupied in clamp mode has no outer boundary.
 highp vec3 reach=abs(tcO)+abs(tcD)*max(abs(lo),abs(hi));
 if(!all(lessThan(reach,vec3(64.0))))return false;
 highp vec3 a=tcO+tcD*lo,b=tcO+tcD*hi;
 highp vec3 l=prefixChildLo.xyz,h=prefixChildHi;
 bvec3 low=lessThan(max(a,b),l-vec3(0.0078125));
 bvec3 high=greaterThan(min(a,b),h+vec3(0.0078125));
 return (l.x>0.0&&low.x)||(l.y>0.0&&low.y)||(l.z>0.0&&low.z)||
        (h.x<1.0&&high.x)||(h.y<1.0&&high.y)||(h.z<1.0&&high.z);
}
bool prefixNoVolume(float t,float cap,vec3 tcO,vec3 tcD,float step){
 // Work-based gate: an already due / near cap has nothing to save.
 if(prefixChildLo.w<0.5||segCutKids==0||sgM==0||!(cap>=t+6.0*step))return false;
 int shown=0;
 for(int s=0;s<4;s++)if(segA[s].w>0.5&&clsChan[s]>=0){
  int bit=1<<s;shown|=bit;
  if((sgM&bit)==0||!(cap<=sgS[s]))return false;
 }
 if(shown==0)return false;
 return prefixMissesChildren(tcO,tcD,t,cap);
}
// Source: original cap geometry/owner at this same crossing, before
// any slice changes its appearance state. Restore the probe's own slot.
bool prefixOpaqueCap(float cap,int plane,vec3 o,vec3 dir,float crossing[SECTION_PLANES]){
 vec3 p=o+dir*cap;
 // Main has not yet executed a surface or event classifier.
 int ci=sectionCapSlot(p,cap,o,dir,crossing,segPlane[plane]==0);
 gQ=vec4(0.0);gHu=0.0;
#ifdef VRL_REGIONS
 ci=regionVis(p,ci);
#endif
 // The same bound proves both R and G empty at this cap. Its material
 // necessarily comes from the base segment; no speculative appearance.
 return ci>=0&&uSegA(ci).z>=1.0;
}
#endif
void main(){
 gl_FragDepth=gl_FragCoord.z;
#ifdef VRL_CHILDREN
 initSegCopies(); // child segments, block C: the per-fragment copies of segA / segM
#endif
 vec3 o=vOrigin;vec3 dir=normalize(vPos-vOrigin);
 gInv=0.5/halfExt;vec3 tcO=texCoord(o),tcD=vec3(dir.x*gInv.x,-dir.y*gInv.y,dir.z*gInv.z); // texture coordinate along the ray = tcO + tcD * t
 vec2 bounds=hitBox(o,dir);
 if(bounds.x>bounds.y)discard;
 // pair-perf (Q): jkA = object-space length of one grid-index unit along this ray, 1 / |dir * texDims / (2 halfExt)| (>= voxelMin). The distance bytes are grid-index units, so a jump of
 // (dd - margin) * jkA is as safe on anisotropic data (2:2:1) as (dd - margin) * voxelMin is on isotropic data; each jump is rounded DOWN to whole steps, so the samples stay on the t0 + k * step grid
 // view-perf (n730): written 0.5 * |dir * texDims / halfExt| (the same number: dividing by 2 halfExt and halving are exact powers of two), so that no "2.0 * halfExt" is made BEFORE the march: the compiler merged that one with
 // the 2.0 * halfExt of the shading after the loop (gradientAt, hideGrad, gradientAtS) and kept it live through the whole march (three more live values in every program, the estimate of tools-free SPIR-V liveness)
 float jkA=max(1.0/max(0.5*length(dir*texDims/halfExt),1e-6),voxelMin);
 float t=max(bounds.x,0.0);float endT=bounds.y;float step=max(stepSize,1e-5);
 if(boxH.x>0.0||(boxEntry==0&&segBoxH.x>0.0)){vec2 cb=hitContent(o,dir);if(cb.x>cb.y||cb.y<0.0)discard;endT=min(endT,cb.y);if(boxEntry==1)t=max(t,cb.x);}
 if(limOn==1){float dw=texelFetch(limTex,ivec2(gl_FragCoord.xy),0).r;if(dw<1.0){float vz=-projectionMatrix[3][2]/(dw*2.0-1.0+projectionMatrix[2][2]);float zd=dot(vec3(modelViewMatrix[0][2],modelViewMatrix[1][2],modelViewMatrix[2][2]),dir);if(abs(zd)>1e-8){float lt=(vz-(modelViewMatrix*vec4(o,1.0)).z)/zd;if(lt>=0.0)endT=min(endT,lt+2.0*step+depthBias(dir));}}} // the window depth of the parts -> view z -> this ray's t; the margin: the depth bias the hit's depth carries and two steps
 if(diag==1){outColor=vec4(0.2,0.35,0.5,1.0);return;}
 float capT=-1.0;int capPlane=-1;
#if defined(VRL_ORDERED_CUT) || defined(VRL_SEGCUT)
 int segEntering=0;
#endif
#if defined(VRL_SHARED_INTERVAL) || defined(VRL_FIXED_CUT_QUEUE)
 vec4 sliceQueue=vec4(1e30);
 #define HAS_SLICE (sliceQueue.x<1e30)
 #define SLICE_HEAD sliceQueue.x
 #define TAKE_SLICE takeSharedSlice(sliceQueue)
#else
 float sliceT[SECTION_PLANES];int nSlice=0,nextSlice=0;
 #define HAS_SLICE (nextSlice<nSlice)
 #define SLICE_HEAD sliceT[nextSlice]
 #define TAKE_SLICE sliceT[nextSlice++]
#endif
#if defined(VRL_SEGCUT)||!defined(VRL_NO_EVENTS)
 float crossT[SECTION_PLANES]; // -1e30: no crossing. Only [0, planeCount) is used.
#endif
#ifdef VRL_SEGCUT
 // PROTOTYPE (selective section): the dedicated planes of this ray (sgM, sgS / sgE, sgK, sgKS / sgKE), by the arithmetic of the plane loop below; a voxel they cut is not a hit candidate (segCutAt). Their clip bits
 // are not set: the plane loop below keeps the ray start and end and still lists their slices. [cutS, cutE] = where the slot of segCutField is kept (outside it the field's jump distance)
#ifndef VRL_SHARED_INTERVAL
 float cutS=-1e30,cutE=1e30;
#endif
 // Compute each dedicated crossing once. The kept interval, CT slice and cap all use it.
#ifdef VRL_C3_CELLS
 // Open interval in which every targeted halfspace is cut. The host
 // enables the mask only when these parents include every shown slot.
 vec2 recess=vec2(-1e30,1e30);
#endif
 for(int i=0;i<SECTION_PLANES;i++){
#ifndef VRL_SHARED_INTERVAL
  if(i>=planeCount)break;int g=segPlane[i];if(g==0)continue;
#endif
  crossT[i]=-1e30;
  vec4 pl=cutPlanes[i];float side=dot(pl.xyz,o)-pl.w;float slope=dot(pl.xyz,dir);float a=-1e30,b=1e30;
  if(abs(slope)>1e-8){
   float cr=-side/slope;crossT[i]=cr;
   if(slope>0.0){a=cr;segEntering|=1<<i;}else b=cr;
  }else if(side<0.0)a=1e30;
#ifdef VRL_C3_CELLS
  if(a>-1e30)recess.y=min(recess.y,a);else recess.x=max(recess.x,b);
#endif
#ifdef VRL_SHARED_INTERVAL
  cutS=max(cutS,a);cutE=min(cutE,b);
#else
  if(g<16){int s=g-1;sgS[s]=max(sgS[s],a);sgE[s]=min(sgE[s],b);sgM|=1<<s;}else{sgK=true;sgKS=max(sgKS,a);sgKE=min(sgKE,b);sgKF=min(sgKF,a);}
#endif
 }
#ifdef VRL_SHARED_INTERVAL
 const bool sgOn=true;
#else
 for(int s=0;s<4;s++)if(((segCutMask>>s)&1)==1&&((sgM>>s)&1)==1){cutS=sgS[s];cutE=sgE[s];}
 bool sgOn=sgM!=0||sgK;
#ifdef VRL_C3_CELLS
 // A guaranteed open interval where every visible parent is cut.
 // A parent kept from the start contributes its far end; any uncut
 // visible parent empties the interval. Children are still checked.
 vec2 parentVoid=vec2(-1e30,1e30);
 int localUncut=0;
 for(int s=0;s<4;s++)if(segShownW(s)>0.5){
  if(((sgM>>s)&1)==0)localUncut|=1<<s;
  if(sgS[s]>t)parentVoid.y=min(parentVoid.y,sgS[s]);
  else parentVoid.x=max(parentVoid.x,sgE[s]);
 }
 // A ray cannot remain in (or reenter) one 4^3 block for more than
 // 4 / rate. Allow an extra voxel for arithmetic, then one whole step
 // before the next cap. Extreme coordinates disable this optional test.
 vec3 c3v=abs(texDims*tcD);
 float rate=max(c3v.x,max(c3v.y,c3v.z));
 float c3span=1e30;
 if(segCutSkip!=0&&rate>1e-8&&endT*rate<16384.0&&all(lessThan(abs(texDims*tcO),vec3(16384.0))))
  c3span=step+5.0/rate;
 if(segCutSkip==1&&c3span<1e29)recess.y-=c3span;
 else recess.y=-1e30;
 // This certificate names exactly one absent parent. Refuse it if a
 // later visibility or auxiliary draw changed the actual shader slots.
 bool localOn=(segCutSkip&3)==2&&localUncut!=0&&(localUncut&(localUncut-1))==0&&
              localUncut==(segCutSkip>>2);
#endif
#endif
 float sgNT=-1.0;int sgNP=-1; // sgNT / sgNP: the next dedicated plane's crossing (a cut face) after the cap in hand
#endif
#if !defined(VRL_NO_EVENTS)&&!defined(VRL_SHARED_INTERVAL)
 // the section work is per RAY, never per sample, and only for the planeCount planes in use (the loops stop at planeCount). The NoEvents variant (planeCount = 0, vr-view.js
 // variantKey) has no plane code at all. A plane that neither clips nor shows a slice (sliceOpacity 0) is skipped: its crossing is read by nothing. Same arithmetic, same order: pixel-identical.
 for(int i=0;i<SECTION_PLANES;i++){
  if(i>=planeCount)break;
#ifdef VRL_SEGCUT
  if(segPlane[i]!=0)continue; // Dedicated planes were handled above and do not clip other tissue.
#endif
  crossT[i]=-1e30;bool clip=((planeCut>>i)&1)==1;if(!clip&&sliceOpacity<=0.0)continue;
  vec4 pl=cutPlanes[i];float side=dot(pl.xyz,o)-pl.w;float slope=dot(pl.xyz,dir);
  if(abs(slope)>1e-8){
   float cross=-side/slope;crossT[i]=cross;
#ifdef VRL_ORDINARY_CROSS_RANGE
   // Do not absorb extreme/sentinel values into either range endpoint;
   // these use the original exact scan if they reach the slice queue.
   if(cross>-1e30&&cross<1e30){
    gOrdCrossRange.x=min(gOrdCrossRange.x,cross);
    gOrdCrossRange.y=max(gOrdCrossRange.y,cross);
   }
#endif
   if(clip){if(slope>0.0){if(cross>t){t=cross;capT=cross;capPlane=i;}}else endT=min(endT,cross);}
  }else if(clip&&side<0.0)discard;
 }
#endif
 if(t>endT+1e-6)discard;
#ifdef VRL_SEGCUT
 // PROTOTYPE: the march starts where the first shown slot is kept, as an ordinary section's clip (t = cross): only when every shown slot has a dedicated plane and its child segments are either cut with it
 // (no segCutKids bit) or each has its own plane (segKidsAll: then from the first child plane's kept side on, if earlier). Every plane aligned = the ordinary section's start, its face at the same crossing
 float sgT0=t;
#ifdef VRL_SHARED_INTERVAL
 // Advance only if no other visible slot can contribute before cutS.
 bool onlyTarget=true;
 for(int s=0;s<4;s++)if(segShownW(s)>0.5&&((segCutMask>>s)&1)==0)onlyTarget=false;
 if(onlyTarget&&cutS<1e29&&cutS>t){t=cutS;if(t>endT+1e-6)discard;}
 // Past cutE every sample of the only shown slot is cut: end the ray there, as an ordinary section's clip does. One step of margin keeps the
 // iteration that draws a cut face lying within the last step before cutE.
 if(onlyTarget&&cutE+step<endT)endT=cutE+step;
#else
#ifndef VRL_NO_GENERAL
 if(sgOn&&useCls>0){float ts=1e30;
#else
 if(sgOn){float ts=1e30;
#endif
  for(int s=0;s<4;s++)if(segShownW(s)>0.5)ts=min(ts,((sgM>>s)&1)==0?-1e30:((segCutKids>>s)&1)==0?sgS[s]:((segKidsAll>>s)&1)==1?min(sgS[s],sgKF):-1e30);if(ts<1e29&&ts>t){t=ts;if(t>endT+1e-6)discard;}}
#endif
 if(sgOn){int pi;float ft=segFace(capT<0.0?(t>sgT0?t-1e-6*max(1.0,abs(t)):t):capT,crossT,segEntering,pi);if(pi>=0){if(capT<0.0){capT=ft;capPlane=pi;}else{sgNT=ft;sgNP=pi;}}} // PROTOTYPE: the first dedicated plane ahead is the ordinary cap at its crossing (drawn by the cap block when the march reaches it); after an ordinary section's cap, the next one
#endif
 if(capOn==0||capT>endT){capT=-1.0;capPlane=-1;}
#ifdef VRL_VISIBLE_CUTS
 // Only crossings on the targeted tissue can produce a slice or cap. Test
 // once, before choosing the march. Keep the cap schedule intact when any
 // cap can contribute: a jump may span several crossings in one iteration.
 int sliceMask=0,capMask=0,cutSlot=-1;
#ifdef VRL_CLS4
 // A lower-priority slot cannot hide any targeted tissue at a crossing.
 // Only omit channel four if every enabled user comes after all targets.
 bool needCutFourth=false;
 for(int s=0;s<4;s++){
  if(clsChan[s]==3&&segA[s].w>0.5&&(segCutMask>>s)!=0)needCutFourth=true;
 }
#endif
 float dl=0.01*step;
 for(int i=0;i<SECTION_PLANES;i++){
  float cr=crossT[i];
  bool slice=sliceOpacity>0.0&&cr>=max(t,cutS)-1e-5&&cr<=min(endT,cutE)+1e-5;
  bool cap=capT>=0.0&&cr>=capT&&cr<=endT&&(segEntering&(1<<i))!=0;
  if(!slice&&!cap)continue;
  bool before=cr-dl<cutS||cr-dl>cutE,after=cr+dl<cutS||cr+dl>cutE;
  if(before==after||(!slice&&after))continue;
  vec3 cutTc=texCoord(o+dir*cr);
  int ci;
#ifdef VRL_CLS4
  if(useCls>0&&!needCutFourth){
   vec4 q=texture(clsTex,clamp(cutTc,vec3(0.0),vec3(0.999999)));
   q.a=0.0; // clsTex.a holds distance, not classification
   ci=segmentIndexFromQ(q);
  }else
#endif
  ci=segmentIndexAt(cutTc);
  if(ci<0||((segCutMask>>ci)&1)==0)continue;
  cutSlot=ci;
  if(slice)sliceMask|=1<<i;
  if(cap&&!after)capMask|=1<<i;
 }
 if(capMask==0){capT=-1.0;sgNT=-1.0;}
#endif
 // entry face: a surface hit with t <= faceEnd lies on the box face the ray entered through (camera outside the box, the march starts at that face: no section plane / content box moved it): -1 = none (every hit has t >= 0)
 float faceEnd=(bounds.x>0.0&&t<=bounds.x+1e-4)?bounds.x+step:-1.0;
 // faceT = the entry sample on that face (-1 = none). The distance field treats the box exterior as the same class (edge replicated), so a solid region reaching the face
 // has a large distance there and the first sample jumped past the face: the hit was found voxels deep, gradient-lit (the uncapped granular box faces). At faceT a jump is not
 // taken when the sample is inside a shown segment; any other sample jumps as before (same image off the box faces)
 float faceT=faceEnd>=0.0?t:-1.0;
#ifdef VRL_ORDERED_RANKS
 // Keep the old seed (including ordinary caps and their tie priority).
 // Representatives of slices and caps are distinct on exact signed-zero
 // ties: a slice stores its first eligible depth; a cap decodes its plane.
 float qCapHead=capT>=0.0?capT:sgNT;
 for(int i=0;i<SECTION_PLANES;i++){
  if(i>=planeCount)break;
  float cr=crossT[i];
  int g=segPlane[i];
  bool cap=capOn!=0&&qCapHead>=0.0&&cr>qCapHead&&cr<=endT&&(segEntering&(1<<i))!=0;
  bool eligible=false;
  if(sliceOpacity>0.0){
   float lo=t,hi=endT;
   if(g>=1&&g<16){lo=max(lo,sgS[g-1]);hi=min(hi,sgE[g-1]);}
   else if(g>16)for(int j=0;j<SECTION_PLANES;j++){if(j>=planeCount)break;if(j!=i&&segPlane[j]==g){vec4 pj=cutPlanes[j];float sl=dot(pj.xyz,dir);if(dot(pj.xyz,o)-pj.w+sl*cr<-1e-5*abs(sl)||(abs(sl)<=1e-8&&dot(pj.xyz,o)-pj.w<0.0))lo=1e30;}}
   eligible=cr>=lo-1e-5&&cr<=hi+1e-5;
  }
  // Bounds cover every possible equal-depth member. Invalid/extreme
  // sentinels are only admitted when the baseline already queued them.
  if(!eligible&&!cap&&!(sliceOpacity>0.0&&cr>=t-1e-5&&cr<=endT+1e-5))continue;
  int r=nSlice;
  while(r>0&&sliceT[r-1]>cr)r--;
  if(r>0&&sliceT[r-1]==cr)r--;
  else{
   for(int j=nSlice;j>r;j--)sliceT[j]=sliceT[j-1];
   qInsertRank(r);sliceT[r]=cr;nSlice++;
  }
  int bit=1<<r;
  if(g==0)qOrdRanks|=bit;
  else if(g!=16&&g>0)qDedRanks|=bit;
  if(eligible&&(qSliceRanks&bit)==0){sliceT[r]=cr;qSliceRanks|=bit;}
  if(cap&&(qCapRanks&bit)==0){qSetCap(r,i);qCapRanks|=bit;}
 }
 nextSlice=qFirst(qSliceRanks);
#else
#ifndef VRL_NO_EVENTS
 // slices inside the kept interval, sorted front to back
 if(sliceOpacity>0.0){
#ifdef VRL_SHARED_INTERVAL
#ifdef VRL_VISIBLE_CUTS
 #define KEEP_SLICE(i,v) ((sliceMask&(1<<(i)))!=0)
#else
  float lo=max(t,cutS)-1e-5,hi=min(endT,cutE)+1e-5;
 #define KEEP_SLICE(i,v) ((v)>=lo&&(v)<=hi)
#endif
  float a=crossT[0],b=crossT[1];
  sliceQueue.x=KEEP_SLICE(0,a)?a:1e30;
  sliceQueue.y=KEEP_SLICE(1,b)?b:1e30;
  insertSlice(sliceQueue.x,sliceQueue.y);
#if SECTION_PLANES >= 3
  float c=crossT[2];
  if(KEEP_SLICE(2,c)){
   insertSlice(sliceQueue.x,c);insertSlice(sliceQueue.y,c);sliceQueue.z=c;
  }
#endif
#if SECTION_PLANES >= 4
  float d=crossT[3];
  if(KEEP_SLICE(3,d)){
   insertSlice(sliceQueue.x,d);insertSlice(sliceQueue.y,d);insertSlice(sliceQueue.z,d);sliceQueue.w=d;
  }
#endif
#undef KEEP_SLICE
#else
#ifdef VRL_SEGCUT
  #ifdef VRL_FIXED_CUT_QUEUE
  vec4 fixedT=vec4(1e30);
  #endif
  for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;int g=segPlane[i];float lo=t,hi=endT;if(g>=1&&g<16){lo=max(lo,sgS[g-1]);hi=min(hi,sgE[g-1]);}
   else if(g>16)for(int j=0;j<SECTION_PLANES;j++){if(j>=planeCount)break;if(j!=i&&segPlane[j]==g){vec4 pj=cutPlanes[j];float sl=dot(pj.xyz,dir);if(dot(pj.xyz,o)-pj.w+sl*crossT[i]<-1e-5*abs(sl)||(abs(sl)<=1e-8&&dot(pj.xyz,o)-pj.w<0.0))lo=1e30;}} // a child's plane: not where another plane of the same child cuts (the plane loop's arithmetic, its 1e-5)
   if(crossT[i]>=lo-1e-5&&crossT[i]<=hi+1e-5){
  #ifdef VRL_FIXED_CUT_QUEUE
    // Compile-time plane count, no permutation/index table.
    if(i==0)fixedT.x=crossT[0];
    else if(i==1)fixedT.y=crossT[1];
    #if SECTION_PLANES >= 3
    else if(i==2)fixedT.z=crossT[2];
    #endif
    #if SECTION_PLANES >= 4
    else fixedT.w=crossT[3];
    #endif
  #else
    sliceT[nSlice]=crossT[i];nSlice++;
  #endif
   }} // PROTOTYPE: a parent preset's plane: its slice also only where its own slot is kept by its target's planes (sgS / sgE, as segCutAt)
#else
  for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if(crossT[i]>=t-1e-5&&crossT[i]<=endT+1e-5){sliceT[nSlice]=crossT[i];nSlice++;}}
#endif
  #ifdef VRL_FIXED_CUT_QUEUE
  sliceQueue.xy=fixedT.xy;
  insertDedicatedSlice(sliceQueue.x,sliceQueue.y);
  #if SECTION_PLANES >= 3
  float z=fixedT.z;
  insertDedicatedSlice(sliceQueue.x,z);insertDedicatedSlice(sliceQueue.y,z);sliceQueue.z=z;
  #endif
  #if SECTION_PLANES >= 4
  float w=fixedT.w;
  insertDedicatedSlice(sliceQueue.x,w);insertDedicatedSlice(sliceQueue.y,w);insertDedicatedSlice(sliceQueue.z,w);sliceQueue.w=w;
  #endif
  #else
  for(int i=1;i<SECTION_PLANES;i++){if(i>=nSlice)break;float k=sliceT[i];int j=i-1;while(j>=0&&sliceT[j]>k){sliceT[j+1]=sliceT[j];j--;}sliceT[j+1]=k;}
#ifdef VRL_SEGCUT
  {int m=0;for(int i=0;i<SECTION_PLANES;i++){if(i>=nSlice)break;if(m==0||sliceT[i]!=sliceT[m-1]){sliceT[m]=sliceT[i];m++;}}nSlice=m;} // PROTOTYPE: planes at the same crossing show one slice (as one ordinary section)
#endif
  #endif
#endif
 }
#endif
#endif
#ifdef VRL_SINGLE_PLAIN_CUT
 // One host-gated dedicated preset, no region or child visibility side-effects.
 // Empty/wrong-side crossings can use the existing no-events march. The ray
 // phase, section interval, queue order and refinement remain unchanged.
 int singleCutSlot=-1;
 if(segPlane[0]>=1&&segPlane[0]<=4&&(nSlice>0||capT>=0.0)){
  float ct=crossT[0],dl=0.01*step;
  bool cutBefore=ct-dl<cutS||ct-dl>cutE,cutAfter=ct+dl<cutS||ct+dl>cutE;
  if(cutBefore!=cutAfter){
   int ci=segmentIndexAt(texCoord(o+dir*ct));
   if(ci>=0&&((segCutMask>>ci)&1)==1)singleCutSlot=ci;
  }
  if(singleCutSlot<0)nSlice=0;
  if(singleCutSlot<0||cutAfter)capT=-1.0;
 }
 // A validated EXIT has one fill and no cap. The only other possible
 // contribution is the terminal opaque hit, refined after the march.
 bool exitCt=singleCutSlot>=0&&nSlice==1&&segEntering==0&&capT<0.0
             &&sliceSegOnly>0.5&&ctShade>0.5&&sliceOpacity==1.0&&editMask==0&&editMaskOnly==0;
#endif
#if defined(VRL_SEGCUT) && defined(VRL_OPAQUE) && defined(VRL_NO_GENERAL) && !defined(VRL_SHARED_INTERVAL) && !defined(VRL_PART) && !defined(VRL_NO_EVENTS)
 // When all shown parents end at EXIT planes, none can contribute
 // after the last kept endpoint. Preserve the exact sample lattice in front,
 // and let the existing final drain process any remaining CT slice(s).
 // No cap may be pending (a jump can overshoot a cap and draw it later).
 if(diag==0&&planeCut==0&&segEntering==0&&!sgK&&
    sgM!=0&&(sgM&segCutKids)==0&&capT<0.0&&sgNT<0.0&&sliceOpacity<=0.75){
  float lastExit=-1e30;bool anyShown=false;
  for(int s=0;s<4;s++)if(segShownW(s)>0.5){
   anyShown=true;
   if(((sgM>>s)&1)==0){lastExit=1e30;break;}
   lastExit=max(lastExit,sgE[s]);
  }
  if(anyShown)endT=min(endT,lastExit);
 }
#endif
 float previousT=t;int lastIndex=-1;VRL_MP vec4 acc=vec4(0.0);int iters=0;
#if defined(VRL_ORDERED_RANKS) && defined(VRL_CHILDREN) && defined(VRL_OPAQUE) && !defined(VRL_VISIBLE_CUTS) && SECTION_PLANES <= 10
 if(diag==0&&useCls>0&&distInCls>0&&capT>=0.0&&capPlane>=0&&prefixNoVolume(t,capT,tcO,tcD,step)&&
    prefixOpaqueCap(capT,capPlane,o,dir,crossT)){
  // Same first-cap horizon, exact queue and blend. Only a terminal
  // result replaces the volume-free prefix. Unexpected nonterminal
  // must retain precisely the original state and march lattice.
  // The other drain mutables still have their canonical main-entry
  // state. Preserve the original cap bits and four live queue fields.
  highp uint savedSlice=uint(nextSlice),savedPlane=uint(capPlane),savedSR=uint(qSliceRanks),savedCR=uint(qCapRanks);
  highp uint savedQueue=savedSlice|(savedPlane<<4u)|(savedSR<<8u)|(savedCR<<18u);
  float savedT=capT,firstCap;
  drainSectionEvents(savedT,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,firstCap);
  if(!(acc.a>ACC_STOP)){
   nextSlice=int(savedQueue&15u);capPlane=int((savedQueue>>4u)&15u);capT=savedT;
   qSliceRanks=int((savedQueue>>8u)&1023u);qCapRanks=int(savedQueue>>18u);
   qActiveRank=-1;gCutWitness=0;gDepthT=-1.0;gQ=vec4(0.0);gHu=0.0;
   acc=vec4(0.0);lastIndex=-1;initSegCopies();
  }
 }
#endif

 float t0=t,jumpLen=0.0;bool hitEnd=false; // diagnostics (diag 5): path skipped by jumps, ray ended by a hit
 // brickEnd = t where the current non-empty brick is left; the
 // brick min/max is fetched once per brick instead of once per sample
 float brickEnd=-1.0;int uniformSeg=-1;bool prevValid=false;float prevF=0.0;float lastDd=99.0;float distInc=ceil(1.5*ceil(step/max(voxelMin,1e-6)));
#ifdef VRL_HIDE
 // an earlier change: prevHid = the previous sample was inside a segment but in a HIDDEN part of it (passH). From such a sample no distance-field jump is taken (the field is the distance to the SEGMENT's
 // surface: it does not see the border between the hidden part and its neighbour, so a jump landed deep inside the neighbour or past a thin one: holes / hollows), and the hit right after it is the
 // cut the hidden part leaves: searched with "inside = in the segment and not hidden" and lit by the hidden part's border (hideGrad), like the box face (faceT). Nothing hidden: never set.
 bool prevHid=false;
 // the FIRST sample in a hidden part (a hidden cap point, the eye inside the box): no jump from it either, as from a sample after a hidden one. Tested once per ray, before the loops, and only while
 // something is hidden (was a test in each loop on every sample, with an extra fetch of the fourth segment's bytes)
 if(hideAnyOn()){vec3 tcS=tcO+tcD*t;int si=segmentIndexAt(tcS);if(si>=0&&hideAt(tcS,si))prevHid=true;}
#endif
#ifndef VRL_NO_GENERAL
 if(distInCls>0&&useCls>0&&diag!=4){
#else
 // variant without the general loop (compiled when the combined field is in use)
 {
#endif
  // tight loop for the combined-field path. Same arithmetic as the general loop below
  // without its per-step slice / cap / brick / uniform-brick bookkeeping, the segment work done on the fetched vector and the
  // surface search testing the fetched classification directly (pixel-identical; practice data 609 -> 177 ms on SwiftShader)
  // a hit that ends the ray (opaque segment) is searched and shaded after the loop, so the search does not run
  // inside the divergent march; semi-transparent hits are handled inline as before. Same arithmetic, same order.
  bool chk=false; // the creep check (skipTex read) is made only while the previous sample was read near a surface (dd < 2.7) or crept: false at the ray start and after a jump
  bool prevSkip=false;highp ivec3 skBlk=ivec3(-1);highp uvec2 skBits=uvec2(0u);
#ifdef VRL_C3_CELLS
  highp uint skObserver=256u;
#endif
#if defined(VRL_SEGCUT)&&!defined(VRL_CHILDREN)
  bool skCutSide=false;
#endif
  // The last skipped sample’s prevF is fetched only when a hit needs it.
  int hitIdx=-1;float hitLo=0.0;float hitHi=0.0;float hitF0=0.0;float hitF1=0.0;bool hitIso=false;bool hitSimple=false;int hitNb=6;
#ifdef VRL_HIDE
  bool hitHid=false; // an earlier change: the deferred hit came right after a hidden sample (prevHid at the hit)
#endif
  // per-ray constant: enabled channels as a mask (1 enabled, 0 not)
  // one-hot channel selectors per segment (no dynamic indexing of fv[c] / clsChan[s] inside the march); off = 1e9 for a disabled segment
  VRL_MP vec4 sel0=vec4(0.0),sel1=vec4(0.0),sel2=vec4(0.0),sel3=vec4(0.0);VRL_MP float off0=VRL_SEG_OFF,off1=VRL_SEG_OFF,off2=VRL_SEG_OFF,off3=VRL_SEG_OFF;
  {int c=clsChan[0];if(c>=0&&segA[0].w>0.5){sel0[c]=1.0;off0=0.0;}}
  {int c=clsChan[1];if(c>=0&&segA[1].w>0.5){sel1[c]=1.0;off1=0.0;}}
  {int c=clsChan[2];if(c>=0&&segA[2].w>0.5){sel2[c]=1.0;off2=0.0;}}
  {int c=clsChan[3];if(c>=0&&segA[3].w>0.5){sel3[c]=1.0;off3=0.0;}}
#ifdef VRL_PART
  // n731 perf: a PART's ray (partKind != 0) is in its own box, where everything outside the part's field is hidden tissue or air: in 731 it walked that in fine steps (no jump after a hidden sample).
  // partOcc = one texel per 8x8x8 cells of the part's field texture (vr-part-view.js partOccOf: 0 where no point of those cells can be in the part, by every channel of every slot the part has, the texels grown by one for the texel addressing).
  // pfA + pfV * t = the sample's position in that texture's texel coordinates (the trilinear cell = its floor), the same map partFieldAt reads (partFieldScale / partFieldOff)
  vec3 pfD=vec3(textureSize(partField,0)),pfA=(tcO*partFieldScale+partFieldOff)*pfD-0.5,pfV=tcD*partFieldScale*pfD;bool pfOn=true;
#endif
  // rays with a slice or a cut face use a second copy of the march with those events (the same code in one
  // loop made SwiftShader's compiled loop twice as slow for every ray, so the two stay separate)
#ifndef VRL_NO_EVENTS
  if(!HAS_SLICE&&capT<0.0){
#endif
  for(int iter=0;iter<4096;iter++){
   if(t>endT||acc.a>ACC_STOP)break;
   iters++;
#ifdef VRL_PART
   // n731 perf ③ (the body, partKind 0, without any distance field): partOcc is then the body's (partBodyOccOf: RGBA, slot s = the block lies wholly inside the cut on slot s, edge blocks never): every slot the ray draws (off < 0.5) is cut over the block, so each sample there is hidden for the body
   // n731 perf 案②: the sample is in an 8x8x8 block of the part's field where no point is in the part: none of the samples up to the block's far side can be a hit (each is air or tissue hidden for the part, see PART_GLSL), so the ray goes
   // to the first sample (t + whole steps: the same grid) past it. The state of the loop is that after the last sample left out (previousT): lastIndex -1, prevHid = it was in a shown segment (hidden for the part), prevF = its value
   if(pfOn){vec3 pp=pfA+pfV*t;ivec3 bk=min(clamp(ivec3(floor(pp)),ivec3(0),ivec3(pfD)-1)>>3,textureSize(partOcc,0)-1);
    vec4 ob=texelFetch(partOcc,bk,0);
    if(partKind!=0?ob.r<0.5:((off0>0.5||ob.r>0.5)&&(off1>0.5||ob.g>0.5)&&(off2>0.5||ob.b>0.5)&&(off3>0.5||ob.a>0.5))){vec3 lo3=vec3(bk*8),bd=mix(lo3,lo3+8.0,vec3(greaterThanEqual(pfV,vec3(0.0)))),tx=abs(bd-pp)/max(abs(pfV),vec3(1e-9));float tN=t+step*max(1.0,ceil(min(tx.x,min(tx.y,tx.z))/step));
     previousT=tN-step;vec4 qp=texture(clsTex,clamp(tcO+tcD*previousT,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
     qp.a=texture(cls4Tex,clamp(tcO+tcD*previousT,vec3(0.0),vec3(0.999999))).r;
#endif
     VRL_MP vec4 qpc=qp-0.5;VRL_MP float g0=dot(qpc,sel0)-off0,g1=dot(qpc,sel1)-off1,g2=dot(qpc,sel2)-off2,g3=dot(qpc,sel3)-off3;
     prevF=g0>=0.0?g0:(g1>=0.0?g1:(g2>=0.0?g2:(g3>=0.0?g3:max(max(g0,g1),max(g2,g3)))));
#ifdef VRL_HIDE
     prevHid=max(max(g0,g1),max(g2,g3))>=0.0;
#endif
     prevValid=true;prevSkip=false;lastIndex=-1;t=tN;continue;}}
#endif
#ifdef VRL_SEGCUT
   bool scF=segCutMask!=0&&(t<cutS||t>cutE);
#endif
#ifdef VRL_C3_CELLS
   highp int localGroup=-1;
#endif
#ifdef VRL_OPAQUE
   // exact creep skip. The sample's trilinear footprint is the dual cell fl..fl+1 (pp = texel coordinate - 0.5); when its bit says "outside every shown segment, alpha <= 2" the original
   // loop would fetch, find no segment and no jump, and move on: do that without the fetch (prevF, the secant's outside value, is fetched at previousT only if a hit follows). A sample within 1/64 of a cell
   // face, or in the border cells (clamp-to-edge), is fetched as before (texel addressing precision). t advances by the same single add: pixel-identical.
#if defined(VRL_SEGCUT)&&!defined(VRL_CHILDREN)
   bool cutSkip=segCutSkip>0&&scF;
   if((useSkip>0||cutSkip)&&chk){
#else
   if(useSkip>0&&chk){
#endif
    vec3 pp=(tcO+tcD*t)*texDims-0.5;vec3 fl=floor(pp);vec3 fr=pp-fl;
    if(all(greaterThan(fr,vec3(1.0/64.0)))&&all(lessThan(fr,vec3(63.0/64.0)))&&all(greaterThanEqual(fl,vec3(0.0)))&&all(lessThan(fl,texDims-1.0))){
     highp ivec3 sc=ivec3(fl);highp ivec3 sb=sc>>2;
#if defined(VRL_SEGCUT)&&!defined(VRL_CHILDREN)
     if(sb!=skBlk||cutSkip!=skCutSide){
      skBlk=sb;skCutSide=cutSkip;
      skBits=useSkip>0?texelFetch(skipTex,sb,0).rg:uvec2(0u);
      // Keep the ordinary bits: a cut-side bit only adds samples known to take the same single step.
      if(cutSkip)skBits|=texelFetch(segCutSkipTex,sb,0).rg;
     }
#else
#ifdef VRL_C3_CELLS
     if(sb!=skBlk){
      skBlk=sb;skBits=texelFetch(skipTex,sb,0).rg;skObserver=256u;
      if(t>recess.x&&t<recess.y){
       // One bit certifies a 2^3 group of dual cells: all 27 support
       // voxels have G = 0 and a cut-field byte <= 2. Expand each
       // nibble into one stock skip word (2 rows on each of 2 slices).
       highp uint clearCubes=texelFetch(segCutSkipTex,sb,0).r;
       highp uvec2 c3m=uvec2(clearCubes,clearCubes>>4u)&15u;
       c3m=(c3m|(c3m<<6u))&0x303u;
       c3m=(c3m|(c3m<<1u))&0x505u;
       skBits|=c3m*0x330033u;
      }
     }
     if(localOn&&scF&&t>faceT&&skObserver!=0u){
      highp ivec3 group=(sc>>1)&1;
      localGroup=group.x+2*group.y+4*group.z;
     }
#else
     if(sb!=skBlk){skBlk=sb;skBits=texelFetch(skipTex,sb,0).rg;}
#endif
#endif
     highp ivec3 sl=sc&3;highp int sbit=sl.x+(sl.y<<2)+(sl.z<<4);
     highp uint sw=sbit<32?skBits.x:skBits.y;
#ifdef VRL_HIDE
     if(((sw>>uint(sbit&31))&1u)!=0u){prevValid=true;prevSkip=true;lastIndex=-1;prevHid=false;previousT=t;t+=step;continue;}
#else
     if(((sw>>uint(sbit&31))&1u)!=0u){prevValid=true;prevSkip=true;lastIndex=-1;previousT=t;t+=step;continue;}
#endif
    }
   }
#endif
#ifdef VRL_SEGCUT
   // PROTOTYPE: on the cut side (outside the kept interval) the jump distance is the cut field's (the target slots' own voxels left out), stopped at section 1's plane ahead (the field ignores the target's tissue, also its kept part)
   // there clsTex is read only where its value is used (the entry face check here, a sample that does not jump below): the same values, no read on a jump
   vec4 q=vec4(0.0);float dd;
   if(scF){dd=texture(segCutField,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999))).r*255.0;if(dd>=2.7&&cutS>t)dd=min(dd,1.8+(cutS-t)/jkA);if(dd>=2.7&&t<=faceT){q=texture(clsTex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)));scF=false;}}else{q=texture(clsTex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)));dd=q.a*255.0;}
#else
   vec4 q=texture(clsTex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)));float dd=q.a*255.0;
#endif
   if(dd>=2.7&&t<=faceT){vec4 qf=q;
#ifdef VRL_CLS4
    qf.a=texture(cls4Tex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999))).r;
#endif
    VRL_MP vec4 qfc=qf-0.5;if(max(max(dot(qfc,sel0)-off0,dot(qfc,sel1)-off1),max(dot(qfc,sel2)-off2,dot(qfc,sel3)-off3))>=0.0)dd=0.0;} // the entry sample on a box face inside a segment: no jump (faceT)
#ifdef VRL_HIDE
#ifdef VRL_OPAQUE
   if(prevHid&&!hideFieldOk())dd=0.0; // an earlier change: no jump from a hidden part (prevHid, see there; also the first sample when it is in one) -: unless the field is that of the visible content (hideFieldOk)
#else
   if((prevHid&&!hideFieldOk())||(lastIndex>=0&&hideAnyOn()))dd=0.0; // an earlier change: no jump from a hidden part (prevHid, see there; also the first sample when it is in one), nor inside the see-through segment the ray is in while something is hidden (a jump could cross a thin hidden part: no far cut face)
#endif
#endif
   chk=dd<2.7;
   // a jump is never shorter than a normal step
   if(dd>=2.7){float nextJ=t+step*max(1.0,floor((dd-1.8)*jkA/step));jumpLen+=nextJ-t;previousT=nextJ-step*0.05;prevValid=false;t=nextJ;continue;}
#if defined(VRL_CHILDREN) && !defined(VRL_PART)
   ivec2 childIds=ivec2(-1);
#endif
#ifdef VRL_SEGCUT
#ifdef VRL_C3_CELLS
   // Consult the local certificate only AFTER R8 declined to jump.
   // Its bits do not certify the step length. One read per live tile.
   bool localEmpty=false;
   if(localGroup>=0){
    if(skObserver==256u)skObserver=c3span<1e29&&localParentsCut(t,t+c3span)?texelFetch(segCutSkipTex,skBlk,0).r:0u;
    localEmpty=((skObserver>>uint(localGroup))&1u)!=0u;
   }
   // Distance and all pending events above are unchanged. In this
   // interval only a nonzero nearest G can keep any sample. Delay
   // trilinear classification until a hit needs this step's prevF.
   if(scF&&(localEmpty||(t>parentVoid.x&&t<parentVoid.y))){
    if(!localEmpty)childIds=childIdsAt(tcO+tcD*t);
    if(localEmpty||childIds.y==0){prevValid=true;prevSkip=true;lastIndex=-1;prevHid=false;previousT=t;t+=step;continue;}
   }
#endif
   if(scF){q=texture(clsTex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)));} // the cut side's sample that does not jump (see above)
#endif
#ifdef VRL_CLS4
   q.a=texture(cls4Tex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999))).r; // channel 3 = the fourth segment (only on sampled steps, never on jumps)
#endif
   VRL_MP vec4 qc=q-0.5;VRL_MP float f0=dot(qc,sel0)-off0,f1=dot(qc,sel1)-off1,f2=dot(qc,sel2)-off2,f3=dot(qc,sel3)-off3;
   int idx=-1;VRL_MP float curF=-1.0;
   if(f0>=0.0){idx=0;curF=f0;}else if(f1>=0.0){idx=1;curF=f1;}else if(f2>=0.0){idx=2;curF=f2;}else if(f3>=0.0){idx=3;curF=f3;}
#ifdef VRL_SEGCUT
#if defined(VRL_CHILDREN) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL)
   #define SAMPLE_CUT(s) segCutAtHit((s),t,tcO+tcD*t,o+dir*t,childIds)
#else
   #define SAMPLE_CUT(s) segCutAt((s),t,tcO+tcD*t,o+dir*t)
#endif
   if(idx>=0&&sgOn&&SAMPLE_CUT(idx)){
    int first=idx;idx=-1;curF=-1.0;
    // Strict priority among surviving slots; a rejected sample is not air
    // when another visible slot occupies the same classification cell.
    if(first<1&&f1>=0.0&&!SAMPLE_CUT(1)){idx=1;curF=f1;}
    else if(first<2&&f2>=0.0&&!SAMPLE_CUT(2)){idx=2;curF=f2;}
    else if(first<3&&f3>=0.0&&!SAMPLE_CUT(3)){idx=3;curF=f3;}
   }
#undef SAMPLE_CUT
#endif
   gQ=q;
#ifdef VRL_HIDE
   bool hidNow=false; // an earlier change: this sample is in a hidden part (-> prevHid of the next one)
#endif
   if(idx!=lastIndex){
#ifdef VRL_HIDE
    bool passH=false; // a hit on a HIDDEN child segment is no hit: the ray goes on (lastIndex stays -1, so the next sample inside the segment is a candidate again)
#endif
    if(idx>=0){
#ifdef VRL_OPAQUE
     if(prevSkip&&prevValid){vec4 qp=texture(clsTex,clamp(tcO+tcD*previousT,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
      qp.a=texture(cls4Tex,clamp(tcO+tcD*previousT,vec3(0.0),vec3(0.999999))).r;
#endif
      VRL_MP vec4 qpc=qp-0.5;VRL_MP float g0=dot(qpc,sel0)-off0,g1=dot(qpc,sel1)-off1,g2=dot(qpc,sel2)-off2,g3=dot(qpc,sel3)-off3;prevF=max(max(g0,g1),max(g2,g3));} // the skipped sample's value, as the original loop computed it
#endif
     float lo=previousT;float hi=t;bool simple=diag==3||segC[idx].w>0.5;
#ifdef VRL_CHILDREN
#ifndef VRL_PART
     childHitAt(tcO+tcD*t,idx,childIds,passH,simple);
#else
     {int chI=childIdAt(tcO+tcD*t);vec4 chE=chI<1?vec4(0.0):texelFetch(childLut,ivec2(chI,1),0);passH=childHiddenAt(tcO+tcD*t,idx);if(!passH&&((int(chE.a+0.5)>>idx)&1)==1){chI=childHideIdAt(tcO+tcD*t);chE=chI<1?vec4(0.0):texelFetch(childLut,ivec2(chI,1),0);}if(((int(chE.b+0.5)>>idx)&1)==1)simple=true;childLook(chI,idx);}
#endif
#endif
#ifdef VRL_REGIONS
     if(!passH&&regionAnyHidden!=0)passH=regionHiddenAt(tcO+tcD*t,idx); // an earlier change: a hit on a HIDDEN result is no hit either (same rule as a hidden child)
#endif
#ifdef VRL_HIDE
     hidNow=passH;
#endif
     VRL_MP float f1=curF;bool iso=refine==1&&((editMask>>idx)&1)==0&&prevValid&&prevF<0.0;
     int nb=prevValid?6:2; // right after a jump the bracket is ~0.05 step wide: two bisections are enough (was six)
#ifdef VRL_OPAQUE
#ifdef VRL_HIDE
     hitHid=prevHid;
     if(!passH)
#endif
#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)
     // A child's own opacity can override the stock opaque assumption.
     if(segA[idx].z>=1.0)
#endif
     {hitIdx=idx;hitLo=lo;hitHi=hi;hitF0=prevF;hitF1=f1;hitIso=iso;hitSimple=simple;hitNb=nb;lastIndex=idx;break;}
#endif
#if !defined(VRL_OPAQUE) || (defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT))
#ifdef VRL_HIDE
     if(!passH){
#endif
     VRL_MP float alpha=clamp(segA[idx].z,0.03,1.0);
#ifdef VRL_HIDE
     hitHid=prevHid; // (read only when the hit below is deferred)
#endif
     if((1.0-acc.a)*alpha+acc.a>ACC_STOP&&!simple){hitIdx=idx;hitLo=lo;hitHi=hi;hitF0=prevF;hitF1=f1;hitIso=iso;hitNb=nb;lastIndex=idx;break;}
     int cIdx=clsChan[idx];
#ifdef VRL_HIDE
     if(!simple&&iso&&!hideAnyOn()){float f0=prevF; // (n730): no secant search while something is hidden (it reads no hidden test): the bisection below finds the hit
#else
     if(!simple&&iso){float f0=prevF;
#endif
      for(int r=0;r<3;r++){float mid=(lo+hi)*0.5;if(r<2&&abs(f1-f0)>1e-6)mid=clamp(lo+(hi-lo)*(-f0/(f1-f0)),lo+(hi-lo)*0.02,hi-(hi-lo)*0.02);
       vec4 qm=texture(clsTex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
      qm.a=texture(cls4Tex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999))).r;
#endif
      float fm=qm[cIdx]-0.5;bool inside=fm>=0.0;
#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)
       if(inside&&sgOn){vec3 pt=o+dir*mid;
#if defined(VRL_ORDERED_CUT) && defined(VRL_NO_GENERAL) && !defined(VRL_PART)
       inside=refinementKeepsSlot(idx,qm,mid,texCoord(pt),pt);
#else
       int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;
#endif
      }
       else
#endif
       for(int s=0;s<4;s++){if(s>=idx)break;int c=clsChan[s];if(c>=0&&segA[s].w>0.5&&qm[c]>=0.5)inside=false;}
       if(inside){hi=mid;f1=fm;}else{lo=mid;f0=fm;}}}
     else if(!simple)for(int r=0;r<6;r++){if(r>=nb)break;float mid=(lo+hi)*0.5;vec4 qm=texture(clsTex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
      qm.a=texture(cls4Tex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999))).r;
#endif
      bool inside=qm[cIdx]>=0.5;
#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)
       if(inside&&sgOn){vec3 pt=o+dir*mid;
#if defined(VRL_ORDERED_CUT) && defined(VRL_NO_GENERAL) && !defined(VRL_PART)
       inside=refinementKeepsSlot(idx,qm,mid,texCoord(pt),pt);
#else
       int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;
#endif
      }
       else
#endif
       for(int s=0;s<4;s++){if(s>=idx)break;int c=clsChan[s];if(c>=0&&segA[s].w>0.5&&qm[c]>=0.5)inside=false;}
#ifdef VRL_HIDE
       if(inside&&hideAnyOn()&&hideAt(tcO+tcD*mid,idx))inside=false; // an earlier change: the surface is not in a hidden part: after a hidden part it is where the shown part starts, and a hit next to one is not drawn on its skin (n730)
#endif
       if(inside)hi=mid;else lo=mid;}
     vec3 hp=o+dir*hi;vec3 tc=texCoord(hp);
#ifdef VRL_HIDE
     bool face=!simple&&hi<=faceEnd;vec3 hn=prevHid&&!simple&&!face?hideGrad(tc,idx):vec3(0.0);bool hcut=dot(hn,hn)>0.0;vec3 n=simple?-dir:(face?entryFaceNormal(o,dir):(hcut?normalize(hn):gradientAt(tc)));face=face||hcut; // an earlier change: the cut a hidden part leaves is lit by its border (a zero border gradient: the gradient as before), as the box face (not flipped)
#else
     bool face=!simple&&hi<=faceEnd;vec3 n=simple?-dir:(face?entryFaceNormal(o,dir):gradientAt(tc));
#endif
     vec3 viewDir=normalize(o-hp);bool later=acc.a>0.0&&!simple&&!face;VRL_MP vec2 shade=vrlShade(later?(gHuMean<0.5*(segA[idx].x+segA[idx].y)?-n:n):n,viewDir,vLightOff,vrlDepth01(hi,o,halfExt),later?1.0:0.0,segM[idx].xyz);VRL_MP float diffuse=shade.x;VRL_MP float spec=shade.y;
     VRL_MP vec3 lit=regionColor(hp+dir*(0.75*voxelMin),segC[idx].rgb,idx)*diffuse+vec3(spec);
     VRL_MP float contribution=(1.0-acc.a)*alpha;acc=vec4(acc.rgb+lit*contribution,acc.a+contribution);depthMark(hi,contribution);
#ifdef VRL_HIDE
     }
#endif
#endif
    }
#ifdef VRL_HIDE
    lastIndex=passH?-1:idx;
#else
    lastIndex=idx;
#endif
   }
#ifdef VRL_HIDE
#if !defined(VRL_OPAQUE) || (defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT))
   // an earlier change: a see-through segment: the ray goes on inside it after a hit (idx == lastIndex). A hidden part met there is left like one met from outside (lastIndex -1, prevHid), so the shown part after it
   // is a hit again: the far cut face. Read only while something is hidden (hideAnyOn); nothing hidden: never.
   else if(idx>=0&&hideAnyOn()&&hideAt(tcO+tcD*t,idx)){lastIndex=-1;hidNow=true;}
#endif
   prevHid=hidNow;
#endif
   prevSkip=false;prevValid=true;prevF=idx>=0?curF:max(max(f0,f1),max(f2,f3));
   previousT=t;t+=step;
  }
#ifndef VRL_NO_EVENTS
#if defined(VRL_ORDERED_CUT) && defined(VRL_NO_GENERAL) && defined(VRL_SEGCUT) && defined(VRL_OPAQUE) && !defined(VRL_PART)
#define VRL_EVENT_HIT_CONTINUATION
#endif
  }else{
#ifdef VRL_EVENT_HIT_CONTINUATION
  // The march yields only on a real surface; front queue updates, all
  // other steps, the float sample lattice and the single step budget
  // remain inside the original march. Resume only for a nonterminal hit.
  int marchIter=0;
  for(int continuation=0;continuation<4096;continuation++){
   int pendingIdx=-1,pendingNb=0;
   float pendingLo=0.0,pendingHi=0.0;
   VRL_MP float pendingF=0.0,pendingAlpha=0.0;
   bool pendingIso=false,pendingSimple=false,pendingTerminal=false;
  for(;marchIter<4096;){marchIter++;
#else
  for(int iter=0;iter<4096;iter++){
#endif
#ifdef VRL_ORDERED_CUT
   if(t>endT||acc.a>ACC_STOP)break;
   iters++;
#ifdef VRL_SEGCUT
   if(capOn!=0&&capT<0.0&&sgNT>=0.0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;}
   sgNT=-1.0;
#endif
   float drainedCap;
   if((capT>=0.0&&capT<=previousT)||(nextSlice<nSlice&&sliceT[nextSlice]<=previousT)){
    drainSectionEvents(min(previousT,t),endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,drainedCap);
    if(acc.a>ACC_STOP)break;
   }
#else
#ifdef VRL_C3_CELLS
   // A jump can leave the sampled interval after crossing the last cap.
   // Process only that pending event; do not sample beyond endT.
   if((t>endT&&capT<0.0)||acc.a>ACC_STOP)break;
#else
   if(t>endT||acc.a>ACC_STOP)break;
#endif
   iters++;
   // CT tied with a cap colours that face; CT behind it cannot colour
   // the cap. Hold later slices while a nearer cap still awaits its test.
#if defined(VRL_SEGCUT) && !defined(VRL_SINGLE_PLAIN_CUT)
   if(capT<0.0&&sgNT>=0.0){if(capOn!=0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;}sgNT=-1.0;}
   float sliceEnd=t+step;
   float horizon=capT>=0.0?min(sliceEnd,capT):sliceEnd;
   bool capDrawn=false;
#ifdef VRL_C3_CELLS
   // A tied fill and cap form one event. Do not paint a future cap's
   // fill early: 0.95 rounds above ACC_STOP in an FP16 accumulator.
   // Only overdue caps advance the loop, one crossing per iteration.
   for(int phase=0;phase<=SECTION_PLANES;phase++){
   int tiedSlot=-2;
   while(HAS_SLICE&&SLICE_HEAD<=horizon&&!(t<capT&&SLICE_HEAD==capT)){
#else
   for(int phase=0;phase<2;phase++){
   while(HAS_SLICE&&SLICE_HEAD<=horizon){
#endif
#elif defined(VRL_SINGLE_PLAIN_CUT)
   if(HAS_SLICE&&SLICE_HEAD<=t+step){
#else
   while(HAS_SLICE&&SLICE_HEAD<=t+step){
#endif
    float sliceAt=TAKE_SLICE;
#if defined(VRL_SEGCUT)&&!defined(VRL_NO_EVENTS)
#ifdef VRL_SINGLE_PLAIN_CUT
    // sliceAt is the same crossing classified by singleCutSlot. Reuse
    // that exact slot only for EXIT CT; the other color paths stay unchanged.
    VRL_MP vec4 sc=singleCutSlot>=0?sliceColorOf(o+dir*sliceAt,dir,o,exitCt?singleCutSlot:-2):segSliceColor(sliceAt,o,dir,0.01*step,crossT);
#elif defined(VRL_C3_CELLS)
    int sliceSlot;
    VRL_MP vec4 sc=segSliceColorWithSlot(sliceAt,o,dir,0.01*step,crossT,sliceSlot);
    if(sliceAt==capT)tiedSlot=sliceSlot;
#else
    VRL_MP vec4 sc=segSliceColor(sliceAt,o,dir,0.01*step,crossT);
#endif
#else
    VRL_MP vec4 sc=sliceColor(o+dir*sliceAt,dir,o);
#endif
    VRL_MP float contribution=(1.0-acc.a)*sliceOpacity*sc.a;acc=vec4(acc.rgb+sc.rgb*contribution,acc.a+contribution);
#ifdef VRL_SINGLE_PLAIN_CUT
    // A rounded-up alpha (e.g. FP16) can stop before the one remaining
    // bracket that might refine in front of the fill. Reserve its sign
    // for that probe: there is no other cap or slice to blend on this ray.
    if(exitCt&&t<sliceAt&&acc.a>ACC_STOP){acc.a=-acc.a;endT=min(endT,t+step);}
#endif
   }
#if defined(VRL_SEGCUT) && !defined(VRL_SINGLE_PLAIN_CUT)
   if(capT<0.0||t<capT)break;
#elif defined(VRL_SEGCUT)
   if(capT<0.0&&sgNT>=0.0){if(capOn!=0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;}sgNT=-1.0;}
   if(capT>=0.0&&t<capT){}else
#endif
   if(capT>=0.0){
    vec3 cp=o+dir*capT;float capAt=capT;
#ifdef VRL_VISIBLE_CUTS
    int ci=(capMask&(1<<capPlane))!=0?cutSlot:-1;
#elif defined(VRL_SEGCUT_LIMIT)&&!defined(VRL_CHILDREN)&&!defined(VRL_PART)
    bool canDrawCap=true;
#ifndef VRL_SHARED_INTERVAL
    if(segCutMask!=0&&sgM==segCutMask)
#endif
    {
     // Only the targeted slot can draw this face. Reject crossings that do not
     // enter its kept interval before looking up the tissue at the crossing.
     float dl=0.01*step;
     bool cutBefore=capAt-dl<cutS||capAt-dl>cutE;
     bool cutAfter=capAt+dl<cutS||capAt+dl>cutE;
     canDrawCap=cutBefore&&!cutAfter;
    }
    int ci=-1;
#ifdef VRL_SINGLE_PLAIN_CUT
    if(canDrawCap)ci=singleCutSlot>=0?singleCutSlot:segmentIndexAt(texCoord(cp));
#else
    if(canDrawCap)ci=segmentIndexAt(texCoord(cp));
#endif
#elif defined(VRL_SEGCUT) && !defined(VRL_SHARED_INTERVAL)
    int ci=sgOn?sectionCapSlot(cp,capAt,o,dir,crossT,segPlane[capPlane]==0):segmentIndexAt(texCoord(cp));
#else
    int ci=segmentIndexAt(texCoord(cp));
#endif
    capT=-1.0;
#ifdef VRL_SEGCUT
    if(sgOn){float dl=0.01*step;
#ifdef VRL_SHARED_INTERVAL
#ifndef VRL_VISIBLE_CUTS
     if(ci>=0&&((segCutMask>>ci)&1)==0)ci=-1;
#endif
#elif defined(VRL_SEGCUT_LIMIT) && !defined(VRL_CHILDREN) && !defined(VRL_PART)
     ci=sectionCapSlot(cp,capAt,o,dir,crossT,segPlane[capPlane]==0);
#endif
     {int pi;float ft=segFace(capAt,crossT,segEntering,pi);sgNT=pi>=0?ft:-1.0;sgNP=pi;} // the next dedicated plane's face
    }
#endif
#ifdef VRL_REGIONS
    ci=regionVis(cp,ci); // an earlier change: no cut face on a hidden result (as on a hidden child, below)
#endif
#ifdef VRL_PART
    ci=partCapVis(cp,ci); // an earlier change: a part's cut face only where the part's own tissue is (the part's field and its tables, as its hits): regionVis / childVis above are defined before the part block, so they cannot see it
#endif
#ifdef VRL_CHILDREN
    ci=childVis(cp,ci); // child segments, block C: no cut face on a hidden child
    if(ci>=0)childLook(childLookIdAt(texCoord(cp),ci),ci); // and the cut face has the child's opacity / material (an earlier change: of the child the colour takes, childLookIdAt)
#endif
    if(ci>=0){
#if defined(VRL_SEGCUT) && !defined(VRL_SINGLE_PLAIN_CUT)
#define VRL_EVENT_CAP_A faceA
#else
#define VRL_EVENT_CAP_A clamp(segA[ci].z,0.03,1.0)
#endif
     vec3 n=cutPlanes[capPlane].xyz;vec3 viewDir=-dir;
     vec3 capColor=mix(regionColor(cp,segC[ci].rgb,ci),vec3(1.0),0.22);
     float capDepth01=vrlDepth01(capAt,o,halfExt);
     VRL_MP vec3 lit;
#ifdef VRL_SEGCUT
     // A detached/dedicated cap's existing flat term needs no directional lighting.
     if(capPlane>=0&&segPlane[capPlane]>0&&segPlane[capPlane]!=16){
      lit=capColor*(1.0-${DEPTH_FADE}*capDepth01)*${CUT_GAIN};
     }else
#endif
     lit=vrlRealCut(capColor,n,viewDir,vLightOff,capDepth01);
#if defined(VRL_SEGCUT) && !defined(VRL_SINGLE_PLAIN_CUT)
     highp float faceA=clamp(segA[ci].z,0.03,1.0);
#endif
     VRL_MP float contribution=(1.0-acc.a)*VRL_EVENT_CAP_A;acc=vec4(acc.rgb+lit*contribution,acc.a+contribution);depthMark(capAt,contribution);
#undef VRL_EVENT_CAP_A
     lastIndex=ci;
#if defined(VRL_SEGCUT) && !defined(VRL_SINGLE_PLAIN_CUT)
     capDrawn=true;
     if(faceA>=1.0)break; // opaque: rear CT cannot contribute
#else
     previousT=t;t+=step;continue;
#endif
    }
   }
#if defined(VRL_SEGCUT) && !defined(VRL_SINGLE_PLAIN_CUT)
   // A rejected cap changes no paint/state. A translucent cap keeps the
   // rear interval, now composed behind it. A later cap is still pending.
#ifdef VRL_C3_CELLS
   // A rejected crossing must not allow a later sample to get in front
   // of a second, already due cap. Keep exact tie and distance ordering.
   if(sgNT>=0.0&&capOn!=0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;}
   sgNT=-1.0;
   horizon=capT>=0.0?min(sliceEnd,capT):sliceEnd;
   if((capT<0.0||t<capT)&&(!HAS_SLICE||SLICE_HEAD>horizon))break;
   }
   if(t>endT)break;
#else
   horizon=sgNT>=0.0&&capOn!=0&&sgNT<=endT?min(sliceEnd,sgNT):sliceEnd;
   if(!HAS_SLICE||SLICE_HEAD>horizon)break;
   }
#endif
   if(capDrawn){previousT=t;t+=step;continue;}
#endif
#endif // VRL_ORDERED_CUT

#ifdef VRL_SEGCUT
   bool scF=segCutMask!=0&&(t<cutS||t>cutE);
#endif
#ifdef VRL_C3_CELLS
   highp int localGroup=-1;
#endif
#ifdef VRL_OPAQUE
   // exact creep skip. The sample's trilinear footprint is the dual cell fl..fl+1 (pp = texel coordinate - 0.5); when its bit says "outside every shown segment, alpha <= 2" the original
   // loop would fetch, find no segment and no jump, and move on: do that without the fetch (prevF, the secant's outside value, is fetched at previousT only if a hit follows). A sample within 1/64 of a cell
   // face, or in the border cells (clamp-to-edge), is fetched as before (texel addressing precision). t advances by the same single add: pixel-identical.
#if defined(VRL_SEGCUT)&&!defined(VRL_CHILDREN)
   bool cutSkip=segCutSkip>0&&scF;
   if((useSkip>0||cutSkip)&&chk){
#else
   if(useSkip>0&&chk){
#endif
    vec3 pp=(tcO+tcD*t)*texDims-0.5;vec3 fl=floor(pp);vec3 fr=pp-fl;
    if(all(greaterThan(fr,vec3(1.0/64.0)))&&all(lessThan(fr,vec3(63.0/64.0)))&&all(greaterThanEqual(fl,vec3(0.0)))&&all(lessThan(fl,texDims-1.0))){
     highp ivec3 sc=ivec3(fl);highp ivec3 sb=sc>>2;
#if defined(VRL_SEGCUT)&&!defined(VRL_CHILDREN)
     if(sb!=skBlk||cutSkip!=skCutSide){
      skBlk=sb;skCutSide=cutSkip;
      skBits=useSkip>0?texelFetch(skipTex,sb,0).rg:uvec2(0u);
      // Keep the ordinary bits: a cut-side bit only adds samples known to take the same single step.
      if(cutSkip)skBits|=texelFetch(segCutSkipTex,sb,0).rg;
     }
#else
#ifdef VRL_C3_CELLS
     if(sb!=skBlk){
      skBlk=sb;skBits=texelFetch(skipTex,sb,0).rg;skObserver=256u;
      if(t>recess.x&&t<recess.y){
       // One bit certifies a 2^3 group of dual cells: all 27 support
       // voxels have G = 0 and a cut-field byte <= 2. Expand each
       // nibble into one stock skip word (2 rows on each of 2 slices).
       highp uint clearCubes=texelFetch(segCutSkipTex,sb,0).r;
       highp uvec2 c3m=uvec2(clearCubes,clearCubes>>4u)&15u;
       c3m=(c3m|(c3m<<6u))&0x303u;
       c3m=(c3m|(c3m<<1u))&0x505u;
       skBits|=c3m*0x330033u;
      }
     }
     if(localOn&&scF&&t>faceT&&skObserver!=0u){
      highp ivec3 group=(sc>>1)&1;
      localGroup=group.x+2*group.y+4*group.z;
     }
#else
     if(sb!=skBlk){skBlk=sb;skBits=texelFetch(skipTex,sb,0).rg;}
#endif
#endif
     highp ivec3 sl=sc&3;highp int sbit=sl.x+(sl.y<<2)+(sl.z<<4);
     highp uint sw=sbit<32?skBits.x:skBits.y;
#ifdef VRL_HIDE
     if(((sw>>uint(sbit&31))&1u)!=0u){prevValid=true;prevSkip=true;lastIndex=-1;prevHid=false;previousT=t;t+=step;continue;}
#else
     if(((sw>>uint(sbit&31))&1u)!=0u){prevValid=true;prevSkip=true;lastIndex=-1;previousT=t;t+=step;continue;}
#endif
    }
   }
#endif
#ifdef VRL_SEGCUT
   // PROTOTYPE: on the cut side (outside the kept interval) the jump distance is the cut field's (the target slots' own voxels left out), stopped at section 1's plane ahead (the field ignores the target's tissue, also its kept part)
   // there clsTex is read only where its value is used (the entry face check here, a sample that does not jump below): the same values, no read on a jump
   vec4 q=vec4(0.0);float dd;
   if(scF){dd=texture(segCutField,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999))).r*255.0;if(dd>=2.7&&cutS>t)dd=min(dd,1.8+(cutS-t)/jkA);if(dd>=2.7&&t<=faceT){q=texture(clsTex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)));scF=false;}}else{q=texture(clsTex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)));dd=q.a*255.0;}
#else
   vec4 q=texture(clsTex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)));float dd=q.a*255.0;
#endif
   if(dd>=2.7&&t<=faceT){vec4 qf=q;
#ifdef VRL_CLS4
    qf.a=texture(cls4Tex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999))).r;
#endif
    VRL_MP vec4 qfc=qf-0.5;if(max(max(dot(qfc,sel0)-off0,dot(qfc,sel1)-off1),max(dot(qfc,sel2)-off2,dot(qfc,sel3)-off3))>=0.0)dd=0.0;} // the entry sample on a box face inside a segment: no jump (faceT)
#ifdef VRL_HIDE
#ifdef VRL_OPAQUE
   if(prevHid&&!hideFieldOk())dd=0.0; // an earlier change: no jump from a hidden part (prevHid, see there; also the first sample when it is in one) -: unless the field is that of the visible content (hideFieldOk)
#else
   if((prevHid&&!hideFieldOk())||(lastIndex>=0&&hideAnyOn()))dd=0.0; // an earlier change: no jump from a hidden part (prevHid, see there; also the first sample when it is in one), nor inside the see-through segment the ray is in while something is hidden (a jump could cross a thin hidden part: no far cut face)
#endif
#endif
   chk=dd<2.7;
   // a jump is never shorter than a normal step
   if(dd>=2.7){float nextJ=t+step*max(1.0,floor((dd-1.8)*jkA/step));jumpLen+=nextJ-t;previousT=nextJ-step*0.05;prevValid=false;t=nextJ;continue;}
#if defined(VRL_CHILDREN) && !defined(VRL_PART)
   ivec2 childIds=ivec2(-1);
#endif
#ifdef VRL_SEGCUT
#ifdef VRL_C3_CELLS
   // Consult the local certificate only AFTER R8 declined to jump.
   // Its bits do not certify the step length. One read per live tile.
   bool localEmpty=false;
   if(localGroup>=0){
    if(skObserver==256u)skObserver=c3span<1e29&&localParentsCut(t,t+c3span)?texelFetch(segCutSkipTex,skBlk,0).r:0u;
    localEmpty=((skObserver>>uint(localGroup))&1u)!=0u;
   }
   // Distance and all pending events above are unchanged. In this
   // interval only a nonzero nearest G can keep any sample. Delay
   // trilinear classification until a hit needs this step's prevF.
   if(scF&&(localEmpty||(t>parentVoid.x&&t<parentVoid.y))
      &&(capT<0.0||capT>t+step)&&(sgNT<0.0||sgNT>t+step)){
    if(!localEmpty)childIds=childIdsAt(tcO+tcD*t);
    if(localEmpty||childIds.y==0){prevValid=true;prevSkip=true;lastIndex=-1;prevHid=false;previousT=t;t+=step;continue;}
   }
#endif
   if(scF){q=texture(clsTex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)));} // the cut side's sample that does not jump (see above)
#endif
#ifdef VRL_CLS4
   q.a=texture(cls4Tex,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999))).r; // channel 3 = the fourth segment (only on sampled steps, never on jumps)
#endif
   VRL_MP vec4 qc=q-0.5;VRL_MP float f0=dot(qc,sel0)-off0,f1=dot(qc,sel1)-off1,f2=dot(qc,sel2)-off2,f3=dot(qc,sel3)-off3;
   int idx=-1;VRL_MP float curF=-1.0;
   if(f0>=0.0){idx=0;curF=f0;}else if(f1>=0.0){idx=1;curF=f1;}else if(f2>=0.0){idx=2;curF=f2;}else if(f3>=0.0){idx=3;curF=f3;}
#ifdef VRL_SEGCUT
#if defined(VRL_CHILDREN) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL)
   #define SAMPLE_CUT(s) segCutAtHit((s),t,tcO+tcD*t,o+dir*t,childIds)
#else
   #define SAMPLE_CUT(s) segCutAt((s),t,tcO+tcD*t,o+dir*t)
#endif
   if(idx>=0&&sgOn&&SAMPLE_CUT(idx)){
    int first=idx;idx=-1;curF=-1.0;
    // Strict priority among surviving slots; a rejected sample is not air
    // when another visible slot occupies the same classification cell.
    if(first<1&&f1>=0.0&&!SAMPLE_CUT(1)){idx=1;curF=f1;}
    else if(first<2&&f2>=0.0&&!SAMPLE_CUT(2)){idx=2;curF=f2;}
    else if(first<3&&f3>=0.0&&!SAMPLE_CUT(3)){idx=3;curF=f3;}
   }
#undef SAMPLE_CUT
#endif
   gQ=q;
#ifdef VRL_HIDE
   bool hidNow=false; // an earlier change: this sample is in a hidden part (-> prevHid of the next one)
#endif
   if(idx!=lastIndex){
#ifdef VRL_HIDE
    bool passH=false; // a hit on a HIDDEN child segment is no hit: the ray goes on (lastIndex stays -1, so the next sample inside the segment is a candidate again)
#endif
    if(idx>=0){
#ifdef VRL_OPAQUE
     if(prevSkip&&prevValid){vec4 qp=texture(clsTex,clamp(tcO+tcD*previousT,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
      qp.a=texture(cls4Tex,clamp(tcO+tcD*previousT,vec3(0.0),vec3(0.999999))).r;
#endif
      VRL_MP vec4 qpc=qp-0.5;VRL_MP float g0=dot(qpc,sel0)-off0,g1=dot(qpc,sel1)-off1,g2=dot(qpc,sel2)-off2,g3=dot(qpc,sel3)-off3;prevF=max(max(g0,g1),max(g2,g3));} // the skipped sample's value, as the original loop computed it
#endif
     float lo=previousT;float hi=t;bool simple=diag==3||segC[idx].w>0.5;
#ifdef VRL_CHILDREN
#ifndef VRL_PART
     childHitAt(tcO+tcD*t,idx,childIds,passH,simple);
#else
     {int chI=childIdAt(tcO+tcD*t);vec4 chE=chI<1?vec4(0.0):texelFetch(childLut,ivec2(chI,1),0);passH=childHiddenAt(tcO+tcD*t,idx);if(!passH&&((int(chE.a+0.5)>>idx)&1)==1){chI=childHideIdAt(tcO+tcD*t);chE=chI<1?vec4(0.0):texelFetch(childLut,ivec2(chI,1),0);}if(((int(chE.b+0.5)>>idx)&1)==1)simple=true;childLook(chI,idx);}
#endif
#endif
#ifdef VRL_REGIONS
     if(!passH&&regionAnyHidden!=0)passH=regionHiddenAt(tcO+tcD*t,idx); // an earlier change: a hit on a HIDDEN result is no hit either (same rule as a hidden child)
#endif
#ifdef VRL_HIDE
     hidNow=passH;
#endif
     VRL_MP float f1=curF;bool iso=refine==1&&((editMask>>idx)&1)==0&&prevValid&&prevF<0.0;
     int nb=prevValid?6:2; // right after a jump the bracket is ~0.05 step wide: two bisections are enough (was six)
#ifndef VRL_EVENT_HIT_CONTINUATION
#ifdef VRL_OPAQUE
#ifdef VRL_HIDE
     hitHid=prevHid;
     if(!passH)
#endif
#ifdef VRL_ORDERED_CUT
     // A child's own opacity can override the stock opaque assumption.
     if(segA[idx].z>=1.0&&!(capT>=0.0&&capT<=hi))
#endif
     {hitIdx=idx;hitLo=lo;hitHi=hi;hitF0=prevF;hitF1=f1;hitIso=iso;hitSimple=simple;hitNb=nb;lastIndex=idx;break;}
#endif
#endif
#if !defined(VRL_OPAQUE) || defined(VRL_ORDERED_CUT)
#ifdef VRL_HIDE
     if(!passH){
#endif
     VRL_MP float alpha=clamp(segA[idx].z,0.03,1.0);
#ifdef VRL_EVENT_HIT_CONTINUATION
     bool terminal=!(capT>=0.0&&capT<=hi)&&(segA[idx].z>=1.0||((1.0-acc.a)*alpha+acc.a>ACC_STOP&&!simple));
     // The old deferred endpoint was highp; inline rounded updates to VRL_MP.
     float f1Shared=f1;
#else
#ifdef VRL_HIDE
     hitHid=prevHid; // (read only when the hit below is deferred)
#endif
     if((1.0-acc.a)*alpha+acc.a>ACC_STOP&&!simple
#ifdef VRL_ORDERED_CUT
        &&!(capT>=0.0&&capT<=hi)
#endif
       ){hitIdx=idx;hitLo=lo;hitHi=hi;hitF0=prevF;hitF1=f1;hitIso=iso;hitNb=nb;lastIndex=idx;break;}
#endif
#ifdef VRL_EVENT_HIT_CONTINUATION
     pendingIdx=idx;pendingLo=lo;pendingHi=hi;pendingF=curF;
     pendingIso=iso;pendingSimple=simple;pendingNb=nb;pendingTerminal=terminal;pendingAlpha=alpha;
     break;
#else
     int cIdx=clsChan[idx];
#ifdef VRL_HIDE
     if(!simple&&iso&&!hideAnyOn()){float f0=prevF; // (n730): no secant search while something is hidden (it reads no hidden test): the bisection below finds the hit
#else
     if(!simple&&iso){float f0=prevF;
#endif
#ifdef VRL_EVENT_HIT_CONTINUATION
#define EVENT_F1 f1Shared
#else
#define EVENT_F1 f1
#endif
      for(int r=0;r<3;r++){float mid=(lo+hi)*0.5;
#ifdef VRL_EVENT_HIT_CONTINUATION
       if(terminal){if(r<2&&abs(f1Shared-f0)>1e-6)mid=clamp(lo+(hi-lo)*(-f0/(f1Shared-f0)),lo+(hi-lo)*0.02,hi-(hi-lo)*0.02);}
       else
#endif
       if(r<2&&abs(f1-f0)>1e-6)mid=clamp(lo+(hi-lo)*(-f0/(f1-f0)),lo+(hi-lo)*0.02,hi-(hi-lo)*0.02);
       vec4 qm=texture(clsTex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
      qm.a=texture(cls4Tex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999))).r;
#endif
      float fm=qm[cIdx]-0.5;bool inside=fm>=0.0;
#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)
       if(inside&&sgOn){vec3 pt=o+dir*mid;
#if defined(VRL_ORDERED_CUT) && defined(VRL_NO_GENERAL) && !defined(VRL_PART)
       inside=refinementKeepsSlot(idx,qm,mid,texCoord(pt),pt);
#else
       int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;
#endif
      }
       else
#endif
       for(int s=0;s<4;s++){if(s>=idx)break;int c=clsChan[s];if(c>=0&&segA[s].w>0.5&&qm[c]>=0.5)inside=false;}
       if(inside){hi=mid;
#ifdef VRL_EVENT_HIT_CONTINUATION
        if(terminal)f1Shared=fm;else f1=fm;
#else
        f1=fm;
#endif
       }else{lo=mid;f0=fm;}}}
#undef EVENT_F1
     else if(!simple)for(int r=0;r<6;r++){if(r>=nb)break;float mid=(lo+hi)*0.5;vec4 qm=texture(clsTex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
      qm.a=texture(cls4Tex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999))).r;
#endif
      bool inside=qm[cIdx]>=0.5;
#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)
       if(inside&&sgOn){vec3 pt=o+dir*mid;
#if defined(VRL_ORDERED_CUT) && defined(VRL_NO_GENERAL) && !defined(VRL_PART)
       inside=refinementKeepsSlot(idx,qm,mid,texCoord(pt),pt);
#else
       int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;
#endif
      }
       else
#endif
       for(int s=0;s<4;s++){if(s>=idx)break;int c=clsChan[s];if(c>=0&&segA[s].w>0.5&&qm[c]>=0.5)inside=false;}
#ifdef VRL_HIDE
       if(inside&&hideAnyOn()&&hideAt(tcO+tcD*mid,idx))inside=false; // an earlier change: the surface is not in a hidden part: after a hidden part it is where the shown part starts, and a hit next to one is not drawn on its skin (n730)
#endif
       if(inside)hi=mid;else lo=mid;}
#ifdef VRL_ORDERED_CUT
     if((capT>=0.0&&capT<=hi)||(nextSlice<nSlice&&sliceT[nextSlice]<=hi)){
#ifdef VRL_CHILDREN
      float keptAlpha=segAC[idx].z;vec4 keptMat=segMC[idx];
#endif
      float hcap;
#ifdef VRL_EVENT_HIT_CONTINUATION
      int capOwner=terminal?-1:lastIndex;
      drainSectionEvents(hi,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,capOwner,hcap);
      lastIndex=terminal?idx:capOwner;
#else
      drainSectionEvents(hi,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,hcap);
#endif
#ifdef VRL_CHILDREN
      segAC[idx].z=keptAlpha;segMC[idx]=keptMat;
#endif
      if(acc.a>ACC_STOP)break;
#ifdef VRL_EVENT_HIT_CONTINUATION
      if(terminal&&capOwner==idx&&hcap>=lo)break;
      if(!terminal&&lastIndex==idx&&hcap>=lo){
#else
      if(lastIndex==idx&&hcap>=lo){
#endif
       prevSkip=false;prevValid=true;prevF=curF;
#ifdef VRL_HIDE
       prevHid=hidNow;
#endif
       previousT=t;t+=step;continue;
      }
     }
#endif
     vec3 hp=o+dir*hi;vec3 tc=texCoord(hp);
#ifdef VRL_HIDE
     bool face=!simple&&hi<=faceEnd;vec3 hn=prevHid&&!simple&&!face?hideGrad(tc,idx):vec3(0.0);bool hcut=dot(hn,hn)>0.0;vec3 n=simple?-dir:(face?entryFaceNormal(o,dir):(hcut?normalize(hn):gradientAt(tc)));face=face||hcut; // an earlier change: the cut a hidden part leaves is lit by its border (a zero border gradient: the gradient as before), as the box face (not flipped)
#else
     bool face=!simple&&hi<=faceEnd;vec3 n=simple?-dir:(face?entryFaceNormal(o,dir):gradientAt(tc));
#endif
     vec3 viewDir=normalize(o-hp);bool later=acc.a>0.0&&!simple&&!face;VRL_MP vec2 shade=vrlShade(later?(gHuMean<0.5*(segA[idx].x+segA[idx].y)?-n:n):n,viewDir,vLightOff,vrlDepth01(hi,o,halfExt),later?1.0:0.0,segM[idx].xyz);VRL_MP float diffuse=shade.x;VRL_MP float spec=shade.y;
     VRL_MP vec3 lit=regionColor(hp+dir*(0.75*voxelMin),segC[idx].rgb,idx)*diffuse+vec3(spec);
#ifdef VRL_EVENT_HIT_CONTINUATION
     if(terminal){
      VRL_MP float terminalAlpha=clamp(segA[idx].z,0.03,1.0);
      float contribution=(1.0-acc.a)*terminalAlpha;
      acc=vec4(acc.rgb+lit*contribution,acc.a+contribution);hitEnd=true;
      depthMark(hi,1.0);lastIndex=idx;break;
     }
#endif
     VRL_MP float contribution=(1.0-acc.a)*alpha;acc=vec4(acc.rgb+lit*contribution,acc.a+contribution);depthMark(hi,contribution);
#endif
#ifdef VRL_HIDE
     }
#endif
#endif
    }
#ifdef VRL_HIDE
    lastIndex=passH?-1:idx;
#else
    lastIndex=idx;
#endif
   }
#ifdef VRL_HIDE
#if !defined(VRL_OPAQUE) || defined(VRL_ORDERED_CUT)
   // an earlier change: a see-through segment: the ray goes on inside it after a hit (idx == lastIndex). A hidden part met there is left like one met from outside (lastIndex -1, prevHid), so the shown part after it
   // is a hit again: the far cut face. Read only while something is hidden (hideAnyOn); nothing hidden: never.
   else if(idx>=0&&hideAnyOn()&&hideAt(tcO+tcD*t,idx)){lastIndex=-1;hidNow=true;}
#endif
   prevHid=hidNow;
#endif
   prevSkip=false;prevValid=true;prevF=idx>=0?curF:max(max(f0,f1),max(f2,f3));
   previousT=t;t+=step;
  }
#ifdef VRL_EVENT_HIT_CONTINUATION
   if(pendingIdx<0)break;
   {
    int idx=pendingIdx,nb=pendingNb;
    float lo=pendingLo,hi=pendingHi;
    VRL_MP float curF=pendingF,f1=pendingF,alpha=pendingAlpha;
    bool iso=pendingIso,simple=pendingSimple,terminal=pendingTerminal;
    float f1Shared=f1;
#ifdef VRL_HIDE
    bool hidNow=false; // hidden samples never yield a surface
#endif
     int cIdx=clsChan[idx];
#ifdef VRL_HIDE
     if(!simple&&iso&&!hideAnyOn()){float f0=prevF; // (n730): no secant search while something is hidden (it reads no hidden test): the bisection below finds the hit
#else
     if(!simple&&iso){float f0=prevF;
#endif
#ifdef VRL_EVENT_HIT_CONTINUATION
#define EVENT_F1 f1Shared
#else
#define EVENT_F1 f1
#endif
      for(int r=0;r<3;r++){float mid=(lo+hi)*0.5;
#ifdef VRL_EVENT_HIT_CONTINUATION
       if(terminal){if(r<2&&abs(f1Shared-f0)>1e-6)mid=clamp(lo+(hi-lo)*(-f0/(f1Shared-f0)),lo+(hi-lo)*0.02,hi-(hi-lo)*0.02);}
       else
#endif
       if(r<2&&abs(f1-f0)>1e-6)mid=clamp(lo+(hi-lo)*(-f0/(f1-f0)),lo+(hi-lo)*0.02,hi-(hi-lo)*0.02);
       vec4 qm=texture(clsTex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
      qm.a=texture(cls4Tex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999))).r;
#endif
      float fm=qm[cIdx]-0.5;bool inside=fm>=0.0;
#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)
       if(inside&&sgOn){vec3 pt=o+dir*mid;
#if defined(VRL_ORDERED_CUT) && defined(VRL_NO_GENERAL) && !defined(VRL_PART)
       inside=refinementKeepsSlot(idx,qm,mid,texCoord(pt),pt);
#else
       int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;
#endif
      }
       else
#endif
       for(int s=0;s<4;s++){if(s>=idx)break;int c=clsChan[s];if(c>=0&&segA[s].w>0.5&&qm[c]>=0.5)inside=false;}
       if(inside){hi=mid;
#ifdef VRL_EVENT_HIT_CONTINUATION
        if(terminal)f1Shared=fm;else f1=fm;
#else
        f1=fm;
#endif
       }else{lo=mid;f0=fm;}}}
#undef EVENT_F1
     else if(!simple)for(int r=0;r<6;r++){if(r>=nb)break;float mid=(lo+hi)*0.5;vec4 qm=texture(clsTex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
      qm.a=texture(cls4Tex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999))).r;
#endif
      bool inside=qm[cIdx]>=0.5;
#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)
       if(inside&&sgOn){vec3 pt=o+dir*mid;
#if defined(VRL_ORDERED_CUT) && defined(VRL_NO_GENERAL) && !defined(VRL_PART)
       inside=refinementKeepsSlot(idx,qm,mid,texCoord(pt),pt);
#else
       int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;
#endif
      }
       else
#endif
       for(int s=0;s<4;s++){if(s>=idx)break;int c=clsChan[s];if(c>=0&&segA[s].w>0.5&&qm[c]>=0.5)inside=false;}
#ifdef VRL_HIDE
       if(inside&&hideAnyOn()&&hideAt(tcO+tcD*mid,idx))inside=false; // an earlier change: the surface is not in a hidden part: after a hidden part it is where the shown part starts, and a hit next to one is not drawn on its skin (n730)
#endif
       if(inside)hi=mid;else lo=mid;}
#ifdef VRL_ORDERED_CUT
     if((capT>=0.0&&capT<=hi)||(nextSlice<nSlice&&sliceT[nextSlice]<=hi)){
#ifdef VRL_CHILDREN
      float keptAlpha=segAC[idx].z;vec4 keptMat=segMC[idx];
#endif
      float hcap;
#ifdef VRL_EVENT_HIT_CONTINUATION
      int capOwner=terminal?-1:lastIndex;
      drainSectionEvents(hi,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,capOwner,hcap);
      lastIndex=terminal?idx:capOwner;
#else
      drainSectionEvents(hi,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,hcap);
#endif
#ifdef VRL_CHILDREN
      segAC[idx].z=keptAlpha;segMC[idx]=keptMat;
#endif
      if(acc.a>ACC_STOP)break;
#ifdef VRL_EVENT_HIT_CONTINUATION
      if(terminal&&capOwner==idx&&hcap>=lo)break;
      if(!terminal&&lastIndex==idx&&hcap>=lo){
#else
      if(lastIndex==idx&&hcap>=lo){
#endif
       prevSkip=false;prevValid=true;prevF=curF;
#ifdef VRL_HIDE
       prevHid=hidNow;
#endif
       previousT=t;t+=step;continue;
      }
     }
#endif
     vec3 hp=o+dir*hi;vec3 tc=texCoord(hp);
#ifdef VRL_HIDE
     bool face=!simple&&hi<=faceEnd;vec3 hn=prevHid&&!simple&&!face?hideGrad(tc,idx):vec3(0.0);bool hcut=dot(hn,hn)>0.0;vec3 n=simple?-dir:(face?entryFaceNormal(o,dir):(hcut?normalize(hn):gradientAt(tc)));face=face||hcut; // an earlier change: the cut a hidden part leaves is lit by its border (a zero border gradient: the gradient as before), as the box face (not flipped)
#else
     bool face=!simple&&hi<=faceEnd;vec3 n=simple?-dir:(face?entryFaceNormal(o,dir):gradientAt(tc));
#endif
     vec3 viewDir=normalize(o-hp);bool later=acc.a>0.0&&!simple&&!face;VRL_MP vec2 shade=vrlShade(later?(gHuMean<0.5*(segA[idx].x+segA[idx].y)?-n:n):n,viewDir,vLightOff,vrlDepth01(hi,o,halfExt),later?1.0:0.0,segM[idx].xyz);VRL_MP float diffuse=shade.x;VRL_MP float spec=shade.y;
     VRL_MP vec3 lit=regionColor(hp+dir*(0.75*voxelMin),segC[idx].rgb,idx)*diffuse+vec3(spec);
#ifdef VRL_EVENT_HIT_CONTINUATION
     if(terminal){
      VRL_MP float terminalAlpha=clamp(segA[idx].z,0.03,1.0);
      float contribution=(1.0-acc.a)*terminalAlpha;
      acc=vec4(acc.rgb+lit*contribution,acc.a+contribution);hitEnd=true;
      depthMark(hi,1.0);lastIndex=idx;break;
     }
#endif
     VRL_MP float contribution=(1.0-acc.a)*alpha;acc=vec4(acc.rgb+lit*contribution,acc.a+contribution);depthMark(hi,contribution);
    lastIndex=idx;
#ifdef VRL_HIDE
    prevHid=false;
#endif
    prevSkip=false;prevValid=true;prevF=curF;previousT=t;t+=step;
   }
  }
#endif
  }
#endif
#undef VRL_EVENT_HIT_CONTINUATION
  if(hitIdx>=0){
   int idx=hitIdx;float lo=hitLo;float hi=hitHi;float f0=hitF0;float f1=hitF1;int cIdx=clsChan[idx];
#if defined(VRL_SEGCUT) && SECTION_PLANES == 1 && defined(VRL_NO_GENERAL) && defined(VRL_OPAQUE) && !defined(VRL_NO_EVENTS) && !defined(VRL_SHARED_INTERVAL) && !defined(VRL_PART)
   // The queue looks one step ahead. With just one parent cut an opaque sample strictly
   // before that slice cannot have crossed its cap. Only the premature CT is in acc;
   // remove it before shading (including the "later" normal), without replaying the queue.
   if(planeCount==1&&nextSlice==1&&segPlane[0]>=1&&segPlane[0]<=4&&sliceSegOnly<=0.5&&segA[idx].z>=1.0&&hitHi<sliceT[0])acc=vec4(0.0);
#endif
#ifdef VRL_VISIBLE_CUTS
   // Only the hit and earlier visible slots can affect refinement. Map priority
   // to texture channels once per hit. Normalized values cannot reach 2.
   vec4 priorThreshold=vec4(2.0);
   for(int s=0;s<3;s++){
    int c=clsChan[s];
    if(s<idx&&c>=0&&segA[s].w>0.5)priorThreshold[c]=0.5;
   }
#ifdef VRL_CLS4
   bool needFourth=cIdx==3||priorThreshold.a==0.5;
#endif
#endif
   if(hitSimple){}
#ifdef VRL_PART_HIDE
   else if(hitIso&&!hitHid&&!hideAnyOn()){ // an earlier change: after a hidden part the bisection below finds where the cut meets what is shown (not one segment's iso surface one step on)
#else
#ifdef VRL_HIDE
   else if(hitIso&&!hideAnyOn()){ // (n730): no secant search while something is hidden: the bisection below (with the hidden test) finds the hit
#else
   else if(hitIso){
#endif
#endif
    for(int r=0;r<3;r++){float mid=(lo+hi)*0.5;if(r<2&&abs(f1-f0)>1e-6)mid=clamp(lo+(hi-lo)*(-f0/(f1-f0)),lo+(hi-lo)*0.02,hi-(hi-lo)*0.02);
     vec4 qm=texture(clsTex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
#ifdef VRL_VISIBLE_CUTS
      if(needFourth)
#endif
      qm.a=texture(cls4Tex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999))).r;
#endif
      float fm=qm[cIdx]-0.5;bool inside=fm>=0.0;
#ifdef VRL_VISIBLE_CUTS
     if(any(greaterThanEqual(qm,priorThreshold)))inside=false;
#else
#if defined(VRL_SEGCUT) && !defined(VRL_SHARED_INTERVAL)
     if(inside&&sgOn){vec3 p=o+dir*mid;
#if defined(VRL_ORDERED_CUT) && defined(VRL_NO_GENERAL) && !defined(VRL_PART)
       inside=refinementKeepsSlot(idx,qm,mid,texCoord(p),p);
#else
       int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(p),p)==idx;
#endif
      }
     else
#endif
     for(int s=0;s<4;s++){if(s>=idx)break;int c=clsChan[s];if(c>=0&&segA[s].w>0.5&&qm[c]>=0.5)inside=false;}
#endif
     if(inside){hi=mid;f1=fm;}else{lo=mid;f0=fm;}}}
   else if(!hitSimple)for(int r=0;r<6;r++){if(r>=hitNb)break;float mid=(lo+hi)*0.5;vec4 qm=texture(clsTex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
#ifdef VRL_VISIBLE_CUTS
#if defined(VRL_HIDE) && defined(VRL_PART)
      if(needFourth||hitHid)
#else
      if(needFourth)
#endif
#endif
      qm.a=texture(cls4Tex,clamp(tcO+tcD*mid,vec3(0.0),vec3(0.999999))).r;
#endif
      bool inside;
#if defined(VRL_HIDE) && defined(VRL_PART)
      // Leave the single-slot predicate below unchanged on ordinary hits.
      if(hitHid){VRL_MP vec4 qmc=qm-0.5;
       VRL_MP vec4 f=vec4(dot(qmc,sel0)-off0,dot(qmc,sel1)-off1,dot(qmc,sel2)-off2,dot(qmc,sel3)-off3);
       inside=hiddenRecoverySlot(f,mid,tcO+tcD*mid,o+dir*mid)>=0;
      }else
#endif
      {inside=qm[cIdx]>=0.5;
#ifdef VRL_VISIBLE_CUTS
     if(any(greaterThanEqual(qm,priorThreshold)))inside=false;
#else
#if defined(VRL_SEGCUT) && !defined(VRL_SHARED_INTERVAL)
     if(inside&&sgOn){vec3 p=o+dir*mid;
#if defined(VRL_ORDERED_CUT) && defined(VRL_NO_GENERAL) && !defined(VRL_PART)
       inside=refinementKeepsSlot(idx,qm,mid,texCoord(p),p);
#else
       int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(p),p)==idx;
#endif
      }
     else
#endif
     for(int s=0;s<4;s++){if(s>=idx)break;int c=clsChan[s];if(c>=0&&segA[s].w>0.5&&qm[c]>=0.5)inside=false;}
#endif
#ifdef VRL_HIDE
     if(inside&&hideAnyOn()&&hideAt(tcO+tcD*mid,idx))inside=false; // an earlier change: the surface is not in a hidden part; after a hidden part it is where the shown part starts (n730)
#endif
      }
     if(inside)hi=mid;else lo=mid;}
#ifdef VRL_PART_HIDE
   if(hitHid&&!hitSimple){ // an earlier change: the segment of the point found (the cut face's), not the sample's one step on
    vec3 tb=tcO+tcD*hi;vec4 qb=texture(clsTex,clamp(tb,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
    qb.a=texture(cls4Tex,clamp(tb,vec3(0.0),vec3(0.999999))).r;
#endif
    VRL_MP vec4 qbc=qb-0.5;
    VRL_MP vec4 f=vec4(dot(qbc,sel0)-off0,dot(qbc,sel1)-off1,dot(qbc,sel2)-off2,dot(qbc,sel3)-off3);
    int sb=hiddenRecoverySlot(f,hi,tb,o+dir*hi);
    if(sb>=0&&sb!=idx){idx=sb;cIdx=clsChan[idx];hitSimple=diag==3||segC[idx].w>0.5;
#ifdef VRL_CHILDREN
     {int chI=childIdAt(tb);vec4 chE=chI<1?vec4(0.0):texelFetch(childLut,ivec2(chI,1),0);if(((int(chE.a+0.5)>>idx)&1)==1){chI=childHideIdAt(tb);chE=chI<1?vec4(0.0):texelFetch(childLut,ivec2(chI,1),0);}if(((int(chE.b+0.5)>>idx)&1)==1)hitSimple=true;childLook(chI,idx);}
#endif
    }}
#endif
#ifdef VRL_SINGLE_PLAIN_CUT
   // Undo only a rear fill. Preserve exact ties and original depth;
   // a newly probed rear surface must not occlude an annotation.
   if(exitCt&&nextSlice==1&&hi<sliceT[0])acc=vec4(0.0);
   if(acc.a>=0.0){
#endif
#ifdef VRL_ORDERED_CUT
   int capOwner=-1;float orderedCap=-1.0;
   if((capT>=0.0&&capT<=hi)||(nextSlice<nSlice&&sliceT[nextSlice]<=hi)){
#ifdef VRL_CHILDREN
    float keptAlpha=segAC[idx].z;vec4 keptMat=segMC[idx];
#endif
    drainSectionEvents(hi,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,capOwner,orderedCap);
#ifdef VRL_CHILDREN
    segAC[idx].z=keptAlpha;segMC[idx]=keptMat;
#endif
   }
   if(acc.a<=ACC_STOP&&!(capOwner==idx&&orderedCap>=lo)){
#endif
   vec3 hp=o+dir*hi;vec3 tc=texCoord(hp);
#ifdef VRL_HIDE
   bool face=!hitSimple&&hi<=faceEnd;vec3 hn=hitHid&&!hitSimple&&!face?hideGrad(tc,idx):vec3(0.0);bool hcut=dot(hn,hn)>0.0;vec3 n=hitSimple?-dir:(face?entryFaceNormal(o,dir):(hcut?normalize(hn):gradientAt(tc)));face=face||hcut; // an earlier change: as in the loop
#else
   bool face=!hitSimple&&hi<=faceEnd;vec3 n=hitSimple?-dir:(face?entryFaceNormal(o,dir):gradientAt(tc));
#endif
   vec3 viewDir=normalize(o-hp);bool later=acc.a>0.0&&!hitSimple&&!face;VRL_MP vec2 shade=vrlShade(later?(gHuMean<0.5*(segA[idx].x+segA[idx].y)?-n:n):n,viewDir,vLightOff,vrlDepth01(hi,o,halfExt),later?1.0:0.0,segM[idx].xyz);VRL_MP float diffuse=shade.x;VRL_MP float spec=shade.y;
   VRL_MP float alpha=clamp(segA[idx].z,0.03,1.0);
   VRL_MP vec3 lit=regionColor(hp+dir*(0.75*voxelMin),segC[idx].rgb,idx)*diffuse+vec3(spec);
   float contribution=(1.0-acc.a)*alpha;acc=vec4(acc.rgb+lit*contribution,acc.a+contribution);hitEnd=true;
   depthMark(hi,1.0);
#ifdef VRL_ORDERED_CUT
   }
#endif

#ifdef VRL_SINGLE_PLAIN_CUT
   }
#endif
  }
#ifdef VRL_SINGLE_PLAIN_CUT
  acc.a=abs(acc.a); // restore a retained fill on a miss or rear probe
#endif
#ifndef VRL_NO_GENERAL
 }else{
#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)
  bool safeRawBrick=all(equal(texDims,brickDims*8.0));
  bool deferredOutside=false;float outsideHU=0.0;
  bool usePointEdit=sgOn&&useCls<=0&&editMask!=0&&diag==0;
  float nextSectionEvent=min(capT>=0.0?capT:1e30,nextSlice<nSlice?sliceT[nextSlice]:1e30);
#endif
 for(int iter=0;iter<4096;iter++){
  if(t>endT||acc.a>ACC_STOP)break;
  iters++;
#ifdef VRL_ORDERED_CUT
#ifdef VRL_SEGCUT
  if(capOn!=0&&capT<0.0&&sgNT>=0.0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;nextSectionEvent=min(nextSectionEvent,capT);}
  sgNT=-1.0;
  if(nextSectionEvent<1e30&&nextSectionEvent<=previousT){
#else
  if((capT>=0.0&&capT<=previousT)||(nextSlice<nSlice&&sliceT[nextSlice]<=previousT)){
#endif
   float drainedCap;
   drainSectionEvents(min(previousT,t),endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,drainedCap);
#ifdef VRL_SEGCUT
   nextSectionEvent=min(capT>=0.0?capT:1e30,nextSlice<nSlice?sliceT[nextSlice]:1e30);
#endif
   if(acc.a>ACC_STOP)break;
  }
#else
  while(HAS_SLICE&&SLICE_HEAD<=t+step){
   // legacy selective/raw and bounded materials
   float sliceAt=TAKE_SLICE;
#if defined(VRL_SEGCUT)&&!defined(VRL_NO_EVENTS)
   VRL_MP vec4 sc=segSliceColor(sliceAt,o,dir,0.01*step,crossT);
#else
   VRL_MP vec4 sc=sliceColor(o+dir*sliceAt,dir,o);
#endif
   VRL_MP float contribution=(1.0-acc.a)*sliceOpacity*sc.a;acc=vec4(acc.rgb+sc.rgb*contribution,acc.a+contribution);
  }
  if(capT>=0.0){
   // cut face: flat, segment colour lightened, lit by the plane normal
   vec3 cp=o+dir*capT;float capAt=capT;int ci=segmentIndexAt(texCoord(cp));capT=-1.0;
#ifdef VRL_REGIONS
    ci=regionVis(cp,ci); // an earlier change: no cut face on a hidden result (as on a hidden child, below)
#endif
#ifdef VRL_PART
    ci=partCapVis(cp,ci); // an earlier change: a part's cut face only where the part's own tissue is (the part's field and its tables, as its hits): regionVis / childVis above are defined before the part block, so they cannot see it
#endif
#ifdef VRL_CHILDREN
    ci=childVis(cp,ci); // child segments, block C: no cut face on a hidden child
    if(ci>=0)childLook(childLookIdAt(texCoord(cp),ci),ci); // and the cut face has the child's opacity / material (an earlier change: of the child the colour takes, childLookIdAt)
#endif
   if(ci>=0){
    vec3 n=cutPlanes[capPlane].xyz;vec3 viewDir=-dir;
    vec3 capColor=mix(regionColor(cp,segC[ci].rgb,ci),vec3(1.0),0.22);
     float capDepth01=vrlDepth01(capAt,o,halfExt);
     VRL_MP vec3 lit;
#ifdef VRL_SEGCUT
     // A detached/dedicated cap's existing flat term needs no directional lighting.
     if(capPlane>=0&&segPlane[capPlane]>0&&segPlane[capPlane]!=16){
      lit=capColor*(1.0-${DEPTH_FADE}*capDepth01)*${CUT_GAIN};
     }else
#endif
     lit=vrlRealCut(capColor,n,viewDir,vLightOff,capDepth01);
    VRL_MP float contribution=(1.0-acc.a)*clamp(segA[ci].z,0.03,1.0);acc=vec4(acc.rgb+lit*contribution,acc.a+contribution);depthMark(capAt,contribution);
    lastIndex=ci;previousT=t;t+=step;continue;
   }
  }
#endif
  vec3 p=o+dir*t;vec3 tc0=texCoord(p);
  bool haveQ=false;vec4 qHere=vec4(0.0);
#ifdef VRL_HIDE
  bool hidNow=false; // an earlier change: this sample is in a hidden part (-> prevHid of the next one)
#endif
  if(distInCls>0&&useCls>0&&diag!=4){
   // one fetch serves the jump test (alpha) and the classification below. The alpha is filtered
   // trilinearly: every corner value is a lower bound of the distance to the seeds and the distance is
   // 1-Lipschitz, so the surface is at least dd - 1.74 voxels away; jump dd - 1.8 when that is 0.9 or more
   qHere=texture(clsTex,clamp(tc0,vec3(0.0),vec3(0.999999)));haveQ=true;float dd=qHere.a*255.0;
   if(dd>=2.7&&t<=faceT){vec4 qf=qHere;
#ifdef VRL_CLS4
    qf.a=texture(cls4Tex,clamp(tc0,vec3(0.0),vec3(0.999999))).r;
#endif
    if(segmentIndexFromQ(qf)>=0)dd=0.0;} // no jump at the entry sample on a box face inside a segment (faceT)
#ifdef VRL_HIDE
#ifdef VRL_OPAQUE
   if(prevHid&&!hideFieldOk())dd=0.0; // an earlier change: no jump from a hidden part (prevHid; also the first sample when it is in one) -: unless the field is that of the visible content (hideFieldOk)
#else
   if((prevHid&&!hideFieldOk())||(lastIndex>=0&&hideAnyOn()))dd=0.0; // an earlier change: no jump from a hidden part (prevHid; also the first sample when it is in one), nor inside the see-through segment the ray is in while something is hidden
#endif
#endif
   if(dd>=2.7){float nextJ=t+step*max(1.0,floor((dd-1.8)*jkA/step));jumpLen+=nextJ-t;previousT=nextJ-step*0.05;prevValid=false;t=nextJ;continue;}
#ifdef VRL_CLS4
   qHere.a=texture(cls4Tex,clamp(tc0,vec3(0.0),vec3(0.999999))).r;
#endif
  }
  else if(useDist>0&&diag!=4){
   // the field is read only when a jump is possible. One step moves the sampled voxel by at most one per
   // axis (chamfer 5 = 1.5 in field units, floor: +2), so after a read of 0 the next value is at most 2 and the read is
   // skipped; the bound grows by distInc per skipped step (steps longer than a voxel: more). Same jumps, same image.
   if(lastDd>=1.0){float dd=distAt(tc0);lastDd=dd;
    if(dd>=3.0&&t<=faceT&&segmentIndexAt(tc0)>=0)dd=0.0; // no jump at the entry sample on a box face inside a segment (faceT)
#ifdef VRL_HIDE
#ifdef VRL_OPAQUE
    if(prevHid)dd=0.0; // an earlier change: no jump from a hidden part (prevHid; also the first sample when it is in one)
#else
    if(prevHid||(lastIndex>=0&&hideAnyOn()))dd=0.0; // an earlier change: no jump from a hidden part (prevHid; also the first sample when it is in one), nor inside the see-through segment the ray is in while something is hidden
#endif
#endif
    if(dd>=3.0){float nextJ=t+step*max(1.0,floor((dd-2.0)*jkA/step));jumpLen+=nextJ-t;previousT=nextJ-step*0.05;prevValid=false;t=nextJ;lastDd=99.0;continue;}
   }else{lastDd+=distInc;}
  }
  bool canSample=diag==4||useDist>0||t<brickEnd;
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
  // Non-aligned raw grids cannot use the uniform brick-grid lookup as a certificate.
  if(sgOn&&!safeRawBrick)canSample=true;
  if(sgOn)uniformSeg=-1;
#endif
  if(!canSample){int bc=brickClass(tc0);canSample=bc>0;uniformSeg=bc>=2?bc-2:-1;if(canSample)brickEnd=t+brickExit(tc0,dir);
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
   if(sgOn)uniformSeg=-1; // a dedicated plane can change the owner inside an otherwise uniform brick
#endif
  }
  float nextT=t+step;
  if(!canSample){brickEnd=-1.0;prevValid=false;nextT=t+max(brickExit(tc0,dir)+step*0.05,step);lastIndex=-1;}
#ifdef VRL_HIDE
  else if(diag!=4&&uniformSeg>=0&&uniformSeg==lastIndex&&brickEnd>t+step&&!hideAnyOn()){ // an earlier change: while something is hidden a uniform brick is sampled (a hidden part in it must be seen)
#else
  else if(diag!=4&&uniformSeg>=0&&uniformSeg==lastIndex&&brickEnd>t+step){
#endif
   // inside a uniform brick of the segment the ray is already in: nothing changes until it is left
   nextT=brickEnd+step*0.05;previousT=max(t,brickEnd-step*0.05);prevValid=false;t=nextT;continue;
  }
  else{
   int idx;
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
   if(usePointEdit&&!haveQ)idx=rawKeptSlotWithEdit(t,tc0,p);
   else
#endif
   {idx=haveQ?segmentIndexFromQ(qHere):segmentIndexAt(tc0);
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
    if(sgOn)idx=keptSectionSlot(idx,t,tc0,p);
#endif
   }
   float curF=idx>=0?segValue(idx):-1.0;
   if(idx!=lastIndex){
#ifdef VRL_HIDE
    bool passH=false; // see the tight loop
#endif
    if(idx>=0){
     float lo=previousT;float hi=t;bool simple=diag==3||segC[idx].w>0.5;
#ifdef VRL_CHILDREN
     {int chI=childIdAt(tc0);vec4 chE=chI<1?vec4(0.0):texelFetch(childLut,ivec2(chI,1),0);passH=childHiddenAt(tc0,idx);if(!passH&&((int(chE.a+0.5)>>idx)&1)==1){chI=childHideIdAt(tc0);chE=chI<1?vec4(0.0):texelFetch(childLut,ivec2(chI,1),0);}if(((int(chE.b+0.5)>>idx)&1)==1)simple=true;childLook(chI,idx);}
#endif
#ifdef VRL_REGIONS
     if(!passH&&regionAnyHidden!=0)passH=regionHiddenAt(tc0,idx); // an earlier change: a hidden result, as a hidden child
#endif
#ifdef VRL_HIDE
     hidNow=passH;
#endif
#ifdef VRL_HIDE
     if(!passH){
#endif
     // fast search: the boundary is an iso-value of the sampled
     // field (no processing mask on the segment, previous sample measured and
     // outside): two secant guesses + one bisection instead of six bisections
     float f1=segValue(idx);
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
     // Keep the original HU and sample lattice. The maximum outside value
     // is only consumed when the next hit can use the secant search.
     if(deferredOutside&&refine==1&&((editMask>>idx)&1)==0&&prevValid){
      float huHere=gHu;gHu=outsideHU;prevF=maxSegValue();gHu=huHere;
     }
#endif
     bool iso=refine==1&&((editMask>>idx)&1)==0&&prevValid&&prevF<0.0;
#ifdef VRL_HIDE
     if(!simple&&iso&&!hideAnyOn()){float f0=prevF; // (n730): no secant search while something is hidden (it reads no hidden test): the bisection below finds the hit
#else
     if(!simple&&iso){float f0=prevF;
#endif
      for(int r=0;r<3;r++){float mid=(lo+hi)*0.5;if(r<2&&abs(f1-f0)>1e-6)mid=clamp(lo+(hi-lo)*(-f0/(f1-f0)),lo+(hi-lo)*0.02,hi-(hi-lo)*0.02);
       vec3 pm=o+dir*mid,tm=texCoord(pm);int si;
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
       if(usePointEdit)si=rawKeptSlotWithEdit(mid,tm,pm);
       else
#endif
       {si=segmentIndexAt(tm);
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
        if(sgOn)si=keptSectionSlot(si,mid,tm,pm);
#endif
       }
       bool inside=si==idx;float fm=segValue(idx);if(inside){hi=mid;f1=fm;}else{lo=mid;f0=fm;}}}
     else if(!simple)for(int r=0;r<6;r++){
      float mid=(lo+hi)*0.5;vec3 pm=o+dir*mid,tm=texCoord(pm);int si;
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
      if(usePointEdit)si=rawKeptSlotWithEdit(mid,tm,pm);
      else
#endif
      {si=segmentIndexAt(tm);
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
       if(sgOn)si=keptSectionSlot(si,mid,tm,pm);
#endif
      }
#ifdef VRL_HIDE
      if(si==idx&&!(hideAnyOn()&&hideAt(tm,idx)))hi=mid;else lo=mid;
#else
      if(si==idx)hi=mid;else lo=mid;
#endif
     }
#ifdef VRL_ORDERED_CUT
#ifdef VRL_SEGCUT
     if(nextSectionEvent<1e30&&nextSectionEvent<=hi){
#else
     if((capT>=0.0&&capT<=hi)||(nextSlice<nSlice&&sliceT[nextSlice]<=hi)){
#endif
#ifdef VRL_CHILDREN
      float keptAlpha=segAC[idx].z;vec4 keptMat=segMC[idx];
#endif
      float hcap;
      drainSectionEvents(hi,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,hcap);
#ifdef VRL_SEGCUT
      nextSectionEvent=min(capT>=0.0?capT:1e30,nextSlice<nSlice?sliceT[nextSlice]:1e30);
#endif
#ifdef VRL_CHILDREN
      segAC[idx].z=keptAlpha;segMC[idx]=keptMat;
#endif
      if(acc.a>ACC_STOP)break;
      if(lastIndex==idx&&hcap>=lo){
       prevValid=true;prevF=curF;
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
       deferredOutside=false;
#endif
#ifdef VRL_HIDE
       prevHid=hidNow;
#endif
       previousT=t;t=nextT;continue;
      }
     }
#endif
     vec3 hp=o+dir*hi;vec3 tc=texCoord(hp);
#ifdef VRL_HIDE
     bool face=!simple&&hi<=faceEnd;vec3 hn=prevHid&&!simple&&!face?hideGrad(tc,idx):vec3(0.0);bool hcut=dot(hn,hn)>0.0;vec3 n=simple?-dir:(face?entryFaceNormal(o,dir):(hcut?normalize(hn):gradientAt(tc)));face=face||hcut; // an earlier change: the cut a hidden part leaves is lit by its border (a zero border gradient: the gradient as before), as the box face (not flipped)
#else
     bool face=!simple&&hi<=faceEnd;vec3 n=simple?-dir:(face?entryFaceNormal(o,dir):gradientAt(tc));
#endif
     vec3 viewDir=normalize(o-hp);bool later=acc.a>0.0&&!simple&&!face;VRL_MP vec2 shade=vrlShade(later?(gHuMean<0.5*(segA[idx].x+segA[idx].y)?-n:n):n,viewDir,vLightOff,vrlDepth01(hi,o,halfExt),later?1.0:0.0,segM[idx].xyz);VRL_MP float diffuse=shade.x;VRL_MP float spec=shade.y;
     VRL_MP float alpha=clamp(segA[idx].z,0.03,1.0);
     VRL_MP vec3 lit=regionColor(hp+dir*(0.75*voxelMin),segC[idx].rgb,idx)*diffuse+vec3(spec);
     VRL_MP float contribution=(1.0-acc.a)*alpha;acc=vec4(acc.rgb+lit*contribution,acc.a+contribution);depthMark(hi,contribution);
#ifdef VRL_HIDE
     }
#endif
    }
#ifdef VRL_HIDE
    lastIndex=passH?-1:idx;
#else
    lastIndex=idx;
#endif
   }
#ifdef VRL_HIDE
   else if(idx>=0&&hideAnyOn()&&hideAt(tc0,idx)){lastIndex=-1;hidNow=true;} // an earlier change: a hidden part inside the segment the ray is in (see the tight loop)
#endif
   // outside value for the next segment's search: the largest segment value
   // at this sample when no segment holds it (kept negative), else its own
   prevValid=true;
#if defined(VRL_SEGCUT) && defined(VRL_ORDERED_CUT)
   deferredOutside=useCls<=0&&idx<0;
   if(deferredOutside)outsideHU=gHu;
   else
#endif
   prevF=idx>=0?curF:maxSegValue();
  }
#ifdef VRL_HIDE
  prevHid=hidNow;
#endif
  previousT=t;t=nextT;
 }
 }
#else
 }
#endif
#ifdef VRL_ORDERED_CUT
 if(!hitEnd&&acc.a<=ACC_STOP){
#ifdef VRL_SEGCUT
  if(capOn!=0&&capT<0.0&&sgNT>=0.0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;}
#endif
  float finalCap;
  drainSectionEvents(endT+1e-5,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,finalCap);
 }
#else
 while(HAS_SLICE&&acc.a<=ACC_STOP){
  float sliceAt=TAKE_SLICE;
#if defined(VRL_SEGCUT)&&!defined(VRL_NO_EVENTS)
  VRL_MP vec4 sc=segSliceColor(sliceAt,o,dir,0.01*step,crossT);
#else
  VRL_MP vec4 sc=sliceColor(o+dir*sliceAt,dir,o);
#endif
  VRL_MP float contribution=(1.0-acc.a)*sliceOpacity*sc.a;acc=vec4(acc.rgb+sc.rgb*contribution,acc.a+contribution);
 }
#endif // VRL_ORDERED_CUT
#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)
 // Off-window diagnostic render only; this never modifies displayed pixels.
 if(diag==9){if(gCutWitness==0)discard;outColor=vec4(float(gCutWitness&255)/255.0,float(gCutWitness>>8)/255.0,0.0,1.0);return;}
#endif
 if(diag==2){float h=clamp(float(iters)/1024.0,0.0,1.0);outColor=vec4(h,1.0-abs(h*2.0-1.0),1.0-h,1.0);return;}
 if(acc.a>ACC_STOP)hitEnd=true;
 // probe (diag 5, the VR settings tab 4): R = samples / 1024, G = ray ended by a hit, B = share of the path skipped by jumps
 if(diag==5){outColor=vec4(clamp(float(iters)/1024.0,0.0,1.0),hitEnd?1.0:0.0,clamp(jumpLen/max(endT-t0,1e-6),0.0,1.0),1.0);return;}
 if(acc.a<0.004)discard;
 // a ray stopped at ACC_STOP is made fully opaque (AR passthrough would show the real world through the last 5 %)
 if(acc.a>ACC_STOP)acc/=acc.a;
 if(gDepthT>=0.0){vec4 cp=projectionMatrix*(modelViewMatrix*vec4(o+dir*(gDepthT+depthBias(dir)),1.0));if(cp.w>1e-6)gl_FragDepth=clamp(cp.z/cp.w*0.5+0.5,0.0,1.0);}
 // premultiplied, blended over the VR background (raw colour like the
 // WebGPU canvas: no colour-space conversion)
 outColor=acc;
}`;

// brick min/max in HU; one voxel of overlap so trilinear samples at a
// brick edge are covered. Four floats per brick (RGBA32F texture): min, max,
// mask-only occupancy (filled by prepareVrData), unused
function computeBricks(data,dims,calibration){return computeBricksOf(data,dims,calibration,BRICK)} // vr-volume-prep.js (the same function runs in the worker)
// the half-size copy (2×2×2 average; measured texture reads of 512³ as the main per-ray cost; 256³ comfortable and fine to observe, so it is the
// VR default³ stays selectable) is made by prepareVrData in the worker (vr-volume-prep.js halveData)

// processed-segment mask (RGBA, one channel per segment) on the given grid: the WebGPU edit runs mapped with the same gpuRunsForTexture (exclude runs dilated by one on a reduced
// grid, as the WebGPU volume does).: the page only collects what the segments hold (editDescsOf); vr-volume-prep.js buildEditMaskOf makes the bytes (in the worker for the
// VR data: the mapping and the fills were 0.2-0.6 s of main thread; here, synchronously, for the 3D markers' hidden test)
// the page only collects what the segments hold (editDescsOf, now vr-prep-inputs.js over `inp`)
function buildEditMask(dims){const e=editDescsOf(pageInputs);return e?buildEditMaskOf(e.descs,e.sourceDims,dims):{activeMask:0,data:null}}
// rg8-packed u16 texture of the current volume, built with the same plan,
// area reduction and packing as the WebGPU upload, plus per-brick HU min/max
// what the data's geometry decides (the grid, the calibration, the box, the march step): no voxel is read. buildVolumeData and the cache path (the finished data read from the device) share it
// (volumeMeta(inp,maxDim) is in vr-prep-inputs.js)
const spansOf=(n,t)=>{const a=new Uint32Array(t+1);for(let i=0;i<=t;i++)a[i]=Math.min(n,Math.round(i*n/t));for(let i=0;i<t;i++)if(a[i+1]<=a[i])a[i+1]=Math.min(n,a[i]+1);return a}; // the area spans of the in-plane reduction (drawn voxel i = source columns a[i] .. a[i + 1] - 1)
async function buildVolumeData(inp,maxDim,onProgress,{noBricks=false,sliceMs=0,allowPageBody=false,reusePageBricks=false,isCancelled=null}={}){
 const alive=()=>{if(isCancelled?.())throw new Error('VR preparation cancelled')};
 alive();
 const {v,s,plan,dims:[tw,th,td],first,signed,calibration:calib0,halfExt,step}=volumeMeta(inp,maxDim);
 const filtered=!!(v.filterSignature&&typeof v.sliceData==='function');
 const sliceBytes=filtered?async z=>packCtSlice(await v.sliceData(z),first):z=>packedRgSlice(s.slices[z]);
 // when the 3D view's WebGPU texture holds the same data on the
 // same grid (series, filter signature, plan), copy it instead of reading
 // and filtering the DICOM slices again
 const mv=inp===pageInputs?sceneState?.medicalVolume:null;let copied=null; // the page's own 3D texture is the primary's data only (a partner of a sample pair is read from its slices, whatever its series id is)
 if(mv?.texture&&typeof mv.readPackedTexture==='function'&&mv.seriesId===s.id&&mv.dataSignature!=='partial'&&(mv.dataSignature||'')===(v.filterSignature||'')&&mv.textureDims?.join()===plan.dims.join()){
  try{copied=await mv.readPackedTexture((a,b)=>onProgress?.(a,b,'gpu'))}catch(e){console.warn('VR: GPU copy failed, reading slices',e);copied=null}
 }
 alive();let pageData=null,pageBricks=null;
 if(!copied&&allowPageBody&&mv?.kind==='webgl'&&!filtered&&!plan.reduced&&typeof mv.copyRawVolumeForVr==='function'){
  const live=()=>!running&&!ctCacheImmersiveRequests&&sceneState?.medicalVolume===mv&&globalThis.__vrlVolumeReady===true&&inp.volume===v;
  const allocate=()=>pageData||(pageData=new Uint8Array(tw*th*td*2));
  try{
   const page=await mv.copyRawVolumeForVr(v,plan.dims,calib0,allocate,live,(a,b)=>onProgress?.(a,b,'gpu'),reusePageBricks?BRICK:0);
   if(page){copied={data:pageData};if(page.bricks)pageBricks=page}
  }catch(e){console.warn('VR: page CPU copy failed, reading slices',e)}
 }
 // If a page copy became stale, the ordinary source path overwrites the same
 // output allocation. Even the failed attempt cannot retain a second one.
 alive();const data=copied?.data||pageData||new Uint8Array(tw*th*td*2),sliceSize=tw*th*2;
  const spans=spansOf;
 const xs=spans(s.columns,tw),ys=spans(s.rows,th),rowSum=new Float64Array(tw),rowCnt=new Uint32Array(tw);
 const zMap=new Uint32Array(td);for(let z=0;z<td;z++)zMap[z]=td<=1?0:Math.round(z*(s.slices.length-1)/(td-1));
 // inside a running VR session (sliceMs > 0) the loop gives the main thread back after every ~sliceMs of work (a frame callback never waits behind 16 slices); on the page: every 16 slices as before
 let sliceAt=performance.now();
 for(let z=0;z<td&&!copied;z++){
  alive();const packed=await sliceBytes(plan.reduced?zMap[z]:z);alive();const out=data.subarray(z*sliceSize,(z+1)*sliceSize);
  if(plan.reduced)reduceSliceArea(packed,s.columns,xs,ys,tw,th,tw*2,out,rowSum,rowCnt);else out.set(packed.subarray(0,sliceSize));
  if(sliceMs>0?performance.now()-sliceAt>=sliceMs||z===td-1:(z&15)===15||z===td-1){onProgress?.(z+1,td);await(sliceMs>0?yieldMain():new Promise(r=>setTimeout(r,0)));sliceAt=performance.now()}
 }
 alive();const calibration=calib0;
 const {bricks:mm,brickDims}=pageBricks||(noBricks?{bricks:null,brickDims:null}:computeBricks(data,[tw,th,td],calibration));
 return{data,dims:[tw,th,td],bricks:mm,brickDims,halfExt,step,calibration,filtered,source:copied?'gpu':'files'};
}

// the 512 grid of the cross-sections, read from the browser's own cached filtered 3D volume (IndexedDB, gpu-volume-cache.js; the page stored it when it built the volume) instead of reading it back from the
// GPU: the same bytes (rg8-packed u16), read slice by slice with the main thread handed back every ~sliceMs. null (the caller falls back to the read-back / the slices) when the entry is not there, was made for another
// grid / filter, or a slice does not read as expected.
async function readBodyFromCache(meta,{onProgress=null,isCancelled=()=>false,sliceMs=0}={}){
 try{
  const {v,s,plan,dims:[tw,th,td]}=meta,mv=sceneState?.medicalVolume;
  if(!mv||!v.filterSignature||mv.seriesId!==s.id||mv.dataSignature==='partial'||(mv.dataSignature||'')!==(v.filterSignature||'')||mv.textureDims?.join()!==plan.dims.join())return null;
  const cache=await volumeCache();if(!cache)return null;
  const sig=plan.dims.join('x'),planKey=mv.reducedVolume?sig+'-avg':sig,same=x=>JSON.stringify(x??null),fp=same(datasetFingerprint(s));
  const e=(await cache.list()).find(x=>x.complete&&x.info?.kind==='volume'&&x.info.plan===planKey&&same(x.info.dataset)===fp&&(x.info.filter||'')===(v.filterSignature||''));
  if(!e)return null;
  const stride=mv.reducedVolume?Math.ceil(tw*2/256)*256:tw*2;
  if(e.slices!==td||e.bytesPerSlice!==stride*th)return null;
  const data=new Uint8Array(tw*th*td*2);let at=performance.now();
  // Batch only page-side startup cache reads, never while awaiting or inside XR.
  const batch=!running&&!ctCacheImmersiveRequests&&!sliceMs&&typeof cache.readBatch==='function'?3:1;
  for(let z=0;z<td;){
   if(isCancelled())return null;
   const count=Math.min(running||ctCacheImmersiveRequests?1:batch,td-z),slices=count>1?await cache.readBatch(e.key,z,count):[await cache.read(e.key,z)];
   if(slices.length!==count)return null;
   for(const b of slices){
    if(isCancelled()||!b||b.byteLength!==stride*th)return null;
    copyPackedSlice(b instanceof Uint8Array?b:new Uint8Array(b),data,z,tw,th,stride);
    if(performance.now()-at>=(sliceMs>0?sliceMs:12)||z===td-1){onProgress?.(z+1,td);await(sliceMs>0?yieldMain():new Promise(r=>setTimeout(r,0)));at=performance.now()}
    z++;
   }
  }
  return isCancelled()?null:data;
 }catch(err){console.warn('VR: the 512 grid could not be read from the cache',err);return null}
}
// VR settings kept per browser (resolution only applies when a session starts)
const SETTINGS_KEY='vrl-vr-settings-5',OLD_KEYS=['vrl-vr-settings-4','vrl-vr-settings-3']; // v5: slice opacity defaults to 70 %
// 体験会 defaults: the start values of the view settings below are 透明にするCT値 −600 HU, スライス不透明度 60 %, スライスの色つけ 45 %, 操作方法・メニューの板 固定, 断面切り取り 片側 (normal mode and 体験会モード alike).
// A device that stored the earlier start values gets the new ones ONCE (dv: the version of these start values, written with the settings and read from what was STORED, never from DEFAULTS; DEFAULTS_VERSION_KEYS lists what the step puts back; quality / data size / frame rate / the quick ring are never touched).
// Later changes the visitor makes in the menu are kept; only 体験会モード puts them back on every practice-data selection / reset (resetEventViewSettings).
// dv 3: 濃淡の明るさ 180 % and 濃淡のコントラスト 170 % — only these two are put back by that step (DEFAULTS_VERSION_STEPS: the keys each step puts back, for a device stored below it)
// dv 4: レーザーの見た目 帯・太 (laserStyle 2) — only that key is put back, once (the laser was hard to see for first-time visitors); a later choice in the menu is kept
const DEFAULTS_VERSION=4,DEFAULTS_VERSION_KEYS=['sliceAir','sliceTint','sliceOpacity','menuMode','help','cut'],DEFAULTS_VERSION_STEPS=[[2,DEFAULTS_VERSION_KEYS],[3,['ctShadeBright','ctShadeContrast']],[4,['laserStyle']]];
// menuMode 0 follows the head lazily, 1 stays where it is (the default now; help: 0 hidden / 1 follows / 2 fixed, default 2; cut: 0 off / 1 near side / 2 one side, default 2)
const DEFAULTS={cap:1,sliceAir:-600,sliceTint:0.45,menuMode:1,wheel:[...DEFAULT_WHEEL],wheelMig:0,cut:2,sliceOpacity:0.6,data:1,quality:0,vres:0,autoMin:0,foveation:2,rate:0,help:2,refine:1,labelSize:0,labelHide:LABEL_HIDE_DEFAULT,ctShade:1,ctShadeBright:1.8,ctShadeContrast:1.7,laserStyle:2,stickShort:0}; // stickShort: the stick click's short press with no section, 0 = the regions' colours shown / hidden (default), 1 = the labels (a menu preference of the 解析 tab, saved like the others; not in EVENT_VIEW_KEYS). labelHide: 1 = distance labels / lines hidden for real behind the tissue (GPU depth), 0 = faded (CPU probes)
// ctShade: how the slice's segment fill is drawn — 1 = segment colour x CT value (default; also at 0 % / cleared, where only the segments' region is drawn), 0 = the flat segment colour as before; the 3D surface / cap never use it
// ctShadeBright: brightness of that shading, 0.5..2 in steps of 0.1 (default 1.8; it was 1.3, and the first CT shading is 1.0); only used with ctShade 1. Like ctShade it is not in EVENT_VIEW_KEYS (a menu preference, not a view value)
const CT_BRIGHT_MIN=0.5,CT_BRIGHT_MAX=2,CT_BRIGHT_STEP=0.1,ctBrightOf=v=>{v=+v;return Number.isFinite(v)?Math.min(CT_BRIGHT_MAX,Math.max(CT_BRIGHT_MIN,Math.round(v*10)/10)):DEFAULTS.ctShadeBright};
// laserStyle: the controller / hand laser's look, 0 = 線 (the 1 px line of), 1 = 帯・細 (the light-beam ribbon, 2 mm at the hand tapering to 0.6 mm at the tip), 2 = 帯・太 (the ribbon of: 3 mm, constant width; default since the hands-on event: first-time users did not notice the laser);
// a menu preference (表示 tab) saved like the others, not in EVENT_VIEW_KEYS / DEFAULTS_VERSION_KEYS, no URL parameter; applies live (every frame)
const LASER_COLOR=0x00ff99; // laser colour of the LEFT hand, every look (its purple was hard to see; the right hand keeps its orange hand colour); kept apart from the lime surface cursor, mint HU start, REACH_TIP green and the point palette
const LASER_LOOKS=[{line:true},{w:0.001,t:0.3},{w:0.0015,t:1}],laserLookOf=v=>{const n=typeof v==='number'||typeof v==='string'&&v.trim()!==''?Math.round(+v):NaN;return n>=0&&n<=2?n:DEFAULTS.laserStyle};
// ctShadeContrast: contrast of that shading, 0.5..2 in steps of 0.1 (default 1.7; 1 = the shading as it was); only used with ctShade 1, a menu preference like ctShadeBright (not in EVENT_VIEW_KEYS)
const CT_CONTRAST_MIN=0.5,CT_CONTRAST_MAX=2,CT_CONTRAST_STEP=0.1,ctContrastOf=v=>{v=+v;return Number.isFinite(v)?Math.min(CT_CONTRAST_MAX,Math.max(CT_CONTRAST_MIN,Math.round(v*10)/10)):DEFAULTS.ctShadeContrast};
// an older key is migrated once, with the slice opacity reset to the new default
const savedBodyGrid = value => value===0||value==='0' ? 0 : DEFAULTS.data; // only a valid explicit 512 body selection
function loadSettings(){try{const n=localStorage.getItem(SETTINGS_KEY),o=n==null&&OLD_KEYS.map(k=>localStorage.getItem(k)).find(Boolean);const st=JSON.parse(n||o||'{}'),v={...DEFAULTS,...st,...(o?{sliceOpacity:DEFAULTS.sliceOpacity}:{})};v.data=savedBodyGrid(v.data);v.dv=st.dv|0;v.wheel=normalizeWheelItems(v.wheel);const m=migrateWheelSectionFlip(v);v.wheel=m.wheel;v.wheelMig=m.wheelMig;const dm=migrateStartValues(v);if(m.changed||dm)saveSettings(v);return v}catch{return{...DEFAULTS,wheel:[...DEFAULT_WHEEL]}}}
// the one-time step to the start values above (see DEFAULTS_VERSION): true = v was changed (the caller saves it)
function migrateStartValues(v){const d=v.dv|0;if(d>=DEFAULTS_VERSION)return false;for(const[n,ks]of DEFAULTS_VERSION_STEPS)if(d<n)for(const k of ks)v[k]=DEFAULTS[k];v.dv=DEFAULTS_VERSION;return true}
function saveSettings(v){try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(v))}catch{}}
// 体験会モード: what a visitor can change in the full menu's 表示 / 詳細 tabs and that shows in the picture (the section's cut / cap / slice look / air floor, the label size) goes back to its default
// by 最初の状態に戻す and by a new practice dataset (like menuMode / help: the board positions). Quality / data size / frame rate / diagnostics are the device's, not the visitor's: untouched.
const EVENT_VIEW_KEYS=['cut','cap','sliceAir','sliceTint','sliceOpacity','labelSize'];
const resetEventViewSettings=v=>{for(const k of EVENT_VIEW_KEYS)v[k]=DEFAULTS[k];v.menuMode=DEFAULTS.menuMode;v.help=DEFAULTS.help;return v};
// VRES: the ray-marched volume is drawn into an offscreen target this much
// smaller per axis and scaled up where the volume box covers the view.
// fps fell from 30 to 16 when the volume was enlarged, so the cost
// follows the covered pixels.
// 0 = auto.: box only keeps 90 fps, marching
// drops to 15 when the volume fills the view, 100 % is slower than 50 %: the
// cost follows the marched pixels, so auto keeps the frame time by lowering
// the resolution while the volume is large and raising it when small.
// auto may reach 100 % (was 80 %); the controller follows the GPU
// time of the volume pass when the timer extension is offered
const VRES=[0,1,0.7,0.5],STEP=STEP_LEVELS,FOVEATION=[0,0.5,1];
// VR window slider / button step in HU
const WIN_STEP=10,AIR_MIN=-1000,AIR_MAX=500;

// upscales the offscreen volume image; drawn with the volume box so only the
// covered pixels are touched
// the composite stays on the full box (not the content box): its bilinear upscale reaches one low-resolution texel past the
// silhouette, which at a low scale can be more than the content box's margin; a covered pixel costs one fetch there, not a march
const compositeVertex=`
uniform vec3 halfExt;
void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position*halfExt,1.0);}`;
const compositeFragment=`
precision highp float;
uniform sampler2D img;
uniform highp sampler2D depthImg; // the offscreen pass's depth (the volume writes its first-hit depth, vr-depth.js); nearest-sampled and written to the main pass's depth buffer
uniform vec2 invSize; // resolution factor / offscreen target size
// offscreen foveation (fovOn = 1): the centre rect of each eye (rectL / rectR, framebuffer px x0 y0 x1 y1; the right eye from splitX on) comes from img at the
// full volume scale, everything else from img2 rendered at a lower scale (invSize2), blended over band px inside the rect edge. fovOn = 0: img only (as before)
uniform sampler2D img2;
uniform highp sampler2D depthImg2;
uniform vec2 invSize2;
uniform float fovOn;
uniform vec4 rectL;
uniform vec4 rectR;
uniform float splitX;
uniform float band;
// the used corner of each target (its rendered size - half a texel, / the target size): the bilinear upscale never reads the cleared
// texels past it, so the outer edge of the right / top eye border does not bleed towards transparent (the full-size target has no clamp-to-edge there)
uniform vec2 uvMax;
uniform vec2 uvMax2;
out highp vec4 outColor;
void main(){vec2 p=gl_FragCoord.xy,uv=min(p*invSize,uvMax);vec4 c;float d;
 if(fovOn>0.5){vec4 r=p.x<splitX?rectL:rectR;vec2 e=min(p-r.xy,r.zw-p);float wt=clamp(min(e.x,e.y)/band,0.0,1.0);
  if(wt>=1.0){c=texture(img,uv);d=texture(depthImg,uv).r;}
  else{vec2 uv2=min(p*invSize2,uvMax2);vec4 c2=texture(img2,uv2);float d2=texture(depthImg2,uv2).r;
   if(wt<=0.0){c=c2;d=d2;}else{vec4 c1=texture(img,uv);c=mix(c2,c1,wt);d=wt>=0.5?texture(depthImg,uv).r:d2;}}
 }else{c=texture(img,uv);d=texture(depthImg,uv).r;}
 if(c.a<=0.0)discard;gl_FragDepth=d;outColor=c;}`;
// the composite's uniforms (warm-up copy and the session's material)
const compositeUniforms=halfExt=>({img:{value:null},depthImg:{value:null},invSize:{value:new THREE.Vector2(1,1)},halfExt:{value:new THREE.Vector3(...halfExt)},
 img2:{value:null},depthImg2:{value:null},invSize2:{value:new THREE.Vector2(1,1)},fovOn:{value:0},rectL:{value:new THREE.Vector4()},rectR:{value:new THREE.Vector4()},splitX:{value:1e9},band:{value:1},uvMax:{value:new THREE.Vector2(1,1)},uvMax2:{value:new THREE.Vector2(1,1)}});

// background: a dark gradient dome and a floor grid (a few triangles, no
// cost next to the ray marching)
function makeBackground(){
 const g=new THREE.Group();
 const dome=new THREE.Mesh(new THREE.SphereGeometry(30,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,toneMapped:false,
  vertexShader:'varying float h;void main(){h=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader:'varying float h;void main(){vec3 lo=vec3(0.035,0.045,0.05);vec3 hi=vec3(0.10,0.14,0.20);gl_FragColor=vec4(mix(lo,hi,smoothstep(-0.1,0.8,h)),1.0);}'}));
 const grid=new THREE.GridHelper(12,24,0x3a5a70,0x1e2e3a);grid.material.transparent=true;grid.material.opacity=0.55;grid.renderOrder=-1;
 g.add(dome,grid);return g;
}

// Only the interactive Details probe uses this. Its RGBA8 source is the
// currently bound probe target; the XR framebuffer is never read here.
function createDetailsReadback(gl){
 const side=48,bytes=side*side*4;
 let pack=null,sync=null,flushOnPoll=false;
 const cancel=()=>{
  const b=pack,s=sync;pack=sync=null;flushOnPoll=false;
  if((!b&&!s)||gl.isContextLost())return;
  try{if(s)gl.deleteSync(s)}finally{if(b)gl.deleteBuffer(b)}
 };
 // The session renderer owns this context; no PIXEL_PACK_BUFFER stays
 // bound between reads (including the separate synchronous self-check).
 return {
  get pending(){return sync!==null},
  start(){
   if(sync)return false;
   let issued=false;
   try{
    pack=gl.createBuffer();if(!pack)return false;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pack);
    gl.bufferData(gl.PIXEL_PACK_BUFFER,bytes,gl.STREAM_READ);
    gl.readPixels(0,0,side,side,gl.RGBA,gl.UNSIGNED_BYTE,0);
    sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    issued=flushOnPoll=!!sync;
    return issued;
   }finally{
    try{gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null)}finally{if(!issued)cancel()}
   }
  },
  poll(){
   if(!sync)return null;
   let waiting=false,bound=false;
   try{
    const status=gl.clientWaitSync(sync,flushOnPoll?gl.SYNC_FLUSH_COMMANDS_BIT:0,0);
    flushOnPoll=false;
    if(status===gl.TIMEOUT_EXPIRED){waiting=true;return null}
    if(status!==gl.ALREADY_SIGNALED&&status!==gl.CONDITION_SATISFIED)return null;
    const rgba=new Uint8Array(bytes);bound=true;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pack);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,rgba);
    return rgba;
   }finally{
    try{if(bound)gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null)}finally{if(!waiting)cancel()}
   }
  },
  cancel,
 };
}

// Canvas-drawn menu. Beginner-first layout: header (title, follow
// or fixed, close), tabs, one status line, then the tab's widgets. Widgets:
// {type:'button',x,y,w,h,label,on,color,action}, {type:'label',x,y,text},
// {type:'slider',x,y,w,h,value(0..1),text,set(v)}. The trigger presses a
// button or drags a slider while held.: canvas size and width in
// metres are parameters (the left-hand section panel uses a small one).
// res = canvas pixels per layout pixel (the help / ev boards: HELP_RES): the widgets keep their W x H layout, the canvas is drawn res times finer
const MENU_W=MENU_CANVAS.W,MENU_H=MENU_CANVAS.H; // 1024 x 1400 px (was 1180), 0.6 m wide (was 0.5): vr-layout.js
function makeMenu(W=MENU_W,H=MENU_H,widthM=0.5,res=1){
 const canvas=document.createElement('canvas');canvas.width=Math.round(W*res);canvas.height=Math.round(H*res);
 const ctx=canvas.getContext('2d'),tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(widthM,widthM*H/W),new THREE.MeshBasicMaterial({map:tex,transparent:true,toneMapped:false}));
 let widgets=[],hover=-1,draw=()=>[],dirty=true,grabOff=0;
 const render=()=>{
  ctx.setTransform(res,0,0,res,0,0);ctx.clearRect(0,0,W,H);ctx.fillStyle='rgba(14,20,27,.94)';ctx.beginPath();ctx.roundRect(0,0,W,H,30);ctx.fill();
  ctx.textBaseline='middle';
  widgets.forEach((w,i)=>{
   if(w.type==='draw'){ctx.save();try{w.draw(ctx)}catch(e){console.warn('[menu] draw widget',e)}ctx.restore();ctx.textBaseline='middle';return} // a widget that draws itself (the slide pictures and the tutorial's marks / pointers: tutorial-vr.js, tutorial-marks.js)
   if(w.type==='label'){ctx.fillStyle=w.color||'#cfe3f0';ctx.font=(w.bold?'bold ':'')+(w.size||30)+'px system-ui,sans-serif';ctx.textAlign='left';
    // a label may carry its lines (wrapped by the tab with wrapMenuText / menu.measure), drawn lh apart
    if(w.lines){w.lines.forEach((ln,k)=>ctx.fillText(ln,w.x,w.y+k*w.lh));return}
    ctx.fillText(w.text,w.x,w.y,w.maxW);return}
   if(w.type==='hit'){if(i===hover){ctx.fillStyle='rgba(255,255,255,.10)';ctx.beginPath();ctx.roundRect(w.x-6,w.y,w.w+12,w.h,12);ctx.fill()}return} // an invisible hit area (a results row): only a hover tint
   if(w.type==='slider'){
    const dis=!!w.disabled; // a disabled slider (the locked 拡大率) is drawn dim, like a disabled button
    ctx.fillStyle=dis?'#1a2129':'#26313b';ctx.beginPath();ctx.roundRect(w.x,w.y+w.h/2-10,w.w,20,10);ctx.fill();
    if(!dis){ctx.fillStyle='#2d6cdf';ctx.beginPath();ctx.roundRect(w.x,w.y+w.h/2-10,Math.max(20,w.w*w.value),20,10);ctx.fill()}
    const kx=w.x+w.w*w.value;ctx.fillStyle=dis?'#3a4652':i===hover?'#fff':'#dfe8f0';ctx.beginPath();ctx.arc(kx,w.y+w.h/2,26,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=dis?'#6b7885':'#fff';ctx.font='30px system-ui,sans-serif';ctx.textAlign='left';const tx=w.x+w.w+30;ctx.fillText(w.text,tx,w.y+w.h/2,w.textMax||Math.max(10,W-24-tx));return; // a long value text (「×12（実寸比）」) shrinks to the room it has
   }
   ctx.fillStyle=w.disabled?'#1a2129':w.on?(w.color||'#2d6cdf'):(i===hover?'#3a4652':'#26313b');ctx.beginPath();ctx.roundRect(w.x,w.y,w.w,w.h,16);ctx.fill();
   if(w.color&&!w.on&&!w.disabled){ctx.strokeStyle=w.color;ctx.lineWidth=4;ctx.stroke()}
   if(w.outline){ctx.strokeStyle=w.outline;ctx.lineWidth=8;ctx.stroke()}
   if(i===hover&&!w.disabled){ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.stroke()}
   // dark text on a light fill (e.g. the bone colour)
   let fg='#fff';if(w.on&&w.color){const c=new THREE.Color(w.color);if(0.2126*c.r+0.7152*c.g+0.0722*c.b>0.6)fg='#111'}
   if(w.disabled)fg='#6b7885';ctx.fillStyle=fg;ctx.font=(w.size||30)+'px system-ui,sans-serif';ctx.textAlign='center';ctx.fillText(w.label,w.x+w.w/2,w.y+w.h/2+1,Math.max(10,w.w-8)); // a long label shrinks horizontally instead of leaving its button
  });
  ctx.textAlign='left';ctx.textBaseline='alphabetic';tex.needsUpdate=true;dirty=false;
 };
 const at=uv=>({x:uv.x*W,y:(1-uv.y)*H});
 return{mesh,
  refresh(){widgets=draw();dirty=true},
  flush(){if(dirty)render()},
  measure(text,size=30,bold=false){ctx.font=(bold?'bold ':'')+size+'px system-ui,sans-serif';return ctx.measureText(String(text)).width}, // text width in canvas px, for wrapping before the layout
  onDraw(f){draw=f},
  hit(uv){const p=at(uv);return widgets.findIndex(w=>(w.action||w.set)&&!w.disabled&&(w.type==='slider'?sliderHitTest(p,w):p.x>=w.x&&p.x<=w.x+w.w&&p.y>=w.y&&p.y<=w.y+w.h))}, // a slider with knob (the 拡大率) is hit only near its knob (event-mode.js sliderHitTest); the others as before
  widget(i){return widgets[i]},
  setHover(i){if(i!==hover){hover=i;dirty=true}},
  press(i){const w=widgets[i];if(!w?.action)return false;w.action();widgets=draw();dirty=true;return true},
  // a drag of a knob-only slider keeps the offset between the press and the knob's centre (beginDrag returns true: nothing is set at the press itself, so the value cannot jump); the others set the value under the laser as before
  beginDrag(i,uv){const w=widgets[i];grabOff=w?.set&&w.knob>0?sliderGrabOffset(at(uv).x,w):0;return !!w?.set&&w.knob>0},
  drag(i,uv){const w=widgets[i];if(!w?.set)return;w.set(sliderValueAt(at(uv).x,w,grabOff));widgets=draw();dirty=true},
  dispose(){tex.dispose();mesh.geometry.dispose();mesh.material.dispose()}};
}
// small tag on the left controller while the menu is closed (open it by
// pointing at it); a plain textured plane
function makeBadge(text){
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=120;const ctx=canvas.getContext('2d');
 ctx.fillStyle='rgba(45,108,223,.95)';ctx.beginPath();ctx.roundRect(0,0,512,120,28);ctx.fill();ctx.fillStyle='#fff';ctx.font='bold 34px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,62,490);
 const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(0.10,0.024),new THREE.MeshBasicMaterial({map:tex,transparent:true,toneMapped:false}));
 mesh.position.set(0,0.078,0.02);mesh.rotation.x=-0.6;mesh.userData.dispose=()=>{tex.dispose();mesh.geometry.dispose();mesh.material.dispose()};
 return mesh;
}

// brief cue on the controller that pressed the stick click (slice transparent / back): a small translucent tag above that hand, redrawn for each text
function makeToast(){
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=120;const ctx=canvas.getContext('2d');
 const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(0.10,0.024),new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:0.8,toneMapped:false}));
 mesh.position.set(0,0.108,0.02);mesh.rotation.x=-0.6;mesh.visible=false;
 const api={mesh,text:'',until:0,set(text){if(api.text===text)return;api.text=text;ctx.clearRect(0,0,512,120);ctx.fillStyle='rgba(14,20,27,.92)';ctx.beginPath();ctx.roundRect(0,0,512,120,28);ctx.fill();ctx.strokeStyle='#ffd27a';ctx.lineWidth=5;ctx.stroke();ctx.fillStyle='#fff';ctx.font='bold 40px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,62,480);tex.needsUpdate=true},dispose(){tex.dispose();mesh.geometry.dispose();mesh.material.dispose()}};
 return api;
}

// screenshots of the left eye: kept until the page offers them
// for saving after the session (a download from inside the headset view is
// not reliable)
const shots=[];
let lastBench=null;
function showBenchPanel(ja){
 if(!lastBench)return;
 document.getElementById('vr-bench-panel')?.remove();
 const panel=document.createElement('div');panel.id='vr-bench-panel';
 Object.assign(panel.style,{position:'fixed',left:'16px',bottom:'16px',zIndex:'9999',background:'#111a',backdropFilter:'blur(6px)',color:'#fff',padding:'12px',borderRadius:'12px',maxWidth:'min(92vw,640px)',font:'14px system-ui,sans-serif'});
 const text=[lastBench.head,...lastBench.lines,...(lastBench.dedicated?.config?['','JSON: '+JSON.stringify({receipt:lastBench.receipt,...lastBench.dedicated})]:[])].join('\n');
 const pre=document.createElement('pre');pre.style.cssText='margin:0 0 8px;white-space:pre-wrap;font:13px ui-monospace,monospace';pre.textContent=text;panel.append(pre);
 const row=document.createElement('div');row.style.cssText='display:flex;gap:8px';
 const copy=document.createElement('button');copy.type='button';copy.textContent=ja?'コピー':'Copy';copy.onclick=()=>{navigator.clipboard?.writeText(text).catch(()=>{})};
 const close=document.createElement('button');close.type='button';close.textContent=ja?'閉じる':'Close';close.onclick=()=>panel.remove();
 row.append(copy,close);panel.append(row);document.body.append(panel);
}
function showShotsPanel(ja){
 if(!shots.length)return;
 document.getElementById('vr-shots-panel')?.remove();
 const panel=document.createElement('div');panel.id='vr-shots-panel';
 Object.assign(panel.style,{position:'fixed',right:'16px',bottom:'16px',zIndex:'9999',background:'#111a',backdropFilter:'blur(6px)',color:'#fff',padding:'12px',borderRadius:'12px',maxWidth:'min(92vw,560px)',maxHeight:'70vh',overflow:'auto',font:'14px system-ui,sans-serif'});
 const head=document.createElement('div');head.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px';
 head.innerHTML='<strong></strong><button type="button"></button>';head.querySelector('strong').textContent=(ja?'VRのスクリーンショット ':'VR screenshots ')+shots.length;
 const close=head.querySelector('button');close.textContent=ja?'閉じる':'Close';close.onclick=()=>panel.remove();panel.append(head);
 const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px';
 for(const s of shots){const a=document.createElement('a');a.href=s.url;a.download=s.name;a.title=s.name;a.style.cssText='color:#9cf;text-decoration:none';
  const img=document.createElement('img');img.src=s.url;img.style.cssText='width:100%;border-radius:8px;display:block;background:#000';
  const cap=document.createElement('div');cap.textContent=(ja?'保存 ':'Save ')+s.name.slice(-10,-4);a.append(img,cap);grid.append(a)}
 panel.append(grid);document.body.append(panel);
}

// the part-cut log (vr-part-log.js): recorded from the start of the session on its own, offered after it as 保存 / 閉じる only (the text is not shown; the file is made when 保存 is pressed)
const previewSource=/^vr-view-compare-([0-9]{4})\.js$/.exec(new URL(import.meta.url).pathname.split('/').pop())?.[1]||APP_BUILD;
const previewLogBuild=previewSource===APP_BUILD?APP_BUILD:APP_BUILD+'-pr60-'+previewSource;
function createZoomNoiseTrace(t0,mode){
 const span=30000,ring=new Array(4096);
 const fields=['kind','ms','mag','eyes','insideMask','nearLeftMm','nearRightMm','coverPx','effective','peripheryFactor','offscreen','nominalHz','stepLocal','planes','auto'];
 const xt=['xrN','xrP50ms','xrP95ms','xrMaxMs','xrOver20ms','xrOver28ms','xrGaps500ms','xrRateChanges','xrOver1p5Periods'];
 let cursor=0,total=0,last=-Infinity,mask0=-1,hz0=null,scale0=0,per0=0,mode0=-1,eye0=0,step0=0,planes0=-1,auto0=null,exitAt=null,finished=false;
 const push=o=>{ring[cursor]=o;cursor=(cursor+1)%ring.length;total++};
 const round=(x,m=1000)=>Math.round(x*m)/m;
 const nearBox=e=>Number.isFinite(e?.depthCenter)&&Number.isFinite(e?.depthFar)?round((2*e.depthCenter-e.depthFar)*1000):null;
 return {
  frame(now,mag,ne,eye,rs,hz,step,n,auto){
   if(finished)return;
   const a=eye[0],b=ne>1?eye[1]:null,mask=(a?.inside?1:0)|(b?.inside?2:0),low=rs.low?1:0;
   if(now-last<250&&mask===mask0&&hz===hz0&&rs.eff===scale0&&rs.per===per0&&mode0===low&&eye0===ne&&step===step0&&planes0===n&&auto0===auto)return;
   last=now;mask0=mask;hz0=hz;scale0=rs.eff;per0=rs.per;mode0=low;eye0=ne;step0=step;planes0=n;auto0=auto;
   push(['draw',round(now-t0),mag>0?mag:null,ne,mask,nearBox(a),nearBox(b),Math.round(rs.cover),rs.eff,rs.per,!!low,hz,step,n,auto]);
  },
  window(now,age,summary,sums,counts){
   if(finished)return;
   const keys=new Map(summary.split(' ').map(p=>p.split('=')));
   const num=k=>{const x=keys.get(k);return x===undefined||x==='-'||!Number.isFinite(Number(x))?null:Number(x)};
   push(['window',round(now-t0),round(age),...['vol','main','js'].map(k=>counts[k]?round(sums[k]/counts[k]):null),...['vol','main','js'].map(k=>counts[k]),...xt.map(num)]);
  },
  userExit(now){exitAt=now},
  finish(now,fault){
   if(finished)return null;finished=true;
   const endMs=round(now-t0),lastDrawMs=Number.isFinite(last)?round(last-t0):null,rows=[];
   const fromMs=Math.min(endMs,lastDrawMs??endMs)-span;
   for(let i=0,n=Math.min(total,ring.length);i<n;i++){const o=ring[(cursor-n+i+ring.length)%ring.length];if(o[1]>=fromMs)rows.push(o)}
   if(!rows.some(r=>r[0]==='draw'))return null;
   const nearEnd=exitAt!==null&&now-exitAt>=0&&now-exitAt<=5000;
   return {schema:'vrl-zoom-noise-1',source:previewSource,appBuild:APP_BUILD,mode,end:{ms:endMs,marker:'exit-proxy-not-noise-onset',reason:fault|| (nearEnd?'app-exit-requested':'session-ended'),appExitRequestMs:nearEnd?round(exitAt-t0):null},spanMs:span,lastDrawMs,capacity:ring.length,overwritten:Math.max(0,total-ring.length),
    notes:{timestamp:'relative to XR start; milliseconds',insideMask:'bit0 left/first, bit1 right/second; 2 cm entry / 3 cm exit, primary contents only',near:'estimated nearest depth of primary projected box from existing center/far values; not tissue or actual XR near plane',coverPx:'eye-based bounding estimate, not rendered-pixel count',timing:'existing 1 s app window; pass means for results that arrived, not per-frame / compositor data; long callback intervals do not count compositor drops',quality:'peripheryFactor is relative to effective scale'},
    drawFields:fields,windowFields:['kind','ms','windowMs','gpuVolumeMeanMs','gpuMainMeanMs','jsMeanMs','gpuVolumeSamples','gpuMainSamples','jsSamples',...xt],rows};
  }
 };
}
let lastPartLog=null;
function showPartLogPanel(ja,zoomResult=null){
 if(!lastPartLog?.hasRows()&&!zoomResult)return;
 const log=lastPartLog;document.getElementById('vr-part-log-panel')?.remove();
 const panel=document.createElement('div');panel.id='vr-part-log-panel';
 Object.assign(panel.style,{position:'fixed',right:'16px',top:'16px',zIndex:'9999',background:'#111a',backdropFilter:'blur(6px)',color:'#fff',padding:'12px',borderRadius:'12px',font:'14px system-ui,sans-serif',display:'flex',gap:'8px',alignItems:'center'});
 const label=document.createElement('strong');label.textContent=ja?'ログ':'Log';label.style.marginRight='4px';
 const save=document.createElement('button');save.type='button';save.textContent=ja?'保存':'Save';
 save.onclick=()=>{try{const url=URL.createObjectURL(new Blob([log.text()],{type:'text/plain'})),a=document.createElement('a');a.href=url;a.download=partLogFileName(previewLogBuild,new Date());document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}catch(e){console.warn(e)}};
 const close=document.createElement('button');close.type='button';close.textContent=ja?'閉じる':'Close';close.onclick=()=>panel.remove();
 panel.append(label);if(log?.hasRows())panel.append(save);
 if(zoomResult){
  const z=document.createElement('button');z.type='button';z.textContent=ja?'ノイズ直前ログを保存':'Save before-noise log';
  z.onclick=()=>{try{const url=URL.createObjectURL(new Blob([JSON.stringify(zoomResult,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='vrl-noise-'+previewSource+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}catch(e){console.warn(e)}};
  panel.append(z);
 }
 panel.append(close);document.body.append(panel);
}

// ---- preparation before the session ----
// Everything the VR view needs from the CPU side is built here, before the
// session starts, and kept for the same data / filter / segments / edits,
// so entering again (or switching VR <-> AR) skips it. requestSession must
// follow a click, so a fresh preparation ends with a start button.
const editIds=new WeakMap();let editIdNext=1;
const idOf=o=>{if(!o)return 0;let i=editIds.get(o);if(!i){i=editIdNext++;editIds.set(o,i)}return i};
export function vrDataKey(){
 const v=gpuVolumeTarget();if(!v?.series)return '';
 const segs=SEGMENT_PRESET_ORDER.map(k=>{const g=segmentState[k]||{},st=segmentEditState[k]||{};
  return [g.active?1:0,segAvail(g)?1:0,g.min,g.max,g.opening,g.closing,g.holeFill?1:0,g.minComponent,g.surfaceMm,g.thicknessMm,st.revision|0,segmentHasProcessedMask(k)?idOf(st.baseRuns):0,idOf(st.keepRuns),idOf(st.excludeRuns),segmentSourceSignature(k)].join(',')});
 // the shown analysis results (colour, voxels) are part of the prepared data
 const regions=shownRegions().map(r=>r.id+':'+r.color+':'+r.voxels).join(',');
 const kids=shownChildren().map(c=>c.key+':'+c.parentKey+':'+c.hash).join(','); // the child segments' masks (never their colour, range or shown flag: those are read at run time)
 return [v.series.id,v.filterSignature||'',gpuSegmentOrder().join('>'),...segs,regions,...(kids?[kids]:[])].join('|'); // the slot assignment too (it follows from the enabled flags, kept explicit)
}
// analysis results for VR: the visible regions; colour index per voxel on the given grid (0 none,
// 1..14 = the distinct colours in list order, at most 14; a later region wins where two overlap), mapped with
// the same gpuRunsForTexture as the edit mask; the list (colour, segments, mm³) is shown read-only in the menu
// the prepared set ignores the region's shown flag (region.visible): a region hidden on the page stays in the index and is hidden at run time (the region look-up table / labels / laser, refreshRegionLut), so showing or hiding one in VR is
// a uniform and never a new preparation, and the prepared data does not depend on the flag
const shownRegions=()=>shownRegionsOf(pageInputs); // = analysisRegionShown, with a segment the page keeps hidden counting as available in event mode (segAvail); the rule: vr-prep-inputs.js
// the page collects the shown results (colour, the GPU slots of their segments, runs, volume, label id); vr-volume-prep.js buildRegionIndexOf makes the index (colour index
// per voxel, 1..14 = the distinct colours in list order, at most 14; ids = list position + 1 per voxel, the label of the result the laser points at, up to 255 results) in the worker
// the child segments of the tree that VR prepares: the ones with a mask whose parent segment is available (a child's shown flag is NOT part of it: hiding one is a look-up table row, never a preparation)
const shownChildren=()=>shownChildrenOf(pageInputs); // the render hand-off of segments.js (childRenderEntries: key, runs, color, shown, shadeRange, parentKey, parentSlot, hash, voxels): the only source VR reads for child segments
// the child segments' masks for the worker's child index (buildChildIndexOf): key, the parent's GPU slot bit, the mask. Colour / range / shown flag are NOT here (read at run time: no preparation on a toggle).
let ctCacheRecovery=null,ctCacheImmersiveRequests=0,pageChildPrefixRecovery=null;
function stopCtCacheRecovery(){ctCacheRecovery?.cancel?.();ctCacheRecovery=null;pageChildPrefixRecovery?.cancel();pageChildPrefixRecovery=null}
function startPageChildPrefixRecovery(P,gen){
 if(!P?.child||P.child.prefix||pageChildPrefixRecovery?.child===P.child||running||ctCacheImmersiveRequests)return;
 pageChildPrefixRecovery?.cancel();
 pageChildPrefixRecovery=recoverChildPrefixIdle(P.child,{
  queueIdle:globalThis.requestIdleCallback?.bind(globalThis),cancelIdle:globalThis.cancelIdleCallback?.bind(globalThis),
  alive:()=>gen===prepareGen&&prepared===P&&!running&&!ctCacheImmersiveRequests,
  mayRun:()=>true,done:()=>{pageChildPrefixRecovery=null}
 });
}
let prepared=null,preparing=null,prepareGen=0,activePrep=null; // activePrep: the worker of the preparation in flight (abortVrPrepare ends it) // prepareGen: bumped by releaseVrPrepared, so a preparation that was running meanwhile is not stored
// volume + brick textures for one grid (full 512 or the 256 copy)
const makeVolumeTextures=d=>{
 const v=new THREE.Data3DTexture(d.data,...d.dims);v.format=THREE.RGFormat;v.type=THREE.UnsignedByteType;
 v.minFilter=v.magFilter=THREE.LinearFilter;v.unpackAlignment=1;v.needsUpdate=true;
 const b=new THREE.Data3DTexture(d.bricks,...d.brickDims);b.format=THREE.RGBAFormat;b.type=THREE.FloatType;
 b.minFilter=b.magFilter=THREE.NearestFilter;b.unpackAlignment=1;b.needsUpdate=true;
 return{v,b,dims:d.dims,brickDims:d.brickDims,src:d.data,cls:null,dist:null,combo:null,cls4:null,comboMask:-1};
};
const makeRegionTexture=P=>{const g=P.region;if(!g?.data||!g.rg)return null;const t=new THREE.Data3DTexture(g.rg,...g.dims); // the GPU reads the per-result index (ids), not the per-colour one (data, kept for the histogram pass); an earlier change: RG8 (g.rg: R = ids, G = the hide index; the one array kept)
 t.format=THREE.RGFormat;t.type=THREE.UnsignedByteType;t.minFilter=t.magFilter=THREE.NearestFilter;t.unpackAlignment=1;t.needsUpdate=true;return t};
const makeChildTexture=P=>{const g=P.child;if(!g?.rg)return null;const t=new THREE.Data3DTexture(g.rg,...g.dims); // the child segments' own index (0 none, 1..N = child j + 1), nearest, the same grid as the results' index; an earlier change: RG8, G = the hide index
 t.format=THREE.RGFormat;t.type=THREE.UnsignedByteType;t.minFilter=t.magFilter=THREE.NearestFilter;t.unpackAlignment=1;t.needsUpdate=true;return t};
// A session always starts with smooth edit sampling (editDiag = 0). Mark
// the texture before initTexture so its bytes enter the existing warm-up fence,
// and refreshEdits does not flag the same initial sampler state a second time.
const makeEditTexture=P=>{if(!P.edit.data)return null;const e=new THREE.Data3DTexture(P.edit.data,...P.edit.dims);
 e.format=THREE.RGBAFormat;e.type=THREE.UnsignedByteType;e.minFilter=e.magFilter=THREE.LinearFilter;e.unpackAlignment=1;e.needsUpdate=true;e.userData.up=true;return e};
const makeComboTexture=(data,dims)=>{const x=new THREE.Data3DTexture(data,...dims);x.format=THREE.RGBAFormat;x.type=THREE.UnsignedByteType;x.minFilter=x.magFilter=THREE.LinearFilter;x.unpackAlignment=1;x.needsUpdate=true;return x};
// the fourth stored segment's classification bytes (R8, trilinear like the combined texture)
// The prepared fourth class is immutable: visibility rebuilds only rewrite
// alpha of the separate RGBA texture. A GPU context may be new while its
// same-grid, post-thin classification bytes are already held by P.
const reopenCls4Bytes=(P,dims)=>{
 const g=(P.half||P.vd).dims,c=P.cls,n=dims[0]*dims[1]*dims[2],a=P.cls4;
 return c.C===4&&c.data.length===n*4&&dims[0]===g[0]&&dims[1]===g[1]&&dims[2]===g[2]&&a instanceof Uint8Array&&a.length===n?a:fourthChannelBytes(c);
};
const makeCls4Texture=(data,dims)=>{const x=new THREE.Data3DTexture(data,...dims);x.format=THREE.RedFormat;x.type=THREE.UnsignedByteType;x.minFilter=x.magFilter=THREE.LinearFilter;x.unpackAlignment=1;x.needsUpdate=true;return x};
// the creep-skip bits (vr-skip-occupancy.js) as an RG32UI texture, one texel per block of 4^3 cells, nearest; the dummy keeps an integer texture bound while the skip is off
const makeSkipTexture=(bits,grid)=>{const x=new THREE.Data3DTexture(bits,grid[0],grid[1],grid[2]);x.format=THREE.RGIntegerFormat;x.type=THREE.UnsignedIntType;x.internalFormat='RG32UI';x.minFilter=x.magFilter=THREE.NearestFilter;x.generateMipmaps=false;x.unpackAlignment=1;x.needsUpdate=true;return x};
// the 256 x 3 child look-up table (RGBA32F, nearest): the dummy bound while no child exists, and the session's own (childLut)
const makeChildLutTexture=()=>{const t=new THREE.DataTexture(new Float32Array(256*12),256,3,THREE.RGBAFormat,THREE.FloatType); // 256 x 3: row 0 colour + slot bits, row 1 range / flat / hidden, row 2 material (ambient, spec, shininess) + opacity
 t.minFilter=t.magFilter=THREE.NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;return t};
let dummyLutTex=null;const dummyLut=()=>dummyLutTex||(dummyLutTex=makeChildLutTexture());
let skipDummyTex=null;const skipDummy=()=>skipDummyTex||(skipDummyTex=makeSkipTexture(new Uint32Array(2),[1,1,1]));
// shown-segment mask for the combined texture's alpha (segMode 2 = hidden)
const vrSegShown=key=>segAvail(segmentState[key])&&segMode[key]!==2; // a segment that is drawn in VR (the same rule as shownMask / the shader's segA enabled flag)
const shownMask=()=>shownMaskOf(pageInputs);
// shader variants (preprocessor guards in fragmentShader) sharing one uniforms object:
// combined = without the general loop (used when the combined field is in use), noEvents = also without the slice / cut-face loop (no section)
// the same three with VRL_CLS4 (four stored segments: the fourth from its own texture), compiled only when four are stored
// every variant is compiled with VRL_MEDIUMP (fp16 for Quest 3, see the fragment shader; read once at load, ON by default)
// fp16 is the DEFAULT now. ?vrprec=highp (or Settings > デバッグ: 'vrHighp') goes back to 32 bit; ?vrprec=mediump still accepted and wins over the switch
const vrPrecParam=typeof location!=='undefined'?(/[?&]vrprec=(mediump|highp)(&|$)/.exec(location.search)||[])[1]:undefined;
// 設定 > デバッグ 'vrNoSkip' starts the session with the creep skip off (A/B on the device; the 詳細 menu switches it live; no URL form: the public gate rejects unknown URL keys)
const VR_MEDIUMP=vrPrecParam==='mediump'||(vrPrecParam!=='highp'&&!effectiveFlag('vrHighp',false));
const volumeDefines=(region,children)=>({...(VR_MEDIUMP?{VRL_MEDIUMP:''}:{}),...(region?{VRL_REGIONS:''}:{}),...(children?{VRL_CHILDREN:''}:{})}); // VRL_CHILDREN = child segments (own index texture childTex and look-up table childLut)
// the program set of a prepared data: '-' (no results, no child segments), 'R' (results: VRL_REGIONS), 'C' (child segments: VRL_CHILDREN), 'RC' (both). Results and child segments are separate (own index texture and look-up table each).
// A session without child segments never compiles or draws the child code (the sets are exactly the old '-' and 'R').
const setKeyOf=Pn=>(Pn.region?.data?'R':'')+(Pn.child?.list?.length?'C':'')||'-',definesOfKey=k=>volumeDefines(k.includes('R'),k.includes('C'));
const VARIANT_DEFS={full:{},combined:{VRL_NO_GENERAL:'',VRL_OPAQUE:''},noEvents:{VRL_NO_GENERAL:'',VRL_NO_EVENTS:'',VRL_OPAQUE:''}};
const materialVariants=base=>{const mk=defs=>{const m=base.clone();m.uniforms=base.uniforms;m.defines={...base.defines,...defs};return m};const v={full:base};for(const [k,d] of Object.entries(VARIANT_DEFS)){if(k!=='full')v[k]=mk(d);v[k+'4']=mk({...d,VRL_CLS4:''})}return v};
const VARIANT_KEYS=['full','combined','noEvents'],VARIANT_KEYS4=VARIANT_KEYS.map(k=>k+'4');
const rayMaterialOf=m=>{const r=m.clone();r.uniforms=m.uniforms;r.defines={...m.defines};r.blending=THREE.NoBlending;r.transparent=false;return r};
const rayVariantsOf=vars=>Object.fromEntries(Object.entries(vars).map(([k,m])=>[k,rayMaterialOf(m)]));
// n736: the VRL_PART copy of a program set (the programs of the parts cut out of the body and of the body drawn beside them). ONE maker for the page (prepareVrGpu) and the session (partEnsure / partMaterials): the defines are
// the same object (same keys in the same order, a three.js program key reads them in that order) and the shaders the same strings, so the session finds the page's programs in three.js' cache and links nothing at the first cut-out
const partBaseOf=(k,u)=>makeVolumeBase({...definesOfKey(k),VRL_PART:''},u);
export const partMaterialsOf=(k,u)=>{const vars=materialVariants(partBaseOf(k,u));return{vars,rays:rayVariantsOf(vars)}};
// the variants a first cut-out can ask partEnsure for: the part's own (full / noEvents), the full one, the body's (full / noEvents / combined), and the same four-segment ones (cls4On follows the combined texture, so both forms are possible there)
const partPreKeys=four=>four?[...VARIANT_KEYS,...VARIANT_KEYS4]:VARIANT_KEYS;
const PART_CUT_STAGES=['prep','calc','finish']; // n736: the stages of the cut-out board (PART_TEXT cutPrep / cutCalc / cutFinish)
const volumeUniforms=(vd,full,settings)=>({vol:{value:full.v},bricks:{value:full.b},halfExt:{value:new THREE.Vector3(...vd.halfExt)},boxC:{value:new THREE.Vector3()},boxH:{value:new THREE.Vector3()},segBoxC:{value:new THREE.Vector3()},segBoxH:{value:new THREE.Vector3()},boxEntry:{value:0},texDims:{value:new THREE.Vector3(...vd.dims)},brickDims:{value:new THREE.Vector3(...vd.brickDims)},
 prefixChildLo:{value:new THREE.Vector4()},prefixChildHi:{value:new THREE.Vector3()},
 stepSize:{value:vd.step},diag:{value:0},calib:{value:new THREE.Vector3(...vd.calibration)},segA:{value:[0,1,2,3].map(()=>new THREE.Vector4())},segC:{value:[0,1,2,3].map(()=>new THREE.Vector4())},ctShade:{value:1},ctShadeBright:{value:1.8},ctShadeContrast:{value:1.7},ctShadeRange:{value:[0,1,2,3].map(()=>new THREE.Vector2(0,1))},sliceSegOnly:{value:0},segM:{value:[0,1,2,3].map(()=>new THREE.Vector4(...materialVec('standard')))},
 cutPlanes:{value:Array.from({length:MAX_SECTION_PLANES},()=>new THREE.Vector4(0,0,1,0))},planeCount:{value:0},planeCut:{value:0},capOn:{value:1},sliceTint:{value:0.45},sliceOpacity:{value:0},sliceWindow:{value:new THREE.Vector2(0,1)},sliceAir:{value:-600},regionTex:{value:null},regionLut:{value:null},regionAnyHidden:{value:1},childAnyHidden:{value:0},childTex:{value:null},childLut:{value:null},sliceVol:{value:full.v},refine:{value:settings.refine|0},useCls:{value:0},clsTex:{value:null},cls4Tex:{value:null},useSkip:{value:0},skipTex:{value:skipDummy()},clsChan:{value:new THREE.Vector4(-1,-1,-1,-1)},editMask:{value:0},editMaskOnly:{value:0},editTex:{value:null},useDist:{value:0},distInCls:{value:0},hideVMode:{value:0},distTex:{value:null},voxelMin:{value:1},voxelSize:{value:new THREE.Vector3(1,1,1)},
 bakeCut:{value:0},bakeField:{value:null},bakeFieldScale:{value:new THREE.Vector3(1,1,1)},bakeFieldOff:{value:new THREE.Vector3()},bakeFieldA:{value:[0,1,2,3].map(()=>new THREE.Vector4())},bakeFieldB:{value:[0,1,2,3].map(()=>new THREE.Vector4())},limOn:{value:0},limTex:{value:null}}); // n740: the baked cut's light (the fragment shader's bakeGrad; set by bakeSet, 0 / null otherwise)
// ---- GPU preparation before the session ----
// The renderer (an XR-compatible context), the textures of the grid in use, the
// combined classification + field texture for the shown segments, the edit mask
// and every shader variant are created, uploaded and compiled on the flat page,
// then the GPU is waited for; the session reuses the renderer, so nothing is
// compiled or uploaded on the first frames in the headset.
const segMode={};
// 体験会モード: a segment the practice data's project file keeps in the list but not shown (active, not enabled: e.g. 脂肪 / 肺 at the start) is still PREPARED for VR (classification, processing
// masks, analysis results) and listed in the かんたん menu, so that showing it in VR works at once and needs no new preparation. Outside event mode only shown segments count, as before.
// The session starts with what the page shows (initialVrModes: not enabled -> 非表示); segMode (VR-local) switches it from there.
const segAvail=g=>!!g?.active&&(!!g.enabled||eventModeOn());
const vrSegments=()=>eventModeOn()?Object.fromEntries(SEGMENT_PRESET_ORDER.map(k=>[k,{...segmentState[k],enabled:!!segmentState[k]?.active}])):segmentState;
const initialVrModes=()=>{if(!eventModeOn())return;for(const k of Object.keys(segMode))delete segMode[k];for(const k of SEGMENT_PRESET_ORDER){const g=segmentState[k];if(g?.active&&!g.enabled)segMode[k]=2}};
// the page's own preparation input (see vr-prep-inputs.js): getters over the globals, read when asked (not a snapshot), no allocation per call
const pageInputs={get volume(){return gpuVolumeTarget()},get order(){return gpuSegmentOrder()},get segments(){return segmentState},get eventMode(){return eventModeOn()},get segMode(){return segMode},get vrSegments(){return vrSegments()},
 get editDescs(){return gpuVolumeEditDescriptors(undefined,segAvail)},get children(){return childRenderEntries()},get regions(){return analysisRegions},initModes:initialVrModes};
// the processing masks of the hidden segments (thin-region suppression, ...) are computed by the page on demand: have them before the VR data is keyed and built
async function ensureHiddenSegmentRuns(){
 if(!eventModeOn())return;
 for(const k of SEGMENT_PRESET_ORDER){const g=segmentState[k];if(g?.active&&!g.enabled&&segmentHasProcessedMask(k)){try{await ensureSegmentBaseRuns(k,undefined,null,true)}catch(e){console.warn('Processing mask of a hidden segment for VR failed:',e)}}}
}
// the volume shader's base material for a set of defines (shared by prepareVrGpu and the session: the session's materials share the compiled programs by their cache key)
const makeVolumeBase=(defs,uni,fs=fragmentShader)=>{const material=new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,vertexShader,fragmentShader:fs,side:THREE.BackSide,toneMapped:false,uniforms:uni,defines:defs});
 material.transparent=false;material.depthWrite=true;material.blending=THREE.CustomBlending;material.blendSrc=THREE.OneFactor;material.blendDst=THREE.OneMinusSrcAlphaFactor;return material};
// VRL_CLSBOX (a detached part's own baked texture, vr-view.js pbStart): the texture holds only the part's box (+ one zero voxel on each face that has volume beyond it), not the combined grid. Every read of clsTex / cls4Tex
// (texture(clsTex / cls4Tex, clamp(tc, 0, 0.999999)), the sites of the fragment shader) takes the clamped combined-grid coordinate through clsBox: tc * clsBoxScale + clsBoxOff = (tc * N - org) / M per axis (N = the combined grid,
// org = the texture's first voxel on it, M = its size), the same texel centres and the same trilinear weights; outside the box the clamp to the edge reads the zero face (the combined-grid texture is zero there: nothing else is
// uploaded into a part's texture) or, on a face of the volume, the same edge voxel the combined grid clamps to. Only this copy of the text has the define: the body's programs and every other text are as they were.
// null: a site that is not of that form (the text changed): the part keeps the combined-grid texture (as before)
let clsBoxFs;
const CLS_BOX_DECL='uniform sampler3D cls4Tex;\n#ifdef VRL_CLSBOX\nuniform vec3 clsBoxScale;uniform vec3 clsBoxOff;\nvec3 clsBox(vec3 tc){return tc*clsBoxScale+clsBoxOff;}\n#endif\n';
const clsBoxFragment=()=>{
 if(clsBoxFs!==undefined)return clsBoxFs;
 const sites=(fragmentShader.match(/texture\(cls4?Tex,/g)||[]).length;let n=0;
 const t=fragmentShader.replace(/texture\((cls4?Tex),clamp\(([^;]*?),vec3\(0\.0\),vec3\(0\.999999\)\)\)/g,(m,x,a)=>{n++;return 'texture('+x+',clsBox(clamp('+a+',vec3(0.0),vec3(0.999999))))'});
 const one=fragmentShader.split('uniform sampler3D cls4Tex;\n').length===2;
 clsBoxFs=n===sites&&n>0&&one?t.replace('uniform sampler3D cls4Tex;\n',CLS_BOX_DECL):null;if(!clsBoxFs)console.warn('[VR] VRL_CLSBOX: the classification reads are not of the expected form ('+n+' of '+sites+'): the parts keep the combined-grid texture');
 return clsBoxFs;
};
// can the browser link shader programs off the main thread (KHR_parallel_shader_compile)? three.js' compileAsync then waits without blocking; without it every link blocks the caller
const parallelCompile=r=>{try{return !!r.extensions.has('KHR_parallel_shader_compile')}catch{return false}};
// every program set a data switch inside the session could ask for (with / without analysis results, the four-segment variants) is compiled on the page, before the session, when compiling would
// block the main thread (no parallel compile); with a parallel compile the session compiles a new set itself, when a switch needs it. settings.precompileSets === false: never (tests)
const shouldPrecompileSets=(r,settings)=>settings?.precompileSets!==false&&!parallelCompile(r);
// n731 perf: the VRL_NOHIDE copy of a program set (the programs drawn while nothing is hidden, see the fragment shader). ONE maker for the page (prepareVrGpu) and the session
// (hideFreeCompile), so that the defines are the same object shape and three.js finds the page's programs by their cache key. NH_KEYS: every variant of the set ('full' too: no combined field, diag, the flicker guard): a device without a parallel compile
// links 3 more programs before the session (6 with four segments), and a set a data switch brings is compiled with its hide-free copy in compileSet, before it is shown (no state without it)
const hideFreeBase=(k,u)=>makeVolumeBase({...definesOfKey(k),VRL_NOHIDE:''},u),NH_KEYS=['full','combined','noEvents'],NH_KEYS4=NH_KEYS.map(k=>k+'4');
const segCutProgramKey=(set,nh,limit,shared)=>set+(nh?'N':'')+(limit||'')+(shared?'S':'');
const segCutMaterials=(set,nh,limit,u,plane,shared,part=false,exact=false)=>{
 const uniforms=limit?{...u,segPlane:plane}:u;
 const vars=materialVariants(makeVolumeBase({...definesOfKey(set),...(nh?{VRL_NOHIDE:''}:{}),...(part?{VRL_PART:''}:{}),...(exact?{VRL_FIXED_CUT_QUEUE:''}:{}),VRL_SEGCUT:'',...(limit?{VRL_SEGCUT_LIMIT:limit}:{}),...(shared?{VRL_SHARED_INTERVAL:''}:{})},uniforms));
 return {vars,rays:rayVariantsOf(vars)};
};
// Layer textures expire outside the XR animation callback. A compile
// continuation may still see the target from the manager's last callback.
function restoreCompileTarget(renderer, target, face, mip){
 if(target?.isXRRenderTarget){
  const xr=renderer.xr, frame=xr.getFrame();
  let outsideManager=!frame;
  if(frame&&frame.session===xr.getSession()){
   // VRL uses the manager's own reference space, never a custom one.
   const space=xr.getReferenceSpace();
   if(space)try{frame.getViewerPose(space)}catch(e){outsideManager=e?.name==='InvalidStateError'}
  }
  if(outsideManager){renderer.setRenderTarget(null);return}
 }
 renderer.setRenderTarget(target,face,mip);
}
// compiles the direct materials, the
// offscreen (ray) copies and any extra material, asynchronously (the link runs off the main thread where the browser can); returns the materials (keep them alive: they own the programs)
async function compileVariantPrograms(renderer,direct,rays,extra=[],alive=()=>true,programsStarted=null){
 const keys=direct,mats=[...direct,...rays,...extra];
 const sc=new THREE.Scene(),geo=new THREE.BoxGeometry(2,2,2),cam=new THREE.PerspectiveCamera();
 for(const m of mats){const mesh=new THREE.Mesh(geo,m);mesh.frustumCulled=false;sc.add(mesh)}
 const directReady=renderer.compileAsync(sc,cam);
 programsStarted?.(direct);
 await directReady;
 if(!alive()){geo.dispose();return mats} // the session ended meanwhile (its renderer is being / was disposed): nothing more to compile
 // the offscreen passes (lowTarget / periTarget, the 詳細 probe, the screenshot) draw into a render target, whose output colour space is
 // part of three.js' program key: the ray variants are compiled for it too, so the first f < 1 frame (or the first use of a variant there) compiles nothing
 {const rt=new THREE.WebGLRenderTarget(4,4),sr=new THREE.Scene(),prevT=renderer.getRenderTarget(),prevFace=renderer.getActiveCubeFace(),prevMip=renderer.getActiveMipmapLevel();for(const m of mats.slice(keys.length,2*keys.length)){const x=new THREE.Mesh(geo,m);x.frustumCulled=false;sr.add(x)}
  try{
   // r186 selects the target and starts compilation synchronously. Waiting
   // only polls program readiness; don't leave its framebuffer set meanwhile.
   let ready;
   try{renderer.setRenderTarget(rt);ready=renderer.compileAsync(sr,cam);programsStarted?.(rays)}
   finally{restoreCompileTarget(renderer,prevT,prevFace,prevMip)}
   await ready;
  }finally{rt.dispose()}}
 geo.dispose();
 return mats;
}
// Dedicated cut uploads must be governed by recent delivered frames, not
// averages that can hide stalls. This tracker is local to one XR session.
function createSectionCadence(){
 const samples=new Float64Array(8);
 let last=NaN,at=0,count=0,ageLimit=-1;
 function reset(){last=NaN;at=0;count=0;ageLimit=-1}
 return {
  reset,
  observe(now,valid){
   if(!valid||!Number.isFinite(now)){reset();return}
   const dt=now-last;
   last=now;ageLimit=-1;
   // Keep this callback only as a fresh reference, never as a qualifying interval.
   if(!(dt>0&&dt<=42)){at=0;count=0;return}
   samples[at]=dt;at=(at+1)&7;if(count<samples.length)count++;
  },
  nearRate(hz){
   if(!Number.isFinite(hz)||hz<=0||count!==samples.length)return false;
   const period=1000/hz;
   for(const dt of samples)if(dt<period*0.73||dt>period*1.18)return false;
   return true;
  },
  hasMildJitter(hz){
   if(count!==samples.length||!Number.isFinite(hz)||hz<=0)return false;
   const period=1000/hz;
   let outliers=0;
   for(let i=0;i<samples.length;i++){
    const dt=samples[(at+7-i)&7];
    if(dt>=period*.73&&dt<=period*1.18)continue;
    if(i<3||++outliers>1||dt<period*1.18||dt>period*2.15)return false;
   }
   return outliers===1;
  },
  allowFeed(now,hz){
   const age=now-last;
   // An existing ~.45ms sliced CPU feed, not GL work. Use the known
   // display period; unknown rates and severe jitter use the old gate.
   return age>=0&&age<=Math.min(8,1000/hz*.60)&&
    (this.nearRate(hz)||this.hasMildJitter(hz));
  },
  allowCopy(now,hz){
   const age=now-last;
   return age>=0&&age<=2&&this.hasMildJitter(hz);
  },
  allow(now){
   const age=now-last;
   if(count!==samples.length||!(age>=0&&age<=8))return false;
   if(ageLimit<0){
    let min=Infinity,max=0,sum=0;
    for(const dt of samples){min=Math.min(min,dt);max=Math.max(max,dt);sum+=dt}
    ageLimit=max-min<=Math.max(2.5,min*.25)?Math.min(8,sum/samples.length*.55):0;
   }
   return ageLimit>0&&age<=ageLimit;
  }
 };
}
// r186 compileAsync waits for completion, not a successful link. Pin
// only the programs selected for live XR direct and ordinary atlas draws;
// a material can also hold unrelated screenshot or old-target programs.
function sectionDirectTarget(renderer){
 const target=renderer.getRenderTarget();
 return !target||target.isXRRenderTarget&&target.texture?.colorSpace===renderer.outputColorSpace;
}
async function compileLinkedSectionPair(renderer,direct,ray,alive=()=>true){
 if(!alive())return null;
 const cache=renderer.properties;
 const chosen=new Map();let rayInDirectSpace=null;
 const remember=ms=>{
  for(const m of ms)chosen.set(m,cache.get(m)?.currentProgram);
  if(ms[0]===direct)rayInDirectSpace=cache.get(ray)?.currentProgram;
 };
 // A load/swap continuation is outside the XR frame and may see the
 // manager's stale framebuffer. Start compilation in canvas output space,
 // then restore immediately (never retain an XR target through an await).
 const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
 let ready;
 try{renderer.setRenderTarget(null);ready=compileVariantPrograms(renderer,[direct],[ray],[],alive,remember)}
 finally{restoreCompileTarget(renderer,target,face,mip)}
 const mats=await ready;
 const retained=()=>cache===renderer.properties&&mats.every(m=>{
  const p=chosen.get(m);return !!p?.program&&cache.get(m)?.programs?.get(p.cacheKey)===p;
 });
 if(!alive()||!retained())return null;
 // Unlike an atlas, the initial compilation in the canvas/XR output
 // space also warms the ray material in that space. Do not let that
 // previous currentProgram stand in for a missing atlas program.
 if(renderer.outputColorSpace!==THREE.ColorManagement.workingColorSpace&&chosen.get(ray)===rayInDirectSpace)return null;
 const programs=[...new Set(chosen.values())],gl=renderer.getContext(),until=performance.now()+4000;
 // compileAsync polls mutable materialProperties.currentProgram. A screenshot
 // can replace it; don't query LINK_STATUS on the captured program until it
 // too has finished. This exceptional wait never occurs in the draw loop.
 while(!programs.every(p=>p.isReady()===true)){
  if(performance.now()>=until)return null;
  await new Promise(resolve=>setTimeout(resolve,10));
  if(!alive()||!retained())return null;
 }
 for(const p of programs){
  if(gl.getProgramParameter(p.program,gl.LINK_STATUS)!==true){
   if(!alive()||!retained())return null;
   const e=Error('selective section: shader link failed');e.code='VRL_SECTION_LINK_FAILED';throw e;
  }
  // Three r186 defers shader reflection until the first use unless queried.
  p.getUniforms();
 }
 return alive()&&retained()?{mats,cache,retained}:null;
}
const sectionWarmKey=(set,nh,part)=>segCutProgramKey(set,nh,0,false)+(part?'|part':'');
const sectionWarmQueue=new WeakMap();
function prepareSectionLayouts(renderer,registry,keep,set,four,alive=()=>true,withFull=false){
 // Child-index changes and dataset replacement can overlap. Submit at most
 // one dedicated-layout batch at a time on this renderer.
 const prev=sectionWarmQueue.get(renderer)||Promise.resolve();
 const task=prev.catch(()=>{}).then(()=>warmSectionLayouts(renderer,registry,keep,set,four,alive,withFull));
 sectionWarmQueue.set(renderer,task);
 return task.finally(()=>{if(sectionWarmQueue.get(renderer)===task)sectionWarmQueue.delete(renderer)});
}
async function warmSectionLayouts(renderer,registry,keep,set,four,alive,withFull){
 // These are the supported combined-body layouts, not special cases for a
 // dataset or count of sections. An uncached program is never compiled by a
 // frame asking to draw a section. With a high grid, also prepare both
 // full-HU body layouts: detaching a part changes the body's shader key,
 // not the ownership or availability of its existing sections.
 const combined=four?'combined4':'combined';
 const layouts=set==='-'?[[false,false,combined]]:[[false,false,combined],[true,false,combined],[false,true,combined]];
 if(withFull){
  layouts.push([false,false,'full']);
  if(set!=='-')layouts.push([false,true,'full']);
 }
 for(const [nh,part,vk] of layouts){
  if(!alive()||renderer.getContext().isContextLost())return;
  const key=sectionWarmKey(set,nh,part)+'|'+vk;
  if(registry.get(key)?.())continue;
  const {vars,rays}=segCutMaterials(set,nh,0,{},null,false,part),mats=[vars[vk],rays[vk]];
  let preparing=true,kept=false;
  try{
   const receipt=await withTimeout(compileLinkedSectionPair(renderer,mats[0],mats[1],()=>preparing&&alive()),15000,'preparing the target section');
   if(!alive())return;
   if(!receipt?.retained())throw Error('section programs unavailable');
   keep.push(...receipt.mats);registry.set(key,receipt.retained);kept=true;
  }catch(e){if(alive())console.warn('[VR] section program warmup:',e)}
  finally{preparing=false;if(!kept)mats.forEach(m=>m.dispose())}
 }
}
let gpuPrepared=null;
// the page's preparation serves a VR AND an AR session (one run, whatever the card or button asked for): its renderer has an alpha channel wherever the browser can start immersive-ar (the context's alpha cannot be changed
// after it is made, and AR draws on the passthrough through it). A VR session on such a context clears opaque (startVrView: setClearAlpha(1)) and draws its opaque dome, as before. A browser without AR keeps the context without alpha.
let arSupportP=null;
const arSupported=()=>arSupportP||(arSupportP=(async()=>{try{const xr=globalThis.navigator?.xr;if(!xr?.isSessionSupported)return false;return !!(await Promise.race([xr.isSessionSupported('immersive-ar'),new Promise(r=>setTimeout(()=>r(false),3000))]))}catch{return false}})());
// A signalled fence alone says nothing about silent upload errors. This
// optional check belongs only to the private, never-yet-drawn page renderer.
// Earlier/unrelated context errors simply decline the receipt.
function warmChildUploadReceipt(renderer,gl,child){
 try{
  const props=renderer.properties;
  if(!child||!props?.has?.(child)||renderer.getContext()!==gl||
     typeof gl.NO_ERROR!=='number'||typeof gl.getError!=='function'||gl.isContextLost())return null;
  const r=props.get(child),handle=r?.__webglTexture;
  if(!handle||r.__version!==child.version||gl.getError()!==gl.NO_ERROR||gl.isContextLost())return null;
  return {renderer,gl,props,child,handle,version:child.version,source:child.source,
          sourceVersion:child.source?.version,data:child.image?.data};
 }catch{return null}
}
function warmChildStorageMatches(proof,renderer,gl,child){
 if(!proof||!child||proof.child!==child||proof.renderer!==renderer||proof.gl!==gl||proof.props!==renderer.properties||
    proof.version!==child.version||proof.source!==child.source||proof.sourceVersion!==child.source?.version||
    proof.data!==child.image?.data||!proof.props?.has?.(child))return false;
 const r=proof.props.get(child);
 return r?.__webglTexture===proof.handle&&r.__version===proof.version;
}
export async function prepareVrGpu(P,mode='vr',settings=loadSettings()){
 if(!vrBodyReady(P?.vd))throw new Error('VR: full volume is not ready');
 disposeGpuPrepared();const gen=prepareGen;
 if(P.combo&&changedCombo.has(P.combo.data)){
  try{await restorePreparedCombo(P,()=>{if(gen!==prepareGen||running)throw new Error('VR preparation cancelled')})}
  catch(e){if(gen!==prepareGen||running)return null;console.warn('VR cache: rebuilding combo',e);P.combo=null}
  if(gen!==prepareGen||running)return null;
 }
 const alpha=mode==='ar'||await arSupported(),renderer=new THREE.WebGLRenderer({antialias:false,alpha,preserveDrawingBuffer:false});
 renderer.setPixelRatio(1);renderer.setSize(8,8,false);
 Object.assign(renderer.domElement.style,{position:'fixed',left:'0',top:'0',width:'1px',height:'1px',opacity:'0',pointerEvents:'none'});
 document.body.appendChild(renderer.domElement);
 const gl=renderer.getContext(),t0=performance.now(),times={};
 const assets={key:P.key,mode,alpha,renderer,full:null,half:null,edit:null,region:null,warm:[],times};
 try{
  try{await gl.makeXRCompatible?.()}catch(e){console.warn('makeXRCompatible before the session failed (setSession will retry):',e)}
  const vd=P.vd,full=makeVolumeTextures(vd);assets.full=full;
  const half=P.half?makeVolumeTextures(P.half):null;assets.half=half;
  const useHalf=(settings.data|0)===1&&!!half,t=useHalf?half:full;
  // four stored segments use the combined texture as well (VRL_CLS4), with the fourth one's bytes in an R8 texture (16 MB at 256³)
  const four=!!P.cls?.chan.includes(3);
  // the session clamps the shader's shown set to the prepared texture's mask until a rebuild is uploaded, so the texture is built for the modes the session
  // starts with: in event mode initialVrModes (run again at the start, idempotent; a no-op outside event mode) re-derives them from the page here first
  initialVrModes();
  if(P.cls&&P.dist&&(P.half||vd).dims.join()===t.dims.join()){const mask=shownMask(); // n731: the classification is used on whatever grid it was made on (the 256 copy, or the drawn grid when that is at most 256): a copy whose side is 257..512 (a source of more than 512 slices) was drawn from its averaged HU before, which lost thin structures
   const pc=P.combo&&P.combo.mask===mask&&P.combo.dims.join()===t.dims.join()?P.combo:null; // prepareVrData already built these bytes in the worker (for the same mask and grid)
   const data=pc?pc.data:combineClassificationDistance(P.cls,P.dist,mask,null,{four});if(data){t.combo=makeComboTexture(data,t.dims);t.comboMask=mask;tagClassSupportTexture(t.combo,P,t.dims,4);
   if(four){t.cls4=makeCls4Texture(pc&&P.cls4?P.cls4:fourthChannelBytes(P.cls),t.dims);tagClassSupportTexture(t.cls4,P,t.dims,1)}}}
  if(P.combo&&!(t.combo&&P.combo.mask===t.comboMask&&P.combo.dims.join()===t.dims.join()))P.combo=null;if(P.cls4&&!(t.cls4&&P.combo))P.cls4=null; // the worker's combined bytes that this preparation did not use are not kept (they are tens of MB)
  assets.edit=makeEditTexture(P);assets.region=makeRegionTexture(P);assets.child=makeChildTexture(P);
  for(const x of [full.v,full.b,half?.v,half?.b,t.combo,t.cls4,assets.edit,assets.region].filter(Boolean))renderer.initTexture(x);
  times.upload=performance.now()-t0;const t1=performance.now();
  // compile every program the session can use: the three volume variants, their offscreen (no blending) copies and the composite
  const u=volumeUniforms(vd,full,settings),dummy=new THREE.Data3DTexture(new Uint8Array(4),1,1,1);dummy.format=THREE.RGBAFormat;dummy.needsUpdate=true;
  u.clsTex.value=dummy;u.cls4Tex.value=dummy;u.editTex.value=dummy;u.distTex.value=dummy;u.regionTex.value=dummy;u.childTex.value=dummy;u.childLut.value=dummyLut();u.childAnyHidden.value=0;
  const own=setKeyOf(P),warmVolume=assets.warmVolume=new Map();
  const base=new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,vertexShader,fragmentShader,side:THREE.BackSide,toneMapped:false,uniforms:u,defines:definesOfKey(own)});
  base.transparent=false;base.depthWrite=true;base.blending=THREE.CustomBlending;base.blendSrc=THREE.OneFactor;base.blendDst=THREE.OneMinusSrcAlphaFactor;
  const vars=materialVariants(base),keys=four?[...VARIANT_KEYS,...VARIANT_KEYS4]:VARIANT_KEYS;
  const mats=await compileVariantPrograms(renderer,keys.map(k=>vars[k]),keys.map(k=>rayMaterialOf(vars[k])),
   [new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:compositeVertex,fragmentShader:compositeFragment,side:THREE.BackSide,toneMapped:false,depthWrite:true,transparent:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,uniforms:compositeUniforms(vd.halfExt)})]);
  warmVolume.set(own,[...keys]);
  dummy.dispose();assets.warm=mats; // kept alive so the programs stay cached until the session has its own materials
  // the other program sets (and the four-segment variants) for a data switch inside the session, where compiling would block the main thread (shouldPrecompileSets); their materials stay alive with the others
  assets.warmMore=[];assets.compiledAll=false;
  if(shouldPrecompileSets(renderer,settings)){
   for(const k of [own,own==='-'?'R':'-']){ // the own set (compiled above) and the one a data switch to a data without / with results would need (a data with child segments compiles its set in the swap, before it shows)
    const set=k===own?vars:materialVariants(makeVolumeBase(definesOfKey(k),u)),ks=k===own?(four?[]:VARIANT_KEYS4):[...VARIANT_KEYS,...VARIANT_KEYS4];
    if(ks.length){
     assets.warmMore.push(...await compileVariantPrograms(renderer,ks.map(k=>set[k]),ks.map(k=>rayMaterialOf(set[k]))));
     warmVolume.set(k,[...(warmVolume.get(k)||[]),...ks]);
    }
   }
   // n731 perf: the VRL_NOHIDE copy of the own set (a set with results / child segments), compiled here too: without a parallel compile the session cannot link it in the background (a link there blocks the frame), so before this it was never drawn
   // on such a device. The session takes these programs from three.js' cache (hideFreeCompile, gpu.nh) and draws them only while nothing is hidden, as with a parallel compile
   if(own!=='-'){const nv=materialVariants(hideFreeBase(own,u)),nk=four?[...NH_KEYS,...NH_KEYS4]:NH_KEYS;assets.warmMore.push(...await compileVariantPrograms(renderer,nk.map(k=>nv[k]),nk.map(k=>rayMaterialOf(nv[k]))));assets.nh={k:own,keys:nk}}
   // the programs of a detached part's box-sized bake (VRL_CLSBOX, and VRL_NOHIDE + VRL_CLSBOX: vr-view.js partNm 'b' / 'hb', the same defines in the same order and the same text, so the session finds them in three.js' cache),
   // the variants a baked part is drawn by (partVariantKey: noEvents, combined with a section on the part; the four-segment forms with four segments), direct and offscreen copies. Without a parallel compile the session cannot link
   // them in the background: before this a part was never baked box-sized on such a device (gpuBox: the session uses a box-sized bake only for a set compiled here)
   assets.box=null;
   if(own!=='-'&&clsBoxFragment()){const bk=four?['noEvents','combined','noEvents4','combined4']:['noEvents','combined'],ub={...u,clsBoxScale:{value:new THREE.Vector3(1,1,1)},clsBoxOff:{value:new THREE.Vector3()}};
    for(const defs of [{...definesOfKey(own),VRL_CLSBOX:''},{...definesOfKey(own),VRL_NOHIDE:'',VRL_CLSBOX:''}]){const bv=materialVariants(makeVolumeBase(defs,ub,clsBoxFragment()));assets.warmMore.push(...await compileVariantPrograms(renderer,bk.map(k=>bv[k]),bk.map(k=>rayMaterialOf(bv[k]))))}
    assets.box={k:own,keys:bk}}
   assets.compiledAll=true;
  }
  // Start on the page for both kinds of driver. Eligibility depends on the
  // data's classification layout, not which resolution is currently shown.
  assets.segCutWarm=new Map();
  if(P.cls&&P.dist&&settings?.precompileSets!==false)
   await prepareSectionLayouts(renderer,assets.segCutWarm,assets.warmMore,own,four,()=>gen===prepareGen,!!P.half);
  // n736: the VRL_PART programs of the own set (a set with results / child segments: the only data a part can be cut from), compiled here whatever the device: without this the first cut-out of the session compiled them (about ten programs) on the spot, a stall of tens of seconds on the Quest.
  // The same maker as the session's partEnsure (partMaterialsOf), kept alive with the others (warmMore) for the whole session, so partEnsure finds them in three.js' cache. A set without results / child segments has no part: nothing is compiled. precompileSets === false: never (tests)
  assets.part=null;
  if(settings?.precompileSets!==false&&setKeyOf(P)!=='-'){const own=setKeyOf(P),pk=partPreKeys(four),pv=partMaterialsOf(own,u);assets.warmMore.push(...await compileVariantPrograms(renderer,pk.map(k=>pv.vars[k]),pk.map(k=>pv.rays[k])));assets.part={k:own,keys:pk}}
  times.compile=performance.now()-t1;const t2=performance.now();
  // Warm shaders above bind only dummy child textures. Submit the real
  // child last, after any shader diagnostics that might consume GL errors.
  // This renderer is private until prepare returns; the only intervening
  // commands before the optional read are the existing fence and its wait.
  if(assets.child){const at=performance.now();renderer.initTexture(assets.child);times.upload+=performance.now()-at}
  // wait for the uploads and compilation to finish on the GPU while still on the page
  const fence=gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(fence){gl.flush();const until=performance.now()+30000;
   while(performance.now()<until){const r=gl.clientWaitSync(fence,0,0);if(r===gl.ALREADY_SIGNALED||r===gl.CONDITION_SATISFIED){if(gen===prepareGen&&!running)assets.childPrefixReceipt=warmChildUploadReceipt(renderer,gl,assets.child);break}if(r===gl.WAIT_FAILED)break;await new Promise(res=>setTimeout(res,5))}gl.deleteSync(fence)}
  times.wait=performance.now()-t2;times.total=performance.now()-t0;
  gpuPrepared=assets;
  if(gen!==prepareGen){disposeGpuPrepared();return null} // the data was released (another dataset opened) while this ran: nothing to keep
  return assets;
 }catch(e){console.warn('GPU preparation before VR failed; the session will prepare on its own.',e);try{renderer.dispose();renderer.domElement.remove()}catch{}return null}
}
export function disposeGpuPrepared(){
 const g=gpuPrepared;if(!g)return;gpuPrepared=null;
 for(const t of [g.full,g.half])if(t){t.vThin?.dispose();t.v.dispose();t.b.dispose();t.combo?.dispose();t.cls4?.dispose()}
 g.edit?.dispose();g.region?.dispose();g.child?.dispose();g.warm.forEach(m=>m.dispose());(g.warmMore||[]).forEach(m=>m.dispose());g.renderer.dispose();
 // dispose() alone leaves the WebGL context (and what it still holds) to the garbage collector: end it now
 try{g.renderer.forceContextLoss?.()}catch{}
 g.renderer.domElement.remove();
}
// another dataset was opened (or the data was cleared): the prepared VR data of the old one (the 256³ / 512³ rg8 arrays, bricks,
// classification bytes, region index, and the page-side renderer with its textures) and the hidden-judgement volume are dropped now, not at the
// next preparation (they were 100s of MB of CPU memory and a whole WebGL context's textures, for a headset session that may never come).
// A running session keeps its own copies (it ends with the page's data); the next VR start prepares again for the new data.
export function releaseVrPrepared(){
 if(running)return false;
 stopCtCacheRecovery();prepareGen++;prepared=null;preparing=null;disposeGpuPrepared();hiddenMgr.release();return true;
}
// the data of a RUNNING session is replaced (swapData): the page-side copies go now, whatever `running` says (the session's own textures are disposed by the swap itself,
// before the page opens the new data, so that two datasets are never held at once)
// the preparation in flight is cancelled (its worker ends, its result is not stored): the session ended during a switch, or a new session / switch is about to prepare its own data
function abortVrPrepare(){stopCtCacheRecovery();prepareGen++;preparing=null;if(prepared&&!vrBodyReady(prepared.vd))prepared=null;try{activePrep?.dispose()}catch{}activePrep=null}
function releaseVrForSwap(){abortVrPrepare();prepareGen++;prepared=null;preparing=null;disposeGpuPrepared();hiddenMgr.release()}
// what is held right now (tests / ?debug): the prepared CPU data, the building one, the page-side GPU assets
export function vrPreparedState(){return{prepared:!!prepared,preparing:!!preparing,gpu:!!gpuPrepared,session:!!running}}
if(typeof document!=='undefined')onDatasetChange(()=>releaseVrPrepared());
const vrBodyReady=(vd,data=vd?.data)=>{const d=vd?.dims;return data instanceof Uint8Array&&data.byteLength>0&&data.byteLength===2*d?.[0]*d?.[1]*d?.[2]};
const vrDeferredBody=P=>!P?.vd?.data&&!!P?.half&&typeof P.vd?.loadBody==='function';
export function vrReady(){return !!prepared&&prepared.key===vrDataKey()&&vrBodyReady(prepared.vd)}
// the GPU preparation of one (data, mode) is never started twice: the card press of the 体験会 page (event-launcher.js) and the prepare panel (showPreparePanel) both come here, so a button pressed while
// the page is preparing waits for the run in flight instead of disposing it and starting its own (prepareVrGpu disposes what is held at its start). A run for another (data, mode) waits for the one in flight first.
let gpuInflight=null;
export const vrGpuBusy=()=>!!gpuInflight; // a GPU preparation is running (a start now would build its own beside it: the page's button takes the prepare panel, which shares the run)
export function prepareVrGpuOnce(P,mode='vr'){
 if(running)return Promise.resolve(null); // an XR session holds the GPU assets (startVrView took gpuPrepared): a preparation now would build a second renderer + textures beside it (and touch the shared P.combo / P.cls4 / initialVrModes)
 if(gpuPrepared&&gpuPrepared.key===P.key&&(mode!=='ar'||gpuPrepared.alpha))return Promise.resolve(gpuPrepared); // one preparation for both modes (an AR session needs the alpha channel: prepareVrGpu gives it wherever AR can start)
 if(gpuInflight&&gpuInflight.key===P.key)return gpuInflight.promise;
 const prev=gpuInflight?gpuInflight.promise.catch(()=>{}):Promise.resolve(),e={key:P.key,mode};
 e.promise=prev.then(()=>prepareVrGpu(P,mode)).finally(()=>{if(gpuInflight===e)gpuInflight=null});
 gpuInflight=e;return e.promise;
}
// remembered (it asked a whole new WebGL context for one number: seconds of main thread on SwiftShader, and a context start inside a running session); the session's own context answers once it exists
let maxTex3dKnown=0;
const maxTexture3D=()=>{if(maxTex3dKnown)return maxTex3dKnown;try{const c=document.createElement('canvas'),g=c.getContext('webgl2');const m=g?.getParameter(g.MAX_3D_TEXTURE_SIZE)||2048;g?.getExtension('WEBGL_lose_context')?.loseContext();return maxTex3dKnown=m}catch{return 2048}};
// phases reported as {phase, done, total}; timings (ms) returned with the data
// the heavy pure steps (bricks of both grids, the 256 copy, classification bytes, distance field, the combined texture for the shown segments, the
// mask-only occupancy) run in a worker (vr-volume-prep.js; the arrays go in and come back by transfer); the page-side steps that need page state (reading the slices,
// the processing mask, the analysis index) stay here. sliceMs > 0 (a switch inside a running session): the slice reading gives the main thread back every ~sliceMs.
const ownBuffer=a=>a.byteOffset===0&&a.byteLength===a.buffer.byteLength?a.buffer:a.slice().buffer;
// ---- the finished VR data on the device (vr-prep-cache.js). VR_PREP_VERSION: bump it when a step of prepareVrData / the worker changes what it produces.
// vr-volume: the 512 body (vd.data, as the VR draws it), the 256 copy and the bricks of both grids; vr-derived: the processing mask, classification, distance field, combined texture, fourth channel,
// analysis index, occupancy; vr-alias: "this practice level (its project file hashed) was last made into these two entries": it lets a switch start READING the entries while the page still loads the
// level (the real keys need the page's state; the prefetched entries are used only when the page's own keys come out the same). Every key is made of hashed parts (partsOf), so a miss can say what changed.
// The keys no longer contain the build number (a new build keeps the entries); the 'build' tag in an entry's info is kept for diagnostics only. Version 3: the key format changed, so the entries of version 2 are cleaned up.
// tests/unit/vr-prep-version-guard.test.js fails when the generating sources change without this number being bumped.
const maskMemoStore=new Map(),MASK_MEMO_BYTES=24<<20; // an earlier change (3): the smoothed masks' changed boxes by key (oldest out first)
const VR_PREP_VERSION=14; // n733: 14 = the value-range thin-keep is removed (applyThinCls has no marks: the classification bytes of a value-range slot are as before it; the half bricks are computeBricksOf again); the entries of 13 are different.
// // n731: 13 = on the 256 copy every thin structure (a segment's value range, a processing mask, a child segment) keeps at least one voxel (vr-volume-prep.js applyThinCls / buildEditMaskOf / buildChildIndexOf with thinKeep; the half bricks are made from the block extremes, rangeLo / rangeHi are stored with the copy); the entries of 12 have none. n730: 12 = both of these together: 11a = the distance field is the exact Euclidean distance (distance-field.js euclideanDistanceBytes; was 0.3 x chamfer 3-4-5), the stored bytes are different (longer jumps). 11b (rat brain voxel look) = the processing masks of the classified slots are smoothed (vr-volume-prep.js smoothEditMaskOf: the edit bytes and the classification fold are the smooth field, not 0 / 255); an earlier change: 8 = the analysis / child indexes carry the hide index (vr-volume-prep.js hideIndexOf); the entries of 7 have none; 9 = each index is ONE RG array (regionRg / childRg: R colour, G hide) and an overlap goes to the item with fewer voxels; 10 = on a reduced grid a grid voxel goes to the item with fewer voxels among those with any voxel in it (no plurality)
let vrCacheNotify=null; // the session sets it: the 詳細 tab redraws when a store makes progress
const vrCacheState={last:null,cap:null}; // last: what the latest preparation did with the cache (cinfo); cap: the storage numbers (refreshVrCapacity)
async function vrCacheContext(inp,maxDim){
 try{
  const m=volumeMeta(inp,maxDim),{v,s,plan}=m;
  const cache=await volumeCache();if(!cache)return{off:'IndexedDB'};
  if(!globalThis.crypto?.subtle)return{off:'crypto'};
  const dataset=datasetFingerprint(s),filter=v.filterSignature||'',planSig='vr-'+plan.dims.join('x')+(plan.reduced?'r':'');
  const parts={dataset,filter,plan:planSig,brick:PREP_BRICK,side:VR_TARGET_SIDE,prep:VR_PREP_VERSION},hashes=await partsOf(parts),keyV=await keyOfParts('vr-volume',hashes);
  return{cache,dataset,filter,planSig,keyV,hashes,description:s.description||''};
 }catch(e){console.warn('VR data cache unavailable',e);return{off:String((e&&e.message)||e).slice(0,60)}}
}
// the key of a practice level that needs no 2D load: its project file's bytes (asked from the page through an event: one fetch site) + the grid + the versions
// n738: local = the device's copy of the project file only (the event page's card marks: never the network); the VR entry / a data switch / the preparation keep the site's bytes
async function vrPracticeKey(id,{local=false}={}){
 try{
  const detail={id,done:null,local};document.dispatchEvent(new CustomEvent('vrl-sample-key',{detail}));if(!detail.done)return null;
  const bytes=await detail.done;if(!bytes)return null;
  return await keyOfParts('vr-alias',await partsOf({id,project:bytes,plan:maxTexture3D(),side:VR_TARGET_SIDE,prep:VR_PREP_VERSION}));
 }catch{return null}
}
const vrAliasLoad=async(cache,pk)=>{const e=await loadEntry(cache,pk);return e&&e.meta&&e.meta.keyV&&e.meta.keyD?e.meta:null};
// fresh = written by a data switch (the page state is the level's own fresh opening): the alias is then STANDARD (protected from eviction in 体験会モード, see protectedKeys); an alias of the session's own start
// (the page may have been changed by the visitor) never replaces a standard one
async function vrAliasStore(cache,pk,id,keyV,keyD,fresh=false){
 const cur=await vrAliasLoad(cache,pk),was=!!(await cache.lookup(pk))?.info?.standard;
 if(was&&!fresh)return true;
 if(cur&&cur.keyV===keyV&&cur.keyD===keyD&&(was||!fresh))return true;
 const info={kind:'vr-alias',dataset:{id},filter:'',plan:'alias',standard:!!fresh,keyV,keyD,build:APP_BUILD,prep:VR_PREP_VERSION},ok=await storeEntry(cache,pk,info,packEntry({keyV,keyD},[]),{pause:async()=>{}});
 if(ok)await pruneSiblings(cache,info,pk);return ok;
}
// a switch to a practice level starts reading its finished VR data at once, beside the page's own load of the level (the old data is already released then); prepareVrData uses it when the keys agree
let activeSwapPf=null; // the read-ahead of a switch in flight: the session end cancels it (no ~300 MB read while the page reloads)
function startVrPrefetch(id){
 const pf={id,cancelled:false,ready:null,practiceKey:null,keyV:null,keyD:null,V:null,D:null,readMs:0,bytes:0};
 pf.ready=(async()=>{
  const t0=performance.now();
  try{
   const cache=await volumeCache();if(!cache||!globalThis.crypto?.subtle)return pf;
   const pk=await vrPracticeKey(id);if(!pk||pf.cancelled)return pf;pf.practiceKey=pk;
   const a=await vrAliasLoad(cache,pk);if(!a||pf.cancelled)return pf;pf.keyV=a.keyV;pf.keyD=a.keyD;
   const isCancelled=()=>pf.cancelled,[D,V]=await Promise.all([loadEntry(cache,a.keyD,{isCancelled}),loadEntry(cache,a.keyV,{isCancelled})]);
   if(pf.cancelled)return pf;pf.D=D;pf.V=V;
  }catch(e){console.warn('VR data prefetch failed',e)}
  finally{pf.readMs=performance.now()-t0}
  return pf;
 })();
 return pf;
}
const prod=d=>d.reduce((a,b)=>a*b,1);
// Visibility rebuilds write only the fourth byte of a live, shared combo.
// The archive (including old entries) and the next session must see the
// original mask's distance, even during a partially completed rebuild.
const changedCombo=new WeakSet();
const restoreAlphaOf=(dist,chan,mask,n)=>{
 const C=dist?.C,d=dist?.data;
 if(!(d instanceof Uint8Array)||![1,2,4].includes(C)||d.length!==n*C||!chan||chan.length!==4||
    !Number.isInteger(mask)||mask<0||mask>15)throw new Error('VR cache: invalid combo inputs');
 const used=[];
 for(let s=0;s<4;s++){
  const c=chan[s];if(!Number.isInteger(c)||c< -1||c>=C)throw new Error('VR cache: invalid combo channel');
  if(c>=0&&(mask&(1<<s)))used.push(c);
 }
 const [a=-1,b=-1,c=-1,e=-1]=used;
 return (rgba,offset)=>{
  if(!(rgba instanceof Uint8Array)||rgba.length%4||offset<0||offset+rgba.length/4>n)throw new Error('VR cache: invalid combo slice');
  for(let j=3,i=offset*C;j<rgba.length;j+=4,i+=C){
   let m=a<0?255:d[i+a];if(b>=0&&d[i+b]<m)m=d[i+b];if(c>=0&&d[i+c]<m)m=d[i+c];if(e>=0&&d[i+e]<m)m=d[i+e];rgba[j]=m;
  }
 };
};
// packEntry retains the arrays and slices them later. Repair only a copy
// already made by sliceOf, never the live texture or a full-size duplicate.
const comboStoreTarget=(cache,packed,m)=>{
 if(!m.combo)return cache;
 const ai=packed.list.findIndex(([k])=>k==='combo'),data=packed.list[ai]?.[1];
 const n=prod(m.dims);if(!data||data.length!==n*4)throw new Error('VR cache: missing combo data');
 const fix=restoreAlphaOf({C:m.dist?.C,data:packed.list.find(([k])=>k==='distData')?.[1]},m.cls?.chan,m.combo.mask,n);
 return {async begin(...args){
  const w=await cache.begin(...args);
  return {abort:()=>w.abort(),commit:()=>w.commit(),write(i,bytes){
   const e=packed.index[i];if(e.ai===ai&&changedCombo.has(data))fix(bytes,e.c*(VR_PACK_CHUNK/4));
   return w.write(i,bytes);
  }};
 }};
};
const repairComboBytes=async(data,dist,chan,mask,n,alive)=>{
 const fix=restoreAlphaOf(dist,chan,mask,n);
 let start=performance.now();
 for(let i=0;i<n;i+=65536){
  alive();fix(data.subarray(i*4,Math.min(n,i+65536)*4),i);
  if(i+65536<n&&performance.now()-start>=2){await yieldMain();start=performance.now()}
 }
};
const restoreStoredCombo=async(D,small,alive)=>{
 const {meta:m,arrays:a}=D;
 if(m.combo&&m.combo.canonical!==1)await repairComboBytes(a.combo,{C:m.dist.C,data:a.distData},m.cls.chan,m.combo.mask,prod(small.dims),alive);
};
const restorePreparedCombo=async(P,alive)=>{
 const x=P.combo;if(!x||!changedCombo.has(x.data))return;
 await repairComboBytes(x.data,P.dist,P.cls.chan,x.mask,prod(x.dims),alive);
 changedCombo.delete(x.data);
};
const vrVolumeEntryOk=(V,dims)=>{try{const m=V.meta,a=V.arrays;if(m.dims.join()!==dims.join()||!a.bricks||a.bricks.length!==prod(m.brickDims)*4)return false;
 const wantHalf=Math.max(...dims)>256;if(wantHalf!==!!m.half)return false;
 if(a.data?a.data.length!==prod(dims)*2:!wantHalf)return false; // the 512 body is optional where a 256 copy exists (an entry without it: the page's 3D volume supplies it); a data without a copy needs its one grid
 if(m.half&&(!a.halfData||a.halfData.length!==prod(m.half.dims)*2||!a.halfBricks||a.halfBricks.length!==prod(m.half.brickDims)*4))return false;return true}catch{return false}};
const vrDerivedEntryOk=(D,small)=>{try{const m=D.meta,a=D.arrays,n=prod(small.dims);if(m.dims.join()!==small.dims.join())return false;
 if(m.cls&&(!a.clsData||a.clsData.length!==n*m.cls.C))return false;if(m.dist&&(!m.cls||!a.distData||a.distData.length!==n*m.dist.C))return false;
 if(m.edit.hasData&&(!a.editData||a.editData.length!==n*4))return false;if((a.regionRg&&a.regionRg.length!==n*2)||(a.childRg&&a.childRg.length!==n*2))return false;if((m.thin||[]).some(t=>!a['thinIdx'+t.si]))return false;if(m.combo&&(!m.dist||!m.cls||!a.combo||a.combo.length!==n*4||m.combo.dims.join()!==m.dims.join()))return false;return true}catch{return false}};
const vrDerivedFromEntry=(D,small)=>{const m=D.meta,a=D.arrays;
 return{edit:{dims:small.dims,data:a.editData||null,active:m.edit.active|0,maskOnly:m.edit.maskOnly|0},cls:m.cls?{data:a.clsData,C:m.cls.C,chan:m.cls.chan}:null,dist:m.dist?{data:a.distData,C:m.dist.C,chan:m.dist.chan}:null,
  region:{dims:small.dims,data:a.regionData||null,rg:a.regionRg||null,colors:m.region.colors,segs:m.region.segs,list:m.region.list},child:m.child&&a.childRg?{dims:small.dims,rg:a.childRg,list:m.child.list}:null,combo:m.combo?{data:a.combo,mask:m.combo.mask,dims:m.combo.dims}:null,cls4:a.cls4||null,occFull:a.occFull||null,occHalf:a.occHalf||null,thin:(m.thin||[]).map(t=>({si:t.si,lo:t.lo,hi:t.hi,idx:a['thinIdx'+t.si]}))}};
// what the 詳細 tab / the prepare panel say about the cache (plain words; the numbers come from vrCacheState and storeStatus)
const VR_PART_NAMES={ja:{dataset:'データ',filter:'フィルター',plan:'グリッド',brick:'ブリック',side:'解像度',prep:'処理版',build:'ビルド',v:'体積',dims:'サイズ',order:'セグメント順',state:'セグメント範囲',mask:'表示セグメント',calib:'校正',edit:'加工マスク',region:'解析領域',bricks:'ブリック'},
 en:{dataset:'data',filter:'filter',plan:'grid',brick:'bricks',side:'resolution',prep:'prep version',build:'build',v:'volume',dims:'size',order:'segment order',state:'segment ranges',mask:'shown segments',calib:'calibration',edit:'processing mask',region:'analysis results',bricks:'bricks'}};
function vrWhyText(w,ja){
 if(!w)return '';
 const names=VR_PART_NAMES[ja?'ja':'en'];
 switch(w.code){
  case'first':return ja?'未保存（初めて）':'not saved yet';
  case'changed':return (ja?'キー不一致: ':'key changed: ')+(w.changed||[]).map(k=>names[k]||k).join(ja?'・':', ');
  case'interrupted':return ja?'保存が中断された（保存前に切替／終了）':'store interrupted (switched / ended before it finished)';
  case'failed':return (ja?'保存失敗: ':'store failed: ')+(w.detail||'');
  case'capacity':return ja?'容量不足で保存しなかった':'not saved: over the storage budget';
  case'evicted':return ja?'保存済みだが消えていた（容量・LRU）':'was saved but is gone (storage / LRU)';
  case'saving':return (ja?'保存中（未完了）':'still being saved')+(w.total?' '+Math.round((w.written||0)*100/w.total)+' %':'');
  case'damaged':return ja?'読めなかった（壊れている）':'could not be read';
  case'off':return (ja?'キャッシュ無効: ':'cache off: ')+(w.detail||'');
  default:return String(w.code);
 }
}
function vrStoreWord(key,ja){
 const st=key?storeStatus.map.get(key):null;if(!st)return '';
 switch(st.state){case'saving':return (ja?'保存中 ':'saving ')+Math.round((st.written||0)*100/Math.max(1,st.total||1))+' %';case'done':return ja?'保存完了':'saved';case'cancelled':return ja?'保存中断':'store interrupted';case'failed':return (ja?'保存失敗 ':'store failed ')+(st.error||'');case'skipped':return ja?'保存せず（容量）':'not saved (storage)';default:return ''}
}
function vrCacheText(ja){
 const c=vrCacheState.last;if(!c)return '';
 const mb=n=>Math.round(n/1048576),parts=[];
 if(c.volume==='hit'&&c.derived==='hit')parts.push((ja?'VR用データ: 再利用（体積・派生とも保存済みを読込）':'VR data: reused (volume and derived read from the device)')+(c.from==='prefetch'?(ja?' · 読込は2D読込と並行':' · read beside the 2D load'):'')+' · '+(ja?'読出 ':'read ')+(c.readMs/1000).toFixed(1)+' s');
 else{
  const w=[];if(c.volume!=='hit')w.push((ja?'体積: ':'volume: ')+(c.volume==='off'?vrWhyText(c.volumeWhy,ja):vrWhyText(c.volumeWhy,ja)));else w.push(ja?'体積: 再利用':'volume: reused');
  if(c.derived!=='hit')w.push((ja?'派生: ':'derived: ')+vrWhyText(c.derivedWhy,ja));else w.push(ja?'派生: 再利用':'derived: reused');
  parts.push((ja?'VR用データ: 新規作成（':'VR data: built (')+w.join(' / ')+')');
 }
 const sw=[c.keyD&&c.derived!=='hit'?vrStoreWord(c.keyD,ja):'',c.keyV&&c.volume!=='hit'?vrStoreWord(c.keyV,ja):''].filter(Boolean);
 if(sw.length)parts.push((ja?'保存 ':'store ')+sw.join(' / '));
 const cap=vrCacheState.cap;
 if(cap)parts.push((ja?'キャッシュ ':'cache ')+mb(cap.usedByCache)+' / '+mb(cap.budget)+' MB'+(cap.quota?(ja?'（ブラウザ上限 ':' (browser quota ')+mb(cap.quota)+' MB'+(cap.persisted===true?(ja?'・永続化済み':' · persistent'):cap.persisted===false?(ja?'・永続化なし':' · not persistent'):'')+')':'')+(cap.event&&!cap.enough?(ja?' ⚠ 4レベル分(約'+mb(cap.need)+' MB)に足りない':' ⚠ short of 4 levels (~'+mb(cap.need)+' MB)'):''));
 return parts.join('\n');
}
async function refreshVrCapacity(cache){
 try{const info=await volumeCacheBudgetInfo(),c=cache||await volumeCache(),usedByCache=c?await c.usage():0;vrCacheState.cap={...info,usedByCache};vrCacheNotify?.()}catch{/* none */}
}
// the stores run one after the other in the background (D first: it is what costs the most to make; then V), the IndexedDB writes on the page, in 1 MiB slices with a short pause after a few ms of work: they stop when the data
// is released (prepareGen moved): the arrays are not held for a next data and a half-written entry is removed. The status of every store is kept (storeStatus) for the 詳細 tab.
// the saves never compete with the frames of a VR session. hold: the session is loading (its start, a data switch: the 512 upload, the first seconds of the picture); frame: the recent frame time (averages of the XR frame intervals) against the target and against the device's usual; flushing: a data switch is waiting for the saves (the volume is hidden, the loading board is shown: no hold). A save waits (vrCalm) before every entry and
// after every slice's work while the hold is on or the frames run long; outside a session (live false) it is only paced as before.
const vrSaveGate={hold:false,flushing:false,flushToken:null,holdTimer:0,frame:{live:false,fast:0,slow:0,last:0,target:1000/72,n:0}};
function vrHold(on,afterMs=0){clearTimeout(vrSaveGate.holdTimer);if(on)vrSaveGate.hold=true;else if(afterMs>0)vrSaveGate.holdTimer=setTimeout(()=>{vrSaveGate.hold=false},afterMs);else vrSaveGate.hold=false}
const vrStoreChain={p:Promise.resolve()};let vrStoreSlowMs=0,vrHoldFine=false; // vrStoreSlowMs / vrHoldFine: tests make a save long / keep the 512 grid from being used (tests/e2e/vr-data-switch.spec.js) // vrStoreSlowMs: a test pauses between slices to make a store long
function scheduleVrCacheStore(vc,P,keyD,hashD,cinfo,gen,aliasId,fresh,dropped=null){ // dropped: the partner of a sample pair that was let go (stopPair): its arrays are not held for a save nobody needs any more (the save itself is allowed: small data)
 const cancelled=()=>prepareGen!==gen||!!dropped?.(),stats=(globalThis.__vrPrepCache||={writes:[]});
 const calm=async()=>{const t0=performance.now();while(!cancelled()){const g={hold:vrSaveGate.hold,flushing:vrSaveGate.flushing,...vrSaveGate.frame};if(!saveShouldWait(g)||(!g.hold&&performance.now()-t0>1000))break;await new Promise(r=>setTimeout(r,150))}}; // long frames delay a write by at most ~1 s (a device whose frames are never calm still saves), the hold of a loading session has no such cap
 const tasks=[];
 const keepBody=!P.half; // the body of the entry: the one grid of a data without a 256 copy; beside a 256 copy no 512 body is stored (the cross-sections' 512 grid comes from the page's own cached 3D volume)
 if(cinfo.derived==='miss'&&keyD)tasks.push({kind:'vr-derived',key:keyD,parts:hashD,meta:{dims:(P.half||P.vd).dims,edit:{hasData:!!P.edit.data,active:P.edit.active|0,maskOnly:P.edit.maskOnly|0},cls:P.cls?{C:P.cls.C,chan:P.cls.chan}:null,dist:P.dist?{C:P.dist.C,chan:P.dist.chan}:null,
  region:{colors:P.region.colors,segs:P.region.segs,list:P.region.list},...(P.child?{child:{list:P.child.list}}:{}),combo:P.combo?{mask:P.combo.mask,dims:P.combo.dims,canonical:1}:null,thin:(P.thin||[]).map(t=>({si:t.si,lo:t.lo,hi:t.hi}))},arrays:[...(P.thin||[]).map(t=>['thinIdx'+t.si,t.idx]),['editData',P.edit.data],['clsData',P.cls?.data],['distData',P.dist?.data],['regionData',P.region.data],['regionRg',P.region.rg],['childRg',P.child?.rg],['combo',P.combo?.data],['cls4',P.cls4],['occFull',P.occFull],['occHalf',P.occHalf]]});
 if(cinfo.volume==='miss'){const vd=P.vd,h=P.half;tasks.push({kind:'vr-volume',key:vc.keyV,parts:vc.hashes,meta:{dims:vd.dims,brickDims:vd.brickDims,half:h?{dims:h.dims,brickDims:h.brickDims}:null},arrays:[['data',keepBody?vd.data:null],['bricks',vd.bricks],['halfData',h?.data],['halfBricks',h?.bricks]]})}
 for(const t of tasks)noteStore(t.key,{kind:t.kind,state:'saving',written:0,total:1,bytes:0});
 const run=async()=>{
  void removeOldBuilds(vc.cache,{prep:VR_PREP_VERSION}); // what an earlier preparation version stored can never be read again (the build number is NOT a key part: a new build keeps the entries)
  for(const t of tasks){
    await calm();
    if(cancelled()){noteStore(t.key,{state:'cancelled'});continue}
    const t0=performance.now();let ok=false,bytes=0;
    try{
     const packed=packEntry(t.meta,t.arrays);bytes=packed.bytes;
     const budget=await volumeCacheBudget(),info={kind:t.kind,dataset:vc.dataset,filter:vc.filter,plan:vc.planSig,description:vc.description,parts:t.parts,build:APP_BUILD,prep:VR_PREP_VERSION};
     noteStore(t.key,{state:'saving',written:0,total:packed.slices,bytes});
     if(bytes>budget){noteStore(t.key,{state:'skipped',why:'over budget'});stats.writes.push({kind:t.kind,bytes,skipped:'over budget'});continue}
     let lastN=0;const onProgress=(w,total)=>{noteStore(t.key,{written:w,total});const now=performance.now();if(now-lastN>700){lastN=now;vrCacheNotify?.()}};
     ok=await storeEntry(comboStoreTarget(vc.cache,packed,t.meta),t.key,info,packed,{isCancelled:cancelled,onProgress,pause:async ms=>{await new Promise(r=>setTimeout(r,ms+vrStoreSlowMs));await calm()}});
     if(ok){await pruneOtherFilterSettings(vc.cache,{kind:t.kind,dataset:vc.dataset,plan:t.kind==='vr-volume'?vc.planSig:null,filter:vc.filter},t.key);await pruneSiblings(vc.cache,info,t.key);await vc.cache.prune(budget,{keep:t.key});noteStore(t.key,{state:'done'})}
     else noteStore(t.key,{state:cancelled()?'cancelled':'failed',error:cancelled()?undefined:'incomplete'});
    }catch(e){noteStore(t.key,{state:'failed',error:String((e&&e.message)||e).slice(0,60)});console.warn('VR data cache: store failed',e)}
    stats.writes.push({kind:t.kind,bytes,ok,ms:Math.round(performance.now()-t0)});vrCacheNotify?.();
   }
  // both entries of this data are on the device (read or just stored): the alias of the practice level points at them, so the next switch can read them before the page has loaded anything
  const have=k=>k&&(storeStatus.map.get(k)?.state==='done'||(k===keyD?cinfo.derived==='hit':cinfo.volume==='hit'));
  if(aliasId&&!cancelled()&&have(vc.keyV)&&have(keyD))await scheduleAlias(vc,aliasId,keyD,fresh);
  void refreshVrCapacity(vc.cache);
 };
 vrStoreChain.p=vrStoreChain.p.then(()=>run()).catch(()=>{});
}
// a data switch releases the data the saves are made from, and a save that is cut is never resumed (the level would then be built again the next time it is opened): so the switch first waits for the
// saves that are queued or running (the loading board says so). They keep their pacing (a few ms of work, then a pause: no frame is held up; the switch just waits a little longer). A device whose writes stall is not
// held for ever: after maxMs the saves are cut as before.
async function flushVrStores(onWait=()=>{},maxMs=VR_STORE_FLUSH_MS){
 const pending=[...storeStatus.map.values()].some(s=>s.state==='saving');if(!pending)return false;
 const token=vrSaveGate.flushToken={};vrSaveGate.flushing=true;
 try{onWait();await withTimeout(vrStoreChain.p,maxMs,'save')}catch(e){console.warn('VR data cache: the saves did not finish before the switch',e)}finally{if(vrSaveGate.flushToken===token){vrSaveGate.flushToken=null;vrSaveGate.flushing=false}}
 return true;
}
async function scheduleAlias(vc,id,keyD,fresh=false){try{const pk=await vrPracticeKey(id);if(pk&&await vrAliasStore(vc.cache,pk,id,vc.keyV,keyD,fresh)&&fresh){ // a new standard alias: the entries the older one protected are no longer protected and go
   await pruneSiblings(vc.cache,{kind:'vr-volume',dataset:vc.dataset,filter:vc.filter},vc.keyV);await pruneSiblings(vc.cache,{kind:'vr-derived',dataset:vc.dataset,filter:vc.filter},keyD)}}catch(e){console.warn('VR data cache: alias failed',e)}}
// Reuse the cached classifications while the main thread is genuinely idle.
function startCtCacheRecovery(P,gen){
 if(!P||running||ctCacheImmersiveRequests||!P.dist||P.dist.classSupport||typeof globalThis.requestIdleCallback!=='function'||typeof globalThis.cancelIdleCallback!=='function')return;
 const ticket=recoverCachedClassSupport(P,(P.half||P.vd).dims,{
  alive:()=>gen===prepareGen&&prepared===P,
  queueIdle:fn=>globalThis.requestIdleCallback(fn),cancelIdle:id=>globalThis.cancelIdleCallback(id),
  mayRun:()=>!running&&!ctCacheImmersiveRequests
 });
 if(ticket&&ticket!==ctCacheRecovery){ctCacheRecovery?.cancel?.();ctCacheRecovery=ticket}
}
export async function prepareVrData(onProgress=()=>{},{sliceMs=0,prefetch=null,fresh:freshOpen=false,deferBody=false}={}){
 const deferredOwner=deferBody?running:null;
 await ensureHiddenSegmentRuns();
 if(deferredOwner&&deferredOwner!==running)throw new Error('VR preparation cancelled');
 deferBody=!!deferredOwner;
 const key=vrDataKey();if(!key)throw new Error('VR: open a DICOM series first');
 // fresh = the page state is the level's own fresh opening (a data switch says so; any other route is recognised by the state signature the page recorded when the level finished opening)
 let fresh=freshOpen;if(!fresh){try{fresh=isStandardOpen({id:globalThis.__vrlOpenSample,sig:vrStateSignature()})}catch{fresh=false}}
 // A progressive in-session switch can use the 256 copy while its 512 body
 // is absent. A normal launch / GPU preparation must not reuse that result.
 if(prepared?.key===key&&(vrBodyReady(prepared.vd)||deferBody&&vrDeferredBody(prepared))){startCtCacheRecovery(prepared,prepareGen);startPageChildPrefixRecovery(prepared,prepareGen);return prepared}
 const pending=preparing;
 if(pending?.key===key){
  if(deferBody)return pending.promise;
  const P=await pending.promise;
  if(pending.gen!==prepareGen||key!==vrDataKey())throw new Error('VR preparation cancelled');
  if(vrBodyReady(P.vd))return P;
  return prepareVrData(onProgress,{sliceMs,prefetch,fresh:freshOpen});
 }
 stopCtCacheRecovery();prepared=null;
 const gen=prepareGen;
 const promise=prepareVrDataFrom(pageInputs,{key,fresh,aliasId:globalThis.__vrlOpenSample||null,track:true,onProgress,sliceMs,prefetch,deferBody}).then(P=>{
  if(!deferBody&&gen!==prepareGen)throw new Error('VR preparation cancelled');
  if(!vrBodyReady(P.vd)&&!(deferBody&&vrDeferredBody(P)))throw new Error('VR: full volume is not ready');
  return P;
 });
 preparing={key,promise,gen};
 try{
  const P=await promise;
  if(!deferBody&&(gen!==prepareGen||key!==vrDataKey()))throw new Error('VR preparation cancelled');
  if(gen===prepareGen){prepared=P;startCtCacheRecovery(P,gen);startPageChildPrefixRecovery(P,gen)}
  return P;
 }finally{if(preparing?.promise===promise)preparing=null}
}
// the preparation of one volume from its inputs (stage 1 of the sample pairs: `inp` says what the data is, nothing of it is read from the page's globals here: vr-prep-inputs.js; the device cache, the worker and the GPU copy of the page's 3D volume are still the page's). The page's call is prepareVrData above (it owns prepared / preparing and
// the key); o.track = this is the page's own preparation (abortVrPrepare may end its worker: activePrep); o.aliasId / o.fresh: the practice-level alias of the device cache (null / false for any other data)
async function prepareVrDataFrom(inp,{key,fresh,aliasId,track,onProgress,sliceMs,prefetch,deferBody,onPrep,maxDim=maxTexture3D(),dropped=null}){ // maxDim: the largest side of the grid it is prepared at (default the device's; the partner of a sample pair passes 256: it has no 512 grid)
  const times={},tick=sliceMs>0?yieldMain:async()=>new Promise(r=>setTimeout(r,0));
  const allowPageBody=track&&!deferBody&&sliceMs===0&&!running&&!ctCacheImmersiveRequests&&globalThis.__vrlVolumeReady===true;
  const prep=createVolumePrep();if(track)activePrep=prep;onPrep?.(prep);const alive=()=>{if(prep.disposed)throw new Error('VR preparation cancelled')}; // abortVrPrepare disposed it; onPrep: a caller that is not the page's own preparation (the partner of a sample pair) keeps the handle to end the worker itself
  try{
   const tk0=performance.now(),ctx=await vrCacheContext(inp,maxDim),vc=ctx.off?null:ctx;times.cacheKey=performance.now()-tk0;alive();
   const cinfo={volume:vc?'miss':'off',derived:vc?'miss':'off',volumeWhy:vc?null:{code:'off',detail:ctx.off},derivedWhy:vc?null:{code:'off',detail:ctx.off},readMs:0,from:'read',keyV:vc?vc.keyV:null,keyD:null},cgen=prepareGen;let keyD=null,hashD=null;
   if(track)vrCacheState.last=cinfo; // only the page's own preparation: the 詳細 tab's line is about the PRIMARY
   const pf=prefetch&&vc?await withTimeout(prefetch.ready,CACHE_READ_TIMEOUT_MS,'read ahead').catch(()=>{prefetch.cancelled=true;return null}):null; // the entries a switch started to read beside the page's load (null: no alias / nothing there)
   const entryOf=async(kind,key,hit,hashes)=>{ // the prefetched entry when its key is the one the page's state gives, else read it now
    if(hit&&hit.key===key&&hit.entry)return hit.entry;
    const t=performance.now(),e=await loadEntry(vc.cache,key,{isCancelled:()=>prep.disposed,onProgress:(d,tot)=>onProgress({phase:'cache',done:d,total:tot})});cinfo.readMs+=performance.now()-t;return e};
   // ---- the volume entry (the 512 body, the 256 copy, the bricks): read instead of copied from the page's 3D volume and computed
   let V=null;
   if(vc){const hit=pf&&pf.keyV===vc.keyV&&pf.V?{key:pf.keyV,entry:pf.V}:null;if(hit){cinfo.from='prefetch';cinfo.readMs+=pf.readMs}V=await entryOf('vr-volume',vc.keyV,hit);alive()}
   let vd=null,half=null,t0=performance.now();const meta=volumeMeta(inp,maxDim);
   if(V&&vrVolumeEntryOk(V,meta.dims)){
    let body=V.arrays.data||null,loadBody=null;
    if(!body){ // an entry without a 512 body (the cross-sections' grid): from the browser's cached 3D volume (IndexedDB), else read back from the page's 3D view,
     loadBody=async({isCancelled=()=>false,quiet=false}={})=>{
      const tb=performance.now(),vm=volumeMeta(inp,maxDim);let b=await readBodyFromCache(vm,{sliceMs,isCancelled,onProgress:quiet?null:(a,n)=>onProgress({phase:'cache',done:a,total:n})});
      const log=((globalThis.__vrPrepCache||={writes:[]}).bodies||=[]); // the device log (tests / the check tools): where the 512 grid came from
      if(b){times.bodyCache=performance.now()-tb;log.push('cache')}
      else if(!isCancelled()){const bd=await buildVolumeData(inp,maxDim,quiet?null:(a,n,src)=>onProgress({phase:src==='gpu'?'copy':'read',done:a,total:n}),{noBricks:true,sliceMs,allowPageBody,isCancelled});times[bd.source==='gpu'?'copy':'read']=performance.now()-tb;b=bd.data;log.push(bd.source==='gpu'?'gpu':'files')}
      return b;
     };
     if(!deferBody){
      const isCancelled=()=>prep.disposed||(track&&cgen!==prepareGen);
      body=await loadBody({isCancelled});alive();if(isCancelled())throw new Error('VR preparation cancelled');
     }
    }
    vd={data:body,dims:meta.dims,bricks:V.arrays.bricks,brickDims:V.meta.brickDims,halfExt:meta.halfExt,step:meta.step,calibration:meta.calibration,filtered:meta.filtered,source:'cache'};
    half=V.meta.half?{...vd,data:V.arrays.halfData,dims:V.meta.half.dims,step:marchStep(vd.halfExt,V.meta.half.dims),bricks:V.arrays.halfBricks,brickDims:V.meta.half.brickDims}:null;
    if(!body&&loadBody){ // The session shows the 256 level before waiting for the 512 body.
     let pend=null;
     vd.loadBody=({isCancelled=()=>false}={})=>{
      const stopped=()=>isCancelled()||(track&&cgen!==prepareGen);
      if(stopped())return Promise.resolve(null);
      if(vrBodyReady(vd))return Promise.resolve(vd.data);
      return pend||(pend=loadBody({isCancelled:stopped,quiet:true}).then(b=>{
       if(stopped())return null;
       if(!vrBodyReady(vd,b))throw new Error('VR: full volume is not ready');
       vd.data=b;delete vd.loadBody;return b;
      },e=>{if(stopped())return null;throw e}).finally(()=>{pend=null}));
     };
    }
    cinfo.volume='hit';times.half=0;
   }else{
    if(vc)cinfo.volumeWhy=V?{code:'damaged'}:await explainMiss(vc.cache,{kind:'vr-volume',key:vc.keyV,dataset:vc.dataset,parts:vc.hashes});
    t0=performance.now();
    vd=await buildVolumeData(inp,maxDim,(a,b,src)=>onProgress({phase:src==='gpu'?'copy':'read',done:a,total:b}),{noBricks:true,sliceMs,allowPageBody,reusePageBricks:allowPageBody});
    times[vd.source==='gpu'?'copy':'read']=performance.now()-t0;alive();
    onProgress({phase:'half',done:0,total:1});await tick();t0=performance.now();
    const vr=await prep.volume({data:ownBuffer(vd.data),dims:vd.dims,calib:vd.calibration,brick:BRICK,half:Math.max(...vd.dims)>256,...(vd.bricks?{skipFullBricks:true}:{})});
    vd.data=new Uint8Array(vr.data);
    // An old worker may still return its exact full table. A new worker
    // skips it only when this caller already owns the proven page copy.
    if(vr.bricks&&vr.brickDims){vd.bricks=vr.bricks;vd.brickDims=vr.brickDims}
    else if(!vd.bricks||!vd.brickDims)throw new Error('VR preparation: missing full brick table');
    half=vr.half?{...vd,data:vr.half.data,dims:vr.half.dims,step:marchStep(vd.halfExt,vr.half.dims),bricks:vr.half.bricks,brickDims:vr.half.brickDims}:null;
    times.half=performance.now()-t0;alive();
   }
   // a result that was computed (not read) is stored on the device in the background; the finished data of a hit is only pointed at by the alias
   const finishP=Pn=>{
    if(track)vrCacheState.last=cinfo;if(cinfo.readMs)times.cache=cinfo.readMs;
    if(vc&&(cinfo.volume==='miss'||cinfo.derived==='miss'))scheduleVrCacheStore(vc,Pn,keyD,hashD,cinfo,cgen,aliasId,fresh,dropped);
    else if(vc&&aliasId&&keyD)vrStoreChain.p=vrStoreChain.p.then(()=>scheduleAlias(vc,aliasId,keyD,fresh)).then(()=>refreshVrCapacity(vc.cache)).catch(()=>{});
    if(track)vrCacheNotify?.();return Pn};
   onProgress({phase:'cls',done:0,total:1});await tick();t0=performance.now();
   // the shown-segment mask the combined texture is built for (prepareVrGpu uses it as it is when the session starts with the same one)
   inp.initModes?.();
   const small=half||vd,editDims=small.dims,order=inp.order,state=classifyStateOf(inp);
   const comboMask=shownMaskOf(inp),tCollect=performance.now(),ed=editDescsOf(inp); // tCollect: the page's own (synchronous) part of the job: collecting the runs and handing them over
   // the processing masks, the analysis index, the classification bytes, the distance field, the combined texture and the occupancy: one worker job (the page's part is collecting the runs)
   const regionItems=ed?regionItemsOf(inp):[],childItems=ed?childItemsOf(inp):[]; // the child segments' masks (own index; part of the cache key only when there are some)
   // the device cache for everything that follows from the segments / masks / analysis results: the key is made of hashes of every input of this step (see vr-prep-cache.js)
   let D=null;
   if(vc){const tHash=performance.now();try{
    hashD=await partsOf({v:vc.keyV,dims:small.dims,order,state,mask:comboMask,calib:vd.calibration,edit:ed?{descs:ed.descs,sourceDims:ed.sourceDims}:null,region:regionItems,...(childItems.length?{child:childItems}:{}),bricks:{f:vd.brickDims,h:half?half.brickDims:null}});
    keyD=await keyOfParts('vr-derived',hashD);cinfo.keyD=keyD;times.cacheKey=(times.cacheKey||0)+performance.now()-tHash;
    const hit=pf&&pf.keyD===keyD&&pf.D?{key:pf.keyD,entry:pf.D}:null;if(hit){cinfo.from='prefetch'}
    D=await entryOf('vr-derived',keyD,hit);alive();if(pf)pf.D=null;
    if(D&&(!vrDerivedEntryOk(D,small)||(D.meta.combo&&D.meta.combo.mask!==comboMask))){D=null;cinfo.derivedWhy={code:'damaged'}}
    else if(D){await restoreStoredCombo(D,small,alive);alive()}
    else if(!D)cinfo.derivedWhy=await explainMiss(vc.cache,{kind:'vr-derived',key:keyD,dataset:vc.dataset,parts:hashD});
   }catch(e){if(prep.disposed)throw e;console.warn('VR data cache: key / read failed',e);D=null;cinfo.derivedWhy={code:'failed',detail:String((e&&e.message)||e).slice(0,40)}}}
   if(pf){pf.V=null;pf.D=null} // whatever was read ahead is used or let go now
   if(D){ // the processing mask, the classification, the distance field, the combined texture, the fourth channel, the analysis index and the occupancy from the device cache
    const {edit,cls,dist,region,child,combo,cls4,occFull,occHalf,thin}=vrDerivedFromEntry(D,small);
    writeBrickOccupancy(vd.bricks,occFull);if(half)writeBrickOccupancy(half.bricks,occHalf);
    cinfo.derived='hit';times.collect=performance.now()-tCollect;times.cls=0;
    return finishP({key,vd,half,edit,cls,dist,region,child,times,combo,cls4,occFull,occHalf,thin,prepInfo:{worker:prep.stats.worker>0&&prep.stats.local===0,jobs:prep.stats,cache:cinfo}});
   }
   // n733: no value-range marks: the classification for a value-range segment reads the same grid as the texture.
   const job=prep.cls({src:ownBuffer(small.data),dims:small.dims,calib:vd.calibration,editDescs:ed?ed.descs:[],editSourceDims:ed?ed.sourceDims:small.dims,regionItems,order,state,childItems,
    brickDimsFull:vd.brickDims,brickDimsHalf:half?half.brickDims:null,mask:comboMask,maskField:{band:PART_FIELD.band,sigma:PART_FIELD.sigma,margin:PART_FIELD.margin,pad:PART_FIELD.pad},maskMemo:[...maskMemoStore.values()]},(a,b)=>onProgress({phase:'dist',done:a,total:b}));
   times.collect=performance.now()-tCollect;
   const cj=await job;alive();
   for(const e of cj.maskMemo||[]){maskMemoStore.delete(e.key);maskMemoStore.set(e.key,e)}let mmB=0;for(const e of maskMemoStore.values())mmB+=e.block?e.block.byteLength:0;for(const k of maskMemoStore.keys()){if(mmB<=MASK_MEMO_BYTES)break;mmB-=maskMemoStore.get(k).block?.byteLength||0;maskMemoStore.delete(k)} // an earlier change (3): what the mask smoothing made, kept for the next preparation (vr-volume-prep.js smoothEditMaskMemoOf)
   for(const w of cj.warnings||[])console.error('VR preparation:',w);
   if(cj.child?.dropped)console.warn('VR preparation: '+cj.child.dropped+' child segment(s) beyond the 255th are not drawn in VR (the child look-up table has 255 rows)'); // never silently
   small.data=new Uint8Array(cj.src);
   if(cj.body)vd.data=new Uint8Array(cj.body); // n731: the source grid came back by transfer
   const edit={dims:editDims,data:cj.edit.data||null,active:cj.edit.active|0,maskOnly:cj.edit.maskOnly|0};
   // mask-only occupancy into the B channel of both grids' bricks (the HU path skips empty bricks again)
   writeBrickOccupancy(vd.bricks,cj.occFull);if(half)writeBrickOccupancy(half.bricks,cj.occHalf);
   times.cls=performance.now()-t0;
   const cls=cj.cls,dist=cj.dist,region={dims:editDims,...cj.region},child=cj.child||null;
   const combo=cj.combo?{data:cj.combo,mask:comboMask,dims:small.dims}:null,cls4=cj.cls4||null;
   return finishP({key,vd,half,edit,cls,dist,region,child,times,combo,cls4,occFull:cj.occFull,occHalf:cj.occHalf,thin:(cj.thin||[]).map(t=>({si:t.si,idx:t.idx,lo:+state[order[t.si]].min,hi:+state[order[t.si]].max})),prepInfo:{worker:prep.stats.worker>0&&prep.stats.local===0,jobs:prep.stats,cache:cinfo}});
   }finally{prep.dispose();if(track&&activePrep===prep)activePrep=null}
}

// classification bytes for the 3D position-comment markers of the PC / iPad view (comment-3d.js), the same data and rule as VR's
// hidden test. Only vd (<= 256 grid, no bricks) -> edit mask -> cls (no distance field / regions); reuses the VR preparation when it is ready
// for the same key. State handling (one build at a time, 250 ms debounce, volume cached per series + filter, failures retried, previous
// result kept while rebuilding) is hidden-cls-state.js. hiddenClsFor(onReady) -> {cls,dims,halfExt} or null; onReady fires when it changed.
const hiddenVolumeKey=()=>{const v=gpuVolumeTarget();return v?.series?v.series.id+'|'+(v.filterSignature||''):''};
const hiddenClsKey=()=>{ // what the bytes depend on: the data, and per segment its range / shown state / edits
 const segs=SEGMENT_PRESET_ORDER.map(k=>{const g=segmentState[k]||{},st=segmentEditState[k]||{};
  return [g.active?1:0,g.enabled?1:0,g.min,g.max,st.revision|0,segmentHasProcessedMask(k)?idOf(st.baseRuns):0,idOf(st.keepRuns),idOf(st.excludeRuns),segmentSourceSignature(k)].join(',')});
 return [hiddenVolumeKey(),gpuSegmentOrder().join('>'),...segs].join('|');
};
const hiddenMgr=createHiddenClsManager({
 volumeKey:hiddenVolumeKey,segKey:hiddenClsKey,
 loadVolume:async()=>{const v=gpuVolumeTarget();if(!v?.sourceBacked||!v.series){const e=new Error('no source-backed volume');e.permanent=true;throw e}return buildVolumeData(pageInputs,256,null,{noBricks:true})},
 buildCls:vd=>{
  const m=buildEditMask(vd.dims),edit={dims:vd.dims,data:m.activeMask?m.data:null,active:m.activeMask|0,maskOnly:m.maskOnly|0};
  return{cls:buildClsData(vd,vd.calibration,edit,segmentState,gpuSegmentOrder()),dims:vd.dims,halfExt:vd.halfExt};
 },
});
export function hiddenClsFor(onReady=()=>{}){
 if(prepared&&prepared.key===vrDataKey()&&!(eventModeOn()&&SEGMENT_PRESET_ORDER.some(k=>segmentState[k]?.active&&!segmentState[k].enabled))){const P=prepared;return{cls:P.cls,dims:(P.half||P.vd).dims,halfExt:P.vd.halfExt}}
 return hiddenMgr.get(onReady);
}
export function releaseHiddenCls(){hiddenMgr.release()}
// ---- 「体験会用データを準備」 (settings > cache, event-prepare-ui.js) ----
// Is the standard VR data of practice level `id` on the device completely? The standard alias of the level, both entries it points at and (a filtered level) the browser's filtered 3D volume of the same data and filter.
export async function standardLevelCached(id,{local=false}={}){
 try{
  const cache=await volumeCache();if(!cache||!globalThis.crypto?.subtle)return false;
  const pk=await vrPracticeKey(id,{local});if(!pk)return false;
  const head=await cache.lookup(pk);if(!head||!head.info?.standard)return false;
  const al=await vrAliasLoad(cache,pk);if(!al)return false;
  const [v,d]=await Promise.all([cache.lookup(al.keyV),cache.lookup(al.keyD)]);if(!v||!d)return false;
  if(v.info?.filter){const same=x=>JSON.stringify(x??null),all=await cache.list();
   if(!all.some(e=>e.complete&&e.info?.kind==='volume'&&same(e.info.dataset)===same(v.info.dataset)&&e.info.filter===v.info.filter))return false}
  return true;
 }catch{return false}
}
// The page has just opened practice level `id` from its built-in project (the caller waited until the page was quiet): build its finished VR data, wait until every save has finished (no save is cut), and say whether the
// standard entries are all on the device. -> {ok, why?: 'capacity' | 'failed'}. The data is released afterwards (one level in memory at a time).
const VR_PREPARE_SAVE_MS=10*60*1000;
export async function prepareStandardLevel(id,onProgress=()=>{}){
 try{
  const t0=Date.now();releaseVrPrepared();
  await prepareVrData(onProgress,{fresh:true,sliceMs:12}); // sliceMs: the slice reading gives the main thread back every ~12 ms (as in a switch)
  try{onProgress({phase:'save',done:0,total:0})}catch{} // the page's modal says "saving" from here (a report only)
  try{await withTimeout(vrStoreChain.p,VR_PREPARE_SAVE_MS,'save')}catch(e){console.warn('VR data cache: the saves of the preparation did not finish',e)}
  const bad=()=>[...storeStatus.map.values()].find(s=>s.at>=t0&&(s.state==='failed'||s.state==='skipped'));
  // the page's own save of its filtered 3D volume may still be finishing: wait for it a while (unless one of the VR saves has already failed)
  for(let i=0;i<300;i++){if(await standardLevelCached(id))return{ok:true};if(bad())break;await new Promise(r=>setTimeout(r,300))}
  if(await standardLevelCached(id))return{ok:true};
  const w=bad();return{ok:false,why:w&&(w.state==='skipped'||/quota|space/i.test(w.error||''))?'capacity':'failed'};
 }catch(e){console.warn('VR data preparation failed',e);return{ok:false,why:'failed'}}
 finally{releaseVrPrepared()}
}
// page panel: progress while preparing, then the start button (a click, so
// the session may start)
export function showPreparePanel({language='ja',mode='vr',onStart,onStep=()=>{}}){
 const ja=language==='ja';document.getElementById('vr-prepare-panel')?.remove();
 const panel=document.createElement('div');panel.id='vr-prepare-panel';
 Object.assign(panel.style,{position:'fixed',left:'50%',top:'50%',transform:'translate(-50%,-50%)',zIndex:'10000',background:'#141c24f2',color:'#fff',padding:'20px 24px',borderRadius:'14px',width:'min(92vw,440px)',font:'15px system-ui,sans-serif',boxShadow:'0 8px 30px #0008'});
 panel.innerHTML='<strong style="font-size:18px"></strong><div class="ph" style="margin:12px 0 6px;color:#cfe3f0"></div><div style="height:10px;background:#26313b;border-radius:5px;overflow:hidden"><div class="bar" style="height:100%;width:0;background:#2d6cdf"></div></div><div class="tm" style="margin-top:10px;color:#9fb3c3;font-size:13px;white-space:pre-line"></div><div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px"><button type="button" class="cancel"></button><button type="button" class="start" disabled></button></div>';
 const q=c=>panel.querySelector(c),names=ja?{copy:'3D画面から写す',read:'データ読み込み',cache:'保存済みVR用データを読込',half:'256³を作成',mask:'加工マスク',cls:'判定用データ',dist:'距離場'}:{copy:'Copy from the 3D view',read:'Reading data',cache:'Reading the saved VR data',half:'Building 256³',mask:'Processing mask',cls:'Classification',dist:'Distance field'};
 q('strong').textContent=(mode==='ar'?'AR':'VR')+(ja?'の準備':' preparation');q('.cancel').textContent=ja?'閉じる':'Close';q('.start').textContent=mode==='ar'?(ja?'ARを開始':'Start AR'):(ja?'VRを開始':'Start VR');
 Object.assign(q('.start').style,{background:'#2d6cdf',color:'#fff',border:'0',borderRadius:'8px',padding:'10px 18px',fontSize:'16px'});Object.assign(q('.cancel').style,{background:'#26313b',color:'#fff',border:'0',borderRadius:'8px',padding:'10px 14px'});
 const order=['read','half','mask','cls','dist'],allPhases=['copy','cache',...order];
 q('.cancel').onclick=()=>{panel.remove();onStep({step:'closed'})};
 q('.start').onclick=()=>{q('.start').disabled=true;panel.remove();onStart()}; // onStart shows the busy state at once (the session request follows)
 // the preparation runs in the central progress modal; the panel shows up when it is ready (timings, start button) or failed
 panel.style.display='none';document.body.append(panel);
 const title=q('strong').textContent,done_=()=>{setBusySlot('vr',false);panel.style.display=''};onStep({step:'prepare',text:''});
 setBusySlot('vr',true,{label:title});
 const report=({phase,done,total})=>{const lab=names[phase]+(phase==='read'||phase==='copy'?' '+done+' / '+total:phase==='cache'&&total?' '+Math.round(done*100/total)+' %':'');onStep({step:'prepare',text:lab});q('.ph').textContent=lab;const i=Math.max(0,order.indexOf(phase==='copy'?'read':phase)),f=(i+((phase==='read'||phase==='copy')&&total?done/total:0))/order.length;q('.bar').style.width=Math.round(f*100)+'%';reportBusyProgress('vr',f,1,q('.ph').textContent)};
 prepareVrData(report).then(async p=>{
  try{
  q('.bar').style.width='100%';
  // upload, compile and wait on the GPU before the session (skipped when already prepared for this data)
  let g=gpuPrepared&&gpuPrepared.key===p.key&&(mode!=='ar'||gpuPrepared.alpha)?gpuPrepared:null; // one preparation for both modes
  if(!g){q('.ph').textContent=ja?'GPU の準備（転送・コンパイル）':'Preparing the GPU (upload, compile)';onStep({step:'prepare',text:q('.ph').textContent});reportBusyProgress('vr',1,1,q('.ph').textContent);g=await prepareVrGpuOnce(p,mode)}
  q('.ph').textContent=ja?'準備ができました':'Ready';
  const gpuLine=g?.times?((ja?'GPU: ':'GPU: ')+(g.times.total/1000).toFixed(1)+' s'):'';
  q('.tm').textContent=allPhases.filter(k=>p.times[k]!=null).map(k=>names[k]+': '+(p.times[k]/1000).toFixed(1)+' s').concat(gpuLine?[gpuLine]:[]).concat(vrCacheText(ja)?[vrCacheText(ja)]:[]).join('\n');
  }catch(e){console.error(e);done_();onStep({step:'failed'});q('.ph').textContent=(ja?'準備に失敗: ':'Preparation failed: ')+String(e.message||e);return}
  done_();onStep({step:'ready'});q('.start').disabled=false;q('.start').focus();
 },e=>{console.error(e);done_();onStep({step:'failed'});q('.ph').textContent=(ja?'準備に失敗: ':'Preparation failed: ')+String(e.message||e)});
}

// ---- stage 2 of the sample pairs: the entry points of the partner volume (the menu of stage 3 calls these). The session of startVrView registers its side in pairHost ({ready, bind, unbind, shown}).
// startPair(id, dir): reads the partner of practice dataset `id` (data-load.js: sample-pairs.json -> index.json / .vrlab / slices; nothing is read before this call) and shows it beside the primary.
// startPairFromFiles({files, projectBytes}): the same from the partner's DICOM Files and the bytes of its .vrlab (what startPair loads; a check feeds synthetic ones). stopPair(): lets it go (also ends a read / preparation in flight).
// All three return quickly when there is no running session with data: { ok: false, reason: 'no-session' }. Result: { ok, reason?, error?, unsupported? } (unsupported = what the partner's .vrlab holds that its raw data cannot show: vr-pair-data.js unsupportedOf).
let pairHost=null,pairJob=null,pairGen=0;
export const pairStatus=()=>pairJob?{id:pairJob.id,dir:pairJob.dir,status:pairJob.status,error:pairJob.error,shown:!!pairHost?.shown()}:null;
export function stopPair(){const job=pairJob;pairJob=null;if(job){job.status='stopped';try{job.prep?.dispose()}catch{}}try{pairHost?.unbind(job)}catch(e){console.warn('partner volume: release failed',e)}}
const newPairJob=(id,dir)=>{stopPair();const job={id,dir,gen:++pairGen,status:'reading',error:'',prep:null,pt:null};pairJob=job;return job};
const pairCancelled=e=>/(^|\s)cancelled$/.test(String(e?.message)); // 'cancelled' (the read / bind) and 'VR preparation cancelled' (a worker ended by stopPair): not failures
const pairFailed=(job,e)=>{if(pairCancelled(e))return{ok:false,reason:'cancelled'};console.warn('partner volume:',e);if(pairJob===job){job.status='failed';job.error=String((e&&e.message)||e).slice(0,80)}return{ok:false,reason:'failed',error:String((e&&e.message)||e).slice(0,80)}};
async function pairRun(job,files,projectBytes,onProgress){
 const live=()=>pairJob===job&&!!pairHost?.ready();
 try{
  const series=groupSeries(await parseFiles(files))[0];if(!series)throw new Error('the partner has no readable series');
  if(!live())return{ok:false,reason:'cancelled'};
  const {project,files:pf}=unpackProject(projectBytes),prim=gpuVolumeTarget()?.series;if(!prim)throw new Error('VR: open a DICOM series first');
  const inp=partnerInputs({project,files:pf,series,unitsPerMm:unitsPerMmOfSeries(prim),eventMode:true}); // real size next to the primary; every segment the partner has is prepared (event mode: active counts as available), shown or not follows the primary at run time
  job.status='preparing';job.onStage?.('prepare');
  const P2=await prepareVrDataFrom(inp,{key:'pair|'+series.id,fresh:false,aliasId:null,track:false,onProgress,sliceMs:4,prefetch:null,deferBody:true,maxDim:256,dropped:()=>pairJob!==job||job.status==='stopped',onPrep:p=>{job.prep=p}}); // 256: the partner is drawn from its 256 grid only (bindPair), so no 512 grid is read / built for it
  if(!live())return{ok:false,reason:'cancelled'};
  job.status='binding';job.onStage?.('upload');await pairHost.bind(job,P2,inp,series);job.status='shown';
  return{ok:true,unsupported:inp.unsupported};
 }catch(e){return pairFailed(job,e)}
}
export async function startPairFromFiles({files,projectBytes,id='',dir='',onProgress=()=>{},onStage=null}){
 if(!pairHost?.ready())return{ok:false,reason:'no-session'};
 const job=newPairJob(id,dir);job.onStage=onStage;
 return pairRun(job,files,projectBytes,onProgress);
}
export async function startPair(id,dir='',{onProgress=()=>{},onRead=null,onStage=null}={}){ // onRead(done,total): the partner's slices read; onStage(name): 'load' | 'prepare' | 'upload' (the stages of the load board)
 if(!pairHost?.ready())return{ok:false,reason:'no-session'};
 const job=newPairJob(id,dir),live=()=>pairJob===job;job.onStage=onStage;
 try{
  onStage?.('load');
  const found=(await findSamplePartners(id)).find(p=>!dir||p.dir===dir);if(!live())return{ok:false,reason:'cancelled'};if(!found){pairJob=null;return{ok:false,reason:'no-partner'}}
  job.dir=found.dir;
  const [files,projectBytes]=await Promise.all([loadSamplePartnerFiles(found,onRead?{onProgress:onRead}:undefined),loadSamplePartnerProject(found)]);if(!live())return{ok:false,reason:'cancelled'};
  return await pairRun(job,files,projectBytes,onProgress);
 }catch(e){return pairFailed(job,e)}
}
let running=null;
// lets the headset draw the menu (a status line) before a long synchronous step; falls back after 250 ms when no frame comes
const nextFrames=(session,n=2)=>new Promise(res=>{let left=n;const t=setTimeout(res,250),tick=()=>{if(--left<=0){clearTimeout(t);res()}else session.requestAnimationFrame(tick)};try{session.requestAnimationFrame(tick)}catch{clearTimeout(t);res()}});
// mode 'vr': own background; 'ar': immersive-ar passthrough on
// Quest, no background drawn and the clear is transparent
// where the trigger records a VR point: 'section' (the face of a section, default) or 'surface' (the first tissue surface); remembered
// while the page lives, not saved
let vrPointMode='surface'; // default 表面 (not persisted; kept while the page lives)
// 体験会モード (event-fresh.js): a new practice dataset / the menu's 最初の状態に戻す: the modes this module keeps for the next session go back to their start (every segment normal, point place 表面, no screenshots of the last visitor)
const onEventFresh=()=>{for(const k of Object.keys(segMode))delete segMode[k];vrPointMode='surface';shots.length=0;try{saveSettings(resetEventViewSettings(loadSettings()))}catch{}};
if(typeof document!=='undefined'){document.addEventListener('vrl-event-fresh',onEventFresh);
 // this module is loaded lazily: a practice dataset opened (and its fresh start announced) BEFORE it came in must not leave the last visitor's view settings in place (event-fresh.js counts the starts)
 if(eventModeOn()&&(globalThis.__vrlEventFreshCount|0)>0)onEventFresh()} // a board the last visitor pinned in place (grip) follows the head again
// the point menu's 「コメント」 (a hidden text field; the Quest system keyboard in an immersive session is unverified): off unless localStorage vrl-vr-point-comment is '1'
const VR_POINT_COMMENT=(()=>{try{return localStorage.getItem('vrl-vr-point-comment')==='1'}catch{return false}})();
// Opt-in, session-local refresh-rate comparison. Never writes saved preferences.
// A native request being accepted does not mean the display actually switched.
function createRate90to72(session,log,{owned,fixed,ar}){
 const holdMs=3000,observeMs=10000,reported=()=>session.frameRate;
 let phase='waiting',first=null,seen90=null,accepted=false,dropAt=null;
 let inFlight=false,manualWait=null,pendingManual=null;
 const state=(p,reason='')=>{phase=p;log('xrRate90to72','mode='+(ar?'ar':'vr')+' phase='+p+(reason?' '+reason:'')+' reported='+(reported()??'-'))};
 const active=()=>phase==='waiting'||phase==='hold'||phase==='drop';
 function cancel(reason){if(active())state('cancelled',reason)}
 session.addEventListener('visibilitychange',()=>{if(session.visibilityState!=='visible')seen90=null});
 function flushManual(){
  if(manualWait!==null){clearTimeout(manualWait);manualWait=null}
  const submit=pendingManual;pendingManual=null;
  if(submit&&owned())submit();
 }
 function manual(submit){
  cancel('menu');pendingManual=submit; // newest click wins; no additional probe request can follow
  if(!inFlight){flushManual();return}
  // Let the outstanding native request settle first, but a hung promise
  // must not prevent manual use. WebXR sets the most recent target at call time.
  manualWait??=setTimeout(flushManual,300);
 }
 session.addEventListener('end',()=>{pendingManual=null;flushManual();cancel('ended')},{once:true});
 async function request(hz,p){
  if(!owned()||!fixed()||phase!==p)return;
  inFlight=true;
  log('xrRate90to72','request='+hz+' reported='+(reported()??'-'));
  try{
   await session.updateTargetFrameRate(hz);
   if(owned()&&phase===p){
    log('xrRate90to72','accepted='+hz+' reported='+(reported()??'-'));
    accepted=true;
   }
  }catch(err){if(owned()&&phase===p)state('rejected'+hz,err?.name||'unknown')}
  finally{inFlight=false;flushManual()}
 }
 function start(){
  if(phase!=='waiting'||!owned())return;
  if(!fixed()){state('auto');return}
  const rates=Array.from(session.supportedFrameRates||[]);
  if(typeof session.updateTargetFrameRate!=='function'||!rates.includes(90)||!rates.includes(72)){state('unsupported');return}
  state('hold','holdMs='+holdMs);
  void request(90,'hold');
 }
 function afterDraw(now){
  if(!active()||!owned())return;
  if(!fixed()){cancel('auto');return}
  if(phase==='drop'){
   if(accepted&&reported()===72)state('confirmed','observedMs='+Math.round(now-dropAt));
   else if(now-dropAt>=observeMs)state('unobserved72');
   return;
  }
  if(phase!=='hold'||session.visibilityState!=='visible')return;
  first??=now;
  if(accepted&&reported()===90&&seen90===null){
   seen90=now;log('xrRate90to72','observed=90 msAfterFirstDraw='+Math.round(now-first));
  }
  if(reported()!==90)seen90=null;
  if(seen90!==null&&now-seen90>=holdMs){
   dropAt=now;accepted=false;state('drop','afterDrawMs='+Math.round(now-first));
   void request(72,'drop');
  }else if(seen90===null&&now-first>=observeMs)state('unobserved90');
 }
 function label(ja){
  const labels={
   waiting:['開始準備中','Waiting to start'], hold:['90 Hz を確認中・初回描画から3秒待機','Checking 90 Hz; wait 3 s from first draw'],
   drop:['72 Hz を要求・端末報告待ち','72 Hz requested; waiting for reported rate'],
   confirmed:['72 Hz への切替を確認済み','Switch to reported 72 Hz confirmed'], auto:['対象外：画質が自動','Unavailable in Auto quality'],
   unsupported:['対象外：90 Hz / 72 Hz 両方の対応が必要','Requires support for both 90 Hz and 72 Hz'],
   cancelled:['自動切替を中止','Automatic change cancelled'], rejected90:['90 Hz の要求を端末が拒否','90 Hz request rejected'],
   rejected72:['72 Hz の要求を端末が拒否','72 Hz request rejected'], unobserved90:['端末報告 90 Hz を確認できず・切替なし','90 Hz unconfirmed; no 72 Hz request'],
   unobserved72:['切替後の端末報告 72 Hz を確認できず','72 Hz not confirmed by device'],
  };
  return '90→72 Hz '+(ja?'試験：':'test: ')+labels[phase][ja?0:1];
 }
 return {start,afterDraw,cancel,manual,label,get phase(){return phase}};
}
export async function startVrView({language='ja',mode='vr',rate90to72=false,zoomNoiseLog=false,onStep=()=>{}}={}){
 if(running||ctCacheImmersiveRequests)return;
 const step=(n,detail)=>{try{onStep(n,detail)}catch(e){console.warn(e)}}; // 'session' (asking the headset) / 'in-session' (it exists) / 'ended' - the page shows the matching feedback
 // Own only acquired resources until the normal session end handler is complete.
 const startupStops=[],startupAdd=fn=>{startupStops.push(fn);return fn},startupSafe=fn=>{try{fn()}catch{}};
 let startupRenderer=null,startupSession=null,startupGpu=null,startupHanded=false,startupEmitted=false,resumeStartupCache=false;
 try{
 const ja=language==='ja',settings=loadSettings();settings.diag=0;settings.editDiag=0;settings.clsDiag=0;settings.distDiag=0;settings.boxDiag=0;settings.skipDiag=effectiveFlag('vrNoSkip',false)?0:1;
 const vrWindow={c:+wc.value||0,w:Math.max(1,+ww.value||1)}; // VR-local CT window: starts from the app's sliders, not written back
 // a renderer prepared on the page (textures uploaded, programs compiled) is reused; otherwise a fresh one
 let gpu=gpuPrepared&&gpuPrepared.key===vrDataKey()&&(mode!=='ar'||gpuPrepared.alpha)?gpuPrepared:null;if(gpu)gpuPrepared=null;else disposeGpuPrepared(); // the page's preparation is the same for both modes (an AR session takes it when its context has the alpha channel);: let (the page-prepared assets are let go once the session holds them)
 const ar=mode==='ar',renderer=gpu?.renderer||new THREE.WebGLRenderer({antialias:false,alpha:ar,preserveDrawingBuffer:false});
 startupRenderer=renderer;startupGpu=gpu;
 renderer.setPixelRatio(1);renderer.setSize(8,8,false);renderer.xr.enabled=true;try{const g=renderer.getContext();maxTex3dKnown||(maxTex3dKnown=g.getParameter(g.MAX_3D_TEXTURE_SIZE)||0)}catch{} // the limit from the session's own context (see maxTexture3D)
 renderer.xr.setReferenceSpaceType('local-floor');
 if(!gpu){Object.assign(renderer.domElement.style,{position:'fixed',left:'0',top:'0',width:'1px',height:'1px',opacity:'0',pointerEvents:'none'});document.body.appendChild(renderer.domElement)}
 const sessionAt=performance.now();let firstDrawMs=-1;
 const zoomTrace=zoomNoiseLog===true?createZoomNoiseTrace(sessionAt,mode==='ar'?'ar':'vr'):null;
 // the part-cut log (vr-part-log.js): a row a second and an event at each step of a cut-out and of the bakes; a string appended to a ring buffer, never a GPU read, never throws
 const partLog=createPartLog();partLog.setMeta({build:previewLogBuild,startedAt:Date.now(),ua:globalThis.navigator?.userAgent||'',mode,language});
 const partHc=Number(globalThis.navigator?.hardwareConcurrency)||0,partPoolN=partPoolWorkersOf(partHc);partLog.setMeta({cpu:{hc:partHc,pool:partPoolN}}); // P5 / P2: the device's cores and the workers of the part pool made from them (the log's header)
 // P5: the page's long tasks (PerformanceObserver 'longtask', where the browser has it): counted for the once-a-second row (lt = count/ms), one event each from 100 ms
 // C (measurement only): ltMark(name) writes a step name and the time into a ring of 32 (two stores, nothing made); a long task's event says when it STARTED (at=, s from the session start), the last mark before
 // that (after=name+ms: the step that ended / the frame that began just before it) and the marks inside it (in=: the steps that ran in it)
 const LT_RING=32,ltMarkN=new Array(LT_RING).fill(''),ltMarkT=new Float64Array(LT_RING);let ltMarkI=0;
 const ltMark=n=>{ltMarkN[ltMarkI]=n;ltMarkT[ltMarkI]=performance.now();ltMarkI=(ltMarkI+1)%LT_RING};
 const ltWhere=(t0,t1)=>{let bi=-1,inn='';for(let k=1;k<=LT_RING;k++){const i=(ltMarkI-k+LT_RING)%LT_RING;if(!ltMarkN[i])break;const t=ltMarkT[i];if(t>t0&&t<=t1)inn=ltMarkN[i]+(inn?','+inn:'');else if(t<=t0){bi=i;break}}
  return ' at='+((t0-sessionAt)/1000).toFixed(2)+'s after='+(bi>=0?ltMarkN[bi]+'+'+Math.round(t0-ltMarkT[bi])+'ms':'-')+(inn?' in='+inn:'')};
 let ltN=0,ltMs=0,ltObs=null;try{if(globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')){ltObs=new PerformanceObserver(l=>{for(const e of l.getEntries()){ltN++;ltMs+=e.duration;if(e.duration>=100)partLogEv('long','ms='+Math.round(e.duration)+ltWhere(e.startTime,e.startTime+e.duration))}});const obs=ltObs;startupAdd(()=>obs.disconnect());ltObs.observe({type:'longtask'})}}catch{ltObs=null}
 // N0 (diagnostic, the 詳細 tab, off at the start of every session, never saved): the body / a part (by its uid) left out of the drawing; the once-a-second row says which (n0=)
 const n0={body:false,parts:new Set()},n0Text=()=>(n0.body?['body']:[]).concat([...n0.parts].map(u=>'u'+u)).join(',')||'-';
 let partLogSnap=()=>null,partLogDims=''; // partLogSnap: the parts' state for the row (assigned by the `part` block)
 const partLogEv=(name,detail)=>{ltMark(name);try{partLog.event(performance.now()-sessionAt,name,detail)}catch{}};
 const partLogRow=o=>{try{const g=half||vd,d=g?.dims?Array.from(g.dims).join('x'):'';if(d&&d!==partLogDims){partLogDims=d;partLog.setMeta({dims:d});partLogEv('data','dims='+d)}partLog.row(performance.now()-sessionAt,{...o,...partLogSnap()})}catch{}};
 const partLogFinish=()=>{try{lastPartLog=partLog;localStorage.setItem(PART_LOG_KEY,partLog.text())}catch{}};
 // requestSession must run inside the click; the texture is built afterwards
 // while the headset shows progress
 let session;
 // DOM idle deadlines do not describe the immersive compositor. Freeze
 // recovery before requesting a session and keep it off while XR is active.
 ctCacheImmersiveRequests++;
 try{
  try{stopCtCacheRecovery();step('session');session=startupSession=await navigator.xr.requestSession(ar?'immersive-ar':'immersive-vr',{optionalFeatures:['local-floor','hand-tracking']})}
  finally{ctCacheImmersiveRequests--}
 }catch(e){
  if(gpu){gpuPrepared=gpu;startupRenderer=null;startupGpu=null}
  resumeStartupCache=true;throw e
 }
 const ownsSession=()=>running?.session===session;
 const requestNormalExit=()=>{zoomTrace?.userExit(performance.now());return session.end()};
 running={session};setShadeAutoPageHeld(true);vrHold(true);step('in-session');startupEmitted=true;if(ar)emit('ar-start');else emit('vr-start');
 const scene=new THREE.Scene();scene.background=ar?null:BG.clone();
 const background=makeBackground();if(ar){background.visible=false;renderer.setClearColor(0x000000,0)}else{scene.add(background);renderer.setClearAlpha(1)} // a VR session on the page's renderer with an alpha channel clears opaque, as on one without (three.js' default clear alpha is 0 there)
 // AR only: in-session switch passthrough <-> "VR view" (opaque background drawn instead of the transparent clear; nothing else is touched). A new session starts as passthrough.
 const vt=createViewToggle(ar),applyView=()=>{if(!vt.canToggle)return;const on=vt.vrView;scene.background=on?BG.clone():null;background.visible=on;if(on)scene.add(background);else scene.remove(background);renderer.setClearColor(on?BG:0x000000,on?1:0)};
 const camera=new THREE.PerspectiveCamera(70,1,0.01,50);
 const L=ja?{ptT:'位置コメント（VR ポイント）',laserL:'レーザーの見た目',laserV:['線','帯・細','帯・太'],hrT:'ハンドのレーザー',hrV:['標準','指差し'],ptMode:'記録する場所',ptModeV:['断面','表面'],ptHelpSurf:['トリガーを短く押す：レーザーが最初に当たる組織の表面に記録／点に当てて選択','表面＝表示中のセグメントの境界（不透明度は無視。断面で切った面も表面）','記録は押した瞬間の場所。0.5秒以上押すと記録しません','スティックを動かした直後0.3秒は記録しません（その手のみ）','「VR ポイント N」で保存（2D画面の一覧に出ます。本文は「編集」で変えられます）'],ptDone:'記録しました：',ptHelp:['トリガーを短く押す：選んだ断面の組織の所に当てて記録（空気の所は記録しません）／点に当てて選択（長押し：移動・削除・色・距離）／押して2cm動かすと断面を動かす','記録は押した瞬間の場所。0.5秒以上押すと記録しません','スティックを動かした直後0.3秒は記録しません（その手のみ）','「VR ポイント N」で保存（2D画面の一覧に出ます。本文は「編集」で変えられます）'],ptDel:'この点を削除',ptUndo:'元に戻す',ptSel:'選択中の点：',ptNoSel:'点にレーザーを当ててトリガーで選択',ptDeleted:'点を削除しました（「元に戻す」で戻せます）',ptRestored:'点を元に戻しました',ptList:'位置コメント一覧',ptNone:'まだありません',realSize:'実寸（1倍）にする',scaleL:'拡大率',realSizeNo:'実寸にできません（30cm超）',title:'Virtual Rodent Lab',tabs:['表示','断面','スライス','画質','詳細','解析','位置','HU線','データ'],anT:'解析結果（体積）',anNone:'解析結果はありません（2D/3D画面の体積解析で作成し、表示中のものがVRに入ります）',anTotal:'合計',anPage:'ページ',lbSize:'ラベルの大きさ',lbSizeV:['小','中','大'],lbOv:'ラベルの重なり',lbOvV:['消さない','常に消す','15枚以上で消す'],stkT:'スティック短押し（断面なし）',stkV:['領域の色','ラベル'],lbReset:'ラベルを元の位置に戻しました',lbMoveHelp:['ピン留めしたラベルをレーザーで指し、トリガーを押したまま動かすと移動できます','動かさずに短く押すとピンを外し、0.5 秒長押しすると元の位置に戻ります（位置は保存されます）'],lbHide:'ラベルの隠れ方',lbHideV:['実際に隠す','薄くする'],win:'断面に映すCT画像の設定（アプリ側の値は変わりません）',winHelp:'スライダーは10 HU単位、−／＋は10 HUずつ（押し続けると加速）',airL:'透明にするCT値',airHelp:'この値以下のスライスは透明（−500：空気／−50：脂肪まで）',wcL:'ウィンドウ中心',wwL:'ウィンドウ幅',pApp:'アプリの値',pFull:'全範囲',pBone:'骨',pSoft:'軟部',follow:'ついて来る',fixed:'固定',menuPos:'メニューの位置',menuKey:'A/X：短く＝よく使う（リング）、長押し＝メニューの開閉',menuGrab:'メニュー・操作方法・HU分布・HU線の板を指してグリップ＝移動（固定に）',helpT:'操作方法',helpModes:['非表示','ついて来る','固定'],helpBasic:['グリップ：ボリュームをつかんで動かす・向きを変える','両手でグリップ：拡大・縮小','トリガー（短く）：点を記録／点を選択（点を長押し：移動・削除・色・距離）','A／X：短く＝よく使う（リング）、長押し＝メニュー','B／Y：断面を出す（長押しで追加）','スティック押し：短く＝スライス透明（断面がないときは領域の色またはラベルの表示／非表示。解析タブで選択）／長押し＝枠を隠す／戻す','メニューを指してグリップ：メニューを移動'],helpSec:['枠の中ならどこでも：トリガーで選択／押したまま動かして移動・回転','スティック上下：選んだ断面をスクロール','点を長押し：移動・削除・色・距離のリング','B／Y：断面の表示／非表示（長押しで追加）','トリガー（短く）：断面や組織に点を記録／点に当てて選択','スティック押し：短く＝スライス透明（断面がないときは領域の色またはラベルの表示／非表示。解析タブで選択）／長押し＝枠を隠す／戻す','A／X：短く＝よく使う（リング）、長押し＝メニュー'],helpMenu:'トリガー：メニューのボタン・スライダー',close:'閉じる',badge:'X：よく使う／長押し：メニュー',wheelEdit:'よく使う（リング）を設定',wheelT:'よく使う（リング）の項目',wheelHelp:'1＝上、時計回り。スロットを選んでから項目を押す',wheelEmpty:'空き',wheelPrev:'◀ 前へ',wheelNext:'次へ ▶',wheelClear:'空にする',wheelReset:'既定に戻す',back:'戻る',wheelNoMode:'断面モード／表面モードがありません（切り替えられません）',ptMove:'移動',ptDelete:'削除',ptComment:'コメント',modeNow:'記録する場所：',modeHint:'（A/X のリングで切り替え）',undoDone:'元に戻しました',undoFail:'元に戻せませんでした',undoNone:'戻す操作はありません',ptMoved:'点を移動しました（「元に戻す」で戻せます）',ptMoveHint:'移動中：置きたい所でトリガー（A/X で取り消し）',ptDist:'距離',ptDistHint:'終点のポイントを選んでください',ptDistStart:'始点を選びました：',ptDistDone:'距離を追加しました（「元に戻す」で戻せます）',ptDistExists:'この2点の距離はすでにあります',ptDistCancel:'距離の測定をやめました',ptDistSame:'始点とは別のポイントを選んでください',ptDistRefused:'これ以上距離を追加できません',ptDistOther:'別のシリーズのポイントとは測れません',ptDistOtherPair:'別のデータの点とは測れません（並べた位置は実際の位置関係ではありません）。同じデータの点を選んでください',ptDistHintPair:'終点のポイントを選んでください（{name}の点）',pairSecOwn:'断面{n}：{name} に付きました',pairMainName:'もとのデータ',
   seg:'セグメント',segModes:['通常','簡易','非表示'],noSeg:'表示中のセグメントがありません（アプリで閾値を設定）',home:'正面に戻す',clsD:'事前計算（診断）',distD:'距離場（診断）',skipD:'空き領域スキップ',bench:'ベンチ（約 35 秒）',anBench:'解析の重さ（約 12 秒）',benchRun:'ベンチ中 ',benchHelp:'断面を動かし回転させながら、16.5/30 cm × 表示中／骨＋脂肪／骨のみ × 100%／50% の fps。終了後、VR を出た画面に結果が出ます',samples:'サンプル数／画素 ',samplesNote:'（覆う画素の平均、48×48で計測）',refineL:'表面の探索',refineV:['高速','精密'],editD:'加工マスク（診断）',editDv:['なめらか','ボクセル','オフ'],shot:'スクリーンショット',exit:'終了',
   sec:'断面',addPlane:'＋追加',planeN:'断面',clipOn:'切る',clipOff:'切らない',remove:'消す',maxPlanes:'断面は10枚までです',sliceWait:'高精細版を転送中のため、断面は少しお待ちください',byHelp:'B/Y：短く押す＝表示／非表示、長押し＝断面を追加',scrollHelp:['スティック上下：選んだ断面（一覧で色付き）を法線方向に動かします','何もない所でトリガーを押したまま動かすと、選んだ断面が動きます（枠は手の色で光ります）'],snapL:'選んだ断面を',snapModes:['軸位','冠状','矢状'],offOn:['オフ','オン'],cap:'キャップ',tint:'スライスの色付け',ctSh:'スライスの塗り',ctShV:['単色','CT濃淡'],ctBr:'濃淡の明るさ',ctCo:'濃淡のコントラスト',shRange:'濃淡の範囲',shT:'濃淡の範囲',shBtn:'濃淡',shHelp:'スライス画像を隠したとき（スライスの不透明度0%）の、断面の濃淡の範囲です。セグメントごとに、下限より暗く、上限より明るくなります。',shLower:'下限',shUpper:'上限',shReset:'自動に戻す',shNone:'表示中のセグメントがありません',cut:'切り取り',cutModes:['オフ','手前','片側'],flip:'向きを反転',cutHelp:['オフ：切らずにスライスだけ映します','手前：見ている側を消します（向きは自動）','片側：矢印の側を消します。「反転」で入れ替え'],sl:'スライス不透明度',sliceT:'スライス：',sliceClear:'透明',labelT:'ラベル：',regColT:'領域の色：',labelHid:'非表示',labelShow:'表示',
   handR:'右',handL:'左',secHelp:'枠の細い線・番号札・何もない所（3Dに触れていない所）をトリガーで押したまま動かすと、断面が手に付いて動く（番号の下＝最後に動かした手）',secOff:'「オン」かB/Yボタンで断面を出します',
   r:'ボリューム解像度',auto:'自動',am:'自動の下限',amv:['最低 50%','最低 35%','最低 25%'],dt:'データ',q:'描画の細かさ',stp:'刻み',qv:['標準','粗め','最粗'],f:'周辺の簡略化',fv:['なし','中','強'],hz:'リフレッシュレート',diag:'診断',dv:['通常','箱のみ','ループ数','陰影なし','スキップなし'],
   hist:'HU分布',histTitle:'HU分布',histAuto:'自動',histApprox:'概算',histBusy:'計算中',histX:'HU値',histY:'ボクセル数',histYLog:'ボクセル数（対数）',histNone:'セグメント外',histEmpty:'データがありません',histLin:'線形',histLog:'対数',
   stHeld:'断面：動かしています',stFixed:'断面：固定中',stNone:'グリップでつかむ・両手で拡大縮小',preparing:'VRボリューム準備中… ',uploading:'画像をGPUへ転送中…（数秒止まって見えることがあります）',compiling:'描画の準備中…（もう少しで表示されます）',failed:'VR準備に失敗: ',shotDone:'スクリーンショットを撮りました（終了後にページで保存）',filtered:' フィルター適用',
   dataOwn:'ご自身のデータを開いているため、ここでは切り替えられません（練習データの時だけ使えます）',dataT:'データ',dataHead:'練習データを切り替える',dataHelp:'押してから、もう一度押すと切り替わります（今の断面・ポイント・ラベルは消えます。VRは続いたままです）',dataAgain:'もう一度',dataHint:'もう一度押すと切り替え（今の断面・ポイントは消えます）：',dataNone:'データを切り替えている間は選べません',
   sw:{saving:'VR用データを保存中',title:'データを読み込み中',failed:'読み込みに失敗しました',retry:'メニューの「データ」からもう一度選んでください',note:'経過 {s} 秒（VRは続いています。そのままお待ちください）',
    stages:{release:'前のデータを手放し中',load:'データを読み込み中',settle:'読み込みの仕上げ中',prepare:'VR用に変換中',compile:'描画の準備中',upload:'GPUへ転送中',bind:'表示します',refine:'高精細版を転送中（表示は続きます）',done:'完了'},
    phases:{copy:'3D画面から写す',read:'データ読み込み',cache:'保存済みのVR用データを読込',half:'256³を作成',mask:'加工マスク',cls:'判定用データ・距離場',dist:'距離場'}}}
  :{ptT:'Position comments (VR points)',laserL:'Laser look',laserV:['Line','Beam thin','Beam wide'],hrT:'Hand laser',hrV:['Standard','Pointing'],ptMode:'Record on',ptModeV:['Section','Surface'],ptHelpSurf:['Short trigger press: records on the first tissue surface the laser meets; laser on a point selects it','Surface = edge of a shown segment (opacity ignored; a face cut by a section counts)','The place is the one at the moment of the press; holding 0.5 s or more records nothing','No recording for 0.3 s after the thumbstick is moved (that hand only)','Saved as “VR point N” (shown in the 2D page list, where the text can be edited)'],ptDone:'Recorded: ',ptHelp:['Short trigger press: laser on the selected section records where it shows tissue (not on air); laser on a point selects it; press and move 2 cm drags the section','The place is the one at the moment of the press; holding 0.5 s or more records nothing','No recording for 0.3 s after the thumbstick is moved (that hand only)','Saved as “VR point N” (shown in the 2D page list, where the text can be edited)'],ptDel:'Delete this point',ptUndo:'Undo',ptSel:'Selected point: ',ptNoSel:'Point the laser at a point and pull the trigger to select',ptDeleted:'Point deleted (Undo brings it back)',ptRestored:'Point restored',ptList:'Position comments',ptNone:'None yet',realSize:'Real size (×1)',scaleL:'Scale',realSizeNo:'No real size (over 30 cm)',title:'Virtual Rodent Lab',tabs:['View','Section','Slice','Quality','Details','Analysis','Points','HU line','Data'],anT:'Analysis results (volume)',anNone:'No analysis results (made with the volume analysis on the page; the visible ones come into VR)',anTotal:'Total',anPage:'Page',lbSize:'Label size',lbSizeV:['Small','Medium','Large'],lbOv:'Label overlap',lbOvV:['Keep','Always hide','Hide at 15+'],stkT:'Stick click (no section)',stkV:['Region colours','Labels'],lbReset:'Label put back',lbMoveHelp:['Point at a pinned label and hold the trigger while moving it to place it elsewhere','Without moving: a short press unpins it, holding 0.5 s puts it back (the place is saved)'],lbHide:'Label occlusion',lbHideV:['Hide behind','Fade'],win:'The CT image shown on the sections (the app values are not changed)',winHelp:'Sliders step 10 HU; −/＋ move 10 HU (hold to speed up)',airL:'Transparent at or below',airHelp:'Slice is transparent at or below this value (−500: air, −50: fat too)',wcL:'Window centre',wwL:'Window width',pApp:'App values',pFull:'Full range',pBone:'Bone',pSoft:'Soft tissue',follow:'Follow',fixed:'Fixed',menuPos:'Menu position',menuKey:'A/X: short = quick ring, hold = open / close the menu',menuGrab:'Point at the menu, help, HU or HU line board, grip: move it (becomes Fixed)',helpT:'Controls',helpModes:['Hidden','Follow','Fixed'],helpBasic:['Grip: grab and turn / move the volume','Grip with both hands: scale','Trigger (short): record / select a point (hold on a point: move, delete, colour, distance)','A / X: short = quick ring, hold = menu','B / Y: show a section (long press: add)','Stick click: short = slice clear (no section: show / hide region colours or labels; choose in the Analysis tab), hold = hide / show frames','Point at the menu, grip: move it'],helpSec:['Anywhere in a frame: trigger selects, hold and move to slide / rotate','Thumbstick up / down: scroll the selected plane','Hold on a point: ring with move / delete / colour / distance','B / Y: show / hide sections (long press: add)','Trigger (short): records a point on a section or tissue; on a point selects it','Stick click: short = slice clear (no section: show / hide region colours or labels; choose in the Analysis tab), hold = hide / show frames','A / X: short = quick ring, hold = menu'],helpMenu:'Trigger: menu buttons and sliders',close:'Close',badge:'X: quick / hold: menu',wheelEdit:'Set quick ring items',wheelT:'Quick ring items',wheelHelp:'1 = top, clockwise. Pick a slot, then an item',wheelEmpty:'Empty',wheelPrev:'◀ Prev',wheelNext:'Next ▶',wheelClear:'Clear',wheelReset:'Defaults',back:'Back',wheelNoMode:'No section / surface mode item (the mode cannot be switched)',ptMove:'Move',ptDelete:'Delete',ptComment:'Comment',modeNow:'Record on: ',modeHint:' (switch in the A/X ring)',undoDone:'Undone',undoFail:'Could not undo',undoNone:'Nothing to undo',ptMoved:'Point moved (Undo brings it back)',ptMoveHint:'Moving: trigger where it goes (A/X cancels)',ptDist:'Distance',ptDistHint:'Pick the end point',ptDistStart:'Start set: ',ptDistDone:'Distance added (Undo removes it)',ptDistExists:'This pair already has a distance',ptDistCancel:'Distance measurement cancelled',ptDistSame:'Pick a point other than the start',ptDistRefused:'No more distances can be added',ptDistOther:'Cannot measure to a point of another series',ptDistOtherPair:'Cannot measure to a point of another dataset (the side-by-side places are not their real positions). Pick a point of the same dataset',ptDistHintPair:'Pick the end point (a point of {name})',pairSecOwn:'Section {n}: attached to {name}',pairMainName:'This data',
   seg:'Segments',segModes:['Normal','Simple','Hidden'],noSeg:'No segment shown (set thresholds in the app)',home:'Bring to front',clsD:'Precomputed (diag.)',distD:'Distance field (diag.)',skipD:'Skip empty space',bench:'Benchmark (about 35 s)',anBench:'Analysis cost (about 12 s)',benchRun:'benchmark ',benchHelp:'fps while a section sweeps and the volume turns: 16.5/30 cm × shown / bone+fat / bone only × 100% / 50%; the result is shown after leaving VR',samples:'samples / pixel ',samplesNote:' (mean over covered pixels, 48×48 probe)',refineL:'Surface search',refineV:['Fast','Exact'],editD:'Processing mask (diag.)',editDv:['Smooth','Voxel','Off'],shot:'Screenshot',exit:'Exit',
   sec:'Sections',addPlane:'+ Add',planeN:'Plane ',clipOn:'Clips',clipOff:'No clip',remove:'Remove',maxPlanes:'Up to 10 planes',sliceWait:'Cross-sections are available when the high-resolution grid has arrived',byHelp:'B/Y: press = show / hide, long press = add a plane',scrollHelp:['Thumbstick up / down moves the selected plane (highlighted in the list) on its normal','Hold the trigger on empty space and move: the selected plane moves (its frame glows in the hand colour)'],snapL:'Selected plane',snapModes:['Axial','Coronal','Sagittal'],offOn:['Off','On'],cap:'Cap',tint:'Slice colouring',ctSh:'Slice fill',ctShV:['Solid','CT shading'],ctBr:'Shading brightness',ctCo:'Shading contrast',shRange:'Shading range',shT:'Shading range',shBtn:'Shade',shHelp:'The range of the cut-face shading when the slice image is hidden (slice opacity 0%). Per segment: darkest at the lower end, brightest at the upper end.',shLower:'Lower',shUpper:'Upper',shReset:'Back to auto',shNone:'No segment is shown',cut:'Clip',cutModes:['Off','Near side','One side'],flip:'Flip side',cutHelp:['Off: nothing is cut, only the slice is shown','Near side: the side you look from is removed (follows you)','One side: the arrow side is removed; Flip swaps it'],sl:'Slice opacity',sliceT:'Slice: ',sliceClear:'transparent',labelT:'Labels: ',regColT:'Region colours: ',labelHid:'hidden',labelShow:'shown',
   handR:'R',handL:'L',secHelp:'Trigger on a thin frame line, number tag or empty space (not on the 3D object), hold and move: the section sticks to the hand (under the number: last hand)',secOff:'Turn it on here or press B/Y',
   r:'Volume resolution',auto:'Auto',am:'Auto floor',amv:['Min 50%','Min 35%','Min 25%'],dt:'Data',q:'Detail',stp:'Step',qv:['Normal','Coarse','Coarsest'],f:'Foveation',fv:['Off','Mid','High'],hz:'Refresh rate',diag:'Diagnostics',dv:['Normal','Box only','Loop count','No shading','No skipping'],
   hist:'HU histogram',histTitle:'HU histogram',histAuto:'Auto',histApprox:'approx.',histBusy:'Calculating',histX:'HU',histY:'Voxels',histYLog:'Voxels (log)',histNone:'Unlabeled',histEmpty:'No data',histLin:'Linear',histLog:'Log',
   stHeld:'Section: being moved',stFixed:'Section: fixed',stNone:'Grip to grab, both hands to scale',preparing:'Preparing VR volume… ',uploading:'Uploading the image to the GPU… (the view may pause for a few seconds)',compiling:'Preparing the renderer… (almost there)',failed:'VR failed: ',shotDone:'Screenshot taken (save it on the page after exit)',filtered:' filtered',
   dataOwn:'Your own data is open, so it cannot be switched here (practice data only)',dataT:'Data',dataHead:'Switch the practice data',dataHelp:'Press, then press again to switch (the sections, points and labels now in view are dropped; VR keeps running)',dataAgain:'Again',dataHint:'Press again to switch (sections and points in view are dropped): ',dataNone:'Not available while the data is being switched',
   sw:{saving:'Saving the VR data',title:'Loading the data',failed:'Loading failed',retry:'Pick the data again from Data in the menu',note:'{s} s elapsed (VR keeps running; please wait)',
    stages:{release:'Releasing the previous data',load:'Loading the data',settle:'Finishing the load',prepare:'Converting for VR',compile:'Preparing the renderer',upload:'Sending to the GPU',bind:'Showing it',refine:'Sending the fine version (the view continues)',done:'Done'},
    phases:{copy:'Copy from the 3D view',read:'Reading data',cache:'Reading the saved VR data',half:'Building 256³',mask:'Processing mask',cls:'Classification, distance field',dist:'Distance field'}}};
 // the menu board starts closed (only the volume and the help board at launch); A/X long press or the ring's メニュー opens it as before.
 // 体験会モード: it starts open on the かんたん menu (tab 10: show / hide of the level's segments, the analysis labels, すべての設定 -> the full menu)
 // the live tutorial = the switch is on AND its practice data (TUT_SAMPLE, the Lv0 data) is the one open; on other data the board is the normal help (+ the read-only guide)
 const tutLive=tutorialModeOn()&&globalThis.__vrlOpenSample===TUT_SAMPLE;let tutEnded=false,tutSwitchPending=false; // tutEnded: switching away from the tutorial's data ends the live tutorial (swapData)
 const evMenu=eventModeOn()||tutLive;if(evMenu&&!(settings.help|0))settings.help=DEFAULTS.help; // a practice session shows the operation panel (right) and the mission panel from the start, whatever an old setting said
 let evLabels=TRIGGER_AT_START==='label'; // the live tutorial opens the かんたん menu too (its ステップ4 / 5 use it; it is up from the start, never 「メニューを出して」).: the かんたん menu's trigger switch (event-mode.js): every VR / AR session starts in point mode, whatever the dataset or level (the board shows which one is on)
 const menu=makeMenu(MENU_W,MENU_H,MENU_WIDTH);startupAdd(()=>menu.dispose());menu.mesh.visible=evMenu;scene.add(menu.mesh);
 vrCacheNotify=()=>{if(running)menu.refresh()};const startupNotify=vrCacheNotify;startupAdd(()=>{if(vrCacheNotify===startupNotify)vrCacheNotify=null});void refreshVrCapacity(); // the 詳細 tab shows the state of the VR data cache (a store's progress, the storage numbers)
 const ui={sliceClear:false,tab:evMenu?10:0,open:evMenu,status:L.preparing,fpsLine:'',sizeLine:'',flash:'',flashUntil:0,benchLine:'',qualityLine:'',swapBusy:false,swapFailed:false,swapArm:null,swapLine:''};
 const holder=new THREE.Group();holder.position.set(0,1.3,-VOLUME_FWD);scene.add(holder);
 let childSyncBusy=false,childSyncAgain=false,childSyncTimer=0,childSyncSeq=0;
 let syncChildSegments=()=>{}; // assigned in the data section below (a child added / removed / its mask changed while the session runs)
 const hideBitsR=new Uint8Array(256),hideBitsC=new Uint8Array(256); // which results / children the PAGE hides, per slot (bit s of entry i), as the look-up tables were written BEFORE the part patch (a part taken out is not a hidden item here: vr-hide-field.js)
 let clearChildPrefix=()=>{};
 let childList=[]; // the prepared child segments [{key, segMask}] (P.child.list): entry j + 1 of childLut / index j + 1 of childTex
 let refreshEdits=()=>{},disposeEdits=()=>{},useData=()=>{},disposeExtra=()=>{},refreshCombo=()=>{},comboTick=()=>{},comboShaderMask=()=>15,comboTs=[],refreshContentBox=()=>{},cbStat={ms:0,frames:0,bricks:0,sliceMs:0,segBricks:0,sliceBricks:0},comboT=null,comboMask=-1,cls4On=false,variants=null,rayVariants=null,mesh=null,material=null,volPick=null,regionList=[],volTex=null,brickTex=null,compMaterial=null,rayMesh=null,lowTarget=null,periTarget=null,limTarget=null,limPeri=null;const limBox=new THREE.Box2(),limVis=[];const volScene=new THREE.Scene();volScene.matrixWorldAutoUpdate=false;let stepSel=3,baseStep=0.002,baseScale=0.165/3.3, /* longest side 16.5 cm (was 30 cm): the smallest two-hand size is much lighter; cost follows the pixels covered (size²) */info='';
 let hideTick=()=>{},hideSourcesChanged=()=>{}; // the visible-content field follows the hidden results / children (set up with the combo code below)
 let skipTick=()=>{}; // the creep-skip bits follow the combined texture (set up with the combo code below)
 // selective section (spec: a section with a target segment): a section whose pl.target is set cuts that segment only (the ring's 「この領域の断面を追加」 / the 表示 tab's 断面を追加). segCutTick / segCutSet are set up
 // with the combo code below (the field of vr-segcut-field.js, built by the combo worker; the VRL_SEGCUT programs); segCut.active = the VRL_SEGCUT program draws them this frame, status = what the 断面 tab says
 const segCut={requestedMask:0,active:false,limit:0,shared:false,status:''};let segCutTick=()=>{},segCutStageEarly=()=>{},segCutSet=()=>null,segCutDispose=()=>{},segCutDropUnused=()=>{};
 // stage 2 of the sample pairs: the PARTNER volume of the primary (null = no pair: every hook below is a no-op and the frame is exactly the single-volume one). pair = the partner's state (the `pair` block below), pairFrame = its per-frame
 // sync (uniforms from the primary, the combined texture, the region table), pairRender(low) = what each draw path needs of it, pairRegionLut = its analysis colour table (called whenever the primary's is rewritten)
 let pair=null,pairFrame=()=>{},pairRender=()=>{},pairRegionLut=()=>{};
 // individual poses of a pair: pairPose = every frame, the partner's pose from its own anchor in the world (it does not follow the primary's holder); pairHeld = {c, rel} while a hand holds the partner; pairAnchorReset = the partner back beside the primary (正面に戻す)
 let pairHeld=null,pairHold=()=>{},pairPose=()=>{},pairAnchorReset=()=>{};
 // an earlier change: parts (regions / child segments) taken out of the body, any number, each moved by its own grip. parts = their states ([] = nothing is out: every hook below returns at once, the frame is exactly the body's); the hooks are
 // assigned by the `part` block below (as the pair's are): partPatchRegion / partPatchChild = after refreshRegionLut / refreshChildLut wrote the body's table (the body's copy loses every target, the parts' shared copy keeps them), partPose / partFrame / partRender = the frame,
 // partGripStart / partGripEnd = the grip, partHitOf = the laser on the parts (the controller loop: where it ends, the hover / pinned cards), partRingStart = the long-press ring on a part, partDetachRing / partBackPress = the ring's 切り出す / 戻す, partRestoreAll = every part back in the body (the shape-hide of the body is only a run-time patch: nothing saved was
 // written), partDispose = and the parts' programs freed.
 let parts=[],partHideSrc=()=>null,partBodySet=()=>null,partPatchRegion=()=>{},partPatchChild=()=>{},partPose=()=>{},partTrackHeld=()=>{},partResetHeldTrack=()=>{},partFrame=()=>{},partRender=()=>{},partGripStart=()=>false,partHitOf=()=>null,partGripEnd=()=>false,partRestoreAll=()=>{},partDispose=()=>{},partMenuInfo=()=>null,partRestorePress=()=>{},partAllPress=()=>{},partRingStart=()=>false,partBackPress=()=>false,partDetachRing=()=>{};
 // an earlier change: what the body-side judgements (the points, the cards' tissue tests) read of a part that is out, all in the part mesh's local space (= the body's object space). partSkipOf(q) = the part's own tissue rule, the one the laser marches by (partKeepVoxelOf;
 // a result's part leaves a child part's tissue to the child, the shader's seams); partOfLocal(l) = the part that is out and has a voxel at the local point l (a child part before a result's: the shader's order), or null = the body's.
 const partSkipOf=q=>{const kids=q.target.kind==='region'?parts.filter(k=>k!==q&&k.target.kind==='child'&&k.skip):[];return kids.length?(x,y,z,c)=>q.skip(x,y,z,c)||kids.some(k=>!k.skip(x,y,z,c)):q.skip};
 const partIdAt=(q,l)=>{
  const he=volPick?.halfExt,ids=q.ids;if(!he||!ids||!q.idims)return false;
  const [w,h,d]=q.idims,fx=l.x/(2*he[0])+0.5,fy=0.5-l.y/(2*he[1]),fz=l.z/(2*he[2])+0.5;
  if(!(fx>=0&&fx<=1&&fy>=0&&fy<=1&&fz>=0&&fz<=1))return false;
  return ids[Math.min(w-1,Math.floor(fx*w))+w*(Math.min(h-1,Math.floor(fy*h))+h*Math.min(d-1,Math.floor(fz*d)))]===q.target.id;
 };
 const partOfLocal=l=>{
  if(!parts.length)return null;
  for(const q of parts)if(q.on&&q.mesh.parent&&q.target.kind==='child'&&partIdAt(q,l))return q;
  for(const q of parts)if(q.on&&q.mesh.parent&&q.target.kind==='region'&&partIdAt(q,l))return q;
  return null;
 };
 // the part that is out for a card's target (a result's rid / a child's key), or null
 const partOfTarget=(kind,k)=>{for(const q of parts){const t=q.target;if(q.on&&q.mesh.parent&&t.kind===kind&&(kind==='child'?t.key===k:t.rid===k))return q}return null};
 // n734: the baked cut (the `part` block below): partBakeOn = the body is drawn by the ordinary program on the baked bytes, partBakeTex = {tex, cls4} it reads (or null), partBakeFrame = once per frame (guard, build, switch),
 // partBakeDrop = the baked bytes are not valid any more (the body reads the original again at once), partBakeRegion / partBakeChild = the GPU's copy of the tables while the bake is on, partClsSync = the parts read the ORIGINAL classification, partBodyDraws = partBodySet without the bake
 let partBakeOn=()=>false,partBakeCan=()=>false,partHideLoose=()=>false,partBakeTex=()=>null,partBakeFrame=()=>{},partBakeDrop=()=>{},partBakeRegion=()=>{},partBakeChild=()=>{},partClsSync=()=>{},partBodyDraws=()=>null;
 // stage 3 (the laser / points / distances / name cards of the partner): the functions of the pair block below, called from the controller loop and the frame; no-ops while there is no partner
 const NO_CARDS=new Map(),px={hit:()=>null,sec:()=>null,sectionTissue:()=>false,pins:()=>{},primaryOf:()=>null,card:()=>null,toggle:()=>false,unpin:()=>false,drag:()=>false,reset:()=>false,cards:()=>NO_CARDS};
 // the data of the session can be REPLACED (swapData, in the try block at the end): everything bound to the data is a variable (P: the prepared CPU data, vd: its full grid, full / half: the
 // GPU assets of the two grids, the edit / region textures, the content-box index), the volume's mesh and material go out of the scene meanwhile (mesh / material null = no volume, as before the first
 // preparation: every use of them is guarded). msets: the shader program sets (with / without analysis results), compiled before they are used. swapGuard: generation numbers; uploadQueue: GPU uploads in
 // slices of a few ms per frame; frameGaps: the longest gap between two XR frames (and main-thread task) during a switch, for the device (詳細 tab, console).
 let P=null,vd=null,full=null,half=null,four=false,editTex=null,editActive=0,regionTex=null,childTex=null,cbSliceIdx=null,cbScan=createSegScan(),fullReady=true,gpuWarm=gpu?[...gpu.warm,...(gpu.warmMore||[])]:[],gpuNh=gpu?.nh||null,gpuBox=gpu?.box||null,meshObj=null,setKey='',swapData=async()=>false;
 // every result has its own texel in the region look-up table (the shader's regionLut: colour + the segments it is drawn on, 0 = hidden). A result hidden (region.visible, the page's flag, set through
 // region-visibility.js) gets mask 0: it alone stops colouring its surface (also when another result has the same colour), its label and its laser pick go too. Showing / hiding rewrites 256 x 1 floats (4 KB): no preparation,
 // no new texture, the prepared index and the data key do not depend on it. regionById: the page's region of a prepared list entry (a data switch inside the session may have replaced the list: no page region = shown)
 const regionById=rid=>analysisRegions.find(r=>r.id===rid)||null,regionShownVr=rid=>{const r=regionById(rid);return !r||regionVisible(r)},regionHiddenVr=rid=>regionHidden(regionById(rid)),regionCountedVr=rid=>!regionHiddenVr(rid); // stage 3: regionCountedVr = the SHAPE rule of the labels and the volume totals (analysisRegionCounted without the page's tick rule: VR's own segment modes are applied beside it): a result whose colour is off still counts, only a hidden shape does not. an earlier change: regionHiddenVr = the SHAPE is hidden (region.hidden): drawn as a hidden child (the table's hide bits), never picked
 // the board's signature of which results are shown (histSigInto, read every frame while the board is open): worked out again only when a flag changed (visGen, bumped by onRegionVisibleChange), the prepared list was replaced or the page's list changed size,
 // so an open board costs nothing per frame however many results there are (the same number as before, the loop below is the old per-frame one)
 let visGen=0;const shownSigC={gen:-1,list:null,n:-1,an:-1,val:0};
 const regionShownSig=()=>{const L=regionList,c=shownSigC;if(c.gen===visGen&&c.list===L&&c.n===L.length&&c.an===analysisRegions.length)return c.val;
  let rh=0;for(let i=0;i<L.length;i++)rh=(Math.imul(rh,31)+(regionHiddenVr(L[i].rid)?3:regionShownVr(L[i].rid)?2:1))|0;c.gen=visGen;c.list=L;c.n=L.length;c.an=analysisRegions.length;return c.val=rh};
 const regionLut=new THREE.DataTexture(new Float32Array(256*4),256,1,THREE.RGBAFormat,THREE.FloatType),lutColor=new THREE.Color();
 regionLut.minFilter=regionLut.magFilter=THREE.NearestFilter;regionLut.generateMipmaps=false;regionLut.needsUpdate=true;
 let highlightRid=0,highlightChildRid=0; // the region id / the child's label id (-(child id)) the laser highlights (region-highlight.js); set by setRegionHighlight only when it changes
 let regionColorOff=false; // stick click (no section, stickShort 0): every region's colour off (refreshRegionLut writes segment bits 0 = the tissue's own colour); run time only, region.visible / saved data / the page are not touched
 // an earlier change: the stick's colour-off is run time only and blanks EVERY result's and child's colour, so a 色 button / ring item is lit only while its own flag is on AND the stick has not turned the colours off (what the user sees).
 // an earlier change: while the stick has the colours off, a 色 press colours THAT one result / child only (colorPick: 'r'+region id / 'c'+child key; run time only, region.visible / colorOff are not written); a stick press back / the data switch / the reset empty it.
 // regionColorSeen / childColorSeen = what the user sees (the one rule of the buttons, the ring, the 解析 chips and the look-up tables of the results, the children and the partner): stick off = picked ones only, otherwise the saved flag. The highlight, the histogram and the saved flags keep reading the flags themselves.
 const colorPick=new Set();
 const regionColorSeen=rid=>regionColorOff?colorPick.has('r'+rid):regionShownVr(rid),childColorSeen=key=>regionColorOff?colorPick.has('c'+key):childByKey(key)?.colorOff!==true;
 const repaintColors=()=>{visGen++;try{refreshRegionLut();refreshChildLut()}catch(e){console.warn(e)}if(ui.open)menu.refresh()};
 // pressing a 色 button / ring item (ONE helper for the かんたん board, the full menu's tree and the ring). While the stick's colour-off is on, the press picks / unpicks that one item's colour (colorPick, run time only, nothing saved);
 // otherwise the item's own saved flag toggles as before. The stick's state and the picks are never saved.
 const pressRegionColor=g=>{if(!g)return false;if(regionColorOff){const k='r'+g.id;if(!colorPick.delete(k))colorPick.add(k)}else setRegionVisible(g,!regionVisible(g));repaintColors();return true};
 const pressChildColor=key=>{const c=childByKey(key);if(!c)return false;if(regionColorOff){const k='c'+key;if(!colorPick.delete(k))colorPick.add(k)}else setChildLook(key,{colorOff:c.colorOff!==true});repaintColors();return true};
 const refreshRegionLut=()=>{
  // e.segMask = the slot bits of the result's segments AS PREPARED (the slot assignment of the preparation the index belongs to; a list from an entry made before has none: the runtime order then)
  // Overlap (deliberately NOT changed): where two results overlap, the index holds the later one (list order); hiding the later one leaves the background / segment colour there, the earlier one does not show through
  const slotKeys=gpuSegmentOrder(),a=regionLut.image.data;a.fill(0);
  // region-highlight.js: the result the laser is on (highlightRid, 0 = none) moves toward white, every other one back toward its segment's colour; only rgb, never the alpha (segment bits / hidden). highlightRid 0 and no lit child = the plain table.
  const hlEntries=regionList.map(e=>({rid:e.rid,shown:regionShownVr(e.rid)})),hlAt=highlightIndex(hlEntries,highlightRid),hlLit=anyLit(hlAt,highlightChildRid?childHlAt():-1),hlRgb=[0,0,0],hlBase=[0,0,0]; // hlLit: a result and / or a child is lit (a lit child dims the results too)
  regionList.forEach((e,i)=>{const o=(i+1)*4;if(o+3>=a.length)return;lutColor.setHex(e.color);a[o]=lutColor.r;a[o+1]=lutColor.g;a[o+2]=lutColor.b;
   {const m=typeof e.segMask==='number'?e.segMask:(e.segmentKeys||[]).reduce((m,key)=>{const sl=slotKeys.indexOf(key);return sl>=0?m|(1<<sl):m},0);a[o+3]=regionLutAlpha(m,{shown:regionColorSeen(e.rid),hidden:regionHiddenVr(e.rid)})} // an earlier change: a hidden shape gets the hide bits (8..11) and no colour bits, whatever the colour flag / the stick press say
   if(hlLit){hlRgb[0]=a[o];hlRgb[1]=a[o+1];hlRgb[2]=a[o+2];const m=a[o+3]|0,sl=m?31-Math.clz32(m&-m):-1,sg=sl>=0?segmentState[slotKeys[sl]]:null;let base=null;if(sg?.color){lutColor.set(sg.color);hlBase[0]=lutColor.r;hlBase[1]=lutColor.g;hlBase[2]=lutColor.b;base=hlBase}
    const c=highlightColor(hlRgb,base,i===hlAt?'on':'other');a[o]=c[0];a[o+1]=c[1];a[o+2]=c[2]}});
  for(let i=1;i<256;i++)hideBitsR[i]=i<=regionList.length?regionLutHiddenSlots(a[i*4+3]):0; // the page's hidden results per slot, before the part patch
  partPatchRegion(a); // an earlier change: a part taken out: the body's table hides it (the part's own copy keeps it as it looks); nothing without a part
  {let any=0;for(let i=1;i<=regionList.length&&i<256;i++)if(regionLutHiddenSlots(a[i*4+3])){any=1;break}if(material)material.uniforms.regionAnyHidden.value=any} // an earlier change: from the table just written (the shader reads regionHiddenAt only when a result is hidden)
  regionLut.needsUpdate=true;if(material)material.uniforms.regionLut.value=regionLut;
  partBakeRegion(); // n734: while the cut is baked the GPU reads the copy of the table without the targets' hidden / cut bits (the CPU readers keep this table)
  pairRegionLut(); // the partner's table follows (same visibility / highlight rules, its own prepared list)
 };

 const hlTracker=createHighlightTracker(),hlChildTracker=createHighlightTracker(),setRegionHighlight=(rid,crid=0)=>{rid=rid|0;crid=crid|0;if(rid===highlightRid&&crid===highlightChildRid)return;const regionOnly=crid===highlightChildRid;highlightRid=rid;highlightChildRid=crid;if(running&&material){try{refreshRegionLut();refreshChildLut(regionOnly)}catch(e){console.warn(e)}}}; // compare the child table on a region-only hover transition; the shader and visible highlight stay the same
 // the child segments' look-up table (childLut, 256 x 3; entry j + 1 = childList[j]). Row 0: colour + the parent's slot bit (0 while hidden); row 1: lower, upper (the child's own shading range: the user's, else the auto value, else the
 // parent's min..max), flat mask (VR mode 簡易), hidden mask (HIDDEN = INVISIBLE: the shader keeps marching). Only these 8 KB are rewritten (texture object, index texture and data key unchanged): no preparation on a toggle.
 // A child deleted since the preparation has no row (no effect). Nothing happens in a session without child segments.
 let childLutTex=null;const getChildLut=()=>childLutTex||(childLutTex=makeChildLutTexture()); // made when the first child is prepared (never in a session without child segments: the texture count and the work are's)
 const childHlAt=()=>highlightIndex(childList.map(e=>({rid:-(childByKey(e.key)?.id||0),shown:true})),highlightChildRid); // the lit child's position in childList (-1 = none); only called while a child is lit
 const childLit=(e,o,m,a)=>{const sl=m?31-Math.clz32(m&-m):-1,sg=sl>=0?segmentState[gpuSegmentOrder()[sl]]:null;hlRgb2[0]=a[o];hlRgb2[1]=a[o+1];hlRgb2[2]=a[o+2];let base=null;if(sg?.color){lutColor.set(sg.color);hlBase2[0]=lutColor.r;hlBase2[1]=lutColor.g;hlBase2[2]=lutColor.b;base=hlBase2}
  const c=highlightColor(hlRgb2,base,-(childByKey(e.key)?.id||0)===highlightChildRid?'on':'other');a[o]=c[0];a[o+1]=c[1];a[o+2]=c[2]};
 const hlRgb2=[0,0,0],hlBase2=[0,0,0];let childHlLit=false;
 let hoverLutScratch=null,hoverLutWords=null,hoverLutDest=null,hoverLutDestWords=null;
 const refreshChildLut=(regionHoverOnly=false)=>{
  if(!childList.length){hideBitsC.fill(0);if(material&&material.uniforms.childLut.value!==dummyLut())material.uniforms.childLut.value=dummyLut();if(material)material.uniforms.childAnyHidden.value=0;return}
  childHlLit=highlightChildRid?childHlAt()>=0:false; // only a lit CHILD changes this table (a lit result leaves the children as they were); nothing lit (the usual): no work below
  const lut=getChildLut(),dst=lut.image.data,R=256*4;
  // Keep the same CPU reads and texels even if a page-side look changed.
  // Only the ordinary, already-bound table is eligible, never the part LUTs.
  const compare=regionHoverOnly&&!parts.length&&material?.uniforms.childLut.value===lut;
  if(compare&&hoverLutDest!==dst){
   hoverLutScratch=new Float32Array(dst.length);hoverLutWords=new Uint32Array(hoverLutScratch.buffer);
   hoverLutDest=dst;hoverLutDestWords=new Uint32Array(dst.buffer,dst.byteOffset,dst.length);
  }
  const a=compare?hoverLutScratch:dst,ents=new Map(childRenderEntries().map(x=>[x.key,x]));a.fill(0); // the render hand-off (segments.js): colour, shown flag, the shading range in use (the user's, else the auto value, else the parent's min..max)
  childList.forEach((e,j)=>{const idx=j+1,en=idx<256?ents.get(e.key):null;if(!en)return;
   const o=idx*4,m=e.segMask|0,hid=!en.shown,rg=en.shadeRange,lo=Number.isFinite(rg?.lower)?rg.lower:0,hi=Number.isFinite(rg?.upper)?rg.upper:1;
   lutColor.set(en.color);a[o]=lutColor.r;a[o+1]=lutColor.g;a[o+2]=lutColor.b;a[o+3]=hid||!(regionColorOff?colorPick.has('c'+e.key):!en.colorOff)?0:m; // colour bits 0 = the parent's own colour AND material (childLook): the stick click (only the picked children keep their colour, as the results) or this child's 色だけ消す flag (en.colorOff, saved); hidden / flat masks below are not touched
   if(childHlLit)childLit(e,o,m,a); // the lit child toward white, the other children and results back toward their segment's colour (only while something is lit)
   {const mt=MATERIALS[materialKey(en.material)];a[2*R+o]=mt.ambient;a[2*R+o+1]=mt.spec;a[2*R+o+2]=mt.shininess;a[2*R+o+3]=Number.isFinite(en.opacity)?Math.min(1,Math.max(0,en.opacity)):1} // row 2: the child's own material and opacity (a hit on it is lit / blended with these, not with its parent's)
   a[R+o]=lo;a[R+o+1]=Math.max(hi,lo+1e-3);a[R+o+2]=((m&15)<<4)|(!hid&&(segMode[e.key]|0)===1?m&15:0);a[R+o+3]=hid?m:0});
  for(let j=1;j<256;j++)hideBitsC[j]=j<=childList.length?(a[R+j*4+3]|0)&15:0; // the page's hidden children per slot (row 1, hidden mask), before the part patch
  partPatchChild(a); // an earlier change: as partPatchRegion, for a child segment
  {
   let changed=!compare;
   if(compare)for(let i=0;i<a.length;i++)if(hoverLutWords[i]!==hoverLutDestWords[i]){changed=true;break}
   if(changed){if(compare)hoverLutDestWords.set(hoverLutWords);lut.needsUpdate=true}
   if(material)material.uniforms.childLut.value=lut;
   let any=0;
   for(let j=1;j<=childList.length&&j<256;j++){
    const o=j*4;
    if(a[R+o+3]>0)any=1;
   }
   if(material)material.uniforms.childAnyHidden.value=any;
  } // an earlier change: from the table just written (the loops' per-sample hidden test runs only while this or regionAnyHidden is 1)
  partBakeChild(); // n734: as partBakeRegion, for the children's table
 };
 const msets=new Map(),swapGuard=createSwapGuard(),frameGaps=createFrameGapMonitor(),swapMade=[];
 let swapPageAbort=null;
 // view-perf (n730): a set with results / child segments (k !== '-') also gets its VRL_NOHIDE copy (st.nh: the same programs with the branches gated by the two hide uniforms / hidden tests compiled out, see the fragment shader).
 // It is compiled in the BACKGROUND once the session draws (hideFreeCompile: only where the link runs off the main thread, parallelCompile; else never: the session draws as before) and drawn instead of the set's own
 // program only while NOTHING is hidden (hideFreeOf: both hide uniforms 0, no part taken out) and only once that variant is compiled; any other state draws the set's own program (the one compiled before the session, as
 // before), so hiding something never waits for a compile and the picture of each state is the one it was (VRL_NOHIDE: the same pixels where nothing is hidden).
 // n731 perf: without a parallel compile the copy is taken only where the page compiled it before the session (prepareVrGpu, gpuNh: the same defines, kept alive in gpuWarm for the whole session, so three.js links nothing here) and only its variants (NH_KEYS); any other variant
 // keeps the set's own program (hideFreeOf asks per variant)
 const hideFreeCompile=(st,u,fourNow,alive,block=false)=>{
  if(!st||st.k==='-'||st.nh)return null;
  const par=parallelCompile(renderer),pre=!par&&gpuNh?.k===st.k?gpuNh.keys:null;if(!par&&!pre&&!block)return null; // block: compileSet, before a set is shown (its own compile blocks there too, without a parallel compile)
  const v=materialVariants(hideFreeBase(st.k,u)),n={variants:v,rays:rayVariantsOf(v),compiled:new Set()},keys=pre?pre.filter(k=>fourNow||!VARIANT_KEYS4.includes(k)):fourNow?[...VARIANT_KEYS,...VARIANT_KEYS4]:VARIANT_KEYS;st.nh=n;
  return compileVariantPrograms(renderer,keys.map(k=>v[k]),keys.map(k=>n.rays[k]),[],alive).then(()=>{if(alive())keys.forEach(k=>n.compiled.add(k))},e=>{if(alive())console.warn('[VR] hide-free programs:',e)});
 };
 const hideFreeOf=(st,u,vk,noPart)=>{const n=st?.nh;return n&&noPart&&n.compiled.has(vk)&&u&&u.regionAnyHidden.value===0&&u.childAnyHidden.value===0?n:null};
 let swapOwn=null; // the longest synchronous pieces of THIS module's own switch work (ms): what the switch itself holds the main thread for, apart from the page's loading and the platform's waits
 const ownNote=(k,t0)=>{if(!swapOwn)return;const d=Math.round((performance.now()-t0)*10)/10;if(d>(swapOwn[k]||0))swapOwn[k]=d};
 const slabBox=new THREE.Box3(),slabAt=new THREE.Vector3();
 // texSubImage3D of z slices [z0, z1) of j.src (a texture the renderer never saw, wrapping the data) into j.tex (allocated with dataReady = false: storage only; never flagged needsUpdate)
 const uploadQueue=createUploadQueue({adaptive:true,bytesPerTick:512<<10,copy:(j,z0,z1)=>{slabBox.min.set(0,0,z0);slabBox.max.set(j.dims[0],j.dims[1],z1);slabAt.set(0,0,z0);renderer.copyTextureToTexture(j.src,j.tex,slabBox,slabAt)}});
 // per segment in VR only: 0 normal, 1 simple (for segments not being
 // looked at), 2 hidden
 // segMode (normal / simple / hidden per segment) lives at module level (shownMask); it persists across sessions
 // VR opacity per segment: 100 % by default, so rays stop at the
 // first surface; the app's opacity is not used or changed
 // controllers: ray, input source (handedness, gamepad), haptics
 const raycaster=new THREE.Raycaster(),tmpM=new THREE.Matrix4();
 // the laser is a beam of light, a flat ribbon along local z=0..-1 (scale.z = its length) that turns
 // around the ray axis to face each eye (cameraPosition is per eye in WebXR); 2 mm wide at the hand tapering to 0.6 mm at the tip, bright core, feathered edges, additive, fading toward the tip; ray.material.color / .opacity / .depthTest work as before
 const makeLaser=()=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0,1,0,0,-1,0,-1,1,0,-1],3));g.setIndex([0,1,2,1,3,2]);
  const m=new THREE.ShaderMaterial({uniforms:{color:{value:new THREE.Color(0x88ccff)},opacity:{value:1},width:{value:0.001},taper:{value:0.3}},transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
   vertexShader:'uniform float width,taper;varying vec2 vU;varying float vL;void main(){float t=-position.z;vec3 a=(modelMatrix*vec4(0.,0.,0.,1.)).xyz,b=(modelMatrix*vec4(0.,0.,-1.,1.)).xyz,d=b-a;float L=length(d);d=L>1e-6?d/L:vec3(0.,0.,-1.);vec3 c=mix(a,b,t),s=cross(d,cameraPosition-c);float sl=length(s);s=sl>1e-9?s/sl:vec3(1.,0.,0.);vU=vec2(position.x,t);vL=L;gl_Position=projectionMatrix*viewMatrix*vec4(c+s*position.x*width*mix(1.,taper,min(t*L,1.)),1.);}',
   fragmentShader:'uniform vec3 color;uniform float opacity;varying vec2 vU;varying float vL;void main(){float x=abs(vU.x),e=1.-smoothstep(0.,1.,x),core=smoothstep(0.55,0.,x);float p=max(2.-log(max(opacity,0.05))/log(0.22),0.3),al=pow(e,p)*mix(1.,0.3,min(vU.y*vL,1.))*opacity;gl_FragColor=vec4(mix(color,vec3(1.),core*0.6),al);\n#include <colorspace_fragment>\n}'});
  m.color=m.uniforms.color.value;Object.defineProperty(m,'opacity',{get(){return m.uniforms.opacity.value},set(v){m.uniforms.opacity.value=v},configurable:true});
  const r=new THREE.Mesh(g,m);r.frustumCulled=false;r.raycast=()=>{};
  // the look is switchable (laserStyle): 0 = the old 1 px line (a child of the beam; the beam then draws nothing), 1 / 2 = the beam with its width / taper uniforms. ray.material.color / .opacity / .depthTest / .transparent and ray.renderOrder reach both
  const lm=new THREE.LineBasicMaterial({color:0x88ccff,transparent:true}),line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,0,-1)]),lm);line.frustumCulled=false;line.raycast=()=>{};line.visible=false;r.add(line);lm.color=m.color;
  {let dt=true,ro=0;Object.defineProperty(m,'depthTest',{get:()=>dt,set(v){dt=v;lm.depthTest=v},configurable:true});Object.defineProperty(r,'renderOrder',{get:()=>ro,set(v){ro=v;line.renderOrder=v},configurable:true})}
  const mo=Object.getOwnPropertyDescriptor(m,'opacity');Object.defineProperty(m,'opacity',{get:mo.get,set(v){mo.set(v);lm.opacity=v},configurable:true});
  let cur=-1;r.userData.look=()=>cur;r.userData.setLook=v=>{const k=laserLookOf(v);if(k===cur)return;cur=k;const lk=LASER_LOOKS[k];if(lk.line){g.setDrawRange(0,0);line.visible=true}else{g.setDrawRange(0,Infinity);line.visible=false;m.uniforms.width.value=lk.w;m.uniforms.taper.value=lk.t}};r.userData.setLook(DEFAULTS.laserStyle);
  return r}; // never hit by its own raycast
 const controllers=[0,1].map(i=>{const c=renderer.xr.getController(i);scene.add(c);
  const ray=makeLaser();ray.scale.z=0.08;c.add(ray);c.userData.ray=ray;c.userData.gate=createStickGate();c.userData.stick=createWheelStick();return c});
 // right hand red, left hand blue, used by the ray, its end dot,
 // the guide line and the glow of the frame that hand points at or holds
 const HAND_COLORS={right:0xff7a3d,left:0x7c6cff},handColor=c=>HAND_COLORS[c.userData.source?.handedness]??0xdddddd,laserColorOf=c=>c.userData.source?.handedness==='left'?LASER_COLOR:handColor(c); // the laser's colour: left spring green (LASER_COLOR), right its hand colour (orange)
 const dotGeo=new THREE.SphereGeometry(0.004,12,8);
 for(const c of controllers){
  c.userData.ray.material.transparent=true;
  const dot=new THREE.Mesh(dotGeo,new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false,transparent:true}));dot.visible=false;scene.add(dot);c.userData.dot=dot; // transparent: drawn in the same pass as the rings, so renderOrder can put it over them
  const hr=createHoldRing(THREE);scene.add(hr.group);c.userData.holdRing=hr; // the long-press ring at this laser's tip (the thumbstick click's hold)
  // no guide line any more (sections are not picked by nearness)
 }
 // hand tracking (optional 'hand-tracking'; vr-hand-view.js). Every hand branch below is guarded by isHand(c.userData.source); a controller never takes one
 // the hand laser's mode lives in the device settings (app-settings.js handRay, shared with 設定 > 描画 on the page; localStorage vrl.settings.v1); read every frame, so a change applies at once
 const noHits={menu:null,help:null,hist:null,wheel:null,pwheel:null,undoBtn:null,hu:null,ev:null,wrist:null}; // a hand whose laser is off (指差し, not pointing) hits nothing
 const handRayMode=()=>normalizeHandRay(globalThis.__vrlSettings?.get?.('handRay')),setHandRayMode=v=>{try{globalThis.__vrlSettings?.set?.('handRay',normalizeHandRay(v))}catch{}};
 // device setting labelOverlap (app-settings.js, shared with 設定 > 描画 on the page): what happens to a pinned card behind another card; read when it is used, so a change applies at once
 const labelOverlapMode=()=>normalizeLabelOverlap(globalThis.__vrlSettings?.get?.('labelOverlap')),setLabelOverlapMode=v=>{try{globalThis.__vrlSettings?.set?.('labelOverlap',normalizeLabelOverlap(v))}catch{}};
 const handIn=createHandInput(THREE,{renderer,scene,controllers,ja,getHead:()=>head,rayMode:()=>handRayMode(),colorOf:c=>handColor(c),release:c=>c.userData.release?.(true),handInHolder:c=>handInHolder(c),sectionOn:()=>section.on,avail:id=>id==='undo'?wheelAvail('undo'):id==='add'?wheelAvail('section-add'):id==='secUp'||id==='secDown'?!!(section.on&&section.selected&&planes.includes(section.selected)):true,
  grab:(c,t)=>{if(t){gripStartNear(c,t);return true}if(c.userData.wristOn)return false;return gripStart(c)!==false},ungrab:c=>{if(c.userData.drag?.fist){endDrag(c);return}gripEnd(c)},near:(c,nm)=>nearGrabTarget(c,nm),busy:c=>!!(c.userData.drag||c.userData.lblDrag||histAxis===c||dragging?.c===c||huLine.isDragging())}); // phase 2: the fist = the grip (gripStart / gripEnd below); never starts while this hand drags something
 let handsDisposed=false;
 const disposeHandIn=()=>{if(handsDisposed)return;handsDisposed=true;handIn.dispose()};
 startupAdd(()=>{startupSafe(()=>session.removeEventListener('end',disposeHandIn));disposeHandIn()});
 session.addEventListener('end',disposeHandIn,{once:true});
 const holdOf=c=>handIn.holder(c); // what a grip holds is attached to this: a hand's palm anchor; a controller: itself (unchanged)
 const pulse=(c,v=0.35,ms=18)=>{if(isHand(c?.userData?.source)){handIn.flash(c,v,ms);return}try{c.userData.source?.gamepad?.hapticActuators?.[0]?.pulse?.(v,ms)}catch{}}; // a hand has no haptics: a visual swell instead
 const sliceToast=makeToast(),SLICE_TOAST_MS=1600;
 const badge=makeBadge(L.badge); // a plain cue on the left controller (not a laser target)
 const leftHand=()=>controllers.find(c=>c.userData.source?.handedness==='left')||controllers[0];
 const setRay=c=>{tmpM.identity().extractRotation(c.matrixWorld);raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);raycaster.ray.direction.set(0,0,-1).applyMatrix4(tmpM)};
 const menuHit=c=>{if(!ui.open)return null;setRay(c);return raycaster.intersectObject(menu.mesh,false)[0]||null};
 // head pose (world) from the XR camera
 const head=new THREE.Vector3(),headGaze=new THREE.Vector3(0,0,-1),headFwd=new THREE.Vector3(),headLeft=new THREE.Vector3(),tmpQh=new THREE.Quaternion();
 const readHead=()=>{renderer.xr.updateCamera(camera);const cam=renderer.xr.getCamera();cam.getWorldPosition(head);cam.getWorldQuaternion(tmpQh);headGaze.set(0,0,-1).applyQuaternion(tmpQh);headFwd.copy(headGaze);headFwd.y=0;if(headFwd.lengthSq()<1e-6)headFwd.set(0,0,-1);headFwd.normalize();headLeft.set(headFwd.z,0,-headFwd.x);if(frontLock&&frontRef.set){headFwd.copy(frontRef.fwd);headLeft.copy(frontRef.left)}};
 // the FRONT of the session (see markFront): while frontLock is on, every placement reads this direction instead of where the head looks now
 const frontRef={set:false,fwd:new THREE.Vector3(0,0,-1),left:new THREE.Vector3(-1,0,0)};let frontLock=false;
 const markFront=()=>{const o=frontLock;frontLock=false;readHead();frontLock=o;frontRef.fwd.copy(headFwd);frontRef.left.copy(headLeft);frontRef.set=true};
 const withFront=fn=>{const o=frontLock;frontLock=true;try{return fn()}finally{frontLock=o}};
 // menu placement: in front, a little left and below eye level so it does
 // not cover the volume; follow mode moves it back when the head turns away
 const menuTarget=new THREE.Vector3();let menuMoving=false,menuPlaced=false;
 const computeMenuTarget=()=>menuTarget.copy(head).addScaledVector(headFwd,MENU_OFFSET.fwd).addScaledVector(headLeft,MENU_OFFSET.left).add(new THREE.Vector3(0,-MENU_OFFSET.down,0));
 const placeMenuNow=()=>{readHead();computeMenuTarget();menu.mesh.position.copy(menuTarget);menu.mesh.lookAt(head);menuPlaced=true;menuMoving=false};
 // help board: the controls for the current state, front-right,
 // mirrored from the menu; follows lazily, or fixed, or hidden (settings.help);
 // no widgets, but the grip moves it like the menu
 // 体験会モード (event-mode.js): the chosen level's mission.: on its OWN board (ev, below), no longer a block of the help board; the help board keeps its normal height.
 // Shown while the mode is on and the chosen level has a mission text; not for Lv0 while the tutorial is on (Lv0 = the tutorial then). Without a mission there is no ev board at all.
 // the board shows the level's slide as it is: its picture (tutorial-slides.js, docs/tutorial/slides/<lv>.webp) over the whole 16:9 board (tutorial-vr.js layoutLevelSlide);
 // drawn when the picture arrives (until then its place is empty), then still. Not for Lv0 while the live tutorial runs.
 // the slide follows the level of the data in view (swapData: refreshEvBoard); the board itself is made the first time a level has a slide
 const evSlideFor=()=>{const l=activeEventLevel();return l&&!(l.id==='lv0'&&tutLive&&!tutEnded)?levelSlide(l.id):null};
 let evSlide=evSlideFor(),evPics=null,ev=null;
 // the help board is TAB_H taller than its page (PAGE_H = 560 px + the caption band under the slide): the strip under it holds the 手順一覧 | 詳細 tabs (tutorial-vr.js panelTabs)
 const help=makeMenu(820,PAGE_H+TAB_H,HELP_WIDTH,HELP_RES);startupAdd(()=>help.dispose());help.mesh.visible=false;scene.add(help.mesh);
 const buildEv=()=>{if(ev||!evSlide)return;evPics||=createSlideImages({onLoad:()=>{if(ev){ev.refresh();ev.flush()}}});ev=makeMenu(820,levelBoardH(820),EV_WIDTH,EV_RES);
  scene.add(ev.mesh);ev.mesh.visible=false;ev.onDraw(()=>evSlide?layoutLevelSlide(evSlide,{W:820,getImage:evPics.get}).widgets:[]);ev.refresh();ev.flush()}; // static: drawn now and once more when the picture has loaded
 buildEv();
 let tutBad=false,sweepOn=false,tutPreview=null,tutMenuKey='',tutMenuRect=null; // tutMenuRect: where the step's button / knob is on the menu (menuTargetRect), for the 3D arrow over it; // sweepOn: the self-check's section sweep is running (it adds / toggles a plane itself: no tutorial signal)
 const tutFail=e=>{if(!tutBad){tutBad=true;helpShow='list';console.warn('[tutorial] board error, falling back to the normal help board',e)}}; // one warning, then the plain help board
 // the entry guidance asks the visitor to look right (the help board) and left (the menu): getLook = the horizontal angle between the gaze and each board (null until it is placed);
 // entryGlow = a pulsing pink halo plane just behind that board (a mesh child: nothing is redrawn or uploaded), lit by tutVr.entryBoard() in the frame loop
 const lookV=new THREE.Vector3(),boardAngle=(mesh,placed)=>{if(!placed||!poseAt)return null;mesh.getWorldPosition(lookV);return horizAngleDeg(headGaze.x,headGaze.z,lookV.x-head.x,lookV.z-head.z)};
 const makeGlow=(board,wM,hM)=>{const g=new THREE.Mesh(new THREE.PlaneGeometry(wM*1.07,hM*1.07),new THREE.MeshBasicMaterial({color:0xE8508F,transparent:true,opacity:0,toneMapped:false,depthWrite:false}));g.position.z=-0.003;g.visible=false;board.add(g);return g};
 const glowHelp=makeGlow(help.mesh,HELP_WIDTH,HELP_WIDTH*(PAGE_H+TAB_H)/820),glowMenu=makeGlow(menu.mesh,MENU_WIDTH,MENU_WIDTH*MENU_H/MENU_W);
 const grips=[0,1].map(i=>{const g=renderer.xr.getControllerGrip(i);scene.add(g);return g}); // the tutorial's button guides hang on the GRIP space (the frame of the real controller model; grip.visible = a grip pose exists); the rays stay on `controllers`
 const ctlHints=createControllerHints(THREE,{controllers,grips,isHand:src=>isHand(src)}),edgeArrow=createEdgeArrow(THREE),boardArrow=createBoardArrow(THREE,menu.mesh);scene.add(edgeArrow.mesh);
 let tutVr=null;tutVr=tutLive?createTutorialVr({resetUserState,getSectionOn:()=>section.on,getFramesHidden:()=>framesHidden(),onMissionStart:id=>{if(id==='grip'&&smallForTutorial(holder.scale.x,realLongMm(),vrInitialScaleOf(TUT_SAMPLE)))bringVolumeFront()},getMenuOpen:()=>ui.open,getLook:()=>({right:boardAngle(help.mesh,helpPlaced),left:boardAngle(menu.mesh,menuPlaced)}),getInput:()=>handIn.anyHand()?'hand':'ctrl',lang:ja?'ja':'en',onChange:()=>{if(tutVr)help.refresh()}}):null; // チュートリアル: the help board shows the carousel page (tutorial-vr.js); null = the board is as before
 if(tutVr){const startupTutorial=tutVr;startupAdd(()=>startupTutorial.dispose())}
 let helpShow=tutVr?'detail':'list'; // which tab of the help board is up
 const helpTarget=new THREE.Vector3();let helpMoving=false,helpPlaced=false,helpHeld=null,helpKey='';
 const computeHelpTarget=()=>helpTarget.copy(head).addScaledVector(headFwd,HELP_OFFSET.fwd).addScaledVector(headLeft,HELP_OFFSET.left).add(new THREE.Vector3(0,-HELP_OFFSET.down,0));
 // the mission board (ev): placed at EV_OFFSET;: it follows the head like the help board (settings.help 1), fixed otherwise; grip moves it, 正面に戻す (= every placeHelpNow) puts it back
 const evTarget=new THREE.Vector3();let evPlaced=false,evHeld=null,evMoving=false;
 const computeEvTarget=()=>{evTarget.copy(head).addScaledVector(headFwd,EV_OFFSET.fwd).addScaledVector(headLeft,EV_OFFSET.left);evTarget.y-=EV_OFFSET.down}; // straight ahead behind the volume, a little above the gaze (vr-layout.js EV_OFFSET)
 const placeEvNow=()=>{if(!ev)return;readHead();computeEvTarget();if(evHeld){scene.attach(ev.mesh);evHeld=null}ev.mesh.position.copy(evTarget);ev.mesh.lookAt(head);evPlaced=true;evMoving=false};
 const placeHelpNow=()=>{readHead();computeHelpTarget();help.mesh.position.copy(helpTarget);help.mesh.lookAt(head);helpPlaced=true;helpMoving=false;placeEvNow()};
 const helpHit=c=>{if(!help.mesh.visible||help.mesh.parent===holdOf(c))return null;setRay(c);return raycaster.intersectObject(help.mesh,false)[0]||null};
 const evHit=c=>{if(!ev||!ev.mesh.visible||ev.mesh.parent===holdOf(c))return null;setRay(c);return raycaster.intersectObject(ev.mesh,false)[0]||null};
 // the HU line's live panel (huLine / huHits: made below, used only once the loop runs). Not a target while held by this hand or while a line is being stretched
 const huPanelHit=c=>{const p=huLine.panel;if(!p.visible||p.parent===holdOf(c)||huLine.isDragging())return null;setRay(c);huHits.length=0;p.raycast(raycaster,huHits);return huHits[0]||null};
 // HU histogram board (vr-histogram-panel.js): opened from the 表示 tab; redrawn only when its data / display range / scale changes.
 // it stays where it was put, like a fixed menu / help board (no lazy follow: it used to drift after the head);
 // the grip moves it (as the menu and the help board), 「正面へ」 (表示 tab and the ring's home) puts it back in front.
 // ONE histogram of the whole VR data, each bar a stack of the labels the
 // VR volume draws (vr-label-histogram.js: P.cls = ranges after the card priority + processing mask, first shown GPU slot wins, analysis colours,
 // unlabeled gray). No range lines, no VR window lines, no laser drag, no stats table. The x range is the PC chart's 自動 / 全体 / 手動.
 // the labels follow the shader's path for the data in use (histInput): the classification bytes on the <=256 grid, else (512 data, 詳細 cls off)
 // the HU of the grid in use against the ranges + the edit mask texture (trilinear / nearest at the voxel centre) + the analysis colours.
 const histSlotKeys=()=>gpuSegmentOrder();
 const histColorOf=Lb=>{const s=labelSlot(Lb);if(s>=0)return segmentState[histSlotKeys()[s]]?.color||'#ffffff';const k=labelRegion(Lb);if(k>=0){const c=histP?.region?.colors?.[k];return c==null?UNLABELED_COLOR:'#'+(c>>>0).toString(16).padStart(6,'0')}return UNLABELED_COLOR};
 const histNameOf=Lb=>{const s=labelSlot(Lb);if(s>=0){const k=histSlotKeys()[s];return tr(k)||k}const k=labelRegion(Lb);if(k<0)return L.histNone;
  const c=histP?.region?.colors?.[k],ids=(histP?.region?.list||[]).filter(r=>r.color===c).map(r=>{const g=analysisRegions.find(x=>x.id===r.rid);return g?(g.merged?tr('mergedRegion'):tr('analysisRegion'))+' '+g.id:''}).filter(Boolean);
  return ids.length>2?ids.slice(0,2).join(', ')+' …':ids.join(', ')||(ja?'解析結果':'Result')};
 const histView={ready:false,hists:null,total:null,res:null,range:null,approx:false,dims:null,busy:false,message:''}; // reused: read at once by the board
 const getHistView=()=>{const r=labelHist.result,v=histView;v.busy=labelHist.busy;v.message=labelHist.error;v.range=getHistogramRange();v.ready=!!r;
  if(r){v.hists=r.hists;v.total=r.total;v.approx=r.reduced;v.dims=r.dims;v.res=rangeRes(r.hists,r.total,histSlotKeys(),r.shownMask,segmentState,histP?.region?.segs,r.axis)}return v};
 const labelHist=createVrLabelHistogram({yieldFn:()=>histYield(),budget:()=>histBudget()});
 const hist=createVrHistogramPanel(THREE,{getView:getHistView,getProgress:()=>labelHist.progress,colorOf:histColorOf,nameOf:histNameOf,log:getHistogramLog,widthM:HIST_WIDTH,
  L:{title:L.histTitle,approx:L.histApprox,busy:L.histBusy,empty:L.histEmpty,xAxis:L.histX,yAxis:L.histY,yAxisLog:L.histYLog,auto:L.histAuto}});
 scene.add(hist.group);
 const unsubLabelHist=labelHist.onChange(()=>hist.invalidate());
 startupAdd(unsubLabelHist);
 // the pass input: the prepared VR data and the path the shader takes for it NOW (read from the live uniforms, so the counting follows
 // the data setting 256 / 512 and 詳細 cls / 編集): classification (useCls: P.cls on P.half || P.vd) or HU (the grid in use = texDims, the ranges
 // segA, the processing mask editMask / editMaskOnly on P.edit with the edit texture's filter). histSig = what the pass depends on:
 // [shown mask, useCls, grid is P.half, editMask, editMaskOnly, edit filter linear, (HU path) min / max of the 4 slots]; compared every frame
 // while the board is open, with P, without allocating; a new pass when anything changed
 let histP=null,histFor=null; // histP: the session's prepared data (set once it is ready)
 const histSig=new Float64Array(15).fill(NaN),histSigNow=new Float64Array(15); // [14] = which results are shown
 const histSigInto=(P,u,o)=>{const cls=u.useCls.value>0&&!!P.cls,td=u.texDims.value,h=P.half;
  o[0]=(u.segA.value[0].w>0.5?1:0)|(u.segA.value[1].w>0.5?2:0)|(u.segA.value[2].w>0.5?4:0)|(u.segA.value[3].w>0.5?8:0); // = shownMask() as the shader sees it (segA.w), no allocation
  o[1]=cls?1:0;o[2]=cls?(h?1:0):(h&&td.x===h.dims[0]&&td.y===h.dims[1]&&td.z===h.dims[2]?1:0);
  o[3]=cls?0:u.editMask.value|0;o[4]=cls?0:u.editMaskOnly.value|0;o[5]=cls?0:(settings.editDiag|0)===1?0:1;
  for(let i=0;i<4;i++){const a=u.segA.value[i];o[6+2*i]=cls?0:a.x;o[7+2*i]=cls?0:a.y}
  if(childList.length){let rh=regionShownSig();const hs=childHideSig();for(let i=0;i<hs.length;i++)rh=(Math.imul(rh,31)+hs.charCodeAt(i))|0;o[14]=rh} // a child shown / hidden counts again; without children it is exactly the cached regionShownSig below
  else o[14]=regionShownSig()};
 // the colour index the board counts by (P.region.data) without the hidden results' voxels (their ids are looked up in P.region.rg, R = every second byte), and the slot bits of the SHOWN results per colour; a copy only while something is hidden
 let histRegCache=null;
 const histRegionOf=P=>{const g=P.region,ch=P.child;
  // the voxels of a HIDDEN child segment are not counted as its segment (they are not drawn): they get the marker 200 + slot in the result index stream (the kernel skips that slot's pick there), without exception
  // them. A copy only while a child is hidden; without children this is the function it always was.
  const hk=[];if(ch?.rg&&childList.length&&ch.dims.join()===(g?.dims||ch.dims).join()){const a=getChildLut().image.data;for(let j=0;j<childList.length;j++){const m=childList[j].segMask|0;if(a[1024+(j+1)*4+3]>0&&m){const sl=31-Math.clz32(m);hk.push([j+1,200+sl])}}}
  if(!g?.data&&!hk.length)return null;
  const list=g?.list||[],colors=g?.colors||[],segs=colors.map(()=>0),hid=[],hr=[],lt=regionLut.image.data;
  // an earlier change: a result whose SHAPE is hidden is counted as a hidden child is: its voxels carry the marker 200 + its slot (the lowest slot of the table's hide bits; a result is one segment's unless merged across segments)
  list.forEach((e,i)=>{const hs=i+1<256?regionLutHiddenSlots(lt[(i+1)*4+3]):0;if(hs&&g?.rg){hr.push([i+1,200+31-Math.clz32(hs&-hs)]);return}if(!regionShownVr(e.rid)){hid.push(i+1);return}const k=colors.indexOf(e.color);if(k>=0)segs[k]|=e.segMask|0});
  if(!hid.length&&!hk.length&&!hr.length)return{data:g.data,dims:g.dims,segs};
  const dims=g?.dims||ch.dims,key=hid.join()+'|'+hk.map(x=>x[0]).join()+'|'+hr.map(x=>x[0]+':'+x[1]).join();if(!histRegCache||histRegCache.P!==P||histRegCache.key!==key){const d=g?.data?g.data.slice():new Uint8Array(dims[0]*dims[1]*dims[2]),h=new Uint8Array(256);for(const i of hid)h[i]=1;if(g?.rg){const rg=g.rg;for(let i=0;i<d.length;i++)if(h[rg[2*i]])d[i]=0}
   if(hr.length){const mr=new Uint8Array(256);for(const [id,v] of hr)mr[id]=v;const rg=g.rg;for(let i=0;i<d.length;i++){const v=mr[rg[2*i+1]];if(v)d[i]=v}} // an earlier change: hidden = the hide index (G, rg[2 i + 1]), as the shader
   if(hk.length){const mk=new Uint8Array(256);for(const [id,v] of hk)mk[id]=v;const rg=ch.rg;for(let i=0;i<d.length;i++){const v=mk[rg[2*i+1]];if(v)d[i]=v}}histRegCache={P,key,data:d}} // an earlier change: hidden = the hide index (G)
  return{data:histRegCache.data,dims,segs,hk:hk.length>0||hr.length>0}}; // hk: a child or a result is hidden (the counting kernel then looks for the marker 200 + slot)
 const histInput=(s=histSig)=>{const P=histP,g=s[2]>0||!P.vd.data?P.half||P.vd:P.vd,v=gpuVolumeTarget(),mask=s[0],dr=shadeDataRange(),ax=dr?dataAxis():null,br=ax&&!ax.hu?{min:ax.min,max:ax.max}:null; // build after 703: data that is not CT-like (MRI 0..65535, 8-bit, slope-scaled) is counted in equal bins over its own range (binRange), CT stays in 1-HU bins
  return{key:P.key+'|'+s.join(',')+(br?'|ax'+br.min+':'+br.max:''),binRange:br,grid:g,shownMask:mask,volDims:v?[v.columns,v.rows,v.slices]:g.dims,
   region:s===shadeSig?null:histRegionOf(P),cls:s[1]>0?P.cls:null,
   hu:s[1]>0?null:{ranges:Array.from(s.subarray(6,14)),maskOnly:s[4],em:s[3],edit:P.edit?.data?{data:P.edit.data,dims:P.edit.dims,linear:s[5]>0}:null}}};
 const histRun=()=>{const P=histP;if(!P||!hist.isOpen||!material)return;histSigInto(P,material.uniforms,histSigNow);
  if(P===histFor){let same=true;for(let i=0;i<15;i++)if(histSigNow[i]!==histSig[i]){same=false;break}if(same)return}
  histFor=P;histSig.set(histSigNow);labelHist.run(histInput())};
 const histForce=()=>{histFor=null;histRun()}; // the self-check: the same pass again
 // the AUTO shading range of each segment (cap-shade.js autoShadeRange, 2nd..98th percentile of the values of the segment's voxels): a second label pass of the board's own counting (vr-label-histogram.js: the same path the shader
 // takes for the data in use, the card priority and the processing mask already in it), run without the board, with the analysis colours left out (region null: a voxel's label is its segment's slot) and with every segment of the session counted
 // (segAvail, shown or hidden in VR: a hide / show needs no new pass). result.hists[1 + slot] = the values of the voxels drawn as that segment. Time-sliced like the board (the XR frame waiters, a worker). Asked for (shadeAuto.request) by the
 // frame loop when the data was bound or a slot's threshold min / max changed (shadeMM), debounced 300 ms; the result replaces the previous value only when it is ready (segments.js).
 const shadeHist=createVrLabelHistogram({yieldFn:()=>histYield(),budget:()=>histBudget()}),shadeSig=new Float64Array(15),shadeMM=new Float64Array(8).fill(NaN);
 const shadeAvailMask=()=>{let m=0;const ks=gpuSegmentOrder();for(let i=0;i<4;i++)if(segAvail(segmentState[ks[i]]))m|=1<<i;return m};
 const shadeAuto=createShadeAutoScheduler({
  compute:async(keys,stale)=>{const P=histP;if(!P||!material)return null;if([...storeStatus.map.values()].some(s=>s.state==='saving'))return null; /* not now while the VR prep cache is being written (retried: retryDelay 1000 ms x 60) */ histSigInto(P,material.uniforms,shadeSig);shadeSig[14]=0; /* the auto shading range does not depend on which results are shown (region null) */shadeSig[0]=shadeAvailMask();
   const data=shadeDataRange();if(!data)return null;const inp=histInput(shadeSig);inp.region=null;inp.binRange={min:data.min,max:data.max};inp.key='shade|'+data.min+'|'+data.max+'|'+inp.key; // 4096 equal bins over the data's own range (not 1-HU bins from -1024: MRI data counts right)
   const ok=await shadeHist.run(inp);if(!ok||stale())return null;
   const r=shadeHist.result,ks=gpuSegmentOrder(),out={};for(const k of keys){const sl=ks.indexOf(k);if(sl>=0)out[k]=r.hists[1+sl]||null}return out},
  apply:applyShadeAutoHistograms,cancel:()=>shadeHist.cancel(),retryDelay:1000,retries:60});
 const histTarget=new THREE.Vector3();let histPlaced=false,histHeld=null;
 const computeHistTarget=()=>{histTarget.copy(head).addScaledVector(headFwd,HIST_OFFSET.fwd).addScaledVector(headLeft,HIST_OFFSET.left);histTarget.y-=HIST_OFFSET.down};
 const placeHistNow=()=>{if(histHeld){scene.attach(hist.group);histHeld=null}readHead();computeHistTarget();hist.group.position.copy(histTarget);hist.group.lookAt(head);histPlaced=true};
 const histRes=[]; // reused: the laser test of the board allocates no result array
 // the trigger on an end of the board's x axis drags that end (the window follows at
 // ~12 Hz on the board; on release it becomes the shared 手動 range of the PC chart, setHistogramRange); on 「自動」 it goes back to auto.
 // histAxis = the hand dragging (null: none); cleared on release, disconnect, board close and session end. The laser may leave the board while
 // dragging: its x is taken on the board's plane. Reused objects only (no allocation per frame).
 let histAxis=null;const histLocal=new THREE.Vector3(),histQ=new THREE.Quaternion(),histN=new THREE.Vector3(),histO=new THREE.Vector3(),histPlane=new THREE.Plane();
 const histTargetOf=hit=>{histLocal.copy(hit.point);hist.board.worldToLocal(histLocal);return hist.axisTargetAt(histLocal.x,histLocal.y)};
 // while dragging, that hand's laser ends on the board's plane and hovers nothing behind it (3D, points, menu, rings): the controller
 // loop uses histAxisBd (reused) for that hand instead of its board hits, as the old histDragOut did
 const histAxisOut={distance:0.6},histAxisBd={menu:null,help:null,hist:histAxisOut,wheel:null,pwheel:null,undoBtn:null,hu:null,ev:null};
 const histAxisFollow=()=>{const c=histAxis;if(!c)return;setRay(c);hist.board.getWorldQuaternion(histQ);hist.board.getWorldPosition(histO);histN.set(0,0,1).applyQuaternion(histQ);histPlane.setFromNormalAndCoplanarPoint(histN,histO);
  if(raycaster.ray.intersectPlane(histPlane,histLocal)){histAxisOut.distance=raycaster.ray.origin.distanceTo(histLocal);hist.board.worldToLocal(histLocal);hist.moveAxisDrag(histLocal.x)}};
 const histAxisEnd=commit=>{if(!histAxis)return;histAxis=null;if(!commit){hist.cancelAxisDrag();return}const w=hist.endAxisDrag();if(w)setHistogramRange({mode:'manual',lo:w[0],hi:w[1]})};
 const histHit=c=>{if(!hist.isOpen||hist.group.parent===holdOf(c))return null;setRay(c);histRes.length=0;return raycaster.intersectObject(hist.board,false,histRes)[0]||null}; // the laser stops on the board (it has no widgets)
 const unsubHist=onHistogramChange(()=>hist.invalidate()); // the PC display range / scale
 startupAdd(unsubHist);
 // a region shown / hidden (VR's own toggles, or the page): the result's texel of the look-up table is rewritten (refreshRegionLut), the menu redraws. Never a preparation: the prepared data does not depend on the flag (shownRegions)
 const unsubRegionVis=onRegionVisibleChange(()=>{visGen++;if(!running)return;try{refreshRegionLut()}catch(e){console.warn(e)}if(ui.open)menu.refresh()});
 startupAdd(unsubRegionVis);
 // an earlier change: a result's SHAPE hidden / shown (region.hidden, the page's 表示): its texel's hide bits are rewritten (refreshRegionLut, the partner's table with it), nothing else (no preparation). The laser / point tests read the same table.
 const unsubRegionHid=onRegionHiddenChange(()=>{visGen++;if(!running)return;try{refreshRegionLut()}catch(e){console.warn(e)}if(ui.open)menu.refresh()}); // stage 3: the board's 表示 toggles and 「すべて表示（隠 N）」 follow
 startupAdd(unsubRegionHid);
 // a child segment's look changed (shown flag, shading range; the page's, VR's menu, a project): its look-up table row is rewritten (never a preparation); the menu follows
 const unsubLook=onChildRenderChange(()=>{if(!running)return;try{refreshChildLut()}catch(e){console.warn(e)}syncChildSegments();if(ui.open)menu.refresh()});
 startupAdd(unsubLook);
 const unsubShade=onShadeAutoChange(()=>{if(ui.tab===12&&running)menu.refresh()});
 startupAdd(unsubShade);
 const unsubShadeKids=onShadeAutoChange(()=>{if(running)try{refreshChildLut()}catch(e){console.warn(e)}}); // an auto shading range arrived: the child segments' look-up table follows //: an auto shading range is ready: the 濃淡の範囲 page shows it
 startupAdd(unsubShadeKids);
 // the pass works at most ~2 ms at a time and then waits for the next XR frame (histYield, resolved in the frame loop; window rAF and idle
 // callbacks do not run during an XR session). The 100 ms timer keeps it going if XR frames stop (headset off).
 // the pass may work longer in a frame with headroom: HIST_HEAD of the frame period minus this frame's own JS + render submit time (the
 // pass runs right after the frame callback, before the frame is handed over), never under 2 ms nor over 4 ms. histCbMs / histPerMs are set at the end of every frame.
 // The counting itself runs in a worker (vr-label-histogram.js); the frame only copies one slice per message.
 let histCbMs=8,histPerMs=1000/72;const HIST_HEAD=0.55;
 const histBudget=()=>Math.max(2,Math.min(4,HIST_HEAD*histPerMs-histCbMs));
 const histWaiters=[];const histYield=()=>new Promise(r=>{histWaiters.push(r);setTimeout(r,100)});
 const releaseHistWaiters=()=>{if(!histWaiters.length)return;for(let i=0;i<histWaiters.length;i++)histWaiters[i]();histWaiters.length=0};
 const setHistOpen=on=>{if(on===hist.isOpen)return;if(!on)histAxisEnd(false);hist.setOpen(on);if(on){histRun();if(poseAt)placeHistNow();else histPlaced=false}else{if(histHeld){scene.attach(hist.group);histHeld=null}if(labelHist.busy){labelHist.cancel();histFor=null}releaseHistWaiters()}};
 // ring menus (vr-ring.js): the quick ring around the hand (A/X short) and the point ring (long press on a point)
 const wheel=createRingMenu(THREE),pointWheel=createRingMenu(THREE);scene.add(wheel.mesh);scene.add(pointWheel.mesh);
 // 実寸 (real size). scaleTag: 「×N（実寸比）」 under the volume's lowest bounding-box corner; the 実寸 button (表示 tab) sets 1x.
 // Scale limits: 1x .. 0.30 m longest side (vr-real-scale.js); data over 30 cm is fitted to 0.30 m and locked (no pinch scale), the tag still shows the true ratio
 const scaleTag=createScaleTag(THREE);scene.add(scaleTag.mesh);
 // the floating 「元に戻す」 board shown for FLING_UNDO_MS after a section was deleted (laser-clickable; hidden until then)
 const undoBtn=createUndoButton(THREE);scene.add(undoBtn.mesh);
 // the board that says 「読み込み中」 while the data is switched (the volume is hidden then): the data, the step, the time. Redrawn at most twice a second.
 let loadInfo=null,loadDrawn=0;
 const loadBoard=makeMenu(820,300,0.46,HELP_RES);startupAdd(()=>loadBoard.dispose());loadBoard.mesh.visible=false;scene.add(loadBoard.mesh);
 // n736: the same board says 「切り出し中」 while a part is being cut out (loadInfo.cut: set by partDetach, which ends it; the stages / the title / the line of seconds are PART_TEXT's). partCutLive (the part block): a cut is under way.
 // partCutEnd(info): the board of THAT cut goes (info omitted: whichever cut is on it), a board of the data switch / the pair is never touched. The frame ends a cut board whose cut is over (belt and braces), the page / headset going hidden ends it too.
 let partCutLive=()=>false;
 const partCutEnd=info=>{if(loadInfo&&loadInfo.cut&&(!info||loadInfo===info)){loadInfo=null;loadBoard.mesh.visible=false}};
 const sectionCadence=createSectionCadence();
 const partCutVis=()=>{sectionCadence.reset();invalidateZoomWarning();partResetHeldTrack();if(document.visibilityState==='hidden'||session?.visibilityState==='hidden')partCutEnd()};
 loadBoard.onDraw(()=>{
  const li=loadInfo,w=[];if(!li)return w;
  const cut=!!li.cut,seq=cut?PART_CUT_STAGES:SWAP_STAGES,PTc=PART_TEXT[ja?'ja':'en'];
  const st=cut?{prep:PTc.cutPrep,calc:PTc.cutCalc,finish:PTc.cutFinish}[li.stage]||'':L.sw.stages[li.stage]||'',idx=Math.max(0,seq.indexOf(li.stage)),f=cut?Math.min(1,(idx+0.5)/seq.length):Math.min(1,(idx+(li.sub||0))/seq.length),secs=Math.round((performance.now()-li.t0)/1000); // a cut: the share of the stages (an estimate: the middle of the stage it is in)
  w.push({type:'label',x:36,y:62,text:cut?PTc.cutTitle:li.error?L.sw.failed:L.sw.title,bold:true,size:40,color:li.error?'#ff8a80':'#fff'});
  w.push({type:'label',x:36,y:128,text:li.name,size:34,color:'#ffd27a'});
  w.push({type:'label',x:36,y:186,text:li.error?li.error:st+(li.text?' · '+li.text:''),size:28});
  w.push({type:'draw',draw:ctx=>{ctx.fillStyle='#26313b';ctx.beginPath();ctx.roundRect(36,212,748,18,9);ctx.fill();if(!li.error){ctx.fillStyle='#2d6cdf';ctx.beginPath();ctx.roundRect(36,212,Math.max(18,748*f),18,9);ctx.fill()}}});
  w.push({type:'label',x:36,y:272,text:cut?PTc.cutSecs.replace('{s}',secs):li.error?L.sw.retry:L.sw.note.replace('{s}',secs),size:24,color:'#9fb3c3'});
  return w;
 });
 const placeLoadNow=()=>withFront(()=>{readHead();loadBoard.mesh.position.copy(head).addScaledVector(headFwd,VOLUME_FWD-0.05);loadBoard.mesh.position.y=head.y-0.05;loadBoard.mesh.lookAt(head)}); // in front of where the session was facing, not where the head looks now (the visitor may turn while it loads)
 // the level / data buttons: the first press arms the button (RESET_ARM_MS), the second one switches; the sections, points and labels of the data in view are not kept
 // where a switch spent its time and which caches helped, as one line (the 詳細 tab): the stage times (the stage log holds the START of each stage), the page's own caches, the VR data cache
 const stagesLine=(log,ls,pi,ja)=>{const st=[];for(let i=0;i<log.length-1;i++){const [n,t]=log[i];if(n.includes(':')||n==='bind'||n==='refine')continue;let e=log.slice(i+1).find(x=>!x[0].includes(':'));if(e)st.push(n+' '+((e[1]-t)/1000).toFixed(1))}
  const c=[];if(ls&&ls.sampleFiles!=null)c.push((ja?'練習DICOM':'DICOM')+' '+(ls.sampleCached|0)+'/'+ls.sampleFiles);if(ls&&ls.ensures&&ls.ensures.length){const en=ls.ensures,fh=en.filter(e=>e.filtered&&e.hit).length,fm=en.filter(e=>e.filtered&&!e.hit).length,pl=en.length-fh-fm;c.push((ja?'3D体積 フィルター済 ':'3D volume filtered ')+fh+(ja?' 再利用 / ':' hit / ')+fm+(ja?' 計算, 未フィルター ':' miss, unfiltered ')+pl)}if(ls&&(ls.runsHit||ls.runsMiss||ls.runsUncached))c.push((ja?'領域':'runs')+' '+(ls.runsHit|0)+(ja?'再利用/':' hit / ')+(ls.runsMiss|0)+(ja?'計算/':' miss / ')+(ls.runsUncached|0)+(ja?'対象外':' n/a'));
  return(st.length?(ja?' · 段階(秒) ':' · stages (s) ')+st.join(' '):'')+(c.length?(ja?' · キャッシュ ':' · caches ')+c.join(', '):'')};
 const levelNameOf=id=>{const l=datasetForSample(id);return l?datasetLabel(l,tr):String(id)}; // the marmoset (not a level) by its plain name
 const levelSwitchOn=()=>sampleHasLevel(globalThis.__vrlOpenSample); // the data in view is a practice dataset WITH a level (event-mode.js): only then is there a switch (row / tab / press). No level, or the visitor's own DICOM (its unsaved work would be discarded by two presses): the data is shown alone
 const swapArmedId=()=>{const a=ui.swapArm;return a&&performance.now()<a.until?a.id:null};
 const swapPress=setId=>{
  if(ui.swapBusy||!setId||!canSwitchData(globalThis.__vrlOpenSample,setId))return; // from a level's data to a level's data only
  if(setId===globalThis.__vrlOpenSample&&!(ui.swapFailed||!P||!mesh))return; // the data in view: nothing to do; but after a failed switch (nothing bound) the same level can be tried again
  const r=resetPress(swapArmedId()===setId?ui.swapArm.until:0,performance.now());
  if(r.fire){ui.swapArm=null;void swapData(setId)}else{ui.swapArm={id:setId,until:r.armedUntil};setTimeout(()=>{if(ownsSession())menu.refresh()},RESET_ARM_MS+80)}
  menu.refresh();
 };
 // ---- stage 3 of the sample pairs: the pair row of the menu. The row exists while the data in view is a practice dataset that has a partner folder (docs/sample-pairs.json, judged from what the visitor has open: __vrlOpenSample),
 // whatever its level (sample7 has none: the row is alone there). It says 「<the partner's sample.json name>と並べる」, and 「並べるのをやめる」 while the partner is beside it. A press starts / stops it (startPair / stopPair, module level);
 // the load board of the data switch (loadBoard / loadInfo) shows the reading while it loads. Where: the かんたん menu's row above the bottom row (event-mode.js simpleMenuLayout o.pair), the full menu's データ tab.
 // Nothing is read for it before the session has its data (sample-pairs.json: once per page, partner's sample.json: once per data in view); a dataset without a partner shows nothing.
 let pairInfo={id:null,dir:'',name:null},pairInfoGen=0,pairLoading=null;
 const pairRowOn=()=>!!pairInfo.id&&pairInfo.id===globalThis.__vrlOpenSample&&!!P&&!!mesh&&!ui.swapFailed;
 const pairNameOf=()=>{const n=pairInfo.name;return (n&&(ja?n.ja:n.en))||pairInfo.dir}; // a name that cannot be read: the folder's own name
 const pairDataName=part=>part?pairNameOf():(practiceSeriesName(globalThis.__vrlOpenSample,ja?'ja':'en')||L.pairMainName); // the name of a dataset of the pair in the menu's language (part: the partner): the partner's sample.json name, the primary's registry name
 const pairShownNow=()=>!!pairStatus()&&!!pairHost?.shown();
 const pairRowText=()=>pairShownNow()?tr('evPairStop'):tr('evPairWith').replace('{name}',pairNameOf());
 const refreshPairInfo=async()=>{
  const id=globalThis.__vrlOpenSample||null,gen=++pairInfoGen;
  const none=()=>{if(pairInfo.id){pairInfo={id:null,dir:'',name:null};menu.refresh()}};
  if(!id)return none();
  try{await loadSamplePairs()}catch{}
  if(gen!==pairInfoGen||!running)return;
  const l=samplePartners(id);if(!l.length)return none();
  const dir=l[0].dir; // one row: the first partner folder
  if(pairInfo.id===id&&pairInfo.dir===dir)return;
  const name=await loadPartnerName(id,dir);if(gen!==pairInfoGen||!running)return;
  pairInfo={id,dir,name};menu.refresh();
 };
 const pairBoardEnd=info=>{if(loadInfo===info){loadInfo=null;loadBoard.mesh.visible=false}};
 const pairToggle=async()=>{
  if(ui.swapBusy||pairLoading||selfCheck.active||loadInfo?.cut||!pairRowOn())return; // n736: not while the board says a part is being cut out (one board)
  if(pairShownNow()){stopPair();menu.refresh();return} // beside it: take it away
  const id=pairInfo.id,dir=pairInfo.dir,info={name:pairNameOf(),stage:'load',text:'',t0:performance.now(),error:'',frac:0,sub:0,peak:0};
  pairLoading=info;loadInfo=info;loadBoard.refresh();placeLoadNow();menu.refresh();
  const stage=n=>{if(loadInfo!==info)return;info.stage=n;info.text='';info.sub=0;loadBoard.refresh()};
  let r=null;
  try{
   r=await startPair(id,dir,{onStage:stage,
    onRead:(done,total)=>{if(loadInfo!==info)return;info.text=L.sw.phases.read+' '+done+' / '+total;info.sub=total?done/total:0;loadBoard.refresh()},
    onProgress:({phase,done,total})=>{if(loadInfo!==info)return;info.text=L.sw.phases[phase]?L.sw.phases[phase]+(phase==='read'||phase==='copy'?' '+done+' / '+total:phase==='cache'&&total?' '+Math.round(done*100/total)+' %':''):'';info.sub=(phase==='read'||phase==='copy'||phase==='cache')&&total?done/total:0;loadBoard.refresh()}});
  }catch(e){r={ok:false,reason:'failed',error:String(e&&e.message||e).slice(0,80)}}
  if(pairLoading===info)pairLoading=null;
  pairBoardEnd(info); // the board of the data switch says how to retry it (「データ」から選び直す): not true here, so a failure is a line in the status instead
  if(!r.ok&&r.reason==='failed')flashMsg(L.failed+(r.error||''),5000);
  menu.refresh();
 };
 let flingDbg=null; // debug mode only: the measured values of the last section release (vr-fling-debug.js), made at the first release in debug mode; nothing otherwise
 const realLongMm=()=>{
  const a=activeSeries;if(!a)return 0;
  const x=a.columns*a.spacingX,y=a.rows*a.spacingY,z=a.slices.length*a.spacingZ;
  return Number.isFinite(x)&&x>0&&Number.isFinite(y)&&y>0&&Number.isFinite(z)&&z>0?Math.max(x,y,z):0;
 };
 // Shared display-size policy, including local DICOM. Consent is for this installed dataset / pair only.
 // Reference: Mouse abdomen, 512 × 0.118 mm × 3 = 181.248 mm.
 // Round down to a millimetre. The cap is shared by every dataset.
 const NORMAL_ZOOM_M=.181;
 const normalZoomM=mm=>Math.min(.30,Math.max(NORMAL_ZOOM_M,Number.isFinite(mm)&&mm>0?mm/1000:0));
 let zoomEpoch=0,zoomConsent=null,zoomWarning=0,zoomWarningEpoch=null,zoomWaitRelease=false,zoomMainDraw=false,zoomWarningDrawn=false;
 let zoomHandFrame=-1,zoomRawHand=null;
 const zoomPresentedInputs=new Map();
 const zoomTracked=(c,e)=>{
  if(!c.visible||!c.userData.source||e.data!==c.userData.source||zoomPresentedInputs.get(c)!==e.data)return false;
  if(!isHand(c.userData.source))return true;
  const h=c.userData.hs;
  return !!(e.handPinch&&h?.has&&!h.held&&!(h.carry?.active&&h.carryLost)&&handIn.rayOn(c)&&(h.mode==='point'?(zoomRawHand===c?e.pointFresh===true:h.pointRayAt===zoomHandFrame):h.rayAt===zoomHandFrame||zoomRawHand===c));
 };
 const zoomSelectHeld=new Set(),zoomSqueezeHeld=new Set();
 const zoomInputsNeutral=(except=null)=>{
  if(grabbing.size||zoomSqueezeHeld.size)return false;
  for(const c of controllers){
   if(c===except)continue;
   const hs=c.userData.hs;
   if(isHand(c.userData.source)){if(hs?.pinch?.pressed||hs?.pinch?.pinched||hs?.grab?.active)return false}
   else if(zoomSelectHeld.has(c))return false;
  }
  return true;
 };
 const zoomBound=(extended,lm=realLongMm(),other=pair?.on?pair:null)=>{
  const main=extended ? .30 :normalZoomM(lm),n=other?.longUnits;
  return n>0?Math.min(main,(extended ? .30 :normalZoomM(other.longMm))*NORM_LONG/n):main;
 };
 const zoomExtended=()=>zoomConsent===zoomEpoch;
 const zoomLimit=()=>zoomBound(zoomExtended());
 const zoomCanExtend=()=>!!mesh?.parent&&!ui.swapBusy&&zoomBound(true)>zoomBound(false)+1e-9;
 const resetZoomContext=()=>{stopZoomInput();zoomEpoch++;zoomConsent=null;zoomWarning=0;zoomWarningEpoch=null;zoomPresentedInputs.clear()};
 const zoomCapLabel=m=>Number((m*100).toFixed(1))+' cm';
 const zoomClamp=(s,lm=realLongMm())=>clampScale(s,lm,zoomLimit());
 const stopZoomInput=()=>{
  if(grabbing.size)zoomWaitRelease=true;
  twoHand=null;dragging=null;
  for(const c of controllers)c.userData.menuHold=null;
 };
 const requestZoomOverride=()=>{if(!zoomCanExtend()||zoomExtended())return;stopZoomInput();zoomPresentedInputs.clear();zoomWarningEpoch=zoomEpoch;zoomWarning=1};
 const acceptZoomOverride=()=>{
  if(zoomWarning!==2||zoomWarningEpoch!==zoomEpoch||session.visibilityState!=='visible'||!zoomCanExtend()||zoomExtended())return;
  zoomWarning=0;stopZoomInput();zoomWaitRelease=true;zoomConsent=zoomEpoch; // no size write on acceptance
 };
 // Only a draw of this board in the main XR scene can qualify. No-pose,
 // hidden and offscreen draws cannot arm confirmation.
 menu.mesh.onAfterRender=()=>{if(zoomMainDraw&&zoomWarning)zoomWarningDrawn=true};
 const rememberZoomInputs=now=>{
  zoomPresentedInputs.clear();
  if(!zoomWarningDrawn||!ui.open||!menu.mesh.visible||session.visibilityState!=='visible')return;
  for(const c of controllers){
   const source=c.userData.source,h=c.userData.hs;
   if(c.visible&&source&&(!isHand(source)||(h?.has&&!h.held&&!(h.carry?.active&&h.carryLost)&&h.rayAt===now&&(h.mode!=='point'||h.pointRayAt===now)&&handIn.rayOn(c))))zoomPresentedInputs.set(c,source);
  }
 };
 const invalidateZoomWarning=()=>{if(zoomWarning)zoomPresentedInputs.clear();if(zoomWarning===2){zoomWarning=1;menu.refresh()}};
 const zoomWarningSubmitted=()=>{
  if(zoomWarning!==1||zoomWarningEpoch!==zoomEpoch||!zoomWarningDrawn||session.visibilityState!=='visible'||!ui.open||!menu.mesh.visible||!zoomInputsNeutral())return;
  zoomWarning=2;menu.refresh();
 };
 const restoreZoomLimit=()=>{
  if(!zoomExtended())return;
  stopZoomInput();zoomConsent=null;holder.scale.setScalar(zoomClamp(holder.scale.x));
 };
 const setRealSize=()=>{const s=realHolderScale(realLongMm());if(!s)return;holder.scale.setScalar(zoomClamp(s));if(twoHand){twoHand.s0=s;twoHand.d0=Math.max(handDist(),1e-3)}};
 // the 拡大率 slider of the menus (かんたん and 表示 tab). pos 0..1 (log between the limits, vr-real-scale.js posToScale; clamped by clampScale) sets the holder scale at once; like setRealSize it re-bases a running two-hand pinch
 // (s0 / d0 from now) so that the pinch does not jump back. Locked data: nothing. Nothing is saved: the scale is the session's.
 const scaleSlide=pos=>{if(zoomWaitRelease)return;const lm=realLongMm(),max=zoomLimit();if(scaleLimits(lm,max).locked)return;const s=posToScale(pos,lm,max);holder.scale.setScalar(s);if(twoHand){twoHand.s0=s;twoHand.d0=Math.max(handDist(),1e-3)}};
 // what the slider shows now: knob position, value text (the scale tag's: 「×N（実寸比）」, nothing when the size is unknown) and the locked state (text = the 実寸 button's 「実寸にできません（30cm超）」)
 let scaleMenuKey='',scaleMenuAt=0; // the menu is redrawn when the scale changes elsewhere (pinch, 実寸, 正面に戻す, data switch), at most every 90 ms
 const scaleNudge=(dir,steps=1)=>{if(zoomWaitRelease)return;const lm=realLongMm(),max=zoomLimit();if(scaleLimits(lm,max).locked)return;const s=scaleStep(holder.scale.x,dir,lm,steps,max);holder.scale.setScalar(s);if(twoHand){twoHand.s0=s;twoHand.d0=Math.max(handDist(),1e-3)}}; // the − / ＋ of the 拡大率: ×1/1.1, ×1.1 per press (held: one step per repeat of value-step.js), clamped to the limits; locked: nothing. Re-bases a running pinch like scaleSlide
 const scaleHold=dir=>({action:()=>scaleNudge(dir),hold:()=>scaleNudge(dir)});
 const scaleView=()=>{const lm=realLongMm(),max=zoomLimit(),lim=scaleLimits(lm,max),m=realMagnification(holder.scale.x,lm);return{pos:scalePosOf(holder.scale.x,lm,max),text:lim.locked?(lm>max*1000+1e-6?zoomCapLabel(max)+(ja?'で固定':' locked'):(ja?'実寸で固定':'Actual size, locked')):(m?magnificationText(m,language):zoomCapLabel(holder.scale.x*NORM_LONG)),locked:lim.locked}};
 let wheelOwner=null,pw=null; // pw = {c,kind,id,mode}: kind 'point' (a position point: mode 'main' = move / delete / colour / distance, or 'color' = the palette ring) or, an earlier change stage 3, 'region' (a region and / or a child segment: {rid,childKey,items,name}: the 色 / 表示 ring, region-ring.js)
 // EVERY hand's laser stops on the whole dark disc of an open ring (items and blank space alike); slot = the item under the ray or null (blank).
 // Nothing behind the disc is hit while the ray is inside it (menu / help / points / planes / volume).
 const ringHit=(c,ring)=>{if(!ring.mesh.visible)return null;setRay(c);const x=raycaster.intersectObject(ring.mesh,false)[0];if(!x||!x.uv)return null;const k=ring.slotFromUv(x.uv);return k===null&&!ring.inDisk(x.uv)?null:{distance:x.distance,slot:k}};
 // the nearest of the menu, the help board and the ring items along the ray wins; {menu,help,wheel,pwheel}
 const bhOut={menu:null,help:null,hist:null,wheel:null,pwheel:null,undoBtn:null,hu:null,ev:null}; // reused (read at once by the caller, never kept)
 const boardHits=c=>{
  const o=bhOut;o.bodyPick=undefined;o.menu=menuHit(c);o.help=helpHit(c);o.hist=histHit(c);o.wheel=ringHit(c,wheel);o.pwheel=ringHit(c,pointWheel);o.undoBtn=undoBtn.mesh.visible?(setRay(c),undoBtn.hit(raycaster)):null; // drawn without a depth test, like the rings: not hidden by tissue
  o.hu=huPanelHit(c); // the HU line's live panel (no depth test either)
  o.ev=ev?evHit(c):null; // the mission board (depth tested like the help board)
  o.wrist=handIn.wristHit(c,raycaster,setRay); // the wrist menu (a hand's ray only; null for a controller)
  // the boards are depth tested, so tissue in front of a board hides it: a board the volume surface covers along the ray is not hit (no invisible buttons, the laser goes on to the tissue).
  // The rings are drawn without a depth test and stay hit. (the surface hit is marched only when a board is under the ray)
  if(o.menu||o.help||o.hist||o.ev){const tv=(o.bodyPick=volumeHit(c))?.distance;if(!boardVisible(o.menu,tv))o.menu=null;if(!boardVisible(o.help,tv))o.help=null;if(!boardVisible(o.hist,tv))o.hist=null;if(!boardVisible(o.ev,tv))o.ev=null}
  let bd=Infinity,bk=null;for(const k of ['menu','help','hist','wheel','pwheel','undoBtn','hu','ev']){const x=o[k];if(x&&x.distance<bd){bd=x.distance;bk=k}}
  for(const k of ['menu','help','hist','wheel','pwheel','undoBtn','hu','ev'])if(k!==bk)o[k]=null;
  if(o.wrist){if(bk&&bd<o.wrist.distance)o.wrist=null;else if(bk)o[bk]=null} // the wrist menu takes part in the nearest-board choice
  return o};
 const HELP_LINE_PITCH=66; // 7 lines (the 断面 board too) on the 560 px board: the last one at 140 + 6 x 66 = 536
 help.onDraw(()=>{
  // two tabs under the page, 手順一覧 (this board's normal help text) | 詳細 (the step slides: the live tutorial while the switch is on, a READ-ONLY preview while it is off). On: starts on 詳細; off: on 手順一覧
  const tabs=tutBad?[]:panelTabs(helpShow,{act:id=>{if(id!==helpShow){helpShow=id;help.refresh()}}});
  if(helpShow==='detail'&&!tutBad){
   try{
    if(tutVr)return [...tutVr.widgets({W:820,H:PAGE_H}),...tabs]; // an exception = the normal help text
    tutPreview||=createSlideViewer({lang:ja?'ja':'en',onChange:()=>help.refresh()}); // the read-only operation guide (the deck's slides); made on the first press of 詳細 only (off: no cost before)
    return [...tutPreview.widgets({W:820,H:PAGE_H}),...tabs];
   }catch(e){tutFail(e)}
  }
  const hx=handIn.anyHand()?handIn.texts:null,w=[],lines=hx?(section.on?hx.helpSec:hx.helpBasic).slice():section.on?L.helpSec.slice():L.helpBasic.slice(); // hands: pinch / wrist menu lines
  if(ui.open)lines[lines.length-1]=hx?(ui.tab===10?hx.helpMenuSimple:hx.helpMenu):L.helpMenu; // 体験会モード: the かんたん menu (tab 10): buttons and the slice-opacity slider
  w.push({type:'label',x:36,y:60,text:L.helpT,bold:true,size:36,color:'#fff'});
  lines.forEach((t,i)=>w.push({type:'label',x:36,y:140+i*HELP_LINE_PITCH,text:'・'+t,size:30}));
  w.push(...tabs);
  return w;
 });
 // the XR camera sits at the origin (floor height) until the first
 // viewer pose arrives; the data is ready before that, so the
 // volume and menu were placed on the floor. Both now wait for a pose in the
 // loop; 詳細 shows the frame numbers and head height for a device check
 let viewerPoseRef=null;
 const poseOk=xrFrame=>{
  viewerPoseRef=null;
  try{
   const f=renderer.xr.getFrame(),rs=renderer.xr.getReferenceSpace();
   const ok=!!(f&&rs&&f.getViewerPose(rs)?.views.length);
   if(ok&&f===xrFrame&&f.session===session)viewerPoseRef=rs;
   return ok;
  }catch{return false}
 };
 let frameNo=0,poseAt=0,placePending=false,swapPlace=false;ui.placeLine='';
 // menu grab: grip while pointing at the menu moves it with the hand; released, it stays there (position becomes fixed)
 let menuHeld=null;
 const setMenuOpen=open=>{if(open)emit('menu-open');else{zoomWarning=false;emit('menu-close')}ui.open=open;menu.mesh.visible=open;if(open){placeMenuNow();ui.probeOnOpen=true}menu.refresh()}; // the 詳細 numbers are measured on the next frame after opening (not measured while closed)
 let cancelSceneBenchOnPoseChange=()=>{};
 const bringVolumeFront=()=>{cancelSceneBenchOnPoseChange();readHead();scene.attach(holder);grabbing.clear();twoHand=null;grabN=0;grab1=null;grabKind.clear();pairHeld=null;const tut=!!tutVr&&!tutBad; // while the tutorial runs the volume is within reach and large enough to grab (vr-real-scale.js tutorialHolderScale); every other start is as before
  holder.position.copy(head).addScaledVector(headFwd,tut?TUT_VOLUME_FWD:VOLUME_FWD).add(new THREE.Vector3(0,-(tut?TUT_VOLUME_DOWN:VOLUME_DOWN),0));holder.quaternion.identity();holder.scale.setScalar(zoomClamp(tut?tutorialHolderScale(realLongMm(),vrInitialScaleOf(TUT_SAMPLE)):startHolderScale(realLongMm(),baseScale,vrInitialScaleOf(globalThis.__vrlOpenSample))));if(pair?.on){holder.position.x-=holder.scale.x*pair.delta[0]/2;pairAnchorReset()}}; // stage 3: with a partner the PAIR is put in front: the middle of the two boxes (the holder's origin is the primary's centre, the partner is delta along x) // the open dataset's sample.json vrInitialScale (Lv0 bone: 4), x1 without one //: starts at 1x (real size); oversize: fitted to 0.30 m; unknown size: the old default fit
 // everything that is placed for a new data (the volume, the menu, the help / mission / HU / histogram boards) goes to its default place counted from the FRONT of the session (markFront: the head's direction when the session placed the data, or when 正面に戻す was last pressed), the head's position as it is now; whatever the user had moved goes back
 const placeAllFront=()=>withFront(()=>{bringVolumeFront();placeMenuNow();placeHelpNow();if(hist.isOpen)placeHistNow();placeHuNow()});
 // grab: one hand moves/rotates (holder follows the controller); two hands
 // scale by the change in hand distance
 const grabbing=new Set();let twoHand=null,grabN=0,grab1=null;const grabP=new THREE.Vector3(),grabQ=new THREE.Quaternion();const tmpA=new THREE.Vector3(),tmpB=new THREE.Vector3();
 const grabKind=new Map(); // a hand that holds a volume -> 'main' (the primary) or 'pair' (the partner of a pair); set when the grip / fist takes it, forgotten in regrab once the hand has let go
 const handDist=()=>{holdOf(controllers[0]).getWorldPosition(tmpA);holdOf(controllers[1]).getWorldPosition(tmpB);return tmpA.distanceTo(tmpB)};
 const regrab=()=>{
  // Restore in the original coordinate space before a hand can reparent the holder.
  cancelSceneBenchOnPoseChange();
  scene.attach(holder);if(twoHand&&scaleChanged(twoHand.sg,holder.scale.x))emit('scale');twoHand=null;
  // tutorial signals: 'grab' when a grip takes the volume, 'grab-move' when a one-hand hold ends having moved / turned it (tutorial-signal.js poseMoved)
  if(grab1&&poseMoved(grabP,grabQ,holder.position,holder.quaternion))emit('grab-move');grab1=null;
  if(grabbing.size>grabN)emit('grab');grabN=grabbing.size;
  for(const c of [...grabKind.keys()])if(!grabbing.has(c))grabKind.delete(c);
  pairHeld=null;
  if(pair?.on&&[...grabbing].some(c=>grabKind.get(c)==='pair')){ // a hand holds the PARTNER of a pair: every dataset has its own grip (pairGrabPlan)
   const hands=[...grabbing],isP=c=>grabKind.get(c)==='pair',plan=pairGrabPlan(hands.map(c=>isP(c)?'pair':'main'));
   if(plan.scale&&!zoomWaitRelease)twoHand={d0:Math.max(handDist(),1e-3),s0:holder.scale.x,sg:holder.scale.x}; // two hands on the SAME dataset: the one magnification of the pair (real size) changes
   else{
    if(plan.moveMain){grabP.copy(holder.position);grabQ.copy(holder.quaternion);grab1=true;holdOf(hands.find(c=>!isP(c))).attach(holder)}
    if(plan.movePair)pairHold(hands.find(isP)); // one hand on each dataset: each moves / turns its own (the other stays where it is in the room)
   }
  }
  else if(grabbing.size===2&&!zoomWaitRelease)twoHand={d0:Math.max(handDist(),1e-3),s0:holder.scale.x,sg:holder.scale.x};
  else if(grabbing.size===1){grabP.copy(holder.position);grabQ.copy(holder.quaternion);grab1=true;holdOf([...grabbing][0]).attach(holder)}
 };
 const dropPairGrips=()=>{pairHeld=null;for(const [c,k] of [...grabKind])if(k==='pair')grabbing.delete(c);grabKind.clear();regrab()}; // the partner is gone (stopPair): a hand that held it lets go
 // hand-held sections: up to 4 square frames, local X =
 // plane normal (held like a blade). A frame is held only while the chosen
 // button (grip or trigger) is pressed near it; on release it stays fixed in
 // the volume. B/Y short press shows / hides the sections, long press adds
 // one. Each plane: clip or not, side (one-side mode), own frame colour.
 // soft gold, sky, rose, mint for the planes; the hands use vivid orange / indigo outside that set
 const MAX_PLANES=MAX_SECTION_PLANES,LONG_PRESS=600;const dedFull=tg=>planes.length>=MAX_PLANES||!canAddDedicatedSection(planes,tg); // selective section: the add entrances are dark at 4 sections with a target (in all / per target)
  // 10 planes (4 before); PLANE_COLORS: vr-section-frame.js
 // thumbstick scroll: world m/s along the selected plane's normal at full deflection
 const SCROLL_SPEED=0.05;
 // selection: selected = the plane the thumbstick moves
 // sections are moved with the trigger (drag in holder space, c.userData.drag); the grip only moves the volume
 const section={on:false,selected:null},planes=[];
 const square=(h)=>new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,-h,-h),new THREE.Vector3(0,h,-h),new THREE.Vector3(0,h,h),new THREE.Vector3(0,-h,h)]);
 // handle corner per plane index: (+y,+z), (+y,−z), (−y,−z), (−y,+z)
 const HANDLE_CORNERS=[[1,1],[1,-1],[-1,-1],[-1,1]],HANDLE=0.034;
 // These flat, unlit overlay sheets have one facing at a time.
 // Keep both sides visible/pickable without Three's two transparent draws.
 const makePlane=(color,cut)=>{
  const obj=new THREE.Group(),mat=new THREE.LineBasicMaterial({color,transparent:true,depthTest:false,depthWrite:false}),h=0.12; // the frame lies inside the volume, which now writes depth: no depth test, drawn after it (renderOrder 2).: depthTest is switched per frame (frameDepthTest: tested = hidden behind tissue under 「実際に隠す」, on top while lit / without GPU occlusion); depthWrite is never on (a thin frame must not clip the labels drawn after it)
  const frameLine=new THREE.LineLoop(square(h),mat);frameLine.renderOrder=2;obj.add(frameLine);
  // A narrow band uses the plane's own colour while pointed at or held.
  const go=h+0.00075,gi=h-0.00075,gs=new THREE.Shape([new THREE.Vector2(-go,-go),new THREE.Vector2(go,-go),new THREE.Vector2(go,go),new THREE.Vector2(-go,go)]);
  gs.holes.push(new THREE.Path([new THREE.Vector2(-gi,-gi),new THREE.Vector2(-gi,gi),new THREE.Vector2(gi,gi),new THREE.Vector2(gi,-gi)]));
  const glow=new THREE.Mesh(new THREE.ShapeGeometry(gs),new THREE.MeshBasicMaterial({color,transparent:true,opacity:0.95,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false}));
  glow.material.forceSinglePass=true;glow.rotation.y=Math.PI/2;glow.renderOrder=3;glow.visible=false;obj.add(glow);
  // the inside of the frame is NOT drawn (no idle tint): the laser is hit-tested against it analytically (glassHit; it answers only where nothing else does) and it ends on the plane. While the laser is on it
  // The transparent mesh stays hidden; glassHit handles the interior analytically.
  const glass=new THREE.Mesh(new THREE.PlaneGeometry(2*h,2*h),new THREE.MeshBasicMaterial({color,transparent:true,opacity:0.07,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false}));
  glass.material.forceSinglePass=true;glass.rotation.y=Math.PI/2;glass.renderOrder=1;glass.visible=false;obj.add(glass);
  // handle: small square outside a corner with the plane's number (menu 断面1..4), drawn by refreshHandles
  const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
  const handle=new THREE.Mesh(new THREE.PlaneGeometry(HANDLE,HANDLE),new THREE.MeshBasicMaterial({map:tex,transparent:true,toneMapped:false,side:THREE.DoubleSide,depthTest:false,depthWrite:false}));
  handle.rotation.y=Math.PI/2;handle.material.forceSinglePass=true;handle.renderOrder=3;handle.userData.ctx=canvas.getContext('2d');obj.add(handle);
  // one-side mode: side picks the kept half along local X; the
  // arrow points at the removed half.: shown only while the plane is lit / grabbed (the glow loop in the frame update), short (ARROW_LEN), own material (it fades; no depth test: it is on top whenever it is drawn)
  const aL=ARROW_LEN,amat=new THREE.LineBasicMaterial({color,transparent:true,opacity:0,depthTest:false,depthWrite:false});
  const arrow=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0),new THREE.Vector3(aL,0,0),new THREE.Vector3(aL,0,0),new THREE.Vector3(0.72*aL,0.22*aL,0),new THREE.Vector3(aL,0,0),new THREE.Vector3(0.72*aL,-0.22*aL,0)]),amat);
  arrow.renderOrder=2;arrow.visible=false;obj.add(arrow);
  return{obj,mat,frameLine,arrow,amat,aOp:0,aFlash:0,glow,glass,handle,h,color,cut,side:1,hand:null,own:false,ownFlash:0,lit:false}; // own: the section belongs to the PARTNER (pair only; set by the frame loop / addPlane / restoreSection); ownFlash: until when its holder box is outlined after a change; lit: the frame glows (this frame)
 };
 const disposePlane=pl=>{pl.obj.removeFromParent();pl.obj.traverse(o=>{o.geometry?.dispose()});pl.mat.dispose();pl.amat.dispose();pl.glow.material.dispose();pl.glass.material.dispose();pl.handle.material.map.dispose();pl.handle.material.dispose();if(pl.tg){pl.tg.mat.dispose();pl.tg.lab.material.map.dispose();pl.tg.lab.material.dispose()}};
 // selective section (spec §7, 専用断面の枠): a section with a target (pl.target = {kind: 'preset' | 'child', key}) gets a second, inner outline in the target's colour and a label above the frame with the target's name on
 // the target's colour, so that it is never taken for an ordinary frame and each one says whose it is. Both follow the frame's own outline (shown, depth test, fade); the label is sized like the number tag (placeHandle)
 const TARGET_TAG_W=0.13,TARGET_TAG_H=TARGET_TAG_W*96/512;
 const targetLook=tg=>{if(tg.kind==='preset'){const g=segmentState[tg.key];return{name:tr(tg.key),color:g?.color||'#ffffff'}}const g=segmentById(tg.key);return{name:g?.name||tg.key,color:g?.color||'#ffffff'}};
 const drawTargetTag=pl=>{
  const tg=pl.tg,look=targetLook(pl.target);if(tg.name===look.name&&tg.color===look.color)return;tg.name=look.name;tg.color=look.color;
  const ctx=tg.ctx,c=new THREE.Color(look.color);tg.mat.color.copy(c);
  ctx.clearRect(0,0,512,96);ctx.fillStyle=look.color;ctx.beginPath();ctx.roundRect(0,0,512,96,22);ctx.fill();
  ctx.fillStyle=0.299*c.r+0.587*c.g+0.114*c.b>0.55?'#111':'#fff';ctx.font='bold 58px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(look.name,256,50,480);
  tg.lab.material.map.needsUpdate=true;
 };
 const setPlaneTarget=(pl,target)=>{
  pl.target=target&&(target.kind==='preset'||target.kind==='child')&&typeof target.key==='string'&&target.key?Object.freeze({kind:target.kind,key:target.key}):null;if(!pl.target||pl.tg)return pl;
  const mat=new THREE.LineBasicMaterial({color:0xffffff,transparent:true,depthTest:false,depthWrite:false}),inner=new THREE.LineLoop(square(pl.h*0.86),mat);inner.renderOrder=2;pl.obj.add(inner);
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
  const lab=new THREE.Mesh(new THREE.PlaneGeometry(TARGET_TAG_W,TARGET_TAG_H),new THREE.MeshBasicMaterial({map:tex,transparent:true,toneMapped:false,side:THREE.DoubleSide,depthTest:false,depthWrite:false}));
  lab.material.forceSinglePass=true;lab.rotation.y=Math.PI/2;lab.renderOrder=3;pl.obj.add(lab);
  pl.tg={mat,inner,lab,ctx:canvas.getContext('2d'),name:null,color:null};drawTargetTag(pl);return pl;
 };
 // number + corner of every handle from the plane's index (after add / remove, not per frame)
 // under the number, the hand that holds or last held the plane (右 / 左)
 const drawHandle=(pl,i)=>{
  const hd=pl.handle,ctx=hd.userData.ctx,hand=pl.hand==='right'?L.handR:pl.hand==='left'?L.handL:'';
  ctx.clearRect(0,0,96,96);ctx.fillStyle='#'+pl.color.toString(16).padStart(6,'0');ctx.beginPath();ctx.roundRect(0,0,96,96,18);ctx.fill();
  ctx.fillStyle='#111';ctx.textAlign='center';ctx.textBaseline='middle';
  if(hand){ctx.font='bold '+(i>=9?46:54)+'px system-ui,sans-serif';ctx.fillText(String(i+1),48,32);ctx.fillStyle='#'+HAND_COLORS[pl.hand].toString(16).padStart(6,'0');ctx.beginPath();ctx.arc(48,74,20,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.font='bold 28px system-ui,sans-serif';ctx.fillText(hand,48,76)}
  else{ctx.font='bold '+(i>=9?54:64)+'px system-ui,sans-serif';ctx.fillText(String(i+1),48,52)} // "10" in a smaller font
  hd.material.map.needsUpdate=true;
 };
 // the square may be larger (up to 1.5x) than the tag, so the tag has its own scale k (<= 1) inside the frame group: size HANDLE*k, offset from the corner (0.01+HANDLE/2)*k
 const placeHandle=(pl,hs)=>{const k=planeTagLocalScale(hs),o=pl.h+(0.01+HANDLE/2)*k,[sy,sz]=HANDLE_CORNERS[(pl.idx||0)%4];pl.handle.scale.setScalar(k);pl.handle.position.set(0,sy*o,sz*o);if(pl.tg){pl.tg.lab.scale.setScalar(k);pl.tg.lab.position.set(0,pl.h+(0.008+TARGET_TAG_H/2)*k,0)}};
 const applyFrameScale=pl=>{const hs=holder.scale.x,fs=planeFrameLocalScale(hs);if(pl.obj.scale.x!==fs)pl.obj.scale.setScalar(fs);if(pl.tagHs!==hs){pl.tagHs=hs;placeHandle(pl,hs)}};
 const refreshHandles=()=>planes.forEach((pl,i)=>{
  pl.idx=i;drawHandle(pl,i);if(pl.tg)drawTargetTag(pl);placeHandle(pl,holder.scale.x);pl.tagHs=holder.scale.x;
 });
 // side that removes the viewer's half right now (what 'near' shows)
 const chooseSide=pl=>{readHead();scene.updateMatrixWorld();pl.obj.getWorldPosition(tmpA);tmpB.set(1,0,0).transformDirection(pl.obj.matrixWorld);pl.side=tmpB.dot(tmpA.subVectors(head,tmpA))>0?-1:1};
 // grip never takes a section (it always moves the volume). A section is moved with the TRIGGER: press on its thin frame band or number tag,
 // on empty space (not on tissue), or press-and-move where the laser meets the selected section (a tap there records a point). The section follows
 // the hand rigidly (all 6 DoF, pivot = the hand; vr-point.js sectionFollowStep) with no clamping; it stays a child of the volume (holder).
 // On release the section centre is brought back inside the volume box (snapPlaneCenterIntoBox: the cut itself stays whenever the plane still meets the box).
 const snapSection=pl=>{
  if(!pl||!vrHalfExt)return;
  const n=qRot({x:pl.obj.quaternion.x,y:pl.obj.quaternion.y,z:pl.obj.quaternion.z,w:pl.obj.quaternion.w},{x:1,y:0,z:0}),k=intoBox(snapPlaneCenterIntoBox,pl.obj.position,n,planeOwnerPair(pl));
  pl.obj.position.set(k.x,k.y,k.z);
 };
 const endDrag=c=>{const dg=c.userData.drag;if(!dg)return;c.userData.drag=null;snapSection(dg.pl);menu.refresh()};
 const endAllDrags=()=>{controllers.forEach(c=>{const dg=c.userData.drag;c.userData.drag=null;if(dg)snapSection(dg.pl);const pr=c.userData.press;if(pr&&pr.dragPl)pr.dragPl=null});menu.refresh()}; // presses for record / label / point / move go on
 const draggedBy=(pl,except)=>controllers.some(x=>x!==except&&x.userData.drag?.pl===pl);
 // thin frame band of a plane (vr-point.js squareBandContains): {t (world m), pl, y, z} or null. b = 6 mm, or 0.8 degrees at a distance
 const tmpBo=new THREE.Vector3(),tmpBq=new THREE.Vector3(),tmpBs=new THREE.Vector3();
 const frameBandHit=(c,pl)=>{
  setRay(c);pl.obj.updateWorldMatrix(true,false);
  const o=tmpBo.copy(raycaster.ray.origin),q=tmpBq.copy(o).add(raycaster.ray.direction);pl.obj.worldToLocal(o);pl.obj.worldToLocal(q);q.sub(o);
  const r=rayLocalPlaneX(o,q);if(!r)return null;
  const ws=pl.obj.getWorldScale(tmpBs).x||1,b=Math.max(0.006,r.t*Math.tan(0.8*Math.PI/180))/ws;
  return squareBandContains(r.y,r.z,pl.h,b)?{t:r.t,pl,y:r.y,z:r.z}:null;
 };
  // the empty inside of a frame (invisible 'glass'): the nearest visible plane whose square the laser passes through: {t,pl,y,z,glass:true} or null. Only used when nothing else answers (resolveTriggerTarget).
 const glassHit=(c,list)=>{
  let best=null;setRay(c);
  for(const pl of list){
   pl.obj.updateWorldMatrix(true,false);
   const o=tmpBo.copy(raycaster.ray.origin),q=tmpBq.copy(o).add(raycaster.ray.direction);pl.obj.worldToLocal(o);pl.obj.worldToLocal(q);q.sub(o);
   const r=rayLocalPlaneX(o,q);if(r&&squareContains(r.y,r.z,pl.h)&&(!best||r.t<best.t))best={t:r.t,pl,y:r.y,z:r.z,glass:true};
  }
  return best;
 };
 // number tag (the handle square) the laser hits: {t,pl} or null
 const tabList=[];
 const tabHit=(c,list)=>{if(!list.length)return null;setRay(c);tabList.length=0;for(const p of list)tabList.push(p.handle);const x=raycaster.intersectObjects(tabList,false)[0];if(!x)return null;const pl=list.find(p=>p.handle===x.object);return pl?{t:x.distance,pl}:null};
 // the hand's pose in holder space (= the volume's object space): position and orientation, plain {x,y,z,w} for vr-point.js
 const tmpHq=new THREE.Quaternion(),tmpCq=new THREE.Quaternion(),tmpCp=new THREE.Vector3();
 const handInHolder=c=>{
  holder.updateWorldMatrix(true,false);c.getWorldPosition(tmpCp);holder.worldToLocal(tmpCp);
  holder.getWorldQuaternion(tmpHq).invert();c.getWorldQuaternion(tmpCq);tmpHq.multiply(tmpCq);
  return{p:{x:tmpCp.x,y:tmpCp.y,z:tmpCp.z},q:{x:tmpHq.x,y:tmpHq.y,z:tmpHq.z,w:tmpHq.w}};
 };
 // the same for a hand's palm anchor (a fist holds the section with the palm, not with the pinch ray)
 const anchorInHolder=c=>{
  const a=holdOf(c);holder.updateWorldMatrix(true,false);a.getWorldPosition(tmpCp);holder.worldToLocal(tmpCp);
  holder.getWorldQuaternion(tmpHq).invert();a.getWorldQuaternion(tmpCq);tmpHq.multiply(tmpCq);
  return{p:{x:tmpCp.x,y:tmpCp.y,z:tmpCp.z},q:{x:tmpHq.x,y:tmpHq.y,z:tmpHq.z,w:tmpHq.w}};
 };
 // a hand's wrist orientation in holder space (its palm anchor: the wrist joint's orientation, lightly filtered) for the section turn of a pinch drag; null for a
 // controller or a hand whose wrist was never tracked. Why: a hand's pinch drag took the section's turn from the group = the system's target ray in 標準, which Quest aims from
 // the shoulder and which does not roll with the wrist, so twisting the hand did not turn the section (指差し carried the wrist's turn on its ray; a fist uses the anchor).
 const wristQ=c=>isHand(c.userData.source)&&holdOf(c)!==c?anchorInHolder(c).q:null;
 // press handling per frame: long press, and the section drag in holder space (vr-point.js sectionFollowStart / sectionFollowStep)
 const tmpHs=new THREE.Vector3();
 const startDrag=(c,pr,hp)=>{
  const pl=pr.dragPl;
  if(!pl||!vrHalfExt||!planes.includes(pl)||draggedBy(pl,c)){pr.dragPl=null;return}
  if(bench.active){
   cancelSceneBenchOnPoseChange();
   if(!planes.includes(pl)){pr.dragPl=null;pr.consumed=true;return}
   hp=handInHolder(c); // the holder was restored to its pre-benchmark pose
  }
  pl.undoPairGen=null; // a new manual drag may move the frame to a different model
  const o=pl.obj,Qp0={x:o.quaternion.x,y:o.quaternion.y,z:o.quaternion.z,w:o.quaternion.w},c0={x:o.position.x,y:o.position.y,z:o.position.z};
  const hand=c.userData.source?.handedness||null;if(hand!==pl.hand){pl.hand=hand;drawHandle(pl,planes.indexOf(pl))}
  if(section.selected!==pl){section.selected=pl;pulse(c,HAPTIC.select.amp,HAPTIC.select.ms)}
  const fl=sectionFollowStart({p0:hp.p,q0:hp.q,c0,Qp0});
  c.userData.drag={pl,rel:fl.rel,Qrel:fl.Qrel,wq0:wristQ(c),Q0:Qp0,volTouched:false}; // volTouched = a grip / two-hand gesture moved the volume during the drag (no throw then).: wq0 (hands): the wrist at the grab, Q0 the section's turn then
  emit('section-drag');pr.consumed=true; // a press that became a drag never records / selects on release
  menu.refresh();
 };
 const updatePress=(c,now)=>{
  const pr=c.userData.press;if(!pr)return;
  if(pr.tp.update(now)==='long'){
   // a long press on a point: the point ring (move / delete) around it, double pulse
   if(partRingStart(c,pr.res)){pr.consumed=true;pulseTwice(c)} // an earlier change: a long press on a PART (nearer than the body's hit): its ring (戻す)
   else if(pr.res.kind==='point'){pr.consumed=true;openPointWheel(c,pr.res.ref.id);pulseTwice(c)}
   // stage 3: a long press on a REGION and / or a CHILD SEGMENT (the laser's volume hit: 解析 tab = 'label', 表面 mode = 'record', 断面 mode with the object's surface in front = 'tissue') opens the 色 / 表示 ring there (the same double pulse). The partner's bone (ref.pair),
   // a section's plane and a hit with neither a region nor a child have no ring: a long press there only does what it did (never records / pins: consumed). A distance in the making (msStart) has no ring either.
   else if(pr.res.kind==='record'||pr.res.kind==='label'||pr.res.kind==='tissue'){
    const tg=msStart()?null:ringTargetOf(pr.res.kind,pr.res.ref);
    if(tg&&openRegionRing(c,tg,pr.res.ref)){pr.consumed=true;pulseTwice(c)}
    else if(!tg&&!msStart()&&openPresetRing(c,pr.res.ref)){pr.consumed=true;pulseTwice(c)} // selective section: a parent preset's tissue (no result, no child there): its ring (「この領域の断面を追加」)
    else if(pr.res.kind!=='tissue')pr.consumed=true;
   }
   else if(pr.res.kind==='mlabel'&&pr.res.ref?.pin){const ld=c.userData.lblDrag;if(ld&&!ld.moved)resetPin(c)} // a long press on a pinned card that was not moved puts it back at its default place
  }
  // while the volume is being held by this hand or by two hands (it moves / scales), the section is not moved: the reference is taken again each frame
  const volMoves=!!twoHand||grabbing.has(c);
  if(volMoves&&!c.userData.drag&&pr.dragPl){const hp=handInHolder(c);pr.p0=hp.p;pr.q0=hp.q;if(pr.wq0)pr.wq0=wristQ(c)||pr.wq0}
  else if(!c.userData.drag&&pr.dragPl&&!(pr.dragRec&&pr.consumed)){
   // the higher threshold (DRAG_RECORD) where a tap would record a point; a long press there neither records nor drags
   const hp=handInHolder(c);holder.getWorldScale(tmpHs);
   const dp=Math.hypot(hp.p.x-pr.p0.x,hp.p.y-pr.p0.y,hp.p.z-pr.p0.z)*tmpHs.x;
   const th=isHand(c.userData.source)?handIn.dragTh(c,pr):(pr.dragRec?DRAG_RECORD:undefined); // a hand: 2 cm / 5 deg (3 cm / 7 deg on a record point), only after the delayed ray passed the pinch
   const da=qAngleDeg(qMul(hp.q,qInv(pr.q0))),wq=pr.wq0?wristQ(c):null,dw=wq?qAngleDeg(qMul(wq,qInv(pr.wq0))):0; // a hand: the wrist's turn counts too (a pure twist barely turns the system's ray)
   if(th!==null&&dragShouldStart({dPosM:dp,dAngleDeg:dw>da?dw:da,heldMs:now-pr.t0},th))startDrag(c,pr,hp);
  }
  const dg=c.userData.drag;
  if(dg&&vrHalfExt&&volMoves){const hp=handInHolder(c),o=dg.pl.obj,f=sectionFollowStart({p0:hp.p,q0:hp.q,c0:o.position,Qp0:o.quaternion});dg.rel=f.rel;dg.Qrel=f.Qrel;if(dg.wq0){dg.wq0=wristQ(c)||dg.wq0;dg.Q0={x:o.quaternion.x,y:o.quaternion.y,z:o.quaternion.z,w:o.quaternion.w}}}
  else if(dg&&vrHalfExt){
   const hp=handInHolder(c),r=sectionFollowStep({rel:dg.rel,Qrel:dg.Qrel,p:hp.p,q:hp.q});
   const wq=dg.wq0?wristQ(c):null,Qp=wq?sectionWristTurn({qw0:dg.wq0,qw:wq,Qp0:dg.Q0}):r.Qp; // a hand: the position from the ray, the turn from the wrist since the grab; a controller: as before
   dg.pl.obj.position.set(r.c.x,r.c.y,r.c.z);dg.pl.obj.quaternion.set(Qp.x,Qp.y,Qp.z,Qp.w);
  }
 };
 // volume hit (the pointer should hit the 3D object too): first voxel of a shown segment on the
 // kept side of the clipping planes (vr-pick.js); world distance or null. Frames and boards are tested first;
 // without classification bytes there is no hit.
 const tmpVo=new THREE.Vector3(),tmpVq=new THREE.Vector3();
 // diagnostics for the analysis cost bench (VR mode with results very heavy): diagAn.noRegion draws with
 // the shader variants without VRL_REGIONS, diagAn.noLabels skips the laser's volume march and the labels
 const diagAn={noRegion:false,noLabels:false};
 // VR position points (stage 3; vr-point.js): vrHalfExt / vrDims / vrFp are set when the data is ready (null before)
 // an earlier change: a point (stored as the body's voxel, unchanged) whose voxel is inside a part that is out is drawn at that voxel of the PART's mesh: it moves with the part; with the part back it is the body's place again. The marker module converts every point
 // with mesh.localToWorld of the one mesh it is given, so while a part is out it gets this stand-in: the same conversion, by the mesh of the part that owns the voxel (partOfLocal), else the body's.
 // The module converts a point's centre first and, for a point off the active section, the foot of its perpendicular (a second vector) right after it: the foot goes through the mesh chosen for its own centre, so the line never stretches from the part to the body.
 let pmCentre=null,pmPart=null;
 const partMarkMesh={updateWorldMatrix:(a,b)=>mesh.updateWorldMatrix(a,b),getWorldScale:v=>mesh.getWorldScale(v),localToWorld:v=>{if(!pmCentre)pmCentre=v;if(v===pmCentre)pmPart=partOfLocal(v);return (pmPart?pmPart.mesh:mesh).localToWorld(v)}};
 const partMeshOfLocal=l=>partOfLocal(l)?.mesh||null; // vpMeasure.update: the mesh of the part that owns a point's voxel (the distance lines / labels follow the part: a line with both ends on one part is drawn through that part's mesh, other ends each at their own point's place)
 const partPtOwn=new Map(); // the points that stand on a part that is out: id -> that part
 // the CPU hidden judgement (updateHidden) is made for a point on a part in the part's own frame (its own tissue, then the body's and the other parts' as occluders: hiddenFor), not by the body's tissue at the body's place
 const partPointsSync=()=>{
  partPtOwn.clear();if(!parts.length||!vrFp||!vrDims||!vrHalfExt)return;
  for(const c of getComments()){if(!commentMatchesSeries(c,vrFp))continue;const t=commentTarget(c,vrDims),q=t?partOfLocal(voxelToLocal(t,vrHalfExt,vrDims)):null;if(q)partPtOwn.set(c.id,q)}
 };
 let vrHalfExt=null,vrDims=null,vrFp=null,vrSpacing=null;const vpMarkers=createVrPointMarkers(THREE,scene),vpMeasure=createVrMeasure(THREE,scene),lblLit=new Set(); // lblLit: the distance labels lit this frame (laser on them / grabbed). vrSpacing: the series' voxel spacing [x,y,z] mm (the adopted one: z from the slice-spacing check), for the distances
 // surface mode (vrPointMode, kept while the page lives, default 表面). It is in force except while the 解析 tab is open (the trigger pins labels there)
 const surfaceActive=()=>vrPointMode==='surface'&&!(ui.open&&ui.tab===5),surfCursors=controllers.map(()=>createSurfaceCursor(THREE,scene)),tmpSc=new THREE.Vector3(),tmpSh=new THREE.Vector3(),tmpSs=new THREE.Vector3();
 // the cursor sits at the CENTRE of the voxel that will be recorded (sf.voxel), as a small dot
 const placeSurfCursor=(c,sf)=>{
  const X=sf.pair?pair:null,m=X?X.mesh:sf.part?.mesh.parent?sf.part.mesh:mesh,he=X?X.halfExt:vrHalfExt,dm=X?X.srcDims:vrDims; // a hit on the partner: its box, its grid; on a part taken out: the part's mesh (its local space is the body's grid)
  if(!m?.parent||!he||!dm){surfCursors[controllers.indexOf(c)].set(null);return}
  const l=voxelToLocal(sf.voxel,he,dm),vs=voxelSize(he,dm);m.localToWorld(tmpSc.set(l.x,l.y,l.z));m.getWorldScale(tmpSs);
  renderer.xr.getCamera().getWorldPosition(tmpSh);
  surfCursors[controllers.indexOf(c)].set(tmpSc,tmpSh,Math.min(vs[0]*tmpSs.x,vs[1]*tmpSs.y,vs[2]*tmpSs.z),laserColorOf(c)); // the cursor takes the hand's laser colour
 };
 // the cursor of 断面 mode is the same small dot (surfCursors), at the recorded voxel's centre projected onto the selected section
 const tmpPn=new THREE.Vector3();
 const placeSecCursor=(c,sh)=>{
  const cur=surfCursors[controllers.indexOf(c)],pl=section.selected,X=sh.pair?pair:null,m=X?X.mesh:mesh,he=X?X.halfExt:vrHalfExt,dm=X?X.srcDims:vrDims;
  if(!pl||!m?.parent||!he||!dm){cur.set(null);return}
  const l=voxelToLocal(sh.voxel,he,dm),vs=voxelSize(he,dm);m.localToWorld(tmpSc.set(l.x,l.y,l.z));m.getWorldScale(tmpSs);
  pl.obj.getWorldPosition(tmpSh);tmpPn.set(1,0,0).transformDirection(pl.obj.matrixWorld);tmpSc.addScaledVector(tmpPn,-tmpPn.dot(tmpSh.negate().add(tmpSc)));
  renderer.xr.getCamera().getWorldPosition(tmpSh);
  cur.set(tmpSc,tmpSh,Math.min(vs[0]*tmpSs.x,vs[1]*tmpSs.y,vs[2]*tmpSs.z),laserColorOf(c));
 };
 // where this controller's laser meets the SELECTED section: {distance (world m), voxel, plane} or null;
 // the section planes are the shader's uniforms (volume object space, all sections shown; cutBits: the clipping ones)
 const sectionPointOf=c=>{
  if(!section.on||bench.noSection||!section.selected||!material||!mesh?.parent||!vrHalfExt||!vrDims)return null;
  const hq=planePart(section.selected),u=hq?hq.u:material.uniforms,M=hq?hq.mesh:mesh,n=u.planeCount.value,idx=planes.indexOf(section.selected);if(!n||idx<0||idx>=n)return null; // an earlier change: a frame held by a part is in that part's uniforms and space
  setRay(c);const o=tmpVo.copy(raycaster.ray.origin),q=tmpVq.copy(o).add(raycaster.ray.direction);M.worldToLocal(o);M.worldToLocal(q);q.sub(o);
  // only the selected plane is a candidate (only: its number); the other planes still cut parts away
  const r=sectionRayHit(o,q,{halfExt:vrHalfExt,dims:vrDims,planes:u.cutPlanes.value,count:n,cutBits:u.planeCut.value,only:idx});
  if(r&&hq&&!partBoxHas(r.point,hq.box))return null; // the body's section is met inside the body's box: a part's inside the part's
  return r?{t:r.t,distance:r.t,voxel:r.voxel,plane:r.plane,point:r.point,part:hq||undefined}:null;
 };
 // record the place a laser points at on a section (断面) or on the first tissue surface (表面) as "VR ポイント N" (a position comment). own: that hand's trigger (its own laser; the caller has
 // already checked the priority and the thumbstick gate); null: the menu button, any controller whose laser is on a section (the pressing one
 // points at the menu). Nothing is recorded in 断面 without a section, or when no laser meets a section (表面: tissue surface) inside the volume (never a clamped or guessed place).
 const FRAME_HIDE_MS=300,framesHidden=()=>controllers.some(x=>x.userData.hideFrames&&(!!x.userData.source?.gamepad||isHand(x.userData.source))); // the frames are hidden: a held-toggled thumbstick click or, for a hand, the empty-space pinch held on the left hand (see the controller loop)
 // HOLDING the thumbstick click (FRAME_HIDE_MS) is a TOGGLE now (it was 'hidden while held'): hold once = the frames are hidden and stay hidden, hold again (either controller) = shown again. Releasing does nothing.
 // A hand's empty-space pinch hold is the same toggle now: FRAME_HIDE_MS held = toggleFramesHidden, released = nothing; the same ring at the ray's tip.
 const toggleFramesHidden=c=>{if(framesHidden()){for(const x of controllers)x.userData.hideFrames=false;pulse(c,0.2,25);emit('frame-show')}else{c.userData.hideFrames=true;pulse(c,0.3,25);emit('frame-hide')}}; // separate tutorial signals: 'frame-hide' only when hiding, 'frame-show' only when showing (the hand's pinch hold goes through here too)
 const HOLD_RING_SHOW_MS=80; // the long-press ring appears this long after the press (a plain short click does not flash it)
 const toggleSliceClear=c=>{ui.sliceClear=!ui.sliceClear;pulse(c,0.4,40);sliceToast.set(L.sliceT+(ui.sliceClear?L.sliceClear:Math.round(settings.sliceOpacity*100)+'%'));sliceToast.until=performance.now()+SLICE_TOAST_MS;if(sliceToast.mesh.parent!==c)c.add(sliceToast.mesh);sliceToast.mesh.visible=true;menu.refresh();emit('slice-toggle');if(ui.sliceClear)emit('slice-clear')}; // slice-toggle = every switch (tutorial ステップ5)
 // stick click short press with no visible section (planes.length===0 or section.on false), settings.stickShort 1 only (0 = the default: toggleRegionColor instead): the label cards (pinned + the lasers' hover chips) shown / hidden (labelsHidden; the pins, the segments and the results are not touched). Same toast / pulse as the slice toggle.
 const toggleRegionColor=c=>{regionColorOff=!regionColorOff;colorPick.clear();pulse(c,0.4,40);try{refreshRegionLut();refreshChildLut()}catch(e){console.warn(e)}if(ui.open)menu.refresh();sliceToast.set(L.regColT+(regionColorOff?L.labelHid:L.labelShow));sliceToast.until=performance.now()+SLICE_TOAST_MS;if(sliceToast.mesh.parent!==c)c.add(sliceToast.mesh);sliceToast.mesh.visible=true} // stick click short, no section, stickShort 0: the regions' colours off / on (one re-upload of the 4 KB table)
 let labelsHidden=false;const toggleLabelsHidden=c=>{labelsHidden=!labelsHidden;pulse(c,0.4,40);sliceToast.set(L.labelT+(labelsHidden?L.labelHid:L.labelShow));sliceToast.until=performance.now()+SLICE_TOAST_MS;if(sliceToast.mesh.parent!==c)c.add(sliceToast.mesh);sliceToast.mesh.visible=true}
 // the empty-space pinch of a hand (hands only; vr-hand.js EMPTY_PINCH). "Empty" = the laser hits nothing interactive (resolveTriggerTarget: 'empty' / 'none': no point, label,
 // frame, tissue, board, ring or wrist menu). RIGHT hand = the B/Y button (c.userData.vB is read by the B/Y code of the controller loop: short = sections shown / hidden, long = add one, the same
 // functions and progress ring); LEFT hand held FRAME_HIDE_MS = the thumbstick click's hold (the frames toggled,; its short click, the slice transparent, is the double pinch below).
 // Dropped (nothing fires on release) when the hand travels more than 5 cm, the laser reaches a target, a drag / grab starts, or the wrist menu appears. Never with the palm turned to the face
 // (the system menu / home gesture), during a grab / drag, while the wrist menu is shown or a distance is being made.
 const onSectionRes=r=>r.kind==='section'||(r.kind==='record'&&!!r.ref?.plane); // the laser is on a section: its frame / tag / empty inside, or its plane (a point would be recorded there)
 const empP=new THREE.Vector3(),empQ=new THREE.Vector3(),isEmptyKind=k=>k==='empty'||k==='none';
 const empStart=(c,res,now)=>{
  if(!isEmptyKind(res.kind)||msStart()||handIn.palmToFace(c)||handIn.wristShown||handIn.grabbing(c)||c.userData.drag||c.userData.lblDrag||histAxis===c||dragging?.c===c)return;
  const hd=c.userData.source?.handedness;if(hd!=='right'&&hd!=='left')return;
  holdOf(c).getWorldPosition(empP);const e=c.userData.emp||={t0:0,x:0,y:0,z:0,right:false,hid:false};
  e.t0=now;e.x=empP.x;e.y=empP.y;e.z=empP.z;e.right=hd==='right';e.hid=false;c.userData.emp=e;c.userData.empOn=true;
  if(e.right){c.userData.vB=true;c.userData.vCancel=false}
 };
 const empStop=(c,cancel)=>{
  if(!c.userData.empOn)return;c.userData.empOn=false;const e=c.userData.emp;
  if(e.right){c.userData.vB=false;if(cancel)c.userData.vCancel=true} // B/Y: a cancelled press must not fire its short action on the release
 };
 const empFrame=(c,now)=>{
  if(!c.userData.empOn)return;const e=c.userData.emp,rk=c.userData.res?.kind;
  if(!c.userData.press||c.userData.drag||c.userData.lblDrag||!isEmptyKind(rk)||handIn.grabbing(c)||handIn.wristShown){empStop(c,true);return}
  holdOf(c).getWorldPosition(empP);empQ.set(empP.x-e.x,empP.y-e.y,empP.z-e.z);if(empQ.length()>EMPTY_PINCH.moveM){empStop(c,true);return}
  if(!e.right&&!e.hid&&now-e.t0>=FRAME_HIDE_MS){e.hid=true;toggleFramesHidden(c)}
 };
 const flashMsg=(t,ms=2500)=>{ui.flash=t;ui.flashUntil=performance.now()+ms;menu.refresh()};
 // the cross-sections are drawn from the 512 grid only, never from the 256 copy: while the 512 grid is still going up (after a data switch, "高精細版を転送中") they are not available: no slice is drawn, the section controls say so
 const sliceReady=()=>!!full&&fullReady&&!!full.v;
 const sliceWait=()=>flashMsg(L.sliceWait,3000);
 const pulseTwice=c=>{pulse(c,0.35,18);setTimeout(()=>pulse(c,0.35,18),90)};
 // selected point (a comment id, or null) and the last deletion (for the undo), both only for this VR session
 let vpSel=null;const undo=createUndoStack();
 // stage 3: the partner's points / distances are in their own store (vr-pair-store.js; ids start with pp-). Everything that works on a point or a distance BY ID goes to the store that owns the id: the primary's (comments.js /
 // measurements.js, the project's) or the partner's (in memory, dropped with the partner). A distance is made between two points of ONE volume; the numbers (point N) count within a volume.
 const pstore=()=>pair?.store||null,storeOf=id=>isPairId(id)?pstore():null;
 const ptFind=id=>{const s=storeOf(id);return(s?s.getComments():getComments()).find(x=>x.id===id)||null},ptIndex=id=>{const s=storeOf(id);return(s?s.getComments():getComments()).findIndex(x=>x.id===id)};
 const routed={
  removeComment:id=>{const s=storeOf(id);return s?s.removeComment(id):removeComment(id)},
  restoreComment:(c,i)=>{const s=storeOf(c?.id);return s?s.restoreComment(c,i):restoreComment(c,i)},
  updateCommentPosition:(id,pos)=>{const s=storeOf(id);return s?s.updateCommentPosition(id,pos):updateCommentPosition(id,pos)},
  updateCommentColor:(id,hex)=>{const s=storeOf(id);return s?s.updateCommentColor(id,hex):updateCommentColor(id,hex)},
  removeMeasurement:id=>{const s=storeOf(id);return s?s.removeMeasurement(id):removeMeasurement(id)},
  restoreMeasurements:ms=>{const a=[],b=[];for(const m of ms||[])(isPairId(m?.id)?b:a).push(m);let r=false;if(a.length)r=restoreMeasurements(a)||r;if(b.length&&pstore())r=pstore().restoreMeasurements(b)||r;return r},
  measurementsOfPoint:id=>{const s=storeOf(id);return s?s.measurementsOfPoint(id):measurementsOfPoint(id)},
 },undoStore=routed;
 // while a distance is being made in a pair, only a point of the SAME dataset can be its end: the hint says whose, and a point of the other dataset is not lit (a tap on it is refused, endMeasureTap)
 const measureOtherData=id=>{const st=msStart();return !!st&&!!pair&&isPairId(st)!==isPairId(id)};
 let mhKey='',mhText='';const measureHint=()=>{const st=msStart();if(!st||!pair)return L.ptDistHint;const part=isPairId(st),name=pairDataName(part),k=(part?'p|':'m|')+name;if(k!==mhKey){mhKey=k;mhText=L.ptDistHintPair.replace('{name}',name)}return mhText};
 const msStart=()=>getMeasureStart()||pstore()?.getMeasureStart()||null,msCancel=()=>{const a=cancelMeasure(),b=pstore()?.cancelMeasure();return !!(a||b)}; // the distance in the making: the start point is of either volume
 // records the place that was under the laser at the moment of the press (hit: {voxel}); a failure is silent (no vibration)
 // a point is recorded on a section only where the section shows tissue (a shown segment at that voxel: the Surface mode's tissue test at the section hit); on air / empty nothing is recorded.
 // Only the recording asks: selecting a point, dragging a frame, the double pinch and the HU line (its own pick / start) work anywhere on the section as before. A surface hit (no .plane) is tissue by definition.
 const sectionTissue=hit=>{const vp=volPick;if(!vp||!hit?.point)return false;const mask=shownMask(),chs=[];for(let i=0;i<4;i++)if(mask>>i&1&&vp.cls.chan[i]>=0)chs.push(vp.cls.chan[i]);if(hit.part)return classifiedAt(hit.point,vp.halfExt,vp.dims,vp.cls,chs,partSkipOf(hit.part)); /* an earlier change: a point on a part's section is tissue where that part's own tissue is (the laser's rule for the part) */return classifiedAt(hit.point,vp.halfExt,vp.dims,vp.cls,chs,hiddenVoxel())}; // an earlier change: nor a hidden result;: a hidden child shows no tissue on a section
 const recordPoint=(c,hit)=>{
  const X=hit?.pair?pair:null;if(hit?.pair&&!X)return null; // a hit on the partner records in the partner's store (series = the partner's); its partner gone: nothing
  if(!hit?.voxel||!(X?X.fp:vrFp))return null; // a hit on a part taken out records its voxel as the body's does (the part's local space is the body's grid; the marker follows the part: partOfLocal)
  if(hit.plane!==undefined&&!(X?px.sectionTissue(X,hit):sectionTissue(hit)))return null;
  const rec=recordVrPoint({voxel:hit.voxel,series:X?X.fp:vrFp,language:ja?'ja':'en',...(X?{store:X.store}:{})});
  if(!rec)return null;
  undo.push({type:'add',id:rec.id});emit('point-record');pulse(c,HAPTIC.record.amp,HAPTIC.record.ms);flashMsg(L.ptDone+rec.text+' · i '+hit.voxel.i+' · j '+hit.voxel.j+' · k '+hit.voxel.k,4000);return rec;
 };
 const selectPoint=(c,id)=>{vpSel=vpSel===id?null:id;pulse(c,HAPTIC.select.amp,HAPTIC.select.ms);menu.refresh()}; // one pulse (was two)
 const commentStore={getComments,removeComment,restoreComment};
 // delete a point (the same store operation as the 2D list) and remember it for the undo
 const deletePoint=id=>{
  const ms=routed.measurementsOfPoint(id); // its distances go with it (the store's cascade) and come back with the undo
  const d=deleteSelected(id,storeOf(id)||commentStore);if(!d)return false;
  undo.push({type:'delete',c:d.c,index:d.index,ms});if(vpSel===id)vpSel=null;flashMsg(L.ptDeleted);return true;
 };
 const deleteSelectedPoint=()=>deletePoint(vpSel);
 // undo the last record / delete / move (20 steps); a failed op (the 2D side changed the list) is dropped
 const undoLast=()=>{
  const op=undo.pop();if(!op){flashMsg(L.undoNone);return false}
  if(!applyUndo(op,undoStore)){flashMsg(L.undoFail);return false}
  vpSel=op.type==='add'?null:op.type==='delete'?op.c.id:op.type.startsWith('measure')?vpSel:op.id;flashMsg(L.undoDone);emit('undo');return true;
 };
 // 体験会モード: the かんたん menu's 「最初の状態に戻す」 (event-mode.js resetPress: a second press within RESET_ARM_MS), IN PLACE: the session stays, nothing is decoded or uploaded again.
 // The page side (app.js -> data-load.js restoreProjectAnnotations) puts the project file's points / distances / pinned labels, the segments' visibility and the CT window back and empties the HU choice, histogram range and
 // this module's modes ('vrl-event-fresh'); the VR-local copies are re-derived from the page right after (initialVrModes: every segment's mode, the VR window from the sliders; the full menu's view settings: resetEventViewSettings). Here is what this session holds: sections (and a deleted one's undo), drags, wheels, the undo steps, the HU line, the histogram board,
 // the mode switch (ポイントモード), the VR window, the volume's place / scale and the boards' places (正面に戻す), and the menu is back on the かんたん page.
 let resetTimer=0;
 const resetToStart=()=>{
  const req=new CustomEvent('vrl-event-project-reset',{detail:{done:false}});document.dispatchEvent(req);
  partRestoreAll(); // an earlier change: 最初の状態に戻す puts a part taken out back too
  endAllDrags();closeWheel();closePointWheel();for(const c of controllers){huLine.cancelDragOf(c);c.userData.press=null;c.userData.menuHold=null;c.userData.lblDrag=null;c.userData.moving=null}
  for(const pl of [...planes])removePlane(pl);section.on=false;section.selected=null;ui.secPage=0;ui.secSeen=null;for(const f of flying)disposePlane(f.pl);flying.length=0;secUndo.clear();undoBtn.hide();
  undo.clear();vpSel=null;msCancel();pstore()?.clear(); // the partner's points / distances are not in the project: back to the start they are gone
  huLine.setArmed(false,true);huLine.clear();setHistOpen(false);hist.invalidate();
  evLabels=TRIGGER_AT_START==='label';vrWindow.c=+wc.value||0;vrWindow.w=Math.max(1,+ww.value||1);ui.anPage=0;ui.resPage=0;ui.kidPage=0;ui.kidPage=0;
  for(const x of controllers)x.userData.hideFrames=false;labelsHidden=false;if(regionColorOff||colorPick.size){regionColorOff=false;colorPick.clear();try{refreshRegionLut();refreshChildLut()}catch(e){console.warn(e)}}ui.sliceClear=false;sliceToast.until=0;sliceToast.mesh.visible=false;resetEventViewSettings(settings);saveSettings(settings);if(menuHeld){scene.attach(menu.mesh);menuHeld=null}if(helpHeld){scene.attach(help.mesh);helpHeld=null}if(evHeld){scene.attach(ev.mesh);evHeld=null}
  initialVrModes();bringVolumeFront();ui.open=true;menu.mesh.visible=true;ui.tab=10;placeMenuNow();placeHelpNow();placeHuNow();
  flashMsg(tr('evResetDone'),3500);return req.detail.done;
 };
 const pressReset=()=>{
  if(ui.swapBusy)return; // the data is being switched: nothing to reset
  const r=resetPress(ui.resetUntil||0,performance.now());ui.resetUntil=r.armedUntil;clearTimeout(resetTimer);
  if(r.fire)resetToStart();else{resetTimer=setTimeout(()=>{if(ownsSession())menu.refresh()},RESET_ARM_MS+80)}
  menu.refresh();
 };
 // hidden behind tissue: refreshed about 10 times a second (not every frame); the rule is vr-point.js pointIsHidden. The head is the middle of both eyes.
 // the distances' probes (9 per line, up to ~890 march steps each) are re-judged only when an input of pointIsHidden changed (createProbeGate), not every 100 ms
 const measGate=createProbeGate(0.005);let vpHidden=new Set(),vpHiddenAt=0,vpMeasHidden=new Set(),vpAnchorHidden=new Set();const tmpEyeL=new THREE.Vector3(),tmpEyeR=new THREE.Vector3(),tmpHp=new THREE.Vector3(),covEyeP=new THREE.Vector3(),covPtB=new THREE.Vector3();
 const occlusionGpu=()=>gpuOcclusionActive(settings.labelHide,renderer.capabilities); // 「実際に隠す」 and the renderer's depth is the standard one
 const updateHidden=now=>{
  vpHiddenAt=now;
  // the distance lines / labels are judged by the same rule (vpMeasure.probes(): 9 samples of every line + a dragged label) and drawn faint when hidden (vr-measure.js)
  partPointsSync();
  const gpuOcc=occlusionGpu(),vp=volPick,pts=gpuOcc?[]:vpMarkers.centres(),mps=gpuOcc?[]:vpMeasure.probes(),aps=gpuOcc?[]:[...pins.values()].filter(lb=>!lb.hid); // with the GPU depth occlusion the distances' probes are not needed at all;: nor are the point markers' (their depth test + ghost do it)
  if(!vp||!mesh?.parent||!material||(!pts.length&&!mps.length&&!aps.length)){if(vpAnchorHidden.size)vpAnchorHidden=new Set();if(vpHidden.size)vpHidden=new Set();if(vpMeasHidden.size)vpMeasHidden=new Set();measGate.reset();return}
  const mask=shownMask(),chs=[];for(let i=0;i<4;i++)if(mask>>i&1&&vp.cls.chan[i]>=0)chs.push(vp.cls.chan[i]);
  const cams=renderer.xr.getCamera().cameras;
  if(cams&&cams.length>=2){cams[0].getWorldPosition(tmpEyeL);cams[1].getWorldPosition(tmpEyeR);tmpEyeL.add(tmpEyeR).multiplyScalar(0.5)}else tmpEyeL.copy(head);
  tmpEyeR.copy(tmpEyeL); // the eye in the world (kept for the probe gate: the head's sway is judged in metres)
  mesh.worldToLocal(tmpEyeL);
  if(parts.length){embedInputs(now);coverPrep(tmpEyeR,false)}else covOcc.length=0; // 薄くする: embedInputs is not run for the GPU occlusion here, so the parts' contexts (partCtxOf) are brought up to date now; the parts that are out are occluders of every point / card (案A), the body's own tissue is pointIsHidden as ever
  const u=material.uniforms,opt={cls:vp.cls,dims:vp.dims,halfExt:vp.halfExt,chs,planes:u.cutPlanes.value,count:u.planeCount.value,cut:u.planeCut.value,skip:hiddenVoxel()},next=new Set(); // a hidden child segment hides no point (an earlier change: nor a hidden result)
  // + 案A: a point / a card's anchor is hidden when the body's tissue (or, for one that stands on a part, that part's own tissue) covers it from the head (pointIsHidden), or when the body or any OTHER part that is out covers it
  // (coveredBy: rayCovered through the part's own box). own = the part it stands on or null (the body); pl = its place in its own frame (the body's object space; for a part, the part mesh's local space = the same voxel space).
  const hiddenFor=(wp,own,pl)=>{
   let h;
   if(own){own.mesh.updateWorldMatrix(true,false);covEyeP.copy(tmpEyeR);own.mesh.worldToLocal(covEyeP);h=pointIsHidden(pl,covEyeP,{...opt,planes:own.u.cutPlanes.value,count:own.u.planeCount.value,cut:own.u.planeCut.value,skip:partSkipOf(own)});if(!h){covPtB.copy(wp);mesh.worldToLocal(covPtB);h=pointIsHidden(covPtB,tmpEyeL,opt)}}
   else h=pointIsHidden(pl,tmpEyeL,opt);
   return h||coveredBy(wp,own,false); // the body's own judgement and the parts': the same rule for every occluder (no hold, no exception)
  };
  for(const p of pts){const own=partPtOwn.get(p.id)||null;tmpHp.copy(p.world);if(own){own.mesh.updateWorldMatrix(true,false);own.mesh.worldToLocal(tmpHp)}else mesh.worldToLocal(tmpHp);if(hiddenFor(p.world,own,tmpHp))next.add(p.id)}
  vpHidden=next;
  {const nextA=new Set();for(const lb of aps){
    const pq=lb.pq&&lb.pq.mesh.parent?lb.pq:null; // a card on a part that is out: the part's own tissue, in the part's space (its eye, its rule: no section planes), then the body's and the other parts' as occluders
    if(hiddenFor(lb.world,pq,lb.anchor))nextA.add(lb.rid);
   }vpAnchorHidden=nextA} // the anchor of a pinned label (the foot of its leader: lb.anchor is in the volume's local space) behind tissue: its dot is drawn faint (「薄くする」)
  if(!mps.length){if(vpMeasHidden.size)vpMeasHidden=new Set();measGate.reset();return}
  // the inputs of pointIsHidden for a probe: its place (and so the volume's matrix), the eye (tmpEyeL is local: moved by the volume too), the shown segments' classification, the section planes
  const pl=u.cutPlanes.value,np=u.planeCount.value;let key=mesh.matrixWorld.elements.join(',')+'|'+mask+'|'+np+'|'+u.planeCut.value+'|'+vp.dims.join(',')+'|'+gpuSegmentOrder().join('>')+'|'+SEGMENT_PRESET_ORDER.map(k=>{const g=segmentState[k]||{};return g.min+','+g.max+','+(segmentEditState[k]?.revision|0)}).join(';'); // the slot assignment too; thresholds / edits of the segments (the classification is rebuilt for them: vp.cls changes too)
  for(let i=0;i<np&&i<pl.length;i++)key+='|'+pl[i].x+','+pl[i].y+','+pl[i].z+','+pl[i].w;
  for(const q of parts)if(q.on&&q.mesh.parent){key+='|P'+q.uid+'@'+q.mesh.matrixWorld.elements.map(e=>e.toFixed(4)).join(',');const qn=q.u.planeCount.value;if(qn){key+='|S'+q.u.planeCut.value;for(let i=0;i<qn;i++){const c=q.u.cutPlanes.value[i];key+='|'+c.x+','+c.y+','+c.z+','+c.w}}} // 案A: the parts that are out cover a probe too: their place is an input (and the sections each holds)
  key+='|kids'+childHideSig()+'|rh'+regionHideSig(); // hiding / showing a child changes what covers a probe (an earlier change: a result's shape too)
  for(const p of mps)key+='|'+p.id+'@'+p.world.x.toFixed(4)+','+p.world.y.toFixed(4)+','+p.world.z.toFixed(4);
  if(!measGate.shouldRun(key,[vp.cls,mesh],tmpEyeR))return; // nothing changed: the previous judgement stands
  const nextM=new Set();for(const p of mps){const own=p.mesh?parts.find(q=>q.mesh===p.mesh&&q.on&&q.mesh.parent)||null:null;tmpHp.copy(p.world);if(own){own.mesh.updateWorldMatrix(true,false);own.mesh.worldToLocal(tmpHp)}else mesh.worldToLocal(tmpHp);if(hiddenFor(p.world,own,tmpHp))nextM.add(p.id)} // a distance on a part (p.mesh): its own part's tissue, the body's and the other parts'; any other: the body's tissue and the parts (案A)
  vpMeasHidden=nextM;
 };
 const pointsChanged=()=>{const ids=new Set([...getComments(),...(pstore()?.getComments()||[])].map(c=>c.id));if(vpSel&&!ids.has(vpSel))vpSel=null;for(const c of controllers)if(c.userData.moving&&!ids.has(c.userData.moving.id))c.userData.moving=null;if(pw?.kind==='point'&&!ids.has(pw.id))closePointWheel();if(ui.tab===6)menu.refresh()},unsubComments=onCommentsChange(pointsChanged); // the partner's store calls pointsChanged too (bindPair)
 startupAdd(unsubComments);
 const volumeHit=c=>{if(c)setRay(c);return volumeHitRay()};
 // the laser goes through a HIDDEN child segment (invisible: the shader keeps marching there): null when no child is hidden, else (x,y,z) -> is that voxel inside a hidden child (childLut row 1, hidden mask)
 const childHideSig=()=>{if(!childList.length)return '';const a=getChildLut().image.data;let t='';for(let j=0;j<childList.length;j++)t+=a[1024+(j+1)*4+3]>0?'1':'0';return t+regionList.map(e=>regionShownVr(e.rid)?1:0).join('')}; // which children are hidden (and which results shown): the inputs of the hidden tests
 const hiddenChildVoxel=()=>{const vp=volPick,ch=P?.child;if(!ch?.rg||!childList.length||!vp||ch.dims.join()!==vp.dims.join())return null;const a=getChildLut().image.data;let any=false;for(let j=0;j<childList.length;j++)if(a[1024+(j+1)*4+3]>0){any=true;break}if(!any)return null;
  // the shader's rule, per hit CHANNEL: a child hides only the slot of its parent (hiddenMask bit of the slot the hit belongs to), without exception; an earlier change: looked up in the hide index (the shader's G channel)
  const slotOf=new Int8Array(8).fill(-1);vp.cls.chan.forEach((c,sl)=>{if(c>=0&&c<8)slotOf[c]=sl});
  const w=ch.dims[0],h=ch.dims[1],rg=ch.rg;return(x,y,z,c)=>{const k=x+w*(y+h*z),id=rg[2*k+1];if(!id)return false;const sl=slotOf[c];return sl>=0&&((Math.round(a[1024+id*4+3])>>sl)&1)===1}};
 // an earlier change: the laser / the points / the section tissue go through a HIDDEN result too (the shader's rule: its texel's hide bits, on the slot of the hit channel), the same way as through a hidden child. hiddenVoxel = both
 // (null when nothing is hidden: the march is the one it always was). regionHideSig: which results are hidden (an input of the probe / embedded-card gates)
 const hiddenRegionVoxel=()=>{const vp=volPick;return vp?.rg&&material?hiddenRegionVoxelOf(vp.rg,vp.dims,regionLut.image.data,vp.cls.chan,2,1):null}; // an earlier change: the hide index (the shader's G channel), not the grown colour index
 const hiddenVoxel=()=>anyHiddenVoxel(hiddenChildVoxel(),hiddenRegionVoxel());
 const regionHideSig=()=>{const a=regionLut.image.data;let t='';for(let i=1;i<=regionList.length&&i<256;i++)t+=regionLutHiddenSlots(a[i*4+3])?'1':'0';return t};
 const volumeHitRay=()=>{
  const vp=volPick;if(!vp||!mesh?.parent||!material||diagAn.noLabels)return null; // diagnostic only: during the analysis bench the surface cursor and recording stop too
  const mask=shownMask(),chs=[];for(let i=0;i<4;i++)if(mask>>i&1&&vp.cls.chan[i]>=0)chs.push(vp.cls.chan[i]);if(!chs.length)return null;
  const o=tmpVo.copy(raycaster.ray.origin),q=tmpVq.copy(o).add(raycaster.ray.direction);mesh.worldToLocal(o);mesh.worldToLocal(q);q.sub(o);
  // selective section, the shader's segKidCut: a child segment's voxel (hide index G = c >= 1) on the cut side of a plane that targets that child (segPlane 16 + c) is no hit (its centre tested)
  const u=material.uniforms,kp=[];if(segCut.active&&u.segPlane)for(let i=0;i<u.planeCount.value;i++){const g=u.segPlane.value[i]|0;if(g>16)kp.push([g-16,u.cutPlanes.value[i]])}
  const krg0=kp.length&&P?.child?.rg&&P.child.dims.join()===vp.dims.join()?P.child.rg:null,[kw0,kh0,kd0]=vp.dims,he0=vp.halfExt;
  const hv=anyHiddenVoxel(hiddenVoxel(),krg0?(x,y,z,chan)=>{const c=krg0[2*(x+kw0*(y+kh0*z))+1],slot=vp.cls.chan.indexOf(chan);if(c<1||slot<0||!((childList[c-1]?.segMask>>slot)&1))return false;const px=((x+0.5)/kw0-0.5)*2*he0[0],py=(0.5-(y+0.5)/kh0)*2*he0[1],pz=((z+0.5)/kd0-0.5)*2*he0[2];return kp.some(([j,pl])=>j===c&&pl.x*px+pl.y*py+pl.z*pz-pl.w<0)}:null),mh=(cs,bits,tMax=Infinity)=>cs.length?marchClassificationHitInfo(o,q,vp.halfExt,vp.dims,vp.cls,cs,u.cutPlanes.value,u.planeCount.value,bits,0,tMax,hv):null;
  // selective section: a dedicated plane of a parent preset clips that preset's channel only (the same march and plane clip, once per such preset, the nearest hit wins); the other channels as before
  const own=[0,0,0,0];if(segCut.active&&u.segPlane)for(let i=0;i<u.planeCount.value;i++){const g=u.segPlane.value[i]|0;if(g>=1&&g<16)own[g-1]|=1<<i}
  let hi=mh(chs.filter(c=>!own[vp.cls.chan.indexOf(c)]),u.planeCut.value);
  // All passes use this same ray parameter. Restrict only the far end:
  // starts and sample phase stay unchanged, and an equal hit never wins.
  const bestT=()=>Number.isFinite(hi?.t)?hi.t:Infinity;
  for(let s=0;s<4;s++)if(own[s]&&chs.includes(vp.cls.chan[s])){const h=mh([vp.cls.chan[s]],u.planeCut.value|own[s],bestT());if(h&&(!hi||h.t<hi.t))hi=h
   // the child segments a parent's plane keeps (segCutKids, the shader's rule: the hide index G names a child of this slot): that channel again without the plane, every voxel that is not a child skipped
   const kc=P?.child;if(((u.segCutKids.value>>s)&1)&&kc?.rg&&kc.dims.join()===vp.dims.join()){const [kw,kh]=vp.dims,krg=kc.rg,hk=marchClassificationHitInfo(o,q,vp.halfExt,vp.dims,vp.cls,[vp.cls.chan[s]],u.cutPlanes.value,u.planeCount.value,u.planeCut.value,0,bestT(),anyHiddenVoxel(hv,(x,y,z)=>!((childList[krg[2*(x+kw*(y+kh*z))+1]-1]?.segMask>>s)&1)));if(hk&&(!hi||hk.t<hi.t))hi=hk}}
  if(!hi)return null;
  // what was hit — the segment (channel → segment) and the result at that voxel (list position, 0 = none)
  const si=vp.cls.chan.indexOf(hi.ch),[w,h]=vp.dims,hk=hi.x+w*(hi.y+h*hi.z),idR=vp.rg?vp.rg[2*hk]:0,idG=vp.rg?vp.rg[2*hk+1]:0,id0=idR&&regionHiddenVr(regionList[idR-1]?.rid)&&idG!==idR?idG:idR,id=id0&&!regionCountedVr(regionList[id0-1]?.rid)?0:id0; // an earlier change: where the colour index's result is HIDDEN, the hide index's own result (as the shader's colour) // a hidden result is not picked (no label, no pin); an earlier change stage 3: that is a result whose SHAPE is hidden; one whose colour is off keeps its label / pin (the stick press only removes colour)
  // the hit voxel in the data's grid (surface mode records it; the same march, nothing is marched twice)
  const voxel=vrHalfExt&&vrDims&&surfaceActive()?surfaceVoxelFromHit(hi,o,q,{halfExt:vrHalfExt,dims:vrDims,clsDims:vp.dims}):null;
  // the CHILD segment at that voxel (its own index texture, the same grid; shown ones only: a hidden child is skipped by the march above), also where a result covers it (both get a card: hitLabelRids): its name card, its pin
  let childKey='';{const ch=P?.child;if(ch?.rg&&childList.length&&ch.dims.join()===vp.dims.join()){const ca=getChildLut().image.data,k2=2*(hi.x+w*(hi.y+h*hi.z)),cr=ch.rg[k2],off=cr&&si>=0&&((Math.round(ca[1024+cr*4+3])>>si)&1)===1?1:0;childKey=childKeyAtHit(ch.rg,childList,k2+off,si)}} // an earlier change: R (rg[2 k]); a HIDDEN child there: G (rg[2 k + 1]), as the shader's material
  return{distance:hi.t,key:gpuSegmentOrder()[si]||'',id,childKey,voxel,local:new THREE.Vector3(o.x+q.x*hi.t,o.y+q.y*hi.t,o.z+q.z*hi.t)};
 };
 // HU line (vr-hu-line.js): armed from the HU線 tab; the trigger on the volume (or the selected section when no tissue is under the laser) stretches a line, shared with the 2D / 3D views
 // The pick reuses what this frame's controller loop computed (c.userData.volHit / secHit, stamped with the frame number: vhFrame / secFrame) and marches again only when the
 // loop did not (the laser was on a board, or surface / label / section modes were all off); the press and the release use the newest frame's values.
 // the self-check's synthetic laser (selfCheck.env.huLine): a controller-less stand-in whose pick is the voxel the scenario sets
 const huSynth={c:{userData:{}},v:{i:0,j:0,k:0},a:{i:0,j:0,k:0},b:{i:0,j:0,k:0},snap:null,placed:true};
 let huPart=null; // an earlier change: the part whose section the line was started on (the line is drawn in that part's space, where the voxels are shown); null = the body. Chosen at the start of a line only (the stretched end follows it)
 const huLine=createVrHuLine(THREE,{mesh:()=>huPart&&huPart.on&&!huPart.freed&&huPart.mesh.parent?huPart.mesh:mesh,halfExt:()=>vrHalfExt,dims:()=>vrDims,language:ja?'ja':'en',pulse,flash:t=>flashMsg(t,3500),refresh:()=>menu.refresh(),
  texture:()=>vrReady()&&prepared.vd.data?prepared.vd:null, // the CPU copy of the VR texture (filtered slices when filters are on): the live values of the live panel
  onPanelShow:()=>{if(!huPlaced&&poseAt)placeHuNow()}, // placed in the air the first time it appears, then fixed (no follow)
  pick:(c,out)=>{if(c===huSynth.c){if(!huLine.isDragging())huPart=null;out.i=huSynth.v.i;out.j=huSynth.v.j;out.k=huSynth.v.k;return out}if(!vrHalfExt||!vrDims)return null;const u=c.userData,vh=u.vhFrame===frameNo?u.volHit:volumeHit(c),sh=vh?null:u.secFrame===frameNo?u.secHit:sectionPointOf(c);const src=voxelFromHits(vh,sh,vrHalfExt,vrDims,out);if(!src)return null;if(!huLine.isDragging())huPart=src==='section'&&sh.part?sh.part:null;return out}});
 // the live panel is a world-fixed board like the menu / help: placed once (HU_PANEL_OFFSET: upper right of the
 // volume, above eye level), never follows the head; grip on it moves it (squeezestart / squeezeend, as the help board), 正面に戻す puts it back in front.
 // The laser stops on it (boardHits 'hu'; the trigger there does nothing, the grip there never takes the volume), except while a line is being stretched:
 // then it is not a target at all, so the drag keeps reaching the tissue behind it.
 startupAdd(()=>huLine.dispose());
 scene.add(huLine.panel);
 const huTarget=new THREE.Vector3(),huHits=[];let huPlaced=false,huHeld=null;
 const placeHuNow=()=>{readHead();huTarget.copy(head).addScaledVector(headFwd,HU_PANEL_OFFSET.fwd).addScaledVector(headLeft,HU_PANEL_OFFSET.left);huTarget.y-=HU_PANEL_OFFSET.down;if(huHeld){scene.attach(huLine.panel);huHeld=null}huLine.panel.position.copy(huTarget);huLine.panel.lookAt(head);huPlaced=true};
 startupAdd(()=>{if(ownsSession())setHuLineDeferred(false)});
 setHuLineDeferred(true); // while the headset session is on, the PC panel's full line read waits (cleared in cleanup)
 // result labels: while the 解析 tab is open or no section is shown, the laser on the volume shows a
 // faint label of what it points at (result: colour, number as in the 解析 tab, segment, mm³; else the segment name and
 // 解析結果なし); the trigger pins / unpins the label of a result at that point. Labels stay at their point in the volume
 // (re-placed every frame), face the viewer, and are linked to the point by a thin line.
 const LABEL_W=0.12,LABEL_H=0.036,labelBatch=createLabelBatch(THREE,scene,{w:0.12,h:0.036,legWidth:LEG_WIDTH_M,legMinAngle:LEG_MIN_ANGLE}),pins=new Map(),pinLit=new Set(),pinGlow=new Set(),pinHeld=new Set(),tmpLb=new THREE.Vector3(),tmpLe=new THREE.Vector3(); // pins = region id -> pinned card, rebuilt every frame from region.label (analysis-label.js: saved in the project, shared with the PC 3D view); pinLit: the pinned cards the laser is on / holds
 // 小 / 中 / 大 = 50 / 70 / 100 % of the 12 cm label (大 = up to 425)
 // default 小; the pointing label is a chip above its own
 // controller (never over the volume, always at reading distance), framed in that hand's laser colour, same size setting
 const LABEL_SIZES=[0.5,0.7,1],labelScale=()=>LABEL_SIZES[settings.labelSize]??LABEL_SIZES[0];
 // at the root of the laser instead — just in front of the
 // ray origin and under the ray (target-ray space: −z along the ray), below the menu badge (y 0.05) and the section panel
 const HAND_CHIP={left:[0,-0.03,-0.03],right:[0,-0.03,-0.03]};
 const hoverLabelOf=c=>c.userData.hoverLabel||=Object.assign(makeLabel(hoverFaces),{hand:c});
 const hoverLabel2Of=c=>c.userData.hoverLabel2||=Object.assign(makeLabel(hoverFaces),{hand:c}); // the second card of an overlap (a child under a result): next to the first (hoverCards)
 const evLabelOn=()=>evMenu&&triggerMode(evLabels,labelTargets(regionList.length,childList.length))==='label'; // the trigger switch says 'label' (never without analysis results, never outside 体験会モード). child segments are labelled too: data with only child segments has the switch
 const analysisOn=()=>(ui.open&&ui.tab===5)||evLabelOn(); // the analysis state: the analysis tab is open, or (体験会モード) the かんたん menu's 解析モード; pinned cards can be grabbed / moved only then
 const labelMode=()=>(ui.open&&ui.tab===5)||!section.on||evLabelOn();
 // weight: a drawn card face (canvas + texture) is kept per content key in an LRU cache (hover cards: one cache for both hands, 16 faces; a pinned card: its own, 2), so going back to a
 // region / state already drawn only swaps the texture (no redraw, no re-upload); evicted faces are disposed, a face on a card right now is never evicted
 const faceDispose=f=>f.tex.dispose();
 // a card's picture is CARD_W0 x CARD_H0 (512 x 154) px, widened for a long name up to 1024 and, when the name still does not fit one line, made higher by
 // wrapped lines (vr-label-occlusion.js cardLayout); the board follows in proportion: its plane is scaled in x by the face's wr = w / 512 and in y by hr = h / 154 (placeLabel), so the picture keeps its pixel size on
 // the board (text size unchanged). w / h / wr / hr are fixed per face (the picture), not per frame.
 const newFace=(w=CARD_W0,h=CARD_H0)=>{const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;return{canvas,ctx:canvas.getContext('2d'),tex,w,h,wr:w/CARD_W0,hr:h/CARD_H0}};
 let measureCtx=null;const measureText=(font,t)=>{measureCtx||=document.createElement('canvas').getContext('2d');measureCtx.font=font;return measureCtx.measureText(t).width};
 const cardPlain=(ctx,t,x,y,mw)=>{if(mw==null)ctx.fillText(t,x,y);else ctx.fillText(t,x,y,mw)}; // no maxWidth for a text that fits: the same call as before 712
 const hoverFaces=createFaceCache(16,faceDispose,f=>controllers.some(c=>c.userData.hoverLabel?.tex===f.tex||c.userData.hoverLabel2?.tex===f.tex));
 const makeLabel=(faces=null)=>{
  const face=newFace(),canvas=face.canvas,tex=face.tex;
  // the card and its leg are drawn by labelBatch (vr-label-batch.js: a few calls for all of them, not 2 a card x 2 eyes). m = the card's plane (placed / turned / shown as ever: an Object3D whose `material` holds what the batch reads: its face, opacity, depth test),
  // (m is not added to the scene: the scene is never moved, m's matrix is its world matrix and labelBatch.flush works it out once a frame, not twice)
  // line = the leg (its two ends in geometry.attributes.position / other, as the ribbon of vr-anchor-dots.js createLegMesh had them; colour / opacity / depth test / renderOrder / visible)
  const m=Object.assign(new THREE.Object3D(),{material:{map:tex,opacity:1,depthTest:false}});m.renderOrder=5;m.visible=false;
  const line={geometry:{attributes:{position:new THREE.Float32BufferAttribute(12,3),other:new THREE.Float32BufferAttribute(12,3)}},material:{color:new THREE.Color(0xffffff),opacity:1,depthTest:false},renderOrder:5,visible:false};
  const lb={m,line,ctx:face.ctx,tex,wr:1,hr:1,cache:null,spare:face,key:null,anchor:new THREE.Vector3(),world:new THREE.Vector3(),rid:null,pmesh:null,pq:null,fq:null,off:null,shift:0,lab:null,lit:false,glow:false,glowLine:false,ref:null,trans:false,thin:false,cov:false,emb:null};
  lb.cache=faces||createFaceCache(2,faceDispose,f=>f.tex===lb.tex);labelBatch.add(lb);return lb;
 };
 // pinned labels follow the 「ラベルの隠れ方」 setting: 実際に隠す = depth tested, what the tissue covers is not drawn at all (no ghost); otherwise as before (always drawn).
 // A card whose base point is inside shown tissue and could not be pushed out (lb.trans, vr-label-occlusion.js) is drawn translucent without a depth test (lit or not). A lit / glowing card is depth tested like any other: the body or a part nearer to the head hides it.
 const pinOcclusion=(lb,lit=false)=>{ // lit = the laser on it / held / glowing: its renderOrder (above the other cards) only; hidden / embedded like any card (pinMaterialState)
  const st=pinMaterialState(occlusionGpu(),lit,lb.trans); // vr-depth.js: the whole rule (setting, lit, embedded) in one pure function
  lb.m.material.depthTest=st.depthTest;lb.line.material.depthTest=st.depthTest;lb.m.material.opacity=st.card;lb.line.material.opacity=st.line;
 lb.m.renderOrder=lb.line.renderOrder=lit?6:5; // overlapping cards: the nearer one is drawn on top (the sort of the transparent objects of one renderOrder); a lit card (and its leader) above all of them
};
 // ---- embedded labels: judged / pushed out only when an input changed (the label, the shown segments, the classification, the section planes;: for a model enlarged past the initial display also once each time its scale has stopped changing), never per frame and never while the scale changes. Each frame only limits the place it draws (pinPlace) and, for a pushed place the limit changed in that frame, tests one voxel (placeLabel: pinPulledIntoTissue) ----
 // inside = vr-pick.js classifiedAt on the base point (the anchor, or the card place of a moved label): a voxel of a SHOWN segment (classification channel >= 128, the laser's / surface mode's rule)
 let embSig='',embPlaneSig='',embFor=null,embCls=null,embGen=0,embCtx=null,embCtxGen=-1,embAt=0,embPlaneAt=0,embBudget=0;
 const EMB_PER_FRAME=3,EMB_CHECK_MS=100,EMB_PLANE_MS=250; // judging: a few cards per frame (a queue of the stale ones); the inputs are looked at 10 times a second; a moving section re-judges at most 4 times a second
 const embedInputs=now=>{
  const vp=volPick;
  if(vp!==embFor||vp?.cls!==embCls){embFor=vp;embCls=vp?.cls;embAt=0;embPlaneAt=0;embSig='';embPlaneSig=''} // a new data / classification: looked at at once (no string work in the frames in between)
  if(now-embAt<EMB_CHECK_MS)return;embAt=now;
  const sig=vp?shownMask()+'|'+gpuSegmentOrder().join('>')+'|'+childHideSig()+'|'+regionHideSig()+'|'+SEGMENT_PRESET_ORDER.map(k=>{const g=segmentState[k]||{};return g.min+','+g.max+','+(segmentEditState[k]?.revision|0)}).join(';')+'|p'+parts.map(q=>q.on&&q.mesh.parent?q.uid:0).join(','):''; // the same inputs as the probe gate (and the parts that are out: a part's own judgement) (updateHidden): thresholds / edits rebuild the classification
  let bump=false;if(sig!==embSig){embSig=sig;bump=true}
  const u=material?.uniforms;let pl='';if(u){const np=u.planeCount.value,ps=u.cutPlanes.value;pl=np+'|'+u.planeCut.value;for(let i=0;i<np&&i<ps.length;i++)pl+='|'+ps[i].x+','+ps[i].y+','+ps[i].z+','+ps[i].w}
  for(const q of parts){const qn=q.u.planeCount.value;if(!qn)continue;pl+='|P'+q.uid+'|'+q.u.planeCut.value;for(let i=0;i<qn;i++){const c=q.u.cutPlanes.value[i];pl+='|'+c.x+','+c.y+','+c.z+','+c.w}} // an earlier change: the sections a part holds
  if(pl!==embPlaneSig&&now-embPlaneAt>=EMB_PLANE_MS){embPlaneSig=pl;embPlaneAt=now;bump=true} // the section planes (cut away = not tissue: the same sides as the laser's march)
  if(bump)embGen++;
 };
 const embedCtx=()=>{
  if(embCtxGen===embGen)return embCtx;
  embCtxGen=embGen;embCtx=null;const vp=volPick;if(!vp||!vp.cls||!vp.halfExt)return null;
  const mask=shownMask(),chs=[];for(let i=0;i<4;i++)if(mask>>i&1&&vp.cls.chan[i]>=0)chs.push(vp.cls.chan[i]);if(!chs.length)return null;
  if(!material)return null;const he=vp.halfExt,dm=vp.dims,skip=hiddenVoxel(),u=material.uniforms,np=u.planeCount.value,cut=u.planeCut.value,planes=u.cutPlanes.value.slice(0,np).map(q=>({x:q.x,y:q.y,z:q.z,w:q.w})); // a snapshot of the planes of this judgement
  embCtx={isInside:p=>!clippedAt(p,planes,np,cut)&&classifiedAt(p,he,dm,vp.cls,chs,skip),halfExt:he,inBox:p=>Math.abs(p.x)<=he[0]&&Math.abs(p.y)<=he[1]&&Math.abs(p.z)<=he[2],voxel:Math.min(2*he[0]/dm[0],2*he[1]/dm[1],2*he[2]/dm[2])};
  return embCtx;
 };
 // an earlier change: the same context for a card that stands on a part that is out: the part's own tissue (partSkipOf: the laser's rule, in the part's local space) without what the part's own sections cut away (as the body's). Kept per part until an input of the judgement (embGen) or the parts change
 const partCtxOf=q=>{
  if(q.ectxGen===embGen&&q.ectxN===parts.length)return q.ectx;
  q.ectxGen=embGen;q.ectxN=parts.length;q.ectx=null;const vp=volPick;if(!vp||!vp.cls||!vp.halfExt||!q.skip)return null;
  const mask=shownMask(),chs=[];for(let i=0;i<4;i++)if(mask>>i&1&&vp.cls.chan[i]>=0)chs.push(vp.cls.chan[i]);if(!chs.length)return null;
  const he=vp.halfExt,dm=vp.dims,skip=partSkipOf(q),np=q.u.planeCount.value,cut=q.u.planeCut.value,planes=np?q.u.cutPlanes.value.slice(0,np).map(c=>({x:c.x,y:c.y,z:c.z,w:c.w})):null; // the part's own sections (a snapshot, as the body's): cut away = not tissue
  q.ectx={isInside:planes?p=>!clippedAt(p,planes,np,cut)&&classifiedAt(p,he,dm,vp.cls,chs,skip):p=>classifiedAt(p,he,dm,vp.cls,chs,skip),halfExt:he,inBox:p=>Math.abs(p.x)<=he[0]&&Math.abs(p.y)<=he[1]&&Math.abs(p.z)<=he[2],voxel:Math.min(2*he[0]/dm[0],2*he[1]/dm[1],2*he[2]/dm[2])};
  return q.ectx;
 };
 // 案A: "covered from the head" by the shown tissue of the body AND of every part that is out (the original rule of the body, vr-label-occlusion.js rayCovered, widened to the parts). coverPrep(headW, withBody) lists the occluders of this
 // judgement: each part that is out (partCtxOf: its own tissue, in the part's space = the body's object space; the walk is limited to the part's own box q.box) and, with withBody, the body (embedCtx, its whole box); the world -> local matrices
 // and the head in each local space are worked out ONCE per judgement (not per card). coveredBy(pw, host, withOwn): is the world point pw (a card's centre / an anchor) hidden from the head behind one of them; host = the part the card stands
 // on (null = the body); withOwn false leaves the host's own tissue out (a card embedded in its own tissue is not covered by that). The user's view decides: a straight line head -> card through shown tissue, never a count of anything.
 const covOcc=[],covPool=[];
 const coverPrep=(headW,withBody)=>{
  covOcc.length=0;let n=0;
  const add=(q,cx,m)=>{const o=covPool[n]||(covPool[n]={q:null,cx:null,inv:new THREE.Matrix4(),hd:new THREE.Vector3(),pt:new THREE.Vector3()});n++;o.q=q;o.cx=cx;o.inv.copy(m).invert();o.hd.copy(headW).applyMatrix4(o.inv);covOcc.push(o)};
  for(const q of parts){if(!q.on||!q.mesh.parent||!q.box)continue;const cx=partCtxOf(q);if(!cx)continue;q.mesh.updateWorldMatrix(true,false);add(q,cx,q.mesh.matrixWorld)}
  if(withBody&&mesh?.parent){const cx=embedCtx();if(cx){mesh.updateWorldMatrix(true,false);add(null,cx,mesh.matrixWorld)}}
  return covOcc.length>0;
 };
 const coveredBy=(pw,host,withOwn)=>{
  for(const o of covOcc){if(o.q===host&&!withOwn)continue;o.pt.copy(pw).applyMatrix4(o.inv);const b=o.q?o.q.box:null;if(rayCovered(o.hd,o.pt,o.cx.isInside,b?b.h:o.cx.halfExt,o.cx.voxel,undefined,b?b.c:null))return true}
  return false;
 };
 // two judgements per card, both in the queue (a few cards per frame; one turn does what is due for its card). vr-label-occlusion.js pinDue / pinJudge:
 //  lb.ref = the place of the initial display: {lab,gen,v,len,trans}, v = anchor -> the anchor + the stored offset, or where that card is pushed out of the tissue (object space; null = the
 //           card sits at its anchor). The judgement of: it does not depend on the scale, redone when the label or an input (embGen) changes.
 //  lb.emb = only while the model is enlarged past the initial display (labelK() < 1): {lab,gen,hs,v,len,trans} for the card at its LIMITED place anchor + K * ref.v. In the tissue there
 //           (deeper than a surface voxel, the rule of) it is pushed out, but only to a free place whose drawn line is within the limit T (the line the initial scale draws,
 //           seen from the head as it is at the judgement); v = anchor -> that place, null = not pushed. No such place: trans (the card stays at the limited place, translucent).
 //           Redone once each time the scale has stopped (pinSettle: PIN_SETTLE_MS without a change of holder.scale), never while it changes. In between, and when the head moves
 //           afterwards, pinPlace limits the place every frame, so no frame draws a line longer than T; a pushed place that this pulls back into the tissue is drawn translucent for
 //           that frame (placeLabel), not judged again.
 const pinSettle=createScaleSettle();let pinSettled=false;
 const embedLabel=(lb,occ,held)=>{
  if(!occ||held||lb.hid||!vrHalfExt||!vrDims||!mesh){lb.ref=null;lb.emb=null;lb.trans=false;return} // old mode / being moved by hand / no card: nothing is judged (pinPlace limits the stored offset alone)
  const fm=lbMesh(lb),pq=fm!==mesh?lb.pq:null; // an earlier change: a card on a part that is out is judged against that part's own tissue, in the part's space; a judgement made in another frame (the body's, before the part came out, or the reverse) is not kept
  if(lb.fq!==pq){lb.fq=pq;lb.ref=null;lb.emb=null}
  const K=labelK(),a=lb.anchor;if(K>=1)lb.emb=null;
  const due=pinDue(lb,embGen,holder.scale.x,K,pinSettled);
  if(due&&embBudget>0){embBudget--; // the queue: the stale cards wait for their turn (a few per frame); until then a card keeps what it had (for the same label)
   if(fm!==mesh)fm.updateWorldMatrix(true,false);lb.world.copy(a);fm.localToWorld(lb.world);lineFor(lb); // the anchor in the world and the card's size, for the lines of this judgement
   pinJudge(lb,due,a,lb.off?labelLocal(a,lb.off,vrVoxelStep(vrHalfExt,vrDims)):a,K,holder.scale.x,embGen,fm===mesh?embedCtx():pq?partCtxOf(pq):null,lineOf);
  }
  lb.trans=K<1&&lb.emb&&lb.emb.lab===lb.lab?lb.emb.trans:lb.ref&&lb.ref.lab===lb.lab?lb.ref.trans:false;
 };
 const labelThinner=createLabelThinner();let thinFrame=0;const thinItems=[],thinHead={x:0,y:0,z:0},thinPool=[];
 // overlapping cards (device setting labelOverlap, analysis-label.js): the nearer card is drawn on top (the sort of the transparent cards; a lit card above all: pinOcclusion) and the laser takes the nearer one (pickPin).
 // Only when the mode thins them ('always', or 'many' with LABEL_MANY_COUNT or more labels in sight: thinActive) the farther of two overlapping VISIBLE cards is hidden, with its leader and anchor dot. This does not depend on
 // 「ラベルの隠れ方」: a card is thinned the same in 実際に隠す and in 薄くする ('keep' = the default: nothing is judged, no cost).
 const thinPins=occ=>{ // every 3rd frame (33 cards: a plain pairwise test): the farther of two overlapping VISIBLE cards is hidden; lit always, the one looked at first
  if(pins.size<2||labelOverlapMode()==='keep'){for(const lb of pins.values()){lb.thin=false;lb.cov=false}labelThinner.reset();return}
  if(thinFrame++%3===0)thinCompute(occ);
  for(const lb of pins.values()){if(lb.lit||lb.glow)lb.thin=false;if(lb.thin){lb.m.visible=false;lb.line.visible=false}} // placeLabel (just before) showed every card that is not hidden for another reason; the judgement of the last computation stands in between
 };
 const sightFr=new THREE.Frustum(),sightPv=new THREE.Matrix4(),sightSp=new THREE.Sphere();
 // is the card (centre p, bounding radius r, world) on the screen: inside the view of one of the two eyes (the XR cameras of this frame)
 const inSight=(p,r)=>{sightSp.center.copy(p);sightSp.radius=r;const cams=renderer.xr.getCamera().cameras;if(!cams||!cams.length)return true;for(const c of cams){sightPv.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);sightFr.setFromProjectionMatrix(sightPv);if(sightFr.intersectsSphere(sightSp))return true}return false};
 const thinCompute=occ=>{
  // a card the tissue covers from the head (a coarse walk, rayCovered) is not drawn (depth test, 実際に隠す only): it takes no place on the screen, is not counted and does not hide a visible card. A lit / glowing card too (it is depth tested like any card); not for an embedded card (on top).
  const cov=occ&&coverPrep(head,true); // 案A: the occluders are the body and every part that is out (coverPrep / coveredBy), not only the card's own tissue
  let n=0,seen=0;
  for(const lb of pins.values()){
   lb.cov=false;if(!lb.m.visible)continue;
   if(cov&&!lb.trans&&coveredBy(lb.m.position,null,true)){lb.cov=true;lb.thin=false;continue}
   const k=labelScale()*(lb.lit||lb.glow?LABEL_LIT_SCALE:1),p=lb.m.position,it=thinPool[n]||(thinPool[n]={});n++;
   it.id=lb.rid;it.x=p.x;it.y=p.y;it.z=p.z;it.halfW=cardHalfW(LABEL_W,lb.wr,k);it.halfH=cardHalfH(LABEL_H,lb.hr,k);it.lit=lb.lit||lb.glow;thinItems[n-1]=it;
   if(inSight(p,Math.hypot(it.halfW,it.halfH)))seen++; // the labels the user sees: shown (placeLabel showed every card that is not hidden by its segments / the label switch; tissue cover is skipped above) and on the screen (inside the view of an eye)
  }
  thinItems.length=n;
  if(!thinActive(labelOverlapMode(),seen)){for(const lb of pins.values())lb.thin=false;labelThinner.reset();return} // 'many' and fewer than 15 labels in sight: nothing is thinned
  thinHead.x=head.x;thinHead.y=head.y;thinHead.z=head.z;
  const hide=labelThinner.update(thinItems,{head:thinHead,gaze:headGaze});
  for(const lb of pins.values())if(!lb.cov)lb.thin=hide.has(lb.rid);
 };
 const spacingNote=()=>vrSpacingNote((gpuVolumeTarget()?.series||activeSeries)?.spacingCheck,language);
 let snFrame; // the note is judged once per frame for the cards (reset at the start of the label block of the frame loop)
 const spacingNoteF=()=>snFrame!==undefined?snFrame:(snFrame=spacingNote());
 const drawLabel=(lb,hit,faint,lit=false)=>{
  const r=hit.pr||(hit.id?regionList[hit.id-1]:null),kc=!r&&hit.childKey?childByKey(hit.childKey):null,kmm=kc?childVolumeMm3(kc.voxels,vrSpacing):NaN,rc=r||kc,sn=rc?spacingNoteF():null,seg=tr(hit.key)||hit.key,hc=lb.hand?handColor(lb.hand):0,key=(hit.pr?'P'+r.rid+'|'+r.title:r?hit.id+'r'+r.rid+'|'+regionCustomName(regionByRid(r.rid)):kc?'k'+hit.childKey+'|'+childLabelTitle(kc,tr)+'|'+kc.color+'|'+kmm:'n'+hit.key)+(faint?'f':'p')+hc+(lit?'L':'')+(sn?'w'+language:'');if(lb.key===key)return;lb.key=key;if(r&&faint)emit('label-show'); // only the hover card (faint) counts: a pinned card redrawn on re-entry does not
  const ck=key+(r?'|'+r.color+'|'+r.mm3:kc?'|'+kc.color+'|'+kmm:'');let face=lb.cache.get(ck); // the content as well as the key: a face is reused only for the very same picture
  if(face){lb.tex=face.tex;lb.ctx=face.ctx;lb.wr=face.wr;lb.hr=face.hr;lb.m.material.map=face.tex;lb.m.material.opacity=faint?0.85:1;lb.line.material.opacity=0.9;lb.faint=faint;return}
  const FT1='bold 44px system-ui,sans-serif',FT2=rc?'40px system-ui,sans-serif':'38px system-ui,sans-serif',t1=r?(r.title||vrChipTitle(r)):kc?childLabelTitle(kc,tr):seg,t2=r?vrVolumeText(r.mm3,sn):kc?(Number.isFinite(kmm)?vrVolumeText(kmm,sn):(tr(kc.parentKey)||kc.parentKey)):(ja?'解析結果なし':'no analysis result'),x0=rc?118:34;
  const cl=cardLayout((i,t)=>measureText(i?FT2:FT1,t),{text:t1,x:x0},{text:t2,x:x0}),CW=cl.w,CH=cl.h; // the size the text needs (512 x 154 for a short name: the picture of before)
  face=lb.spare&&lb.spare.w===CW&&lb.spare.h===CH?lb.spare:(lb.spare&&faceDispose(lb.spare),newFace(CW,CH));lb.spare=null;lb.tex=face.tex;lb.ctx=face.ctx;lb.wr=face.wr;lb.hr=face.hr;lb.m.material.map=face.tex;lb.cache.set(ck,face);
  const ctx=lb.ctx;ctx.clearRect(0,0,CW,CH);ctx.fillStyle='rgba(17,23,27,0.92)';ctx.beginPath();ctx.roundRect(4,4,CW-8,CH-8,26);ctx.fill();
  if(lb.hand){ctx.strokeStyle='#'+hc.toString(16).padStart(6,'0');ctx.lineWidth=6;ctx.stroke()}else if(lit){ctx.strokeStyle='#ffffff';ctx.lineWidth=8;ctx.stroke()}
  ctx.textBaseline='middle';ctx.fillStyle='#eef5f8';
  if(rc){const hex=r?'#'+r.color.toString(16).padStart(6,'0'):kc.color;ctx.fillStyle=hex;ctx.beginPath();ctx.arc(62,CH/2,34,0,Math.PI*2);ctx.fill();ctx.fillStyle='#eef5f8'}
  for(const l of cl.lines){ctx.font=l.sub?FT2:FT1;if(l.sub&&!rc)ctx.fillStyle='#9fb3c3';cardPlain(ctx,l.text,l.x,l.y,l.maxWidth)} // the name (wrapped into lines when it is long), then the second line
  lb.tex.needsUpdate=true;lb.m.material.opacity=faint?0.85:1;lb.line.material.opacity=0.9;lb.faint=faint;
 };
 // the leader of a glowing label takes the colour the bone itself takes (region-highlight.js: the result's colour 45 % toward white); back to white when the glow ends. Called only when the state changes.
 const lineGlow=lb=>{lb.glowLine=lb.glow;const col=lb.line.material.color;if(!lb.glow){col.setRGB(1,1,1);return}const e=lb.rid<0?childLabelItemById(lb.rid):regionList[(ridIndex().get(lb.rid)||0)-1];if(!e){col.setRGB(1,1,1);return}lutColor.setHex(e.color);const c=highlightColor([lutColor.r,lutColor.g,lutColor.b],null,'on');col.setRGB(c[0],c[1],c[2])};
 // the line drawn for a pinned card (anchor -> the card's edge) is never longer than the line the initial display scale (startHolderScale) draws for it
 // from where the head is now, however the model is enlarged; shrunk below the start the card follows the model. labelK = 1 up to the initial scale, initial / current beyond it.
 // labelStep = the per-voxel step times it: what a drag converts back with (dragPin).
 const labelK=()=>keepLengthFactor(startHolderScale(realLongMm(),baseScale,vrInitialScaleOf(globalThis.__vrlOpenSample)),holder.scale.x);
 const labelStep=()=>scaledStep(vrVoxelStep(vrHalfExt,vrDims),labelK());
 // the line placeLabel draws for a card at p (object space): vr-label-occlusion.js pinLine with the volume's world matrix, the head and the card's size of this frame. lineFor(lb)
 // sets the card (its anchor in the world lb.world must be current); the numbers are placeLabel's: a moved card's half size, the default place 0.012 towards the head and labelScale * 0.045 up.
 const lineG={off:false,hw:0,hh:0,fwd:0.012,rise:0},tmpLq=new THREE.Vector3();let lineA=null,lineM=null; // lineM: the frame of the card the line is for (lineFor)
 // the default place's rise: labelScale * 0.045 as ever, plus the extra half height of a taller card (at the unlit size), so a taller card grows upward and its lower edge stays where a one-line card's is
 const labelRise=lb=>labelScale()*0.045+(lb.hr-1)*LABEL_H*labelScale()/2;
 const lineFor=lb=>{const k=labelScale()*(lb.lit?LABEL_LIT_SCALE:1);lineA=lb.world;lineM=lbMesh(lb);lineG.off=!!lb.off;lineG.hw=cardHalfW(LABEL_W,lb.wr,k);lineG.hh=cardHalfH(LABEL_H,lb.hr,k);lineG.rise=labelRise(lb)-cardHalfH(LABEL_H,lb.hr,k)};
 const lineOf=p=>pinLine(lineA,tmpLq.set(p.x,p.y,p.z).applyMatrix4((lineM||mesh).matrixWorld),head,lineG);
 // the pinned card's place (object space; the same object every call) under the limit, or null = the card sits at its anchor (the default place). Without a judgement (old mode / held / not
 // judged yet for this label) the stored offset alone is limited; a place pushed out of the tissue (lb.ref / lb.emb, embedLabel) goes through the same limit (vr-label-occlusion.js pinPlaceLimited).
 // lb.world (the anchor in the world) and mesh.matrixWorld must be current (placeLabel).
 // an earlier change: a pinned card whose target is a part taken out (lb.pmesh = that part's mesh, set by syncPins every frame) stands in the part's space: the card moves with the part (the anchor is the same voxel, in the part mesh's space = the body's object space).
 // The body's tissue judgements (embedded / covered / hidden anchor) do not apply there: the body is not at the part's place, so a part's card is not judged by them (it is drawn by the depth test alone). Without a part: the body's mesh, as before.
 const lbMesh=lb=>lb.pmesh&&lb.pmesh.parent?lb.pmesh:mesh;
 const tmpPp={x:0,y:0,z:0,kappa:-1},tmpOv={x:0,y:0,z:0};
 const pinPlace=lb=>{
  if(!vrHalfExt||!vrDims)return null;
  const K=labelK(),a=lb.anchor,rf=lb.ref&&lb.ref.lab===lb.lab?lb.ref:null;let v0=tmpOv;
  if(rf){if(!rf.v)return null;v0=rf.v}
  else{if(!lb.off)return null;const p=labelLocal(a,lb.off,vrVoxelStep(vrHalfExt,vrDims));tmpOv.x=p.x-a.x;tmpOv.y=p.y-a.y;tmpOv.z=p.z-a.z}
  const em=K<1&&lb.emb&&lb.emb.lab===lb.lab?lb.emb:null;
  if(em&&em.v)lineFor(lb);
  return pinPlaceLimited(a,v0,K,em?em.v:null,lineOf,tmpPp);
 };
 const placeLabel=lb=>{
  if(lb.hid){lb.m.visible=false;lb.line.visible=false;return} // the result's segments are all hidden: no card, no leader, so the laser cannot pick it either (pickPin skips invisible cards)
  if(labelsHidden){lb.m.visible=false;lb.line.visible=false;return} // stick click with no section: all label cards (pinned + hover chips) hidden, so the laser cannot pick them either
  const k=labelScale()*(lb.lit||lb.glow?LABEL_LIT_SCALE:1);lb.m.scale.set(k*lb.wr,k*lb.hr,k);
  if(lb.hand){const o=HAND_CHIP[lb.hand.userData.source?.handedness]||HAND_CHIP.right;lb.m.position.set(o[0],o[1],o[2]);lb.hand.updateWorldMatrix(true,false);lb.hand.localToWorld(lb.m.position);lb.m.lookAt(head);if(lb.shift)lb.m.translateX(lb.shift);lb.m.visible=true;lb.line.visible=false;return}
  const fm=lbMesh(lb);if(fm!==mesh)fm.updateWorldMatrix(true,false);
  lb.world.copy(lb.anchor);fm.localToWorld(lb.world);
  const pp=pinPlace(lb);if(pp&&!lb.trans&&pinPulledIntoTissue(pp,fm===mesh?embedCtx():lb.pq?partCtxOf(lb.pq):null))lb.trans=true; // a pushed place the limit changed in this frame and that now lies in the tissue: translucent for this frame (embedLabel sets lb.trans anew every frame)
  if(lb.off&&pp){ // a MOVED label sits where the user left it (anchor + offset in voxel units: it moves / turns with the volume); the leader runs from the anchor to the card's edge facing it. An embedded label pushed out of the tissue sits at the pushed place instead (with an offset: here; without: the default place from that point, below), the leader still from the anchor.: pinPlace limits either place, so enlarged past the initial display the line drawn is never longer than the line the initial scale draws from where the head is now (a card with no free place within the limit stays in the tissue, translucent: lb.trans); shrunk it follows the volume
   const d=pp;lb.m.position.set(d.x,d.y,d.z);fm.localToWorld(lb.m.position);lb.m.lookAt(head);lb.m.updateMatrixWorld(true);
   tmpLb.copy(lb.world);lb.m.worldToLocal(tmpLb);const e=rectEdgePoint(tmpLb.x,tmpLb.y,LABEL_W/2,LABEL_H/2); /* tmpLb is in the plane's own space (unscaled), where a wide / tall card (m.scale = k*wr, k*hr) is still LABEL_W x LABEL_H: its edge there is its edge in the world */tmpLe.set(e.x,e.y,0);lb.m.localToWorld(tmpLe);
   setLeaderIfMoved(lb.line.geometry.attributes.position,lb.world.x,lb.world.y,lb.world.z,tmpLe.x,tmpLe.y,tmpLe.z,undefined,lb.line.geometry.attributes.other); // weight: the vertex buffer goes to the GPU only when an end moved
   lb.m.visible=true;lb.line.visible=true;return;
  }
  const bw=pp?tmpLe.set(pp.x,pp.y,pp.z):null;if(bw)fm.localToWorld(bw); // an embedded label pushed out (no offset): the default place formula from the pushed point (limited, pinPlace), the leader still from the anchor
  tmpLb.subVectors(head,bw||lb.world).normalize();lb.m.position.copy(bw||lb.world).addScaledVector(tmpLb,0.012);lb.m.position.y+=labelRise(lb);lb.m.lookAt(head);
  setLeaderIfMoved(lb.line.geometry.attributes.position,lb.world.x,lb.world.y,lb.world.z,lb.m.position.x,lb.m.position.y-cardHalfH(LABEL_H,lb.hr,k),lb.m.position.z,undefined,lb.line.geometry.attributes.other);
  lb.m.visible=true;lb.line.visible=true;
 };
 const hideLabel=lb=>{if(lb){lb.m.visible=lb.line.visible=false}};
 // the dot at the foot of every SHOWN pinned card's leader (vr-anchor-dots.js): the card's colour, 5 mm across in the world. A card that is not shown (its segments hidden, the labels hidden, thinned under another card) has no dot.
 // 実際に隠す: depth test + ghost; 薄くする: on top, faint where the anchor is behind tissue (vpAnchorHidden, updateHidden).
 const anchorDots=createAnchorDots(THREE,scene),dotList=[],dotPool=[],dcEye=new THREE.Vector3(),dcDot=new THREE.Vector3(),dcInv=new THREE.Matrix4(),ANCHOR_DOT_RADIUS=ANCHOR_DOT_DIAMETER_M/2;
 const syncAnchorDots=gpu=>{
  let n=0;
  for(const lb of pins.values()){if(lb.hid||!lb.m.visible)continue;const d=dotPool[n]||(dotPool[n]={x:0,y:0,z:0,color:0xffffff,hidden:false});n++;d.x=lb.world.x;d.y=lb.world.y;d.z=lb.world.z;d.color=lb.dotColor??0xffffff;d.hidden=!gpu&&vpAnchorHidden.has(lb.rid);d.covered=false;dotList[n-1]=d}
  dotList.length=n;
  // a dot behind a shown card (any card, its own included) is not drawn at all: the cards write no depth, so it is judged on the eye -> dot line (dotBehindCard, card-local), not by the tissue's ghost
  if(n){for(const c of pins.values()){if(c.hid||!c.m.visible)continue;c.m.updateMatrixWorld();dcInv.copy(c.m.matrixWorld).invert(); /* the card's inverse once (worldToLocal worked it out again, and updated the matrices again, for every dot: n x n inversions a frame) */const sx=c.m.scale.x||1,hw=LABEL_W/2,hh=LABEL_H/2,r=ANCHOR_DOT_RADIUS/sx;dcEye.copy(head).applyMatrix4(dcInv);if(!(dcEye.z>0))continue;for(let i=0;i<n;i++){const d=dotList[i];if(d.covered)continue;dcDot.set(d.x,d.y,d.z).applyMatrix4(dcInv);if(dotBehindCard(dcEye,dcDot,hw,hh,r))d.covered=true}}}
  anchorDots.update(dotList,gpu);
 };
 // the pinned labels live on the regions (region.label = {anchor,offset?}, voxel units): the trigger pins / unpins, the laser + trigger grabs a pinned card and moves it (a long press without moving puts it back)
 const regionByRid=rid=>rid<0?childLabelItemById(rid):analysisRegions.find(r=>r.id===rid)||null; // a negative id is a child segment's label (child-labels.js)
 // region id -> position in regionList + 1, rebuilt only when the list is replaced (a new prepare)
 let ridList=null,ridMap=null;const ridIndex=()=>{if(ridList!==regionList){ridList=regionList;ridMap=new Map(regionList.map((e,i)=>[e.rid,i+1]))}return ridMap};
 const regionOfHit=id=>{const e=id?regionList[id-1]:null;return e?regionByRid(e.rid):null};
 const dropPin=(rid,lb)=>{pins.delete(rid);labelBatch.remove(lb);lb.m.removeFromParent();lb.cache.clear();lb.spare?.tex.dispose();};
 const pinAnchor=(lb,reg)=>{if(lb.lab!==reg.label){lb.lab=reg.label;const p=voxelToLocal(reg.label.anchor,vrHalfExt,vrDims);lb.anchor.set(p.x,p.y,p.z);lb.off=leaderVisible(reg.label)?reg.label.offset:null}};
 const childPrepared=key=>childList.some(e=>e.key===key); // a child segment has a card while the session has its voxels (the prepared child list)
 // an earlier change: the part a card stands on (lb.pq; lb.pmesh = its mesh), or null = the body's: the part that is out and has the card's anchor voxel (what the card points at moves with the part: a result's card pinned on a child that is out stands on the child),
 // else the part that is out for the card's target (a result's rid / a child's key)
 const pinFrame=(lb,kind,k)=>{const q=partOfLocal(lb.anchor)||partOfTarget(kind,k);lb.pq=q;lb.pmesh=q?q.mesh:null};
 const syncPins=()=>{
  const ri=ridIndex();
  for(const [rid,lb] of pins){const reg=regionByRid(rid);if(!reg?.label||!(rid<0?childPrepared(reg.key):ri.has(rid)))dropPin(rid,lb)} // deleting the visited entry while iterating a Map is safe
  if(!vrHalfExt||!vrDims)return;
  for(const reg of analysisRegions){
   if(!reg.label)continue;const idx=ri.get(reg.id);if(!idx)continue; // only the shown results have a card
   let lb=pins.get(reg.id);if(!lb){lb=makeLabel();lb.rid=reg.id;pins.set(reg.id,lb)}
   lb.hid=!labelSegmentsShown(reg.segmentKeys,vrSegShown);if(regionHidden(reg))lb.hid=true; // a hidden result has no card either; an earlier change stage 3: hidden = its SHAPE (a result with its colour off keeps its card)
   drawLabel(lb,{id:idx,key:''},false,pinLit.has(reg.id)||pinGlow.has(reg.id));lb.dotColor=regionList[idx-1].color; // the dot at the foot of the leader takes the result's colour
   pinAnchor(lb,reg);pinFrame(lb,'region',reg.id);
  }
  if(childList.length&&hasChildLabels())for(const reg of childLabelItems()){ // the child segments' name labels (the same cards, kept on the child: child-labels.js)
   if(!childPrepared(reg.key))continue;
   let lb=pins.get(reg.id);if(!lb){lb=makeLabel();lb.rid=reg.id;pins.set(reg.id,lb)}
   lb.hid=!(reg.visible&&vrSegShown(reg.child.parentKey)); // a hidden child (or one whose parent is hidden) has no card
   drawLabel(lb,{id:0,key:'',childKey:reg.key},false,pinLit.has(reg.id)||pinGlow.has(reg.id));lb.dotColor=childByKey(reg.key)?.color||0xffffff;
   pinAnchor(lb,reg);pinFrame(lb,'child',reg.key);
  }
 };
 // one trigger tap on a hit: with a result AND a child there (overlap) the first card not pinned yet is pinned (the result, then the child), with both pinned both are unpinned (child-labels.js labelToggle);
 // with one target it is the tap it always was
 const togglePin=(c,hit)=>{
  if(!vrHalfExt||!vrDims)return false;
  const t=labelToggle(hitLabelRids(hit,regionList),rid=>!!regionByRid(rid)?.label);if(!t)return false;
  if(t.unpin){let any=false;for(const rid of t.unpin){const r=regionByRid(rid);if(r?.label){setRegionLabel(r,null);any=true}}if(any)pulse(c,0.2);return any}
  const reg=regionByRid(t.pin);if(!reg)return false;
  setRegionLabel(reg,{anchor:clampVoxel(voxelFromLocalVr(hit.local,vrHalfExt,vrDims),vrDims)});pulse(c);return true;
 };
 // the hover cards (faint, one chip per hand): a hit with a result AND a child shows both, side by side (the result left), each only while its own card is not pinned; one target = one card as it always was.
 // A hit with no label target (a segment without a result) keeps its plain segment card. Scratch hits (drawLabel reads them at once): no allocation per frame.
 const hovR={id:0,key:'',childKey:''},hovC={id:0,key:'',childKey:''},HOVER_PAIR_GAP=0.012;
 const hoverCards=(c,hit,rids)=>{
  const u=c.userData;let a=null,b=null;
  if(hit){
   if(!rids.length)a=hit;
   else for(const rid of rids){if(pins.has(rid))continue;const h=rid>0?hovR:hovC;if(rid>0){h.id=hit.id;h.key=hit.key;h.childKey=''}else{h.id=0;h.key=hit.key;h.childKey=hit.childKey}if(!a)a=h;else b=h}
  }
  if(!a){hideLabel(u.hoverLabel);hideLabel(u.hoverLabel2);return}
  const lb=hoverLabelOf(c);drawLabel(lb,a,true);lb.anchor.copy(hit.local);lb.shift=0;
  if(!b){placeLabel(lb);hideLabel(u.hoverLabel2);return}
  const lb2=hoverLabel2Of(c);drawLabel(lb2,b,true);lb2.anchor.copy(hit.local);
  const k=labelScale(),sh=pairShifts(LABEL_W*k*lb.wr,LABEL_W*k*lb2.wr,HOVER_PAIR_GAP*k);lb.shift=sh[0];lb2.shift=sh[1];placeLabel(lb);placeLabel(lb2);
 };
 let measureHintHand=null;const tmpHintHand=new THREE.Vector3(); // {c,id}: the controller that started the distance at point id (the first-point hint floats above it, vr-measure.js)
 const makePinRes=()=>({id:0,pin:true,distance:0,hit:new THREE.Vector3(),pos:new THREE.Vector3()});
 const tmpPi=new THREE.Matrix4(),tmpPo=new THREE.Vector3(),tmpPd=new THREE.Vector3(),tmpPh=new THREE.Vector3(),tmpPl=new THREE.Vector3();
 // the pinned card a ray (world origin o, unit direction d) points at: out = {id:region id,pin:true,distance,hit,pos} (one object per hand, reused) or null.
 // only while the analysis tab is open (the caller), so a card never blocks point recording / section grabs in the other modes
 const pickPin=(o,d,out)=>{
  let bestLb=null,bestD=Infinity;
  for(const lb of pins.values()){
   if(!lb.m.visible)continue;lb.m.updateWorldMatrix(true,false);
   tmpPi.copy(lb.m.matrixWorld).invert();tmpPo.set(o.x,o.y,o.z).applyMatrix4(tmpPi);tmpPd.set(d.x,d.y,d.z).transformDirection(tmpPi);
   if(Math.abs(tmpPd.z)<1e-9)continue;const t=-tmpPo.z/tmpPd.z;if(!(t>0))continue;
   tmpPh.copy(tmpPo).addScaledVector(tmpPd,t);
   if(Math.abs(tmpPh.x)>LABEL_W*0.6||Math.abs(tmpPh.y)>LABEL_H*0.9)continue; // a little generous (the card is small)
   tmpPh.applyMatrix4(lb.m.matrixWorld);const dist=Math.hypot(tmpPh.x-o.x,tmpPh.y-o.y,tmpPh.z-o.z);
   if(dist<bestD){bestD=dist;bestLb=lb;out.hit.copy(tmpPh)}
  }
  for(const lb of px.cards().values()){ // stage 3: the partner's pinned cards (ids 'pp<n>': a tap on one takes the cards of both sides away, px.unpin)
   if(!lb.m.visible)continue;lb.m.updateWorldMatrix(true,false);
   tmpPi.copy(lb.m.matrixWorld).invert();tmpPo.set(o.x,o.y,o.z).applyMatrix4(tmpPi);tmpPd.set(d.x,d.y,d.z).transformDirection(tmpPi);
   if(Math.abs(tmpPd.z)<1e-9)continue;const t=-tmpPo.z/tmpPd.z;if(!(t>0))continue;
   tmpPh.copy(tmpPo).addScaledVector(tmpPd,t);
   if(Math.abs(tmpPh.x)>LABEL_W*0.6||Math.abs(tmpPh.y)>LABEL_H*0.9)continue;
   tmpPh.applyMatrix4(lb.m.matrixWorld);const dist=Math.hypot(tmpPh.x-o.x,tmpPh.y-o.y,tmpPh.z-o.z);
   if(dist<bestD){bestD=dist;bestLb=lb;out.hit.copy(tmpPh)}
  }
  if(!bestLb)return null;
  out.id=bestLb.rid;out.pin=true;out.distance=bestD;out.pos.copy(bestLb.m.position);return out;
 };
 // the nearer of a distance label and a pinned card
 const nearerLabel=(a,b)=>!a?b:!b?a:(b.distance<a.distance?b:a);
 // the held card follows the world point P: stored as the offset (voxel units) from its anchor
 const dragPin=(rid,P)=>{
  if(typeof rid==='string'&&rid.startsWith('pp'))return px.drag(rid,P); // a card of the partner (ids 'pp<n>'): its own place in the partner's space (pairDragCard)
  const reg=regionByRid(rid),lb=pins.get(rid);if(!reg?.label||!lb||!mesh||!vrHalfExt||!vrDims)return false;
  const fm=lbMesh(lb);if(fm!==mesh)fm.updateWorldMatrix(true,false);tmpPl.set(P.x,P.y,P.z);fm.worldToLocal(tmpPl);
  return setRegionLabelOffset(reg,offsetForLocal(lb.anchor,tmpPl,labelStep()));
 };
 const resetPin=c=>{const ld=c.userData.lblDrag;
  if(typeof ld?.id==='string'&&ld.id.startsWith('pp')){if(!px.reset(ld.id))return false;ld.done=true;pulseTwice(c);flashMsg(L.lbReset,2200);return true} // a card of the partner: only its session place goes back (pairResetCard)
  const reg=regionByRid(ld?.id);if(!reg?.label?.offset)return false;ld.done=true; // the press is spent: a drift of the hand after the reset does not drag the card again
  setRegionLabelOffset(reg,null);pulseTwice(c);flashMsg(L.lbReset,2200);return true};
 // new plane: through the volume centre (first) or in front of the hand
 // (added ones), facing the viewer, fixed in the volume
 // every new plane clips; the bench keeps its old rule (only a first plane clips)
 // ---- stage 3: each dataset has its OWN sections; the other one is not cut by them (what was "one section for both" is replaced). A section belongs to the dataset it was PLACED on:
 // pl.own (true = the partner's) is decided in ONE place, the frame's section loop (below), every frame, from the earlier holder and the frame centre's x: within the partner's box width -> the partner's, within the primary's -> the primary's, in the gap
 // between the boxes (or outside both) it stays (vr-pair-view.js pairSectionOwnerIn: each box seen from its own pose, the two datasets are moved separately), so a drag, a thumbstick scroll, a test writing the position all go through the same rule. A NEW frame (addPlane) and a restored one (restoreSection) have no earlier holder:
 // they take the dataset whose box centre is nearer (planeNearerPartner). The first frame is the primary's. The frame's size is still the primary box's. Without a partner every section is the primary's: exactly as before.
 const planeOwnerPair=pl=>!pl.target&&!!pair?.on&&!!pl.own;
 const tmpIv=new THREE.Vector3(),tmpIn=new THREE.Vector3(),tmpIm=new THREE.Matrix4(),tmpIq=new THREE.Quaternion();
 // the clamp / snap into the box of the dataset that HOLDS the frame, `own` (the partner's: its box is seen from ITS OWN pose in the holder, pair.mesh.matrix: each dataset is moved by its own grip, so it is not the primary's box moved along x any more)
 const intoBox=(fn,pos,n,own=false)=>{
  const fq=partOfFrame(pos);if(fq)return intoPart(fn,pos,n,fq); // a frame held by a part that is out: that part's box
  if(!(own&&pair)){const k=fn({x:pos.x,y:pos.y,z:pos.z},n,vrHalfExt);return{x:k.x,y:k.y,z:k.z}}
  tmpIm.copy(pair.mesh.matrix).invert();tmpIq.copy(pair.mesh.quaternion).invert();
  tmpIv.set(pos.x,pos.y,pos.z).applyMatrix4(tmpIm);tmpIn.set(n.x,n.y,n.z).applyQuaternion(tmpIq);
  const k=fn({x:tmpIv.x,y:tmpIv.y,z:tmpIv.z},{x:tmpIn.x,y:tmpIn.y,z:tmpIn.z},pair.halfExt);
  tmpIv.set(k.x,k.y,k.z).applyMatrix4(pair.mesh.matrix);return{x:tmpIv.x,y:tmpIv.y,z:tmpIv.z};
 };
 // is a point of the holder's space inside the box of the primary / of the partner (each seen from its own space)
 const inPairBox=(pos,part)=>{if(!part)return !!vrHalfExt&&pairBoxHas(pos,vrHalfExt);tmpIm.copy(pair.mesh.matrix).invert();tmpIv.set(pos.x,pos.y,pos.z).applyMatrix4(tmpIm);return pairBoxHas(tmpIv,pair.halfExt)};
 const planeOwnerNow=pl=>!pl.target&&pairSectionOwnerIn(!!pl.own,inPairBox(pl.obj.position,false),inPairBox(pl.obj.position,true)); // the holder of a frame from where its centre is now (vr-pair-view.js pairSectionOwnerIn)
 const planeStartOwner=pl=>!pl.target&&!!pair?.on&&planeNearerPartner(pl.obj.position.length(),pl.obj.position.distanceTo(pair.mesh.position)); // a new / restored frame: the dataset whose box centre is nearer
 // ---- an earlier change: the sections of the parts that are out. A frame belongs to the body or to ONE part (pl.part: a part that is out, or null = the body), as a frame belongs to one dataset of a pair: it is written to that holder's own uniforms in the
 // holder's own object space and parked in the others' (the frame loop), so it cuts only its holder. Which holder: the box the frame's centre is in (vr-part-view.js partSectionHolderOf / partSectionStartOf); a part's box is the one the laser's march of the part is limited to (q.box).
 const planePart=pl=>{const q=pl.part;return q&&q.on&&q.mesh.parent?q:null}; // the part that holds the frame (null: the body's, or the part is not out any more)
 const tmpPq=new THREE.Quaternion(),tmpPv=new THREE.Vector3(),tmpPsn=new THREE.Vector3();
 const partLocalOf=(q,pos,out)=>out.set(pos.x,pos.y,pos.z).sub(q.mesh.position).applyQuaternion(tmpPq.copy(q.mesh.quaternion).invert()); // a point of the holder's space in the part mesh's space (= the body's object space); the mesh has no scale
 const partHolderNow=pl=>{if(pl.target)return null; // the holder of a frame from where its centre is now: no per-part allocation, the walk stops at the second box that holds it
  const pos=pl.obj.position;let cnt=0,first=null;
  for(const q of parts){if(!q.on||!q.mesh.parent)continue;if(partBoxHas(partLocalOf(q,pos,tmpPv),q.box)){if(!cnt)first=q;if(++cnt>1)break}}
  return partSectionHolderOf(planePart(pl),!!vrHalfExt&&pairBoxHas(pos,vrHalfExt),cnt,first);
 };
 const partStartHolder=pl=>{if(pl.target)return null; // a new / restored frame: the part whose box holds the centre (the nearest of them), else the body when the centre is in its box, else the nearest box centre (the body's: the holder's origin)
  if(!parts.length)return null;
  const pos=pl.obj.position;let inQ=null,inD=Infinity,near=null,nearD=pos.length();
  for(const q of parts){if(!q.on||!q.mesh.parent)continue;partLocalOf(q,pos,tmpPv);const d=Math.hypot(tmpPv.x-q.c.x,tmpPv.y-q.c.y,tmpPv.z-q.c.z);if(partBoxHas(tmpPv,q.box)&&d<inD){inD=d;inQ=q}if(d<nearD){nearD=d;near=q}}
  return partSectionStartOf(!!vrHalfExt&&pairBoxHas(pos,vrHalfExt),inQ,near);
 };
 const partOfFrame=pos=>{if(!parts.length)return null;for(const p of planes)if(p.obj.position===pos)return planePart(p);return null}; // the callers of intoBox pass the frame's own position object
 // the clamp / snap into the box of the part that holds the frame (its box {c, h} in the part's space, seen from the part's own pose)
 const intoPart=(fn,pos,n,q)=>{
  partLocalOf(q,pos,tmpPv).sub(q.c);tmpPsn.set(n.x,n.y,n.z).applyQuaternion(tmpPq);
  const k=fn({x:tmpPv.x,y:tmpPv.y,z:tmpPv.z},{x:tmpPsn.x,y:tmpPsn.y,z:tmpPsn.z},q.box.h);
  tmpPv.set(k.x,k.y,k.z).add(q.c).applyQuaternion(q.mesh.quaternion).add(q.mesh.position);return{x:tmpPv.x,y:tmpPv.y,z:tmpPv.z};
 };
 // the frames a part holds go with it when its pose changes (partPose; a frame held by a hand follows that hand instead): a section is fixed in the volume it cuts. partCa = the part's matrix before the change.
 const partCa=new THREE.Matrix4(),partCb=new THREE.Matrix4();
 const partCarryFrames=q=>{
  const a=partCa.elements,b=q.mesh.matrix.elements;let still=true;for(let i=0;i<16;i++)if(Math.abs(a[i]-b[i])>1e-12){still=false;break}
  if(still)return; // nothing moved: not a float of the frames is rewritten
  partCb.copy(partCa).invert().premultiply(q.mesh.matrix); // new * old^-1: how the part's own space moved inside the holder
  for(const pl of planes){if(pl.part!==q||pl.obj.parent!==holder||draggedBy(pl,null))continue;const o=pl.obj,sc=o.scale.x;partCa.compose(o.position,o.quaternion,o.scale).premultiply(partCb).decompose(o.position,o.quaternion,o.scale);o.scale.setScalar(sc)}
 };
 // a part goes back into the body (partFree): the frames it held are the body's again. Like the frames of a partner that goes (unbindPair): the same place seen from the body's own box (the part's own space is the body's object space), the centre brought inside the body's box
 const partRehomeFrames=q=>{
  for(const pl of planes){
   if(pl.part!==q)continue;
   pl.part=null;
   if(pl.obj.parent!==holder||draggedBy(pl,null))continue;
   const o=pl.obj;partLocalOf(q,o.position,tmpPv);o.quaternion.premultiply(tmpPq); // tmpPq: the part's turn, inverted (partLocalOf)
   const c={x:tmpPv.x,y:tmpPv.y,z:tmpPv.z},k=vrHalfExt?snapPlaneCenterIntoBox(c,qRot({x:o.quaternion.x,y:o.quaternion.y,z:o.quaternion.z,w:o.quaternion.w},{x:1,y:0,z:0}),vrHalfExt):c;
   o.position.set(k.x,k.y,k.z);
  }
 };
 // after the frame loop wrote the planes: every part that holds a frame gets its count and clip bits and the others' numbers parked (partSectionPark: the numbers stay the section numbers), a part that holds none has count 0 (its noEvents program: no section code at all).
 // -> the count the BODY's uniforms need: the highest number of a frame the body holds (a body that holds none draws as it does without a section)
 const partSecFinish=(n,off)=>{
  let bodyN=0;for(let i=0;i<n;i++)if(!planes[i].part)bodyN=i+1;
  for(const q of parts){const u=q.u,b=off?0:q.secBits|0;if(!b){if(u.planeCount.value)u.planeCount.value=0;if(u.planeCut.value)u.planeCut.value=0;continue}u.planeCount.value=partSectionPark(u.cutPlanes.value,b,PLANE_PARK_W);u.planeCut.value=q.secCut|0}
  return bodyN;
 };
 const tmpEq=new THREE.Vector3(); // the eye in a part's own space (the 'near side' cut)
 const OWNER_SHOW_MS=1500; // after the holder changed, the section's box stays outlined this long
 const setPlaneOwner=(pl,own)=>{ // the frame loop saw the frame's centre in the other dataset's box width: the section now belongs to that dataset
  pl.own=own;pl.ownFlash=performance.now()+OWNER_SHOW_MS;
  const c=controllers.find(x=>x.userData.drag?.pl===pl)||controllers.find(x=>x.userData.press?.dragPl===pl)||null; // the hand that holds it (none: a scroll cannot change it; a test writes the position)
  if(c)pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);
  flashMsg(L.pairSecOwn.replace('{n}',planes.indexOf(pl)+1).replace('{name}',pairDataName(own)),2500);
 };
 const pairPl=Array.from({length:MAX_PLANES},()=>new THREE.Vector4(1,0,0,PLANE_PARK_W));let pairCutBits=0; // a plane that is not a dataset's is PARKED in its arrays (far outside the box, no clip bit): the indices stay the section numbers, it neither cuts nor draws a slice there
 // selective section: opt.target = the segment the new section cuts ({kind, key}, setPlaneTarget); opt.at = a world point the plane goes through (the ring: where the laser met the volume), facing the head as every new frame
 const addPlane=(c=null,cut=true,opt=null)=>{
  if(!opt?.diagnostic&&!sweepOn)cancelSceneBenchOnPoseChange();
  if(planes.length>=MAX_PLANES||(opt?.target&&!canAddDedicatedSection(planes,opt.target)))return null;
  if(!sweepOn&&!sliceReady()){sliceWait();return null}
  const color=nextPlaneColor(planes.map(p=>p.color));
  const pl=makePlane(color,cut);planes.push(pl);if(opt?.target)setPlaneTarget(pl,opt.target);
  readHead();scene.add(pl.obj);
  if(c){c.getWorldPosition(pl.obj.position);tmpB.set(0,0,-1).transformDirection(c.matrixWorld);pl.obj.position.addScaledVector(tmpB,0.12)}
  else if(opt?.at)pl.obj.position.copy(opt.at);
  else holder.getWorldPosition(pl.obj.position);
  tmpA.subVectors(head,pl.obj.position).normalize();pl.obj.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),tmpA);pl.obj.scale.setScalar(1);
  holder.attach(pl.obj);pl.obj.scale.setScalar(planeFrameLocalScale(holder.scale.x));pl.own=planeStartOwner(pl);pl.part=partStartHolder(pl);chooseSide(pl);section.on=true;section.selected=pl;planes.forEach(p=>{p.obj.visible=true});refreshHandles();menu.refresh();if(!sweepOn&&!opt?.diagnostic)emit('section-add');return pl;
 };
 const detachPlane=pl=>{for(const c of controllers){if(c.userData.drag?.pl===pl)c.userData.drag=null;const pr=c.userData.press;if(pr&&pr.res?.ref?.pl===pl)pr.res={kind:'none',ref:null};if(pr&&pr.dragPl===pl)pr.dragPl=null}const i=planes.indexOf(pl);if(i>=0)planes.splice(i,1);if(section.selected===pl)section.selected=planes[planes.length-1]||null;if(!planes.length)section.on=false;refreshHandles();menu.refresh()}; // out of the list (clip uniforms, numbers) but not disposed
 const removePlane=pl=>{detachPlane(pl);disposePlane(pl)};
 // ===== delete a section (thrown away / 断面を削除 / 削除 button) and 「元に戻す」 for FLING_UNDO_MS =====
 // The deleted plane leaves `planes` at once (the clip, the numbers and the colours follow the list), a snapshot goes on secUndo, the frame flies off along the throw and fades (FLING_FADE_S), then is disposed.
 // The undo board / the ring's 元に戻す put it back at its number (list index), colour, clip, side, hand and pose in the volume (vr-section-frame.js makeSectionSnapshot / restorePlan).
 let scrollAfterBench; // undefined: ordinary selection; null: suppress the cancelled gesture
 const secUndo=createSectionUndo(),flying=[],tmpFv=new THREE.Vector3(),tmpFc=new THREE.Vector3();let undoAt=null;
 const startFly=(pl,v)=>{
  scene.attach(pl.obj);pl.obj.visible=true;pl.glow.visible=false;pl.arrow.visible=false;pl.mat.depthTest=false;pl.handle.material.depthTest=false;pl.mat.opacity=1;pl.handle.material.opacity=1;if(pl.tg){pl.tg.mat.depthTest=false;pl.tg.lab.material.depthTest=false;pl.tg.mat.opacity=1;pl.tg.lab.material.opacity=1}
  flying.push({pl,v:capVelocity(v),age:0});
 };
 const showUndoBoard=(c,n,front=false)=>{
  if(c&&!front){c.getWorldPosition(tmpFv)}else{readHead();tmpFv.copy(head).addScaledVector(headFwd,0.45);tmpFv.y-=0.12} // no hand (the 断面 tab's button), or: deleted out of view (the hand is behind the shoulder): in front of the face, nearer than the menu (0.78 m) and the volume (0.65 m)
  readHead();const pos=undoButtonPlace(tmpFv,head);undoAt={x:pos.x,y:pos.y,z:pos.z};
  undoBtn.show(pos,head,tr('vrSecUndo'),tr('vrSecDeletedShort').replace('{n}',n));
 };
 const deleteSection=(pl,{c=null,vel=null,front=false}={})=>{
  if(!planes.includes(pl))return false;
  const temporary=bench.active&&pl===bench.tempPlane;
  cancelSceneBenchOnPoseChange();
  // Cancelling disposed this diagnostic plane. Never put it in user undo history.
  if(temporary)return true;
  const i=planes.indexOf(pl);if(i<0)return false;
  // the saved position is where a normal release would have left it (snapSection: the centre brought back into the volume box); the flying frame itself keeps its current place
  const wasSel=section.selected===pl,rest=vrHalfExt?intoBox(snapPlaneCenterIntoBox,pl.obj.position,qRot({x:pl.obj.quaternion.x,y:pl.obj.quaternion.y,z:pl.obj.quaternion.z,w:pl.obj.quaternion.w},{x:1,y:0,z:0}),planeOwnerPair(pl)):pl.obj.position;
  // Keep only the instance ID and numeric pose, not a reference to a detached model or its textures.
  const part=planePart(pl),companion=!part&&planeOwnerPair(pl)?pair:null,owner=part||companion;
  const ownerKind=part?'part':companion?'pair':'main',ownerId=part?.uid??companion?.job.gen??null;
  const position=owner?tmpIv.set(rest.x,rest.y,rest.z).applyMatrix4(tmpIm.copy(owner.mesh.matrix).invert()):rest;
  const quaternion=owner?tmpIq.copy(owner.mesh.quaternion).invert().multiply(pl.obj.quaternion):pl.obj.quaternion;
  const snap=Object.freeze({...makeSectionSnapshot({index:i,color:pl.color,cut:pl.cut,side:pl.side,hand:pl.hand,position,quaternion,wasSelected:wasSel,target:pl.target}),ownerKind,ownerId});
  detachPlane(pl);
  if(wasSel)section.selected=planes[Math.min(i,planes.length-1)]||null; // the neighbour takes over the selection (detachPlane took the last one)
  if(vel)startFly(pl,vel);else disposePlane(pl);
  secUndo.push(snap,performance.now());showUndoBoard(c,i+1,front);
  flashMsg(tr('vrSecDeleted').replace('{n}',i+1),FLING_UNDO_MS);
  if(c)pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);
  menu.refresh();return true;
 };
 const restoreSection=c=>{
  const now=performance.now(),e=secUndo.peek(now);
  if(!e){undoBtn.hide();return false}
  cancelSceneBenchOnPoseChange();
  if(e.snap.target&&!canAddDedicatedSection(planes,e.snap.target)){
   flashMsg(ja?'専用断面は最大'+MAX_DEDICATED_SECTIONS+'枚です。':'Up to '+MAX_DEDICATED_SECTIONS+' targeted sections.',3000);
   if(c)pulse(c,0.15,30);return false;
  }
  const plan=restorePlan(e.snap,planes.map(p=>p.color),planes.length,MAX_PLANES);
  if(!plan.ok){flashMsg(tr('vrSecUndoFull').replace('{max}',MAX_PLANES),3000);if(c)pulse(c,0.15,30);return false}
  const sn=e.snap;
  const companion=!sn.target&&sn.ownerKind==='pair'&&pair?.on&&pair.mesh.parent===holder&&pair.job.gen===sn.ownerId?pair:null;
  const part=sn.ownerKind==='part'&&!sn.target?parts.find(q=>q.uid===sn.ownerId&&q.on&&q.mesh.parent===holder):null;
  const owner=part||companion;
  secUndo.pop(now);
  if(sn.ownerKind!=='main'&&!owner){
   // Do not apply a restored cut to a different model when its original owner is gone.
   const nx=secUndo.peek(now);readHead();if(nx&&undoAt)undoBtn.show(undoAt,head,tr('vrSecUndo'),tr('vrSecDeletedShort').replace('{n}',nx.snap.index+1));else undoBtn.hide();
   flashMsg(ja?'元の標本や切り出しが表示されていないため、断面は復元しませんでした。':'Section was not restored because its original model is no longer shown.');
   return false;
  }
  const pl=makePlane(plan.color,sn.cut);if(sn.target)setPlaneTarget(pl,sn.target); // selective section: its target comes back with it
  pl.side=sn.side;pl.hand=sn.hand;pl.obj.position.set(sn.position.x,sn.position.y,sn.position.z);pl.obj.quaternion.set(sn.quaternion.x,sn.quaternion.y,sn.quaternion.z,sn.quaternion.w);
  if(owner){
   pl.obj.position.applyMatrix4(owner.mesh.matrix);
   pl.obj.quaternion.premultiply(owner.mesh.quaternion);
  }
  holder.add(pl.obj);pl.obj.scale.setScalar(planeFrameLocalScale(holder.scale.x));pl.own=!!companion;pl.part=part||null;pl.undoPairGen=pair?.on?pair.job.gen:null;
  // Seed the same position used by the live owner check, before the next frame.
  const restored=pl.obj.position;pl.px=restored.x;pl.py=restored.y;pl.pz=restored.z;
  planes.splice(plan.index,0,pl);section.on=true;planes.forEach(p=>{p.obj.visible=true});
  if(sn.wasSelected||!section.selected)section.selected=pl; // the 断面 tab's page follows the selected plane (ui.secSeen)
  refreshHandles();
  const nx=secUndo.peek(now);readHead();if(nx&&undoAt)undoBtn.show(undoAt,head,tr('vrSecUndo'),tr('vrSecDeletedShort').replace('{n}',nx.snap.index+1));else undoBtn.hide();
  flashMsg(tr('vrSecRestored').replace('{n}',plan.index+1),2500);
  if(c)pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);
  menu.refresh();return true;
 };
 // the release of a section drag: a throw (fast, away from the volume centre, no grip / two-hand gesture) deletes it. The release event carries the pose of the last frame, so the
 // velocity comes from the frame samples only (no extra sample at the release).: the FRAME's velocity and its centre (world), not the controller's (a laser drag swings
 // the frame at the end of the laser: a wrist flick barely moves the controller), and the outward axis is volume centre -> frame (the hand is between the viewer and the volume)
 const flingDebugOn=()=>!!globalThis.__vrlSettings?.debugOn?.()||(typeof location!=='undefined'&&/[?&]debug(\b|=|&|$)/.test(location.search));
 const showFlingDebug=(d,at)=>{
  if(!flingDbg){flingDbg=createFlingDebugTag(THREE);scene.add(flingDbg.mesh)}
  readHead();const p={x:head.x+headFwd.x*0.55-headLeft.x*0.2,y:head.y+0.1,z:head.z+headFwd.z*0.55-headLeft.z*0.2}; // upper right of the view, nearer than the volume; fixed after the release
  flingDbg.show(flingDebugLines(d,ja),!!d.fling,p,head,performance.now(),FLING_DEBUG_MS);
  try{console.info('[vr fling]',JSON.stringify({...d,at:{x:+at.x.toFixed(3),y:+at.y.toFixed(3),z:+at.z.toFixed(3)}}))}catch{}
 };
 // the frame's 4 corners + centre (world) against the XR eyes' frustums (vr-section-frame.js frameOutOfView, 10 % margin); no XR eye = never out of view
 // asked EVERY FRAME while a section is dragged (the drag loop below feeds dg.oov, vr-section-frame.js createOutOfViewTracker): out of view and >= 0.35 m from the
 // head; the release deletes only after 200 ms of that without a break. No allocation per frame (the eye matrices go into two fixed arrays).
 const oovPts=[0,1,2,3,4].map(()=>new THREE.Vector3()),oovM=new THREE.Matrix4(),oovEyes=[new Array(16).fill(0),new Array(16).fill(0)],oovC=new THREE.Vector3();
 const sectionOutOfView=pl=>{
  const xc=renderer.xr.getCamera(),cams=xc?.cameras?.length?xc.cameras:(xc?[xc]:[]);if(!cams.length)return false;
  const h=0.12;[[0,-h,-h],[0,h,-h],[0,h,h],[0,-h,h],[0,0,0]].forEach((q,i)=>{oovPts[i].set(q[0],q[1],q[2]);pl.obj.localToWorld(oovPts[i])}); // square(h) of makePlane
  const n=Math.min(cams.length,2);for(let i=0;i<n;i++){const k=cams[i];oovM.multiplyMatrices(k.projectionMatrix,k.matrixWorldInverse);for(let j=0;j<16;j++)oovEyes[i][j]=oovM.elements[j]}
  if(!frameOutOfView(oovPts,n===2?oovEyes:[oovEyes[0]]))return false;
  xc.getWorldPosition(oovC);return outOfViewNow(true,oovPts[4].distanceTo(oovC)); // the centre's distance from the head
 };
 const tryFling=c=>{
  const dg=c.userData.drag,fv=c.userData.fv;if(!dg||!fv||!planes.includes(dg.pl))return false;
  const now=performance.now();readHead();dg.pl.obj.getWorldPosition(tmpFv);holder.getWorldPosition(tmpFc);
  const blocked=!!dg.volTouched||!!twoHand||grabbing.size>0,m=fv.measure(now);let r=flingDecision({v:m.v,from:tmpFv,center:tmpFc,head,blocked});
  if(!r.fling&&!blocked&&outOfViewRelease(dg.oov,now))r={...r,fling:true,reason:'out-of-view'}; // the whole frame out of view (>= 0.35 m from the head) for >= 200 ms up to the release = deleted (same exclusions as the throw)
  if(flingDebugOn())showFlingDebug({...r,n:m.n,spanMs:m.spanMs,ageMs:m.ageMs,why:m.why,hand:c.userData.fvHand?.measure(now).v?.speed??null},tmpFv); // every release, deleted or not
  if(!r.fling)return false;
  c.userData.drag=null;return deleteSection(dg.pl,{c,vel:m.v,front:r.reason==='out-of-view'});
 };
 // snap: the selected plane onto a volume axis, frame edges along the other two axes.
 // axis 0 axial (normal = volume z), 1 coronal (y), 2 sagittal (x); holder space = volume object space.
 // The normal keeps its sign (removed side unchanged), position unchanged, up = volume y (coronal: z)
 const AXES=[new THREE.Vector3(0,0,1),new THREE.Vector3(0,1,0),new THREE.Vector3(1,0,0)],tmpQa=new THREE.Quaternion(),tmpQb=new THREE.Quaternion(),tmpNh=new THREE.Vector3();
 const normalInHolder=(pl,out)=>{pl.obj.getWorldQuaternion(tmpQa);holder.getWorldQuaternion(tmpQb);return out.set(1,0,0).applyQuaternion(tmpQa).applyQuaternion(tmpQb.invert())};
 const snapPlane=(pl,axis)=>{
  if(!pl)return;cancelSceneBenchOnPoseChange();if(!planes.includes(pl))return;scene.updateMatrixWorld();
  const n=AXES[axis].clone();if(n.dot(normalInHolder(pl,tmpNh))<0)n.negate();
  const u=axis===1?new THREE.Vector3(0,0,1):new THREE.Vector3(0,1,0),w=new THREE.Vector3().crossVectors(n,u);
  const qh=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(n,u,w));
  // holder space -> the plane's parent (holder when fixed, the controller while held)
  (pl.obj.parent||holder).getWorldQuaternion(tmpQa).invert();holder.getWorldQuaternion(tmpQb);
  pl.obj.quaternion.copy(tmpQa.multiply(tmpQb).multiply(qh));menu.refresh();
 };
 // axis the plane's normal lies on (within about 1°), else -1: the snap buttons' on state
 const planeAxis=pl=>{if(!pl)return -1;const n=normalInHolder(pl,tmpNh);for(let i=0;i<3;i++)if(Math.abs(n.dot(AXES[i]))>0.9998)return i;return -1};
 const setSection=on=>{
  if(on&&!sweepOn&&!sliceReady()){sliceWait();return}
  cancelSceneBenchOnPoseChange();
  if(on&&!planes.length){addPlane();return}
  section.on=on;if(!on)endAllDrags();planes.forEach(p=>{p.obj.visible=on});menu.refresh();if(!sweepOn){emit('section-toggle');if(on)emit('section-add')} // a frame that was only hidden and is shown again counts as 'a section frame appeared' (the tutorial's ステップ3 / 5 wait for it)
 };
 // long-press progress ring shown on the pressing controller
 const tmpHr=new THREE.Vector3();
 const ringGeo=new THREE.BufferGeometry().setFromPoints(Array.from({length:33},(_,i)=>new THREE.Vector3(Math.cos(i/32*Math.PI*2)*0.025,Math.sin(i/32*Math.PI*2)*0.025,0)));
 const ring=new THREE.Line(ringGeo,new THREE.LineBasicMaterial({color:0xffffff}));ring.position.set(0,0.035,0.02);ring.rotation.x=-0.6;ring.visible=false;
 let dragging=null,shotRequested=false;

 // the grip's actions (squeezestart / squeezeend of a controller, the fist of a hand): the bodies are the controller's own, unchanged; what is
 // grabbed is attached to holdOf(c) (the controller itself / a hand's palm anchor)
 const gripStart=c=>{
   if(ui.open&&!menuHeld&&boardHits(c).menu){holdOf(c).attach(menu.mesh);menuHeld=c;menuMoving=false;settings.menuMode=1;saveSettings(settings);pulse(c);menu.refresh();return}
   if(!helpHeld&&c.userData.helpHit){holdOf(c).attach(help.mesh);helpHeld=c;helpMoving=false;settings.help=2;saveSettings(settings);pulse(c);menu.refresh();return}
   if(!evHeld&&c.userData.evHit){holdOf(c).attach(ev.mesh);evHeld=c;pulse(c);return} // the mission board moves with the hand, not the volume behind it
   if(!histHeld&&c.userData.histHit){holdOf(c).attach(hist.group);histHeld=c;pulse(c);return} // the grip moves the histogram board (as the help board); never takes the volume
   if(!huHeld&&boardHits(c).hu){holdOf(c).attach(huLine.panel);huHeld=c;pulse(c);return} // the HU live panel moves with the hand, not the volume behind it
   if(partGripStart(c))return; // an earlier change: a grip where the laser meets a PART (nearer than the body) takes that part; otherwise the grip is the body's, as it always was
   if(!gripOnVolume(c))return false; // the laser of this hand must be on the volume now (the end dot's hit); else this grip is ignored (no part in a one-hand grab or the two-hand scale)
   grabKind.set(c,gripKind(c));grabbing.add(c);regrab(); // the grip always moves the volume (it never takes a section).: only with the laser on it; once taken it is held until the release, wherever the laser goes
 };
 // the hit of the laser's end dot: this hand's volume hit of the last frame (c.userData.volHit); when the loop did not march this hand last frame (e.g. it holds a section) it is asked now, as the HU line's pick does
 const gripKind=c=>{if(!pair?.on)return'main';const u=c.userData,fresh=u.vhFrame===frameNo;return grabTargetOf(fresh?u.volHit:volumeHit(c),fresh?u.pairHit:px.hit(c))}; // which dataset of a pair this grip takes: the laser's nearer hit (the primary alone when there is no partner)
 const gripOnVolume=c=>{const u=c.userData,on=handIn.rayOn(c);return volumeGripAllowed({rayOn:on,hit:on?((u.vhFrame===frameNo?u.volHit:volumeHit(c))||(pair?.on?(u.vhFrame===frameNo?u.pairHit:px.hit(c)):null)):null})};
 const gripEnd=c=>{
   if(menuHeld===c){scene.attach(menu.mesh);menuHeld=null;readHead();menu.mesh.lookAt(head);pulse(c,0.2);return}
   if(helpHeld===c){scene.attach(help.mesh);helpHeld=null;readHead();help.mesh.lookAt(head);pulse(c,0.2);return}
   if(evHeld===c){scene.attach(ev.mesh);evHeld=null;readHead();ev.mesh.lookAt(head);pulse(c,0.2);return}
   if(histHeld===c){scene.attach(hist.group);histHeld=null;readHead();hist.group.lookAt(head);pulse(c,0.2);return}
   if(huHeld===c){scene.attach(huLine.panel);huHeld=null;readHead();huLine.panel.lookAt(head);pulse(c,0.2);return}
   if(partGripEnd(c))return; // an earlier change: the hand that holds the part lets go: it stays where it is
   if(grabbing.delete(c))regrab();
 };
 for(const c of controllers){
  for(const t of ['selectstart','selectend'])c.addEventListener(t,e=>{
   if(!zoomWarning||e.handPinch||!isHand(c.userData.source))return handIn.eventPose(c,e);
   zoomRawHand=c.visible&&e.data===c.userData.source?c:null;
   try{handIn.eventPose(c,e,zoomRawHand===c)}finally{zoomRawHand=null}
  }); // first: a hand's select handlers see its filtered / delayed ray (three just wrote the raw pose); nothing for a controller.: a hand's system select feeds its pinch (vr-hand-view.js), which dispatches the hand's own selectstart / selectend ({handPinch:true})
  c.addEventListener('connected',e=>{c.userData.source=e.data;if(isHand(e.data)){handIn.connect(c,controllers.indexOf(c));if(badge.parent===c)c.remove(badge);help.refresh();return}if(c.userData.hs)handIn.drop(c);if(c.userData.source?.handedness==='left')c.add(badge)}); // a hand: no X badge, the hand help; the controller path as before
  c.addEventListener('disconnected',c.userData.release=e=>{
   zoomSelectHeld.delete(c);zoomSqueezeHeld.delete(c);invalidateZoomWarning();
   endDrag(c);huLine.cancelDragOf(c);c.userData.press=null;c.userData.menuHold=null;c.userData.lblDrag=null;c.userData.moving=null;c.userData.axPress?.reset();c.userData.stickLock=false;
   if(wheelOwner===c)closeWheel();if(pw?.c===c)closePointWheel();
   if(histAxis===c)histAxisEnd(false); // a drag by a hand that went away is dropped (the range stays as it was)
   if(histHeld===c){scene.attach(hist.group);histHeld=null} // a board held by a hand that went away stays where it was
   if(evHeld===c){scene.attach(ev.mesh);evHeld=null}
   if(huHeld===c){scene.attach(huLine.panel);huHeld=null} // the same for the HU line's live panel
   // everything else this input held is released too: a volume held by a lost controller / hand stayed attached to it and jumped on reconnect
   if(grabbing.delete(c))regrab();if(menuHeld===c){scene.attach(menu.mesh);menuHeld=null}if(helpHeld===c){scene.attach(help.mesh);helpHeld=null}if(dragging?.c===c){dragging=null;saveSettings(settings)}
   c.userData.empOn=false;c.userData.vB=false;c.userData.vCancel=false;c.userData.hideFrames=false;c.userData.dpPend=null;c.userData.res=null;c.userData.wristScroll=null;c.userData.bDown=false;c.userData.tcHold?.reset();c.userData.holdRing?.hide();if(ring.parent===c)ring.visible=false; // no stale target at the next press, no B/Y release (section toggle) on reconnect
   if(e===true){partGripEnd(c);return} // a hand whose tracking was lost > 200 ms (vr-hand-view.js): the same release, the input source stays
   c.userData.source=null;
   if(c.userData.hs){handIn.drop(c);help.refresh()}
  });
  c.addEventListener('disconnected',()=>{partGripEnd(c)}); // an earlier change: the hand that held the part is gone (it stays where it was); a separate listener: the handler above is unchanged
  c.addEventListener('squeezestart',()=>{
   if(isHand(c.userData.source))return; // a hand grabs with its fist (handIn: gripStart / gripEnd), not with a squeeze event
   zoomSqueezeHeld.add(c);gripStart(c);
  });
  c.addEventListener('squeezeend',()=>{
   if(isHand(c.userData.source))return;
   zoomSqueezeHeld.delete(c);gripEnd(c);
  });
  // trigger: the menu / panels act on the press as before. Anything else: the target is resolved ONCE at the press (resolveTriggerTarget,
  // from last frame's candidates) and kept until the release. Short press (< 0.5 s) = the action of the target (record / label / select a point);
  // holding it = long press (a point: the point menu, stage 3); on a frame band, a number tag or empty space, moving the hand drags the section.
  c.addEventListener('selectstart',e=>{
   if(isHand(c.userData.source)&&(!e.handPinch||handIn.grabbing(c)||handIn.fistLike(c)))return; // a pinch the system sees inside a fist (the thumb on the index), or while the hand is closing into one, is not a trigger.: a hand presses only with the pinch of vr-hand-view.js (handPinch), never with the system's select itself
   const handZoomPress=isHand(c.userData.source),freshZoomPress=handZoomPress||!zoomSelectHeld.has(c);if(!handZoomPress)zoomSelectHeld.add(c);
   if(zoomWarning){
    if(!zoomTracked(c,e)){invalidateZoomWarning();return}
    // Three sets the local controller pose on the XR select event; the
    // last render's world matrix must not determine where this press lands.
    c.updateWorldMatrix(true,false,true);
   }
   endDrag(c);
   const bd=boardHits(c),h=bd.menu;
   if(zoomWarning&&!h)return;
   if(h){const i=menu.hit(h.uv);if(i<0)return;const w=menu.widget(i);if(w.zoomConfirm&&(!freshZoomPress||!zoomInputsNeutral(c))){invalidateZoomWarning();return;}if(w.zoomControl&&zoomWaitRelease)return;if(w.set){dragging={c,i};if(!menu.beginDrag(i,h.uv))menu.drag(i,h.uv)}else{menu.press(i);if(w.hold){const st=createStepHold();st.press(performance.now());c.userData.menuHold={i,st}}}pulse(c);return} // a ＋ / − of a data-value slider (hold: set by the menu) repeats while it is held (value-step.js)
   if(bd.wheel&&bd.wheel.slot!==null){confirmWheel(bd.wheel.slot,c);return}
   if(bd.pwheel&&bd.pwheel.slot!==null){confirmPoint(bd.pwheel.slot,c);return}
   if(bd.undoBtn){restoreSection(c);return} // 「元に戻す」 after a section was deleted
   if(bd.wrist){wristDo(handIn.wristId(bd.wrist.slot),c);return} // a wrist-menu button (a hand's ray only)
   if(bd.hist){ // an end of the x axis = drag the display range; 「自動」 = auto. Anything else on the board: nothing (no segment lines / editing), and the press does not reach what is behind it
    const t=histTargetOf(bd.hist);
    if(t==='auto'){setHistogramRange({mode:'auto'});pulse(c)}else if(t&&!histAxis&&hist.startAxisDrag(t,histLocal.x)){histAxis=c;histAxisOut.distance=bd.hist.distance;pulse(c)}
    return}
   if(bd.help){const i=help.hit(bd.help.uv);if(i>=0){help.press(i);pulse(c)}return} // the tutorial's buttons;: and the 手順一覧 | 詳細 tabs (with the tutorial off too)
   if(bd.hu||bd.ev)return; // the HU live panel has no buttons (no line start). A press on it or the help board does nothing and does not reach what is behind it
   if((bd.wheel||bd.pwheel)&&wheelOwner!==c&&pw?.c!==c)return; // blank part of a ring disc, not this hand's ring: nothing, and it does not pass through
   const r0=c.userData.res,res=r0&&r0.kind!=='board'?r0:{kind:'none',ref:null},now=performance.now(),hp=handInHolder(c);
   // this hand's ring is open: the press confirms the lit item, or only closes the ring
   if(res.kind==='ring-confirm'){if(wheelOwner===c)confirmWheel(res.ref,c);else confirmPoint(res.ref,c);return}
   if(res.kind==='ring-close'){if(wheelOwner===c)closeWheel();if(pw?.c===c)closePointWheel();return}
   if(huLine.isArmed()&&(res.kind!=='section'||res.ref?.glass)&&res.kind!=='move'&&res.kind!=='mlabel'&&huLine.start(c))return; // the HU line takes the trigger (a section's band / tag, a point being moved and a distance label keep their own action; the empty inside of a frame (glass) does not: the line starts on the slice there, as on empty space before)
   const pr={t0:now,res,hit0:res.kind==='record'||res.kind==='label'?res.ref:null,p0:hp.p,q0:hp.q,wq0:wristQ(c),gateOk:c.userData.gate.canRecord(now),consumed:false,dragPl:null,dragRec:false,tp:createTriggerPress()};
   // the section this press may drag: a band / tag = that section; on the selected section's point (section mode) = the selected one, with the higher threshold;
   // empty space (not on tissue) = the section the laser passes through
   if(section.on&&vrHalfExt&&!framesHidden()){ // frames hidden (thumbstick click held): no section is dragged
    const pd=pressDragSection(res,{recordOk:!surfaceActive()&&!labelMode()&&!res.ref?.part,selected:section.selected}); // only where the laser is on a section (the lit frame, or the selected section's plane); empty space no longer takes the nearest section
    if(pd){pr.dragPl=pd.pl;pr.dragRec=pd.rec}
    if(pr.dragPl&&draggedBy(pr.dragPl,c))pr.dragPl=null;
   }
   // a distance label under the laser: the press grabs it (it follows the laser at that distance until the release); no point / section action starts
   if(res.kind==='mlabel'){pr.consumed=true;pr.dragPl=null;c.userData.lblDrag={id:res.ref.id,pin:!!res.ref.pin,moved:false,pos0:res.ref.pos.clone(),dist:res.ref.distance,grab:{x:res.ref.pos.x-res.ref.hit.x,y:res.ref.pos.y-res.ref.hit.y,z:res.ref.pos.z-res.ref.hit.z}};pulse(c,HAPTIC.select.amp,HAPTIC.select.ms)}
   pr.tp.press(now);c.userData.press=pr;(c.userData.fv||=createVelocityTracker()).reset();(c.userData.fvHand||=createVelocityTracker()).reset(); // a new press starts a new velocity record
   // a frame band or number tag selects its section at the press (the selection never moves it)
   if(res.kind==='section'&&res.ref.pl){section.selected=res.ref.pl;pulse(c,HAPTIC.select.amp,HAPTIC.select.ms);menu.refresh()}
   // a pinch on a section twice within 300 ms = the slice transparent / back (ui.sliceClear, as the stick click); a pinch in empty space = B/Y (right) / the frame hold (left)
   if(isHand(c.userData.source)){
    if(onSectionRes(res)){if((c.userData.dpr||=createDoublePress({windowMs:EMPTY_PINCH.doubleMs})).update(true,now)){pr.consumed=true;pr.dragPl=null;pr.dragRec=false;c.userData.dpPend=null;toggleSliceClear(c)}}
    else empStart(c,res,now);
   }
  });
  c.addEventListener('selectend',e=>{
   if(isHand(c.userData.source)&&!e.handPinch)return; // a hand's press ends with its own pinch (vr-hand-view.js), not with the system's selectend
   zoomSelectHeld.delete(c);
   if(histAxis===c){histAxisEnd(true);pulse(c,0.2);return} // the dragged end is committed (手動)
   if(huLine.end(c))return;
   const ld0=c.userData.lblDrag;c.userData.lblDrag=null;
   if(dragging?.c===c){dragging=null;saveSettings(settings)}
   const pr=c.userData.press;if(!pr)return;
   c.userData.press=null;if(!tryFling(c))endDrag(c); // a fast flick away from the volume deletes the section (no snap back into the box)
   const rel=pr.tp.release(performance.now());
   // a short tap on a pinned card (not moved, before the 0.5 s reset) unpins it, as a tap on its place always did
   if(ld0?.pin&&pr.res.kind==='mlabel'&&typeof ld0.id==='string'){if(rel==='tap'&&!ld0.moved&&!ld0.done)px.unpin(c,ld0.id);return} // a card of the partner (ids 'pp<n>'): a short tap takes the cards of both sides away; it is not moved (no drag for it)
   if(ld0?.pin&&pr.res.kind==='mlabel'){if(rel==='tap'&&!ld0.moved&&!ld0.done){const reg=regionByRid(ld0.id);if(reg?.label){setRegionLabel(reg,null);pulse(c,0.2)}}return}
   if(rel!=='tap'||pr.consumed)return;
   const k=pr.res.kind;
   if(msStart()&&(k==='point'||k==='record'||k==='label'||k==='empty'||k==='none'||k==='tissue'||(k==='section'&&pr.res.ref?.glass))){endMeasureTap(c,k==='point'?pr.res.ref.id:null);return} // a distance is being made: a point = its END; anything else (a tap that would record, empty space, the empty inside of a frame) cancels, and records nothing
   if(k==='record'){if(pr.gateOk){if(isHand(c.userData.source)&&onSectionRes(pr.res))c.userData.dpPend={at:Math.max(performance.now(),pr.t0+EMPTY_PINCH.doubleMs),hit:pr.hit0};else recordPoint(c,pr.hit0)}} // a hand's short pinch on a section waits for the double-pinch window (a second pinch cancels it)
   else if(k==='label'){if(pr.hit0?.pair)px.toggle(c,pr.hit0);else togglePin(c,pr.hit0)} // a tap on the PARTNER's bone goes to the partner's own rule (togglePin reads the primary's results: its ids do not mean the partner's)
   else if(k==='point'){if(ptFind(pr.res.ref.id))selectPoint(c,pr.res.ref.id)}
   else if(k==='move')placeMoved(c,pr.res.ref);
  });
  c.addEventListener('selectend',e=>{if(isHand(c.userData.source)&&!e.handPinch)return;c.userData.wristScroll=null;if(isHand(c.userData.source)){empStop(c,false);c.userData.dpr?.update(false,performance.now())}}); // the empty-space pinch ends (B/Y short fires from the loop; the frame hold ends), the double-pinch press is over //: 断面 +/- of the wrist menu stops with the pinch (nothing for a controller).: the hand's own selectend
  c.addEventListener('selectend',()=>{c.userData.menuHold=null}); // a held ＋ / − of a data-value slider stops with the press
 }
 // a fist that forms with the palm in / near an object takes THAT object (no laser; vr-hand.js pickNearGrab: boards, then a section frame / tag,
 // then the volume's box). What is taken keeps its offset to the hand (attach keeps the world pose; a section: the drag record of the pose in holder space).
 // Hands only (the grab callback of handIn is called from the fist only). The bodies of the four boards are those of gripStart.
 const tmpNp=new THREE.Vector3(),tmpNl=new THREE.Vector3(),tmpNs=new THREE.Vector3();
 const boardDist=m=>{const g=m.geometry;if(!g.boundingBox)g.computeBoundingBox();tmpNl.copy(tmpNp);m.worldToLocal(tmpNl);m.getWorldScale(tmpNs);return boxDist(tmpNl,g.boundingBox.min,g.boundingBox.max)*(tmpNs.x||1)}; // metres from the palm to the board's rectangle
 const nearGrabTarget=(c,nm)=>{
  const mine=holdOf(c);if(mine===c||!isHand(c.userData.source))return null; // controllers never; a hand whose palm anchor is not placed yet
  mine.getWorldPosition(tmpNp);
  const o=c.userData.nearC||=NEAR_KINDS.map(kind=>({kind,d:Infinity,ref:null}));
  for(let i=0;i<o.length;i++){o[i].d=Infinity;o[i].ref=null}
  if(ui.open&&!menuHeld&&menu.mesh.parent!==mine)o[0].d=boardDist(menu.mesh);
  if(help.mesh.visible&&!helpHeld&&help.mesh.parent!==mine)o[1].d=boardDist(help.mesh);
  if(hist.isOpen&&!histHeld&&hist.group.parent!==mine)o[2].d=boardDist(hist.board);
  if(huLine.panel.visible&&!huHeld&&huLine.panel.parent!==mine&&!huLine.isDragging())o[3].d=boardDist(huLine.panel);
  if(ev&&ev.mesh.visible&&!evHeld&&ev.mesh.parent!==mine)o[6].d=boardDist(ev.mesh); // the mission board (NEAR_KINDS[6])
  if(vrHalfExt&&section.on){
   for(const pl of planes){
    if(draggedBy(pl,c))continue;
    pl.obj.updateWorldMatrix(true,false);tmpNl.copy(tmpNp);pl.obj.worldToLocal(tmpNl);pl.obj.getWorldScale(tmpNs);const k=tmpNs.x||1;
    const d=Math.min(squareOutlineDist(tmpNl,pl.h),tmpNl.distanceTo(pl.handle.position))*k; // the thin frame line or the number tag
    if(d<o[4].d){o[4].d=d;o[4].ref=pl}
   }
  }
  if(vrHalfExt&&mesh?.parent){tmpNl.copy(tmpNp);mesh.worldToLocal(tmpNl);mesh.getWorldScale(tmpNs);o[5].d=centeredBoxDist(tmpNl,vrHalfExt)*(tmpNs.x||1)} // inside the box = 0
  if(pair?.on&&pair.mesh.parent){tmpNl.copy(tmpNp);pair.mesh.updateWorldMatrix(true,false);pair.mesh.worldToLocal(tmpNl);pair.mesh.getWorldScale(tmpNs);const d2=centeredBoxDist(tmpNl,pair.halfExt)*(tmpNs.x||1);if(!(d2>=o[5].d)){o[5].d=d2;o[5].ref='pair'}} // a pair: the nearer of the two boxes (the partner's own pose: it can be anywhere)
  return pickNearGrab(o,nm);
 };
 const startFistSection=(c,pl)=>{
  if(!pl||!vrHalfExt||!planes.includes(pl)||draggedBy(pl,c))return false;
  cancelSceneBenchOnPoseChange();
  if(!planes.includes(pl))return true; // the temporary plane was removed; consume this grab
  pl.undoPairGen=null;
  const hp=anchorInHolder(c),o=pl.obj,Qp0={x:o.quaternion.x,y:o.quaternion.y,z:o.quaternion.z,w:o.quaternion.w},c0={x:o.position.x,y:o.position.y,z:o.position.z};
  const hand=c.userData.source?.handedness||null;if(hand!==pl.hand){pl.hand=hand;drawHandle(pl,planes.indexOf(pl))}
  if(section.selected!==pl)section.selected=pl;
  const fl=sectionFollowStart({p0:hp.p,q0:hp.q,c0,Qp0});
  emit('section-drag');c.userData.drag={pl,rel:fl.rel,Qrel:fl.Qrel,volTouched:false,fist:true}; // the same drag record as a pinch's (glow, status, draggedBy, snap on release); fist: the palm anchor drives it
  pulse(c,HAPTIC.select.amp,HAPTIC.select.ms);menu.refresh();return true;
 };
 const updateFistDrag=c=>{
  const dg=c.userData.drag;if(!dg||!dg.fist||!vrHalfExt)return;
  const hp=anchorInHolder(c);
  if(twoHand||grabbing.has(c)){const o=dg.pl.obj,f=sectionFollowStart({p0:hp.p,q0:hp.q,c0:o.position,Qp0:o.quaternion});dg.rel=f.rel;dg.Qrel=f.Qrel;return} // this hand's volume grip / a two-hand scale: the section is not moved, the reference is taken again (as in updatePress)
  const r=sectionFollowStep({rel:dg.rel,Qrel:dg.Qrel,p:hp.p,q:hp.q});
  dg.pl.obj.position.set(r.c.x,r.c.y,r.c.z);dg.pl.obj.quaternion.set(r.Qp.x,r.Qp.y,r.Qp.z,r.Qp.w);
 };
 const gripStartNear=(c,t)=>{
  if(t.kind==='volume')grabKind.set(c,t.ref==='pair'?'pair':'main'); // a fist near a dataset of a pair takes THAT one (nearGrabTarget: ref 'pair' = the partner's box)
  switch(t.kind){
   case'menu':if(ui.open&&!menuHeld){holdOf(c).attach(menu.mesh);menuHeld=c;menuMoving=false;settings.menuMode=1;saveSettings(settings);pulse(c);menu.refresh();return}break;
   case'help':if(!helpHeld){holdOf(c).attach(help.mesh);helpHeld=c;helpMoving=false;settings.help=2;saveSettings(settings);pulse(c);menu.refresh();return}break;
   case'hist':if(!histHeld){holdOf(c).attach(hist.group);histHeld=c;pulse(c);return}break;
   case'hu':if(!huHeld){holdOf(c).attach(huLine.panel);huHeld=c;pulse(c);return}break;
   case'ev':if(!evHeld){holdOf(c).attach(ev.mesh);evHeld=c;pulse(c);return}break;
   case'section':if(startFistSection(c,t.ref))return;break;
   case'volume':grabbing.add(c);regrab();return;
  }
  gripStart(c); // the object went away meanwhile: the laser decides, as before
 };
 // ===== ring menus =====
 const itemOf=id=>WHEEL_ITEMS.find(i=>i.id===id),itemName=id=>id===VIEW_TOGGLE_ID?tr(vt.vrView?'vrToggleToAr':'vrToggleToVr'):id===SECTION_DELETE_ID?tr('vrSecDeleteRing'):id?(ja?itemOf(id).ja:itemOf(id).en):null;
 const ringIds=()=>ringIdsFor(settings.wheel,ar); // AR: the view toggle takes an empty slot of the saved layout, else a last slot (the saved layout itself is not changed)
 const toggleView=c=>{vt.toggle();applyView();partLogEv('xrView',vt.passthrough?'passthrough':'dome');if(c)pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);flashMsg(tr(vt.vrView?'vrToggleNowVr':'vrToggleNowAr'),3500);menu.refresh()};
 const nextSection=()=>{if(planes.length<2)return;const i=planes.indexOf(section.selected);section.selected=planes[(i+1)%planes.length];menu.refresh()};
 const canFlipPlane=pl=>!!pl&&pl.cut&&settings.cut===2; // the 向きを反転 button of the 断面 tab is shown under the same condition
 const togglePlaneCut=pl=>{if(!pl)return;cancelSceneBenchOnPoseChange();if(!planes.includes(pl))return;pl.cut=!pl.cut;if(pl.cut&&settings.cut===2)chooseSide(pl);menu.refresh()};
 const flipPlane=pl=>{if(canFlipPlane(pl)){cancelSceneBenchOnPoseChange();if(!planes.includes(pl))return;pl.side=-pl.side;pl.aFlash=performance.now()+ARROW_FLASH_MS}}; // the arrow shows for a moment after 「切り口反転」 (the laser is on the menu then, so the plane is not lit)
 const wheelAvail=id=>{
  switch(id){
   case'undo':return undo.size>0||!!secUndo.peek(performance.now()); // also while a deleted section can be restored
   case SECTION_DELETE_ID:return!!(section.on&&section.selected&&planes.includes(section.selected));
   case'section-add':return planes.length<MAX_PLANES&&sliceReady();
   case'section-toggle':return sliceReady()||section.on;
   case'point-delete':return!!vpSel;
   case'section-next':return planes.length>=2;
   case'snap-axial':case'snap-coronal':case'snap-sagittal':case'section-clip':return!!section.selected;
   case'section-flip':return canFlipPlane(section.selected);
   default:return true;
  }
 };
 const wheelOn=id=>id==='mode-section'?vrPointMode==='section':id==='mode-surface'?vrPointMode==='surface':id==='section-toggle'?section.on:id===VIEW_TOGGLE_ID?vt.vrView:false;
 let wheelKey='';
 const wheelKeyNow=()=>ringIds().map(id=>id?id+(wheelAvail(id)?1:0)+(wheelOn(id)?1:0):'-').join(',');
 const refreshWheel=()=>{const ids=ringIds();wheel.setItems(ids.map(itemName),ids.map(id=>!!id&&wheelAvail(id)),ids.map(id=>!!id&&wheelOn(id)));wheelKey=wheelKeyNow()};
 const lockStick=c=>{c.userData.stickLock=true}; // the thumbstick does not scroll the section until it is back at the centre
 const closeWheel=()=>{if(!wheelOwner)return;lockStick(wheelOwner);wheelOwner=null;wheel.mesh.visible=false};
 const closePointWheel=()=>{if(!pw)return;lockStick(pw.c);pw=null;pointWheel.mesh.visible=false};
 // the quick ring is placed ONCE where it is opened and stays there (world-fixed, facing the head at that moment): WHEEL_FRONT_M in front of the hand
 // along its laser, so the same hand can point at any sector (about 16 degrees to the ring's edge) and pull the trigger; it no longer follows the hand
 const WHEEL_FRONT_M=0.20; // 0.28 -> 0.20 (-29%); // distance in front of the hand (m) where the quick ring is fixed when it opens
 const openWheel=c=>{closeWheel();closePointWheel();wheelOwner=c;c.userData.stick.reset();c.userData.laserHl=null;refreshWheel();wheel.setHighlight(null);
  readHead();setRay(c);tmpRc.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction,WHEEL_FRONT_M);wheel.placeAt(tmpRc,head);wheel.mesh.visible=true};
 // the point ring has 「色」; choosing it turns the ring into a palette ring (自動 + the 8 palette colours; the current one is dotted)
 const CTX=ja?{color:'色',auto:'自動',done:'色を変えました',doneAuto:'色を自動に戻しました'}:{color:'Colour',auto:'Auto',done:'Colour changed',doneAuto:'Colour set to auto'};
 const COLOR_IDS=['auto',...POINT_PALETTE.map(p=>p.hex)];
 // stage 3: a region ring's items are its own (pw.items: 色 / 表示, or the four of a region + child); the point ring's ids are as before
 const pwIds=()=>pw?.kind==='region'?pw.items.map(i=>i.id):pw?.mode==='color'?COLOR_IDS:VR_POINT_COMMENT?['move','delete','comment','color','distance']:['move','delete','color','distance'];
 const openColorRing=()=>{
  const c0=ptFind(pw?.id);if(!c0)return;
  pw.mode='color';pw.c.userData.stick.reset();
  const cur=normalizeColor(c0.color);
  pointWheel.setItems(COLOR_IDS.map(k=>k==='auto'?{color:'#26313b',text:CTX.auto,name:CTX.auto}:{color:k,name:ja?POINT_PALETTE.find(p=>p.hex===k).ja:POINT_PALETTE.find(p=>p.hex===k).en}),COLOR_IDS.map(()=>true),COLOR_IDS.map(k=>k==='auto'?!cur:k===cur));
  pointWheel.setHighlight(null);
 };
 // set the colour (a hex, or null = auto); one undo step per change
 const changePointColor=(id,hex)=>{
  const c0=ptFind(id);if(!c0)return false;
  const from=normalizeColor(c0.color)||null;if(from===hex)return true;
  if(!routed.updateCommentColor(id,hex))return false;
  undo.push({type:'color',id,from,to:hex});vpSel=id;flashMsg(hex?CTX.done:CTX.doneAuto,2500);return true;
 };
 const openPointWheel=(c,id)=>{
  closeWheel();closePointWheel();pw={c,kind:'point',id,mode:'main'};pointWheel.setCentre('');c.userData.stick.reset();c.userData.laserHl=null;
  // fixed at the point where it was opened (a little toward the head, scaled by the distance then); it does not follow the head or the point afterwards
  {const pt=[...vpMarkers.centres(),...(pair?.markers?.centres()||[])].find(x=>x.id===id);if(pt){readHead();const dist=Math.max(0.05,head.distanceTo(pt.world));tmpRd.subVectors(head,pt.world).normalize();tmpRc.copy(pt.world).addScaledVector(tmpRd,0.02);
   pointWheel.mesh.scale.setScalar(Math.min(2,Math.max(0.6,dist/0.5)));pointWheel.placeAt(tmpRc,head)}}
  const lab={move:L.ptMove,delete:L.ptDelete,comment:L.ptComment,color:CTX.color,distance:L.ptDist},ids=pwIds();
  pointWheel.setItems(ids.map(k=>lab[k]),ids.map(()=>true),[]);pointWheel.setHighlight(null);pointWheel.mesh.visible=true;
 };
  // stage 3: the ring of the region and / or the child segment under the laser (tg = ringTargetOf(...), hit = the laser's volume hit). It is made like the point ring (the same board, the same laser / stick
 // selection, closed the same ways) and placed once where the laser met the volume (a little toward the head, scaled by the distance), fixed there. ONE target: 色 (left) / 表示 (right); a region AND a child (they overlap): 領域の色 / 領域の表示 / 子の色 / 子の表示.
 const ringText=()=>({color:tr('regionColorToggle'),shape:tr('regionShapeToggle'),regionColor:tr('ringRegionColor'),regionShape:tr('ringRegionShape'),childColor:tr('ringChildColor'),childShape:tr('ringChildShape'),detach:PART_TEXT[ja?'ja':'en'].ringDetach,regionDetach:PART_TEXT[ja?'ja':'en'].ringRegionDetach,childDetach:PART_TEXT[ja?'ja':'en'].ringChildDetach,back:PART_TEXT[ja?'ja':'en'].ringBack,section:tr('ringSectionAdd')}); // an earlier change: 切り出す / 戻す; selective section: 「この領域の断面を追加」 (a child's ring)
 const regionRingTargets=tg=>{const e=tg.regionId?regionList[tg.regionId-1]:null,reg=e?regionById(e.rid):null,child=tg.childKey?childByKey(tg.childKey):null;return reg||child?{reg:reg||null,child:child||null}:null};
 const regionRingItemsNow=(reg,child)=>regionRingItems(ringState(reg,child,{reg:reg?regionColorSeen(reg.id):undefined,child:child?childColorSeen(child.key):undefined}),ringText(),!pair?.on,planes.length<MAX_PLANES&&!dedFull(child?{kind:'child',key:child.key}:null)); // an earlier change: 切り出す is dark while a pair is shown; selective section: 「この領域の断面を追加」 is dark at the most sections
 const openRegionRing=(c,tg,hit)=>{
  const t=regionRingTargets(tg);if(!t)return false;
  const items=regionRingItemsNow(t.reg,t.child);if(!items.length)return false;
  closeWheel();closePointWheel();
  pw={c,kind:'region',id:null,rid:t.reg?t.reg.id:0,childKey:t.child?t.child.key:'',mode:'main',items,name:regionRingName(t.reg?regionChipTitle(t.reg,tr):'',t.child?segmentById(t.child.key)?.name||'':''),at:hit?.local&&mesh?.parent?mesh.localToWorld(new THREE.Vector3().copy(hit.local)):null}; // at: where the laser met the volume (world), the point a section added from the ring goes through
  c.userData.stick.reset();c.userData.laserHl=null;
  if(hit?.local&&mesh?.parent){mesh.localToWorld(tmpRc.copy(hit.local));readHead();const dist=Math.max(0.05,head.distanceTo(tmpRc));tmpRd.subVectors(head,tmpRc).normalize();tmpRc.addScaledVector(tmpRd,0.02);
   pointWheel.mesh.scale.setScalar(Math.min(2,Math.max(0.6,dist/0.5)));pointWheel.placeAt(tmpRc,head)}
  pointWheel.setItems(items.map(i=>i.label),items.map(i=>i.enabled!==false),items.map(i=>i.on),items.length===3||items.length===4||items.length===6);pointWheel.setCentre(pw.name);pointWheel.setHighlight(null);pointWheel.mesh.visible=true;
  return true;
 };
 // an earlier change: the ring of a part that is out (a long press on it): 戻す is its one item; pw.partUid = the part. Placed where the laser met the part (ph.distance along the ray).
 const openPartRing=(c,ph)=>{
  const items=partRingItems(ringText());closeWheel();closePointWheel();
  pw={c,kind:'region',id:null,rid:0,childKey:'',partUid:ph.part.uid,mode:'main',items,name:''};
  c.userData.stick.reset();c.userData.laserHl=null;
  setRay(c);tmpRc.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction,ph.distance);readHead();const dist=Math.max(0.05,head.distanceTo(tmpRc));tmpRd.subVectors(head,tmpRc).normalize();tmpRc.addScaledVector(tmpRd,0.02);
  pointWheel.mesh.scale.setScalar(Math.min(2,Math.max(0.6,dist/0.5)));pointWheel.placeAt(tmpRc,head);
  pointWheel.setItems(items.map(i=>i.label),items.map(()=>true),items.map(i=>i.on),false);pointWheel.setCentre('');pointWheel.setHighlight(null);pointWheel.mesh.visible=true;
  return true;
 };
 // selective section: the ring of a PARENT preset (a long press on tissue with neither a result nor a child segment there): ONE item, 「この領域の断面を追加」 = a section of that preset through the
 // long-pressed point, facing the head (as the child's item). Not on the partner's tissue nor on a plane (as ringTargetOf); pw.presetKey = the preset
 const openPresetRing=(c,hit)=>{
  if(!hit||hit.pair||hit.plane||!hit.key||gpuSegmentOrder().indexOf(hit.key)<0)return false;
  const items=[{id:'psection',label:tr('ringSectionAdd'),on:false,enabled:!dedFull({kind:'preset',key:hit.key})}];closeWheel();closePointWheel();
  pw={c,kind:'region',id:null,rid:0,childKey:'',presetKey:hit.key,mode:'main',items,name:tr(hit.key),at:hit.local&&mesh?.parent?mesh.localToWorld(new THREE.Vector3().copy(hit.local)):null};
  c.userData.stick.reset();c.userData.laserHl=null;
  if(hit.local&&mesh?.parent){mesh.localToWorld(tmpRc.copy(hit.local));readHead();const dist=Math.max(0.05,head.distanceTo(tmpRc));tmpRd.subVectors(head,tmpRc).normalize();tmpRc.addScaledVector(tmpRd,0.02);
   pointWheel.mesh.scale.setScalar(Math.min(2,Math.max(0.6,dist/0.5)));pointWheel.placeAt(tmpRc,head)}
  pointWheel.setItems(items.map(i=>i.label),items.map(i=>i.enabled!==false),items.map(i=>i.on),false);pointWheel.setCentre(pw.name);pointWheel.setHighlight(null);pointWheel.mesh.visible=true;
  return true;
 };
 const confirmRegionRing=(k,c)=>{
  const it=pw?.items?.[k];if(!it)return false;
  const reg=pw.rid?regionById(pw.rid):null,child=pw.childKey?childByKey(pw.childKey):null;
  if(it.id==='psection'){const pk=pw.presetKey||'',at=pw.at||null;closePointWheel();pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);if(it.enabled!==false&&pk&&!dedFull({kind:'preset',key:pk}))addPlane(null,true,{target:{kind:'preset',key:pk},at});menu.refresh();return true} // selective section: the parent preset's ring
  const at=pw.at||null;const partUid=pw.partUid;closePointWheel();pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);
  applyRingItem(it.id,{reg,child},{setRegionVisible,setRegionHidden,setChildLook,pressRegionColor,pressChildColor,detachRegion:g=>{partDetachRing(g,null);return true},detachChild:key=>{partDetachRing(null,childByKey(key));return true},partBack:()=>partBackPress(partUid),addChildSection:key=>!dedFull({kind:'child',key})&&!!addPlane(null,true,{target:{kind:'child',key},at})}); // selective section: 「この領域の断面を追加」 = a section of that child through the long-pressed point, facing the head. an earlier change: 切り出す = the target the ring was opened on, taken out as it is; 戻す (the part's ring)
  menu.refresh();return true;
 };
 const editComment=id=>{
  if(!VR_POINT_COMMENT)return;const c0=getComments().find(x=>x.id===id);if(!c0)return;
  const inp=document.createElement('input');inp.type='text';inp.value=c0.text;Object.assign(inp.style,{position:'fixed',left:'-9999px',top:'0'});document.body.appendChild(inp);
  inp.addEventListener('change',()=>{updateCommentText(id,inp.value)});inp.addEventListener('blur',()=>inp.remove());inp.focus();
 };
 const wheelDo=(id,c)=>{
  switch(id){
   case'mode-section':vrPointMode='section';break;
   case'mode-surface':vrPointMode='surface';break;
   case'undo':if(secUndo.peek(performance.now()))restoreSection(c);else undoLast();break; // a section deleted in the last FLING_UNDO_MS comes back first
   case SECTION_DELETE_ID:deleteSection(section.selected,{c});break; // the selected / last touched section
   case'section-toggle':setSection(!section.on);break;
   case'section-add':if(planes.length<MAX_PLANES)addPlane(c);break;
   case'point-delete':deletePoint(vpSel);break;
   case'section-next':nextSection();break;
   case'snap-axial':snapPlane(section.selected,0);break;
   case'snap-coronal':snapPlane(section.selected,1);break;
   case'snap-sagittal':snapPlane(section.selected,2);break;
   case'section-clip':togglePlaneCut(section.selected);break;
   case'section-flip':flipPlane(section.selected);break;
   case'home':emit('home');markFront();bringVolumeFront();placeMenuNow();placeHelpNow();if(hist.isOpen)placeHistNow();placeHuNow();break;
   case'screenshot':shotRequested=true;break;
   case'menu':setMenuOpen(!ui.open);break;
   case VIEW_TOGGLE_ID:toggleView(null);break; // confirmWheel already pulsed
  }
  menu.refresh();
 };
 const confirmWheel=(k,c)=>{const id=ringIds()[k];if(!id||!wheelAvail(id))return false;closeWheel();pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);wheelDo(id,c);return true};
 const confirmPoint=(k,c)=>{
  if(pw?.kind==='region')return confirmRegionRing(k,c); // stage 3: a region / child ring (same entry as the point ring's: the trigger on a lit item, the thumbstick)
  const key=pwIds()[k],id=pw?.id;if(!key||!id)return false;
  if(pw.mode==='color'){closePointWheel();pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);changePointColor(id,key==='auto'?null:key);return true}
  if(key==='color'){pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);openColorRing();return true} // the ring stays open, now showing the palette
  closePointWheel();pulse(c,HAPTIC.ringConfirm.amp,HAPTIC.ringConfirm.ms);
  if(key==='move'){const c0=ptFind(id);if(c0){c.userData.moving={id,from:{...c0.position}};flashMsg(L.ptMoveHint,4000)}}
  else if(key==='delete')deletePoint(id);
  else if(key==='comment')editComment(id);
  else if(key==='distance'){ // this point is the START; the next point picked is the END (the same flow as the PC / iPad)
   if((storeOf(id)?storeOf(id).startMeasure(id):startMeasure(id))){measureHintHand={c,id};pulse(c,HAPTIC.measureStart.amp,HAPTIC.measureStart.ms);flashMsg(L.ptDistStart+(ptIndex(id)+1)+' · '+measureHint(),5000)}
  }
  return true;
 };
 // the trigger tap while a distance is being made. id: the point under the laser (null = none)
 const endMeasureTap=(c,id)=>{
  if(!id){msCancel();flashMsg(L.ptDistCancel,2000);return}
  const st=msStart();if(isPairId(st)!==isPairId(id)){pulse(c,0.15,30);flashMsg(L.ptDistOtherPair,3000);return} // a distance is between two points of ONE volume
  const r=storeOf(id)?storeOf(id).pickMeasureEnd(id):pickMeasureEnd(id);
  if(r.kind==='created'){undo.push({type:'measure-add',id:r.m.id});emit('measure-done');pulse(c,HAPTIC.measureEnd.amp,HAPTIC.measureEnd.ms);flashMsg(L.ptDistDone,3500)}
  else if(r.kind==='existed'){pulse(c,HAPTIC.measureEnd.amp,HAPTIC.measureEnd.ms);flashMsg(L.ptDistExists,3000)}
  else if(r.kind==='same')flashMsg(L.ptDistSame,2500); // no vibration: nothing was confirmed (still armed)
  else if(r.kind==='refused')flashMsg(L.ptDistRefused,3000);
  else if(r.kind==='other-series')flashMsg(L.ptDistOther,3000);
 };
 // a tap while moving a point: put it at the place under the laser at the press
 const placeMoved=(c,placement)=>{
  const mv=c.userData.moving;if(!mv||!placement?.voxel||!!placement.pair!==isPairId(mv.id))return; // a point is moved within its own volume
  const f=mv.from,v=placement.voxel;if(f&&f.i===v.i&&f.j===v.j&&f.k===v.k){c.userData.moving=null;return} // the same place: nothing to undo, no pulse
  const r=routed.updateCommentPosition(mv.id,placement.voxel);c.userData.moving=null;if(!r)return;
  undo.push({type:'move',id:mv.id,from:mv.from,to:{...placement.voxel}});vpSel=mv.id;pulse(c,HAPTIC.moveDrop.amp,HAPTIC.moveDrop.ms);flashMsg(L.ptMoved,3000);
 };
 // A/X: short = (cancel a move) / close the point ring / close the quick ring / open the quick ring; long = open / close the menu
 const onAxShort=c=>{
  if(c.userData.moving){c.userData.moving=null;menu.refresh();return}
  if(!pw&&!wheelOwner&&msStart()){msCancel();flashMsg(L.ptDistCancel,2000);return} // A/X cancels a distance in the making
  if(pw?.c===c){closePointWheel();return}
  if(wheelOwner===c){closeWheel();return}
  openWheel(c);
 };
 const onAxLong=c=>{
  if(wheelOwner===c)closeWheel();if(pw?.c===c)closePointWheel();
  if(!ui.open){setMenuOpen(true);pulseTwice(c)}else{setMenuOpen(false);pulse(c,HAPTIC.menuClose.amp,HAPTIC.menuClose.ms)}
 };
 // the wrist menu of a tracked left hand (vr-hand-view.js), pressed with the other hand's ray + pinch: the same calls as A/X short / long,
 // B/Y short / long and the ring's 取り消し; c = the pressing hand (the quick ring opens in front of it, a new section too)
 const wristDo=(id,c)=>{
  pulse(c,HAPTIC.select.amp,HAPTIC.select.ms);
  switch(id){
   case'ring':onAxShort(c);break;
   case'menu':onAxLong(c);break;
   case'section':setSection(!section.on);break;
   case'add':if(planes.length>=MAX_PLANES){pulse(c,0.15,30);flashMsg(L.maxPlanes,2000)}else{addPlane(c);pulse(c,0.6,50)}break;
   case'undo':wheelDo('undo',c);break;
   case'secDown':case'secUp':if(section.on&&section.selected)c.userData.wristScroll={id,sign:wristScrollSign(id),t0:performance.now()};else pulse(c,0.15,30);break; // held: the loop below adds it to the thumbstick scroll
  }
  menu.refresh();
 };
 const tmpRc=new THREE.Vector3(),tmpRd=new THREE.Vector3();
 // every frame: the open ring follows its place (the hand / the point), the thumbstick lights and confirms an item
  const laserLit=(c,h)=>h&&h.slot!==null&&h.slot!==undefined?h.slot:null; // the sector under the laser of the hand that holds the ring (null: none / the blank disc)
 const updateRings=(c,now,bd)=>{
  const bt=c.userData.source?.gamepad,ax=bt?.axes?.[2]||0,ay=bt?.axes?.[3]||0;
  if(c.userData.stickLock&&Math.hypot(ax,ay)<0.15)c.userData.stickLock=false;
  const isW=wheelOwner===c,isP=pw?.c===c;c.userData.ringHl=null;
  if(isW){
   const k=wheelKeyNow();if(k!==wheelKey)refreshWheel();
   const r=c.userData.stick.update(ax,ay,ringIds().map(id=>!!id&&wheelAvail(id)));
   const lh=laserLit(c,bd?.wheel),hlk=r.highlight!==null?r.highlight:lh; // the stick wins while it is tilted, else the sector under this hand's laser
   wheel.setHighlight(hlk);c.userData.ringHl=hlk;
   if(r.changed||lh!==c.userData.laserHl&&lh!==null)pulse(c,HAPTIC.ringHighlight.amp,HAPTIC.ringHighlight.ms);c.userData.laserHl=lh;
   if(r.confirm!==null)confirmWheel(r.confirm,c);
  }else if(isP){
   if(pw.presetKey){if(gpuSegmentOrder().indexOf(pw.presetKey)<0){closePointWheel();return}}else if(pw.kind==='region'){if(pw.partUid!=null?!parts.some(q=>q.uid===pw.partUid):!(pw.rid?regionById(pw.rid):childByKey(pw.childKey))){closePointWheel();return}} // stage 3: the ring's target is gone (a data switch, a deleted region / child)
   else{const pt=vpMarkers.centres().find(x=>x.id===pw.id);if(!pt){closePointWheel();return}}
   const r=c.userData.stick.update(ax,ay,pw.kind==='region'?pw.items.map(i=>i.enabled!==false):pwIds().map(()=>true),pw.kind==='region'&&(pw.items.length===3||pw.items.length===4||pw.items.length===6)); // an earlier change: the stick follows the drawn 3- / 6-item layouts; selective section: the child ring with 断面 (4 items) is drawn 2 x 2 (setItems quad), the stick follows it; 7 items = the even layout, both
   const lh=laserLit(c,bd?.pwheel),hlk=r.highlight!==null?r.highlight:lh;
   pointWheel.setHighlight(hlk);c.userData.ringHl=hlk;
   if(r.changed||lh!==c.userData.laserHl&&lh!==null)pulse(c,HAPTIC.ringHighlight.amp,HAPTIC.ringHighlight.ms);c.userData.laserHl=lh;
   if(r.confirm!==null)confirmPoint(r.confirm,c);
  }
 };
 const xrTiming=createXrTiming(session,partLogEv,{deviceRate:true});
 const rates=xrTiming.rates;
 const rateProbe=rate90to72?createRate90to72(session,partLogEv,{owned:()=>running?.session===session&&renderer.xr.getSession()===session,fixed:()=>!!VRES[settings.vres],ar}):null;
 let shownRatePhase=rateProbe?.phase;
 const targetRate=()=>session.frameRate||(rates.length?rates[Math.min(settings.rate,rates.length-1)]:72);
 // flicker safety: the render scale / path, the offscreen foveation and the volume variant may not alternate more than a few times a second (vr-flicker-guard.js)
 const scaleGuard=createScaleGuard(),fovGuard=createFoveaGuard(),variantGuard=createFlapGuard({fallback:variantFallback});let guardFreezes=0;
 const aq=createAutoQuality({min:autoFloor(settings.autoMin),baseStep:settings.quality|0});let autoFrames=0,autoAt=performance.now();const stepFor=k=>baseStep*stepChoiceScale(stepSel)*(STEP[k]??1); // stepSize uniform = base step (0.85 voxel x the menu's step choice, session only) x the quality rung; a uniform, so no recompile // starts at 100 % (72 fps there at the default size) and only drops when the frames say so
 let frames=0,fpsAt=performance.now(),fps=0,compSkips=0; // compSkips: the composites left out (the partner's / a part's: it could not change a pixel) since the last row of the part log
 // benchmark — 12 phases (3 sizes × shown segments / bone only × 100 % / 50 %), 0.8 s settle + 2 s count each;
 // the state is restored afterwards and the result goes to the 画質 tab, the console, localStorage (vrl-vr-bench) and a
 // panel on the page after the session
 const bench={active:false,phases:[],i:-1,at:0,measureAt:0,frames:0,results:[],saved:null,noSection:false,tempPlane:null,plane:null,planeBase:null,t0:0};
 const benchDatasetLabel=()=>{const id=globalThis.__vrlOpenSample;return id?(practiceSeriesName(id,language)||id):(ja?'持ち込みデータ':'Imported data')};
 const benchReceipt=()=>{
  const pt=pair?.on?pair:null;
  const partner=pt?{dataset:pt.benchName,displayM:holder.scale.x*pt.longUnits}:null;
  return {dataset:benchDatasetLabel(),partner,build:previewLogBuild,targetHz:targetRate(),displayM:holder.scale.x*NORM_LONG,epoch:zoomEpoch};
 };
 const benchTitle=(label,r)=>label+r.build+' · '+r.dataset+' ('+zoomCapLabel(r.displayM)+')'+(r.partner?' + '+r.partner.dataset+' ('+zoomCapLabel(r.partner.displayM)+')':'')+' · '+r.targetHz+' Hz';
 const shownLabel=modes=>SEGMENT_PRESET_ORDER.filter(k=>segAvail(segmentState[k])&&(modes[k]|0)!==2).map(k=>tr(k)).join('+')||'-';
 // analysis cost bench — four phases at the current size, resolution and view (0.8 s settle + 2 s count each):
 // as is / no result colours / no laser march and labels / neither; with labels on, both hands' rays are replaced by a
 // ray from the head to the volume centre so a label is drawn and placed every frame as when pointing at the volume
 const anBench={active:false,i:-1,at:0,measureAt:0,frames:0,results:[],phases:[{noRegion:false,noLabels:false},{noRegion:true,noLabels:false},{noRegion:false,noLabels:true},{noRegion:true,noLabels:true}]};
 const startAnBench=()=>{if(anBench.active||bench.active||dedicatedBench||selfCheck.active||ui.swapBusy||pairLoading||!mesh)return;anBench.results=[];anBench.i=-1;anBench.receipt=benchReceipt();anBench.active=true;anBenchNext()};
 const anBenchNext=()=>{anBench.i++;if(anBench.i>=anBench.phases.length){anBenchFinish();return}Object.assign(diagAn,anBench.phases[anBench.i]);anBench.at=performance.now();anBench.measureAt=0;anBench.frames=0;ui.benchLine=L.benchRun+(anBench.i+1)+' / '+anBench.phases.length;menu.refresh()};
 const anBenchTick=()=>{
  if(!anBench.active)return;if(anBench.receipt.epoch!==zoomEpoch||Math.abs(anBench.receipt.displayM-holder.scale.x*NORM_LONG)>1e-6){anBench.active=false;diagAn.noRegion=false;diagAn.noLabels=false;ui.benchLine='';return}const now=performance.now();
  if(!diagAn.noLabels){readHead();holder.getWorldPosition(tmpLb);raycaster.ray.origin.copy(head);raycaster.ray.direction.subVectors(tmpLb,head).normalize();
   for(const c of controllers){const hit=volumeHitRay();if(hit){const lb=hoverLabelOf(c);drawLabel(lb,hit,true);lb.anchor.copy(hit.local);placeLabel(lb)}}}
  if(!anBench.measureAt){if(now-anBench.at>=800){anBench.measureAt=now;anBench.frames=0}return}
  anBench.frames++;if(now-anBench.measureAt>=2000){anBench.results.push(anBench.frames*1000/(now-anBench.measureAt));anBenchNext()}
 };
 const anBenchFinish=()=>{
  anBench.active=false;diagAn.noRegion=false;diagAn.noLabels=false;const f=i=>anBench.results[i]!=null?Math.round(anBench.results[i]):'-';
  const line=(ja?'解析の重さ: そのまま ':'analysis cost: as is ')+f(0)+(ja?' / 結果の色なし ':' / no result colours ')+f(1)+(ja?' / 札・レーザー判定なし ':' / no labels or laser march ')+f(2)+(ja?' / 両方なし ':' / neither ')+f(3)+' fps · '+(ja?'結果 ':'results ')+regionList.length+(material?.defines?.VRL_REGIONS!==undefined?' (VRL_REGIONS)':'')+' · '+(ja?'札 ':'pins ')+pins.size+' · '+(holder.scale.x*3.3*100).toFixed(1)+' cm · '+(VRES[settings.vres]?Math.round(VRES[settings.vres]*100)+'%':L.auto);
  const headLine=benchTitle(ja?'XR 解析ベンチ ':'XR analysis benchmark ',anBench.receipt);
  lastBench={head:headLine,lines:[line],receipt:anBench.receipt,when:Date.now()};try{localStorage.setItem('vrl-vr-bench',JSON.stringify(lastBench))}catch{}
  console.log('[VR analysis bench]',headLine,line);ui.benchLine=headLine+' · '+line;menu.refresh();
 };
 // Dedicated-section timing is observational: never insert a plane or change
 // a target, visibility, CT shading, render scale or sample to obtain a number.
 let dedicatedBench=null;
 const BENCH_MIN_INTERVALS=45,BENCH_MIN_PHASE=20;
 const benchWindowKeys=['sliceTint','sliceSegOnly','sliceAir','sliceOpacity','diag','refine','useDist','distInCls','useCls','useSkip','segCutMask','segCutSkip','editMask','editMaskOnly'];
 const benchmarkTargets=targets=>targets.map((t,index)=>({index,kind:t.kind,key:t.kind==='preset'?t.key:null,visible:t.visible,cut:t.cut,side:t.side}));
 const stopWitness=b=>{if(b.witnessTask!=null){clearTimeout(b.witnessTask);b.witnessTask=null}b.witnessRead?.cancel();b.witnessRead=null};
 const finishAfterGpu=b=>{
  if(dedicatedBench!==b)return;
  if(!timerExt||b.frameSet.size===b.gpu.length){stopDedicatedBench();return}
  // Retire pending async timer queries outside the measured window;
  // missing samples do not count toward a percentile or an improvement.
  if(b.finishTimer==null)b.finishTimer=setTimeout(()=>{if(dedicatedBench===b)stopDedicatedBench()},300);
 };
 const benchmarkProofMask=px=>{let m=0;for(let i=0;i<px.length;i+=4)if(px[i+3]===255)m|=px[i]|(px[i+1]<<8);return m};
 const observeSectionPixels=(b,stage,shape)=>{
  // A detached or competing volume can occlude the main body. The small
  // independent proof cannot certify composition in that case.
  if(!shape||b.witnessRead||!mesh?.parent||!rayMesh||pair?.on||parts.some(q=>q.on)||gl.isContextLost())return false;
  const cam=renderer.xr.getCamera().cameras[0],m=shape.rays[variantKey()];
  if(!cam||!m?.uniforms?.diag||!shape.compiled.has(variantKey()))return false;
  const r=createDetailsReadback(gl),restore=restoreAfterAuxDraw(),sceneProbe=new THREE.Scene();
  const obj=new THREE.Mesh(rayMesh.geometry,m);obj.matrixAutoUpdate=false;obj.matrixWorldAutoUpdate=false;obj.frustumCulled=rayMesh.frustumCulled;
  mesh.updateWorldMatrix(true,false);obj.matrixWorld.copy(mesh.matrixWorld);sceneProbe.add(obj);
  const diag=m.uniforms.diag.value;
  try{
   m.uniforms.diag.value=9;renderer.xr.enabled=false;renderer.setRenderTarget(probeTarget);
   renderer.setClearColor(0x000000,0);renderer.clear();renderer.render(sceneProbe,cam);
   if(!r.start())return false;
  }catch(e){r.cancel();console.warn('[VR] dedicated bench witness:',e);return false}
  finally{m.uniforms.diag.value=diag;restore()}
  b.witnessRead=r;const deadline=performance.now()+320;
  const poll=()=>{
   b.witnessTask=null;
   if(dedicatedBench!==b||gl.isContextLost()||performance.now()>deadline){
    stopWitness(b);
    if(dedicatedBench===b){b.witness[stage]=0;if(stage==='end')finishAfterGpu(b)}
    return;
   }
   try{
    const px=r.poll();
    if(!px){b.witnessTask=setTimeout(poll,16);return}
    b.witness[stage]=benchmarkProofMask(px);stopWitness(b);
   }catch(e){console.warn('[VR] dedicated bench readback:',e);stopWitness(b);b.witness[stage]=0}
   if(stage==='end')finishAfterGpu(b);
  };
  b.witnessTask=setTimeout(poll,16);return true;
 };
 const sameBenchSettings=(b,u)=>b.epoch===zoomEpoch&&b.data===settings.data&&b.vres===settings.vres&&
  b.shIdx===settings.quality&&b.ct===u.ctShade.value&&b.ctBright===u.ctShadeBright.value&&
  b.ctContrast===u.ctShadeContrast.value&&b.cap===u.capOn.value&&b.opacity===settings.sliceOpacity&&
  b.vw===vrWindow.w&&b.vc===vrWindow.c&&b.fov===settings.foveation&&b.cutMode===settings.cut;
 const stopDedicatedBench=(reason='')=>{
  const b=dedicatedBench;if(!b)return;dedicatedBench=null;stopWitness(b);if(b.finishTimer!=null)clearTimeout(b.finishTimer);
  const ms=n=>n.toFixed(1),pct=(a,q)=>a[Math.max(0,Math.ceil(a.length*q)-1)];
  const reduce=k=>{
   const a=b[k].intervals.sort((a,b)=>a-b),c=b[k].cpu.sort((a,b)=>a-b);
   return {frames:a.length,p50:a.length?pct(a,.50):null,p95:a.length?pct(a,.95):null,max:a.length?a.at(-1):null,
    cpuP95:c.length?pct(c,.95):null,late:b[k].late};
  };
  const steady=reduce('steady'),moving=reduce('moving'),transition=reduce('transition');
  const gt=b.gpu.sort((a,b)=>a-b),measured=steady.frames+moving.frames+transition.frames;
  const timingValid=!reason&&!b.missing&&!b.changed&&measured>=BENCH_MIN_INTERVALS;
  const gpuValid=timingValid&&gt.length===measured;
  const gpuP95=gpuValid?pct(gt,.95):null;
  const pixelsAtEndpoints=b.wantMask>0&&(b.witness.start&b.wantMask)===b.wantMask&&(b.witness.end&b.wantMask)===b.wantMask;
  // Endpoint proof and submitted frames do not prove continuously visible
  // pixels. Never label this record an automatic image/performance pass.
  const lines=[(ja?'専用断面 ':'targeted sections ')+b.count+' · '+(timingValid?(ja?'計測値（比較は画像の確認後）':'timing only; verify image before comparison'):(ja?'計測無効':'invalid timing'))+
   ' · '+(ja?'未成立 ':'missing ')+b.missing+' · '+(ja?'条件変化 ':'settings changed ')+b.changed+' · '+(ja?'取得間隔 ':'intervals ')+measured+(reason?' · '+reason:'')];
  lines.push(pixelsAtEndpoints?(ja?'開始・終了の断面画素を小画像で確認':'target pixels seen in start and end probes'):(ja?'断面画素の証拠不足':'insufficient target-pixel evidence'));
  if(timingValid){
   for(const [label,part] of [[ja?'静止':'steady',steady],[ja?'操作':'moving',moving]])if(part.frames>=BENCH_MIN_PHASE)lines.push(label+' p50/p95/max '+ms(part.p50)+'/'+ms(part.p95)+'/'+ms(part.max)+' ms · JS p95 '+ms(part.cpuP95)+' ms · '+part.late+'/'+part.frames+' >1.5×');
   if(transition.frames)lines.push((ja?'操作開始・終了での最長 ':'longest start/stop interval ')+ms(transition.max)+' ms · '+transition.late+'/'+transition.frames+' >1.5×');
   lines.push((ja?'GPU p95（描画）':'GPU draw p95')+' '+(gpuP95===null?'–':ms(gpuP95)+' ms')+' ('+gt.length+'/'+measured+')');
  }
  lastBench={head:benchTitle(ja?'XR 専用断面ベンチ ':'XR dedicated-section benchmark ',b.receipt),lines,when:Date.now(),
   receipt:b.receipt,dedicated:{schema:2,comparisonEligible:false,timingValid,gpuValid,witnessCoverage:'endpoints-only',pixelsAtEndpoints,
    lost:b.missing,waitingFrames:b.waiting,changed:b.changed,expectedMask:b.wantMask,pixelMasks:b.witness,targets:benchmarkTargets(b.targets),
    steady:timingValid&&steady.frames>=BENCH_MIN_PHASE?steady:null,moving:timingValid&&moving.frames>=BENCH_MIN_PHASE?moving:null,transition:timingValid?{frames:transition.frames,max:transition.max,late:transition.late}:null,
    gpuP95,gpuFrames:gt.length,measuredIntervals:measured,overallMaxMs:measured?Math.max(steady.max||0,moving.max||0,transition.max||0):null,config:b.actual||null}};
  try{localStorage.setItem('vrl-vr-bench',JSON.stringify(lastBench))}catch{}
  console.log('[VR dedicated bench]',lastBench);ui.benchLine=lines.join(' | ');menu.refresh();
 };
 const startDedicatedBench=()=>{
  const u=material.uniforms,targets=planes.map(pl=>({pl,kind:pl.target?.kind||null,key:pl.target?.key||null,own:pl.own,part:planePart(pl),visible:pl.obj.visible,cut:pl.cut,side:pl.side}));
  const count=targets.filter(x=>x.kind&&x.visible).length;
  if(!count)return false;
  // A paired/part-owned dedicated section cannot be validated by the body shader.
  if(targets.some(x=>x.kind&&x.visible&&(planeOwnerPair(x.pl)||x.part))){flashMsg(ja?'この計測は本体の専用断面が対象です。':'This timing verifies targeted sections on the primary volume only.');return true}
  const byPhase=()=>({intervals:[],cpu:[],late:0});
  dedicatedBench={receipt:benchReceipt(),epoch:zoomEpoch,data:settings.data,vres:settings.vres,shIdx:settings.quality,
   sourceRef:P,requestAt:performance.now(),waiting:0,ct:u.ctShade.value,ctBright:u.ctShadeBright.value,ctContrast:u.ctShadeContrast.value,cap:u.capOn.value,opacity:settings.sliceOpacity,vw:vrWindow.w,vc:vrWindow.c,fov:settings.foveation,cutMode:settings.cut,
   targets,count,wantMask:targets.reduce((m,t,i)=>m|(t.kind&&t.visible?1<<i:0),0),start:null,last:null,missing:0,changed:0,
   steady:byPhase(),moving:byPhase(),transition:byPhase(),frameSet:new Set(),gpuVol:null,gpu:[],actual:null,
   witness:{},witnessRead:null,witnessTask:null,settleUntil:0,finishRequested:false};
  ui.benchLine=ja?'表示中の専用断面を8秒計測します。画質は変更しません。':'Measuring the displayed targeted sections for 8 seconds, without changing quality.';
  menu.refresh();return true;
 };
 const sampleDedicatedBench=(xrTs,now,js0,hz,submitted,offscreen,fov,sectionSet,scrollMoving=false)=>{
  const b=dedicatedBench;if(!b)return;
  const u=material?.uniforms;
  if(!u||!section.on||ui.swapBusy||pairLoading||loadInfo?.cut||shotRequested||
     b.sourceRef!==P||!sameBenchSettings(b,u)||planes.length!==b.targets.length||
     !b.targets.every((x,i)=>x.pl===planes[i]&&(x.pl.target?.kind||null)===x.kind&&(x.pl.target?.key||null)===x.key&&x.pl.own===x.own&&planePart(x.pl)===x.part&&x.pl.obj.visible===x.visible&&x.pl.cut===x.cut&&x.pl.side===x.side)){
   stopDedicatedBench(ja?'比較条件が変わりました':'comparison state changed');return;
  }
  const mask=segCut.requestedMask;
  let count=0,maskSlots=0,flatSlots=0;for(let i=0;i<4;i++)if(u.segA.value[i].w>0.5){maskSlots|=1<<i;if(u.segC.value[i].w>0.5)flatSlots|=1<<i}
  const eff=sectionSet?.vars?.full?.uniforms||u,effKids=eff.childLut?.value?.image?.data;
  const slotKeys=gpuSegmentOrder();
  for(let i=0;i<b.targets.length;i++){
   const t=b.targets[i];if(!t.kind||!t.visible||!((mask>>i)&1))continue;
   const code=u.segPlane?.value[i];
   if(t.kind==='preset'){
    const slot=slotKeys.indexOf(t.key);if(slot>=0&&slot<4&&code===1+slot&&((maskSlots>>slot)&1))count++;
   }else if(t.kind==='child'){
    const child=childList[code-17];
    const owners=child&&(child.segMask|0)&maskSlots;
    const byte=1024+(code-16)*4+3;
    if(child&&child.key===t.key&&owners&&Number.isFinite(effKids?.[byte])&&(owners&~(Math.round(effKids[byte])&15))===owners)count++;
   }
  }
  const eligible=submitted&&count===b.count&&maskSlots!==0;
  const d=u.texDims.value,dim=d.x+'×'+d.y+'×'+d.z;
  const lutTag=holder=>{const q=holder?.value;return q?[q.id,q.version].join(':'):null;};
  const actual={grid:dim,childVisibility:lutTag(eff.childLut),regionVisibility:lutTag(eff.regionLut),visibleSlots:maskSlots,flatSlots,childHidden:u.childAnyHidden?.value??null,regionHidden:u.regionAnyHidden?.value??null,
   showMode:[...slotKeys].map(k=>segMode[k]|0).join(','),
   tissueRanges:u.segA.value.map(q=>[q.x,q.y]).join(';'),ctRanges:u.ctShadeRange?.value?.map(q=>[q.x,q.y]).join(';')??null,viewModes:benchWindowKeys.map(k=>u[k]?.value??null).join(','),
   sliceTint:u.sliceTint?.value??null,sliceSegOnly:u.sliceSegOnly?.value??null,sliceAir:u.sliceAir?.value??null,
   step:u.stepSize.value,renderScale:offscreen?rs.eff:1,peripheral:offscreen&&fov?rs.per:1,
   targetHz:hz,drawPath:offscreen?(fov?'foveated':'offscreen'):'direct',ct:b.ct,ctBright:b.ctBright,ctContrast:b.ctContrast,cap:b.cap,sliceOpacity:b.opacity,window:[b.vc,b.vw],parts:parts.length,partner:!!pair?.on};
  if(b.start===null){
   if(!eligible){
    b.waiting++;
    if(now-b.requestAt>3000)stopDedicatedBench(ja?'専用断面の準備が完了しませんでした':'targeted sections never became ready');
    return;
   }
   if(!('start' in b.witness)&&!b.witnessRead){
    // Readback and the wait for readiness aren't part of frame timing.
    b.settleUntil=now+480;
    if(!observeSectionPixels(b,'start',sectionSet))b.witness.start=0;
   }
   if(b.witnessRead||now<b.settleUntil)return;
   b.start=now;b.actual=actual;
  }
  if(b.finishRequested)return;
  if(Object.keys(actual).some(k=>k!=='window'&&actual[k]!==b.actual[k]))b.changed++;
  if(!eligible)b.missing++;
  const moving=scrollMoving||grabbing.size||controllers.some(c=>!!(c.userData.drag||c.userData.press?.dragPl))||parts.some(p=>p.held||p.anim);
  const group=b.last&&b.last.moving!==!!moving?b.transition:moving?b.moving:b.steady;
  if(eligible&&b.last?.eligible&&Number.isFinite(xrTs)&&xrTs>b.last.ts&&group.intervals.length<1536){
   const dt=xrTs-b.last.ts;group.intervals.push(dt);group.cpu.push(now-js0);b.frameSet.add(frameNo);if(dt>1500/hz)group.late++;
  }
  b.last={ts:xrTs,moving:!!moving,eligible};
  if(now-b.start>=8000){
   b.finishRequested=true;
   if(!eligible||!observeSectionPixels(b,'end',sectionSet)){b.witness.end=0;finishAfterGpu(b)}
  }
 };
 const dedicatedBenchGpu=(kind,ms,frame,low)=>{
  const b=dedicatedBench;if(!b||!b.frameSet.has(frame)||b.gpu.length>=1536)return;
  if(kind==='vol'){b.gpuVol={frame,ms};return}
  if(!low)b.gpu.push(ms);else if(b.gpuVol?.frame===frame)b.gpu.push(ms+b.gpuVol.ms);
  b.gpuVol=null;
  if(b.finishRequested&&'end' in b.witness&&!b.witnessRead&&b.gpu.length===b.frameSet.size)finishAfterGpu(b);
 };
 const startBench=()=>{
  if(dedicatedBench){stopDedicatedBench(ja?'中断':'cancelled');return}
  if(bench.active||anBench.active||selfCheck.active||ui.swapBusy||pairLoading||!mesh||!sliceReady())return;
  if(section.on&&planes.some(pl=>pl.target&&pl.obj.visible)&&startDedicatedBench())return;
  if(grabbing.size||holder.parent!==scene||partCutLive()||parts.some(q=>q.held||q.anim)){
   flashMsg(ja?'モデルを手放し、移動や切り出しが終わってから計測してください。':'Release the models and wait for movement or extraction to finish before starting the benchmark.');
   return;
  }
  endAllDrags(); // the bench moves the plane in the volume's space
  // every phase runs with a section plane sweeping through the
  // volume and the volume slowly turning; segment sets: as shown, bone + fat, bone only
  const canShow=k=>segAvail(segmentState[k]);
  const measured=zoomClamp(holder.scale.x)*NORM_LONG;bench.phases=[];for(const s of [measured])for(const g of ['cur','bonefat','bone'])for(const r of [1,3]){if(g==='bonefat'&&!(canShow('bone')&&canShow('fat')))continue;bench.phases.push({s,g,r,sec:1})}
  const shown=section.on,selected=section.selected,priorPlanes=planes.map(pl=>({pl,parent:pl.obj.parent,pos:pl.obj.position.clone(),quat:pl.obj.quaternion.clone(),scale:pl.obj.scale.clone(),visible:pl.obj.visible,own:pl.own,ownFlash:pl.ownFlash,part:planePart(pl),px:pl.px,py:pl.py,pz:pl.pz}));
  // Rotating in place avoids the Home action's reset of the companion's world pose.
  const pt=pair?.on?pair:null,priorPair=pt?{pt,pos:pt.apos.clone(),quat:pt.aquat.clone()}:null;
  bench.tempPlane=planes.length<MAX_PLANES?addPlane(null,planes.length===0,{diagnostic:true}):null;
  bench.plane=bench.tempPlane||planes.find(pl=>!pl.own&&!pl.part)||planes[0];if(!bench.plane)return;
  bench.planeBase=bench.plane.obj.position.clone();
  const inHolder=bench.plane.obj.parent===holder;
  bench.planePart=inHolder?planePart(bench.plane):null;
  bench.planePair=inHolder&&!bench.planePart&&pt&&bench.plane.own?pt:null;
  const anchor=bench.planePart||bench.planePair;
  if(anchor)bench.planeBase.applyMatrix4(tmpIm.copy(anchor.mesh.matrix).invert());
  bench.sweepUp=bench.sweepDown=0.5;
  if(bench.planePart){
   // Bound the sweep in the part's own box, including rotated/off-centre sections.
   const n=tmpB.set(1,0,0).applyQuaternion(bench.plane.obj.quaternion).applyQuaternion(tmpQa.copy(anchor.mesh.quaternion).invert());
   const h=anchor.box.h,c=anchor.c,b=bench.planeBase;
   const reach=0.96*(Math.abs(n.x)*h[0]+Math.abs(n.y)*h[1]+Math.abs(n.z)*h[2]);
   const d=(b.x-c.x)*n.x+(b.y-c.y)*n.y+(b.z-c.z)*n.z;
   const centre=Math.max(-reach,Math.min(reach,d));
   b.addScaledVector(n,centre-d);
   bench.sweepUp=Math.min(0.5,reach-centre);bench.sweepDown=Math.min(0.5,reach+centre);
  }
  bench.noSection=false;bench.t0=performance.now();
  bench.saved={receipt:benchReceipt(),scale:holder.scale.x,vres:settings.vres,segMode:{...segMode},pos:holder.position.clone(),quat:holder.quaternion.clone(),holderParent:holder.parent,shown,selected,priorPlanes,priorPair};
  section.on=true;planes.forEach(pl=>{pl.obj.visible=true});refreshHandles();
  bench.results=[];bench.i=-1;bench.active=true;nextBenchPhase();
 };
 const nextBenchPhase=()=>{
  bench.i++;if(bench.i>=bench.phases.length){finishBench();return}
  const ph=bench.phases[bench.i];
  holder.scale.setScalar(zoomClamp(ph.s/NORM_LONG));bench.noSection=!ph.sec;
  for(const key of SEGMENT_PRESET_ORDER){const sv=bench.saved.segMode[key]|0;segMode[key]=ph.g==='cur'?sv:(ph.g==='bone'?(key==='bone'?(sv===2?0:sv):2):((key==='bone'||key==='fat')?(sv===2?0:sv):2))}
  settings.vres=ph.r;applyQuality(false,false);
  bench.at=performance.now();bench.measureAt=0;bench.frames=0;
  ui.benchLine=L.benchRun+(bench.i+1)+' / '+bench.phases.length;menu.refresh();
 };
 const benchTurn=()=>{
  if(!bench.active)return false;
  const pb=bench.planePart,pr=bench.planePair;
  if(bench.saved.receipt.epoch!==zoomEpoch||bench.phases[bench.i].s>zoomLimit()+1e-9||
     Math.abs(bench.phases[bench.i].s-holder.scale.x*NORM_LONG)>1e-6||holder.parent!==bench.saved.holderParent||
     !planes.includes(bench.plane)||(pb&&planePart(bench.plane)!==pb)||(pr&&(!pr.on||pair!==pr))){
   finishBench(false);return false;
  }
  const tt=(performance.now()-bench.t0)/1000;
  holder.quaternion.copy(bench.saved.quat);holder.rotateY(0.5*tt);
  const wave=Math.sin(2*Math.PI*0.4*tt);bench.sweep=wave*(wave>=0?bench.sweepUp:bench.sweepDown);
  return true;
 };
 const benchPlacePlane=()=>{
  // The ordinary pose updates have just expressed the anchor in the newly rotated holder.
  const pl=bench.plane,anchor=bench.planePart||bench.planePair;
  tmpB.set(1,0,0).applyQuaternion(pl.obj.quaternion);
  const pos=pl.obj.position.copy(bench.planeBase);
  if(anchor)pos.applyMatrix4(anchor.mesh.matrix);
  pos.addScaledVector(tmpB,bench.sweep);
 };
 const benchTick=()=>{
  if(!bench.active)return;const now=performance.now();
  if(!bench.measureAt){if(now-bench.at>=800&&!comboT?.rb?.busy){bench.measureAt=now;bench.frames=0}return} // a phase that changed the shown segments is counted once their texture is rebuilt (it was synchronous)
  bench.frames++;
  if(now-bench.measureAt>=2000){const ph=bench.phases[bench.i];bench.results.push({...ph,fps:bench.frames*1000/(now-bench.measureAt)});nextBenchPhase()}
 };
 const finishBench=(report=true)=>{
  const sv=bench.saved;if(!bench.active||!sv)return;bench.saved=null;bench.active=false;bench.noSection=false;
  if(bench.tempPlane){if(planes.includes(bench.tempPlane))removePlane(bench.tempPlane);bench.tempPlane=null}bench.plane=null;bench.planePair=null;bench.planePart=null;
  Object.assign(segMode,sv.segMode);settings.vres=sv.vres;applyQuality();
  if(holder.parent===sv.holderParent){holder.position.copy(sv.pos);holder.quaternion.copy(sv.quat);holder.scale.setScalar(zoomClamp(sv.scale))}
  // Restore ownership before pose carry; never reattach an already removed part.
  for(const snap of sv.priorPlanes){
   const {pl,own,ownFlash,part,px,py,pz}=snap;if(!planes.includes(pl))continue;
   pl.own=own;pl.ownFlash=ownFlash;pl.part=part&&parts.includes(part)&&part.on&&part.mesh.parent?part:null;
   pl.px=px;pl.py=py;pl.pz=pz;
  }
  partPose();
  const savedPair=sv.priorPair;
  if(savedPair&&pair===savedPair.pt){
   pairHeld=null;pair.apos.copy(savedPair.pos);pair.aquat.copy(savedPair.quat);pairPose();
  }
  for(const snap of sv.priorPlanes){
   const {pl,parent,pos,quat,scale,visible}=snap;if(!planes.includes(pl))continue;
   if(pl.obj.parent===parent&&(!snap.part||pl.part===snap.part)){pl.obj.position.copy(pos);pl.obj.quaternion.copy(quat);pl.obj.scale.copy(scale)}
   pl.obj.visible=visible;
  }
  section.on=sv.shown;section.selected=planes.includes(sv.selected)?sv.selected:null;
  for(const pl of planes)if(!sv.priorPlanes.some(h=>h.pl===pl))pl.obj.visible=section.on;
  refreshHandles();menu.refresh();
  if(!report){bench.results.length=0;ui.benchLine='';return}
  const cur=shownLabel(sv.segMode),f=(s,g,r)=>{const x=bench.results.find(e=>e.s===s&&e.g===g&&e.r===r);return x?Math.round(x.fps):'-'};
  const lines=[];for(const sz of [...new Set(bench.phases.map(ph=>ph.s))])lines.push((sz*100).toFixed(1).replace('.0','')+' cm '+(ja?'断面を動かしながら: ':'moving section: ')+cur+' 100% '+f(sz,'cur',1)+' / 50% '+f(sz,'cur',3)+' · '+tr('bone')+'+'+tr('fat')+' 100% '+f(sz,'bonefat',1)+' / 50% '+f(sz,'bonefat',3)+' · '+tr('bone')+' 100% '+f(sz,'bone',1)+' / 50% '+f(sz,'bone',3)+' fps');
  const head=benchTitle(ja?'XR ベンチ ':'XR benchmark ',sv.receipt);
  lastBench={head,lines,receipt:sv.receipt,when:Date.now()};
  try{localStorage.setItem('vrl-vr-bench',JSON.stringify(lastBench))}catch{}
  console.log('[VR bench]',head,lines);
  ui.benchLine=head+' · '+lines.join(' | ');menu.refresh();
 };
 cancelSceneBenchOnPoseChange=()=>{if(bench.active)finishBench(false)};
 const stopSceneBench=()=>{
  if(bench.active)finishBench(false);
  if(anBench.active){anBench.active=false;anBench.results.length=0;diagAn.noRegion=false;diagAn.noLabels=false;anBench.receipt=null}
  ui.benchLine='';
 };
 const applyQuality=(viewOnly=false,persist=true)=>{
  if(material){aq.setFloor(autoFloor(settings.autoMin));aq.setBaseStep(settings.quality|0);material.uniforms.stepSize.value=stepFor(VRES[settings.vres]?settings.quality:aq.stepIdx);material.uniforms.diag.value=settings.diag|0;material.uniforms.refine.value=settings.refine|0;useData(settings.data|0,viewOnly)}
  renderer.xr.setFoveation?.(FOVEATION[settings.foveation]??1);
  partLogEv('xrQuality','dataReady='+Number(!!material)+' foveation='+settings.foveation);
  if(persist)saveSettings(settings);frames=0;fpsAt=performance.now();
 };
 // VR self-check (vr-self-check.js). Scenarios: 基準 / 回転 / 断面 / 再描画 / 拡大 2倍・4倍・最大・最大 90°静止・接近 (+ whatever other modules register); env = what they may touch
 const SC=selfCheckTexts(ja),selfCheck=createVrSelfCheck({ja,getTargetHz:targetRate,meta:{build:APP_BUILD},onChange:()=>menu.refresh(),storage:{setItem:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}},env:{holder,
  ready:()=>ui.swapBusy||pairLoading||!mesh||!material?(ja?'ボリュームがありません':'No volume'):bench.active||anBench.active||dedicatedBench?(ja?'ベンチ実行中です':'A benchmark is running'):'',
  begin:()=>{endAllDrags();const sv={pos:holder.position.clone(),quat:holder.quaternion.clone(),scale:holder.scale.x,sm:{...segMode}};bringVolumeFront();return()=>{holder.position.copy(sv.pos);holder.quaternion.copy(sv.quat);holder.scale.setScalar(zoomClamp(sv.scale));Object.assign(segMode,sv.sm)}},
  // magnified views (smooth at 1x, janky when magnified). mag = displayed size / real size, as the scale tag shows (1x = the start pose); the user's two-hand grip reaches up to 30 cm longest side.
  zoom:(()=>{let sv=null;const lm=()=>realLongMm(),s1=()=>startHolderScale(lm(),baseScale);return{
   info:()=>null, // the scripted zoom scenarios must not auto-enlarge a dataset
   begin:()=>{sv={pos:holder.position.clone(),scale:holder.scale.x}},
   set:()=>{}, // only explicit manual XR inputs increase display size // close-up: the longest side 0.75 x its length in front of the eyes (about 60 degrees of view)
   end:()=>{if(sv){holder.position.copy(sv.pos);holder.scale.setScalar(zoomClamp(sv.scale));sv=null}}}})(),
  info:()=>({autoPct:Math.round(aq.f*100),vres:VRES[settings.vres]||0,sections:planes.length, // effective scale, data-resolution cap, auto level, periphery, covered px (both eyes), screen px per voxel (centre / far corner)
   effPct:Math.round(rs.eff*100),capPct:Math.round(rs.cap*100),levelPct:Math.round(aq.level*100),periPct:Math.round(rs.eff*rs.per*100),coverPx:Math.round(rs.cover),ppv:Number.isFinite(rs.ppv)?Math.round(rs.ppv*100)/100:null,ppvFar:Number.isFinite(rs.ppvFar)?Math.round(rs.ppvFar*100)/100:null,mag:+(holder.scale.x/startHolderScale(realLongMm(),baseScale)).toFixed(2),
   // the data grid in use and the content box (% of the data box per axis; null = the full box)
   grid:material?[material.uniforms.texDims.value.x,material.uniforms.texDims.value.y,material.uniforms.texDims.value.z].join('×'):null,boxPct:material&&material.uniforms.boxH.value.x>0&&vrHalfExt?[0,1,2].map(a=>Math.round(material.uniforms.boxH.value.getComponent(a)/vrHalfExt[a]*100)):null,
   boxMs:cbStat.frames?cbStat.ms:null,boxFrames:cbStat.frames||null,boxSliceMs:cbStat.sliceMs}), // the last segment scan (ms summed over its frames) and the last slice update
  // ray probe for the self-check (vr-self-check.js probeAfter): taken on the next frame (measureSamples: a 48×48 diag-5 render read back synchronously), resolved one frame later
  probe:()=>new Promise(res=>{if(!mesh||!material||!rayMesh)return res(null);probeReq={res,stage:0,out:null}}),
  sectionSweep:(()=>{let tmp=null,pl=null,base=null,wasOn=false;return{
   begin:()=>{if(!material||!vrHalfExt)return null;sweepOn=true;wasOn=section.on;tmp=planes.length<MAX_PLANES?addPlane(null,planes.length===0):null;pl=tmp||planes[0];if(!pl){sweepOn=false;return null}base=pl.obj.position.clone();return{set:u=>{tmpB.set(1,0,0).applyQuaternion(pl.obj.quaternion);pl.obj.position.copy(base).addScaledVector(tmpB,u*0.8*vrHalfExt[0])}}},
   end:()=>{if(pl&&!tmp)pl.obj.position.copy(base);if(tmp)removePlane(tmp);if(!wasOn&&planes.length)setSection(false);tmp=pl=null;sweepOn=false}}})(),
  renderToggle:(()=>{let sv={};return{begin:()=>{sv={...segMode}},set:on=>{for(const k in sv)segMode[k]=sv[k]===2?2:on?1:sv[k]},end:()=>{Object.assign(segMode,sv)}}})()}});
 selfCheck.env.histogram={isOpen:()=>hist.isOpen,open:()=>setHistOpen(true),close:()=>setHistOpen(false),forceCompute:histForce,busy:()=>labelHist.busy}; // ヒストグラム scenario (vr-histogram-panel.js)
 // HU線 scenario (vr-hu-line.js): the synthetic laser (huSynth) stretches a line across the middle of the data (20 % -> 80 % of the columns and rows,
 // the middle slice), then releases it (full read timed by the scenario); cancel() puts the line, the panel and the armed state back (huLine.restoreState)
 selfCheck.env.huLine={
  beginDrag:()=>{if(!vrDims)return ja?'データなし':'no data';huSynth.placed=huPlaced;huSynth.snap=huLine.snapshot();huLine.setArmed(true,true);const{columns:C,rows:R,slices:S}=vrDims,k=Math.round((S-1)/2);
   huSynth.a.i=Math.round(0.2*(C-1));huSynth.a.j=Math.round(0.3*(R-1));huSynth.a.k=k;huSynth.b.i=Math.round(0.8*(C-1));huSynth.b.j=Math.round(0.7*(R-1));huSynth.b.k=k;
   huSynth.v.i=huSynth.a.i;huSynth.v.j=huSynth.a.j;huSynth.v.k=k;return huLine.start(huSynth.c)?'':(ja?'線を引けません':'cannot draw a line')},
  moveTo:u=>{const A=huSynth.a,B=huSynth.b;huSynth.v.i=Math.round(A.i+(B.i-A.i)*u);huSynth.v.j=Math.round(A.j+(B.j-A.j)*u)},
  release:()=>{huSynth.v.i=huSynth.b.i;huSynth.v.j=huSynth.b.j;huLine.end(huSynth.c)},
  reading:()=>huLine.isReading(),
  cancel:()=>{if(huSynth.snap){huLine.restoreState(huSynth.snap);huSynth.snap=null;if(!huSynth.placed)huPlaced=false}}}; // never placed before: the next real line places it afresh
 menu.onDraw(()=>{
  const w=[],X=40,btn=(x,y,wd,label,on,action,extra={})=>w.push({type:'button',x,y,w:wd,h:72,label,on,action,...extra});
  const label=(x,y,text,extra={})=>w.push({type:'label',x,y,text,...extra});
  const zoomButton=(x,y,width,height=72)=>{
   if(!zoomCanExtend())return;
   const cap=zoomCapLabel(zoomBound(true));
   btn(x,y,width,zoomExtended()?(ja?'通常上限に戻す':'Restore limit'):(ja?cap+'まで拡大…':'Allow '+cap+'…'),false,zoomExtended()?restoreZoomLimit:requestZoomOverride,{size:width<220?20:26,h:height});
  };
  const zoomStatus=()=>{const cap=zoomCapLabel(zoomLimit()),ext=zoomExtended();return (ja?(ext?'今回の上限 ':'通常上限 '):(ext?'This session: ':'Normal limit: '))+cap};
  if(zoomWarning&&(!zoomCanExtend()||zoomWarningEpoch!==zoomEpoch))zoomWarning=0;
  if(zoomWarning){
   label(X,120,ja?'拡大上限を広げますか？':'Allow a larger size?',{bold:true,size:39,color:'#fff'});
   label(X,218,ja?'大きく表示すると、ちらつき・ノイズが出たり、':'Larger sizes can cause flicker, visual noise',{size:31,color:'#ffd27a'});
   label(X,267,ja?'動作が重くなったりすることがあります。':'or slower movement.',{size:31,color:'#ffd27a'});
   label(X,343,ja?'許可しても現在のサイズは変わりません。':'Allowing this will not change the current size.',{size:28,color:'#cfe3f0'});
   btn(X,405,410,ja?'通常上限のまま':'Keep normal limit',false,()=>{zoomWarning=false},{size:29});
   btn(470,405,510,ja?'今回だけ'+zoomCapLabel(zoomBound(true))+'まで許可':'Allow up to '+zoomCapLabel(zoomBound(true))+' this time',false,acceptZoomOverride,{size:28,disabled:zoomWarning!==2,zoomConfirm:true});
   if(zoomWarning!==2)label(X,535,ja?'手を離すと許可を選べます。':'Release the controls to enable confirmation.',{size:26,color:'#cfe3f0'});
   btn(MENU_W-X-260,MENU_H-110,260,L.exit,true,requestNormalExit,{color:'#b33'});
   return w;
  }
  // choice row: name on the left, equal buttons on the right
  const CX=330,choice=(y,text,options,value,set)=>{label(X,y+36,text);const bw=Math.min(220,(MENU_W-X-CX-(options.length-1)*12)/options.length);options.forEach((o,i)=>btn(CX+i*(bw+12),y,bw,o.label,o.value===value,()=>{set(o.value)}))};
  // header
  label(X,52,L.title,{bold:true,size:36,color:'#fff'});
  btn(780,18,200,L.close,false,()=>setMenuOpen(false),{size:28});
  if(evMenu&&ui.tab!==10)btn(560,18,200,tr('evSimple'),false,()=>{ui.tab=10},{size:28}); // back to the かんたん menu
  // an earlier change: すべて元に戻す (every part taken out goes back) sits in the header, between the title and 「閉じる」, on EVERY page of both menus (no list row gives up its room); the way out of the body is the long-press ring (切り出す). Only when the data has
  // results or child segments (partMenuInfo); on the pages of 体験会モード's full menu the 「かんたん」 button is there instead.
  {const dm=partMenuInfo();if(dm&&!(evMenu&&ui.tab!==10)){btn(PART_BTN_X,18,PART_RESTORE_W,dm.text.restore,false,()=>partRestorePress(),{size:24,disabled:!dm.active||dm.busy});btn(PART_ALL_X,18,PART_ALL_W,dm.text.all,false,()=>partAllPress(),{size:24,disabled:!dm.canAll||dm.busy})}} // すべて切り出す: every result / child segment taken out at once (partDetachAll)
  // tabs
  // six tabs (解析 added) share the width
  if(ui.tab===11&&!(levelSwitchOn()||pairRowOn()))ui.tab=0; // the データ tab exists only for a practice dataset with a level (levelSwitchOn)
  if(ui.tab!==10){const TAB_IDS=[0,1,2,3,4,5,6,9,11],tabIx=L.tabs.map((_,i)=>i).filter(i=>TAB_IDS[i]!==11||levelSwitchOn()||pairRowOn()),tw=(MENU_W-2*X)/tabIx.length; // the 8th tab (HU線);: it is tab 9 (7 is the quick ring editor, 8 the self-check page: neither in the bar)
   tabIx.forEach((ti,i)=>{const t=L.tabs[ti],id=TAB_IDS[ti];btn(X+i*tw,110,tw-12,t+(ti===1&&section.on?' ●':'')+(id===9&&huLine.isArmed()?' ●':''),ui.tab===id,()=>{ui.tab=id},{size:tabIx.length>8?22:tabIx.length>7?24:28})})}
  const status=ui.flash&&performance.now()<ui.flashUntil?ui.flash:ui.status;
  label(X,ui.tab===10?SIMPLE_MENU.STATUS:228,status,{color:'#ffd27a'}); // the かんたん menu has no tab bar: its status line sits higher (SIMPLE_MENU)
  const y0=270;
  if(ui.tab===10){
   // 体験会 かんたん menu, the same for every level and dataset (layout and widget ids: event-mode.js simpleMenuLayout): 表示 / 非表示 per shown segment of the
   // loaded data, 断面, the mode switch (ポイントモード / 解析モード, only with analysis results), the analysis results (volumes), 正面に戻す / 元に戻す / すべての設定 / VR・AR 終了.
   // No advanced settings here.
   const act=SEGMENT_PRESET_ORDER.filter(k=>segAvail(segmentState[k])),keys=simpleMenuSegments(act),sn=spacingNote(),hasRes=labelTargets(regionList.length,childList.length)>0; // child segments count (their name labels)
   const goHome=()=>{emit('home');markFront();bringVolumeFront();placeMenuNow();placeHelpNow();if(hist.isOpen)placeHistNow();placeHuNow()};
   const acts={'pair:toggle':()=>{void pairToggle()},section:v=>setSection(v),'trigger:point':()=>{evLabels=false},'trigger:label':()=>{evLabels=true;emit('trigger-label')},undo:()=>{undoLast()},home:goHome,reset:pressReset,all:()=>{ui.tab=0},exit:requestNormalExit};
   for(const l of EVENT_LEVELS)acts['level:'+l.id]=()=>swapPress(l.sample); // the data / level switch (arm, then switch)
   // stage 3: a result row has two toggles. 色 = region.visible (the colour only: a uniform in VR),
   // 表示 = region.hidden (the shape; the look-up table's hide bits). Both are no-ops while the parent tissue is off (the buttons are disabled then, the same rule as the full menu's tree).
   const regionParentOn=r=>!r.segmentKeys?.length||r.segmentKeys.some(vrSegShown);
   regionList.forEach((r,i)=>{const reg=()=>{const g=regionById(r.rid);return g&&regionParentOn(g)?g:null};
    acts['result:'+i+':color']=()=>{pressRegionColor(reg())};
    acts['result:'+i+':shape']=()=>{const g=reg();if(g)setRegionHidden(g,!regionHidden(g))}});
   acts.showAll=()=>{showAllHiddenShapes()}; // the heading's 「すべて表示（隠 N）」: only the SHAPES (region.hidden, child visible:false); colours, places, sections, settings stay
   // a child segment is a segment, not an analysis result: its rows are their own list (kids) below the results (the same row look, its own paging), never part of the results, the volume total or the 解析 tab.
   // A row switches the child's 色だけ消す flag (c.colorOff, saved in the project): its part then shows the parent's colour and material (childLut colour bits 0), its shape stays; the full menu's 表示 / 非表示 (c.visible, the shape) is not used here.
   // Listed = the prepared children (childList) whose parent segment is available; the state shown is what the user sees (colour on AND the shape shown AND the parent drawn in VR).
   // stage 3: a child row has the same two toggles as a result row: 色 = child.colorOff (the colour only: the part shows the parent's colour and material), 表示 = child.visible (the shape). The state shown is each flag itself
   // (lit = colour on / shape shown); disabled while the parent is not drawn in VR (canToggle).
   const kidItems=childList.map(e=>{const g=segmentById(e.key),c=g?childByKey(e.key):null;return g&&c&&segAvail(segmentState[g.parentKey])?{key:e.key,name:g.name,hex:g.color,colorOn:childColorSeen(e.key),shapeOn:!!g.visible,canToggle:vrSegShown(g.parentKey),colorOff:c.colorOff===true}:null}).filter(Boolean);
   kidItems.forEach((k,j)=>{acts['kid:'+j+':color']=()=>{if(k.canToggle)pressChildColor(k.key)};acts['kid:'+j+':shape']=()=>{if(k.canToggle)setChildLook(k.key,{visible:!k.shapeOn})}});
   for(const key of keys)acts['seg:'+key]=v=>{emit('seg-toggle');const was=segMode[key]|0;segMode[key]=v?(was===2?0:was):2;if(v&&was===2)emit('seg-show');else if(!v&&was!==2)emit('seg-hide')}; // seg-hide / seg-show = the tissue really went hidden / shown (tutorial ステップ4)
   for(const key of keys)acts['seg:'+key+':section']=()=>{if(dedFull({kind:'preset',key}))return;addPlane(null,true,{target:{kind:'preset',key}})}; // selective section: the row's 断面を追加 (as the full menu's 表示 tab: a section of that parent preset at the volume's centre, facing the head)
   const simple=simpleMenuLayout({sectionAdd:{label:tr('segSectionAdd'),disabled:dedFull(null)},segments:keys.map(k=>({key:k,name:tr(k),color:segmentState[k].color,on:segMode[k]!==2})),sectionOn:section.on,sliceOpacity:settings.sliceOpacity,scale:scaleView(),trigger:{show:triggerModeRow(hasRes),label:evLabelOn()},
    page:ui.resPage|0,results:regionList.map(r=>({hex:'#'+r.color.toString(16).padStart(6,'0'),name:vrChipTitle(r),text:vrVolumeText(r.mm3,sn),colorOn:regionColorSeen(r.rid),shapeOn:regionCountedVr(r.rid),disabled:!regionParentOn(regionById(r.rid)||r)})),kidPage:ui.kidPage|0,kids:kidItems.map(k=>({hex:k.hex,name:k.name,colorOn:k.colorOn,shapeOn:k.shapeOn,disabled:!k.canToggle})),showAll:(()=>{const n=hiddenShapeCount();return{n,label:tr('vrShowAllHidden').replace('{n}',String(n))}})(),total:(sn?sn.mark+' ':'')+regionList.reduce((a,r)=>a+(regionCountedVr(r.rid)?r.mm3:0),0).toFixed(2)+' mm³',resetArmed:resetArmed(ui.resetUntil||0,performance.now()),pair:pairRowOn()?{label:pairRowText(),on:pairShownNow(),busy:!!pairLoading||ui.swapBusy}:null,levels:(eventModeOn()||(tutLive&&!tutEnded))&&levelSwitchOn()?{items:levelSwitchItems(tr,globalThis.__vrlOpenSample,levelForSample(swapArmedId())?.id??null,levelSwitchTargets(globalThis.__vrlOpenSample)),busy:ui.swapBusy,hint:swapArmedId()?L.dataHint+levelNameOf(swapArmedId()):'',text:{title:L.dataT,again:L.dataAgain}}:null, // 元に戻す is always pressable: with nothing to undo it only says so (undoLast)
    text:{show:tr('evShow'),hide:tr('evHide'),color:tr('regionColorToggle'),shape:tr('regionShapeToggle'),section:L.sec,sliceOpacity:L.sl,scale:L.scaleL,trigger:tr('evMode'),trigPoint:tr('evModePoint'),trigLabel:tr('evModeAnalysis'),trigHintPoint:tr('evModeHintPoint'),trigHintLabel:tr('evModeHintAnalysis'),results:L.anT,kids:tr('childSegment'),total:L.anTotal,page:L.anPage,noSeg:L.noSeg,home:L.home,undo:L.ptUndo,reset:tr('evReset'),resetAgain:tr('evResetAgain'),all:tr('evAllSettings'),exit:tr(mode==='ar'?'evExitAr':'evExitVr')}});
   for(const it of simple){
    if(it.type==='label')label(it.x,it.y,it.text,{bold:it.bold,size:it.size,color:it.color,maxW:(it.id==='scale:text'||it.id==='scale:name')?174:it.maxW});
    else if(it.id==='scale'){
     w.push({...it,zoomControl:true,set:scaleSlide});
     label(230,it.y+22,zoomStatus(),{size:17,maxW:194,color:'#ffd27a'});zoomButton(230,it.y+28,188,42);
    } // 拡大率
    else if(it.id==='scale:minus')w.push({...it,zoomControl:true,...scaleHold(-1)}); // × 1 / 1.1 (hold: repeats)
    else if(it.id==='scale:plus')w.push({...it,zoomControl:true,...scaleHold(1)}); // × 1.1
    else if(it.swatch)w.push({...it}); // stage 3: the colour sample of a list row: drawn, never pressed (no action: the laser passes it by). The whole-row hit area of is gone: a row presses only its 色 / 表示
    else if(it.id==='results:prev'||it.id==='results:next')w.push({...it,action:()=>{ui.resPage=it.page}});
    else if(it.id==='kids:prev'||it.id==='kids:next')w.push({...it,action:()=>{ui.kidPage=it.page}}); // the child segments' list: its own ◀ ▶ // ◀ ▶ of the results list
    else if(it.type==='slider')w.push({...it,set:v=>{ui.sliceClear=false;settings.sliceOpacity=sliceOpacityValue(v);emit('slice-opacity')}}); // the full menu's slider widget (drag: trigger or pinch; saved on release), same setting as the スライス tab
    else{const m=/^(.+):(show|hide)$/.exec(it.id),action=m?()=>acts[m[1]]?.(m[2]==='show'):()=>acts[it.id]?.();w.push({...it,action})}
   }
   if(tutVr&&!tutBad){try{const an=menuAnnotation(w,tutVr.menuTarget(),tutVr.menuPhase());if(an)w.push(an);tutMenuRect=menuTargetRect(w,tutVr.menuTarget());if(tutMenuRect?.key)tutVr.setTissue(tr(tutMenuRect.key))}catch(e){tutFail(e)}} // the tutorial step's widget pulses with an arrow (the 非表示 / 表示 of a tissue, the slider knob)
  }else if(ui.tab===0){
   const active=SEGMENT_PRESET_ORDER.filter(k=>segAvail(segmentState[k])); // only the shown ones (at most 4 rows; a switched-off segment has nothing to set)
   if(!active.length)label(X,y0+40,L.noSeg);
   // a segment with analysis results gets a 領域 button that opens its children (colour, name, 表示 / 非表示 per region) under it, paged. The page's flag
   // region.visible is the state (setRegionVisible): the toggle sets a uniform in this session (refreshEdits), never a preparation. Open: the settings below the segments give way to the tree.
   const regGroups=buildSegmentTree(regionList.map(e=>regionById(e.rid)).filter(Boolean),{segmentKeys:active,nameOf:g=>regionChipTitle(g,tr),segmentsShown:r=>!r.segmentKeys?.length||r.segmentKeys.some(vrSegShown)});
   // the child segments of the tree (the prepared ones, P.region.children) are rows under their parent segment, before its analysis results; the same tree, pages and 領域 button. A child row = colour chip (shows / hides it), name,
   // 濃淡 (its shading range page), the display mode 簡易, 表示 / 非表示 (the page's flag child.visible, like a result's: no preparation, one look-up table row). Without child segments the groups are exactly the results'.
   const kidRows=k=>childList.map(e=>segmentById(e.key)).filter(g=>g&&g.parentKey===k).map(g=>({kind:'child',id:g.key,name:g.name,color:g.color,visible:g.visible,colorOn:childColorSeen(g.key),canToggle:vrSegShown(k)}));
   const treeGroups=childList.length?active.map(k=>{const rows=[...kidRows(k),...(regGroups.find(g=>g.key===k)?.rows||[])];return rows.length?{key:k,count:rows.length,rows}:null}).filter(Boolean):regGroups;
   const kidsOf=new Map(treeGroups.map(g=>[g.key,g])),treeOn=!!ui.segTree&&treeGroups.length>0;
   // name + display mode. (VR / AR objects need no transparency): segments are always opaque, the opacity slider and its % are gone
   const segRow=(key,y)=>{const seg=segmentState[key],m=segMode[key]|0,g=kidsOf.get(key);label(X,y+36,tr(key),{color:seg.color||'#fff',bold:true,size:28});
    L.segModes.forEach((t,j)=>btn(250+j*128,y,120,t,m===j,()=>{emit('seg-toggle');if(j===2&&m!==2)emit('seg-hide');else if(j!==2&&m===2)emit('seg-show');segMode[key]=j},{color:j===0?seg.color:undefined,size:28}));
    btn(636,y,150,tr('segSectionAdd'),false,()=>{addPlane(null,true,{target:{kind:'preset',key}})},{size:22,disabled:dedFull({kind:'preset',key})}); // selective section: a section of this parent preset (as the 断面 tab's 断面を追加: at the volume's centre, facing the head)
    if(g)btn(796,y,MENU_W-X-796,(treeOn?'▾ ':'▸ ')+tr('analysisRegions')+' '+g.count,treeOn,()=>{ui.segTree=!ui.segTree;ui.treePage=0},{size:22})};
   const yb=MENU_H-110;
   if(treeOn){
    const pagerY=yb-96,pages=pageTreeLines(treeGroups.map(g=>({key:g.key,rows:g.rows})),{segH:76,rowH:62,avail:pagerY-y0-8}),pg=Math.min(Math.max(0,ui.treePage|0),pages.length-1),rowBtnW=92;
    let y=y0;
    for(const ln of pages[pg]){
     if(ln.type==='seg'){segRow(ln.key,y);y+=76;continue}
     // stage 3: a row's two toggles are 色 (a region: region.visible / a child: child.colorOff) and 表示 (a region: region.hidden / a child: child.visible); the old 表示 / 非表示 pair is gone. The colour chip is a SAMPLE
     // (drawn, not pressed). Wording fixed, lit = on (colour on / shape shown); a hidden shape has a grey name; disabled while the parent tissue is off. A child row keeps 濃淡 and 簡易 before them.
     const r=ln.row,isKid=r.kind==='child',r2=r,hex=isKid?r.color:'#'+Number(r.color).toString(16).padStart(6,'0'),bx=MENU_W-X-(isKid?4:2)*rowBtnW-(isKid?18:6),
      colorOn=isKid?r.colorOn:regionColorSeen(r2.id),shapeOn=isKid?r.visible:!r.hidden,
      setColor=on=>{if(isKid)pressChildColor(r2.id);else pressRegionColor(regionById(r2.id))},setShape=on=>{if(isKid)setChildLook(r2.id,{visible:on});else setRegionHidden(regionById(r2.id),!on)};
     if(isKid){ // 濃淡 (the shading range page of this child) and 簡易 (VR display mode, the look-up table's flat mask)
      btn(bx,y+2,rowBtnW,L.shBtn,false,()=>{ui.shadeSeg=r2.id;ui.tab=12;menu.refresh()},{size:22,h:56,disabled:!r.canToggle});
      btn(bx+rowBtnW+6,y+2,rowBtnW,L.segModes[1],(segMode[r2.id]|0)===1,()=>{segMode[r2.id]=(segMode[r2.id]|0)===1?0:1;refreshChildLut();menu.refresh()},{size:22,h:56,disabled:!r.canToggle});
     }
     w.push({type:'button',x:X+36,y:y+4,w:48,h:46,label:'',on:true,color:hex,swatch:true});
     label(X+100,y+36,ellipsize(r.name,bx-12-(X+100),t=>menu.measure(t,28,true)),{size:28,bold:true,color:shapeOn&&r.canToggle?hex:'#6b7885'});
     {const sx=bx+(isKid?2*(rowBtnW+6):0);btn(sx,y+2,rowBtnW,tr('regionColorToggle'),colorOn,()=>setColor(!colorOn),{size:24,h:56,disabled:!r.canToggle});btn(sx+rowBtnW+6,y+2,rowBtnW,tr('regionShapeToggle'),shapeOn,()=>setShape(!shapeOn),{size:24,h:56,disabled:!r.canToggle})}
     y+=62;
    }
    if(pages.length>1){btn(X,pagerY,140,'◀',false,()=>{ui.treePage=Math.max(0,pg-1)},{size:28,disabled:pg<=0});btn(X+150,pagerY,140,'▶',false,()=>{ui.treePage=Math.min(pages.length-1,pg+1)},{size:28,disabled:pg>=pages.length-1});label(X+310,pagerY+44,L.anPage+' '+(pg+1)+'/'+pages.length,{size:26,color:'#9fb3c3'})}
    btn(X,yb,300,L.home,false,()=>{markFront();bringVolumeFront();placeMenuNow();placeHelpNow();if(hist.isOpen)placeHistNow();placeHuNow();emit('home')});btn(MENU_W-X-260,yb,260,L.exit,true,requestNormalExit,{color:'#b33'});
   }else{
   active.forEach((key,i)=>segRow(key,y0+i*76));
   // 持ち方 moved here from the 断面 tab (room for the snap row)
   const zoomRowOffset=80;
   choice(yb-400-zoomRowOffset,L.helpT,L.helpModes.map((t,i)=>({label:t,value:i})),settings.help|0,v=>{settings.help=v;saveSettings(settings);if(v===1)helpMoving=true});
   const vs=viewTabScaleLayout(yb-zoomRowOffset,MENU_W,X);
   {const hy=yb-480-zoomRowOffset;btn(X,hy,230,L.hist,hist.isOpen,()=>setHistOpen(!hist.isOpen),{size:28}); // the board counts the VR data itself (フィルター後 / 元の値 no longer apply to it)
    const lg=getHistogramLog();btn(X+242,hy,130,L.histLin,!lg,()=>{setHistogramLog(false);hist.invalidate()},{size:26});btn(X+382,hy,130,L.histLog,lg,()=>{setHistogramLog(true);hist.invalidate()},{size:26})}
   btn(vs.wheel.x,vs.wheel.y,vs.wheel.w,L.wheelEdit,false,()=>{ui.tab=7;menu.refresh()},{size:28}); // on the ヒストグラム row (right of 線形 / 対数) to make room for the 拡大率 row
   {const sv=scaleView(),lk=sv.locked;label(vs.label.x,vs.label.y,L.scaleL);label(vs.text.x,vs.text.y,sv.text,{size:24,maxW:vs.text.maxW,color:lk?'#6b7885':'#cfe3f0'});w.push({type:'slider',x:vs.slider.x,y:vs.slider.y,w:vs.slider.w,h:vs.slider.h,value:sv.pos,text:'',knob:KNOB_GRAB_PX,zoomControl:true,set:scaleSlide,...(lk?{disabled:true}:{})});
    btn(vs.minus.x,vs.minus.y,vs.minus.w,'−',false,scaleHold(-1).action,{size:44,zoomControl:true,hold:scaleHold(-1).hold,...(lk?{disabled:true}:{})});btn(vs.plus.x,vs.plus.y,vs.plus.w,'＋',false,scaleHold(1).action,{size:44,zoomControl:true,hold:scaleHold(1).hold,...(lk?{disabled:true}:{})}); // − / ＋ at the slider's ends

    btn(vs.real.x,vs.real.y,vs.real.w,lk?L.realSizeNo:L.realSize,false,()=>setRealSize(),{size:lk?22:28,disabled:lk})}
   label(X,yb-275,zoomStatus(),{size:28,color:'#ffd27a'});zoomButton(340,yb-320,350);
   choice(yb-240,L.menuPos,[{label:L.follow,value:0},{label:L.fixed,value:1}],settings.menuMode,v=>{settings.menuMode=v;saveSettings(settings)});
   // with hands the two controller lines give way to the hand laser's choice (標準 / 指差し) (the device setting handRay, also in 設定 > 描画 on the page); with controllers: the lines as before
   choice(yb-160,L.laserL,L.laserV.map((t,i)=>({label:t,value:i})),laserLookOf(settings.laserStyle),v=>{settings.laserStyle=v;saveSettings(settings)}); // 線 / 帯・細 / 帯・太 (rows are 80 px apart from here down so this one fits above the hand-laser row)
   if(handIn.anyHand())choice(yb-80,L.hrT,L.hrV.map((t,i)=>({label:t,value:HAND_RAY_MODES[i]})),handRayMode(),v=>setHandRayMode(v));
   else{label(X,yb-66,L.menuKey,{size:26,color:'#9fb3c3'});label(X,yb-32,L.menuGrab,{size:26,color:'#9fb3c3'})}
   btn(X,yb,300,L.home,false,()=>{markFront();bringVolumeFront();placeMenuNow();placeHelpNow();if(hist.isOpen)placeHistNow();placeHuNow();emit('home')});btn(X+320,yb,320,L.shot,false,()=>{shotRequested=true});btn(MENU_W-X-260,yb,260,L.exit,true,requestNormalExit,{color:'#b33'});
   }
  }else if(ui.tab===1){
   choice(y0,L.sec,[{label:L.offOn[0],value:false},{label:L.offOn[1],value:true}],section.on,v=>{if(v!==section.on)setSection(v)});
   if(planes.length<MAX_PLANES)btn(800,y0,184,L.addPlane,false,()=>{addPlane()},{size:26});
   // one row per plane: colour name, clip on/off, flip (one-side), remove
   // up to 10 planes, listed 4 rows at a time (the rest of the tab keeps its place); the page follows the selected plane, ▲▼ turn it
   const si=planes.indexOf(section.selected);if(ui.secSeen!==section.selected){ui.secSeen=section.selected;if(si>=0)ui.secPage=pageOfPlane(si)}
   const pg=sectionPage(planes.length,ui.secPage);ui.secPage=pg.page;
   if(pg.pages>1){
    btn(810,y0+86,174,'▲',false,()=>{ui.secPage=pg.page-1;menu.refresh()},{size:26,disabled:pg.page<=0});
    label(822,y0+86+76+36,(pg.from+1)+'–'+pg.to+' / '+planes.length,{size:24,color:'#9fb3c3'});
    btn(810,y0+86+152,174,'▼',false,()=>{ui.secPage=pg.page+1;menu.refresh()},{size:26,disabled:pg.page>=pg.pages-1});
   }
   planes.forEach((pl,i)=>{if(i<pg.from||i>=pg.to)return;const y=y0+86+(i-pg.from)*76,col='#'+pl.color.toString(16).padStart(6,'0');
    // the name is a button that selects the plane (thumbstick target)
    btn(X,y,190,L.planeN+(i+1),pl===section.selected,()=>{section.selected=pl},{color:col,size:26});
    if(pair?.on)label(X+14,y+62,pairDataName(planeOwnerPair(pl)),{size:17,maxW:162,color:pl===section.selected?'#10161c':'#cfe3f0'}); // stage 3: the dataset this section belongs to, small under the name (a pair only)
    btn(250,y,190,pl.cut?L.clipOn:L.clipOff,pl.cut,()=>togglePlaneCut(pl),{color:col,size:26});
    if(canFlipPlane(pl))btn(452,y,170,L.flip,false,()=>flipPlane(pl),{size:26});
    btn(640,y,150,L.remove,false,()=>deleteSection(pl),{size:26}); // undoable (the 「元に戻す」 board)
   });
   const yb2=y0+86+SECTION_ROWS_PER_PAGE*76; // 4 rows, as with the old 4-plane limit
   // snap: the selected plane onto axial / coronal / sagittal
   label(X,yb2+36,L.snapL);
   const sp=section.selected;if(sp)L.snapModes.forEach((t,i)=>btn(CX+i*152,yb2,140,t,planeAxis(sp)===i,()=>snapPlane(sp,i),{size:26}));
   // clip mode with a one-line explanation (the flip button was
   // not found; the slice sliders moved to the スライス tab)
   choice(yb2+90,L.cut,L.cutModes.map((t,i)=>({label:t,value:i})),settings.cut|0,v=>{if(v===2&&settings.cut!==2)planes.forEach(chooseSide);settings.cut=v;saveSettings(settings)});
   label(X,yb2+190,L.cutHelp[settings.cut|0]||'',{size:26,color:'#9fb3c3'});
   choice(yb2+220,L.cap,[{label:L.offOn[0],value:0},{label:L.offOn[1],value:1}],settings.cap?1:0,v=>{settings.cap=v;saveSettings(settings)});
   label(X,yb2+340,section.on?L.secHelp:L.secOff,{size:24});
   label(X,yb2+376,L.byHelp,{size:24,color:'#9fb3c3'});
   label(X,yb2+412,L.scrollHelp[0],{size:24,color:'#9fb3c3'});label(X,yb2+446,L.scrollHelp[1],{size:24,color:'#9fb3c3'});
   // selective section: while a section has a target segment, one line below the help lines says what the sections with a target do now (segCutTick)
   if(segCut.status)label(X,yb2+490,segCut.status,{size:22,maxW:MENU_W-2*X,color:'#ffd27a'});
   // selective section: 断面を追加 per shown segment (the same as the 表示 tab's: a section of that parent preset at the volume's centre, facing the head), one button per segment named after it, below the status line
   {const act=SEGMENT_PRESET_ORDER.filter(k=>segAvail(segmentState[k]));if(act.length){const sy=yb2+520,bw=Math.min(220,(MENU_W-X-CX-(act.length-1)*12)/act.length);label(X,sy+36,tr('segSectionAdd'));
    act.forEach((key,i)=>btn(CX+i*(bw+12),sy,bw,tr(key),false,()=>{addPlane(null,true,{target:{kind:'preset',key}})},{color:segmentState[key].color,size:24,disabled:dedFull({kind:'preset',key})}))}}
  }else if(ui.tab===2){
   // VR-local window: slider 0..1 over the app's slider range, presets set it as given
   const cr=[+wc.min,+wc.max],[cMin,cMax]=Number.isFinite(cr[0])&&Number.isFinite(cr[1])&&cr[0]<cr[1]?cr:[-2000,4000],wMax=Number.isFinite(+ww.max)&&+ww.max>1?+ww.max:8000,cl=(v,a,b)=>Math.min(b,Math.max(a,v));
   label(X,y0+10,L.win,{size:26,color:'#9fb3c3'});
   label(X,y0+80,L.sl);w.push({type:'slider',x:CX+26,y:y0+44,w:300,h:72,value:settings.sliceOpacity,text:Math.round(settings.sliceOpacity*100)+'%',set:v=>{ui.sliceClear=false;settings.sliceOpacity=Math.round(v*20)/20;emit('slice-opacity')}});
   label(X,y0+162,L.tint);w.push({type:'slider',x:CX+26,y:y0+126,w:300,h:72,value:settings.sliceTint,text:settings.sliceTint?Math.round(settings.sliceTint*100)+'%':L.offOn[0],set:v=>{settings.sliceTint=Math.round(v*20)/20}});
   const row=(y,text,key,lo,hi)=>{label(X,y+36,text);const floor=key==='w'?1:-Infinity;w.push({type:'slider',x:CX+26,y,w:300,h:72,value:cl((vrWindow[key]-lo)/(hi-lo),0,1),text:String(Math.round(vrWindow[key])),set:v=>{vrWindow[key]=Math.max(floor,Math.round((lo+v*(hi-lo))/WIN_STEP)*WIN_STEP)}});
    const apply=d=>{vrWindow[key]=Math.max(floor,stepClamp(vrWindow[key],d,lo,hi))}; // a press moves 10, holding repeats (hold: value-step.js)
    btn(800,y,70,'−',false,()=>apply(-STEP_PRESS),{size:30,hold:d=>apply(-d)});btn(890,y,70,'＋',false,()=>apply(STEP_PRESS),{size:30,hold:apply})};
   row(y0+216,L.wcL,'c',cMin,cMax);row(y0+298,L.wwL,'w',1,wMax);
   [[L.pApp,+wc.value||0,Math.max(1,+ww.value||1)],[L.pFull,Math.round((cMin+cMax)/2),Math.max(1,Math.round(cMax-cMin))],[L.pBone,500,2000],[L.pSoft,40,400]].forEach(([t,c,wd],i)=>btn(X+i*244,y0+390,232,t,vrWindow.c===c&&vrWindow.w===wd,()=>{vrWindow.c=c;vrWindow.w=wd},{size:28}));
   label(X,y0+490,L.winHelp,{size:24,color:'#9fb3c3'});
   choice(y0+650,L.ctSh,[{label:L.ctShV[0],value:0},{label:L.ctShV[1],value:1}],settings.ctShade?1:0,v=>{settings.ctShade=v;saveSettings(settings)});
   btn(796,y0+650,184,L.shRange,false,()=>{ui.tab=12;menu.refresh()},{size:ja?26:22}); // opens the 濃淡の範囲 page (tab 12, not in the bar); right of the 単色 / CT濃淡 buttons (they end at x 782), no existing row moved
   {const b=ctBrightOf(settings.ctShadeBright);label(X,y0+770,L.ctBr);w.push({type:'slider',x:CX+26,y:y0+734,w:300,h:72,value:(b-CT_BRIGHT_MIN)/(CT_BRIGHT_MAX-CT_BRIGHT_MIN),text:Math.round(b*100)+'%',set:v=>{settings.ctShadeBright=ctBrightOf(CT_BRIGHT_MIN+v*(CT_BRIGHT_MAX-CT_BRIGHT_MIN))}}); // saved on release, like the other sliders
    btn(800,y0+734,70,'−',false,()=>{settings.ctShadeBright=ctBrightOf(b-CT_BRIGHT_STEP);saveSettings(settings)},{size:30});btn(890,y0+734,70,'＋',false,()=>{settings.ctShadeBright=ctBrightOf(b+CT_BRIGHT_STEP);saveSettings(settings)},{size:30})}
   // 濃淡のコントラスト, the row right below 濃淡の明るさ (the slice-tab rows above were packed closer to make room)
   {const c=ctContrastOf(settings.ctShadeContrast);label(X,y0+854,L.ctCo);w.push({type:'slider',x:CX+26,y:y0+818,w:300,h:72,value:(c-CT_CONTRAST_MIN)/(CT_CONTRAST_MAX-CT_CONTRAST_MIN),text:Math.round(c*100)+'%',set:v=>{settings.ctShadeContrast=ctContrastOf(CT_CONTRAST_MIN+v*(CT_CONTRAST_MAX-CT_CONTRAST_MIN))}}); // saved on release, like the other sliders
    btn(800,y0+818,70,'−',false,()=>{settings.ctShadeContrast=ctContrastOf(c-CT_CONTRAST_STEP);saveSettings(settings)},{size:30});btn(890,y0+818,70,'＋',false,()=>{settings.ctShadeContrast=ctContrastOf(c+CT_CONTRAST_STEP);saveSettings(settings)},{size:30})}
   // CT value at or below which the slice is transparent (−500: air; raise it to hide fat too)
   {const lo=AIR_MIN,hi=AIR_MAX,a=Number.isFinite(+settings.sliceAir)?+settings.sliceAir:DEFAULTS.sliceAir,put=v=>{settings.sliceAir=cl(Math.round(v/WIN_STEP)*WIN_STEP,lo,hi)};
    label(X,y0+556,L.airL);w.push({type:'slider',x:CX+26,y:y0+520,w:300,h:72,value:cl((a-lo)/(hi-lo),0,1),text:a+' HU',set:v=>put(lo+v*(hi-lo))});
    const nudge=d=>put((Number.isFinite(+settings.sliceAir)?+settings.sliceAir:DEFAULTS.sliceAir)+d); // from the value now (a held button repeats), 10 per press
    btn(800,y0+520,70,'−',false,()=>nudge(-STEP_PRESS),{size:30,hold:d=>nudge(-d)});btn(890,y0+520,70,'＋',false,()=>nudge(STEP_PRESS),{size:30,hold:nudge});
    label(X,y0+618,L.airHelp,{size:24,color:'#9fb3c3'})}
  }else if(ui.tab===3){
   choice(y0,L.r,VRES.map((r,i)=>({label:r?Math.round(r*100)+'%':L.auto,value:i})),settings.vres,v=>{if(!VRES[v])rateProbe?.cancel('auto');settings.vres=v;applyQuality(true)});
   choice(y0+90,L.am,L.amv.map((t,i)=>({label:t,value:i})),settings.autoMin|0,v=>{settings.autoMin=v;applyQuality(true)});
   choice(y0+180,L.dt,[{label:'256³',value:1},{label:'512³',value:0}],settings.data,v=>{settings.data=v;applyQuality()});
   choice(y0+270,L.q,L.qv.map((t,i)=>({label:t,value:i})),settings.quality,v=>{settings.quality=v;applyQuality(true)});
   choice(y0+360,L.f,L.fv.map((t,i)=>({label:t,value:i})),settings.foveation,v=>{settings.foveation=v;applyQuality(true)});
   if(rates.length>1)choice(y0+450,xrTiming.deviceRate?(ja?'端末標準':'Device default'):L.hz,rates.slice(0,4).map((r,i)=>({label:r+' Hz',value:i})),xrTiming.deviceRate?rates.indexOf(session.frameRate):settings.rate,v=>{settings.rate=v;saveSettings(settings);if(rateProbe)rateProbe.manual(()=>{void xrTiming.request(v,'menu')});else void xrTiming.request(settings.rate,'menu')});
   choice(y0+540,L.stp,STEP_CHOICES.map((c,i)=>({label:c===1?'1.0':String(c),value:i})),stepSel,v=>{stepSel=v;applyQuality(true)}); // the base ray-march step in voxels, switched live (a uniform: stepFor), not saved: every session starts at 1.5 (STEP_CHOICES[3])
   if(rateProbe)label(X,y0+870,rateProbe.label(ja),{size:24,color:'#cfe3f0'});
   if(ui.qualityLine)label(X,y0+825,ui.qualityLine,{size:24,color:'#cfe3f0'}); // what is drawn now (data-resolution cap)
   // in-VR benchmark (numbers need not be read off the headset one by one)
   btn(X,y0+640,460,section.on&&planes.some(p=>p.target&&p.obj.visible)?(ja?'専用断面ベンチ（8秒）':'Targeted benchmark (8 s)'):L.bench,bench.active||!!dedicatedBench,()=>startBench(),{size:28});btn(X+480,y0+640,440,L.anBench,anBench.active,()=>startAnBench(),{size:28});if(ui.benchLine){
    const ls=wrapMenuText(ui.benchLine,MENU_W-2*X,t=>menu.measure(t,24)).slice(0,3);
    ls.forEach((line,i)=>label(X,y0+716+i*30,line,{size:24,color:'#9fb3c3'}));
   }
   label(X,y0+814,section.on&&planes.some(p=>p.target&&p.obj.visible)?(ja?'専用断面：設定を変更せず、静止と操作を分けて計測':'Targeted: measures still and moving separately, without changing settings'):L.benchHelp,{size:22,color:'#9fb3c3'});
  }else if(ui.tab===5){
   // read only — colour, segment, volume; 10 per page
   label(X,y0+10,L.anT,{bold:true,size:30});
   if(!regionList.length)label(X,y0+70,L.anNone,{size:26,color:'#9fb3c3'});
   else{
    const sn=spacingNote(),per=sn?8:10,pages=Math.ceil(regionList.length/per),pg=Math.min(ui.anPage|0,pages-1);
    regionList.slice(pg*per,pg*per+per).forEach((r,k)=>{const y=y0+56+k*62,hex='#'+r.color.toString(16).padStart(6,'0');
     w.push({type:'button',x:X,y,w:56,h:50,label:'',on:regionColorSeen(r.rid),color:hex,action:()=>{pressRegionColor(regionById(r.rid))}}); // a result whose colour is off has its chip off (an earlier change: what the user sees, the stick's colour-off included; a press = the 色 toggle, pressRegionColor); an earlier change stage 3: its name is dim only while its SHAPE is hidden (it is not counted then)
     label(X+76,y+34,vrChipTitle(r),{size:28,color:regionCountedVr(r.rid)?hex:'#6b7885',bold:true});
     label(X+520,y+34,vrVolumeText(r.mm3,sn),{size:28,color:sn?'#ffd166':undefined})});
    const shownRes=regionList.filter(r=>regionCountedVr(r.rid)),total=shownRes.reduce((a,r)=>a+r.mm3,0); // the total counts the SHOWN results only, as when the list held only those; an earlier change stage 3: shown = its shape is not hidden (a colour-off result counts)
    label(X,y0+56+per*62+40,L.anTotal+' '+(sn?sn.mark+' ':'')+total.toFixed(2)+' mm³ · '+shownRes.length,{size:26,color:sn?'#ffd166':'#9fb3c3'});
    if(sn){label(X,y0+640,sn.mark+' '+sn.short,{size:26,bold:true,color:'#ffd166'});sn.lines.forEach((t,i)=>label(X,y0+672+i*26,t,{size:21,color:'#d9c28a'}))}
    if(pages>1){btn(MENU_W-X-300,y0+56+per*62,140,'◀',false,()=>{ui.anPage=Math.max(0,pg-1)},{size:28});btn(MENU_W-X-150,y0+56+per*62,140,'▶',false,()=>{ui.anPage=Math.min(pages-1,pg+1)},{size:28});label(MENU_W-X-470,y0+56+per*62+40,L.anPage+' '+(pg+1)+'/'+pages,{size:26,color:'#9fb3c3'})}
   }
   L.lbMoveHelp.forEach((t,i)=>label(X,y0+1076+i*28,t,{size:21,color:'#9fb3c3'}));
   choice(y0+770,L.lbSize,L.lbSizeV.map((t,i)=>({label:t,value:i})),settings.labelSize??1,v=>{settings.labelSize=v;saveSettings(settings)});
   {const bw=(MENU_W-X-330-24)/3;label(X,y0+854+36,L.lbOv);LABEL_OVERLAP_MODES.forEach((m,i)=>btn(330+i*(bw+12),y0+854,bw,L.lbOvV[i],labelOverlapMode()===m,()=>{setLabelOverlapMode(m)},{size:22}))} // 重なったラベルの奥側: 消さない / 常に消す / 15枚以上で消す (the device setting labelOverlap, shared with 設定 > 描画 on the page); the three names are long, so the buttons are small
   label(X,y0+950,L.stkT,{size:26}); // the title is longer than the 290 px a choice row gives its name: it takes its own line, the buttons follow
   choice(y0+974,'',L.stkV.map((t,i)=>({label:t,value:i})),(settings.stickShort|0)===1?1:0,v=>{settings.stickShort=v;saveSettings(settings)}); // the stick click's short press with no section
  }else if(ui.tab===6){
   // VR position points (stage 3): record button (off without a section), how it works, the position comments of this series
   const surf=surfaceActive();label(X,y0+10,L.ptT,{bold:true,size:30});
   label(X,y0+60,L.modeNow+L.ptModeV[vrPointMode==='surface'?1:0]+L.modeHint,{size:28});
   choice(y0+104,L.lbHide,L.lbHideV.map((t,i)=>({label:t,value:1-i})),normalizeLabelHide(settings.labelHide),v=>{settings.labelHide=v;saveSettings(settings)});
   // select with the trigger (laser on a point), then delete here; the undo puts it back where it was in the list (as the 2D list)
   const selNo=vpSel?ptIndex(vpSel)+1:0; // (the point of either dataset: ptIndex asks the store that owns the id)
   btn(X,y0+200,460,L.ptDel,false,()=>{deleteSelectedPoint()},{size:30,disabled:!selNo});
   btn(X+480,y0+200,300,L.ptUndo,false,()=>{undoLast()},{size:30,disabled:!undo.size});
   label(X,y0+302,selNo?L.ptSel+selNo+(pair?.on?' · '+pairDataName(isPairId(vpSel)):''):L.ptNoSel,{size:26,color:selNo?'#ffd23d':'#9fb3c3'}); // in a pair the number comes with the dataset's name
   (surf?L.ptHelpSurf:L.ptHelp).forEach((t,i)=>label(X,y0+340+i*30,t,{size:22,color:'#9fb3c3'}));
   label(X,y0+500,L.ptList,{bold:true,size:28});
   const mine=getComments().map((c,n)=>({c,n})).filter(x=>vrFp&&commentMatchesSeries(x.c,vrFp));
   const ptRow=(c,n,y)=>{
    w.push({type:'button',x:X,y,w:56,h:50,label:String(n+1),on:true,color:pointColor(c),outline:c.id===vpSel?'#ffd23d':null,size:26,action:()=>{}}); // the point's colour; the selected one gets a thick yellow outline
    label(X+76,y+34,(c.text||'—').slice(0,14),{size:28,bold:true});label(X+520,y+34,'i '+c.position.i+' · j '+c.position.j+' · k '+c.position.k,{size:26,color:'#9fb3c3'});
   };
   if(pair?.on){
    // a pair: each dataset has its own heading (its name) and its newest points, the primary's first. 3 rows each: the two blocks end at about 1320 of the board's 1400 px
    let y=y0+532;
    const block=(part,list)=>{
     label(X,y+16,pairDataName(part),{bold:true,size:26,color:'#ffd27a'});y+=40;
     const shown=list.slice(-3);
     if(!shown.length){label(X+20,y+16,L.ptNone,{size:24,color:'#9fb3c3'});y+=40}
     shown.forEach(({c,n})=>{ptRow(c,n,y);y+=60});
     if(list.length>shown.length){label(X+20,y+12,'… '+(list.length-shown.length),{size:24,color:'#9fb3c3'});y+=28}
     y+=12;
    };
    block(false,mine);block(true,pair.store.getComments().map((c,n)=>({c,n})));
   }else{
    const shown=mine.slice(-5);
    if(!shown.length)label(X,y0+550,L.ptNone,{size:26,color:'#9fb3c3'});
    shown.forEach(({c,n},k)=>ptRow(c,n,y0+520+k*60));
    if(mine.length>shown.length)label(X,y0+520+shown.length*60+30,'… '+(mine.length-shown.length),{size:24,color:'#9fb3c3'});
   }
  }else if(ui.tab===7){
   // the items of the quick ring (A/X short): pick a slot (1 = top, clockwise), then an item; saved in the settings
   const items=settings.wheel,slot=ui.wheelSlot|0,save=a=>{settings.wheel=a;saveSettings(settings);wheelKey='';menu.refresh()};
   label(X,y0+10,L.wheelT,{bold:true,size:30});label(X,y0+48,L.wheelHelp,{size:22,color:'#9fb3c3'});
   items.forEach((id,k)=>btn(X+(k%3)*310,y0+72+Math.floor(k/3)*76,300,(k+1)+'  '+(itemName(id)||L.wheelEmpty),slot===k,()=>{ui.wheelSlot=k;menu.refresh()},{size:24}));
   const yo=y0+240;
   btn(X,yo,200,L.wheelPrev,false,()=>{ui.wheelSlot=(slot+5)%6;save(moveWheelItem(items,slot,-1))},{size:26});
   btn(X+210,yo,200,L.wheelNext,false,()=>{ui.wheelSlot=(slot+1)%6;save(moveWheelItem(items,slot,1))},{size:26});
   btn(X+420,yo,230,L.wheelClear,false,()=>save(clearWheelItem(items,slot)),{size:26});
   btn(X+660,yo,280,L.wheelReset,false,()=>save([...DEFAULT_WHEEL]),{size:26});
   if(!items.includes('mode-section')&&!items.includes('mode-surface'))label(X,yo+100,L.wheelNoMode,{size:24,color:'#ffd27a'});
   WHEEL_ITEMS.forEach((it,i)=>btn(X+(i%2)*480,yo+120+Math.floor(i/2)*64,470,itemName(it.id)+(items.includes(it.id)?'  ✓':''),items[slot]===it.id,()=>save(setWheelItem(items,slot,it.id)),{size:24,h:58}));
   btn(X,MENU_H-100,260,L.back,false,()=>{ui.tab=0;menu.refresh()},{size:28});
  }else if(ui.tab===12){
   // 濃淡の範囲 (opened from the スライス tab): the shading range of each segment shown now. The segment's initial range = its min..max cut to the data's range and it follows the segment until a slider here is moved
   // (both ends are then kept); 初期値に戻す = follow again. Sliders run over the data's full range in 200 steps; lower stops at upper; −/＋ move 10 (hold: repeats, then 100). Values are raw data values.
   const keys=[...gpuSegmentOrder().filter(k=>k&&vrSegShown(k)),...childList.map(e=>e.key).filter(k=>{const g=segmentById(k);return g&&g.visible&&vrSegShown(g.parentKey)})],key=keys.includes(ui.shadeSeg)?ui.shadeSeg:(keys[0]??null),data=shadeDataRange(); // the shown child segments of the tree follow the presets
   label(X,y0+10,L.shT,{bold:true,size:30});
   {const ls=wrapMenuText(L.shHelp,MENU_W-2*X,z=>menu.measure(z,22));label(X,y0+48,ls[0],{lines:ls,lh:28,size:22,color:'#9fb3c3'})}
   if(!key||!data)label(X,y0+200,L.shNone,{size:26,color:'#ffd27a'});
   else{
    {const per=Math.min(5,keys.length),pg=Math.min(Math.floor(Math.max(0,keys.indexOf(key))/per),Math.ceil(keys.length/per)-1),pageKeys=keys.slice(pg*per,pg*per+per),paged=keys.length>per,aw=paged?70:0,bw=Math.min(240,(MENU_W-2*X-2*aw-(pageKeys.length-1)*12)/pageKeys.length); // up to 5 segments in a row; with more (child segments) ◀ ▶ step through them
    if(paged){btn(X,y0+130,aw-8,'◀',false,()=>{ui.shadeSeg=keys[Math.max(0,keys.indexOf(key)-per)];menu.refresh()},{size:26,disabled:pg<=0});btn(MENU_W-X-aw+8,y0+130,aw-8,'▶',false,()=>{ui.shadeSeg=keys[Math.min(keys.length-1,keys.indexOf(key)+per)];menu.refresh()},{size:26,disabled:pg>=Math.ceil(keys.length/per)-1})}
    pageKeys.forEach((k,i)=>{const sg=segmentById(k);btn(X+aw+i*(bw+12),y0+130,bw,ellipsize(sg?.name??tr(k),bw-16,z=>menu.measure(z,28,true)),k===key,()=>{ui.shadeSeg=k;menu.refresh()},{size:28,color:sg?.color??segmentState[k]?.color})})}
    const r=segmentShadeRange(key,data),span=segmentShadeSpan(key,data),step=shadeRangeStep(span);
    const rowOf=(y,text,which,value)=>{
     const apply=d=>{const q=segmentShadeRange(key,data);setSegmentShadeEnd(key,which,stepClamp(which==='lower'?q.lower:q.upper,d,data.min,data.max),data)};
     label(X,y+36,text);w.push({type:'slider',x:CX+26,y,w:300,h:72,value:shadePosOf(value,span),text:formatCtValue(value,step),set:v=>{setSegmentShadeEnd(key,which,shadeValueAt(v,span),data)}});
     btn(800,y,70,'−',false,()=>apply(-STEP_PRESS),{size:30,hold:d=>apply(-d)});btn(890,y,70,'＋',false,()=>apply(STEP_PRESS),{size:30,hold:apply})};
    rowOf(y0+250,L.shLower,'lower',r.lower);rowOf(y0+350,L.shUpper,'upper',r.upper);
    btn(X,y0+470,420,L.shReset,false,()=>{resetSegmentShadeRange(key)},{size:28,disabled:!r.touched});
   }
   btn(X,MENU_H-100,260,L.back,false,()=>{ui.tab=2;menu.refresh()},{size:28});
  }else if(ui.tab===11){
   // the data of the session, switched in place (the same buttons as the かんたん menu's row; press, then press again)
   const lvOn=levelSwitchOn(); // the tab also exists for a dataset that has a partner but no level (sample pairs): then only the pair row is here
   let pairY=y0+10;
   if(lvOn){
    label(X,y0+10,L.dataHead,{bold:true,size:30});
    {const ls=wrapMenuText(L.dataHelp,MENU_W-2*X,z=>menu.measure(z,24));label(X,y0+56,ls[0],{lines:ls,lh:30,size:24,color:'#9fb3c3'})}
    const dsList=levelSwitchTargets(globalThis.__vrlOpenSample); // only the datasets that have a level (a dataset without one is neither a target nor does it get this tab: levelSwitchOn)
    {const al=swapArmedId();levelSwitchItems(tr,globalThis.__vrlOpenSample,datasetForSample(al)?.id??null,dsList).forEach((it,i)=>{const y=y0+150+i*96;btn(X,y,MENU_W-2*X,it.armed?L.dataAgain+' · '+it.label:it.label,it.on||it.armed,()=>swapPress(it.sample),{size:30,disabled:ui.swapBusy,color:it.armed?'#c77a00':it.on?'#2d6cdf':undefined})})} // every dataset of the cards (the marmoset too), one row each
    const dEnd=y0+150+dsList.length*96; // the lines under the rows follow the number of rows (was 4 * 96)
    if(ui.swapBusy)label(X,dEnd+40,L.dataNone,{size:26,color:'#ffd27a'});
    else if(swapArmedId())label(X,dEnd+40,L.dataHint+levelNameOf(swapArmedId()),{size:24,color:'#ffd27a'});
    if(ui.swapLine)label(X,dEnd+90,ui.swapLine,{size:22,color:'#cfe3f0'});
    {const ct=vrCacheText(ja);if(ct){const cl=wrapMenuText(ct.replace(/\n/g,' · '),MENU_W-2*X,z=>menu.measure(z,22));label(X,dEnd+150,cl[0],{lines:cl,lh:26,size:22,color:'#cfe3f0'})}}
    pairY=dEnd+230;
   }
   if(pairRowOn())btn(X,pairY,MENU_W-2*X,pairRowText(),pairShownNow(),()=>{void pairToggle()},{size:28,disabled:!!pairLoading||ui.swapBusy,color:pairShownNow()?'#2d6cdf':undefined});
  }else if(ui.tab===9){
   // HU line (vr-hu-line.js): arm / disarm, Filtered / Raw (the PC's setting), clear, how it works
   const H=huMenuTexts(ja?'ja':'en');
   label(X,y0+10,H.title,{bold:true,size:30});
   choice(y0+60,H.arm,[{label:H.off,value:false},{label:H.on,value:true}],huLine.isArmed(),v=>huLine.setArmed(v));
   choice(y0+150,H.mode,[{label:H.filtered,value:HU_MODE_FILTERED},{label:H.raw,value:HU_MODE_RAW}],getHuMode(),v=>{setHuMode(v);menu.refresh()});
   label(X,y0+232,H.modeNote,{size:22,color:'#9fb3c3'});
   btn(X,y0+262,460,H.clear,false,()=>huLine.clear(),{size:30,disabled:!huLine.hasLine()});
   label(X+480,y0+298,huLine.hasLine()?H.hasLine+(ja?'あり':'yes'):H.none,{size:26,color:'#9fb3c3'});
   {let y=y0+390;H.help.forEach(tx=>{const ls=wrapMenuText(tx,MENU_W-2*X,z=>menu.measure(z,24));label(X,y,ls[0],{lines:ls,lh:30,size:24,color:'#9fb3c3'});y+=ls.length*30+16})}
  }else if(ui.tab===8){
   const v=selfCheck.view(); // self-check page (opened from 詳細)
   label(X,y0+10,v.title,{bold:true,size:30});let yy=y0+66;v.lines.forEach(l=>{const ls=wrapMenuText(l.text,MENU_W-2*X,t=>menu.measure(t,26));label(X,yy,ls[0],{lines:ls,lh:30,size:26,color:l.color});yy+=ls.length*30+12});
   btn(X,MENU_H-200,560,v.buttonLabel,v.running,()=>selfCheck.toggle(),{size:30});btn(X,MENU_H-100,260,L.back,false,()=>{ui.tab=4;menu.refresh()},{size:28});
  }else if(ui.tab===4){
   // the long lines wrap inside the menu width (' · ' separators) and the rows are stacked from y0+10, all above the first button row (y0+200);
   // a block too tall for that is scaled down (line height and font) instead of overlapping
   {const mw=MENU_W-2*X,rows=[[ui.fpsLine,26,'#cfe3f0'],[ui.sizeLine,24,'#cfe3f0'],[ui.placeLine,22,'#9fb3c3'],[ui.diagLine||ui.sampleLine,22,ui.diagLine?'#cfe3f0':'#9fb3c3'],[ui.autoLine,22,'#9fb3c3'],[ui.swapLine,22,'#ffd27a'],...vrCacheText(ja).split('\n').map(t=>[t,22,'#cfe3f0'])].filter(r=>r[0])
     .map(([text,size,color])=>({lines:wrapMenuText(text,mw,t=>menu.measure(t,size)),size,color,lh:Math.round(size*1.15)}));
    const {ys,scale}=stackMenuRows(rows.map(r=>({n:r.lines.length,lh:r.lh})),y0+10,y0+192);
    rows.forEach((r,i)=>label(X,ys[i],r.lines[0],{lines:r.lines,lh:Math.round(r.lh*scale),size:Math.round(r.size*scale),color:r.color}))}
   choice(y0+200,L.diag,L.dv.slice(0,3).map((t,i)=>({label:t,value:i})),settings.diag,v=>{settings.diag=v;applyQuality()});
   choice(y0+470,L.clsD,[{label:L.offOn[1],value:0},{label:L.offOn[0],value:1}],settings.clsDiag|0,v=>{settings.clsDiag=v;applyQuality()});
   choice(y0+560,L.refineL,L.refineV.map((t,i)=>({label:t,value:1-i})),settings.refine|0,v=>{settings.refine=v;applyQuality()});
   choice(y0+650,L.distD,[{label:L.offOn[1],value:0},{label:L.offOn[0],value:1}],settings.distDiag|0,v=>{settings.distDiag=v;applyQuality()});
   choice(y0+830,L.skipD,[{label:L.offOn[0],value:0},{label:L.offOn[1],value:1}],settings.skipDiag|0,v=>{settings.skipDiag=v;menu.refresh()}); // A/B of the exact creep skip (same picture, fewer fetches)
   choice(y0+380,L.editD,L.editDv.map((t,i)=>({label:t,value:i})),settings.editDiag|0,v=>{settings.editDiag=v;refreshEdits()});
   choice(y0+290,'',L.dv.slice(3).map((t,i)=>({label:t,value:i+3})),settings.diag,v=>{settings.diag=v;applyQuality()});
   btn(X,y0+740,520,SC.button,selfCheck.active,()=>{ui.tab=8;menu.refresh()},{size:28});
   if(parts.length){ // N0: the body / each part left out of the drawing (a diagnostic of what each costs; off at the start of every session, not saved)
    label(X,y0+956,ja?'描かない（診断）':'skip draw (diag)');const ps=parts.slice(0,7),items=[{t:ja?'本体':'body',on:n0.body,f:()=>{n0.body=!n0.body}},...ps.map(q=>({t:'u'+q.uid,on:n0.parts.has(q.uid),f:()=>{if(n0.parts.has(q.uid))n0.parts.delete(q.uid);else n0.parts.add(q.uid)}}))],bw=Math.min(160,(MENU_W-X-CX-(items.length-1)*8)/items.length);
    items.forEach((it,i)=>btn(CX+i*(bw+8),y0+920,bw,it.t,it.on,()=>{it.f();partLogEv('n0',n0Text());menu.refresh()},{size:22}))}
   {const on=(settings.boxDiag|0)===0;btn(X+540,y0+740,MENU_W-2*X-540,(ja?'内容ボックス ':'content box ')+(on?L.offOn[1]:L.offOn[0]),on,()=>{settings.boxDiag=on?1:0;refreshContentBox();menu.refresh()},{size:26})} // diagnostic: オフ = the full data box as the proxy
  }
  return w;
 });
 let lastT=0;const tmpS=new THREE.Vector3(); // scroll: previous frame time, parent scale
 const color=new THREE.Color(),tmpP=new THREE.Vector3(),tmpQ=new THREE.Vector3(),tmpN=new THREE.Vector3(),tmpE=new THREE.Vector3(),tmpE2=new THREE.Vector3(),tmpD=new THREE.Vector3();
 // GPU time per pass (EXT_disjoint_timer_query_webgl2, when offered) and JS
 // time per frame, averaged over the fps window
 const gl=renderer.getContext();let timerExt=null; // request the extension only after makeXRCompatible
 const pending=[],sums={vol:0,main:0,js:0},counts={vol:0,main:0,js:0},ctrl={vol:0,main:0,direct:0,lowMain:0},ctrlN={vol:0,main:0},drawDiag=createDrawDiagnostics();let sizes='';
 const maxPendingTimers=13;
 let autoHz=null,autoEpoch=0,autoTimer=false,offscreenFrame=-1,volFrame=-1,volTime=0,interimFrame=-1,skipTimerFrame=-1;
 let timerGap=-Infinity; // an incomplete sample remains relevant until older queries drain
 const noteTimerGap=frame=>{if(autoTimer)timerGap=Math.max(timerGap,frame)};
 // Complete timings enter the window in which main becomes available, even
 // when volume was ready earlier. Invalidate on a control generation change,
 // not merely on the 500 ms boundary (that would censor slower frames).
 const resetAutoWindow=(now,invalidate)=>{
  if(invalidate){autoEpoch++;volFrame=-1;timerGap=-Infinity}
  autoAt=now;autoFrames=0;ctrl.vol=ctrl.main=ctrl.direct=ctrl.lowMain=0;ctrlN.vol=ctrlN.main=0;
 };
 const syncAutoTiming=(hz,now)=>{
  const enabled=!!timerExt&&!VRES[settings.vres];
  if(hz===autoHz&&enabled===autoTimer)return;
  autoHz=hz;autoTimer=enabled;resetAutoWindow(now,true);
 };
 const timed=(kind,fn)=>{
  if(kind==='vol'){
   offscreenFrame=frameNo; // mark even if this pass cannot get a query
   // Leave room for main too. Otherwise with one slot freeing per frame,
   // volume can consume it indefinitely and no complete pair is measured.
   if(autoTimer&&interimFrame!==frameNo&&pending.length+2>maxPendingTimers)skipTimerFrame=frameNo;
  }
  const started=performance.now();
  if(!timerExt){fn();drawDiag.submit(kind,performance.now()-started);return}
  if(pending.length>=maxPendingTimers||skipTimerFrame===frameNo){if(interimFrame!==frameNo)noteTimerGap(frameNo);fn();drawDiag.submit(kind,performance.now()-started);return}
  const q=gl.createQuery();
  if(!q){if(interimFrame!==frameNo)noteTimerGap(frameNo);fn();drawDiag.submit(kind,performance.now()-started);return}
  let begun=false,ended=false;
  try{
   gl.beginQuery(timerExt.TIME_ELAPSED_EXT,q);begun=true;fn();gl.endQuery(timerExt.TIME_ELAPSED_EXT);ended=true;
   pending.push({q,kind,epoch:interimFrame===frameNo?-1:autoEpoch,frame:frameNo,low:offscreenFrame===frameNo});
  }catch(e){
   if(interimFrame!==frameNo)noteTimerGap(frameNo);
   try{if(begun&&!ended)gl.endQuery(timerExt.TIME_ELAPSED_EXT)}catch(cleanup){console.error('[VR] timing query end:',cleanup)}
   try{gl.deleteQuery(q)}catch(cleanup){console.error('[VR] timing query disposal:',cleanup)}
   throw e;
  }
  drawDiag.submit(kind,performance.now()-started);
 };
 const pollTimers=()=>{
  while(pending.length){
   const {q,kind,epoch,frame,low}=pending[0];
   if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))break;
   // Disjoint is read-to-clear. Dropping only the first result could admit
   // other invalid timings from this batch (including the paired main pass).
   if(gl.getParameter(timerExt.GPU_DISJOINT_EXT)){
    if(volFrame>=0)noteTimerGap(volFrame);
    for(const p of pending){if(p.epoch===autoEpoch)noteTimerGap(p.frame);gl.deleteQuery(p.q)}
    pending.length=0;volFrame=-1;break;
   }
   pending.shift();const ns=gl.getQueryParameter(q,gl.QUERY_RESULT);gl.deleteQuery(q);
   if(!Number.isFinite(ns)||ns<0){if(epoch===autoEpoch)noteTimerGap(frame);continue}
   const ms=ns/1e6;sums[kind]+=ms;counts[kind]++;if(dedicatedBench)dedicatedBenchGpu(kind,ms,frame,low);
   if(epoch!==autoEpoch||!autoTimer)continue;
   // FIFO: low frames need their own volume AND main. Never charge an
   // orphan pass from a full queue, failed query, or earlier frame.
   if(volFrame>=0&&volFrame!==frame){noteTimerGap(volFrame);volFrame=-1}
   if(kind==='vol'){volFrame=frame;volTime=ms;continue}
   if(low&&volFrame!==frame){noteTimerGap(frame);continue}
   if(low){ctrl.vol+=volTime;ctrlN.vol++;ctrl.lowMain+=ms}else ctrl.direct+=ms;
   ctrl.main+=ms;ctrlN.main++;volFrame=-1;
  }
 };
 const avg=k=>counts[k]?(sums[k]/counts[k]).toFixed(1):'–';
 // Only for the optional probe/screenshot: app-owned state must survive
 // a failure even though their call sites catch it and continue the XR loop.
 const restoreAfterAuxDraw=()=>{
  const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
  const xr=renderer.xr.enabled,auto=renderer.autoClear,cc=renderer.getClearColor(new THREE.Color()),alpha=renderer.getClearAlpha();
  return ()=>{try{renderer.setRenderTarget(target,face,mip)}finally{
   renderer.xr.enabled=xr;renderer.autoClear=auto;renderer.setClearColor(cc,alpha);
  }};
 };
 // screenshot: the left eye's view rendered again at full resolution into
 // an offscreen target (menu and controller rays hidden), read back as PNG
 const takeScreenshot=()=>{
  const sub=renderer.xr.getCamera().cameras[0];if(!sub||!mesh)return;
  const v=sub.viewport,W=1600,H=Math.max(1,Math.round(W*v.w/Math.max(1,v.z)));
  const restore=restoreAfterAuxDraw(),hidden=[menu.mesh,badge,sliceToast.mesh,help.mesh,hist.group,huLine.panel,ev?.mesh,wheel.mesh,pointWheel.mesh,edgeArrow.mesh,...ctlHints.groups(),...controllers.map(c=>c.userData.ray)].filter(o=>o&&o.visible);
  const matBefore=mesh.material,aux=[pair,...parts].filter(q=>q?.mesh&&q?.rayMesh).map(q=>[q,q.mesh.material,q.mesh.visible,q.mesh.renderOrder,q.rayMesh.visible,q.nDraw,q.nFl]);
  let px;
  const rt=new THREE.WebGLRenderTarget(W,H);
  try{
   hidden.forEach(o=>{o.visible=false});{const fk=cls4On?'full4':'full',sc=segCutSet(fk,true),pb=sc?null:partBodySet(fk);mesh.material=pb?pb.vars[pb.k]:(sc?.vars||variants)[fk]}; /* an earlier change: while a part is out, its cut as on screen */pairRender(false);partRender(false);/* the partner draws directly too (the next frame sets its own material again) */ // the full variant of the data in use (VRL_CLS4 with four stored segments)
   renderer.xr.enabled=false;renderer.setRenderTarget(rt);renderer.setClearColor(vt.passthrough?0x000000:BG,vt.passthrough?0:1);renderer.clear();renderer.render(scene,sub);
   px=new Uint8Array(W*H*4);renderer.readRenderTargetPixels(rt,0,0,W,H,px);
  }finally{
   mesh.material=matBefore;hidden.forEach(o=>{o.visible=true});
   for(const [q,mat,vis,order,ray,draw,fl] of aux){q.mesh.material=mat;q.mesh.visible=vis;q.mesh.renderOrder=order;q.rayMesh.visible=ray;q.nDraw=draw;q.nFl=fl}
   try{restore()}finally{rt.dispose()}
  }
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;const cx=cv.getContext('2d'),img=cx.createImageData(W,H);
  for(let y=0;y<H;y++)img.data.set(px.subarray((H-1-y)*W*4,(H-y)*W*4),y*W*4);
  cx.putImageData(img,0,0);
  const d=new Date(),pad=n=>String(n).padStart(2,'0'),name='vrl-'+(vt.passthrough?'ar':'vr')+'-'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'-'+pad(d.getHours())+pad(d.getMinutes())+pad(d.getSeconds())+'.png';
  cv.toBlob(b=>{if(b)shots.push({name,url:URL.createObjectURL(b)})},'image/png');
  ui.flash=L.shotDone+' ('+(shots.length+1)+')';ui.flashUntil=performance.now()+3000;menu.refresh();for(const c of controllers)pulse(c,0.5,40);
 };
 // lazy follow: a board moves back in front once the head
 // has turned well away or it is far off; returns the new 'moving' state
 const lazyFollow=(m,target,moving,hold)=>{
  // the boards sit 50 deg out (vr-layout.js): it follows only past FOLLOW_ANGLE of head turn, or when the head moved FOLLOW_DIST nearer / farther / up / down
  tmpD.subVectors(m.position,head);tmpD.y=0;tmpE.subVectors(target,head).setY(0);const rm=tmpD.length(),rt=tmpE.length();
  const ang=rm>1e-3&&rt>1e-3?tmpD.angleTo(tmpE):0;
  if(ang>FOLLOW_ANGLE||Math.abs(rm-rt)>FOLLOW_DIST||Math.abs(m.position.y-target.y)>FOLLOW_DIST)moving=true;
  if(moving&&!hold){m.position.lerp(target,0.08);m.lookAt(head);if(m.position.distanceTo(target)<0.01)moving=false}
  return moving;
 };
 // samples per pixel: the loop-count diagnostic drawn to a 48×48
 // target from the left eye once a second while 詳細 is open, averaged over
 // the covered pixels (8-bit: steps of 4 samples)
 // the same variants without VRL_REGIONS (sharing the uniforms), built on first use by the analysis bench
 let plain=null;
 const plainSets=()=>{if(!plain){const base=material.clone();base.uniforms=material.uniforms;base.defines=volumeDefines(false,!!material.defines?.VRL_CHILDREN);const vars=materialVariants(base);plain={vars,ray:rayVariantsOf(vars)}}return plain};
 // the VRL_CLS4 twin of each variant while four stored segments are drawn through the combined texture
 const variantKey=()=>{const u=material.uniforms,k=!(u.distInCls.value>0&&u.useCls.value>0)||(settings.diag|0)?'full':u.planeCount.value===0?'noEvents':'combined';return cls4On?k+'4':k};
 const probeTarget=new THREE.WebGLRenderTarget(48,48,{depthBuffer:false}),probePx=new Uint8Array(48*48*4);let probe=null,probeReq=null;
 // render-scale state (vr-render-scale.js), preallocated: cap = data-resolution cap, cover = covered px (both eyes), ppv / ppvFar = screen px per voxel
 // (centre / far corner, smaller eye), eff = the volume scale in use, per = periphery factor of the offscreen foveation (1 = off)
 const drawRects=new Int32Array(16);
 // Reuse Three's ordinary same-material submission within one eye. The
 // boxes borrow the volume geometry and shader; only each scissor differs.
 let ringScene=null;
 const ringScissor=new THREE.Vector4();
 const submitRing=(target,sub,n)=>{
  if(!ringScene){
   const ringBatchScene=new THREE.Scene();ringBatchScene.matrixWorldAutoUpdate=false;
   for(let j=0;j<16;j+=4){
    const q=new THREE.Mesh(rayMesh.geometry,rayMesh.material);
    q.matrixAutoUpdate=false;q.matrixWorldAutoUpdate=false;q.frustumCulled=false;q.renderOrder=j;
    if(j)q.onBeforeRender=r=>{
     const t=r.getRenderTarget();
     t.scissor.fromArray(drawRects,j);r.setScissor(t.scissor);
    };
    ringBatchScene.add(q);
   }
   ringScene=ringBatchScene;
  }
  const batch=ringScene;
  try{
   for(let j=0;j<4;j++){
    const q=batch.children[j];q.visible=j*4<n;
    q.geometry=rayMesh.geometry;q.material=rayMesh.material;q.layers.mask=rayMesh.layers.mask;q.matrixWorld.copy(rayMesh.matrixWorld);
   }
   target.scissor.fromArray(drawRects);
   renderer.getScissor(ringScissor);
   renderer.setRenderTarget(target);
   try{renderer.render(batch,sub)}
   finally{
    // setScissor also writes the default logical rectangle. Restore both
    // that and the last target's physical rectangle, including on errors.
    try{renderer.setScissor(ringScissor)}finally{renderer.setRenderTarget(target)}
   }
  }finally{
   // Relinquish borrowed references even if setup or restoration throws.
   for(const q of batch.children){q.material=null;q.geometry=null}
  }
 };
 const rs={cap:1,cover:0,outside:0,ring:0,ppv:0,ppvFar:0,eff:1,per:1,split:1e9,low:false,w:0,h:0,eyes:0},rsHalf=[1,1,1],rsDims=[1,1,1],rsEyes=[{},{}],rsBoxV={c:[0,0,0],h:[1,1,1]},rsEyes2=[{},{}],rsBoxV2={c:[0,0,0],h:[1,1,1]},rsHalf2=[1,1,1],rsDims2=[1,1,1],cmpHalf=[1,1,1],rsAcc={cover:0,outside:0,ring:0,need:0},rsFov=[[0,0,0,0,1],[0,0,0,0,1]];
 const qualityReadout=()=>(ja?'描画中: ':'drawing: ')+qualityText({auto:!VRES[settings.vres],modeF:VRES[settings.vres]||aq.level,eff:rs.eff,periphery:rs.per},ja)+(rs.cover>0&&Number.isFinite(rs.ppv)?(ja?' · 1ボクセル ':' · voxel ')+rs.ppv.toFixed(1)+' px':'');
 const PERI_MAX=Math.max(...FOVEA_K.filter(k=>k<1)),INV_ATT=[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT];
 const newLowTarget=(w,h)=>new THREE.WebGLRenderTarget(w,h,{depthBuffer:true,depthTexture:new THREE.DepthTexture(w,h),minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter}); // the volume pass writes depth; the composite samples it (24 bit, nearest)
 // the targets are made once per session at full size and cleared once right away (the GPU allocates them now, not on the first f < 1 frame)
 const touchTarget=(t,checked=false)=>{
  const prev=renderer.getRenderTarget(),wasXr=renderer.xr.enabled,cc=renderer.getClearColor(new THREE.Color()),ca=renderer.getClearAlpha();
  renderer.xr.enabled=false;
  try{
   t.scissorTest=false;renderer.setRenderTarget(t);
   if(checked&&(!gl.getParameter(gl.FRAMEBUFFER_BINDING)||gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE||
    gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE)!==gl.TEXTURE||
    gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE)!==gl.TEXTURE))return false;
   renderer.setClearColor(0x000000,0);renderer.clear(true,true,false);return true;
  }catch(e){
   if(!checked)throw e; // optional low/periphery allocation must not abort the whole XR frame
   return false;
  }finally{
   try{renderer.setRenderTarget(prev)}finally{renderer.xr.enabled=wasXr;renderer.setClearColor(cc,ca)}
  }
 };
 const optionalTarget=(t,w,h)=>{
  try{if(t)t.setSize(w,h);else t=newLowTarget(w,h)}catch{t?.dispose();return null}
  if(touchTarget(t,true))return t;
  t.dispose();return null;
 };
 // Remember failed sizes as well: a fallback frame does not retry an allocation under the same pressure.
 let triedW=0,triedH=0,triedPeriW=0,triedPeriH=0;
 const ensureLowTargets=(w,h)=>{
  if(triedW!==w||triedH!==h){
   triedW=w;triedH=h;lowTarget=optionalTarget(lowTarget,w,h);
   if(!lowTarget){ // a peripheral atlas cannot be used on its own
    periTarget?.dispose();periTarget=null;
    // A new primary-size failure ends the old peripheral attempt, including a null target.
    triedPeriW=0;triedPeriH=0;
   }
  }
  if(!lowTarget)return;
  if((FOVEA_K[settings.foveation|0]??1)<1){const pw=Math.ceil(w*PERI_MAX),ph=Math.ceil(h*PERI_MAX);
   if(triedPeriW!==pw||triedPeriH!==ph){triedPeriW=pw;triedPeriH=ph;periTarget=optionalTarget(periTarget,pw,ph)}
  }
 };
 // clear only the used corner (cw x ch) of a full-size target; invalidating first tells a tiled GPU (Quest) not to load the old contents
 const ctScBox={c:[0,0,0],h:[0,0,0]},ctScEye={},ctScRects=new Int32Array(4),offscreenClearBefore=new THREE.Color();
 const clearCorner=(t,cw,ch)=>{t.scissor.set(0,0,Math.min(t.width,cw),Math.min(t.height,ch));t.scissorTest=true;renderer.setRenderTarget(t);try{gl.invalidateFramebuffer(gl.FRAMEBUFFER,INV_ATT)}catch{}renderer.clear(true,true,false)};
 const detailsReadback=createDetailsReadback(gl);let detailsProbeData=null,detailsProbeTask=null,detailsProbeDeadline=0,detailsProbePolls=0;
 // An immersive session can remain visible even when its HTML document is hidden.
 const detailsProbeVisible=()=>{const state=session.visibilityState;return (state??document.visibilityState)!=='hidden'};
 const detailsProbeLive=()=>!frameFault&&running?.session===session&&detailsProbeVisible()&&ui.open&&ui.tab===4;
 const measureSamples=(interactive=false)=>{
  if(!mesh||!material||!rayMesh||interactive&&(!detailsProbeLive()||detailsReadback.pending||gl.isContextLost()))return;
  const sub=renderer.xr.getCamera().cameras[0]||camera,restore=restoreAfterAuxDraw(),d0=material.uniforms.diag.value,m0=rayMesh.material,w0=rayMesh.matrixWorld.clone();
  const pairRay=pair?.rayMesh,pairRayOn=pairRay?.visible;
  try{
   material.uniforms.diag.value=5;renderer.xr.enabled=false;renderer.setRenderTarget(probeTarget);renderer.setClearColor(0x000000,0);renderer.clear();
   scene.updateMatrixWorld();rayMesh.matrixWorld.copy(mesh.matrixWorld);{const vk0=variantKey(),sc=diagAn.noRegion?null:segCutSet(vk0),pb=diagAn.noRegion||sc?null:partBodySet(vk0);rayMesh.material=pb?pb.rays[pb.k]:(diagAn.noRegion?plainSets().ray:sc?.rays||rayVariants)[vk0]}
   // The probe measures the primary's volume only.
   if(pairRay)pairRay.visible=false;renderer.render(volScene,sub);
   if(interactive){
    renderer.setRenderTarget(probeTarget);
    if(detailsReadback.start()){
     detailsProbeData=P;detailsProbeDeadline=performance.now()+250;detailsProbePolls=0;
     // Even a signaled PBO copy can use IPC; no harvest in the XR callback.
     detailsProbeTask=setTimeout(tickDetailsReadback,16);
    }
   }else renderer.readRenderTargetPixels(probeTarget,0,0,48,48,probePx);
  }finally{
   if(pairRay)pairRay.visible=pairRayOn;rayMesh.material=m0;rayMesh.matrixWorld.copy(w0);material.uniforms.diag.value=d0;
   restore();
  }
  if(!interactive)publishProbe(probePx);
 };
 const publishProbe=px=>{
  // R = samples (8-bit: steps of 4), G = ray ended by a hit, B = share of the path skipped by jumps; means over the covered pixels
  let sum=0,hit=0,skip=0,n=0;for(let i=0;i<px.length;i+=4)if(px[i+3]>0){sum+=px[i]/255*1024;hit+=px[i+1]/255;skip+=px[i+2]/255;n++}
  // also the p95 / max of the samples per ray (the slow tail of the rays) and the covered probe pixels
  let p95=0,mx=0;if(n){const r=[];for(let i=0;i<px.length;i+=4)if(px[i+3]>0)r.push(px[i]);r.sort((a,b)=>a-b);p95=Math.round(r[Math.min(n-1,Math.ceil(0.95*n)-1)]/255*1024);mx=Math.round(r[n-1]/255*1024)}
  probe=n?{samples:sum/n,hit:hit/n,skip:skip/n,p95,max:mx,px:n}:null;
  ui.sampleLine=probe?L.samples+probe.samples.toFixed(0)+L.samplesNote:'';
 };
 const cancelDetailsProbe=()=>{
  if(detailsProbeTask!==null){clearTimeout(detailsProbeTask);detailsProbeTask=null}
  detailsProbeData=null;detailsReadback.cancel();
 };
 const cancelHiddenDetailsProbe=()=>{if(!detailsProbeVisible())cancelDetailsProbe()};
 document.addEventListener('visibilitychange',cancelHiddenDetailsProbe);
 startupAdd(()=>document.removeEventListener('visibilitychange',cancelHiddenDetailsProbe));
 session.addEventListener('visibilitychange',cancelHiddenDetailsProbe);
 startupAdd(()=>session.removeEventListener('visibilitychange',cancelHiddenDetailsProbe));
 const tickDetailsReadback=()=>{
  detailsProbeTask=null;
  if(!detailsReadback.pending)return;
  try{
   if(!detailsProbeLive()||detailsProbeData!==P||gl.isContextLost()||performance.now()>=detailsProbeDeadline||detailsProbePolls>=8){cancelDetailsProbe();return}
   detailsProbePolls++;
   const px=detailsReadback.poll();
   if(px){publishProbe(px);menu.refresh()}
   // At most eight non-blocking polls; a blocked or hidden session needs no XR RAF to release the probe.
   if(detailsReadback.pending){
    if(detailsProbePolls<8)detailsProbeTask=setTimeout(tickDetailsReadback,16);
    else cancelDetailsProbe();
   }
  }catch(e){cancelDetailsProbe();console.warn('[VR] Details probe readback:',e)}
  finally{if(!detailsReadback.pending)detailsProbeData=null}
 };
 // Register only on Three's XR loop once setSession succeeds: the r186
 // renderer wrapper would also restart Window RAF after sessionstart,
 // rendering the last XR cameras outside an XRFrame on hosts that deliver both.
 const tickVrUploads=()=>{const tq=performance.now();segCutDropUnused();uploadQueue.tick();if(swapOwn&&uploadQueue.pending)ownNote('uploadTick',tq)};
 // An exception from the main renderer can leave Three's already-cleared XR
 // target incomplete; r186 has already scheduled the next XR callback.
 // Do not submit more frames from a renderer that failed or lost its context.
 let frameFault='';
 const stopForFrameFault=(reason,error)=>{
  if(frameFault||running?.session!==session)return;
  frameFault=reason;rateProbe?.cancel('frame-fault');console.error('[VR] '+reason,error);
  // Let timed() unwind its active query and let Three finish the callback.
  queueMicrotask(()=>{
   if(running?.session!==session)return;
   void session.end().catch(e=>{if(e?.name!=='InvalidStateError')console.error('[VR] session shutdown after frame fault:',e)});
  });
 };
 const onRenderContextLost=e=>{clearChildPrefix();stopForFrameFault('context-lost',e)};
 const ordinaryVolumeAncestry=o=>{
  for(;o;o=o.parent){if(!o.matrixAutoUpdate||!o.matrixWorldAutoUpdate)return false;if(o===scene)return !scene.parent}
  return false;
 };
 const renderMain=()=>{
  try{renderer.render(scene,camera)}
  catch(e){stopForFrameFault('render-failed',e);throw e}
 };
 const renderXrFrame=(xrTs,xrFrame)=>{
  if(frameFault||!ownsSession())return;
  selfCheck.tick(xrTs); // XR frame time -> self-check frame intervals
  ltMark('frame');xrTiming.tick(xrTs);
  {const fr=vrSaveGate.frame,nf=performance.now(),dtf=nf-fr.last;fr.last=nf;fr.live=true;if(dtf>0&&dtf<500){fr.fast=fr.fast?fr.fast*0.75+dtf*0.25:dtf;fr.slow=fr.slow?fr.slow*0.98+dtf*0.02:dtf}if((fr.n++&127)===0)fr.target=1000/Math.max(30,targetRate()||72)} // the frame time the saves are paced by (vrCalm)
  frameGaps.tick(performance.now()); // the gap between two XR frames (the longest one during a data switch is read on the device)
  // Without a viewer pose Three does not bind this frame's XR images.
  // Keep the callback counters and uploads to our own textures, not any
  // scene draws or probes that could use a stale XR attachment.
  const hasViewerPose=poseOk(xrFrame);
  sectionCadence.observe(vrSaveGate.frame.last,hasViewerPose&&document.visibilityState!=='hidden'&&session.visibilityState==='visible');
  partTrackHeld(xrTs,hasViewerPose?xrFrame:null,viewerPoseRef);
  if(!hasViewerPose){if(dedicatedBench)dedicatedBench.missing++;invalidateZoomWarning();frameNo++;lastT=performance.now();tickVrUploads();return}
  if(probeReq&&!selfCheck.measuring){const q=probeReq;if(q.stage===0){q.stage=1;try{measureSamples();q.out=probe?{mean:+probe.samples.toFixed(1),p95:probe.p95,max:probe.max,hit:+probe.hit.toFixed(3),skip:+probe.skip.toFixed(3),px:probe.px}:null}catch(e){console.warn(e)}}else{probeReq=null;q.res(q.out)}} // never inside a measured window
  if(ui.probeOnOpen){ui.probeOnOpen=false;if(ui.open&&ui.tab===4&&!selfCheck.measuring){try{measureSamples(true)}catch(e){console.warn(e)}menu.refresh()}} // (setMenuOpen)
  const js0=performance.now(),frameHz=targetRate()||72;syncAutoTiming(frameHz,js0);if(timerExt)pollTimers();
  const dt=lastT?Math.min(0.05,(js0-lastT)/1000):0;lastT=js0;
  readHead();frameNo++;
  if(!poseAt)poseAt=frameNo;
  tickVrUploads(); // the next slices of the GPU uploads of a data switch (a few ms at most; nothing queued = nothing done)
  if(!menuPlaced&&poseAt)placeMenuNow();
  if(placePending&&poseAt){placePending=false;if(swapPlace){swapPlace=false;placeAllFront()}else{markFront();bringVolumeFront()}; // a switched data is placed from the FRONT of the session (not where the head looks now)
   if(oversizeNote(realLongMm(),language))flashMsg(ja?'30cm超のため30cmに縮小・固定（拡大縮小不可）':'Over 30 cm: fitted to 30 cm, locked',12000);ui.placeLine=(ja?'初期配置: 姿勢取得 フレーム ':'placed: pose at frame ')+poseAt+(ja?' / 配置 フレーム ':' / placed at frame ')+frameNo+(ja?' / 頭の高さ ':' / head height ')+head.y.toFixed(2)+' m';if(ui.tab===4)menu.refresh()}
  // lazy follow: move back in front once the head has turned well away
  if(ui.open&&settings.menuMode===0&&!menuHeld){computeMenuTarget();menuMoving=lazyFollow(menu.mesh,menuTarget,menuMoving,!!dragging)}
  help.mesh.visible=(settings.help|0)>0||!!tutVr; // with the tutorial on the board is shown
  if(ev){ev.mesh.visible=(settings.help|0)>0&&!!evSlide;if(ev.mesh.visible&&!evPlaced&&poseAt)placeEvNow()} // the mission board follows the help setting (it was a part of the help board); placed once;: follows the head with help=Follow (below) the head
  if(tutVr&&!tutBad){try{tutVr.update(performance.now())}catch(e){tutFail(e);help.refresh()}}
  { // the 3D guides: the controller's button (blinking ring + moving arrow), the direction arrow at the edge of the view towards the menu while it is out of view, the arrow over the menu's button
   const tn=performance.now(),okT=tutVr&&!tutBad,sb=okT?tutVr.stepBoard():null;ctlHints.update(tn,okT?tutVr.controllerHint():null);
   let es=null;if(sb==='menu'&&!(okT&&tutVr.stepFree())&&menuPlaced&&ui.open&&poseAt){menu.mesh.getWorldPosition(lookV);const bs=boardSide(headGaze.x,headGaze.z,headLeft.x,headLeft.z,lookV.x-head.x,lookV.z-head.z);if(bs&&edgeArrowShown(bs.deg))es={show:true,side:bs.side,head,gaze:headGaze,left:headLeft}}
   edgeArrow.update(tn,es);boardArrow.update(tn,sb==='menu'&&ui.open&&ui.tab===10&&menu.mesh.visible&&tutMenuRect?{rect:tutMenuRect.rect,from:tutMenuRect.from,W:MENU_W,H:MENU_H,widthM:MENU_WIDTH}:null);
  }
  {const eb=tutVr&&!tutBad?tutVr.entryBoard():null,pl=0.45+0.55*(0.5+0.5*Math.cos(performance.now()/1000*4*Math.PI)); // 2 Hz blink
   glowHelp.visible=eb==='help';glowMenu.visible=eb==='menu';if(eb){const m=(eb==='help'?glowHelp:glowMenu).material;m.opacity=pl}} // the board the entry guidance points at blinks
  if(help.mesh.visible&&!helpPlaced&&poseAt)placeHelpNow();
  if(help.mesh.visible&&settings.help===1&&!helpHeld){computeHelpTarget();helpMoving=lazyFollow(help.mesh,helpTarget,helpMoving,false)}
  if(ev&&ev.mesh.visible&&evPlaced&&settings.help===1&&!evHeld){computeEvTarget();evMoving=lazyFollow(ev.mesh,evTarget,evMoving,false)} // the mission board follows the head like the help board (the same setting, the same rule)
  if(!huPlaced&&poseAt&&huLine.panel.visible)placeHuNow(); // shown before the first pose (rare): placed once the pose is there; never follows the head after that
  if(hist.isOpen){if(!histPlaced&&poseAt)placeHistNow();histRun();histAxisFollow();hist.update(js0);releaseHistWaiters()}else if(shadeHist.busy)releaseHistWaiters(); // the auto shading pass goes on (it waits for XR frames like the board's).: no allocation; the board only on data / range change (567: histRun starts a pass when the data or the shown segments changed).: fixed where placed (no follow); the waiting histogram pass goes on after this frame
  zoomHandFrame=js0;handIn.frame(js0);zoomHandFrame=-1; // hands only: the filtered / delayed ray, tracking loss, wrist menu, fingertips.: before the two-hand scale (it reads the palm anchors: this frame's, not last frame's)
  if(zoomWaitRelease&&zoomInputsNeutral())zoomWaitRelease=false;
  if(twoHand&&!zoomWaitRelease&&!zoomWarning)holder.scale.setScalar(pinchScale(twoHand.s0,twoHand.d0,handDist(),realLongMm(),zoomLimit()));
  const benchMotion=benchTurn();
  partPose(); // an earlier change: the part's own pose (nothing without a part)
  pairPose(); // a pair: the partner's own pose (a grip moves one dataset, the other stays where it is in the room); the frames put on it go with it. Nothing without a partner
  if(benchMotion)benchPlacePlane();
  for(let k=flying.length-1;k>=0;k--){const f=flying[k],o=f.pl.obj,r=flyStep({pos:o.position,v:f.v,age:f.age},dt);o.position.set(r.pos.x,r.pos.y,r.pos.z);f.age=r.age;f.pl.mat.opacity=r.opacity;f.pl.handle.material.opacity=r.opacity;if(f.pl.tg){f.pl.tg.mat.opacity=r.opacity;f.pl.tg.lab.material.opacity=r.opacity}if(r.done){disposePlane(f.pl);flying.splice(k,1)}} // the thrown frame flies on and fades
  for(const pl of planes)applyFrameScale(pl); // the section square is capped at 1.5x its design size (36 cm), the number tag at 1x (3.4 cm), above the default 16.5 cm display
  {const lm=realLongMm(),max=zoomLimit(),lim=scaleLimits(lm,max);
   if(max!==undefined||(lm>0&&!bench.active&&!anBench.active)){const cs=clampScale(holder.scale.x,lm,max);if(cs!==holder.scale.x)holder.scale.setScalar(cs)} // initial placement, restored or any other out-of-range scale
   scaleTag.mesh.visible=!!(mesh&&vrHalfExt&&lm>0);
   if(scaleTag.mesh.visible){scaleTag.setText(magnificationText(realMagnification(holder.scale.x,lm),language)+(lim.locked?'\n'+(lm<=max*1000+1e-6?(ja?'実寸で固定':'Actual size, locked'):zoomCapLabel(max)+(ja?'で固定':' locked')):''));readHead();scaleTag.place(holder,vrHalfExt,head);scaleTag.setOcclusion(occlusionGpu(),GHOST_ALPHA)}
   if(ui.open&&(ui.tab===10||ui.tab===0)){const k=holder.scale.x+'|'+lm+'|'+lim.locked+'|'+max,now=performance.now();if(k!==scaleMenuKey&&now-scaleMenuAt>90){scaleMenuKey=k;scaleMenuAt=now;menu.refresh()}}} // the 拡大率 slider (knob and text) follows a scale changed by the pinch, 実寸, 正面に戻す or a data switch // the tag follows 「ラベルの隠れ方」: 実際に隠す = hidden behind the volume (faint ghost), 薄くする = on top as before
  let tutHov=-1,hover=-1,scroll=0,scrollHeld=false,undoLit=false,histHov=null;const hoverIds=new Set();
  if(sliceToast.until&&performance.now()>sliceToast.until){sliceToast.until=0;sliceToast.mesh.visible=false}
  badge.visible=!(wheelOwner&&wheelOwner===leftHand()); // the cue hides while the left hand's ring is open
  const fHide=framesHidden();
  for(const c of controllers){
   // this hand's candidates (the press uses the values of the previous frame: c.userData.res); a section's plane is not a candidate
   // (only its thin frame band and number tag), so it can no longer take the laser from what is behind it
   const rOff=!handIn.rayOn(c),bd=rOff?noHits:histAxis===c?histAxisBd:boardHits(c),h=bd.menu,hh=bd.help,rh=bd.wheel||bd.pwheel,board=h||hh||bd.hist||bd.undoBtn||bd.hu||bd.ev||bd.wrist||(rh&&rh.slot!==null?rh:null),ray=c.userData.ray,nowF=performance.now();
   if(bd.undoBtn)undoLit=true;
   if(bd.wrist)handIn.hover(bd.wrist.slot);
   let tab=null,pt=null,mlb=null,band=null,vh=null,sh=null,gl=null,vp2=null,sp2=null,pth=null;
   const selOk=!!(section.on&&section.selected&&!draggedBy(section.selected,c)),anyOk=section.on&&planes.some(p=>!draggedBy(p,c));
   if(!board&&!rh&&!rOff){
    const cachedBody=bd.bodyPick;
    const vis=section.on&&!fHide?planes.filter(p=>!draggedBy(p,c)):[]; // frames hidden (thumbstick click held): no tag, band or glass for the laser
    tab=tabHit(c,vis);
    setRay(c);pt=vpMarkers.pick(raycaster.ray.origin,raycaster.ray.direction,isHand(c.userData.source)?HAND_PICK_TOL:0);mlb=vpMeasure.pickLabel(raycaster.ray.origin,raycaster.ray.direction);
    if(pair?.markers){const p2=pair.markers.pick(raycaster.ray.origin,raycaster.ray.direction,isHand(c.userData.source)?HAND_PICK_TOL:0);if(p2&&(!pt||p2.distance<pt.distance))pt=p2;const m2=pair.measure.pickLabel(raycaster.ray.origin,raycaster.ray.direction);if(m2&&(!mlb||m2.distance<mlb.distance))mlb=m2} // the partner's points and distance labels: the nearer wins
    if(analysisOn()&&(pins.size||px.cards().size))mlb=nearerLabel(mlb,pickPin(raycaster.ray.origin,raycaster.ray.direction,c.userData.pinRes||=makePinRes()));
    for(const p of vis){const bn=frameBandHit(c,p);if(bn&&(!band||bn.t<band.t))band=bn}
    if(vis.length)gl=glassHit(c,vis); // the empty inside of a frame: counts only when nothing else is hit (resolveTriggerTarget)
    if(surfaceActive()||labelMode()||anyOk){vh=cachedBody===undefined?volumeHit(c):cachedBody;c.userData.vhFrame=frameNo} // in 断面 mode too, to tell "laser on the 3D object" (no section grab) from empty space
    if(!surfaceActive()&&selOk){sh=sectionPointOf(c);c.userData.secFrame=frameNo}
    if(parts.length){const ph=partHitOf(c);if(ph){const vb=surfaceActive()||labelMode()||anyOk?vh:cachedBody===undefined?volumeHit(c):cachedBody,v0=vp2&&(!vb||vp2.distance<vb.distance)?vp2:vb;if(!v0||ph.distance<v0.distance)pth=ph}} // an earlier change: the laser meets a part taken out (also one a hand holds, the holding hand's laser too: only the grip's start, partGripStart, leaves a held part out); where it is nearer than the body's / the partner's hit (the partner's rule: the nearer one wins) the laser ends on it
    if(pair?.on){ // stage 3: the laser meets the partner's box too (its own candidates; c.userData.volHit / secHit stay the primary's: the HU line and the grips read them)
     if(surfaceActive()||labelMode()||anyOk)vp2=px.hit(c);
     if(!surfaceActive()&&selOk)sp2=px.sec(c);
    }
   }
   c.userData.partHit=pth;c.userData.volHit=vh;c.userData.secHit=sh;c.userData.pairHit=vp2;c.userData.helpHit=!!hh;c.userData.evHit=!!bd.ev;c.userData.histHit=!!bd.hist;c.userData.wristOn=!!bd.wrist; // a hand's fist on the wrist menu does not grab
   if(bd.hist&&!histHov&&histAxis!==c)histHov=histTargetOf(bd.hist); // the grab target under a laser is lit
   const vx=pth||(vp2&&(!vh||vp2.distance<vh.distance)?vp2:vh),sx=sp2&&(!sh||sp2.distance<sh.distance)?sp2:sh; // the nearer of the two volumes' hits is what the laser meets
   // how much nearer than the plane the object surface must be to hide it (0.75 voxel in world metres: the surface march and the plane meet at a cut face)
   let occEps=1e-4;if(vx&&(sx||tab)&&vrHalfExt&&vrDims&&mesh?.parent){const vs=voxelSize(vrHalfExt,vrDims);mesh.getWorldScale(tmpSs);occEps=0.75*Math.min(vs[0]*tmpSs.x,vs[1]*tmpSs.y,vs[2]*tmpSs.z)}
   // under 「実際に隠す」 a number tag the tissue covers (the frame is not drawn there) is not there for the laser or the trigger: the tag is picked before everything else (resolveTriggerTarget), so
   // it needs this tissue test (the frame band already loses to a nearer tissue hit by distance). Unless the frame is held (then it is lit and drawn on top).
   if(tab&&vx&&!draggedBy(tab.pl,null)&&tagBehindTissue(occlusionGpu(),tab.t,vx.distance,occEps))tab=null;
   // a pinned card the tissue covers (not drawn under 「実際に隠す」) is not there for the laser, unless it is held or it is an embedded card (translucent, drawn on top)
   if(mlb&&mlb.pin&&vx&&!(c.userData.lblDrag&&c.userData.press)&&!pins.get(mlb.id)?.trans&&tagBehindTissue(occlusionGpu(),mlb.distance,vx.distance,occEps))mlb=null;
   // 断面 mode: the laser on a part taken out (nearer than the selected plane's hit) records on the part's surface voxel, as 表面 does: that call resolves in the surface rule; the body's 断面 rule (the plane) is as before
   const partRec=!!pth&&vx===pth&&!!pth.voxel&&vrPointMode!=='surface'&&!analysisOn()&&!(sx&&sx.distance<=pth.distance+occEps);
   // where a moved point would land (the current mode's rule): the surface voxel (a part's too, in 断面 mode as well) or the selected section's voxel
   const placement=surfaceActive()||partRec?(vx&&vx.voxel?vx:null):(sx&&sx.voxel&&!(vx&&vx.distance<sx.distance-occEps)?sx:null);c.userData.placement=placement; // a plane behind the object surface is not a place to put a point
   const res=rOff||rh&&!board&&wheelOwner!==c&&pw?.c!==c?{kind:'none',ref:null}:resolveTriggerTarget({board:board?bd:null,ringOwnOpen:wheelOwner===c||pw?.c===c,ringHighlight:c.userData.ringHl??null,moving:!!c.userData.moving,placement,tab,point:pt,mlabel:mlb,band,glass:gl,tissue:vx,plane:sx,occludeEps:occEps,mode:partRec?'surface':vrPointMode,analysis:analysisOn(),canDrag:anyOk&&!fHide&&(surfaceActive()||labelMode()||!vx)});
   c.userData.res=res;const hovPt=res.kind==='point'&&!measureOtherData(res.ref.id)?res.ref.id:null;if(hovPt)hoverIds.add(hovPt); // while a distance is made, a point of the OTHER dataset of a pair does not light (it cannot be the end)
   if(!c.userData.press&&!c.userData.drag&&!huLine.isDragging()){const hpz=c.userData.hoverPulse||=createHoverPulse({debounceMs:HAPTIC.hover.debounceMs});if(hpz.update(hovPt,nowF))pulse(c,HAPTIC.hover.amp,HAPTIC.hover.ms)}
   updatePress(c,nowF);updateFistDrag(c); // a fist holding a section (hands only: drag.fist)
   // velocity record for the throw (from the press on, so a quick flick right after the drag starts still has samples); a grip / two-hand gesture restarts it and rules the throw out.
   // the dragged FRAME's centre in world metres (after updatePress moved it this frame), stamped with the frame time; before the drag starts, the frame the press may drag
   // (it stands still then, so the record has no jump when the drag starts). The controller is recorded beside it only for the debug readout.
   {const dg=c.userData.drag,pr=c.userData.press,fv=c.userData.fv||=createVelocityTracker(),fh=c.userData.fvHand||=createVelocityTracker(),fp=dg?dg.pl:pr?pr.dragPl:null;
    if(twoHand||grabbing.size){fv.reset();fh.reset();if(dg)dg.volTouched=true}else if(fp){fp.obj.getWorldPosition(tmpFv);fv.push(js0,tmpFv);c.getWorldPosition(tmpFv);fh.push(js0,tmpFv)}
    if(dg&&planes.includes(dg.pl))(dg.oov||=createOutOfViewTracker()).update(js0,!dg.volTouched&&sectionOutOfView(dg.pl))}
   {const ld=c.userData.lblDrag;if(ld&&c.userData.press){setRay(c);const o=raycaster.ray.origin,q=raycaster.ray.direction;tmpRc.set(o.x+q.x*ld.dist+ld.grab.x,o.y+q.y*ld.dist+ld.grab.y,o.z+q.z*ld.dist+ld.grab.z);if(ld.pin){if(!ld.moved&&!ld.done&&tmpRc.distanceTo(ld.pos0)>(isHand(c.userData.source)?HAND_LABEL_MOVE_M:0.008))ld.moved=true;if(ld.moved&&!ld.done)dragPin(ld.id,tmpRc)}else (isPairId(ld.id)?pair?.measure:vpMeasure)?.dragLabel(ld.id,tmpRc)}} // the grabbed label follows the laser
   const ref=res.ref,dist=board?board.distance:rh?rh.distance:(ref&&(res.kind==='point'||res.kind==='mlabel'||res.kind==='section'||res.kind==='record'||res.kind==='label'||res.kind==='move'||res.kind==='tissue')?(ref.t??ref.distance):null);
   const busy=!!c.userData.drag,rec=res.kind==='record'||res.kind==='move',cur=!busy&&rec&&!!ref?.voxel,curSurf=cur&&(surfaceActive()||!!ref.part),curSec=cur&&!curSurf; // a part's record in 断面 mode: the cursor sits on the part's surface voxel
   const hc=laserColorOf(c),dot=c.userData.dot;ray.material.color.setHex(hc);dot.material.color.setHex(hc);dot.visible=dist!=null&&!cur&&!busy;
   // a ring is drawn without depth (depthTest:false, renderOrder 7) after the laser, so it covered the laser's last part and its end dot:
   // the laser looked as if it went on behind the ring. While this laser ends on a ring, the laser and the dot are drawn after it, on top.
   // the volume writes depth now, so a laser that ends on something drawn without a depth test INSIDE the volume (a point, a distance label, a section frame) would be cut at the tissue surface: those are on top too
   {const top=!!rh||res.kind==='point'||res.kind==='mlabel'||res.kind==='section'||!!bd.hu;ray.renderOrder=dot.renderOrder=bd.hu?11:top?8:0;ray.material.depthTest=dot.material.depthTest=!top} // on the HU live panel (renderOrder 10, no depth test) the laser and its dot are drawn after it
   if(isHand(c.userData.source)){if(bd.wrist){ray.renderOrder=dot.renderOrder=8;ray.material.depthTest=dot.material.depthTest=false}if(!c.visible)dot.visible=false} // a hand: on the wrist menu (renderOrder 7, no depth test) the laser is on top; no end dot while its tracking is lost
   if(dist!=null){ray.scale.z=dist;ray.material.opacity=1;setRay(c);raycaster.ray.at(dist,dot.position);if(h){const i=menu.hit(h.uv);if(i>=0)hover=i}if(hh){const i=help.hit(hh.uv);if(i>=0)tutHov=i}}
   else{ray.scale.z=0.6;ray.material.opacity=0.6}
   ray.userData.setLook(settings.laserStyle);ray.visible=!rOff;if(rOff)dot.visible=false; // a hand's laser: 指差し not pointing = none; 標準 / 指差し / a controller: this line and dot
   if(curSurf)placeSurfCursor(c,ref);else if(curSec)placeSecCursor(c,ref);else surfCursors[controllers.indexOf(c)].set(null);
   // thumbstick Y (xr-standard axes[3], up is negative), dead zone 0.15, squared response; both hands add up
   const ay=c.userData.source?.gamepad?.axes?.[3]||0,am=Math.abs(ay);if(am>0.15)scrollHeld=true;if(am>0.15&&!c.userData.stickLock&&wheelOwner!==c&&pw?.c!==c)scroll+=Math.sign(ay)*((am-0.15)/0.85)**2;
   {const ws=c.userData.wristScroll;if(ws){if(!isHand(c.userData.source)||!handIn.wristShown||!section.on||!section.selected||!wristScrollKeep(ws.id,bd.wrist?handIn.wristId(bd.wrist.slot):null,handIn.grabbing(c)))c.userData.wristScroll=null;else{scrollHeld=true;scroll+=ws.sign*wristScrollGain(nowF-ws.t0)}}} // a hand holding 断面 ＋／－ on the wrist menu = the stick up / down
   if(dragging?.c===c){setRay(c);const hh=raycaster.intersectObject(menu.mesh,false)[0];if(hh)menu.drag(dragging.i,hh.uv)}
   // a held ＋ / − (menuHold): repeats while the laser stays on that button and the menu is open; the step grows from 10 to 100 (value-step.js createStepHold)
   {const mh=c.userData.menuHold;if(mh){let on=false;if(ui.open&&menu.mesh.visible){setRay(c);const hm=raycaster.intersectObject(menu.mesh,false)[0];on=!!hm&&menu.hit(hm.uv)===mh.i}
    if(!on)c.userData.menuHold=null;else{const d=mh.st.update(performance.now()),w=d?menu.widget(mh.i):null;if(w?.hold){w.hold(d);menu.refresh()}}}}
   // xr-standard buttons: 4 = A/X, 5 = B/Y the section
   if(isHand(c.userData.source)){empFrame(c,nowF);const dp=c.userData.dpPend;if(dp&&nowF>=dp.at){c.userData.dpPend=null;recordPoint(c,dp.hit)}} // the empty-space pinch; the record of a short pinch on a section once the double-pinch window has passed
   const bt=c.userData.source?.gamepad?.buttons;
   const axEv=(c.userData.axPress||=createButtonPress()).update(!!bt?.[4]?.pressed,nowF);
   if(axEv==='short')onAxShort(c);else if(axEv==='long')onAxLong(c);
   // thumbstick click (button 3, either hand; free in VR:), short / hold like A/X: a SHORT press (released before FRAME_HIDE_MS) makes the slice transparent / back to the slider's value (ui.sliceClear; with NO section at all, or the sections hidden (B/Y: section.on false), it shows / hides the regions' colours (regionColorOff; settings.stickShort 0, the default) or the label cards (labelsHidden; stickShort 1) instead;
   // settings.sliceOpacity is not touched); HOLDING it TOGGLES the section frames (outline, tag, hover fill, arrow; c.userData.hideFrames,: it stays after the release; the clipping stays), a hold fires no slice toggle.
   // In an AR session the same click is also the double press of the view switch: the two short presses toggle twice (net: unchanged) and the second one switches the view
   // the hold is a toggle (toggleFramesHidden), not 'hidden while held'. While it is held a ring fills at the laser's tip (the dot / the default tip), in the laser's colour, and the toggle fires when it is full; released early: the ring goes, nothing else.
   {const tc=!!bt?.[3]?.pressed,ev=(c.userData.tcPress||=createButtonPress({longMs:FRAME_HIDE_MS})).update(tc,nowF);
    if(ev==='short'&&(!planes.length||!section.on)){if((settings.stickShort|0)===1)toggleLabelsHidden(c);else toggleRegionColor(c)}
    else if(ev==='short')toggleSliceClear(c);
    else if(ev==='long')toggleFramesHidden(c);
    const emL=!!c.userData.empOn&&!c.userData.emp.right&&!c.userData.emp.hid; // a hand: the left empty-space pinch is held (the same ring, the same toggle)
    const hf=(c.userData.tcHold||=createHoldTracker({longMs:FRAME_HIDE_MS,showMs:HOLD_RING_SHOW_MS})).update(tc||emL,nowF),hrg=c.userData.holdRing;
    if(hf===null)hrg.hide();else{readHead();if(dist!=null)tmpHr.copy(dot.position);else{tmpHr.set(0,0,-0.6);c.localToWorld(tmpHr)}hrg.show(hf,hc,tmpHr,HOLD_RING_RADIUS*Math.max(HOLD_RING_MIN_DIST,dist??0.6));hrg.group.lookAt(head)}}
   if(vt.canToggle&&(c.userData.vtDbl||=createDoublePress()).update(!!bt?.[VIEW_TOGGLE_BUTTON]?.pressed,nowF))toggleView(c); // AR: double press of the thumbstick click (button 3)
   updateRings(c,nowF,bd);
   // the thumbstick (axes 2 / 3) only feeds the recording gate; its click (button 3) is handled above (short = slice clear, or the labels when no section; hold = frames)
   c.userData.gate.update(c.userData.source?.gamepad?.axes?.[2]||0,ay,performance.now());
   // B/Y: short press shows / hides the sections, long press adds one
   const b=!!bt?.[5]?.pressed||!!c.userData.vB,nowB=performance.now(); // a hand's empty-space pinch (right) is this button
   if(b&&!c.userData.bDown){c.userData.bAt=nowB;c.userData.bLong=false;c.add(ring);ring.visible=true}
   if(b&&!c.userData.bLong){const f=Math.min(1,(nowB-c.userData.bAt)/LONG_PRESS);ringGeo.setDrawRange(0,Math.max(2,Math.round(f*33)));
    if(f>=1){c.userData.bLong=true;ring.visible=false;if(planes.length>=MAX_PLANES){pulse(c,0.15,30);ui.flash=L.maxPlanes;ui.flashUntil=nowB+2000;menu.refresh()}else{addPlane(c);pulse(c,0.6,50)}}}
   if(!b&&c.userData.bDown){if(ring.parent===c)ring.visible=false;if(!c.userData.bLong&&!c.userData.vCancel)setSection(!section.on)}
   if(!b)c.userData.vCancel=false;c.userData.bDown=b;
  }
  huLine.update(js0); // after the controller loop (it reuses that loop's hits): the HU line's pick / sampling (while the trigger is held) and its mesh
  menu.setHover(hover);help.setHover(tutHov);
  if(hist.isOpen)hist.setAxisHover(histAxis?null:histHov); // the lit grab target (none while an end is dragged: that one is lit by the panel)
  if(undoBtn.mesh.visible){const nowU=performance.now();if(!secUndo.peek(nowU))undoBtn.hide();else undoBtn.update(secUndo.remainingMs(nowU)/FLING_UNDO_MS,undoLit)}
  flingDbg?.update(performance.now()); // debug readout hides after FLING_DEBUG_MS
  // faint label of what each laser points at (not when that result is already pinned); pinned labels follow the volume
  {snFrame=undefined;const on=labelMode()&&!diagAn.noLabels;if(on||pins.size||analysisRegions.some(r=>r.label)||hasChildLabels()||pair?.on)readHead();anBenchTick();
   for(const c of controllers){const u=c.userData,ph=on&&!u.partHit&&u.pairHit&&(!u.volHit||u.pairHit.distance<u.volHit.distance)?u.pairHit:null,hit=on?(u.partHit||ph||u.volHit):null;if(ph)(u.hrids||(u.hrids=[])).length=0;hoverCards(c,hit,ph?u.hrids:hitLabelRids(hit,regionList,childByKey,u.hrids||(u.hrids=[])));
    if(ph&&ph.id){const e=pair.regionList[ph.id-1],pp=e&&px.primaryOf(pair,e);if(pp)u.hrids.push(pp.id)}} // stage 3: the laser on the partner's result lights the primary's result of the same bone (atlas ID): its card glows, and the highlight reaches both volumes' tables (the partner's own side highlights the primary too) // the partner's result under the laser: its own card (hit.pr), nothing of the primary lights
   pinGlow.clear();for(const x of controllers){const u=x.userData,rs=u.res,blocked=rs?.kind==='mlabel'||(u.lblDrag&&u.press)||wheelOwner===x||pw?.c===x;for(const rid of u.hrids){const g=glowRid(on,x.visible!==false,rid,blocked);if(g)pinGlow.add(g)}} // the shown result (and, where one covers it, the child) under a laser makes its own label glow (a few Set ops per frame, no allocation); not while that hand is on / holds a card (that one is lit by pinLit) or has its quick / point ring open
   pinLit.clear();pinHeld.clear();for(const x of controllers){const r=x.userData.res;if(r&&r.kind==='mlabel'&&r.ref?.pin)pinLit.add(r.ref.id);const ld=x.userData.lblDrag;if(ld?.pin&&x.userData.press){pinLit.add(ld.id);if(ld.moved&&!ld.done)pinHeld.add(ld.id)}}
   {const hh=[],hc=[],pinOk=analysisOn();for(const x of controllers){const r=x.userData.res,ld=x.userData.lblDrag;let pin=0;if(pinOk){if(r&&r.kind==='mlabel'&&r.ref?.pin)pin=r.ref.id;if(ld?.pin&&x.userData.press)pin=ld.id} // the pinned card the laser is on / holds (priority over the volume); only in the analysis state
     let hover=0,hoverC=0;for(const rid of x.userData.hrids)if(rid>0)hover=rid;else hoverC=rid; // the shown result (and the child) under the laser on the volume (pinned or not: the card may not be shown for a pinned one, the body still lights). Overlap: both light
     hh.push({key:x,pin:pin>0?pin:0,hover:pin<0?0:hover}); // the laser on a child's card lights that child, not the result behind it (as the laser on a result's card lights that result alone)
     if(childList.length)hc.push({key:x,pin:pin<0?pin:0,hover:pin>0?0:hoverC})} // no child segments: no child tracker work
    setRegionHighlight(hlTracker.update(hh,true),childList.length?hlChildTracker.update(hc,true):0)}
   syncPins();for(const lb of pins.values()){lb.glow=!pinLit.has(lb.rid)&&pinGlow.has(lb.rid);if(lb.glow!==lb.glowLine)lineGlow(lb)} // glowing = under a laser and not already lit as a card (a flag read by placeLabel / the line colour; the thin rule treats a glowing card like a lit one: never thinned; the depth / cover rules treat it like any card: hidden by the body or a part nearer to the head)
   {const occ=occlusionGpu();if(occ&&pins.size){const now=performance.now();embedInputs(now);embBudget=EMB_PER_FRAME;pinSettled=pinSettle.step(holder.scale.x,now)}for(const lb of pins.values()){lb.lit=pinLit.has(lb.rid);embedLabel(lb,occ,pinHeld.has(lb.rid));placeLabel(lb)}thinPins(occ);for(const lb of pins.values())pinOcclusion(lb,lb.lit||lb.glow);syncAnchorDots(occ)}px.pins()}
  // thumbstick scroll: the selected plane along its own normal, same world speed fixed in the scaled holder or held
  if(!scrollHeld)scrollAfterBench=undefined;
  if(scrollAfterBench&&(!planes.includes(scrollAfterBench)||!scrollAfterBench.obj.visible))scrollAfterBench=null;
  const sp=scrollAfterBench===undefined?section.selected:scrollAfterBench;
  if(section.on&&sp&&scroll&&dt&&!controllers.some(c=>c.userData.drag?.pl===sp)){
   const wasBench=bench.active;
   if(wasBench){
    cancelSceneBenchOnPoseChange();
    // Keep targeting the original frame until all scroll inputs are neutral.
    // A removed diagnostic frame consumes the gesture; it never retargets to a real section.
    scrollAfterBench=section.on&&planes.includes(sp)&&sp.obj.visible?sp:null;
   }
   if(!wasBench||scrollAfterBench){
   const hOld=parts.length?partHolderNow(sp):null,ps=sp.obj.parent?sp.obj.parent.getWorldScale(tmpS).x||1:1,sx0=sp.obj.position.x,sy0=sp.obj.position.y,sz0=sp.obj.position.z;sp.obj.translateX(-scroll*SCROLL_SPEED*dt/ps);if(!sweepOn)emit('section-scroll'); // tutorial signal (at most one per 400 ms: tutorial-signal.js)
   if(vrHalfExt){const cc=intoBox(clampPlaneCenter,sp.obj.position,qRot(sp.obj.quaternion,{x:1,y:0,z:0}),planeOwnerPair(sp));sp.obj.position.set(cc.x,cc.y,cc.z);
    if(pair?.on&&planeOwnerNow(sp)!==!!sp.own)sp.obj.position.set(sx0,sy0,sz0);
    if(parts.length){const hNew=partHolderNow(sp),own=planePart(sp);if(!partScrollKeeps(own,hOld,hNew))sp.obj.position.set(sx0,sy0,sz0);else if(hNew!==own){sp.px=sp.obj.position.x;sp.py=sp.obj.position.y;sp.pz=sp.obj.position.z}}}
   }
  }
  // Highlight the outline only, using the same plane colour under focus and hold.
  const glowPl=r=>r?.kind==='section'?r.ref?.pl:(r?.kind==='record'&&r.ref?.plane?section.selected:null); // a record on the selected section's plane glows like a section
  if(section.on){const glowBy=new Set();
   for(const c of controllers){const pr=c.userData.press,pl=c.userData.drag?.pl||glowPl(pr?.res);if(pl)glowBy.add(pl)}
   for(const c of controllers){const rr=c.userData.res,nr=handIn.reach(c),pl=glowPl(rr)||(nr?.kind==='section'?nr.ref:null);if(pl)glowBy.add(pl)}
   const occF=occlusionGpu();for(const pl of planes){const lit=glowBy.has(pl);pl.glow.visible=lit&&!fHide;pl.glass.visible=false;pl.frameLine.visible=!fHide;pl.handle.visible=!fHide;if(pl.tg){pl.tg.inner.visible=!fHide;pl.tg.lab.visible=!fHide}pl.lit=pl.glow.visible;
   // under 「実際に隠す」 the part of the frame (outline, arrow, tag) behind tissue is not drawn (no ghost); lit = the laser is on its band / tag, or it is held (the glow shows): then all of it is on top
   const dTest=frameDepthTest(occF,lit);pl.mat.depthTest=dTest;pl.handle.material.depthTest=dTest;if(pl.tg){pl.tg.mat.depthTest=dTest;pl.tg.lab.material.depthTest=dTest}pl.glass.material.depthTest=frameDepthTest(occF,false);
   pl.aOp=arrowFade(pl.aOp,lit||performance.now()<pl.aFlash,dt);pl.amat.opacity=pl.aOp}} // the arrow fades in while the plane is lit / grabbed (gc), out otherwise
  const st=section.on?(controllers.some(c=>c.userData.drag)?L.stHeld:L.stFixed):L.stNone;
  if(mesh&&st!==ui.status){ui.status=st;menu.refresh()}
  if(material){
   const u=material.uniforms;
   // planes in the volume's object space. 'near': the normal is flipped so
   // the eye is on the removed side; 'one side': the plane's chosen side
   // stays removed wherever the viewer goes
   let n=0,cutBits=0;
   pairCutBits=0;
   for(const q of parts){q.secBits=0;q.secCut=0} // an earlier change: the sections each part holds this frame (bit i = section i)
   if(section.on){
    // These queries already update each relevant ancestry before reading a
    // matrix. Leave controllers with externally managed matrices on the old
    // full update, and leave the renderer's final scene update untouched.
    let localSectionMatrices=!pair?.on&&ordinaryVolumeAncestry(mesh);
    for(let i=0;i<planes.length&&localSectionMatrices;i++)
     if(!ordinaryVolumeAncestry(planes[i].obj)||(!planes[i].target&&planes[i].part))localSectionMatrices=false;
    if(!localSectionMatrices)scene.updateMatrixWorld();
    tmpE.copy(head);mesh.worldToLocal(tmpE);
    const pOn=!!pair?.on;if(pOn){pair.mesh.updateWorldMatrix(true,false);tmpE2.copy(head);pair.mesh.worldToLocal(tmpE2)} // the eye in the partner's own space (the 'near side' cut)
    for(const pl of planes){
     if(pOn&&!pl.target&&!bench.active&&pl.undoPairGen!==pair.job.gen){const o=planeOwnerNow(pl);if(o!==!!pl.own)setPlaneOwner(pl,o)} // the ONE place the holder of a section is decided (from the earlier holder and which box the frame's centre is in)
     if(parts.length){ // an earlier change: the holder of a frame is the body or a part that is out (decided here, every frame, from the frame's centre); a part's frame is written to that part's own uniforms in its own space, the body's entry is parked, as a partner's frame is
      const po=pl.obj.position,hq=pl.target?null:!bench.active&&pl.px!==undefined&&(pl.px!==po.x||pl.py!==po.y||pl.pz!==po.z)?partHolderNow(pl):planePart(pl); // judged again only when the frame has moved (a drag, a scroll, a part carrying it); a part cut out over a frame does not take it
      if(!bench.active){pl.px=po.x;pl.py=po.y;pl.pz=po.z;pl.part=hq;}
      if(hq){
       pl.obj.getWorldPosition(tmpP);tmpN.set(1,0,0).transformDirection(pl.obj.matrixWorld);
       tmpQ.copy(tmpP).add(tmpN);hq.mesh.worldToLocal(tmpP);hq.mesh.worldToLocal(tmpQ);tmpN.subVectors(tmpQ,tmpP).normalize();
       tmpEq.copy(head);hq.mesh.worldToLocal(tmpEq);
       if(settings.cut===2){if(pl.side<0)tmpN.negate()}else if(tmpN.dot(tmpEq)-tmpN.dot(tmpP)>0)tmpN.negate(); // the same sides as the body's: the eye is on the removed side, or the plane's chosen side
       pl.arrow.visible=arrowShown(settings.cut,pl.cut,pl.aOp)&&!fHide;pl.arrow.scale.x=-pl.side;
       u.cutPlanes.value[n].set(1,0,0,PLANE_PARK_W);if(pOn)pairPl[n].set(1,0,0,PLANE_PARK_W);hq.u.cutPlanes.value[n].set(tmpN.x,tmpN.y,tmpN.z,tmpN.dot(tmpP));hq.secBits|=1<<n;if(pl.cut&&settings.cut)hq.secCut|=1<<n;
       n++;continue;
      }
     }
     const own=pOn&&planeOwnerPair(pl),M=own?pair.mesh:mesh,E=own?tmpE2:tmpE;
     pl.obj.getWorldPosition(tmpP);tmpN.set(1,0,0).transformDirection(pl.obj.matrixWorld);
     tmpQ.copy(tmpP).add(tmpN);M.worldToLocal(tmpP);M.worldToLocal(tmpQ);tmpN.subVectors(tmpQ,tmpP).normalize();
     if(settings.cut===2){if(pl.side<0)tmpN.negate()}else if(tmpN.dot(E)-tmpN.dot(tmpP)>0)tmpN.negate();
     pl.arrow.visible=arrowShown(settings.cut,pl.cut,pl.aOp)&&!fHide;pl.arrow.scale.x=-pl.side;
     const cutOn=!!(pl.cut&&settings.cut);
     if(own){u.cutPlanes.value[n].set(1,0,0,PLANE_PARK_W);pairPl[n].set(tmpN.x,tmpN.y,tmpN.z,tmpN.dot(tmpP));if(cutOn)pairCutBits|=1<<n}
     else{u.cutPlanes.value[n].set(tmpN.x,tmpN.y,tmpN.z,tmpN.dot(tmpP));if(pOn)pairPl[n].set(1,0,0,PLANE_PARK_W);if(cutOn)cutBits|=1<<n}
     n++;
    }}
   if(parts.length)n=partSecFinish(n,bench.noSection); // an earlier change: the parts' own counts; the body keeps the numbers up to the last frame it holds (nothing without a part)
   if(bench.noSection){n=0;cutBits=0}
   u.planeCount.value=n;u.planeCut.value=cutBits;u.capOn.value=settings.cap?1:0;u.ctShade.value=settings.ctShade?1:0;u.ctShadeBright.value=ctBrightOf(settings.ctShadeBright);u.ctShadeContrast.value=ctContrastOf(settings.ctShadeContrast);u.sliceOpacity.value=section.on&&!bench.noSection&&!ui.sliceClear&&sliceReady()?settings.sliceOpacity:0;
   // slice at 0 % (slider 0 OR cleared by the thumbstick click / double pinch): the segments' region only (sliceSegOnly), drawn through the slice path at opacity 1 (the shader sets the fill's own opacity); see sliceDrawState
   {const d=sliceDrawState({on:section.on&&!bench.noSection&&sliceReady(),clear:ui.sliceClear,opacity:settings.sliceOpacity,tint:settings.sliceTint,ctShade:settings.ctShade});u.sliceSegOnly.value=d.segOnly;u.sliceOpacity.value=d.opacity}
   u.sliceTint.value=+settings.sliceTint||0;
   u.sliceWindow.value.set(vrWindow.c,Math.max(1,vrWindow.w));u.sliceAir.value=Number.isFinite(+settings.sliceAir)?+settings.sliceAir:DEFAULTS.sliceAir;
   // the rebuild steps first, then the shown set as the shader sees it = the shown segments within the texture's safe mask (a
   // segment just shown appears once its alpha is uploaded; the jumps stay on, no interim without them); refreshContentBox reads it after
   const shadeData=shadeDataRange(); // the data's actual min..max (the shading ranges are cut to it)
   comboTick();refreshCombo();
   partBakeFrame(); // n734: the baked cut: guard / build / switch, after the combined texture's state of this frame is known (nothing without a part)
   // (held: shown segments none of which is in that mask yet, a swap: the old ones stay until the first step of the rebuild is uploaded)
   const slotKeys=gpuSegmentOrder(),vis=comboShaderMask(),sh=shownMask(),held=sh&&!(sh&vis)?vis:0;
   for(let i=0;i<4;i++){
    const key=slotKeys[i],seg=segmentState[key];
    u.segA.value[i].set(seg?.min||0,seg?.max||0,1,(held>>i&1)||(vis>>i&1)&&segAvail(seg)&&segMode[key]!==2?1:0);if(shadeMM[2*i]!==(seg?.min||0)||shadeMM[2*i+1]!==(seg?.max||0)){shadeMM[2*i]=seg?.min||0;shadeMM[2*i+1]=seg?.max||0;if(seg&&histP)shadeAuto.request([key])} // the data was bound (shadeMM reset) or this slot's threshold changed: its auto shading range is computed again
    color.set(seg?.color||'#ffffff');u.segC.value[i].set(color.r,color.g,color.b,segMode[key]===1?1:0);const mat=MATERIALS[materialKey(seg?.material)];u.segM.value[i].set(mat.ambient,mat.spec,mat.shininess,0);{const sr=segmentShadeRange(key,shadeData);u.ctShadeRange.value[i].set(sr.lower,sr.upper)} // the segment's shading range
   }
   if(segCut.requestedMask)segCutStageEarly(u,slotKeys,sh); // only previous exact field; no copy on allocation frame
   refreshContentBox();
   hideTick(vis,sh); // the visible-content field and hideVMode (after the shown set of the frame is known; before the skip bits read the busy flag)
   skipTick(); // after the shader's shown set of the frame is set
   segCutTick(); // selective section: the cut side's field and the segCut uniforms (nothing while no section has a target)
   pairFrame(); // the partner (no-op without a pair): after the primary's planes / slice state / shown set of this frame
   partFrame(); // an earlier change: the part (no-op without one): after the shown set of this frame is written
  }
  benchTick();
  {const nowH=performance.now();if(nowH-vpHiddenAt>=100)updateHidden(nowH);
   let previewArg=null;for(const x of controllers)if(x.userData.moving){const mp=x.userData.placement;previewArg={id:x.userData.moving.id,voxel:mp&&!!mp.pair===isPairId(x.userData.moving.id)?mp.voxel||null:null};break}
   lblLit.clear();for(const x of controllers){const r=x.userData.res;if(r&&r.kind==='mlabel'&&r.ref&&!r.ref.pin)lblLit.add(r.ref.id);if(x.userData.lblDrag&&!x.userData.lblDrag.pin&&x.userData.press)lblLit.add(x.userData.lblDrag.id)} // the label the laser is on stays lit while it is grabbed
   // the active section = the selected one while sections are on, as the shader's plane (object space, unit normal, same index as planes)
   let secPl=null;if(section.on&&section.selected&&material&&!bench.noSection&&!planeOwnerPair(section.selected)){const i=planes.indexOf(section.selected);if(i>=0&&i<material.uniforms.planeCount.value){const q=material.uniforms.cutPlanes.value[i];if(q.w!==PLANE_PARK_W)secPl={x:q.x,y:q.y,z:q.z,w:q.w}}}
   if(parts.length&&section.on&&section.selected&&planePart(section.selected))secPl=null; // an earlier change: the selected section is a part's (the body's entry for it is parked): the markers' on / off-section emphasis and perpendicular are the body's and have no part's plane to read
   vpMarkers.update({fingerprint:vrFp,dims:vrDims,halfExt:vrHalfExt,mesh:mesh?.parent?parts.length?partMarkMesh:mesh:null,head,hidden:vpHidden,section:secPl,selectedId:vpSel,hover:hoverIds,preview:previewArg,occlusion:occlusionGpu()});
   const msId=getMeasureStart(),mh=msId&&measureHintHand?.id===msId&&measureHintHand.c.visible!==false?measureHintHand.c:null; // the hint floats above the controller that placed the start point
   if(mh){mh.updateWorldMatrix(true,false);mh.getWorldPosition(tmpHintHand)}
   vpMeasure.update({fingerprint:vrFp,dims:vrDims,halfExt:vrHalfExt,mesh:mesh?.parent?mesh:null,partMeshOf:mesh?.parent&&parts.length?partMeshOfLocal:null,head,spacing:vrSpacing,warn:!!spacingNote(),startId:getMeasureStart(),hint:measureHint(),gaze:headGaze,handPos:mh?tmpHintHand:null,now:nowH,preview:previewArg,lit:lblLit,hidden:vpMeasHidden,occlusion:occlusionGpu()});
   const pt2=pair;if(pt2?.markers){ // stage 3: the partner's points and distances (its own store, its own box; nothing is judged hidden on the CPU for them: the GPU depth does it, or they are always drawn)
    const mesh2=pt2.on&&pt2.mesh.parent?pt2.mesh:null;let secP2=null;if(mesh2&&section.on&&section.selected&&!bench.noSection&&planeOwnerPair(section.selected)){const i=planes.indexOf(section.selected);if(i>=0&&i<pt2.u.planeCount.value){const q=pt2.u.cutPlanes.value[i];secP2={x:q.x,y:q.y,z:q.z,w:q.w}}}
    pt2.markers.update({fingerprint:pt2.fp,dims:pt2.srcDims,halfExt:pt2.halfExt,mesh:mesh2,head,hidden:null,section:secP2,selectedId:vpSel,hover:hoverIds,preview:previewArg,occlusion:occlusionGpu()});
    pt2.measure.update({fingerprint:pt2.fp,dims:pt2.srcDims,halfExt:pt2.halfExt,mesh:mesh2,head,spacing:pt2.spacing,warn:!!spacingNote(),startId:pt2.store.getMeasureStart(),hint:measureHint(),gaze:headGaze,handPos:null,now:nowH,preview:previewArg,lit:lblLit,hidden:null,occlusion:occlusionGpu()});
   }}
  // data-resolution cap (vr-render-scale.js): the volume box projected with each eye's camera gives the covered pixels and the screen
  // pixels per voxel; the render scale is capped where every voxel still gets PPV_CENTER (centre) / PPV_FAR (far corner) pixels. Decided every
  // frame, so a zoom or a step towards the volume changes it at once (no ramp). In every mode, 100 % included (100 % = full data detail).
  let xrCam=null;
  if(mesh&&material){
   renderer.xr.updateCamera(camera);xrCam=renderer.xr.getCamera();
   const cams=xrCam.cameras,u=material.uniforms;
   if(cams.length){
    mesh.updateWorldMatrix(true,false);rsHalf[0]=u.halfExt.value.x;rsHalf[1]=u.halfExt.value.y;rsHalf[2]=u.halfExt.value.z;rsDims[0]=u.texDims.value.x;rsDims[1]=u.texDims.value.y;rsDims[2]=u.texDims.value.z;
    const bH=u.boxH.value,bC=u.boxC.value;let rsBox=null;if(bH.x>0){rsBoxV.c[0]=bC.x;rsBoxV.c[1]=bC.y;rsBoxV.c[2]=bC.z;rsBoxV.h[0]=bH.x;rsBoxV.h[1]=bH.y;rsBoxV.h[2]=bH.z;rsBox=rsBoxV}
    let cov=0,outF=0,ringF=0,raw=CAP_MIN,ppv=Infinity,ppvFar=Infinity;
    // the partner of a sample pair is drawn in the same volume pass at the same scale: its covered pixels count in the ray budget too (addVolumeEye), measured on its own content box and grid. No partner: nothing below runs (one volume, as before)
    const pt2=pair&&pair.on&&pair.mesh.parent?pair:null;let rsBox2=null;
    if(pt2){const u2=pt2.u,h2=pt2.halfExt,bH2=u2.boxH.value,bC2=u2.boxC.value;pt2.mesh.updateWorldMatrix(true,false);rsHalf2[0]=h2[0];rsHalf2[1]=h2[1];rsHalf2[2]=h2[2];rsDims2[0]=u2.texDims.value.x;rsDims2[1]=u2.texDims.value.y;rsDims2[2]=u2.texDims.value.z;
     if(bH2.x>0){rsBoxV2.c[0]=bC2.x;rsBoxV2.c[1]=bC2.y;rsBoxV2.c[2]=bC2.z;rsBoxV2.h[0]=bH2.x;rsBoxV2.h[1]=bH2.y;rsBoxV2.h[2]=bH2.z;rsBox2=rsBoxV2}}
    for(const q of parts){if(!q.on||!q.mesh.parent)continue;q.mesh.updateWorldMatrix(true,false);const bH3=q.u.boxH.value,bC3=q.u.boxC.value,rb=q.rsBox;rb.c[0]=bC3.x;rb.c[1]=bC3.y;rb.c[2]=bC3.z;rb.h[0]=bH3.x;rb.h[1]=bH3.y;rb.h[2]=bH3.z} // an earlier change: each part's content box for the ray budget (none without parts)
    for(let i=0;i<cams.length&&i<2;i++){const sub=cams[i],v=sub.viewport,rsEye=rsEyes[i];
     eyeMetrics(mesh.matrixWorld.elements,rsHalf,rsDims,sub.matrixWorldInverse.elements,sub.projectionMatrix.elements,v.z,v.w,rsEye,rsBox); // on the content box
     cov+=rsEye.cover;if(rsEye.cover>0){raw=Math.max(raw,capFromPpv(rsEye.ppvCenter,rsEye.ppvFar));ppv=Math.min(ppv,rsEye.ppvCenter);ppvFar=Math.min(ppvFar,rsEye.ppvFar)}
     foveaRect(rsEye.cx,rsEye.cy,v.z,v.w,rsFov[i]);outF+=outsideFovea(rsEye,rsFov[i]);ringF+=ringFovea(rsEye,rsFov[i]);
     if(pt2){const e2=rsEyes2[i];eyeMetrics(pt2.mesh.matrixWorld.elements,rsHalf2,rsDims2,sub.matrixWorldInverse.elements,sub.projectionMatrix.elements,v.z,v.w,e2,rsBox2);
      rsAcc.cover=cov;rsAcc.outside=outF;rsAcc.ring=ringF;rsAcc.need=raw;addVolumeEye(rsAcc,e2,rsFov[i]);cov=rsAcc.cover;outF=rsAcc.outside;ringF=rsAcc.ring;raw=rsAcc.need} // the fovea rect is the eye's (the optical axis), not the volume's
     for(const q of parts){if(!q.on||!q.mesh.parent)continue;const e3=q.rsEyes[i];eyeMetrics(q.mesh.matrixWorld.elements,rsHalf,rsDims,sub.matrixWorldInverse.elements,sub.projectionMatrix.elements,v.z,v.w,e3,q.rsBox);rsAcc.cover=cov;rsAcc.outside=outF;rsAcc.ring=ringF;rsAcc.need=raw;addVolumeEye(rsAcc,e3,rsFov[i]);cov=rsAcc.cover;outF=rsAcc.outside;ringF=rsAcc.ring;raw=rsAcc.need} // an earlier change: every part, drawn in the same volume pass at the same scale, on its own content box
     rsFov[i][0]+=v.x;rsFov[i][2]+=v.x;rsFov[i][1]+=v.y;rsFov[i][3]+=v.y}
    rs.cover=cov;rs.outside=outF;rs.ring=ringF;if(cov>0){raw=Math.min(raw,capFromBudget(cov));rs.cap=nextCap(rs.cap,raw);rs.ppv=ppv;rs.ppvFar=ppvFar} // nothing covered: keep the last cap
    rs.split=cams.length>1?cams[1].viewport.x:1e9;
   }
   if(bench.active||anBench.active)rs.cap=1; // benchmarks measure the resolutions they set
  }
  // auto: frame interval from the XR loop, checked twice a second
  const auto=!VRES[settings.vres];
  if(timerExt&&auto!==autoTimer)syncAutoTiming(frameHz,performance.now()); // menu change inside this frame
  aq.setCeiling(rs.cap);
  if(auto){
   const uA=material?.uniforms;
   const comboInterim=!!comboT?.rb?.busy&&!!uA&&!uA.useDist.value;
   if(comboInterim)interimFrame=frameNo; // a delayed query is still from the rebuild
   const nowA=performance.now();if(nowA>autoAt&&js0>autoAt)autoFrames++;
   if(!bench.active&&!anBench.active&&aq.anticipate(holder.scale.x,nowA)){autoEpoch++;volFrame=-1} // a fast zoom-in lowers the resolution at once (vr-auto-quality.js anticipate), before the 0.5 s window measures the slow frames
   if(autoFrames>0&&nowA-autoAt>=500){
    const interval=(nowA-autoAt)/autoFrames,budget=1000/frameHz;
    // Each complete frame costs main + (low ? volume : 0). A direct frame
    // includes the rays in main already. At f=1 the ladder uses main only.
    // Capacity/incomplete pairs can bias the mix: low frames need two slots
    // but direct frames one. Use the existing interval input for that window,
    // and until any pre-gap queries remaining in the queue have drained.
    const timerValid=timerGap===-Infinity;
    const meanVol=timerValid&&ctrlN.main?ctrl.vol/ctrlN.main:0,meanMain=timerValid&&ctrlN.main?ctrl.main/ctrlN.main:0;
    // Keep the ladder's existing assumption: direct main includes the rays
    // and scales with resolution. Only a low pass's main is fixed overhead.
    const split=timerValid&&aq.f<1&&ctrlN.vol>0&&ctrl.lowMain>0;
    const volMs=split?(ctrl.vol+ctrl.direct)/ctrlN.main:meanMain>0?0:meanVol;
    const mainMs=split?ctrl.lowMain/ctrlN.main:meanMain>0?meanMain+meanVol:0; // zero: interval-only
    // degradation ladder (vr-auto-quality.js): resolution down to 70 %, then the step 1 → 1.5 → 2, then the floor; recovery in reverse.
    // GPU time from the timer query when the extension is offered (mainMs > 0); otherwise the wall-clock frame interval, which the refresh rate caps.
    const ctxKey=uA?[holder.scale.x.toFixed(2),uA.segA.value.map(v=>v.w).join(''),uA.planeCount.value,uA.planeCut.value,uA.sliceOpacity.value>0?1:0,settings.data|0,uA.distInCls.value].join('|'):''; // view size, shown segments, section, data grid: a change lets the scaler try higher levels again
    // while a shown segment's texture is being rebuilt the march runs without jumps (applyCombo, about 0.5-1 s): those samples are dropped (the
    // ladder would step down and keep that level locked for FAIL_LAPSE); distInCls in ctxKey also clears a lock taken then once the jumps are back
    let invalidate=comboInterim;
    if(!comboInterim){const r=aq.update({volMs,mainMs,interval,budget,ctx:ctxKey,cover:rs.cover});invalidate=r.changed; // a jump in the covered screen pixels makes the ladder react on the first sample.: the screen coverage only, not x eff² (the ladder's own scale fed back as a coverage change made it oscillate 0.70 <-> 0.60 every 0.5 s)
    if(r.stepChanged&&material)material.uniforms.stepSize.value=stepFor(aq.stepIdx);}
    const stepTxt=(ja?' · 刻み ':' · step ')+STEP[aq.stepIdx];
    ui.autoLine=meanMain>0?(ja?'自動: GPU ボリューム ':'auto: GPU volume ')+meanVol.toFixed(1)+' ms · '+(ja?'本描画 ':'main ')+meanMain.toFixed(1)+' ms / '+(ja?'予算 ':'budget ')+budget.toFixed(1)+' ms → '+Math.round(aq.f*100)+'%'+stepTxt
     :(ja?'自動（間隔）: ':'auto (interval): ')+interval.toFixed(1)+' ms / '+budget.toFixed(1)+' ms → '+Math.round(aq.f*100)+'%'+stepTxt;
    if(timerGap!==-Infinity&&!pending.some(p=>p.epoch===autoEpoch&&p.frame<=timerGap))timerGap=-Infinity;
    resetAutoWindow(nowA,invalidate);
   }
  }
  const benchOn=bench.active||anBench.active,nowG=performance.now(),fRaw=auto?aq.f:Math.min(VRES[settings.vres]??1,rs.cap);
  const f=benchOn?fRaw:scaleGuard.step(fRaw,nowG); // flicker guard: path hysteresis (direct holds down to 90 %) + frozen while it would flap (benchmarks set their own scales)
  // offscreen foveation. The direct path (f = 1) has the headset's fixed foveation (setFoveation); the offscreen pass had none, so
  // the centre rect (about +-30 deg) is drawn at f and the whole eye at f x FOVEA_K (周辺の簡略化: なし 1 / 中 0.75 / 強 0.5) into a second target
  const kF=FOVEA_K[settings.foveation|0]??1,wasFov=rs.per<1;
  const canSplit=f<1&&kF<1&&!benchOn&&!!xrCam&&xrCam.cameras.length>0&&xrCam.cameras.length<=2;
  let fovWorthNow=canSplit&&foveaWorth(rs.outside,rs.cover,kF,wasFov,rs.ring);
  // For a single volume also count the margins needed for bilinear sampling.
  // Pairs and detached parts still use the sum of all projected boxes.
  const soloBox=f<1&&material?.uniforms.boxH.value.x>0&&!(pair&&pair.on)&&!parts.some(q=>q.on);
  if(fovWorthNow&&soloBox)fovWorthNow=foveaPixelSaving(drawRects,xrCam.cameras,rsEyes,rsFov,f,kF)>foveaThreshold(wasFov);
  const xrTarget=mesh?renderer.getRenderTarget():null,w=xrTarget?.width||1,h=xrTarget?.height||1;
  // Keep healthy targets warm at their largest size; no status query or allocation on a reused size.
  if(xrTarget)ensureLowTargets(w,h);
  const fovRaw=fovWorthNow&&!!lowTarget&&!!periTarget;
  const fov=fovGuard.step(fovRaw,nowG),fp=fov?f*kF:f;
  if(fov!==wasFov)partLogEv('foveation','on='+Number(fov)+' scale='+f.toFixed(3)+' k='+kF+' cover='+Math.round(rs.cover)+' outside='+Math.round(rs.outside)+' ring='+Math.round(rs.ring));
  rs.eff=mesh&&!lowTarget?1:f;rs.per=fov?kF:1;
  {const nF=scaleGuard.freezes+fovGuard.freezes+variantGuard.freezes;if(nF>guardFreezes){guardFreezes=nF;console.warn('VR flicker guard: a drawing choice alternated too fast and is held',{f:fRaw,fov:fovWorthNow})}}
  let dedicatedSubmitted=false,dedicatedSet=null;
  if(mesh){
   let drawnCutLimit=-1;
   const requestedVariant=variantKey();
   const guardedVariant=benchOn?requestedVariant:variantGuard.step(requestedVariant,nowG);
   const vk=segCut.active&&!diagAn.noRegion?requestedVariant:guardedVariant; // the prepared selective shader owns the live plane uniforms
   if(f<1&&lowTarget){
    // own pass per eye into the offscreen target, then the composite material on the same box upscales it inside the main XR render
    const tw=lowTarget.width,th=lowTarget.height,cams=xrCam.cameras;
    // The solo volume pass only copies the body's world matrix. Leave
    // unrelated subtrees for the upcoming ordinary main scene render.
    const hp=holder.parent,heldSolo=hp!==scene&&hp?.parent===scene&&hp.matrixWorldAutoUpdate&&grabbing.size===1&&controllers.some(c=>grabbing.has(c)&&holdOf(c)===hp);
    if(!pair?.on&&!parts.length&&volScene.children.length===1&&volScene.children[0]===rayMesh&&
       mesh.parent===holder&&(hp===scene||heldSolo)&&!scene.parent&&!camera.parent&&
       scene.matrixAutoUpdate&&scene.matrixWorldAutoUpdate&&holder.matrixAutoUpdate&&holder.matrixWorldAutoUpdate&&mesh.matrixAutoUpdate&&mesh.matrixWorldAutoUpdate){
     if(heldSolo){
      // XR controllers may supply their local matrix directly. Force only world updates on this ancestry.
      hp.updateWorldMatrix(true,false,true);holder.updateWorldMatrix(false,false,true);mesh.updateWorldMatrix(false,false,true);
     }else mesh.updateWorldMatrix(true,false);
    }else if(parts.length&&!pair?.on&&ordinaryVolumeAncestry(mesh)&&parts.every(q=>!q.on||ordinaryVolumeAncestry(q.mesh))){
     // The volume pass uses only these matrixWorld copies, not menus,
     // controllers, markers or section artwork. Those update on the main draw.
     mesh.updateWorldMatrix(true,false);
     for(const q of parts)if(q.on)q.mesh.updateWorldMatrix(true,false);
    }else scene.updateMatrixWorld();
    rayMesh.matrixWorld.copy(mesh.matrixWorld);{const pb=diagAn.noRegion?null:partBodySet(vk);rayMesh.material=pb?pb.rays[pb.k]:(diagAn.noRegion?plainSets().ray:hideFreeOf(msets.get(setKey),material.uniforms,vk,!parts.length||partBakeOn())?.rays||rayVariants)[vk]} // an earlier change: while a part is out the body's cut is drawn by the VRL_PART programs (partBodySet; null: as before)
    rayMesh.visible=!n0.body;mesh.visible=true; // N0: the body's rays left out (its composite stays: the parts' pixels are in the same target)
    partRender(true); // an earlier change: the part's ray mesh joins the same volume pass (nothing without a part)
    if(!diagAn.noRegion){const sc=segCutSet(vk);if(sc){rayMesh.material=sc.rays[vk];drawnCutLimit=sc.limit;if(dedicatedBench)dedicatedSet=sc}} // PROTOTYPE (selective section): the VRL_SEGCUT copy of the program while 断面1 cuts soft only (segCutSet: includes the live part field on an unbaked body)
    // The offscreen pass must not leak app-owned XR state when a draw fails.
    // These getters read renderer state, not GL; on success the old call order is unchanged.
    const prevTarget=renderer.getRenderTarget(),prevFace=renderer.getActiveCubeFace(),prevMip=renderer.getActiveMipmapLevel();
    const prevXr=renderer.xr.enabled,prevAuto=renderer.autoClear,prevRay=rayMesh.visible,prevAlpha=renderer.getClearAlpha();
    renderer.getClearColor(offscreenClearBefore);
    try{
    pairRender(true); // the partner joins the same low-resolution pass; its box takes the composite
    renderer.xr.enabled=false;renderer.setClearColor(0x000000,0);
    // perf (N1): with a part out, the parts (and a partner) are drawn first, their depth is copied, and the body is drawn last with its march ending at that depth (limOn): the
    // same pixels (opaque rays, depth tested), fewer samples behind the parts. One depth copy per target per frame (the used corner); without a part, one pass as before
    let lim=false;if(rayMesh.visible)for(const q of parts)if(q.on&&q.rayMesh.visible){lim=true;break}
    const lu=rayMesh.material.uniforms;if(!lu.limOn)lim=false;
    // N1 only where a part can lie over the body: the body's content box and a part's, projected per eye (rsEyes / q.rsEyes, measured above in this frame), do not meet in
    // any eye (with a margin of the coarsest low-resolution pixel) -> no pixel holds both, the one pass draws the same picture and the depth copy / second pass are left out
    if(lim&&cams.length<=2){const m=2/Math.max(fov?fp:f,1e-3)+2;let over=false;
     for(let i=0;i<cams.length&&!over;i++){const b=rsEyes[i];if(!(b.x1>b.x0&&b.y1>b.y0))continue;
      for(const q of parts){if(!q.on||!q.rayMesh.visible)continue;if(!q.mesh.parent){over=true;break}const e=q.rsEyes[i];if(e.x1>e.x0&&e.y1>e.y0&&e.x0<b.x1+m&&b.x0<e.x1+m&&e.y0<b.y1+m&&b.y0<e.y1+m){over=true;break}}}
     lim=over}
    timed('vol',()=>{
     if(lim)rayMesh.visible=false;
     // clearCorner already cleared empty pixels. Only a solo volume can use the primary content bounds.
     const solo=soloBox&&lu.boxH.value.x>0;
     // Do not change previous rs/quality/viewport, ray interval or clears.
     const ctScissor=!!(cams.length<=2&&!lim&&!benchOn&&!diagAn.noRegion&&!ui.swapBusy&&
      (settings.boxDiag|0)!==1&&rayMesh.visible&&volScene.children.length===1&&!pair?.on&&!parts.length&&
      ctShadedSupport(P,comboT,lu,rayMesh.material.defines,THREE.LinearFilter,ctScBox));
     const drawEyes=(target,scale,peripheral)=>{
      // Each target was cleared independently. Keep the second eye's original
      // automatic clears wherever the first eye could have written a shared column.
      let firstRight=0;
      target.scissorTest=true;
      // The target corner is already initialized to transparent black and far depth.
      // Retain the per-eye clear on shared columns, layered routes, and additive XR.
      const ac=renderer.autoClear,cw=target.scissor.z,ch=target.scissor.w;
      const reuse=ac&&!lim&&cams.length<=2&&volScene.background===null&&volScene.children.length===1&&!pair?.on&&!parts.length&&
       (session.environmentBlendMode==='opaque'||session.environmentBlendMode==='alpha-blend');
      for(let i=0;i<cams.length;i++){
       const sub=cams[i],v=sub.viewport,x=Math.floor(v.x*scale),y=Math.floor(v.y*scale);
       target.viewport.set(x,y,Math.ceil(v.z*scale),Math.ceil(v.w*scale));
       // Fractional scales can share a column. Preserve the second eye's automatic clear there.
       const first=cams[0].viewport,shared=i>0&&x<Math.floor(first.x*scale)+Math.ceil(first.z*scale);
       const eye=solo&&!shared&&i<2?rsEyes[i]:null;
       let n=volumeScissors(drawRects,v,scale,eye,fov&&i<2?rsFov[i]:null,peripheral,rsFov[0][4]);
       if(ctScissor&&n&&(!shared||firstRight<=x)&&!rsEyes[i]?.inside&&v.z>0&&v.w>0&&
        x>=0&&y>=0&&x+Math.ceil(v.z*scale)<=Math.min(target.width,Math.ceil(w*scale)+2)&&
        y+Math.ceil(v.w*scale)<=Math.min(target.height,Math.ceil(h*scale)+2)){
        const m=rayMesh.matrixWorld.elements,vi=sub.matrixWorldInverse.elements,pr=sub.projectionMatrix.elements;
        if(supportProjectionOk(m,vi,pr,ctScBox,rsHalf)){
         eyeMetrics(m,rsHalf,rsDims,vi,pr,v.z,v.w,ctScEye,ctScBox);
         if(ctScEye.cover>0&&!ctScEye.inside&&volumeScissors(ctScRects,v,scale,ctScEye,null,false,0)===4){
          if(!peripheral)intersectSupportScissor(drawRects,ctScRects);
          else{
           // Clip only the existing ring strips, never its blend band or viewport.
           let used=0;
           for(let j=0;j<n;j+=4){
            const l=Math.max(drawRects[j],ctScRects[0]),b=Math.max(drawRects[j+1],ctScRects[1]);
            const r=Math.min(drawRects[j]+drawRects[j+2],ctScRects[0]+ctScRects[2]);
            const t=Math.min(drawRects[j+1]+drawRects[j+3],ctScRects[1]+ctScRects[3]);
            if(r<=l||t<=b)continue;
            drawRects[used++]=l;drawRects[used++]=b;drawRects[used++]=r-l;drawRects[used++]=t-b;
           }
           n=used;
          }
         }
        }
       }
       if(reuse&&!shared&&x>=0&&y>=0&&x+target.viewport.z<=cw&&y+target.viewport.w<=ch)renderer.autoClear=false;
       try{
        // Reuse the draw only for a pre-cleared solo peripheral view.
        // setScissor takes logical pixels while target.scissor takes physical pixels.
        if(peripheral&&n>=12&&reuse&&!renderer.autoClear&&renderer.getPixelRatio()===1&&
           !benchOn&&!ui.swapBusy&&!diagAn.noRegion&&rayMesh.visible&&volScene.children[0]===rayMesh&&
           rayMesh.material.visible&&rayMesh.layers.test(sub.layers)&&!sub.isArrayCamera){
         if(ctScissor&&i===0)for(let j=0;j<n;j+=4)firstRight=Math.max(firstRight,drawRects[j]+drawRects[j+2]);
         submitRing(target,sub,n);continue;
        }
        for(let j=0;j<n;j+=4){
         if(ctScissor&&i===0)firstRight=Math.max(firstRight,drawRects[j]+drawRects[j+2]);
         target.scissor.set(drawRects[j],drawRects[j+1],drawRects[j+2],drawRects[j+3]);
         renderer.setRenderTarget(target);renderer.render(volScene,sub);
        }
       }finally{renderer.autoClear=ac}
      }
     };
     const lowEyes=()=>drawEyes(lowTarget,f,false),periEyes=()=>drawEyes(periTarget,fp,true);
     clearCorner(lowTarget,Math.ceil(w*f)+2,Math.ceil(h*f)+2);lowEyes();
     if(fov){clearCorner(periTarget,Math.ceil(w*fp)+2,Math.ceil(h*fp)+2);periEyes()}
     if(lim){
      // the copy: a target of the same size (made at the first frame that needs it), scissor off (it clips a blit), the corner from (0, 0) (three.js blits a region that starts elsewhere wrongly)
      const copyDepth=(src,dst,cw,ch,peripheral=false)=>{
       const fresh=!dst||dst.width!==src.width||dst.height!==src.height;
       if(fresh){
        // Never leave a disposed target in the owner if resize fails.
        // Drop the old allocation before making the new one.
        if(peripheral)limPeri=null;else limTarget=null;
        dst?.dispose();dst=newLowTarget(src.width,src.height);
        // The copy target supplies only depth. Its unused color attachment
        // is R8; neither volume atlas nor D24 format/coordinates change.
        dst.texture.format=THREE.RedFormat;
       }
       try{
        if(fresh&&!touchTarget(dst,true)){
         // Preserve the existing allocation on implementations rejecting R8.
         dst.dispose();dst=newLowTarget(src.width,src.height);touchTarget(dst);
        }
        src.scissorTest=false;renderer.setRenderTarget(src);limBox.min.set(0,0);limBox.max.set(Math.min(src.width,cw),Math.min(src.height,ch));renderer.copyTextureToTexture(src.depthTexture,dst.depthTexture,limBox);return dst;
       }catch(e){
        // A same-size blit can fail too; keep no uncertain depth target.
        if(peripheral)limPeri=null;else limTarget=null;
        try{dst.dispose()}catch(cleanup){console.error('[VR] depth copy target disposal:',cleanup)}
        throw e;
       }
      };
      limTarget=copyDepth(lowTarget,limTarget,Math.ceil(w*f)+2,Math.ceil(h*f)+2);if(fov)limPeri=copyDepth(periTarget,limPeri,Math.ceil(w*fp)+2,Math.ceil(h*fp)+2,true);
      const ch=volScene.children;limVis.length=0;for(const c of ch){limVis.push(c.visible);c.visible=false}
      rayMesh.visible=true;lu.limOn.value=1;const ac=renderer.autoClear;renderer.autoClear=false; // the second pass draws over the first (autoClear would clear each eye's rect)
      try{
       lu.limTex.value=limTarget.depthTexture;lowEyes();
       if(fov){lu.limTex.value=limPeri.depthTexture;periEyes()}
      }finally{
       renderer.autoClear=ac;lu.limOn.value=0;lu.limTex.value=null;for(let i=0;i<ch.length;i++)ch[i].visible=limVis[i];
      }
     }
    });
    rs.low=true;rs.w=w;rs.h=h;rs.eyes=cams.length; // the size line is built once a second (no strings per frame)
    lowTarget.scissorTest=false;if(periTarget)periTarget.scissorTest=false;renderer.setRenderTarget(xrTarget);renderer.xr.enabled=true;renderer.setClearColor(vt.passthrough?0x000000:BG,vt.passthrough?0:1);
    }catch(e){
     lowTarget.scissorTest=false;if(periTarget)periTarget.scissorTest=false;
     rayMesh.visible=prevRay;renderer.xr.enabled=prevXr;renderer.autoClear=prevAuto;
     try{renderer.setRenderTarget(prevTarget,prevFace,prevMip)}catch(cleanup){console.error('[VR] XR framebuffer restore:',cleanup)}
     try{renderer.setClearColor(offscreenClearBefore,prevAlpha)}catch(cleanup){console.error('[VR] XR clear state restore:',cleanup)}
     // Abort the broken frame and stop the queued XR loop just as for a
     // main draw failure. A successful frame takes the same path as before.
     stopForFrameFault('render-failed',e);return;
    }
    const cu=compMaterial.uniforms;cu.img.value=lowTarget.texture;cu.depthImg.value=lowTarget.depthTexture;cu.invSize.value.set(f/tw,f/th);cu.uvMax.value.set((Math.ceil(w*f)-0.5)/tw,(Math.ceil(h*f)-0.5)/th);
    cu.fovOn.value=fov?1:0;
    if(fov){cu.img2.value=periTarget.texture;cu.depthImg2.value=periTarget.depthTexture;cu.invSize2.value.set(fp/periTarget.width,fp/periTarget.height);cu.uvMax2.value.set((Math.ceil(w*fp)-0.5)/periTarget.width,(Math.ceil(h*fp)-0.5)/periTarget.height);
     const L0=rsFov[0],R0=rsFov[1];cu.rectL.value.set(L0[0],L0[1],L0[2],L0[3]);cu.rectR.value.set(R0[0],R0[1],R0[2],R0[3]);cu.splitX.value=rs.split;cu.band.value=L0[4]}
    mesh.material=compMaterial;
    // with a partner BOTH boxes drew the composite. Both read the same low-resolution images with the same uniforms at the same pixel, so at max
    // zoom, both boxes over the whole view, every pixel ran it twice (the second is rejected by the depth test only after its fetches: gl_FragDepth turns the early test off). The partner's is left
    // out ONLY when it cannot change a pixel: the primary's box covers every eye viewport (boxCoversView) AND the primary is the nearer one (pairRender: the primary, LessEqual, draws first; the
    // partner's, Less, comes after it and is rejected at every pixel the primary wrote). In every other case (the partner nearer: it draws first and the primary blends over it; inside the partner's
    // box; neither box covering the view; no partner) both / the primary's are drawn exactly as before. material.visible: the meshes, materials, draw order and depth functions are unchanged
    {const pt=pair&&pair.on&&pair.mesh.parent?pair:null;let pa=false;
     if(pt&&!pt.nearer&&cams.length){pa=true;const h1=compMaterial.uniforms.halfExt.value;cmpHalf[0]=h1.x;cmpHalf[1]=h1.y;cmpHalf[2]=h1.z;
      for(let i=0;i<cams.length&&pa;i++){const sub=cams[i],v=sub.viewport;pa=boxCoversView(mesh.matrixWorld.elements,cmpHalf,sub.matrixWorldInverse.elements,sub.projectionMatrix.elements,v.z,v.w)}}
     const pc=pairComposites(pa,false);compMaterial.visible=pc.primary;if(pt)pt.comp.visible=pc.partner}
    if(pair&&pair.on&&pair.mesh.parent&&!pair.comp.visible)compSkips++; // part log: the partner's composite left out in this frame (the block above has just set it)
    // the parts' composites (partRes.comp, on each part's proxy box): the same proof as the partner's above. Every composite reads the same low-resolution images (the parts' ray meshes are drawn into the same target) with the same uniforms
    // (partRes.comp spreads compMaterial.uniforms: only halfExt, a vertex input, is its own), so at a pixel each one would write the same colour c and the same gl_FragDepth d. The body's composite (LessEqual, renderOrder 1) is drawn
    // first wherever a part is NOT the nearer box (partRender: renderOrder 1.5; opaque, so before any transparent object, and no opaque object other than a part has a renderOrder between them); where the body's box covers every eye
    // viewport (boxCoversView) it is rasterised at every pixel, so at every pixel it either wrote d (then the part's Less test of the same d fails) or was rejected by a nearer depth d0 < d (the part's Less fails too) or discarded
    // (c.a <= 0: the part's discards too). The part's composite then cannot change a pixel and is left out (its mesh only: q.mesh.visible, set back to true by partRender every frame). A nearer part (renderOrder 0.5: drawn before
    // the body), a body box that does not cover the view, the body's composite not drawn, no eye cameras: drawn as before
    if(parts.length&&cams.length){let cov=null;
     for(const q of parts){if(!q.on||q.nearer||!q.mesh.parent)continue;
      if(cov===null){cov=!!(compMaterial.visible&&mesh.visible&&mesh.parent);const h1=compMaterial.uniforms.halfExt.value;cmpHalf[0]=h1.x;cmpHalf[1]=h1.y;cmpHalf[2]=h1.z;
       for(let i=0;i<cams.length&&cov;i++){const sub=cams[i],v=sub.viewport;cov=boxCoversView(mesh.matrixWorld.elements,cmpHalf,sub.matrixWorldInverse.elements,sub.projectionMatrix.elements,v.z,v.w)}}
      if(cov){q.mesh.visible=false;compSkips++}}}
   }else{{const pb=diagAn.noRegion?null:partBodySet(vk);mesh.material=pb?pb.vars[pb.k]:(diagAn.noRegion?plainSets().vars:hideFreeOf(msets.get(setKey),material.uniforms,vk,!parts.length||partBakeOn())?.variants||variants)[vk]}pairRender(false);partRender(false);mesh.visible=!n0.body;rs.low=false;rs.w=w;rs.h=h} // N0: the body left out of the direct draw
   if(!rs.low&&!diagAn.noRegion){const sc=segCutSet(vk);if(sc){mesh.material=sc.vars[vk];drawnCutLimit=sc.limit;if(dedicatedBench)dedicatedSet=sc}} // PROTOTYPE (selective section): the same for the direct path
   dedicatedSubmitted=drawnCutLimit>=0&&!n0.body&&!!xrCam?.cameras.length;
   drawDiag.draw(rs.low,rs.low&&fov,rs.low?rs.eff:1,vk,drawnCutLimit);
   if(firstDrawMs<0)firstDrawMs=performance.now()-sessionAt;
   else hideFreeCompile(msets.get(setKey),material.uniforms,cls4On||four,()=>!!running); // view-perf: the hide-free copy of the set in use, from the second drawn frame on (a no-op once made, for a set without results / children, or without a parallel compile)
  }
  if(tutVr&&ui.open&&ui.tab===10){const mk=tutVr.menuKey();if(mk!==tutMenuKey){tutMenuKey=mk;menu.refresh()}} // the menu's tutorial pointer animates (at most 2 redraws a second, only while a step lights a widget, and still 20 s after the board last changed)
  if(loadInfo?.cut&&!partCutLive())partCutEnd(loadInfo); // n736: a cut board is shown only while its cut runs
  if(loadInfo){loadBoard.mesh.visible=true;const nl=performance.now();if(nl-loadDrawn>=500){loadDrawn=nl;if(loadInfo.stage==='upload'||loadInfo.stage==='refine'){const left=uploadQueue.bytesLeft;loadInfo.peak=Math.max(loadInfo.peak||0,left);loadInfo.sub=loadInfo.peak?1-left/loadInfo.peak:0}loadBoard.refresh()}loadBoard.flush()}else if(loadBoard.mesh.visible)loadBoard.mesh.visible=false; // the 「読み込み中」 board
  if(ui.open)menu.flush(); // a closed menu is not redrawn / re-sent (its texture is not drawn); setMenuOpen(true) refreshes it
  const hk=[section.on,ui.open,ui.open&&ui.tab===10,helpShow].join()+(tutVr?tutVr.drawKey():'')+(tutPreview&&helpShow==='detail'?tutPreview.drawKey():'');if(hk!==helpKey){helpKey=hk;help.refresh()}help.flush();
  sums.js+=performance.now()-js0;counts.js++;
  labelBatch.flush(renderer,camera); // the cards and legs of this frame, drawn in a few calls (vr-label-batch.js)
  zoomMainDraw=!!zoomWarning;zoomWarningDrawn=false;
  try{timed('main',renderMain)}catch(e){if(!frameFault)throw e;return}finally{zoomMainDraw=false}
  if(zoomWarning){rememberZoomInputs(js0);if(zoomWarning===1)zoomWarningSubmitted()}
  if(shotRequested){
   if(dedicatedBench)stopDedicatedBench(ja?'撮影が行われました':'screenshot taken during timing');
   shotRequested=false;try{takeScreenshot()}catch(e){console.error(e)}
  }
  frames++;const now=performance.now();
  if(dedicatedBench)sampleDedicatedBench(xrTs,now,js0,frameHz,
   dedicatedSubmitted&&!!mesh?.parent&&mesh.visible&&rs.cover>0,rs.low,fov,dedicatedSet,!!(scrollHeld&&scroll&&section.selected));
  if(zoomTrace&&mesh?.visible&&mesh.parent&&xrCam?.cameras.length){zoomTrace.frame(now,realMagnification(holder.scale.x,realLongMm()),Math.min(xrCam.cameras.length,2),rsEyes,rs,session.frameRate>0?session.frameRate:null,material.uniforms.stepSize.value,material.uniforms.planeCount.value,!VRES[settings.vres]);}
  if(firstDrawMs>=0)xrTiming.afterDraw(now,settings.rate);
  if(rateProbe){
   if(bench.active||anBench.active||selfCheck.active)rateProbe.cancel('diagnostics');
   else if(firstDrawMs>=0&&mesh?.visible&&mesh.parent)rateProbe.afterDraw(now);
   if(rateProbe.phase!==shownRatePhase){shownRatePhase=rateProbe.phase;if(ui.open&&ui.tab===3)menu.refresh()}
  }
  if(hist.isOpen){histCbMs=now-js0;histPerMs=1000/targetRate()} // the histogram pass's budget in this frame (histBudget)
  if(now-fpsAt>=1000){
   const windowMs=now-fpsAt;fps=frames*1000/windowMs;frames=0;fpsAt=now;
   ui.fpsLine=(firstDrawMs>=0?(ja?'初回描画 ':'first draw ')+Math.round(firstDrawMs)+' ms · ':'')+fps.toFixed(0)+' fps · '+(ja?'ボリューム ':'volume ')+avg('vol')+' ms · '+(ja?'本描画 ':'main ')+avg('main')+' ms · JS '+avg('js')+' ms'+(timerExt?'':(ja?'（GPU計測なし）':' (no GPU timer)'));
   const f1s=rs.eff,fps1=f1s*rs.per;sizes=rs.low?(ja?'縮小描画 ':'low ')+Math.round(f1s*100)+'% '+Math.ceil(rs.w*f1s)+'×'+Math.ceil(rs.h*f1s)+(rs.per<1?(ja?' 周辺 ':' periphery ')+Math.round(fps1*100)+'%':'')+' / XR '+rs.w+'×'+rs.h+' ('+rs.eyes+(ja?'眼':' eyes')+')':(ja?'直接描画 ':'direct ')+'XR '+rs.w+'×'+rs.h;
   // the honest quality readout: the mode and, when the data-resolution cap draws fewer pixels, the effective scale (+ px per voxel, covered px)
   {const q=qualityReadout();if(q!==ui.qualityLine){ui.qualityLine=q;if(ui.open&&ui.tab===3)menu.refresh()}}
   ui.sizeLine=sizes+' · '+scaleLineText(holder.scale.x,realLongMm(),language)+' · '+info+' · '+(ja?'データ ':'data ')+((settings.data|0)?'256':'512')+(ja?' · 表示セグメント ':' · shown segments ')+SEGMENT_PRESET_ORDER.filter(k=>{const g=segmentState[k];return g?.active&&g?.enabled&&segMode[k]!==2}).length;
   // one line for the Quest numbers: fps / auto % / step / samples per ray / ended by hit / skipped by jumps / GPU ms
   ui.diagLine=fps.toFixed(0)+' fps · '+qualityText({auto:!VRES[settings.vres],modeF:VRES[settings.vres]||aq.level,eff:rs.eff,periphery:rs.per},ja)+' · '+(ja?'刻み ':'step ')+STEP[VRES[settings.vres]?settings.quality|0:aq.stepIdx]+(probe?' · '+(ja?'反復 ':'samples ')+probe.samples.toFixed(0)+(ja?' · hit終了 ':' · hit end ')+Math.round(probe.hit*100)+'% · '+(ja?'跳躍 ':'jump ')+Math.round(probe.skip*100)+'%':'')+' · vol '+avg('vol')+' ms · '+(ja?'本 ':'main ')+avg('main')+' ms';
   // Details requests the same 48×48 probe every second without waiting for the GPU.
   // The self-check's probe (env.probe, probeReq above) remains separate.
   if(ui.open&&ui.tab===4)try{measureSamples(true)}catch(e){console.warn(e)}
   if(ui.open&&(ui.tab===4||ui.flash))menu.refresh();
   if(ui.flash&&now>ui.flashUntil)ui.flash='';
   const xrSummary=xrTiming.take();zoomTrace?.window(now,windowMs,xrSummary,sums,counts);
   partLogRow({fps,vol:avg('vol'),timing:xrSummary+' coverPx='+Math.round(rs.cover)+' outsidePx='+Math.round(rs.outside)+' ringPx='+Math.round(rs.ring)+' '+drawDiag.take(),main:avg('main'),js:avg('js'),eff:rs.eff,per:rs.per,data:(settings.data|0)?256:512,step:STEP[VRES[settings.vres]?settings.quality|0:aq.stepIdx],timer:!!timerExt,menu:!!ui.open,lt:ltN+'/'+Math.round(ltMs),n0:n0Text(),hz:targetRate(),auto:!VRES[settings.vres],compSkip:compSkips});compSkips=0;ltN=0;ltMs=0; // part log: one string appended a second (no GPU read)
   for(const k in sums){sums[k]=0;counts[k]=0}
  }
 };
 const cleanup=zoomResult=>{try{stopSceneBench()}catch(e){console.warn('[VR] benchmark restore:',e)}renderer.domElement.removeEventListener('webglcontextlost',onRenderContextLost);ringScene=null;try{ltObs?.disconnect()}catch{}document.removeEventListener('visibilitychange',partCutVis);try{session.removeEventListener('visibilitychange',partCutVis)}catch{}stopPair();pairHost=null;try{tutVr?.dispose()}catch(e){console.warn('[tutorial] dispose',e)}for(const g of [glowHelp,glowMenu]){try{g.geometry.dispose();g.material.dispose()}catch{}}try{ctlHints.dispose();edgeArrow.dispose();boardArrow.dispose()}catch(e){console.warn('[tutorial] 3D guides dispose',e)}
  clearTimeout(resetTimer);pairInfoGen++;
  partDispose();renderer.setAnimationLoop(null);document.removeEventListener('visibilitychange',cancelHiddenDetailsProbe);session.removeEventListener('visibilitychange',cancelHiddenDetailsProbe);try{cancelDetailsProbe()}catch(e){console.warn('[VR] Details probe cleanup:',e)}if(probeReq){const q=probeReq;probeReq=null;q.res(null)}selfCheck.dispose(); // a pending self-check probe resolves (no frame will serve it) //: unwinds a running scenario, shows the result panel on the page
  segCutDispose(); // PROTOTYPE (selective section): its field
  clearChildPrefix();vrCacheNotify=null;vrSaveGate.frame.live=false;vrSaveGate.frame.fast=0;vrSaveGate.frame.slow=0;vrHold(false);uploadQueue.clear();frameGaps.stop();for(const t of swapMade)t.dispose();swapMade.length=0;loadBoard.dispose();sliceToast.dispose();probeTarget.dispose();volTex?.dispose();brickTex?.dispose();comboT?.combo?.dispose();comboTs.forEach(t=>{t.rb.dispose();t.rb=null});comboTs.length=0;disposeExtra();disposeEdits();for(const st of msets.values()){Object.values(st.variants).forEach(m=>m.dispose());Object.values(st.rays).forEach(m=>m.dispose())}gpuWarm.forEach(m=>m.dispose());compMaterial?.dispose();lowTarget?.dispose();periTarget?.dispose();limTarget?.dispose();limPeri?.dispose();mesh?.geometry.dispose();scaleTag.dispose();menu.dispose();help.dispose();ev?.dispose();unsubHist();unsubLabelHist();labelHist.dispose();hist.dispose();shadeAuto.reset();shadeHist.dispose();unsubShade();unsubRegionVis();unsubRegionHid();unsubLook();unsubShadeKids();clearTimeout(childSyncTimer);regionLut.dispose();childLutTex?.dispose();badge.userData.dispose();
  background.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});planes.forEach(disposePlane);flying.forEach(f=>disposePlane(f.pl));flying.length=0;secUndo.clear();undoBtn.dispose();flingDbg?.dispose();unsubComments();huLine.dispose();setHuLineDeferred(false);vpMarkers.dispose();anchorDots.dispose();labelBatch.dispose();vpMeasure.dispose();cancelMeasure();surfCursors.forEach(x=>x.dispose());wheel.dispose();pointWheel.dispose();ringGeo.dispose();ring.material.dispose();
  // the session's WebGL context is ended now, not left to the garbage collector: headless, it was still alive (not lost) after the session ended and
  // a forced GC; every session start makes a new one (prepareVrGpu). On Quest VR -> AR -> VR crashed the browser
 };
 let ended=false,signalEnd;
 const endSignal=new Promise(resolve=>{signalEnd=resolve});
 const finishSession=()=>{
  if(ended)return;
  ended=true;swapGuard.cancel();swapPageAbort?.abort();swapPageAbort=null;if(ownsSession())abortVrPrepare();
  signalEnd();session.removeEventListener('end',finishSession);
  const zoomResult=zoomTrace?.finish(performance.now(),frameFault);
  try{
   if(activeSwapPf)activeSwapPf.cancelled=true;
   if(dedicatedBench)stopDedicatedBench(ja?'セッション終了':'session ended');
   partLogEv('sessionEnd','');emit('session-end');cleanup(zoomResult);
  }finally{
   // A throwing disposer must not strand the GPU, save gate or launch button.
   try{renderer.dispose()}catch(e){console.warn('[VR] renderer disposal:',e)}
   try{renderer.forceContextLoss?.()}catch{}
   renderer.domElement.remove();
   if(ownsSession()){
    // Invalidate a previous swap's pending save before another session starts.
    vrSaveGate.flushToken=null;vrSaveGate.flushing=false;
    vrSaveGate.frame.last=0;vrSaveGate.frame.n=0;
    running=null;vrHold(false);setShadeAutoPageHeld(false);
   }
   try{partLogFinish();showShotsPanel(ja);showBenchPanel(ja);showPartLogPanel(ja,zoomResult)}
   finally{step('ended',frameFault)}
  }
 };
 startupHanded=true;startupStops.length=0;
 try{
  // r186 attaches its own 'end' handler synchronously. Attach ours next,
  // before awaiting either makeXRCompatible or the reference space.
  const binding=renderer.xr.setSession(session);
  session.addEventListener('end',finishSession,{once:true});
  await Promise.race([binding,endSignal]);
  if(ended||!ownsSession())return;
  renderer.domElement.addEventListener('webglcontextlost',onRenderContextLost);
  timerExt=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  rateProbe?.start();applyQuality();menu.refresh();
  document.addEventListener('visibilitychange',partCutVis);session.addEventListener('visibilitychange',partCutVis);
  renderer.xr.setAnimationLoop(renderXrFrame);
 }catch(e){
  if(ended)return;
  frameFault='session-init-failed';
  try{await Promise.race([session.end(),endSignal])}catch(err){console.warn('[VR] session setup cleanup:',err)}
  finally{finishSession()}
  throw e;
 }
 try{
  // prepared before the session (or now, if the data changed meanwhile)
  P=await prepareVrData(({phase,done,total})=>{if(!ownsSession())return;ui.status=L.preparing+(phase==='read'?done+' / '+total:phase);menu.refresh()});
  if(!ownsSession())return;
  vd=P.vd;
  const makeTextures=makeVolumeTextures,sessionWarmVolume=gpu?.key===P.key?gpu.warmVolume:null;
  const allCompiled=!!sessionWarmVolume&&!!gpu.compiledAll; // diagnostic: the additional synchronous-device warm-up ran; it does not cover every set
  // a 512³ upload without the page-side preparation runs here, inside the session: say so before the view stalls
  if(!(gpu&&gpu.key===P.key&&gpu.full)){ui.status=L.uploading;menu.refresh();await nextFrames(session);if(!ownsSession())return}
  if(gpu&&gpu.key!==P.key){disposeGpuPrepared();}
  // classification texture from the prepared bytes (only on the ≤256 grid)
  // classification bytes for the laser's volume hit (the ≤256 grid they were built on)
  const clsTexture=t=>{
   const c=P.cls;if(!c||(P.half||vd).dims.join()!==t.dims.join())return null;
   const x=new THREE.Data3DTexture(c.data,...t.dims);x.format=c.C===1?THREE.RedFormat:c.C===2?THREE.RGFormat:THREE.RGBAFormat;x.userData.chan=c.chan;x.type=THREE.UnsignedByteType;x.minFilter=x.magFilter=THREE.LinearFilter;x.unpackAlignment=1;x.needsUpdate=true;
   return x;
  };
  // distance field texture, same grid and channels as the classification, nearest sampling
  const distTexture=t=>{
   const c=P.dist;if(!c||(P.half||vd).dims.join()!==t.dims.join())return null;
   const x=new THREE.Data3DTexture(c.data,...t.dims);x.format=c.C===1?THREE.RedFormat:c.C===2?THREE.RGFormat:THREE.RGBAFormat;x.type=THREE.UnsignedByteType;x.minFilter=x.magFilter=THREE.NearestFilter;x.unpackAlignment=1;x.needsUpdate=true;
   return x;
  };
  // content box state (refreshContentBox): the segment part from a resumable scan (cbScan; the shown part cbSeg* with the
  // segments it was built for), the slice part from the slab maxima of vd (cbSliceIdx, built here once: one pass over the bricks)
  let cbGrid=null,cbOff=null,cbSegOk=false,cbSl=null,cbAir=NaN,cbDirty=true;const cbKey=new Float64Array(KEY_LEN).fill(NaN),cbSegs=[{},{},{},{}],cbShownSegs=[{},{},{},{}],
   cbSegLo=new Float64Array(3),cbSegHi=new Float64Array(3),cbSliLo=new Float64Array(3),cbSliHi=new Float64Array(3),cbLo=new Float64Array(3),cbHi=new Float64Array(3),cbOut={c:[0,0,0],h:[0,0,0]};
  // Only a completed full-box result is reusable here: a narrower box
  // changes the march and render scale during the old full-box fallback.
  let cbSource=null,cbResume=null;
  const cbDrop=()=>{cbKey.fill(NaN);cbSegOk=false;cbSource=null;cbResume=null};
  const cbInputs=()=>[P,cbGrid,cbGrid.bricks,cbGrid.dims,...cbGrid.dims,cbGrid.brickDims,...(cbGrid.brickDims||[]),vd,...vd.halfExt,cbSliceIdx];
  const cbTexKeys=['vol','bricks','sliceVol','clsTex','cls4Tex','distTex','editTex','regionTex','childTex','skipTex','segCutField','segCutSkipTex'];
  const cbSame=(a,b)=>a!==null&&a.length===b.length&&a.every((v,i)=>v===b[i]);
  const cbZero=v=>v.x===0&&v.y===0&&v.z===0;
  // 512 / 256 data (256 made on first use, kept for the session)
  useData=(i,viewOnly=false)=>{
   const u=material.uniforms,keep=viewOnly&&!parts.length&&!pair?.on&&!ui.swapBusy&&segCut.active&&cbOff===false&&
    !cbDirty&&cbSegOk&&cbScan.done&&cbZero(u.boxC.value)&&cbZero(u.boxH.value)&&
    cbSegLo.every((v,i)=>v<=0&&cbSegHi[i]>=1); // the segments alone fill the proxy, independently of later CT visibility
   const saved=keep?cbTexKeys.map(k=>u[k]?.value):null;
   if(parts.length)partLogEv('useData','data='+i+' (the parts\' baked bytes are dropped)');partBakeDrop(); // n734: another grid / texture: the baked bytes are those of the old one
   const wantHalf=!!P.half&&(i===1||!fullReady),t=wantHalf?(half||=makeTextures(P.half)):full; // until the 512 grid is in the GPU (a switch shows the 256 grid first) the 256 grid is used whatever the setting says
   material.uniforms.sliceVol.value=fullReady&&full.v?full.v:dummyEdit;
   // n731: the diagnostic switch (classification off) draws from the HU of this grid: its thin structures are put into a copy of it (vr-volume-prep.js thinHuData), built once, only while the switch is on
   const thinGrid=(P.half||vd).dims.join()===t.dims.join()&&P.thin&&P.thin.length&&t.src&&t.b;
   if((settings.clsDiag|0)&&thinGrid&&!t.vThin){const tv=makeVolumeTextures({data:thinHuData(t.src,t.dims,P.thin,vd.calibration),dims:t.dims,bricks:t.b.image.data,brickDims:t.brickDims});t.vThin=tv.v;tv.b.dispose();renderer.initTexture(t.vThin)}
   material.uniforms.vol.value=(settings.clsDiag|0)&&t.vThin?t.vThin:t.v; /* the cross-sections never read the 256 grid */material.uniforms.bricks.value=t.b;material.uniforms.texDims.value.set(...t.dims);material.uniforms.brickDims.value.set(...t.brickDims);
   info=t.dims.join('×')+(vd.filtered?L.filtered:'');
   const grid=wantHalf?P.half:vd;
   if(saved&&grid===cbGrid&&cbSame(cbSource,cbInputs()))cbResume={u,saved};
   else cbDrop(); // real data/grid changes keep the original invalidation
   cbGrid=grid;
   // classification only on grids of at most 256 (512³ × 4 bytes is too big);
   // built on first use from this grid's data and the processing mask
   if(P.cls&&(P.half||vd).dims.join()===t.dims.join()&&!t.cls)t.cls=clsTexture(t); // n731: not only <= 256 (see prepareVrGpu), and not switched off by the diagnostic switch (the thin structures are in it)
   const on=!!t.cls&&!(settings.clsDiag|0);
   material.uniforms.useCls.value=on?1:0;material.uniforms.clsTex.value=t.cls||dummyEdit;if(t.cls)material.uniforms.clsChan.value.set(...t.cls.userData.chan);
   // sphere tracing needs the classification grid (the distances describe its boundaries)
   // the separate field texture (67 MB at 256³) is uploaded only when the combined texture cannot serve
   // it serves four stored segments too (the fourth from its own R8 texture, VRL_CLS4), so the general loop is no longer used for them
   const comboOk=on&&P.cls&&P.dist;
   if(on&&!t.dist&&P.dist&&!comboOk)t.dist=distTexture(t);
   const onD=on&&(comboOk||!!t.dist)&&!(settings.distDiag|0);
   material.uniforms.useDist.value=onD?1:0;material.uniforms.distTex.value=t.dist||dummyEdit;material.uniforms.voxelMin.value=Math.min(2*vd.halfExt[0]/t.dims[0],2*vd.halfExt[1]/t.dims[1],2*vd.halfExt[2]/t.dims[2]);
   // the march step follows the texture in use (vr-auto-quality.js marchStep): 256³ data steps 0.85 of its own voxel, as 512³ does
   baseStep=marchStep(vd.halfExt,t.dims);material.uniforms.stepSize.value=stepFor(VRES[settings.vres]?settings.quality|0:aq.stepIdx);
   material.uniforms.voxelSize.value.set(...depthVoxelSize(vd.halfExt,t.dims,vrDims?[vrDims.columns,vrDims.rows,vrDims.slices]:null)); // the depth bias follows the voxel's extent along the ray (anisotropic spacing)
   // classification + combined distance in one RGBA texture (needs a free channel: at most three segments stored)
   comboT=onD&&comboOk?t:null;comboMask=-1;refreshCombo();
   refreshEdits();partClsSync();
  };
  // the alpha depends on which segments are shown: rebuilt (about 0.2 s at 256³) when that set changes
  // four stored segments: the fourth one's bytes in t.cls4 (built once), the VRL_CLS4 variants (cls4On) while the combined texture is in use (four: set with the data, install)
  const useCombo=t=>{const bk=partBakeTex();material.uniforms.clsTex.value=bk?bk.tex:t.combo;material.uniforms.clsChan.value.set(...P.cls.chan);material.uniforms.distInCls.value=1; // n734: while the cut is baked the body reads the baked bytes
   if(four){if(!t.cls4){t.cls4=makeCls4Texture(reopenCls4Bytes(P,t.dims),t.dims);tagClassSupportTexture(t.cls4,P,t.dims,1)}material.uniforms.cls4Tex.value=bk&&bk.cls4?bk.cls4:t.cls4}cls4On=four;partClsSync()};
  // exact creep skip (docs/vr-skip-occupancy.js). The bits are built from the combined texture's own bytes for the mask it holds, off the frame (1.5 ms per frame, resumable), once no rebuild
  // is running; useSkip is 0 meanwhile, during every combo rebuild (the alpha on the GPU is in flux) and whenever the shader shows a segment the bits do not cover, so a stale bit can never hide content.
  // The 詳細 menu / the debug switch vrNoSkip turn it off (settings.skipDiag): the picture is identical either way, only the number of fetches differs.
  // perf: while the body is drawn by its baked bytes it reads the bits of those bytes (partBakeTex().skip: the original's bits with the baked box's cells made again from the
  // baked bytes, on the part-set worker; none made: the original's, valid for the baked bytes too, as before); each detached part drawn by its own baked bytes reads the bits of ITS bytes (q.nu, the part-set worker's
  // bits of the part's box, zero elsewhere), under the same switch and shown-set rule. step = false (bakeSet / pbBind / pbUnbind): only the uniforms follow a texture just switched, with this frame's state (no build step)
  let skipLast=null;
  skipTick=(step=true)=>{
   const u=material?.uniforms;if(!u)return;
   const t=comboT,bk=partBakeTex(),off=(settings.skipDiag|0)===0;let r=null,shown=0;for(let i=0;i<4;i++)if(u.segA.value[i].w>0.5)shown|=1<<i;
   if(t?.combo&&(u.clsTex.value===t.combo||u.clsTex.value===bk?.tex)){ // n734: the creep-skip bits of the original are valid for the baked bytes too (the bake only lowers the classes and the alpha)
    const sk=t.skip||(t.skip=createSkipState({dims:t.dims,chan:P.cls.chan,makeTexture:bits=>makeSkipTexture(bits,skipGrid(t.dims)),touchTexture:x=>{x.needsUpdate=true}}));
    if(step)r=sk.step({data:t.combo.image.data,cls4:four?t.cls4?.image?.data||null:null,busy:!!t.rb?.busy&&!t.rb.hideOnly,content:t.rb?.hideOnly?t.rb.skipContent:t.comboMask,shown, // a rebuild that only changes the hidden state leaves the skip bits valid (vr-combo-rebuild.js hideOnly)
     off});
    else r=skipLast?.t===t?skipLast.r:null;
   }
   if(step)skipLast={t,r};
   const use=r?r.use:0;u.useSkip.value=use;u.skipTex.value=use?(bk&&u.clsTex.value===bk.tex&&bk.skip?bk.skip:r.tex):skipDummy();
   for(const q of parts){const nu=q.nu;if(!nu?.useSkip)continue;const b=q.pb?.bound?q.pb:q.pbOld?.bound?q.pbOld:null,bits=b&&nu.clsTex.value===b.tex?b.keep?.skip:null;
    const pu=bits&&t?skipUsable({built:b.mask,content:b.mask,busy:false,shown,off}):0;nu.useSkip.value=pu;nu.skipTex.value=pu?b.skipTex||(b.skipTex=makeSkipTexture(bits,skipGrid(t.dims))):skipDummy()}
  };
  // a change of the shown set no longer rebuilds and re-sends the whole texture inside one frame (0.2-0.4 s + 64 MB at
  // 256³): vr-combo-rebuild.js computes the new alpha off the frame (worker) and comboTick uploads it a few z slices per frame (uploadCombo).
  // Until it is complete the picture stays correct (applyCombo): the classification channels never change; the jumps stay on only while every
  // alpha in the texture is a min over a superset of the shown segments (hiding one: rb.jumpsSafe), otherwise the general loop draws without
  // jumps (distInCls = 0, useDist = 0: classification + brick skipping, the 距離場 diagnostic's path) from the same texture. The first build of a
  // grid (session start, data switch) stays synchronous as before.
  const comboBox=new THREE.Box3(),comboAt=new THREE.Vector3();
  // texSubImage3D of z slices [z0, z1) through three.js: the source is a texture the renderer never saw (it wraps the same bytes), so
  // copyTextureToTexture takes its CPU branch (UNPACK_SKIP_IMAGES = z0); the target is never flagged needsUpdate (no full re-send)
  const uploadCombo=(t,z0,z1)=>{
   if(!t.comboSrc){const x=new THREE.Data3DTexture(t.combo.image.data,...t.dims);x.format=THREE.RGBAFormat;x.type=THREE.UnsignedByteType;x.unpackAlignment=1;t.comboSrc=x}
   comboBox.min.set(0,0,z0);comboBox.max.set(t.dims[0],t.dims[1],z1);comboAt.set(0,0,z0);renderer.copyTextureToTexture(t.comboSrc,t.combo,comboBox,comboAt);
  };
  // the jumps stay on through a rebuild. drew a newly shown segment at once through the general loop without jumps until the
  // upload was complete (0.5-1 s): that variant costs about 20x a frame (headless SwiftShader: 420-460 ms vs 18-26 ms) and its offscreen program
  // was compiled on the first such frame (1.6 s there): the hitch on Quest. Now the shader's shown set is held within rb.safeMask (comboShaderMask, frame loop), where the
  // alpha is a lower bound of the distance to every drawn surface: the old state for those frames, the exact final picture after.
  const applyCombo=t=>{useCombo(t);material.uniforms.useDist.value=1};
  comboShaderMask=()=>{const t=comboT;return t?(t.rb?t.rb.safeMask:t.comboMask):15};
  refreshCombo=()=>{
   const t=comboT;
   if(!t){material.uniforms.distInCls.value=0;cls4On=false;return}
   const mask=shownMask();
   if(mask===comboMask)return;
   comboMask=mask;
   if(!t.combo){
    const data=combineClassificationDistance(P.cls,P.dist,mask,null,{four});
    if(!data){material.uniforms.distInCls.value=0;cls4On=false;return}
    t.combo=makeComboTexture(data,t.dims);t.comboMask=mask;tagClassSupportTexture(t.combo,P,t.dims,4);
    useCombo(t);return;
   }
   // prepared on the page for this mask or already rebuilt: no rebuild, no upload
   if(!t.rb&&t.comboMask===mask){useCombo(t);material.uniforms.useDist.value=1;return}
   getRb(t).request(mask,hideCur());t.comboMask=t.rb.contentMask;
   applyCombo(t);
  };
  // the rebuild object of a grid texture (made when first needed: a change of the shown set, or the first hidden result / child). It also holds what the visible-content field is built from (the class bytes, the hide indexes)
  const getRb=t=>{if(!t.rb){t.rb=createComboRebuild({dist:P.dist,chan:P.cls.chan,dims:t.dims,data:t.combo.image.data,mask:t.comboMask,upload:(z0,z1)=>uploadCombo(t,z0,z1),hide:{cls:P.cls,rgs:hideSrcs()}});comboTs.push(t)}return t.rb};
  // n731 perf ③: the hide sources (the results' index, the children's, and while parts are out the body's cut: partHideSrc, one byte a voxel) and the hidden state with them. The state's tables are the page's with every part's
  // target left out (the body cuts a target by the field, not by its voxels: vr-part-view.js PART_CUT_*; leaving one out hides less, always safe), and the table of the body's cut (bit c of a byte: channel c hides it on its slots)
  const hideZero=new Uint8Array(256),hideCurR=new Uint8Array(256),hideCurC=new Uint8Array(256);
  const hideSrcs=()=>[P.region?.rg||null,P.child?.rg||null,partHideSrc()?.ids||null];
  const pageHides=()=>{for(let i=1;i<256;i++)if(hideBitsR[i]|hideBitsC[i])return true;return false}; // the page itself hides a result / child: only then is the body's cut also a source of the visible-content field (without it the blocks wholly inside the cut are left out by partOcc: no field to build)
  const bodyCutDraws=()=>!!(parts.length&&(partHideSrc()||(!pageHides()&&partBakeCan()))&&!diagAn.noRegion&&partBodyDraws(variantKey())); // G2: a bake of the body that can start counts as the page hiding nothing for the hidden state (the targets are not hidden by the page's tables: no hide-only rebuild of the combined texture in front of the bake, which the bake would have to wait for); // (n734: partBodyDraws = partBodySet without the bake: the hidden state of the combined texture is the same either way) the body is drawn by the VRL_PART programs with the field on the GPU (its cut = the field), not by the ordinary ones with the targets hidden by their voxels in its tables
  const hideCur=()=>{if(!parts.length)return[hideBitsR,hideBitsC,hideZero];hideCurR.set(hideBitsR);hideCurC.set(hideBitsC);
   if(bodyCutDraws()){for(const q of parts){const tg=q.target,i=(tg?.index|0)+1;if(i>0&&i<256)(tg.kind==='region'?hideCurR:hideCurC)[i]=0}const ph=partHideSrc();return[hideCurR,hideCurC,ph&&pageHides()?ph.bits:hideZero]}
   for(const q of parts){const tg=q.target,i=(tg?.index|0)+1;if(i>0&&i<256)(tg.kind==='region'?hideCurR:hideCurC)[i]|=q.mask} // the ordinary programs (no field on the GPU yet, the VRL_PART set not compiled, the diagnostic without results): the tables hide each target on its slots (patchRegionLutMany / patchChildLutMany), so the hidden state is the page's and the targets'
   return[hideCurR,hideCurC,hideZero]};
  hideSourcesChanged=()=>{comboT?.rb?.setHideSources(P.cls,hideSrcs())};
  // once per frame after the shader's shown set is known (vis = what the shader draws, sh = what is shown): while a result / child is hidden on a shown slot the combined alpha is rebuilt with the field of the visible
  // content (worker, off the frame); hideVMode (the shader drops the no-jump rule after a hidden sample) is 1 only while that field is complete and valid for the current state (vr-combo-rebuild.js hideValid), else 0
  hideTick=(vis,sh)=>{
   const u=material?.uniforms;if(!u)return;
   const t=comboT;if(!t||!(u.distInCls.value>0)){u.hideVMode.value=0;return}
   // a part taken out: the hidden state is that of the way the body is drawn now (hideCur: with the VRL_PART programs and the field on the GPU the body's cut is a hidden source; otherwise the tables hide the targets by their voxels): the field of the visible content is built for exactly that
   const cur=hideCur(),cutDraws=!!(parts.length&&bodyCutDraws());let rb=t.rb;
   if(hideBitsOn(cur,sh)){
    if(!rb)rb=getRb(t);
    if(!(rb.hideValid(cur,vis)&&hideBitsSame(rb.contentHide,cur)))rb.requestHide(cur); // a job in flight for this state is left alone (request compares)
   }
   u.hideVMode.value=rb&&rb.hideValid(cur,vis)&&!partHideLoose(cutDraws)?1:0; // the bytes are for exactly this hidden state: while a part's target is hidden by something the state does not name (below), the old rule stays (hiding more than was built is not safe: vr-hide-field.js)
  };
  // once per frame (before the render): the rebuild's next step; the jumps come back when it is complete
  comboTick=()=>{const t=comboT;if(!t?.rb?.busy)return;changedCombo.add(t.combo.image.data);const done=t.rb.tick();t.comboMask=t.rb.contentMask;if(done)applyCombo(t)};
  // processed segments: built once when VR starts (edits cannot change in
  // VR), on a grid of at most 256 per side (texture coordinates are
  // normalised, so it serves both data sizes); the filter follows the
  // diagnostic setting (0 smooth, 1 nearest, 2 off)
  const dummyEdit=new THREE.Data3DTexture(new Uint8Array(4),1,1,1);dummyEdit.format=THREE.RGBAFormat;dummyEdit.needsUpdate=true;
  refreshEdits=()=>{
   if(!material)return;const mode=settings.editDiag|0;
   if(editTex){const f=mode===1?THREE.NearestFilter:THREE.LinearFilter;if(editTex.minFilter!==f||!editTex.userData.up){editTex.minFilter=editTex.magFilter=f;editTex.needsUpdate=true;editTex.userData.up=true}}
   material.uniforms.editMask.value=mode===2?0:editActive;material.uniforms.editMaskOnly.value=mode===2?0:(P.edit.maskOnly|0);material.uniforms.editTex.value=editTex||dummyEdit;
   // analysis result colours
   material.uniforms.regionTex.value=regionTex||dummyEdit;refreshRegionLut(); // the colours and the shown results (one texel per result)
   material.uniforms.childTex.value=childTex||dummyEdit;refreshChildLut(); // the child segments (own index and table; compiled only with VRL_CHILDREN)
  };
  // content box (vr-content-box.js): the proxy box of the volume pass is the box of what can be drawn (shown segments by the shader's
  // brick test, the CT slices where they are above sliceAir). 詳細 「内容ボックス オフ」 (boxDiag) draws the full box as before.
  // never blocks a frame: what it depends on is compared every frame without allocating; a segment change restarts the scan, which
  // runs under 1 ms per frame (segScanStep) - meanwhile the last box stays when it still covers the new segments (segsSubset: a segment
  // hidden or a range narrowed), else the full box is drawn; a slice / sliceAir change costs O(slabs) (sliceRange). The mask-only bits of the
  // data count even when the shader's are off (editDiag 2 with the classification: its bytes keep the mask) - maskAny, conservative
  const segBoxOut={c:[0,0,0],h:[0,0,0]};
  const setSliceSegBox=(u,active,he,lo,hi)=>{
   const b=active?boxFromRange(he,lo,hi,segBoxOut):null;
   if(!b||b.full||b.empty){if(u.segBoxH.value.x)u.segBoxH.value.set(0,0,0);return}
   u.segBoxC.value.set(b.c[0],b.c[1],b.c[2]);u.segBoxH.value.set(b.h[0],b.h[1],b.h[2]);
  };
  let cbSliceSegOnly=false;
  refreshContentBox=()=>{
   if(!material)return;const u=material.uniforms,off=(settings.boxDiag|0)===1||!cbGrid;
   if(off!==cbOff){cbOff=off;cbDirty=true;cbDrop();cbSl=null}
   if(!off){
    const segs=segsFromUniforms(u.segA.value,u.editMaskOnly.value,cbSegs,editActive?(P.edit.maskOnly|0):0),slices=u.planeCount.value>0&&u.sliceOpacity.value>0,air=slices?+u.sliceAir.value:0;
    let changed=contentKeyChanged(cbKey,segs,cbGrid.dims);
    if(cbResume){
     const same=!changed&&slices===cbSl&&air===cbAir&&u===cbResume.u&&cbZero(u.boxC.value)&&cbZero(u.boxH.value)&&
      !parts.length&&!pair?.on&&!ui.swapBusy&&!comboT?.rb?.busy&&cbSame(cbSource,cbInputs())&&
      cbTexKeys.every((k,i)=>u[k]?.value===cbResume.saved[i]);
     cbResume=null;
     if(!same){cbDrop();contentKeyChanged(cbKey,segs,cbGrid.dims);changed=true}
    }
    if(changed){if(cbSegOk&&!segsSubset(segs,cbShownSegs))cbSegOk=false;cbSource=cbInputs();segScanStart(cbScan,cbGrid,segs);cbDirty=true}
    if(!cbScan.done&&segScanStep(cbScan)){
     if(cbScan.count>=0){cbSegLo.set(cbScan.lo);cbSegHi.set(cbScan.hi);cbStat.segBricks=cbScan.count;for(let s=0;s<4;s++)Object.assign(cbShownSegs[s],cbScan.segs[s]);cbSegOk=true}else cbSegOk=false;
     cbStat.ms=+cbScan.ms.toFixed(2);cbStat.frames=cbScan.frames;cbStat.bricks=cbScan.n;cbDirty=true}
    if(slices!==cbSl||air!==cbAir){const t0=performance.now();cbSl=slices;cbAir=air;cbSliLo.fill(Infinity);cbSliHi.fill(-Infinity);cbStat.sliceBricks=slices&&cbSliceIdx?sliceRange(cbSliceIdx,air,cbSliLo,cbSliHi):0;cbStat.sliceMs=+(performance.now()-t0).toFixed(3);cbDirty=true}
   }
   const segOnly=!off&&cbSegOk&&cbSl&&u.sliceSegOnly.value>=0.5;
   if(cbDirty||segOnly!==cbSliceSegOnly){setSliceSegBox(u,segOnly,vd.halfExt,cbSegLo,cbSegHi);cbSliceSegOnly=segOnly}
   if(!cbDirty)return;cbDirty=false;
   const sl=cbSl&&!off;
   if(off||!cbSegOk||(sl&&!cbSliceIdx)){u.boxC.value.set(0,0,0);u.boxH.value.set(0,0,0);return}
   for(let a=0;a<3;a++){cbLo[a]=Math.min(cbSegLo[a],sl?cbSliLo[a]:Infinity);cbHi[a]=Math.max(cbSegHi[a],sl?cbSliHi[a]:-Infinity)}
   const b=boxFromRange(vd.halfExt,cbLo,cbHi,cbOut);
   if(b.full||b.empty){u.boxC.value.set(0,0,0);u.boxH.value.set(0,0,0)}else{u.boxC.value.set(b.c[0],b.c[1],b.c[2]);u.boxH.value.set(b.h[0],b.h[1],b.h[2])}
  };
  disposeEdits=()=>{editTex?.dispose();regionTex?.dispose();childTex?.dispose();dummyEdit.dispose()};
  disposeExtra=()=>{half?.vThin?.dispose();full?.vThin?.dispose();half?.v?.dispose();half?.b?.dispose();half?.cls?.dispose();half?.dist?.dispose();half?.combo?.dispose();half?.cls4?.dispose();half?.skip?.tex?.dispose();full?.cls?.dispose();full?.dist?.dispose();full?.combo?.dispose();full?.cls4?.dispose();full?.skip?.tex?.dispose()};
  // ---- from here the data of the session is BOUND by install() and can be REPLACED by swapData() ----
  let unifs=null;
  const childPrefixGate=makeChildPrefixGate(THREE);
  let sessionChildPrefixRecovery=null,activeChildPrefixReceipt=null;
  clearChildPrefix=()=>{
   sessionChildPrefixRecovery?.cancel();sessionChildPrefixRecovery=null;
   childPrefixGate.invalidate();activeChildPrefixReceipt=null;
   if(unifs?.prefixChildLo)unifs.prefixChildLo.value.w=0;
  };
  const bindChildPrefix=proof=>{
   clearChildPrefix();
   if(!P?.child||renderer.getContext()!==gl||gl.isContextLost()||!warmChildStorageMatches(proof,renderer,gl,childTex))return;
   activeChildPrefixReceipt=proof;
   const own=P,g=own.child,tex=childTex,earliest=frameNo+60;
   const ticket=childPrefixGate.begin(own,g,tex);
   if(!ticket||childPrefixGate.commit(ticket,{ready:true}))return;
   sessionChildPrefixRecovery=recoverChildPrefixIdle(g,{
    queueIdle:globalThis.requestIdleCallback?.bind(globalThis),cancelIdle:globalThis.cancelIdleCallback?.bind(globalThis),
    alive:()=>running?.session===session&&P===own&&P.child===g&&childTex===tex&&!gl.isContextLost()&&
              warmChildStorageMatches(proof,renderer,gl,tex),
    mayRun:()=>frameNo>=earliest&&firstDrawMs>=0&&vrSaveGate.frame.live&&!vrSaveGate.hold&&
              !ui.swapBusy&&!childSyncBusy&&!parts.length&&!pair?.on&&!cellInputBusy()&&
              !uploadQueue.pending&&!sectionUploadQueue.pending&&
              !vrSaveGate.flushing&&vrSaveGate.frame.fast<=vrSaveGate.frame.target*1.15&&
              !saveShouldWait({hold:vrSaveGate.hold,flushing:vrSaveGate.flushing,...vrSaveGate.frame}),
    done:()=>{sessionChildPrefixRecovery=null;childPrefixGate.commit(ticket,{ready:true});}
   });
  };
  // one program set per "analysis results present" (VRL_REGIONS is a compile-time define; the shader without it is cheaper, so it is not made unconditional): the base material, its variants and
  // their offscreen copies. The sets share one uniforms object. A set the new data needs and the session has not compiled yet is compiled BEFORE the swap shows it (compileSet, async, volume hidden).
  const getSet=Pn=>{const k=setKeyOf(Pn);let st=msets.get(k);if(!st){const base=makeVolumeBase(definesOfKey(k),unifs),v=materialVariants(base);st={k,base,variants:v,rays:rayVariantsOf(v),compiled:new Set(sessionWarmVolume?.get(k)||[])};msets.set(k,st)}return st};
  const adoptSet=st=>{setKey=st.k;material=st.base;variants=st.variants;rayVariants=st.rays;plain=null;if(rayMesh)rayMesh.material=st.rays.full;if(meshObj)meshObj.material=st.base};
  const compileSet=async(Pn,st,alive=sectionAlive)=>{
   const fourth=P4(Pn),keys=(fourth?[...VARIANT_KEYS,...VARIANT_KEYS4]:VARIANT_KEYS).filter(k=>!st.compiled.has(k));
   if(keys.length){
    try{await compileVariantPrograms(renderer,keys.map(k=>st.variants[k]),keys.map(k=>st.rays[k]),[],alive);if(alive())keys.forEach(k=>st.compiled.add(k))}
    catch(e){if(alive())throw e}
   }
   if(!alive())return;
   if(!parallelCompile(renderer))await hideFreeCompile(st,unifs,fourth,alive,true);
   if(alive()&&Pn.cls&&Pn.dist&&settings?.precompileSets!==false)
    await prepareSectionLayouts(renderer,scWarm,gpuWarm,st.k,fourth,alive,!!Pn.half);
  };
  const P4=Pn=>!!Pn.cls?.chan.includes(3);
  // child segments added / removed (or a mask changed) WHILE the session runs. Nothing of the data is dropped or rebuilt (the volume, classification, edit mask, results: untouched, "all the data stays"): only the child index
  // and the program set follow. The ORDER is the data switch's (compile what is new BEFORE it is shown, upload in slices through uploadQueue, then bind in one synchronous step), but the old picture stays on screen meanwhile:
  //   1. the page's child list (shownChildren, hashes) is compared with the prepared one (P.child.list); the same -> the look-up table only (refreshChildLut, already done by the caller)
  //   2. the new index is made from the masks (buildChildIndexOf; a few ms to some tens of ms on the 256 grid)
  //   3. the program set it needs (setKeyOf: '-' / 'R' / 'C' / 'RC') is compiled when it is not yet (compileSet, async), the new childTex is allocated and filled in slices (slicedTexture)
  //   4. one synchronous bind: P.child, childList, the uniform, the set (adoptSet), the table; the old childTex is disposed. A newer change meanwhile starts this over from the then current list.
  syncChildSegments=()=>{
   if(!running||!P||!material||ui.swapBusy)return;
   if(childSyncBusy){childSyncAgain=true;return}
   clearTimeout(childSyncTimer);childSyncTimer=setTimeout(async()=>{
    if(!running||!P||!material||ui.swapBusy)return;
    const items=childItemsOf(pageInputs),have=(P.child?.list||[]).map(e=>e.key+':'+e.segMask+':'+e.hash).join('|'),want=items.map(e=>e.key+':'+e.segMask+':'+e.hash).join('|');
    if(have===want)return;
    childSyncBusy=true;const P0=P,seq=++childSyncSeq,pending=[];
    const live=()=>running?.session===session&&P===P0&&!!material&&!ui.swapBusy;
    try{
     const v=gpuVolumeTarget(),dims=(P0.half||P0.vd).dims,child=v&&items.length?packIndexRg(buildChildIndexOf(items,[v.columns,v.rows,v.slices],dims,{thinKeep:true})):null,Pn={...P0,child},st=getSet(Pn);
     if(child?.dropped)console.warn('VR child segments: '+child.dropped+' child segment(s) beyond the 255th are not drawn in VR');
     await compileSet(Pn,st,live);if(!live())return;
     // Only the current child texture is owned by the session. A dropped
     // queue entry must not replace the old index with incomplete storage.
     let tex=null;if(child){
      const k='child'+seq;
      tex=slicedTexture(k,child.rg,child.dims,2,THREE.RGFormat,THREE.UnsignedByteType,THREE.NearestFilter,pending);
      const ok=await uploadQueue.whenDone(k);if(!live())return;
      if(!ok)throw new Error('VR child index upload did not finish');
     }
     if(childSyncAgain&&childItemsOf(pageInputs).map(e=>e.key+':'+e.segMask+':'+e.hash).join('|')!==want)return;
     partDispose(); // an earlier change: the child indices (and maybe the program set) change: a part taken out goes back first
     const old=childTex;P.child=child;childList=child?child.list:[];childTex=tex;pending.length=0;hideSourcesChanged(); // the visible-content field was built from the old child index
     if(st.k!==setKey)adoptSet(st);
     material.uniforms.childTex.value=childTex||dummyEdit;refreshChildLut();
     // whenDone counts submitted slices, not GPU acceptance. Keep the
     // stock child bind, but no certificate and no idle scan on this route.
     bindChildPrefix(null);
     const i=swapMade.indexOf(old);if(i>=0)swapMade.splice(i,1);
     old?.dispose();if(hist.isOpen)histForce();
     if(ui.open)menu.refresh();
    }catch(e){console.warn('VR child segments: the session could not follow the change',e)}
    finally{for(const t of pending)t.dispose();childSyncBusy=false;if(childSyncAgain){childSyncAgain=false;if(running?.session===session)syncChildSegments()}}
   },250);
  };
  // binds the prepared data Pn (and its GPU assets {full, half, edit, region, fullReady}) to the session: the state that follows the data, the uniforms, the mesh back in the holder. first: the session's own start
  const install=(Pn,assets,first)=>{
   P=Pn;vd=P.vd;
   resetZoomContext();holder.scale.setScalar(zoomClamp(holder.scale.x));
   histP=P;histFor=null;histRun();shadeMM.fill(NaN); // the data of this session is bound: the frame loop asks for every segment's auto shading range.: the histogram board's data (a board opened before the data was ready starts its pass now)
   vrHalfExt=vd.halfExt;vrDims=activeSeries?{columns:activeSeries.columns,rows:activeSeries.rows,slices:activeSeries.slices.length}:null;vrFp=activeSeries?datasetFingerprint(activeSeries):null;vrSpacing=activeSeries?seriesSpacing(activeSeries):null;cancelMeasure();
   // classification texture from the prepared bytes (only on the ≤256 grid)
   // classification bytes for the laser's volume hit (the ≤256 grid they were built on)
   volPick=P.cls?{cls:P.cls,dims:(P.half||vd).dims,halfExt:vd.halfExt,rg:P.region?.rg&&P.region.dims.join()===(P.half||vd).dims.join()?P.region.rg:null}:null;regionList=P.region?.list||[];evLabels=TRIGGER_AT_START==='label';initialVrModes(); // the data of this session is known: the trigger starts in point mode again (also when a level / dataset was changed since the page loaded)
   cbGrid=null;cbOff=null;cbSl=null;cbAir=NaN;cbDirty=true;cbDrop();cbScan=createSegScan();cbSliceIdx=sliceIndex(vd);
   full=assets.full;half=assets.half;fullReady=assets.fullReady!==false;volTex=full.v;brickTex=full.b;
   childList=P.child?.list||[];four=P4(P);editTex=assets.edit;editActive=P.edit.active;regionTex=assets.region;childTex=assets.child||null;
   comboT=null;comboMask=-1;
   if(first){
    unifs=volumeUniforms(vd,full,settings);unifs.clsTex.value=dummyEdit;unifs.cls4Tex.value=dummyEdit;unifs.editTex.value=dummyEdit;unifs.distTex.value=dummyEdit;
    const st=getSet(P);
    // BackSide: rays start at the eye when the head is inside the box
    meshObj=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),st.base);meshObj.frustumCulled=false;meshObj.renderOrder=1;
    compMaterial=new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:compositeVertex,fragmentShader:compositeFragment,side:THREE.BackSide,toneMapped:false,depthWrite:true,transparent:false,
     blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,uniforms:compositeUniforms(vd.halfExt)});
    // the offscreen target is cleared to 0 and written with plain premultiplied
    // colour (no blending needed inside the volume pass)
    rayMesh=new THREE.Mesh(meshObj.geometry,st.rays.full);
    rayMesh.matrixAutoUpdate=false;rayMesh.matrixWorldAutoUpdate=false;rayMesh.frustumCulled=false;volScene.add(rayMesh);
    adoptSet(st);
    partLog.setMeta({prep:{gpu:!!gpu,gpuKey:!!gpu&&gpu.key===P.key,allCompiled:!!allCompiled,set:st.k,compiled:[...st.compiled],par:parallelCompile(renderer),clsBox:!!clsBoxFragment(),box:!!gpuBox}}); // part log header: what the session started with (the page's prepared renderer or not, the body set's compiled variants)
   }else{
    const u=unifs;u.halfExt.value.set(...vd.halfExt);u.calib.value.set(...vd.calibration);u.boxC.value.set(0,0,0);u.boxH.value.set(0,0,0);u.segBoxH.value.set(0,0,0);cbSliceSegOnly=false;u.useSkip.value=0;u.skipTex.value=skipDummy();u.distInCls.value=0;u.useDist.value=0;u.useCls.value=0;
    u.clsTex.value=dummyEdit;u.cls4Tex.value=dummyEdit;u.editTex.value=dummyEdit;u.distTex.value=dummyEdit;u.regionTex.value=dummyEdit;u.childTex.value=dummyEdit;
    compMaterial.uniforms.halfExt.value.set(...vd.halfExt);
    adoptSet(getSet(P));
   }
   mesh=meshObj;
   // app units (longest side 3.3) -> 0.3 m in VR, placed in front of the head
   holder.add(mesh);baseStep=vd.step;applyQuality();bindChildPrefix(assets.childPrefixReceipt);placePending=true;
  };
  // the volume goes out of the scene and everything that was tied to the old data is let go of: the state of the session is that of "no data yet" (every use of mesh / material / vrHalfExt / volPick is guarded)
  const unbindData=()=>{
   clearChildPrefix();
   ringScene=null; // Drop the old scene key as well: Three's render list caches the material and geometry separately.
   partRestoreAll(); // an earlier change
   if(meshObj?.parent)meshObj.parent.remove(meshObj);
   mesh=null;material=null;
   endAllDrags();closeWheel();closePointWheel();for(const c of controllers){huLine.cancelDragOf(c);c.userData.press=null;c.userData.menuHold=null;c.userData.lblDrag=null;c.userData.moving=null}
   for(const pl of [...planes])removePlane(pl);section.on=false;section.selected=null;ui.secPage=0;ui.secSeen=null;for(const f of flying)disposePlane(f.pl);flying.length=0;secUndo.clear();undoBtn.hide();
   undo.clear();vpSel=null;cancelMeasure();for(const [rid,lb] of pins)dropPin(rid,lb);
   huLine.setArmed(false,true);huLine.clear();setHistOpen(false);labelHist.reset();hist.invalidate();shadeAuto.reset();shadeHist.reset();
   vrHalfExt=null;vrDims=null;vrFp=null;vrSpacing=null;volPick=null;regionList=[];histP=null;childList=[];histFor=null;cls4On=false;cbGrid=null;
   for(const x of controllers)x.userData.hideFrames=false;labelsHidden=false;if(regionColorOff||colorPick.size){regionColorOff=false;colorPick.clear();try{refreshRegionLut();refreshChildLut()}catch(e){console.warn(e)}}ui.sliceClear=false;sliceToast.until=0;sliceToast.mesh.visible=false;ui.anPage=0;ui.resPage=0;ui.kidPage=0;ui.resetUntil=0;
  };
  // the old data's GPU textures and CPU arrays: the uniforms stop pointing at them first (three.js would upload a disposed texture again the next time it is bound), then they are disposed and every reference is dropped
  // the page-prepared warm-up materials (they keep the compiled programs alive) share the first data's uniforms, which point at its textures, and a texture holds the CPU array
  // it was made from (vd.data: ~256 MiB, the bricks): the shared uniforms are pointed at a 1-voxel dummy so the first data can be freed by the first switch
  const dropWarmRefs=()=>{for(const m of gpuWarm){for(const un of Object.values(m.uniforms||{})){const v=un&&un.value;if(v&&v.isTexture&&v!==dummyEdit)un.value=dummyEdit}}};
  const releaseSessionData=()=>{
   segCutDispose(); // PROTOTYPE (selective section): the field of the old data
   uploadQueue.clear();
   if(unifs){for(const k of ['vol','bricks','sliceVol','clsTex','cls4Tex','distTex','editTex','regionTex','childTex'])unifs[k].value=dummyEdit;unifs.skipTex.value=skipDummy()}
   comboTs.forEach(t=>{t.rb?.dispose();t.rb=null});comboTs.length=0;
   volTex?.dispose();brickTex?.dispose();disposeExtra();editTex?.dispose();regionTex?.dispose();childTex?.dispose();
   for(const t of swapMade)t.dispose();swapMade.length=0;
   volTex=null;brickTex=null;full=null;half=null;editTex=null;regionTex=null;childTex=null;comboT=null;comboMask=-1;P=null;vd=null;cbSliceIdx=null;cbDrop();cbScan=createSegScan();
   gpu=null; // the page-prepared assets (they hold the arrays of the first data) are not needed any more
   dropWarmRefs();
  };
  // a texture of the swap: storage allocated now (dataReady false: no data goes up), the data follows in slices through uploadQueue. src wraps the same bytes (never seen by the renderer: copyTextureToTexture reads it from memory)
  const slicedTexture=(key,data,dims,bytesPerVoxel,format,type,filter,sink=swapMade,reuse=null,queue=uploadQueue)=>{
   const tex=reuse||new THREE.Data3DTexture(data,...dims);
   if(reuse)tex.image.data=data; // this storage was never rendered or accepted; the new CPU source overwrites it from z=0
   else{
    tex.format=format;tex.type=type;tex.minFilter=tex.magFilter=filter;tex.unpackAlignment=1;tex.generateMipmaps=false;
    tex.source.dataReady=false;tex.needsUpdate=true;sink.push(tex);renderer.initTexture(tex);
   }
   const src=new THREE.Data3DTexture(data,...dims);src.format=format;src.type=type;src.unpackAlignment=1;
   queue.add({key,dims,depth:dims[2],bytesPerSlice:dims[0]*dims[1]*bytesPerVoxel,tex,src});
   return tex;
  };
  // a small texture (the bricks: 0.5 MB at 256³, 4 MB at 512³) goes up at once
  const smallTexture=(data,dims,sink=swapMade)=>{const b=new THREE.Data3DTexture(data,...dims);b.format=THREE.RGBAFormat;b.type=THREE.FloatType;b.minFilter=b.magFilter=THREE.NearestFilter;b.unpackAlignment=1;b.needsUpdate=true;renderer.initTexture(b);sink.push(b);return b};
  const gridAsset=(g,v,b)=>({v,b,dims:g.dims,brickDims:g.brickDims,src:g.data,cls:null,dist:null,combo:null,cls4:null,comboMask:-1});
  // ---- selective section: the sections with a target (pl.target; the ring's 「この領域の断面を追加」, the 表示 tab's 断面を追加) ----
  // Each cuts its target only (a parent preset: its own voxels, its child segments kept; a child segment: that child only); every other segment is kept (the VRL_SEGCUT code of the fragment shader). The cut side's
  // field (vr-segcut-field.js) is built for ONE slot, the first shown parent preset with a section of its own, in the combined-texture rebuild worker (vr-combo-rebuild.js segCutPort) when that slot, the data, the shown set
  // of the other slots or the child index changes, never when a plane moves, and goes to the GPU in slices (uploadQueue); the other targets are cut without it.
  // The exact direct/atlas material pair must already be linked in this
  // renderer's cache. A missing key cannot trigger compilation from XR.
  // Park pending cuts instead of activating a whole-body cut.
  // Optional section transfer never competes with swaps or input. R8
  // storage is unpublished until all slices arrive, so pausing keeps the
  // old complete view and full final image precision.
  // Cap each quiet frame to a quarter MiB; a 256-wide R8 layer is 64 KiB.
  // The cadence/input checks and publish-on-completion barrier stay in place.
  const sectionUploadQueue=createUploadQueue({bytesPerTick:256<<10,budgetMs:1,copy:(j,z0,z1)=>{
   slabBox.min.set(0,0,z0);slabBox.max.set(j.dims[0],j.dims[1],z1);
   slabAt.set(0,0,z0);renderer.copyTextureToTexture(j.src,j.tex,slabBox,slabAt);
  }});
  const scS={upDemand:'',upStageFrame:-1,upTickFrame:-1,mgr:null,src:null,gen:0,want:'',pendingField:null,seq:0,tex:null,texKey:'',texSource:null,texOthers:0,farFailed:false,upTex:null,upKey:'',upSource:null,upFailKey:'',upRetryKey:'',upRetryAt:0,upRetryUsed:0,t0:0,lastMs:-1,sets:new Map(),ready:null,wasActive:false,cap:-1,skip:null,skipBound:false,mode:''};
  const scUni=u=>{if(!u.segCutMask){u.segPlane={value:new Array(MAX_SECTION_PLANES).fill(0)};u.segKidsAll={value:0};u.segCutMask={value:0};u.segCutKids={value:0};u.segCutField={value:dummyEdit};u.segCutSkip={value:0};u.segCutSkipTex={value:skipDummy()}}};
  const scFixedPlanes=[null,{value:new Int32Array(1)},{value:new Int32Array(2)},{value:new Int32Array(3)},{value:new Int32Array(4)}],scWarm=gpu?.segCutWarm??new Map();
  const sectionAlive=()=>running?.session===session;
  const scSelect=(vk,capture=false)=>{
   // The generic cut program must match the current owning body and layout.
   const pb=parts.length&&!diagAn.noRegion?partBodySet(vk):null,body=pb?.vars[pb.k].uniforms;
   let nh=vk!=='full'&&!body&&!!hideFreeOf(msets.get(setKey),material.uniforms,vk,true);
   let k=sectionWarmKey(setKey,nh,!!body);
   const liveTarget=sectionDirectTarget(renderer)&&!gl.isContextLost();
   let warm=liveTarget&&scWarm.get(k+'|'+vk)?.();
   if(!warm&&liveTarget&&nh&&!capture){
    // Hide-free is optional: the linked dynamic-hide program is exact
    // with both hide flags zero. Never park a cut just because the
    // optional program has not linked, and never link it here.
    const fallback=sectionWarmKey(setKey,false,!!body);
    if(scWarm.get(fallback+'|'+vk)?.()){nh=false;k=fallback;warm=true}
   }
   if(!warm&&!capture)return null;
   let e=scS.sets.get(k);
   if(body&&e&&e.vars.full.uniforms.partField!==body.partField)Object.assign(e.vars.full.uniforms,body,unifs);
   if(!e){
    scUni(unifs);
    e={...segCutMaterials(setKey,nh,0,body?{...body,...unifs}:unifs,null,false,!!body),limit:0,exact:false,warmKey:k,compiled:new Set()};
    scS.sets.set(k,e);
   }
   if(warm&&!e.compiled.has(vk)){e.compiled.add(vk);partLogEv('segCutCompile','warm set='+k+' k='+vk)}
   return e;
  };
  // Capture is a separate, explicit action; preserve its full-quality path.
  segCutSet=(vk,capture=false)=>{
   const e=segCut.active&&(capture?material&&scSelect(vk,true):scS.ready?.compiled.has(vk)&&scS.ready)||null;
   if(e&&!capture){
    const u=e.vars[vk].uniforms,r=e.rays[vk].uniforms;
    if(u.prefixChildLo){
     const on=(vk==='combined'||vk==='combined4')&&!parts.length&&!partBakeOn()&&!pair?.on&&!ui.swapBusy&&!childSyncBusy&&
              !diagAn.noRegion&&u.useCls.value>0&&u.distInCls.value>0&&!gl.isContextLost()&&
              warmChildStorageMatches(activeChildPrefixReceipt,renderer,gl,childTex);
     const b=childPrefixGate.choose(P,P?.child,childTex,childLutTex,u,unifs,r,on,true);
     if(b[3]){u.prefixChildLo.value.set(b[0],b[1],b[2],b[3]);u.prefixChildHi.value.set(b[4],b[5],b[6])}
     else u.prefixChildLo.value.w=0;
    }
   }else if(!capture&&unifs?.prefixChildLo)unifs.prefixChildLo.value.w=0;
   return e;
  };
  // Optional 1-byte/4^3 proof for the existing hide-free C3 reader.
  // All targets: certify an exact single step with the distance bytes.
  // One uncut parent: certify absent tissue and G, not the step length.
  const cellSource=(t,kids)=>kids&&setKey==='C'&&childTex?{
   child:P.child,tex:childTex,version:childTex.version,dist:P.dist.data,C:P.dist.C,
   chan:Array.from(P.cls.chan),shape:Array.from(t.dims)
  }:null;
  const makeCellJob=(src,mask,spectator=0,rgb=null)=>{
   const {shape:[w,h,d],dist,C,chan,child:{rg}}=src,wh=w*h,n=wh*d;
   const active=chan.filter((c,s)=>c>=0&&((mask>>s)&1));
   if(![w,h,d].every(a=>Number.isInteger(a)&&a>=3&&a<=256)||
      !(dist instanceof Uint8Array)||!(rg instanceof Uint8Array)||
      !Number.isInteger(C)||C<2||C>4||dist.length!==n*C||rg.length!==2*n||
      !active.length||active.length>3||active.some(c=>!Number.isInteger(c)||c>=C))return null;
   const [a,b=a,c=b]=active,grid=skipGrid(src.shape),[nx,ny,nz]=grid;
   const bits=new Uint8Array(nx*ny*nz);
   let y=0,z=0,count=0;
   const clear=i=>!rg[2*i+1]&&(dist[i*C+a]<=2||dist[i*C+b]<=2||dist[i*C+c]<=2);
   // The remaining shown slot has no cut. Use its exact RGB channel for a
   // conservative < 124/255 bound over all interpolation support texels.
   const observer=spectator?chan[31-Math.clz32(spectator)]:-1;
   if(spectator&&(!(observer>=0&&observer<=3)||!rgb))return null;
   const stride=observer===3?1:4,offset=observer===3?0:observer;
   const maxRows=spectator?64:128;
   let invalid=false;
   return {grid,bits,get count(){return invalid?0:count},tick(slow=false){
    // One weak dereference per slice, not per support check. Do not keep
    // a second old 4-byte/voxel array alive through a scene/asset switch.
    const colors=rgb?.deref();
    if(spectator&&(!(colors instanceof Uint8Array)||colors.length!==stride*n)){invalid=true;return true}
    const ok=spectator?i=>rg[2*i+1]===0&&colors[i*stride+offset]<124:clear;
    // Yield by wall time and by row count (also on a coarse timer).
    const t0=performance.now();let rows=0;
    while(z+2<d){
     const base=z*wh+y*w,q=((z>>2)*ny+(y>>2))*nx,k=(y&2)+((z&2)<<1);
     // Each 2^3 group of dual cells needs all 3^3 support voxels.
     // Incomplete edge groups and uncertain G or class never qualify.
     cells:for(let x=0;x+2<w;x+=2){
      const p=base+x;
      if(!ok(p+wh+w+1))continue;
      for(let j=0;j<3;j++)for(let i=0;i<3;i++){
       const o=p+j*wh+i*w;
       if(!ok(o)||!ok(o+1)||!ok(o+2))continue cells;
      }
      bits[q+(x>>2)]|=1<<(k+((x>>1)&1));count++;
     }
     y+=2;if(y+2>=h){y=0;z+=2}
     if(++rows>=(slow?16:maxRows)||performance.now()-t0>=(slow?0.10:0.20))break;
    }
    return z+2>=d;
   }};
  };
  let cellId=0;
  const cellAnswer=m=>{
   if(m.t!=='sccells'){scS.mgr?.answer(m);return}
   const q=scS.skip,j=q?.workerJob;
   if(!j||m.id!==j.id||m.input!==q.input||m.fieldJob!==q.fieldJob||q.source!==scS.src||q.field!==scS.tex||scS.texKey!==scS.want)return;
   q.workerJob=null;
   if(q.demand!==0||j.port.gen!==j.gen){q.workerTried=false;return}
   if(!m.grid?.every((v,i)=>v===j.grid[i])||m.grid.length!==3||
      !Number.isInteger(m.count)||m.count<0||m.count>8*j.n){q.workerFallback=true;return}
   if(m.count<j.n){q.sparse=(q.sparse||0)|1;return}
   if(!(m.buf instanceof ArrayBuffer)||m.buf.byteLength!==j.n){q.workerFallback=true;return}
   q.workerReady={grid:j.grid,bits:new Uint8Array(m.buf),count:m.count};
  };
  const dropCellUpload=q=>{
   if(q?.upKey){q.queue.clear();q.queue=null;q.upKey='';q.upTex?.dispose();q.upTex=null;if(q.workerUploading){q.workerUploading=false;q.workerTried=false}}
  };
  const cellInputBusy=()=>!!(dragging||grabbing.size||wheelOwner||pw||menuHeld||helpHeld||evHeld||huHeld||huLine.isDragging()||
      parts.some(q=>q.held&&q.on&&q.mesh.parent)||
      controllers.some(({userData:c})=>c.drag||c.press||c.lblDrag||c.moving||c.wristScroll||c.bDown||c.menuHold||
       Math.abs(c.source?.gamepad?.axes?.[2]||0)>.15||
       Math.abs(c.source?.gamepad?.axes?.[3]||0)>.15));
  const cellIdle=(q,spectator)=>{
   // No new timer queries. Use callbacks and the existing JS/GPU samples;
   // without a GPU timer, cadence still gates work. Never block drawing.
   const f=vrSaveGate.frame,budget=1000/(targetRate()||72),dt=f.last-(q.last||0);
   q.last=f.last;
   const prev=q.stats||(q.stats={});
   let gpuMs=0,jsMs=0;
   for(const k of ['vol','main','js']){
    const n=counts[k],v=sums[k],dn=n-(prev[k]||0),ms=dn>0?(v-(prev[k+'Ms']||0))/dn:n?v/n:0;
    prev[k]=n;prev[k+'Ms']=v;
    if(k==='js')jsMs=ms;else gpuMs+=ms;
   }
   if(!f.live||jsMs>budget*.65||performance.now()-f.last>budget*.45||
      pending.length>=maxPendingTimers-1||ui.swapBusy||shotRequested||hist.isOpen||
      bench.active||anBench.active||selfCheck.active||selfCheck.measuring||
      cellInputBusy()){
    q.after=q.quietAfter=frameNo+8;return 0;
   }
   if(!(dt>0&&dt<=budget*1.20)||!(f.fast>0&&f.fast<=budget*1.10)||gpuMs>budget*.90)q.after=frameNo+8;
   if(frameNo>=(q.after||0))return 1;
   // An otherwise quiet, GPU-limited session must not wait for the very
   // acceleration it is preparing. Keep severe stalls and JS pressure out.
   return spectator&&frameNo>=(q.quietAfter||0)&&dt>0&&dt<=budget*3.2&&
          f.fast>0&&f.fast<=budget*3.2?2:0;
  };
  const cellSkip=(q,t,u,spectator=0)=>{
   if(!q?.cells||q.disabled||q.field!==scS.tex||q.source!==scS.src||scS.texKey!==scS.want)return null;
   const s=q.cells,g=P?.child,im=childTex?.image;
   if(s.child!==g||g?.rg!==scS.src.kids||g.list!==childList||s.tex!==childTex||childTex!==u.childTex.value||
      childTex.version!==s.version||im?.data!==g.rg||im.width!==t.dims[0]||im.height!==t.dims[1]||im.depth!==t.dims[2]||
      childTex.format!==THREE.RGFormat||childTex.type!==THREE.UnsignedByteType||
      childTex.minFilter!==THREE.NearestFilter||childTex.magFilter!==THREE.NearestFilter||
      P.dist?.data!==s.dist||P.dist.C!==s.C||s.dist?.length!==s.C*im.width*im.height*im.depth||
      g.rg.length!==2*im.width*im.height*im.depth||s.chan.some((c,i)=>P.cls.chan[i]!==c)||
      s.shape.some((v,i)=>v!==t.dims[i]||v!==g.dims?.[i]||v!==u.texDims.value.getComponent(i))){
    q.disabled=true;q.build=null;dropCellUpload(q);q.texture?.dispose();q.texture=null;return null;
   }
   q.demand=spectator;
   const stale=(q.spectator||0)!==spectator;
   let rgb=null,observerTex=null;
   if(spectator){
    const slot=31-Math.clz32(spectator),c=s.chan[slot],four=c===3;
    const t3=observerTex=four?t.cls4:t.combo,img=t3?.image;
    rgb=stale?null:q.rgb;
    // Classification bytes are immutable (body alpha alone may rebuild).
    // This proof is never carried over to a baked body or detached part.
    if(typeof WeakRef!=='function'||!img||!(img.data instanceof Uint8Array)||
       img.data.length!==(four?1:4)*im.width*im.height*im.depth||
       img.width!==im.width||img.height!==im.height||img.depth!==im.depth||
       t3.format!==(four?THREE.RedFormat:THREE.RGBAFormat)||t3.type!==THREE.UnsignedByteType||
       t3.minFilter!==THREE.LinearFilter||t3.magFilter!==THREE.LinearFilter||
       !Number.isInteger(c)||c<0||c>3||u.clsChan.value.getComponent(slot)!==c||
       u.clsTex.value!==t.combo||(four&&(!cls4On||u.cls4Tex.value!==t3))){
     if(!stale)dropCellUpload(q);
     return null;
    }
    if(rgb&&(rgb.tex.deref()!==t3||rgb.colors.deref()!==img.data||rgb.ver!==t3.version)){
     dropCellUpload(q);q.texture?.dispose();q.texture=null;
     q.build=null;q.complete=false;q.rgb=null;q.sparse=(q.sparse||0)&~(1<<spectator);
     return null;
    }
   }
   if(!stale&&q.texture)return q.texture;
   if((q.sparse||0)&(1<<spectator))return null;
   if(uploadQueue.pending||t.rb?.busy)return null;
   // No voxel buffers: only channel numbers. Proof work does not depend on
   // headset cadence. The spectator proof reads its original CPU bytes.
   if(!stale&&!spectator&&!q.workerFallback&&!q.upKey&&!q.workerReady){
    const port=q.source.cellPort;
    if(q.workerJob&&q.workerJob.gen===port?.gen&&performance.now()<q.workerJob.until)return null;
    if(q.workerJob){q.workerJob=null;q.workerFallback=true}
    if(port&&!q.workerTried){
     if(cellInputBusy())return null;
     q.workerTried=true;
     const grid=skipGrid(s.shape),n=grid[0]*grid[1]*grid[2];
     const j={id:++cellId,port,gen:port.gen,grid,n,until:performance.now()+15000};
     const chans=s.chan.filter((c,slot)=>c>=0&&((q.mask>>slot)&1));
     q.workerJob=j;
     try{if(port.post({t:'sccells',id:j.id,input:q.input,fieldJob:q.fieldJob,chans}))return null}catch{}
     q.workerJob=null;q.workerFallback=true;
    }
   }
   // Slow but currently idle headset may still stream an already computed
   // proof. One <=16 KiB slab per eight frames; do not compete with normal uploads.
   const workerUpload=!stale&&!spectator&&(q.workerReady||q.workerUploading);
   let slowCell=false;
   if(workerUpload){
    if(!vrSaveGate.frame.live||ui.swapBusy||shotRequested||hist.isOpen||
       bench.active||anBench.active||selfCheck.active||selfCheck.measuring||
       cellInputBusy()||
       frameNo<(q.workerAfter||0))return null;
    q.workerAfter=frameNo+8;
   }else{
    const pace=cellIdle(q,spectator);
    if(!pace)return null;
    slowCell=pace===2;
    if(spectator&&(q.upKey||q.complete)){
     if(slowCell&&frameNo<(q.nextSlab||0))return null;
     q.nextSlab=frameNo+8;
    }
   }
   if(stale){
    // Keep the old sidecar unbound until an idle frame, then reuse the
    // same memory allowance. Late completions also check this demand.
    dropCellUpload(q);q.texture?.dispose();q.texture=null;
    q.build=null;q.complete=false;q.spectator=spectator;q.rgb=null;
    q.workerReady=null;q.workerJob=null;q.workerTried=false;q.workerUploading=false;
    return null;
   }
   try{
    if(q.upKey){q.queue.tick();return null}
    if(workerUpload&&q.workerReady&&!q.build){
     q.build=q.workerReady;q.workerReady=null;q.complete=true;q.workerUploading=true;
    }
    if(!q.build){
     if(spectator&&!rgb){const t3=observerTex;rgb=q.rgb={tex:new WeakRef(t3),colors:new WeakRef(t3.image.data),ver:t3.version}}
     q.build=makeCellJob(s,q.mask,spectator,rgb?.colors);
     if(!q.build)q.disabled=true;
     return null;
    }
    const job=q.build;
    if(!q.complete){
     q.complete=job.tick(slowCell);
     // The probe reads once per visited 4^3 tile. Avoid the upload and
     // the fetch when even the whole grid averages <1 group per tile.
     if(q.complete&&job.count<job.bits.length){q.build=null;q.complete=false;q.sparse=(q.sparse||0)|(1<<spectator)}
     return null;
    }
    q.build=null;q.complete=false;
    // Allocate empty R8UI storage; the same sliced queue as the field
    // transfers the data. No read or publication before full completion.
    // A private queue of the same kind prevents this optional transfer
    // from delaying or cancelling the field. Copy only on later idle ticks.
    // Round down to whole slabs: the shared queue otherwise sends one
    // more slice when a non-square grid leaves a fractional budget.
    const per=job.grid[0]*job.grid[1],budget=(workerUpload||spectator?16:64)<<10;
    q.queue=createUploadQueue({bytesPerTick:Math.floor(budget/per)*per,copy:(j,z0,z1)=>{
     slabBox.min.set(0,0,z0);slabBox.max.set(j.dims[0],j.dims[1],z1);
     slabAt.set(0,0,z0);renderer.copyTextureToTexture(j.src,j.tex,slabBox,slabAt)
    }});
    const k='cutCells';q.upKey=k;
    const tex=q.upTex=new THREE.Data3DTexture(job.bits,...job.grid);
    tex.format=THREE.RedIntegerFormat;tex.type=THREE.UnsignedByteType;
    tex.minFilter=tex.magFilter=THREE.NearestFilter;tex.generateMipmaps=false;tex.unpackAlignment=1;
    tex.source.dataReady=false;tex.needsUpdate=true;renderer.initTexture(tex);
    const src=new THREE.Data3DTexture(job.bits,...job.grid);
    src.format=tex.format;src.type=tex.type;src.unpackAlignment=1;
    q.queue.add({key:k,dims:job.grid,depth:job.grid[2],bytesPerSlice:job.grid[0]*job.grid[1],tex,src});
    q.queue.whenDone(k).then(ok=>{
     if(q.upKey!==k||q.upTex!==tex)return;
     if(!ok||q!==scS.skip||q.demand!==spectator||q.source!==scS.src||q.field!==scS.tex||scS.texKey!==scS.want||
        (spectator&&((observerTex!==t.combo&&observerTex!==t.cls4)||rgb.tex.deref()!==observerTex||
         rgb.colors.deref()!==observerTex.image?.data||rgb.ver!==observerTex.version))){dropCellUpload(q);return}
     q.queue=null;q.upKey='';q.upTex=null;q.texture=tex;
    },()=>{if(q.upKey===k){q.disabled=true;dropCellUpload(q)}});
   }catch{q.disabled=true;q.build=null;dropCellUpload(q)}
   return null;
  };
  const disposeSegCutSkip=()=>{dropCellUpload(scS.skip);scS.skip?.texture?.dispose();scS.skip=null};
  segCutDispose=()=>{scS.ready=null;scS.pendingField=null;scS.mgr?.dispose();scS.mgr=null;scS.src=null;scS.want='';sectionUploadQueue.clear();scS.upTex?.dispose();scS.tex?.dispose();scS.upTex=null;scS.tex=null;scS.texKey='';scS.texSource=null;scS.texOthers=0;scS.upKey='';scS.upSource=null;scS.upFailKey='';scS.upRetryKey='';scS.upRetryAt=0;scS.upRetryUsed=0;disposeSegCutSkip();if(unifs?.segCutField){unifs.segCutField.value=dummyEdit;unifs.segCutSkip.value=0;unifs.segCutSkipTex.value=skipDummy()}};
  // Before the queue advances, cancel only an unpublished
  // field whose last possible parent cut has gone. The exact old field,
  // sidecar and worker columns/kept-child distance remain reusable.
  segCutDropUnused=()=>{
   const k=scS.upKey,source=scS.upSource;
   if(!k||!source)return;
   if(section.on&&!bench.noSection&&settings.cut){
    for(let i=0;i<planes.length;i++){
     const pl=planes[i],tg=pl.target;
     if(pl.cut&&tg?.kind==='preset'&&tg.key===source.slotKey)return;
    }
   }
   const tex=scS.upTex;
   scS.upKey='';scS.upTex=null;scS.upSource=null;
   // Set no demand before drop resolves its waiter. Restoring the same
   // cut can use the resident field or request the same mask again.
   scS.want='';scS.upFailKey='';scS.upRetryKey='';scS.upRetryAt=0;
   sectionUploadQueue.drop(x=>x===k);
   if(tex&&tex!==scS.tex)tex.dispose();
  };
  // With neither another visible/planned slot nor children, the worker's
  // seed-free field is 255 at every voxel. The shader samples normalized
  // coordinates, so the same constant needs only one R8 texel.
  const segCutFarOnly=(kids,other)=>{
   if(kids||other||scS.farFailed)return false;
   if(scS.texKey==='constant255'&&scS.tex)return true;
   let tex=null;
   try{
    tex=new THREE.Data3DTexture(Uint8Array.of(255),1,1,1);
    tex.format=THREE.RedFormat;tex.type=THREE.UnsignedByteType;
    tex.minFilter=tex.magFilter=THREE.LinearFilter;
    tex.wrapS=tex.wrapT=tex.wrapR=THREE.ClampToEdgeWrapping;
    tex.unpackAlignment=1;tex.generateMipmaps=false;tex.needsUpdate=true;renderer.initTexture(tex);
   }catch{
    tex?.dispose();scS.farFailed=true;return false;
   }
   // Drop any obsolete upload/worker/skip state before publishing the tiny
   // field. The normal completion callback already checks upTex identity.
   segCutDispose();scS.tex=tex;scS.want=scS.texKey='constant255';scS.lastMs=-1;
   return true;
  };
  const segCutUploadFailed=(key,source)=>{
   if(scS.want!==key||scS.src!==source)return false;
   scS.upFailKey=key;scS.upRetryAt=performance.now()+750;scS.upRetryKey='';
   return true;
  };
  const segCutQuiet=t=>{
   if(!sectionAlive()||frameFault||session.visibilityState==='hidden'||
      uploadQueue.pending||t.rb?.busy||ui.swapBusy||shotRequested||hist.isOpen||
      bench.active||anBench.active||selfCheck.active||selfCheck.measuring||
      cellInputBusy()||pending.length>=maxPendingTimers-1)return false;
   return !gl.isContextLost();
  };
  const segCutRetryIdle=t=>segCutQuiet(t)&&sectionCadence.allow(performance.now());
  const segCutFeedIdle=t=>{
   if(!segCutQuiet(t))return false;
   const now=performance.now();
   return sectionCadence.allow(now)||(now-scS.t0>=750&&sectionCadence.allowFeed(now,session.frameRate));
  };
  const tickSegCutUpload=(key,t)=>{
   if(!sectionUploadQueue.pending||scS.upSource!==scS.src||scS.upDemand!==key||scS.upStageFrame===frameNo||scS.upTickFrame===frameNo||!segCutQuiet(t))return;
   const now=performance.now(),normal=sectionCadence.allow(now);
   if(!normal&&!(now-scS.t0>=750&&sectionCadence.allowCopy(now,session.frameRate)))return;
   // A stable cadence can still be a consistently missed frame (e.g. 36
   // delivered callbacks on a 72 Hz session). Batch only near XR's rate.
   // Never allocate storage or copy more than one slice on the jitter gate.
   scS.upTickFrame=frameNo;
   sectionUploadQueue.tick(normal&&sectionCadence.nearRate(session.frameRate)?256<<10:1);
  };
  const stageSegCutUpload=(r,t,kids)=>{
   const prior=scS.upTex,oldKey=scS.upKey,d=t.dims,source=scS.src,{bytes}=r;
   const kk=scS.want,t0=scS.t0,tu=performance.now();
   let queued=false;
   if(oldKey)sectionUploadQueue.drop(k=>k===oldKey?(queued=true):false);
   // Reuse only a still-queued, unpublished R8 target owned by this source.
   // This closure belongs to one renderer/session; source owns the exact grid.
   const image=prior?.image;
   const reuse=queued&&prior!==scS.tex&&scS.upSource===source&&source?.dims===d&&
    image?.width===d[0]&&image.height===d[1]&&image.depth===d[2]&&
    bytes instanceof Uint8Array&&bytes.length===d[0]*d[1]*d[2]?prior:null;
   if(prior&&!reuse&&prior!==scS.tex)prior.dispose();
   scS.upTex=null;scS.upKey='';scS.upSource=null;
   const k='segCut'+(++scS.seq);
   const made=[];
   let tex,skip=null;
   try{
    tex=slicedTexture(k,bytes,d,1,THREE.RedFormat,THREE.UnsignedByteType,THREE.LinearFilter,made,reuse,sectionUploadQueue);
    tex.wrapS=tex.wrapT=tex.wrapR=THREE.ClampToEdgeWrapping;
    if(!kids&&t.combo)skip={field:tex,mask:r.mask,jobArgs:{data:t.combo.image.data,cls4:t.cls4?.image?.data,dims:Array.from(d),chan:Array.from(P.cls.chan),mask:r.mask,distance:bytes},job:null,texture:null};
   }catch(e){
    // Initializing a new texture may fail before slicedTexture returns.
    sectionUploadQueue.drop(x=>x===k);
    const failed=tex||reuse||made[0];
    if(failed&&failed!==scS.tex){if(scS.skip?.field===failed)disposeSegCutSkip();failed.dispose()}
    if(segCutUploadFailed(kk,source))console.warn('[VR] selective section field setup:',e);
    return;
   }
   scS.upTex=tex;scS.upKey=k;scS.upSource=source;scS.upDemand=kk;scS.upStageFrame=frameNo;
   // Keep the one resident child proof until its replacement is published.
   // Returning during the transfer reuses it with the usual source checks.
   if(kids)dropCellUpload(scS.skip);else{disposeSegCutSkip();scS.skip=skip}
   const finishFieldUpload=ok=>{
    // A newer queue entry can own this same storage. Only the exact
    // pending transfer may clear or dispose it.
    if(scS.upTex!==tex||scS.upKey!==k||scS.upSource!==source)return false;
    scS.upTex=null;scS.upKey='';scS.upSource=null;
    const current=scS.src===source&&scS.want===kk;
    if(!ok||!current){
     if(!ok&&current)segCutUploadFailed(kk,source);
     if(scS.skip?.field===tex)disposeSegCutSkip();
     if(scS.tex!==tex)tex.dispose();
     return current;
    }
    scS.upFailKey='';scS.upRetryAt=0;
    // Transfer ownership only after the requested field has landed.
    if(kids){
     disposeSegCutSkip();
     if(source?.cells&&r.mask&&bytes.length===d[0]*d[1]*d[2])scS.skip={field:tex,mask:r.mask,source,cells:source.cells,input:r.input,fieldJob:r.fieldJob};
    }
    scS.tex?.dispose();scS.tex=tex;scS.texKey=kk;scS.texSource=source;scS.texOthers=r.mask;
    const tn=performance.now();scS.lastMs=tn-t0;
    partLogEv('segCutField','done total='+Math.round(tn-t0)+'ms worker='+Math.round(r.workerMs)+'ms toWorker='+Math.round(r.totalMs-r.workerMs)+'ms upload='+Math.round(tn-tu)+'ms')
    return true;
   };
   sectionUploadQueue.whenDone(k).then(finishFieldUpload,err=>{
    if(finishFieldUpload(false))console.warn('[VR] selective section field upload:',err);
   });
  };
  // Under identical source/visibility, storage for an already finished
  // result may go before the content box scan and skip work. No new GL
  // work on an unstable frame, no staging on the worker's result frame,
  // and no copy in the same frame as staging. With dynamic hide/parts,
  // leave ordering alone: hideTick may request a required rebuild.
  segCutStageEarly=(u,slotKeys,shown)=>{
   const p=scS.pendingField,up=sectionUploadQueue.pending;if(!p&&!up)return;
   const src=scS.src,t=comboT;
   if(!src||p&&(p.source!==src||p.key!==scS.want||scS.texKey===p.key)||
      !section.on||!settings.cut||bench.noSection||parts.length||pair?.on||pageHides()||
      !t||t.dims!==src.dims||t.rb!==src.rb||P?.cls!==src.cls||P?.dist!==src.dist||
      (P?.child?.rg||null)!==src.kids||!u.distInCls.value||!u.useCls.value)return;
   let vis=0,soon=0;
   for(let i=0;i<4;i++){
    if(u.segA.value[i].w>0.5)vis|=1<<i;
    const k=slotKeys[i];if(((shown>>i)&1)&&segAvail(segmentState[k])&&segMode[k]!==2)soon|=1<<i;
   }
   let slot=-1;
   for(let i=0,n=Math.min(u.planeCount.value|0,planes.length);i<n;i++){
    const pl=planes[i],tg=pl.target;
    if(tg?.kind!=='preset'||!((u.planeCut.value>>i)&1))continue;
    const j=slotKeys.indexOf(tg.key);
    if(j>=0&&j<4&&((vis>>j)&1)&&src.cls.chan[j]>=0){slot=j;break}
   }
   const mask=(vis|soon)&~(1<<slot)&15;
   const key=scS.gen+'|'+mask;
   if(slot!==src.slot||slotKeys[slot]!==src.slotKey||key!==scS.want)return;
   const vk=variantKey(),ready=scS.ready;
   // Reuse the previous frame's actual generic body material only.
   // Do not allocate a wrapper or ask Three to select/link a program here.
   if(!ready?.compiled.has(vk)||ready.vars[vk]?.uniforms!==u||!sectionDirectTarget(renderer)||
      !scWarm.get(ready.warmKey+'|'+vk)?.())return;
   // A queued texture for the old visibility cannot be advanced; do
   // not let it prevent staging the complete result for the current key.
   const ownUpload=up&&scS.upSource===src&&scS.upDemand===key;
   if(ownUpload)tickSegCutUpload(key,t);
   else if(p&&p.r.mask===mask&&segCutRetryIdle(t)){
    scS.pendingField=null;
    stageSegCutUpload(p.r,t,src.kids);
   }
  };
  segCutTick=()=>{
   // Controller input can remove the last cut after this frame's queue tick.
   segCutDropUnused();
   const u=material?.uniforms;if(!u)return;
   let vis=0;for(let i=0;i<4;i++)if(u.segA.value[i].w>0.5)vis|=1<<i; // the slots the shader draws this frame
   const prevStatus=segCut.status;scS.ready=null;let drawLimit=0,targetMask=0,visibleCuts=false,cellsWanted=false;
   // the sections with a target this frame: their index = their uniform entry (the frame loop writes one per section, in order); a section whose clip is off cuts nothing (no planeCut bit), one held by the partner is parked in the body's uniforms (no bit)
   const ded=[];for(let i=0,n=Math.min(u.planeCount.value|0,planes.length);i<n;i++)if(planes[i].target&&((u.planeCut.value>>i)&1))ded.push(i);
   segCut.requestedMask=0;for(const i of ded)segCut.requestedMask|=1<<i;
   if(!ded.length){if(scS.pendingField)scS.want='';scS.pendingField=null;segCut.limit=0;if(u.segCutMask){u.segCutMask.value=0;u.segPlane.value.fill(0);u.segKidsAll.value=0;u.segCutSkip.value=0;u.segCutSkipTex.value=skipDummy()}segCut.active=false;segCut.status=''}
   else{
    scUni(u);
    const t=comboT,kids=P?.child?.rg||null,slotKeys=gpuSegmentOrder(),slotOf=tg=>tg.kind==='preset'?slotKeys.indexOf(tg.key):-1;
    let slot=-1;for(const i of ded){const s=slotOf(planes[i].target);if(s>=0&&s<4&&P?.cls&&P.cls.chan[s]>=0&&((vis>>s)&1)){slot=s;break}} // the field's slot (segCutMask): the first shown parent preset with a section of its own; none (only child segments): no field
    const vk=variantKey();
    let why='',fieldStatus='',fieldSlot=-1,fieldUpdateFailed=false;
    const rawFull=vk==='full'&&!!P?.half&&fullReady&&(settings.data|0)!==1&&u.vol.value===full?.v&&
     u.sliceVol.value===full?.v&&u.bricks.value===full?.b&&!u.useCls.value&&!u.distInCls.value&&!u.useDist.value&&
     !(settings.diag|0)&&!diagAn.noRegion;
    if(rawFull){
     slot=-1; // no coarse-grid distance is ever used with high-resolution raw HU
     if(scS.mgr||scS.pendingField||scS.upTex)segCutDispose();
    }else if(!t||!(u.distInCls.value>0)||!(u.useCls.value>0)||!P?.cls||!P?.dist)why=ja?'この表示では使えません（距離場なし）':'not with this display (no distance field)';
    else if(P.cls.data.length!==t.dims[0]*t.dims[1]*t.dims[2]*P.cls.C)why=ja?'使えません（格子が合いません）':'grid mismatch';
    const warmed=why?null:scSelect(vk);
    if(!why&&!warmed)why=ja?'この表示では使用できません（専用断面の準備が完了していません）':'section unavailable in this view (programs are not ready)';
    if(!why&&slot>=0){
     // the other slots of the field = those drawn now AND those about to be drawn (shown, not yet in the combined texture's safe mask): built once for the shown set, not again when the combined texture's rebuild adds a shown slot
     // (a field of more slots only shortens jumps on the cut side: never a missed sample)
     let soon=0;{const sm=shownMask();for(let s=0;s<4;s++){const k=slotKeys[s];if(((sm>>s)&1)&&segAvail(segmentState[k])&&segMode[k]!==2)soon|=1<<s}}
     const other=(vis|soon)&~(1<<slot)&15;
     if(!segCutFarOnly(kids,other)){
      if(!scS.mgr||scS.src.cls!==P.cls||scS.src.dist!==P.dist||scS.src.kids!==kids||scS.src.slot!==slot||scS.src.slotKey!==slotKeys[slot]||scS.src.dims!==t.dims||scS.src.rb!==t.rb){
       segCutDispose();scS.gen++;const cellPort=getRb(t).segCutPort(cellAnswer);scS.mgr=createSegCutField({cls:P.cls,dist:P.dist,chan:P.cls.chan,slot,kidsRg:kids,dims:t.dims,port:cellPort,budgetMs:.45,slabBytes:128<<10});scS.src={cls:P.cls,dist:P.dist,kids,slot,slotKey:slotKeys[slot],dims:t.dims,rb:t.rb,cellPort,cells:cellSource(t,kids)}}
      const key=scS.gen+'|'+other;
      // Same child grid, anchor and exact visibility key: the published
      // bytes never changed while another field was being built/uploaded.
      const resident=!!(scS.tex&&scS.texKey===key);
      if(key!==scS.want){
       scS.pendingField=null;scS.want=key;scS.upFailKey='';scS.upRetryKey='';scS.upRetryAt=0;
       if(resident){
        const superseded=scS.upTex,oldKey=scS.upKey;
        // A superseded worker may never answer. Rearm only the unfinished proof.
        const prior=scS.skip;
        if(prior?.field===superseded&&superseded!==scS.tex)disposeSegCutSkip();
        else if(prior?.workerJob){prior.workerJob=null;prior.workerTried=false}
        scS.upTex=null;scS.upKey='';scS.upSource=null;
        if(oldKey)sectionUploadQueue.drop(k=>k===oldKey);
        if(superseded&&superseded!==scS.tex)superseded.dispose();
       }else{
        scS.t0=performance.now();scS.mgr.request(other);
        partLogEv('segCutField','start slot='+slot+' others='+other+' kids='+(scS.mgr.kids?1:0)+' dims='+t.dims.join('x'));
       }
      }
      // One retry per exact mask and source, using the worker's retained inputs,
      // not the failed full-size upload buffer. Only resume in a quiet frame.
      const retryBit=1<<other,canRetry=scS.upFailKey===key&&!(scS.upRetryUsed&retryBit)&&scS.mgr.state==='ready';
      const retryDue=!resident&&canRetry&&performance.now()>=scS.upRetryAt,retrying=scS.upRetryKey===key&&scS.mgr.state!=='error';
      const retryQuiet=(retryDue||retrying)&&segCutRetryIdle(t);
      if(retryDue&&retryQuiet){
       scS.upRetryUsed|=retryBit;scS.upFailKey='';scS.upRetryKey=key;scS.upRetryAt=0;
       scS.t0=performance.now();scS.mgr.request(other);
       partLogEv('segCutField','retry slot='+slot+' others='+other);
      }
      // Do not allocate storage on the worker completion frame or while
      // interaction, another upload, or an over-budget XR frame is active.
      const r=resident||(retrying&&!retryQuiet)||(scS.mgr.state==='feeding'&&!segCutFeedIdle(t))?null:scS.mgr.tick();
      if(resident&&scS.mgr.state==='ready')scS.mgr.tick(); // discard the result of a superseded mask
      if(r&&r.mask===other&&scS.want===key){
       scS.upRetryKey='';scS.pendingField={r,key,source:scS.src};
      }
      tickSegCutUpload(key,t);
      const pendingField=scS.pendingField;
      if(pendingField&&r!==pendingField.r&&segCutRetryIdle(t)){
       scS.pendingField=null;
       if(pendingField.source===scS.src&&pendingField.key===key&&scS.want===key&&!resident)
        stageSegCutUpload(pendingField.r,t,kids);
      }
      const skip=scS.skip;
      if((skip?.job||skip?.jobArgs)&&skip.field===scS.tex&&scS.texKey===key&&(settings.skipDiag|0)!==0&&!cellInputBusy()){
       try{
        if(!skip.job){const args=skip.jobArgs;skip.jobArgs=null;skip.job=createSkipBuild(args)}
        if(skip.job.tick(1.5)){
         const proof=makeSkipTexture(skip.job.bits,skipGrid(t.dims));skip.texture=proof;skip.job=null;
         // Do not let a never-rendered proof start its lazy upload mid-input.
         proof.onUpdate=()=>{skip.uploaded=true;proof.onUpdate=null};
        }
       }catch(e){skip.jobArgs=null;skip.job=null;console.warn('[VR] optional section proof:',e)}
      }
      const st=scS.mgr.state;
      // Read the latest retry state: setting up a transfer can fail within this frame.
      const canRetryNow=st==='ready'&&!(scS.upRetryUsed&retryBit);
      fieldUpdateFailed=(st==='error'||scS.upFailKey===key&&!canRetryNow)&&!resident;
      if(fieldUpdateFailed)fieldStatus=ja?'使えません（場の作成に失敗）':'failed to build the field';
      else if(scS.upFailKey===key&&!resident)fieldStatus=ja?'準備中：操作が落ち着いたら再試行します':'preparing: will retry when idle';
      else if(scS.pendingField)fieldStatus=ja?'準備中：操作が落ち着いたらGPUへ転送します':'preparing: waiting for an idle transfer frame';
      else if(!(scS.tex&&scS.texKey===scS.want))fieldStatus=ja?(scS.upTex&&scS.upDemand===key&&scS.upSource===scS.src?'準備中：場をGPUへ転送中':st==='feeding'?'準備中：場の入力を送っています '+Math.floor(scS.mgr.fed*10)*10+'%':'準備中：場を作っています'):'preparing the field';
      // Distances are a min across the included slots. A completed
      // same-source superset is conservative for a smaller visible set.
      // Keep exact-key checks for uploads, cell proof and skip textures.
      const othersNow=vis&~(1<<slot)&15;
      if(scS.tex&&scS.texSource===scS.src&&(scS.texOthers&othersNow)===othersNow)fieldSlot=slot;
     }
    }
    if(slot>=0&&!fieldStatus&&scS.tex)fieldSlot=slot;
    if(slot<0&&scS.pendingField){scS.want='';scS.pendingField=null}
    const count=u.planeCount.value;
    segCut.limit=0;segCut.shared=false;
    if(!why)scS.ready=warmed;
    // A parent's missing field is a pending request, not a command to
    // start a full-rate marching pass while its upload is under way.
    if(slot>=0&&fieldSlot!==slot&&!why)why=fieldStatus||(ja?'準備中：断面の描画準備':'preparing the section field');
    segCut.active=!!scS.ready&&(slot<0||fieldSlot===slot);
    if(segCut.active){
     drawLimit=scS.ready.limit;
     // segCut.limit continues to describe the stock selection for alternate
     // render variants (notably full-quality screenshots).
     segCut.limit=scS.ready.exact?0:drawLimit;
     visibleCuts=!!(segCut.shared&&drawLimit&&(vk==='combined'||vk==='combined4'));
    }else{
     // Never widen a pending target to a whole-body clip or slice. Keep ordinary clips.
     for(const i of ded){
      u.planeCut.value&=~(1<<i);
      u.cutPlanes.value[i].set(1,0,0,PLANE_PARK_W);
     }
    }
    // the hand-off to the shader (VRL_SEGCUT): segPlane[i] = 1 + slot (a parent preset) / 16 + child index (childTex, childList entry + 1) / 16 = nothing to cut (its target is not in this data); their clip bits cleared;
    // segCutKids = the slots with child segments (a parent's section keeps them); segKidsAll = the slots whose every child has a section of its own; segCutMask = the field's slot
    const sp=u.segPlane.value;sp.fill(0);u.segCutMask.value=0;u.segKidsAll.value=0;u.segCutKids.value=0;
    u.segCutSkip.value=0;u.segCutSkipTex.value=skipDummy();
    if(segCut.active){
     let kidsM=0;if(kids)for(const e of childList)kidsM|=(e.segMask|0)&15;
     const own=new Set();
     for(const i of ded){const tg=planes[i].target;if(tg.kind==='preset'){const s=slotOf(tg);sp[i]=s>=0&&s<4?1+s:16}else{const j=childList.findIndex(e=>e.key===tg.key)+1;sp[i]=j>=1&&j<256?16+j:16;if(j>=1)own.add(tg.key)}u.planeCut.value&=~(1<<i)}
     for(const i of ded)if(sp[i]>=1&&sp[i]<=4)targetMask|=1<<(sp[i]-1);
     if(drawLimit)for(let i=0;i<drawLimit;i++)scFixedPlanes[drawLimit].value[i]=sp[i];
     let all=0;for(let s=0;s<4;s++)if(((kidsM>>s)&1)&&childList.every(e=>!(((e.segMask|0)>>s)&1)||own.has(e.key)))all|=1<<s;
     u.segCutKids.value=kidsM;u.segKidsAll.value=all;u.segCutMask.value=fieldSlot>=0?1<<fieldSlot:0;u.segCutField.value=fieldSlot>=0?scS.tex:dummyEdit;
     const skip=scS.skip;
     if(fieldSlot>=0&&scS.texKey===scS.want&&!kids&&skip?.texture&&skip.field===scS.tex&&u.clsTex.value===t.combo&&(settings.skipDiag|0)!==0&&(vis&~(skip.mask|(1<<slot)))===0&&(skip.uploaded||!cellInputBusy())){
      u.segCutSkip.value=1;u.segCutSkipTex.value=skip.texture;
     }else if(kids&&scS.texKey===scS.want&&skip?.cells&&fieldSlot>=0&&setKey==='C'&&(vk==='combined'||vk==='combined4')&&
      count>=2&&ded.length===count&&ded.every(i=>sp[i]>=1&&sp[i]<=4||sp[i]>16)&&
      (vis&(vis-1))!==0&&(vis&~(skip.mask|(1<<slot)))===0&&
      !pair?.on&&!diagAn.noRegion&&!ui.swapBusy&&(u.clsTex.value===t.combo||partBakeOn()&&u.clsTex.value===partBakeTex()?.tex)&&
      u.useSkip.value>0&&(settings.skipDiag|0)!==0&&u.childAnyHidden.value===0&&u.regionAnyHidden.value===0&&
      (scS.ready===scS.sets.get(segCutProgramKey('C',true,0,false))||scS.ready.exact&&scS.ready.vars[vk].defines?.VRL_NOHIDE!==undefined)){
      const spectator=vis&~targetMask,aim=vis&targetMask;
      if(!spectator||((spectator&(spectator-1))===0&&aim!==0&&parts.length===0&&u.clsTex.value===t.combo)){
       cellsWanted=true;
       const tex=cellSkip(skip,t,u,spectator);
       if(tex){u.segCutSkip.value=spectator?2|(spectator<<2):1;u.segCutSkipTex.value=tex}
      }
     }
    }
    const showingPreviousField=segCut.active&&fieldSlot>=0&&scS.texKey!==scS.want;
    const buildTime=!showingPreviousField&&slot>=0&&scS.lastMs>=0?(ja?'（場の作成 ':' (field ')+(scS.lastMs/1000).toFixed(1)+(ja?' 秒）':' s)'):'';
    const statusDetail=showingPreviousField?(fieldUpdateFailed?(ja?'距離場の更新に失敗。以前の距離場で表示を継続中':'field update failed; still displaying with the previous field'):
     (ja?'以前の距離場で表示中':'displaying with the previous field')+(fieldStatus?' / '+fieldStatus:'')):(why||fieldStatus);
    segCut.status=segCut.active?(ja?'専用断面 '+ded.length+' 枚：対象のセグメントだけを切っています':ded.length+' section(s) with a target: each cuts its own segment only')+buildTime+(statusDetail?' / '+statusDetail:''):why;
   }
   if(!cellsWanted&&scS.skip?.cells)dropCellUpload(scS.skip);
   if(segCut.active!==scS.wasActive){scS.wasActive=segCut.active;partLogEv('segCutActive',segCut.active?'1':'0')}
   const mode=segCut.active?('planes='+u.planeCount.value+' dedicated='+ded.length+' slots='+vis+' targetMask='+targetMask+' single='+(drawLimit===1?1:0)+' limit='+drawLimit+' sharedInterval='+(segCut.shared&&drawLimit?1:0)+' visibleCuts='+(visibleCuts?1:0)):'';
   if(mode!==scS.mode){scS.mode=mode;if(mode)partLogEv('segCutMode',mode)}
   const skipBound=segCut.active&&(u.segCutSkip?.value>0);
   if(skipBound!==scS.skipBound){scS.skipBound=skipBound;partLogEv('segCutSkip',skipBound?'1':'0')}
   {const cap=segCut.active&&u.capOn?(u.capOn.value?1:0):-1;if(cap!==scS.cap){scS.cap=cap;if(cap>=0)partLogEv('segCutCap',String(cap))}} // the cut faces of the sections with a target: the ordinary slice and under it the ordinary cap (cap block, capT) while the cap setting is on
   if(segCut.status!==prevStatus&&ui.open&&ui.tab===1)menu.refresh();
  };
  // the coarse step of a switch: the 256 grid with everything the picture needs (the combined classification + distance texture, the fourth segment's bytes, the processing mask, the analysis index)
  // goes into the GPU in slices (the frame loop runs uploadQueue.tick); resolves when all of it is there. When the data has no 256 copy (it is 256 or less already) its grid is the coarse one.
  const uploadCoarse=async (Pn,syncDone=()=>{})=>{
   const vdN=Pn.vd,plan=swapPlan({hasHalf:!!Pn.half,dataSetting:settings.data}),grid=Pn.half||vdN,keys=[];
   const key=n=>{keys.push(n);return n};
   const gv=slicedTexture(key('vol'),grid.data,grid.dims,2,THREE.RGFormat,THREE.UnsignedByteType,THREE.LinearFilter),gb=smallTexture(grid.bricks,grid.brickDims);
   const gt=gridAsset(grid,gv,gb);
   const pc=Pn.combo&&Pn.combo.dims.join()===grid.dims.join()?Pn.combo:null;
   if(Pn.cls&&Pn.dist&&pc){
    gt.combo=slicedTexture(key('combo'),pc.data,grid.dims,4,THREE.RGBAFormat,THREE.UnsignedByteType,THREE.LinearFilter);gt.comboMask=pc.mask;tagClassSupportTexture(gt.combo,Pn,grid.dims,4); // a shown set that changed meanwhile is rebuilt by refreshCombo (off the frame)
    if(P4(Pn)&&Pn.cls4){gt.cls4=slicedTexture(key('cls4'),Pn.cls4,grid.dims,1,THREE.RedFormat,THREE.UnsignedByteType,THREE.LinearFilter);tagClassSupportTexture(gt.cls4,Pn,grid.dims,1)}
   }
   const assets={full:plan.coarse==='half'?gridAsset(vdN,null,null):gt,half:plan.coarse==='half'?gt:null,edit:null,region:null,child:null,fullReady:plan.coarse!=='half'};
   if(Pn.edit.data){const f=(settings.editDiag|0)===1?THREE.NearestFilter:THREE.LinearFilter;assets.edit=slicedTexture(key('edit'),Pn.edit.data,Pn.edit.dims,4,THREE.RGBAFormat,THREE.UnsignedByteType,f);assets.edit.userData.up=true}
   if(Pn.region?.data&&Pn.region.rg)assets.region=slicedTexture(key('region'),Pn.region.rg,Pn.region.dims,2,THREE.RGFormat,THREE.UnsignedByteType,THREE.NearestFilter); // an earlier change: R = colour index, G = hide index
   if(Pn.child?.rg)assets.child=slicedTexture(key('child'),Pn.child.rg,Pn.child.dims,2,THREE.RGFormat,THREE.UnsignedByteType,THREE.NearestFilter);
   syncDone(); // the textures are allocated (initTexture): the synchronous part of the step
   if((await Promise.all(keys.map(k=>uploadQueue.whenDone(k)))).includes(false))throw new Error('VR coarse upload did not finish');
   // Sliced transfer has no private, verified error window. Keep the
   // normal rendering/async swap and decline only the optional certificate.
   return assets;
  };
  // the fine step: the 512 grid, in slices, after the coarse picture is up; then it replaces the coarse one where the data setting asks for it (and serves the slices)
  const uploadFine=async(Pn,assets,gen)=>{
   if(!Pn.half||assets.fullReady)return;
   if(!Pn.vd.data&&Pn.vd.loadBody){const b=await Pn.vd.loadBody({isCancelled:()=>!running||!swapGuard.isCurrent(gen)});if(!b||!swapGuard.isCurrent(gen)||P!==Pn||!running)return} // the 512 grid of the cross-sections is read now, in the background
   const tFine=performance.now(),vdN=Pn.vd,b=smallTexture(vdN.bricks,vdN.brickDims),v=slicedTexture('fine',vdN.data,vdN.dims,2,THREE.RGFormat,THREE.UnsignedByteType,THREE.LinearFilter);ownNote('allocateFine',tFine);
   const ok=await uploadQueue.whenDone('fine');
   while(vrHoldFine&&running&&swapGuard.isCurrent(gen))await new Promise(r=>setTimeout(r,50));
   if(!ok||!swapGuard.isCurrent(gen)||P!==Pn||!running)return;
   {const t=performance.now();full.v=v;full.b=b;volTex=v;brickTex=b;fullReady=true;useData(settings.data|0);menu.refresh();ownNote('useFine',t)} // the cross-section controls are available again
  };
  // ---- stage 2 of the sample pairs: the PARTNER volume drawn beside the primary (vr-pair-view.js: the rules; docs/vr-pair-data.js: its input). Entered through startPair / startPairFromFiles (module level) -> bindPair.
  // The partner is a second volume of the SAME session: its own textures (the 256 grid only: no 512 upload), uniforms, program set, ray mesh and composite box, a child of the same holder, beside the primary at first; since the individual poses (pairPose below) each dataset is moved / turned by its own grip. The primary's closure state (comboT, cb*, unifs, variantKey ...) is not touched; the view uniforms are the primary's own objects (PAIR_UNIFORMS.shared). Not done here: the laser / points / measurements on the partner
  // (picking is bound to the primary's data), the partner's own labels. Everything below is a no-op while `pair` is null.
  const pairShownKey=key=>!!key&&segAvail(segmentState[key])&&segMode[key]!==2; // the primary's rule for a segment KEY (the partner's slot order is its own)
  const pairColor=new THREE.Color(),pairRgb=[0,0,0],pairBase=[0,0,0],pairOrd=new THREE.Vector3();
  const pairVariant=pt=>{const u=pt.u,k=!(u.distInCls.value>0&&u.useCls.value>0)||(settings.diag|0)?'full':u.planeCount.value===0?'noEvents':'combined';return pt.cls4On?k+'4':k}; // variantKey() of the partner's own state
  const pairUseCombo=pt=>{const u=pt.u,t=pt.t;u.clsTex.value=t.combo;u.clsChan.value.set(...pt.cls.chan);u.distInCls.value=1;if(pt.four)u.cls4Tex.value=t.cls4||dummyEdit;pt.cls4On=pt.four};
  const pairApplyCombo=pt=>{pairUseCombo(pt);pt.u.useDist.value=1};
  const pairUploadCombo=(t,z0,z1)=>{
   if(!t.comboSrc){const x=new THREE.Data3DTexture(t.combo.image.data,...t.dims);x.format=THREE.RGBAFormat;x.type=THREE.UnsignedByteType;x.unpackAlignment=1;t.comboSrc=x}
   comboBox.min.set(0,0,z0);comboBox.max.set(t.dims[0],t.dims[1],z1);comboAt.set(0,0,z0);renderer.copyTextureToTexture(t.comboSrc,t.combo,comboBox,comboAt);
  };
  // the same rule as refreshCombo: the combined texture's alpha follows the shown set; a change is rebuilt off the frame (vr-combo-rebuild.js) and the picture stays correct meanwhile (the safe mask)
  const pairRefreshCombo=pt=>{
   const t=pt.t,mask=pairShownMask(pt.order,pt.cls.chan,pairShownKey);
   if(mask===pt.reqMask)return;pt.reqMask=mask;
   if(!t.rb&&t.comboMask===mask){pairApplyCombo(pt);return}
   if(!t.rb)t.rb=createComboRebuild({dist:pt.P2.dist,chan:pt.cls.chan,dims:t.dims,data:t.combo.image.data,mask:t.comboMask,upload:(z0,z1)=>pairUploadCombo(t,z0,z1)});
   t.rb.request(mask);t.comboMask=t.rb.contentMask;pairApplyCombo(pt);
  };
  const pairShow=pt=>{if(pt.on)return;stopSceneBench();if(!pt.mesh.parent)holder.add(pt.mesh);if(!pt.rayMesh.parent)volScene.add(pt.rayMesh);pt.rayMesh.visible=true;pt.on=true;resetZoomContext();holder.scale.setScalar(Math.min(holder.scale.x,zoomLimit()/NORM_LONG));menu.refresh()};
  const pairHide=pt=>{pt.mesh.parent?.remove(pt.mesh);volScene.remove(pt.rayMesh);if(pt.outline)pt.outline.visible=false;pt.on=false};
  const clearPairZoom=()=>{resetZoomContext();holder.scale.setScalar(Math.min(holder.scale.x,zoomLimit()/NORM_LONG));menu.refresh()};
  // every frame, after the primary's own uniforms are set: the partner's rebuild step, the planes in its object space, the march step, the per-slot segment values
  // the section's box outlined in the section's colour while its frame glows (the same condition as the glow band: pl.lit) or for OWNER_SHOW_MS after its holder changed; nothing while the frames are hidden / the sections are off
  const pairOutlineFrame=pt=>{
   const o=pt.outline;if(!o)return;
   let pl=null,fl=null;const now=performance.now();
   if(section.on&&!bench.noSection&&!framesHidden())for(const p of planes){if(p.lit&&!pl)pl=p;if(now<p.ownFlash&&!fl)fl=p}
   pl=pl||fl;
   if(!pl){o.visible=false;return}
   const part=!!pl.own,he=part?pt.halfExt:vrHalfExt;
   if(part){o.position.copy(pt.mesh.position);o.quaternion.copy(pt.mesh.quaternion)}else{o.position.set(0,0,0);o.quaternion.identity()}o.scale.set(2*he[0],2*he[1],2*he[2]);o.material.color.setHex(pl.color);o.visible=true;
  };
  // ---- individual poses. Each dataset is moved / turned by its OWN grip (one hand on each: both at once). The partner is still a child of the holder (every rule above reads its matrices), but its pose
  // in the holder is worked out EVERY FRAME from `pt.apos / pt.aquat`, its anchor in the world: a hand that holds the primary (the holder follows the hand) does not take the partner along, a hand that holds the partner moves the
  // anchor. The magnification is one for both (real size: the holder's scale; two hands on the same dataset change it, about that dataset's own centre). The sections that were put on the partner go with it (the same step applied to their frames).
  const pairQa=new THREE.Quaternion(),pairMa=new THREE.Matrix4(),pairMb=new THREE.Matrix4(),pairSc=new THREE.Vector3(),pairPv=new THREE.Vector3();
  pairHold=c=>{ // a hand takes the partner: it keeps the offset between the palm and the partner's anchor, as a volume taken with the grip does
   const pt=pair;if(!pt||!c)return;const a=holdOf(c);scene.updateMatrixWorld();a.updateWorldMatrix(true,false);
   pairMa.compose(pt.apos,pt.aquat,pairSc.set(1,1,1));pairHeld={c,rel:pairMb.copy(a.matrixWorld).invert().multiply(pairMa).clone()};
  };
  pairAnchorReset=()=>{ // the partner beside the primary again (in the primary's own frame, delta along its x): when the pair is put in front / bound
   const pt=pair;if(!pt)return;pairHeld=null;scene.updateMatrixWorld();holder.updateWorldMatrix(true,false);
   pt.apos.set(pt.delta[0],0,0);holder.localToWorld(pt.apos);holder.getWorldQuaternion(pt.aquat);
  };
  pairPose=()=>{
   const pt=pair;if(!pt||!pt.on||!pt.mesh.parent)return;
   // the whole scene's matrices were brought up to date here EVERY frame. What the pose reads is updated on its own (the holder with its parents, the hand that holds the partner), and the
   // scene's update runs only when something moved: the holder in the world since the last call (pt.hw), or the partner's pose. Nothing moved: the matrices are the ones the last frame's render left
   holder.updateWorldMatrix(true,false);
   const hw=holder.matrixWorld.elements,lw=pt.hw||(pt.hw=new Array(16).fill(NaN));let moved=false;for(let i=0;i<16;i++)if(hw[i]!==lw[i]){moved=true;lw[i]=hw[i]}
   if(pairHeld){const a=holdOf(pairHeld.c);a.updateWorldMatrix(true,false);pairMa.multiplyMatrices(a.matrixWorld,pairHeld.rel).decompose(pt.apos,pt.aquat,pairSc)}
   pairPv.copy(pt.apos);holder.worldToLocal(pairPv);holder.getWorldQuaternion(pairQa).invert().multiply(pt.aquat);
   const m=pt.mesh,still=Math.abs(pairPv.x-m.position.x)+Math.abs(pairPv.y-m.position.y)+Math.abs(pairPv.z-m.position.z)<1e-9&&Math.abs(pairQa.dot(m.quaternion))>1-1e-12;
   if(moved||!still)scene.updateMatrixWorld();
   if(still)return; // nothing moved: not a single float is rewritten (the frames on it stay exactly where they are)
   pairMb.copy(m.matrix);m.position.copy(pairPv);m.quaternion.copy(pairQa);m.updateMatrix();
   pairMa.copy(pairMb).invert().premultiply(m.matrix); // new * old^-1: how the partner's own space moved inside the holder
   for(const pl of planes){ // the frames that belong to the partner go with it (a frame held by a hand follows that hand instead)
    if(!pl.own||pl.obj.parent!==holder||draggedBy(pl,null))continue;
    const o=pl.obj,s=o.scale.x;pairMb.compose(o.position,o.quaternion,o.scale).premultiply(pairMa).decompose(o.position,o.quaternion,o.scale);o.scale.setScalar(s);
   }
   m.updateMatrixWorld(true);
  };
  // the partner's content box and creep skip, the primary's two cost savers (refreshContentBox / skipTick) on the partner's own data. Its rays that cross only air were all marched to the far end of the box
  // (boxH stayed 0, useSkip 0): two volumes at max zoom ran the shader for every covered pixel of both. Same rules, its own state: the box from its brick table and shown set (vr-content-box.js createContentBox), the bits
  // from its combined texture's bytes for the mask it holds (vr-skip-occupancy.js createSkipState); neither changes a pixel the partner draws (a ray that is kept renders as before, a skipped sample is one the loop would pass anyway)
  const pairBoxSkip=pt=>{
   const u2=pt.u,t=pt.t;
   const r=pt.cb.step({grid:pt.grid,halfExt:pt.halfExt,segA:u2.segA.value,editMaskOnly:u2.editMaskOnly.value,slices:u2.planeCount.value>0&&u2.sliceOpacity.value>0,air:+u2.sliceAir.value,off:(settings.boxDiag|0)===1});
   const segOnly=(settings.boxDiag|0)!==1&&pt.cb.segOk&&pt.cb.sl&&u2.sliceSegOnly.value>=0.5;
   if(r.changed||segOnly!==pt.cbSliceSegOnly){setSliceSegBox(u2,segOnly,pt.halfExt,pt.cb.segLo,pt.cb.segHi);pt.cbSliceSegOnly=segOnly}
   if(r.changed){u2.boxC.value.set(r.c[0],r.c[1],r.c[2]);u2.boxH.value.set(r.h[0],r.h[1],r.h[2])}
   let sr=null;
   if(t.combo&&u2.clsTex.value===t.combo){
    let shown=0;for(let i=0;i<4;i++)if(u2.segA.value[i].w>0.5)shown|=1<<i;
    const sk=t.skip||(t.skip=createSkipState({dims:t.dims,chan:pt.cls.chan,budgetMs:1,makeTexture:bits=>makeSkipTexture(bits,skipGrid(t.dims)),touchTexture:x=>{x.needsUpdate=true}}));
    sr=sk.step({data:t.combo.image.data,cls4:pt.four?t.cls4?.image?.data||null:null,busy:!!t.rb?.busy,content:t.comboMask,shown,off:(settings.skipDiag|0)===0});
   }
   u2.useSkip.value=sr?sr.use:0;u2.skipTex.value=sr&&sr.use?sr.tex:skipDummy();
  };
  pairFrame=()=>{
   const pt=pair;if(!pt)return;
   if(!material||!mesh?.parent){if(pt.on){stopSceneBench();pairHide(pt);clearPairZoom()}return}
   if(!pt.on)pairShow(pt);
   pairOutlineFrame(pt);
   {readHead();mesh.getWorldPosition(pairOrd);const dp=head.distanceTo(pairOrd);pt.mesh.getWorldPosition(pairOrd);pt.nearer=head.distanceTo(pairOrd)<dp} // which box is nearer to the head: pairRender sets the draw order from it
   const u=material.uniforms,u2=pt.u,t=pt.t;
   if(t.rb?.busy){changedCombo.add(t.combo.image.data);const done=t.rb.tick();t.comboMask=t.rb.contentMask;if(done)pairApplyCombo(pt)}
   pairRefreshCombo(pt);
   for(let i=0,n=u.planeCount.value;i<n;i++)u2.cutPlanes.value[i].copy(pairPl[i]);u2.planeCut.value=pairCutBits; // the partner's own sections (worked out with the primary's in the loop above, in its own space); the primary's are parked here
   u2.stepSize.value=baseStep>0?pt.baseStep*u.stepSize.value/baseStep:pt.baseStep; // the primary's quality factor (auto quality, 描画の細かさ) on the partner's own step
   const safe=t.rb?t.rb.safeMask:t.comboMask,sh=pairShownMask(pt.order,pt.cls.chan,pairShownKey),held=pairHeldMask(sh,safe),slotKeys=gpuSegmentOrder();
   for(let i=0;i<4;i++){
    const key=pt.order[i],has=!!key&&pt.cls.chan[i]>=0,own=has?pt.segs[key]:null,sp=has?segmentState[key]:null;
    u2.segA.value[i].set(own?.min||0,own?.max||0,1,has?pairSlotShown(held,safe,i,pairShownKey(key)):0);
    pairColor.set(sp?.color||pt.colors?.[key]||'#ffffff');u2.segC.value[i].set(pairColor.r,pairColor.g,pairColor.b,has&&segMode[key]===1?1:0); // the colour, the simple mode and the material are the PRIMARY's, by segment key
    const mat=MATERIALS[materialKey(sp?.material)];u2.segM.value[i].set(mat.ambient,mat.spec,mat.shininess,0);
    const j=has?slotKeys.indexOf(key):-1;if(j>=0)u2.ctShadeRange.value[i].copy(u.ctShadeRange.value[j]);else u2.ctShadeRange.value[i].set(0,1);
   }
   pairBoxSkip(pt); // after the partner's shown set of this frame is written
  };
  pairRender=low=>{
   const pt=pair;if(!pt||!pt.on)return;
   // the draw order (a mesh's renderOrder): drawn directly the two translucent volumes blend BACK TO FRONT (the farther one first, the nearer goes over it); in the low-resolution path both composites read the same low-resolution pixel at the same
   // depth and the later one is rejected (Less), so the NEARER one must come first (it is the one whose box the pixel belongs to)
   pt.mesh.renderOrder=low?(pt.nearer?0.5:1.5):(pt.nearer?1.5:0.5);
   const pk=pairVariant(pt),nh=hideFreeOf(pt,pt.u,pk,true); // view-perf: the partner's hide-free copy while nothing of it is hidden (a partner has no part)
   if(low){pt.rayMesh.matrixWorld.copy(pt.mesh.matrixWorld);pt.rayMesh.material=(nh?nh.rays:pt.rays)[pk];pt.mesh.material=pt.comp}
   else pt.mesh.material=(nh?nh.variants:pt.vars)[pk];
  };
  // the partner's analysis colour table. A partner result is matched to the primary's by ATLAS ID (the bone it is: the two datasets list their results in different orders, ids / list positions do not correspond; sample7 vs
  // sample7/arthritis checked): the primary's shown flag, highlight and region-colour-off rule apply to it, and it takes the primary's colour (both of one bone look alike). A result with no atlas ID or none in the primary
  // stays shown in its own colour and is never highlighted.
  const pairPrimaryOf=(pt,e)=>{const a=pt.atlasOf.get(e.rid);return a==null?null:analysisRegions.find(r=>r.atlasId===a)||null};
  // the primary's result of each bone, for the name cards (pairPins, every frame): one table (atlas ID -> the first result with it, what analysisRegions.find gave), made again only when the primary's
  // list changed (vr-pair-view.js createAtlasIndex), instead of a find over the whole list for every result of the partner in every frame
  const pairAtlas=createAtlasIndex();
  pairRegionLut=()=>{
   const pt=pair;if(!pt)return;
   const a=pt.lut.image.data,L=pt.regionList,pr=L.map(e=>pairPrimaryOf(pt,e));a.fill(0);
   const at=highlightIndex(L.map((e,i)=>({rid:pr[i]?pr[i].id:-e.rid,shown:!pr[i]||regionVisible(pr[i])})),highlightRid),lit=anyLit(at,highlightChildRid?childHlAt():-1); // a lit child dims the partner's results too (as the primary's: refreshRegionLut)
   L.forEach((e,i)=>{const o=(i+1)*4;if(o+3>=a.length)return;
    const p=pr[i];lutColor.setHex(Number.isFinite(p?.color)?p.color:e.color);a[o]=lutColor.r;a[o+1]=lutColor.g;a[o+2]=lutColor.b;
    a[o+3]=regionLutAlpha(typeof e.segMask==='number'?e.segMask:0,{shown:p?regionColorSeen(p.id):!regionColorOff,hidden:regionHidden(p)}); // an earlier change: the primary's result of the same bone hidden (its shape) = the partner's is hidden too
    if(lit){pairRgb[0]=a[o];pairRgb[1]=a[o+1];pairRgb[2]=a[o+2];const m=a[o+3]|0,sl=m?31-Math.clz32(m&-m):-1,sg=sl>=0?segmentState[pt.order[sl]]:null;let base=null;if(sg?.color){lutColor.set(sg.color);pairBase[0]=lutColor.r;pairBase[1]=lutColor.g;pairBase[2]=lutColor.b;base=pairBase}
     const c=highlightColor(pairRgb,base,i===at?'on':'other');a[o]=c[0];a[o+1]=c[1];a[o+2]=c[2]}});
   {let any=0;for(let i=1;i<=L.length&&i<256;i++)if(regionLutHiddenSlots(a[i*4+3])){any=1;break}pt.u.regionAnyHidden.value=any} // the partner's own value, from its table
   pt.lut.needsUpdate=true;pt.u.regionLut.value=pt.lut;
  };
  // ---- stage 3: the laser, the points, the distances and the name cards of the partner. The partner's data is picked like the primary's (its classification on the CPU, its own box and planes); its points / distances live in
  // its own store (pt.store, vr-pair-store.js: never the project's); its bone name cards follow the primary's (below). Everything here is reached through `px` (assigned at the end of this block) and is a no-op without a partner.
  const pairChans=pt=>{const mask=pairShownMask(pt.order,pt.cls.chan,pairShownKey),chs=[];for(let i=0;i<4;i++)if(mask>>i&1&&pt.cls.chan[i]>=0)chs.push(pt.cls.chan[i]);return chs};
  const pairLive=()=>{const pt=pair;return pt&&pt.on&&pt.mesh.parent?pt:null};
  const pairHiddenVoxel=pt=>pt?.vp?.rg&&pt.lut?hiddenRegionVoxelOf(pt.vp.rg,pt.vp.dims,pt.lut.image.data,pt.vp.cls.chan,2,1):null; // an earlier change: the partner's hidden results (pairRegionLut's hide bits), skipped as the primary's
  // the card of a partner result (the hover chip and the pinned name card): its colour and name are the primary's result of the same bone (atlas ID) when there is one, else its own
  const pairCard=(pt,e,p0)=>{ // p0: the primary's result of the same bone when the caller has it (pairPins), else looked up here
   const reg=e&&pt.regById.get(e.rid);if(!reg)return null;
   const c=pt.cards.get(reg.id)||{rid:'pp'+reg.id,color:0,mm3:0,segmentKeys:reg.segmentKeys,title:''};pt.cards.set(reg.id,c);
   const p=p0===undefined?pairPrimaryOf(pt,e):p0;c.color=Number.isFinite(p?.color)?p.color:reg.color;c.mm3=reg.mm3;
   c.title=regionChipTitle(p||{id:reg.id,name:reg.name,atlasId:reg.atlasId,segmentKeys:reg.segmentKeys},tr);return c;
  };
  const pairHit=c=>{ // the laser's first tissue of the partner (the same march as volumeHitRay, in the partner's object space; the shown set is the primary's rule by segment key)
   const pt=pairLive();if(!pt||!pt.vp||diagAn.noLabels)return null;
   const chs=pairChans(pt);if(!chs.length)return null;
   if(c)setRay(c);
   const vp=pt.vp,o=tmpVo.copy(raycaster.ray.origin),q=tmpVq.copy(o).add(raycaster.ray.direction);pt.mesh.worldToLocal(o);pt.mesh.worldToLocal(q);q.sub(o);
   const u=pt.u,hi=marchClassificationHitInfo(o,q,vp.halfExt,vp.dims,vp.cls,chs,u.cutPlanes.value,u.planeCount.value,u.planeCut.value,0,Infinity,pairHiddenVoxel(pt)); // an earlier change: through a hidden result (the partner's table)
   if(!hi)return null;
   const si=vp.cls.chan.indexOf(hi.ch),[w,h]=vp.dims,hk=hi.x+w*(hi.y+h*hi.z),idR=vp.rg?vp.rg[2*hk]:0,idG=vp.rg?vp.rg[2*hk+1]:0,hidOf=j=>{const q=j?pt.regionList[j-1]:null,qp=q?pairPrimaryOf(pt,q):null;return !!qp&&regionHidden(qp)},id0=idR&&hidOf(idR)&&idG!==idR?idG:idR,e=id0?pt.regionList[id0-1]:null,pp=e?pairPrimaryOf(pt,e):null,id=e&&(!pp||!regionHidden(pp))?id0:0; // an earlier change: a hidden colour-index result: the hide index's own (as the primary's pick) // a result the primary hides (its SHAPE) is not picked (as the primary's own; an earlier change stage 3: a colour-off one keeps its card)
   const voxel=surfaceActive()?surfaceVoxelFromHit(hi,o,q,{halfExt:vp.halfExt,dims:pt.srcDims,clsDims:vp.dims}):null;
   return{pair:true,distance:hi.t,key:pt.order[si]||'',id,pr:id?pairCard(pt,e):null,childKey:'',voxel,local:new THREE.Vector3(o.x+q.x*hi.t,o.y+q.y*hi.t,o.z+q.z*hi.t)};
  };
  const pairSection=c=>{ // where the laser meets the SELECTED section inside the partner's box (only a section that belongs to the partner has a plane there: the frame loop writes it in the partner's own space, the other sections are parked)
   const pt=pairLive();if(!pt||!section.on||bench.noSection||!section.selected)return null;
   const u=pt.u,n=u.planeCount.value,idx=planes.indexOf(section.selected);if(!n||idx<0||idx>=n)return null;
   setRay(c);const o=tmpVo.copy(raycaster.ray.origin),q=tmpVq.copy(o).add(raycaster.ray.direction);pt.mesh.worldToLocal(o);pt.mesh.worldToLocal(q);q.sub(o);
   const r=sectionRayHit(o,q,{halfExt:pt.halfExt,dims:pt.srcDims,planes:u.cutPlanes.value,count:n,cutBits:u.planeCut.value,only:idx});
   return r?{pair:true,t:r.t,distance:r.t,voxel:r.voxel,plane:r.plane,point:r.point}:null;
  };
  const pairSectionTissue=(pt,hit)=>{const vp=pt.vp;if(!vp||!hit?.point)return false;const chs=pairChans(pt);return classifiedAt(hit.point,vp.halfExt,vp.dims,vp.cls,chs,pairHiddenVoxel(pt))}; // a point is recorded on a section only where it shows tissue (the primary's rule)
  // the pinned name cards of the partner FOLLOW the primary: a card is there while the result of the same bone (atlas ID) has its card pinned on the primary and is shown (so unpinning / hiding it there takes this one too); a result
  // with no match in the primary has its own project card. Anchor and moved place are the partner's own (its .vrlab: another dataset, other voxels). Plain placement (no tissue judgement / limit): the GPU depth hides a card behind tissue.
  const placePairLabel=(pt,lb)=>{
   const k=labelScale();lb.m.scale.set(k*lb.wr,k*lb.hr,k);
   lb.world.copy(lb.anchor);pt.mesh.localToWorld(lb.world);
   if(lb.off){
    const d=labelLocal(lb.anchor,lb.off,vrVoxelStep(pt.halfExt,pt.srcDims));lb.m.position.set(d.x,d.y,d.z);pt.mesh.localToWorld(lb.m.position);lb.m.lookAt(head);lb.m.updateMatrixWorld(true);
    tmpLb.copy(lb.world);lb.m.worldToLocal(tmpLb);const e=rectEdgePoint(tmpLb.x,tmpLb.y,LABEL_W/2,LABEL_H/2);tmpLe.set(e.x,e.y,0);lb.m.localToWorld(tmpLe);
    setLeaderIfMoved(lb.line.geometry.attributes.position,lb.world.x,lb.world.y,lb.world.z,tmpLe.x,tmpLe.y,tmpLe.z);lb.m.visible=true;lb.line.visible=true;return;
   }
   tmpLb.subVectors(head,lb.world).normalize();lb.m.position.copy(lb.world).addScaledVector(tmpLb,0.012);lb.m.position.y+=labelRise(lb);lb.m.lookAt(head);
   setLeaderIfMoved(lb.line.geometry.attributes.position,lb.world.x,lb.world.y,lb.world.z,lb.m.position.x,lb.m.position.y-cardHalfH(LABEL_H,lb.hr,k),lb.m.position.z);
   lb.m.visible=true;lb.line.visible=true;
  };
  // ---- the name cards of a pair are on BOTH sides. A card of the partner is there while the primary's result of the same bone (atlas ID) has its card pinned and is shown
  // (so a tap on the primary's bone, or on the card, takes both); its place is, in this order: the one a tap on the PARTNER's bone gave (kept for the session only, pt.sess), the partner's own .vrlab one (reg.label), else the surface
  // of the result as the head sees it, worked out ONCE (surfaceAnchor, as the PC pins; cached in pt.sess, also when there is none: then the representative voxel). A result of the partner with no same bone on the primary has a card of its own
  // (.vrlab one, or a tapped place), switched by a tap for the session only. pt.sess: Map(result id -> {lab:{anchor}|null} | {off:true}); it goes with the partner (unbindPair).
  const tmpSa=new THREE.Vector3();
  const surfaceAnchorOf=(reg,m,he,dm)=>{ // the surface of a result (runsBySlice, voxels of dm) seen from the head, in m's box; the representative voxel when the ray finds none; null without voxels
   const inside=resultRepresentativeVoxel(reg);if(!inside)return null;
   readHead();m.updateWorldMatrix(true,false);tmpSa.copy(head);m.worldToLocal(tmpSa);const eye=voxelFromLocalVr(tmpSa,he,dm);
   let a=null;try{a=surfaceAnchor({contains:(i,j,k)=>analysisRunsContain(reg.runsBySlice,i,j,k),eye,target:inside})}catch{a=null}
   return clampVoxel(a||inside,dm);
  };
  const pairCardLab=(pt,reg,p)=>{ // the label (place) of the partner's card of result `reg` whose primary result is p (or null): see above
   const s=pt.sess.get(reg.id);
   if(s)return s.off?null:s.lab;
   if(reg.label)return reg.label;
   if(!p)return null;
   const a=surfaceAnchorOf(reg,pt.mesh,pt.halfExt,pt.srcDims),lab=a?{anchor:a}:null;pt.sess.set(reg.id,{lab});return lab;
  };
  const pairRegOfHit=(pt,hit)=>{const e=hit?.id?pt.regionList[hit.id-1]:null;return e?pt.regById.get(e.rid)||null:null};
  // a tap on the partner's bone (label mode). With the same bone on the primary: its card is switched, as a tap on the primary's bone does (the project's label: setRegionLabel), the partner's card is put at the tapped place; without:
  // the partner's own card, for this session. Returns whether anything was done.
  const pairToggle=(c,hit)=>{
   const pt=pairLive();if(!pt||!pt.vp)return false;
   const reg=pairRegOfHit(pt,hit);if(!reg)return false;
   const p=pairPrimaryOf(pt,{rid:reg.id});
   if(p){
    if(p.label){setRegionLabel(p,null);pt.sess.delete(reg.id);pulse(c,0.2);return true}
    if(!vrHalfExt||!vrDims||!mesh)return false;
    const a=surfaceAnchorOf(p,mesh,vrHalfExt,vrDims);if(!a)return false; // the primary's card goes on ITS surface (the partner's voxel is not a place of the primary)
    setRegionLabel(p,{anchor:a});pt.sess.set(reg.id,{lab:{anchor:clampVoxel(voxelFromLocalVr(hit.local,pt.halfExt,pt.srcDims),pt.srcDims)}});pulse(c);return true;
   }
   const s=pt.sess.get(reg.id),shownNow=s?!s.off&&!!s.lab:!!reg.label;
   if(shownNow){pt.sess.set(reg.id,{off:true});pulse(c,0.2)}
   else{pt.sess.set(reg.id,{lab:{anchor:clampVoxel(voxelFromLocalVr(hit.local,pt.halfExt,pt.srcDims),pt.srcDims)}});pulse(c)}
   return true;
  };
  // a tap on a card of the partner (rid 'pp<n>'): the cards of both sides go
  const pairUnpin=(c,rid)=>{
   const pt=pair;if(!pt)return false;
   const reg=pt.regs.find(r=>'pp'+r.id===rid);if(!reg)return false;
   const p=pairPrimaryOf(pt,{rid:reg.id});
   if(p){if(p.label)setRegionLabel(p,null);pt.sess.delete(reg.id)}else pt.sess.set(reg.id,{off:true});
   pulse(c,0.2);return true;
  };
  // a card of the partner held by a laser (rid 'pp<n>'): the world point P becomes its offset (voxel units) from its anchor in the PARTNER's space, with the step placePairLabel draws it with (vrVoxelStep of the partner's own box),
  // written to the session copy only (pt.sess); the partner's .vrlab label (reg.label) is never changed. pairPins sees the new object and moves the card.
  const pairDragCard=(rid,P)=>{
   const pt=pairLive();if(!pt)return false;
   const reg=pt.regs.find(r=>'pp'+r.id===rid),lb=reg?pt.pins.get(reg.id):null;if(!reg||!lb?.lab)return false;
   tmpPl.set(P.x,P.y,P.z);pt.mesh.worldToLocal(tmpPl);
   const next=withOffset(lb.lab,offsetForLocal(lb.anchor,tmpPl,vrVoxelStep(pt.halfExt,pt.srcDims)));if(!next)return false;
   pt.sess.set(reg.id,{lab:next});return true;
  };
  // a long press on the partner's card: its moved place goes (the offset); true when there was one to take away
  const pairResetCard=rid=>{
   const pt=pair;if(!pt)return false;
   const reg=pt.regs.find(r=>'pp'+r.id===rid),lb=reg?pt.pins.get(reg.id):null;if(!reg||!lb?.lab?.offset)return false;
   const next=withOffset(lb.lab,null);if(!next)return false;
   pt.sess.set(reg.id,{lab:next});return true;
  };
  const pairPins=()=>{
   const pt=pair;if(!pt)return;
   const live=!!pairLive()&&!labelsHidden,am=pairAtlas.get(analysisRegions);
   for(const reg of pt.regs){
    let lb=pt.pins.get(reg.id);const e=pt.entryOf.get(reg.id); // e: the shown results only (the partner's segments of it are available)
    const p=atlasPrimary(am,pt.atlasOf.get(reg.id));
    if(p&&!p.label)pt.sess.delete(reg.id); // the primary's card is gone: the place the partner's had goes too (the next pin works it out afresh)
    const shown=live&&!!e&&(p?(!!p.label&&pairShapeShown(p)&&labelSegmentsShown(p.segmentKeys,vrSegShown)):pairShapeShown(null)&&labelSegmentsShown(reg.segmentKeys,pairShownKey)),lab=shown?pairCardLab(pt,reg,p):null;
    if(!lab){if(lb){lb.m.visible=false;lb.line.visible=false}continue}
    if(!lb){lb=makeLabel();lb.rid='pp'+reg.id;pt.pins.set(reg.id,lb)}
    drawLabel(lb,{id:0,key:'',childKey:'',pr:pairCard(pt,e,p)},false,false);
    if(lb.lab!==lab){lb.lab=lab;const a=voxelToLocal(lab.anchor,pt.halfExt,pt.srcDims);lb.anchor.set(a.x,a.y,a.z);lb.off=leaderVisible(lab)?lab.offset:null}
    pinOcclusion(lb,false);placePairLabel(pt,lb);
   }
  };
  Object.assign(px,{hit:pairHit,sec:pairSection,sectionTissue:pairSectionTissue,pins:pairPins,primaryOf:pairPrimaryOf,card:pairCard,toggle:pairToggle,unpin:pairUnpin,cards:()=>pair?pair.pins:NO_CARDS});
  Object.assign(px,{drag:pairDragCard,reset:pairResetCard}); // a card of the partner held by a laser / put back by a long press (dragPin / resetPin)
  const unbindPair=pt=>{
   if(!pt)return;
   const wasShown=pair===pt&&pt.on;
   if(wasShown)stopSceneBench(); // restore the old plane pose before remapping partner sections
   // the sections that were put on the partner come back to the primary (their centre was inside the partner's box: left there it would lie outside the primary's box and cut the primary wholly): the same place seen from the primary's own box, brought inside it (bug 3)
   for(const pl of planes){
    if(!pl.own)continue;pl.own=false;pl.ownFlash=0;
    if(pl.obj.parent!==holder)continue;
    const p=pl.obj.position;tmpIm.copy(pt.mesh.matrix).invert();tmpIv.set(p.x,p.y,p.z).applyMatrix4(tmpIm);pl.obj.quaternion.premultiply(tmpIq.copy(pt.mesh.quaternion).invert()); // the frame as the partner's own space sees it (the partner may have been moved / turned since it was put there)
    const c={x:tmpIv.x,y:tmpIv.y,z:tmpIv.z},k=vrHalfExt?snapPlaneCenterIntoBox(c,qRot({x:pl.obj.quaternion.x,y:pl.obj.quaternion.y,z:pl.obj.quaternion.z,w:pl.obj.quaternion.w},{x:1,y:0,z:0}),vrHalfExt):c;
    pl.obj.position.set(k.x,k.y,k.z);
   }
   dropPairGrips(); // a hand that holds the partner lets it go with it
   if(pair===pt)pair=null; // the frame hooks stay assigned: each returns at once while `pair` is null (a later pair needs them)
   try{pairHide(pt)}catch{}
   if(wasShown)clearPairZoom();
   if(pt.outline){pt.outline.removeFromParent();pt.outline.geometry.dispose();pt.outline.material.dispose();pt.outline=null} // the section box's outline
   uploadQueue.drop(k=>k.startsWith('pair'+pt.job.gen+'-')); // an upload still queued would copy into a texture that is about to go
   // stage 3: what belonged to the partner goes with it: its points / distances (and every state that names one), its markers, its name cards, its undo steps
   try{pt.store.clear()}catch{} // pointsChanged: the selection, a point being moved and the point ring let go of an id that is gone
   try{pt.offStore?.()}catch{}pt.offStore=null;
   try{pt.markers?.dispose();pt.measure?.dispose()}catch(e){console.warn('partner markers: release failed',e)}pt.markers=pt.measure=null;
   for(const [k,lb] of pt.pins)dropPin(k,lb);pt.pins.clear();pt.cards.clear();pt.sess.clear();pt.vp=null;
   undo.dropWhere(o=>isPairId(o.id)||isPairId(o.c?.id));
   for(const c of controllers){const ld=c.userData.lblDrag;if(ld&&(isPairId(ld.id)||(ld.pin&&typeof ld.id==='string')))c.userData.lblDrag=null;if(c.userData.res?.ref&&c.userData.res.ref.pair)c.userData.res={kind:'none',ref:null};c.userData.pairHit=null}
   if(measureHintHand&&isPairId(measureHintHand.id))measureHintHand=null;
   pt.t.rb?.dispose();pt.t.rb=null;pt.t.comboSrc?.dispose();
   for(const k of ['vol','bricks','sliceVol','clsTex','cls4Tex','regionTex'])pt.u[k].value=dummyEdit; // the uniforms stop pointing at the textures first
   pt.u.useSkip.value=0;pt.u.skipTex.value=skipDummy();pt.u.boxC.value.set(0,0,0);pt.u.boxH.value.set(0,0,0);pt.u.segBoxH.value.set(0,0,0);pt.cbSliceSegOnly=false;pt.t.skip?.dispose();pt.t.skip=null; // the partner's creep-skip bits (a GPU texture) go with it
   for(const m of Object.values(pt.vars))m.dispose();for(const m of Object.values(pt.rays))m.dispose();pt.comp.dispose();pt.lut.dispose();
   if(pt.nh){for(const m of Object.values(pt.nh.variants))m.dispose();for(const m of Object.values(pt.nh.rays))m.dispose();pt.nh=null} // view-perf: its hide-free copy
   for(const x of pt.sink)x.dispose();pt.sink.length=0;pt.P2=null;pt.t.combo=null;pt.t.cls4=null;
  };
  // binds the partner's prepared data P2 (prepareVrDataFrom of vr-pair-data.js partnerInputs `inp`): upload in slices, compile what is new, then show it beside the primary
  const bindPair=async(job,P2,inp,series)=>{
   partRestoreAll(); // an earlier change: a part taken out and a pair are not shown together (the third volume at max zoom is not measured)
   if(!running||!mesh||!material||!unifs||ui.swapBusy)throw new Error('the session has no data to place a partner beside');
   const live=()=>!!running&&pairJob===job&&!!meshObj&&!!vd&&!ui.swapBusy,sink=[],keys=[],K=n=>{const k='pair'+job.gen+'-'+n;keys.push(k);return k};
   const grid=P2.half||P2.vd,vdN=P2.vd,dims=grid.dims,cls=P2.cls,four=!!cls?.chan.includes(3),order=inp.order;
   if(!grid.data||!grid.bricks||!cls||!P2.dist)throw new Error('the partner data is incomplete');
   let u2=null,vars=null,rays=null,comp=null,lut=null,ok=false;
   try{
    const gv=slicedTexture(K('vol'),grid.data,dims,2,THREE.RGFormat,THREE.UnsignedByteType,THREE.LinearFilter,sink),gb=smallTexture(grid.bricks,grid.brickDims,sink);
    const pc=P2.combo&&P2.combo.dims.join()===dims.join()?P2.combo:null;let cdata=pc?pc.data:null,cmask=pc?pc.mask:0;
    // The archive corrects changed alpha per slice, including a later change of the partner mask.
    if(!cdata){cmask=pairShownMask(order,cls.chan,pairShownKey);cdata=combineClassificationDistance(cls,P2.dist,cmask,null,{four});if(!cdata)throw new Error('the partner classification is empty')}
    const gc=slicedTexture(K('combo'),cdata,dims,4,THREE.RGBAFormat,THREE.UnsignedByteType,THREE.LinearFilter,sink);
    const g4=four?slicedTexture(K('cls4'),P2.cls4||fourthChannelBytes(cls),dims,1,THREE.RedFormat,THREE.UnsignedByteType,THREE.LinearFilter,sink):null;
    const rg=P2.region?.data&&P2.region.rg?slicedTexture(K('region'),P2.region.rg,P2.region.dims,2,THREE.RGFormat,THREE.UnsignedByteType,THREE.NearestFilter,sink):null; // an earlier change: R = colour index, G = hide index
    if((await Promise.all(keys.map(k=>uploadQueue.whenDone(k)))).includes(false)){if(!live())throw new Error('cancelled');throw new Error('the partner upload did not finish')} // false: the job was dropped (a stop = cancelled, anything else = failed)
    if(!live())throw new Error('cancelled');
    const step=marchStep(vdN.halfExt,dims);
    u2=pairUniforms(volumeUniforms({halfExt:vdN.halfExt,dims,brickDims:grid.brickDims,step,calibration:vdN.calibration},{v:gv,b:gb},settings),unifs);
    u2.sliceVol.value=gv; // the 256 grid serves the partner's cross-sections too (stage 2: no 512 grid for the partner)
    u2.useCls.value=1;u2.clsChan.value.set(...cls.chan);u2.clsTex.value=gc;u2.cls4Tex.value=g4||dummyEdit;u2.editTex.value=dummyEdit;u2.distTex.value=dummyEdit;u2.childTex.value=dummyEdit;u2.childLut.value=dummyLut();u2.childAnyHidden.value=0;u2.skipTex.value=skipDummy();u2.regionTex.value=rg||dummyEdit;
    u2.voxelMin.value=Math.min(2*vdN.halfExt[0]/dims[0],2*vdN.halfExt[1]/dims[1],2*vdN.halfExt[2]/dims[2]);u2.voxelSize.value.set(...depthVoxelSize(vdN.halfExt,dims,[series.columns,series.rows,series.slices.length]));
    lut=new THREE.DataTexture(new Float32Array(256*4),256,1,THREE.RGBAFormat,THREE.FloatType);lut.minFilter=lut.magFilter=THREE.NearestFilter;lut.generateMipmaps=false;lut.needsUpdate=true;u2.regionLut.value=lut;
    // the program set of the partner's data (with / without analysis results; the same programs as the primary's when the defines agree), compiled BEFORE it is shown
    const base=makeVolumeBase(definesOfKey(setKeyOf(P2)),u2);vars=materialVariants(base);rays=rayVariantsOf(vars);
    comp=new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:compositeVertex,fragmentShader:compositeFragment,side:THREE.BackSide,toneMapped:false,depthWrite:true,transparent:false,
     depthFunc:THREE.LessDepth, // where the two boxes overlap on the screen both composites read the same low-resolution pixel at the same depth: the later one must not blend it a second time (Less: an equal depth is rejected)
     blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,uniforms:{...compMaterial.uniforms,halfExt:{value:new THREE.Vector3(...vdN.halfExt)}}}); // the low-resolution target and its sizes are the primary's objects
    const vk=four?[...VARIANT_KEYS,...VARIANT_KEYS4]:VARIANT_KEYS;
    await compileVariantPrograms(renderer,vk.map(k=>vars[k]),vk.map(k=>rays[k]),[comp],live);
    if(!live())throw new Error('cancelled');
    const m2=new THREE.Mesh(meshObj.geometry,vars.full);m2.frustumCulled=false;m2.renderOrder=1.5; // after the primary's (1): its composite comes second
    const delta=[pairOffsetX(vd.halfExt,vdN.halfExt),0,0];m2.position.set(delta[0],0,0);
    const r2=new THREE.Mesh(meshObj.geometry,rays.full);r2.matrixAutoUpdate=false;r2.matrixWorldAutoUpdate=false;r2.frustumCulled=false;
    const pt={job,P2,order,cls:{chan:cls.chan},four,u:u2,grid:{bricks:grid.bricks,brickDims:grid.brickDims,dims},cb:createContentBox(),t:{combo:gc,cls4:g4,comboMask:cmask,rb:null,dims,comboSrc:null},cls4On:false,reqMask:-1,mesh:m2,rayMesh:r2,comp,vars,rays,lut,regionList:P2.region?.list||[],atlasOf:new Map((inp.regions||[]).filter(r=>r.atlasId!=null).map(r=>[r.id,r.atlasId])),sink,delta,baseStep:step,segs:inp.segments,colors:inp.segmentColors,on:false,apos:new THREE.Vector3(),aquat:new THREE.Quaternion(),
     // stage 3: the picking / points / name cards of the partner
     benchName:job.id===pairInfo.id&&job.dir===pairInfo.dir&&pairInfo.id?pairNameOf():(ja?'持ち込みの比較データ':'Imported comparison data'),longUnits:2*Math.max(...vdN.halfExt),longMm:longestMm(physicalExtentsMm({columns:series.columns,rows:series.rows,slices:series.slices.length},[series.spacingX,series.spacingY,series.spacingZ])),fp:datasetFingerprint(series),srcDims:{columns:series.columns,rows:series.rows,slices:series.slices.length},halfExt:vdN.halfExt,spacing:seriesSpacing(series),
     vp:{cls,dims,halfExt:vdN.halfExt,rg:P2.region?.rg&&P2.region.dims.join()===dims.join()?P2.region.rg:null}, // the classification stays on the CPU for the laser (P2.cls is let go below: the textures hold their own copies)
     regs:inp.regions||[],regById:new Map((inp.regions||[]).map(r=>[r.id,r])),entryOf:new Map((P2.region?.list||[]).map(e=>[e.rid,e])),cards:new Map(),pins:new Map(),sess:new Map(),
     store:createPairStore(),markers:null,measure:null,offStore:null,
     outline:(()=>{const bg=new THREE.BoxGeometry(1,1,1),g=new THREE.EdgesGeometry(bg);bg.dispose();const o=new THREE.LineSegments(g,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,depthTest:false,depthWrite:false}));o.renderOrder=2;o.visible=false;o.frustumCulled=false;return o})()}; // the outline of the box a lit section belongs to (pairOutlineFrame): ONE line object, moved between the two boxes
    {const store=pt.store,deps={getComments:store.getComments,getMarkersShown,getMeasurements:store.getMeasurements,setLabelOffset:store.setLabelOffset};
     pt.markers=createVrPointMarkers(THREE,scene,deps);pt.measure=createVrMeasure(THREE,scene,deps);pt.offStore=store.onChange(pointsChanged)}
    P2.vd.data=null;P2.combo=null;P2.cls4=null;P2.cls=null; // the textures hold their own copies of what is drawn; the rest of the CPU copies of the 512 grid go (dist stays: the combined texture's rebuild)
    holder.add(pt.outline);pair=pt;job.pt=pt;pairAnchorReset();ok=true;
    pt.k=setKeyOf(P2);hideFreeCompile(pt,u2,four,()=>!!running&&pair===pt); // view-perf: the partner's hide-free copy, in the background (it is shown with its own programs meanwhile)
    pairRefreshCombo(pt);pairRegionLut();pairShow(pt);
    return pt;
   }finally{
    if(!ok){uploadQueue.drop(k=>k.startsWith('pair'+job.gen+'-'));vars&&Object.values(vars).forEach(m=>m.dispose());rays&&Object.values(rays).forEach(m=>m.dispose());comp?.dispose();lut?.dispose();for(const x of sink)x.dispose();sink.length=0}
   }
  };
  pairHost={ready:()=>!!running&&!!mesh&&!!material&&!ui.swapBusy,bind:bindPair,unbind:job=>{if(job)uploadQueue.drop(k=>k.startsWith('pair'+job.gen+'-'));unbindPair(job?.pt||pair)},shown:()=>!!pair?.on}; // unbind: the uploads of a job still preparing / binding go too (it has no pt yet)
  // ---- an earlier change: regions / child segments taken OUT of the body, any number, each moved by its own grip (VR / AR only; not saved; vr-part-view.js: the rules). The method is the Issue's 案A: the SAME textures are drawn again in another box
  // per part (its own pose), where everything but the part's target is "not tissue" (the shader block PART_GLSL, compiled only with VRL_PART, only for the parts' programs; every part shares the compiled programs). The body hides every target by
  // patching its look-up tables right after they are written (partPatchRegion / partPatchChild: a run-time overlay, region.hidden / child.visible are never written); ONE shared copy of the tables, with the targets shown, is the parts' own, so
  // each looks as it did (colour, material). A part's box (the geometry its rays and composite are drawn on) is its target's own bounding box, grown by a few voxels: the rays of a part start inside it, and a part that covers a few pixels
  // costs a few pixels. The way in is the long-press ring (切り出す = the target the laser was on; 戻す on a part = that part only); the menu's すべて元に戻す puts every part back. The grip stays the body's grab: it takes a part where the laser
  // meets one nearer than the body. Nothing is created, uploaded or compiled while no part is out: every hook returns at once on an empty `parts`.
  {
   const PT=PART_TEXT[ja?'ja':'en'];
   // n736: the name of the target on the cut-out board: the one the ring and the menu show (a result's chip title, a child segment's name)
   const cutNameOf=tg=>{try{if(tg.kind==='region'){const e=regionById(tg.rid);return e?regionChipTitle(e,tr):''}return segmentById(tg.key)?.name||''}catch{return ''}};
   let partRes=null,partBusy=false,partUid=0,partRunner=null; // partRunner: the worker that makes the fields of the cut and keeps the answers for the groups it has made (a group seen again costs nothing); let go with the last part and with the session
   const partHolderInv=new THREE.Matrix4(),partHolderQInv=new THREE.Quaternion(),partHolderT=new THREE.Vector3(),partHolderS=new THREE.Vector3();
   const partQ=new THREE.Quaternion(),partM1=new THREE.Matrix4(),partM2=new THREE.Matrix4(),partS=new THREE.Vector3(),partV=new THREE.Vector3(),partV2=new THREE.Vector3(),partV3=new THREE.Vector3();
   const fieldOwn=()=>({partField:{value:partRes.fieldDummy},partOcc:{value:partRes.occDummy},partFieldScale:{value:new THREE.Vector3(1,1,1)},partFieldOff:{value:new THREE.Vector3()},partFieldA:{value:[0,1,2,3].map(()=>new THREE.Vector4())},partFieldB:{value:[0,1,2,3].map(()=>new THREE.Vector4())}}); // an earlier change: the field of the cut (vr-part-view.js partFieldSet; a = b = 0: never cut)
   const ownOf=lutR=>({boxC:{value:new THREE.Vector3()},boxH:{value:new THREE.Vector3()},boxEntry:{value:1},cutPlanes:{value:Array.from({length:MAX_SECTION_PLANES},()=>new THREE.Vector4(1,0,0,PLANE_PARK_W))},planeCount:{value:0},planeCut:{value:0},regionLut:{value:lutR},regionAnyHidden:{value:1},childLut:{value:partRes.lutC},clsTex:{value:partOrigCls().tex},cls4Tex:{value:partOrigCls().cls4},partKind:{value:0},partId:{value:0},partMask:{value:0},...fieldOwn()});
   const partMaterials=own=>{const u=partUniforms(unifs,own),m=partMaterialsOf(setKey,u);return{u,vars:m.vars,rays:m.rays}}; // n736: the maker the page's preparation uses (prepareVrGpu compiles these programs before the session)
   // an earlier change: a field as a texture (C = 1 / 2 / 4 channels: R8 / RG8 / RGBA8, LINEAR, clamped: read as the processing mask is), allocated now and filled in slices by uploadQueue (slicedTexture: a few ms a frame) -> {tex, done: Promise<bool>}
   let fieldSeq=0;
   // The body and a lone extracted part use the same immutable field. An
   // early part can also become the final part without changing its bytes.
   // Share the actual upload only for the same byte array and texture layout;
   // each draw keeps its own coordinate map, lighting and channel selectors.
   const fieldByData=new WeakMap(),fieldByTex=new WeakMap();
   const fieldTexture=(f,C=1)=>{
    const data=f.data,[w,h,d]=f.size,hit=fieldByData.get(data);
    if(hit&&hit.C===C&&hit.w===w&&hit.h===h&&hit.d===d){hit.refs++;return hit}
    const key='partField'+(++fieldSeq),tex=slicedTexture(key,data,f.size,C,C===4?THREE.RGBAFormat:C===2?THREE.RGFormat:THREE.RedFormat,THREE.UnsignedByteType,THREE.LinearFilter,[]);
    tex.wrapS=tex.wrapT=tex.wrapR=THREE.ClampToEdgeWrapping;
    const entry={tex,key,done:uploadQueue.whenDone(key),data,C,w,h,d,refs:1};
    fieldByData.set(data,entry);fieldByTex.set(tex,entry);return entry;
   };
   const fieldUniforms=(u,f,tex,a,b,dims)=>{const m=partFieldMap(f,dims);u.partField.value=tex;u.partFieldScale.value.set(m.scale[0],m.scale[1],m.scale[2]);u.partFieldOff.value.set(m.off[0],m.off[1],m.off[2]);u.partFieldA.value.forEach((v,s)=>v.fromArray(a[s]));u.partFieldB.value.forEach((v,s)=>v.fromArray(b[s]))};
   // A bake that is still drawn takes over its previous owner's reference.
   // Do not drop a queued upload or free its texture until the last release.
   const fieldDrop=(tex,key)=>{
    if(!tex)return;
    const entry=fieldByTex.get(tex);
    if(entry){
     if(--entry.refs>0)return;
     if(fieldByData.get(entry.data)===entry)fieldByData.delete(entry.data);
     fieldByTex.delete(tex);
    }
    if(key)uploadQueue.drop(k=>k===key);tex.dispose();
   };
   // n731 perf 案②: a part's occupancy texture (vr-part-view.js partOccOf: one R8 texel per 8x8x8 cells of its field, a few hundred bytes: uploaded at once), made for the field and the a / b the part reads; null = none (the dummy: every block in)
   const occBodyTexture=o=>{const t=new THREE.Data3DTexture(o.data,...o.dims);t.format=THREE.RGBAFormat;t.type=THREE.UnsignedByteType;t.minFilter=t.magFilter=THREE.NearestFilter;t.unpackAlignment=1;t.needsUpdate=true;return t}; // n731 perf ③: the body's blocks wholly inside the cut (RGBA: slot s)
   const occTexture=(pf,o0)=>{const o=o0||partOccOf(pf),t=new THREE.Data3DTexture(o.data,...o.dims);t.format=THREE.RedFormat;t.type=THREE.UnsignedByteType;t.minFilter=t.magFilter=THREE.NearestFilter;t.unpackAlignment=1;t.needsUpdate=true;return t};
   // the body while parts are out (partKind 0): the same VRL_PART programs as the parts' (three.js shares a program by its text and defines), its own uniforms = the body's (every one by reference) + the field of all the parts.
   // Drawn only when its variant is compiled and the field of the parts out is on the GPU (partBodySet); otherwise the body draws as before (its tables hide the targets by their voxels).
   // an earlier change: the fields of the cut of a set of parts (vr-part-view.js partFieldSet: the body's, each part's on its own box; where parts touch, their joint
   // field and the seams between them, on a worker) are made, uploaded, and then put in place for the body and EVERY part in one go: the body and the parts always read the fields of the same set (every point drawn once; no frame
   // draws half of a change). Serialized: one set after the other; a set that lost a part while it was made (put back) is made again. done() runs in the same go (the part that joins is shown there). -> Promise<bool> (false: not applied)
   // n731 perf ③: the body's cut (set.body.hid: vr-part-view.js partBodyHidOf, on the field's box) as an index source of the combined texture's grid (one byte a voxel; none when the grids differ: hideVMode then stays 0 while
   // parts are out), and the table of it (bit c of a byte hides slot s where channel c is slot s's: the body's partFieldA). partHideSrc() = it while the body draws with that field (b.ok), else null
   const partHideBuild=(r,body0,dims)=>{ // n731 perf ③: made only when the page hides something while parts are out (partHideSrc), from the body's field kept until then: not on the set worker's way
    const t=comboT,td=t?.dims;let h=null;const body={...body0,hid:body0.data?partBodyHidOf(body0.data,body0.size,body0.C):null};
    if(td&&body.hid){
     const [w,hh]=dims,[bw,bh,bd]=body.size,ids=new Uint8Array(td[0]*td[1]*td[2]);
     if(dims.join()===Array.from(td).join()){
      for(let z=0;z<bd;z++)for(let y=0;y<bh;y++){const s0=bw*(y+bh*z);ids.set(body.hid.subarray(s0,s0+bw),body.lo[0]+w*(body.lo[1]+y+hh*(body.lo[2]+z)))}
     }else{ // n731 perf ③: the combined texture's grid is not the index grid (the field's): a texel of it is hidden only where EVERY index voxel it covers is (AND of the channel bits; a voxel outside the field's box hides nothing): the same rule, on the grid the bytes are made on
      const rt=[0,1,2].map(a=>dims[a]/td[a]),cov=a=>{const lo=[],hi=[];for(let X=0;X<td[a];X++){lo.push(Math.floor(X*rt[a]+1e-9));hi.push(Math.ceil((X+1)*rt[a]-1e-9)-1)}return{lo,hi}},cx=cov(0),cy=cov(1),cz=cov(2);
      const inb=(c,a,X)=>c.lo[X]>=body.lo[a]&&c.hi[X]<body.lo[a]+body.size[a];
      for(let Z=0;Z<td[2];Z++){if(!inb(cz,2,Z))continue;for(let Y=0;Y<td[1];Y++){if(!inb(cy,1,Y))continue;for(let X=0;X<td[0];X++){if(!inb(cx,0,X))continue;
       let v=255;for(let k=cz.lo[Z];k<=cz.hi[Z]&&v;k++)for(let j=cy.lo[Y];j<=cy.hi[Y]&&v;j++){const o=bw*(j-body.lo[1]+bh*(k-body.lo[2]))-body.lo[0];for(let i=cx.lo[X];i<=cx.hi[X];i++){v&=body.hid[o+i];if(!v)break}}
       ids[X+td[0]*(Y+td[1]*Z)]=v}}}
     }
     const bits=new Uint8Array(256);for(let s=0;s<4;s++){const c=body.a[s].indexOf(1);if(c>=0)for(let i=1;i<16;i++)if((i>>c)&1)bits[i]|=1<<s}
     h={ids,bits,td:td.join()};
    }
    r.hide=h;r.hidArgs=null;hideSourcesChanged();
   };
   const partHideSet=(r,body,dims)=>{r.hide=null;r.hidArgs={body:{data:body.data,lo:body.lo,size:body.size,C:body.C,a:body.a},dims};hideSourcesChanged()};
   partHideSrc=()=>{const r=partRes;if(!(parts.length&&r?.body?.ok))return null;if(!r.hide&&r.hidArgs&&comboT&&pageHides())partHideBuild(r,r.hidArgs.body,r.hidArgs.dims);return r.hide&&r.hide.td===(comboT?.dims||[]).join()?r.hide:null};
   // ---- n734: the body's cut BAKED into a second copy of the combined texture (and the fourth
   // channel's), made once per set of parts off the frame (vr-part-view.js partBakeRun on the part-set worker: the classification bytes lowered where the field cuts a slot, the distance alpha made conservative for the new surfaces; only the field's box),
   // so that the body is drawn by the ORDINARY program (no VRL_PART: no partOcc / partField / hideAt reads in its rays; the hide-free program while the page hides nothing). The parts keep reading the ORIGINAL texture (PART_OWN clsTex / cls4Tex).
   // The state: r.bake = {tex, cls4Tex (GPU copies), ready (mirrored and the box patched), gen, bodyGen, mask, src (the combined texture it was made from)}, r.bakeBound = the body reads it NOW (the textures, the GPU tables, the programs: one synchronous step,
   // bakeSet). Any change of what it was made from drops it AT ONCE (bakeDrop: the body reads the original again and draws by its field, as 734 does): a change of the parts (partApply), of the shown set or of the combined texture's bytes (a rebuild is running,
   // another texture), of the diagnostic, of the data. Nothing happens without a part.
   let bakeApplying=0,bakeGen=0; // partApply calls in flight (no bake starts meanwhile); the number of the bake wanted (a stale answer is dropped)
   const bakeBoxR=new THREE.Box3(),bakeAt=new THREE.Vector3();
   partBakeOn=()=>!!partRes?.bakeBound;
   partBakeTex=()=>partRes?.bakeBound&&partRes.boundB?{tex:partRes.boundB.tex,cls4:partRes.boundB.cls4Tex,skip:bakeSkipOf(partRes.boundB)}:null; // boundB: the bake the body reads NOW (F: the one of the set before while the next is made)
   const bakeSkipOf=b=>{const bits=b.keep?.skip,t=comboT;if(!bits||!t)return null;return b.skipTex||(b.skipTex=makeSkipTexture(bits,skipGrid(t.dims)))}; // the creep-skip bits of the baked bytes (the worker's, bakeStart: skipBase), as a texture once
   // the classification the PARTS read: the combined texture itself while the body reads the baked one, else what the body reads
   const partOrigCls=()=>{const t=comboT;return partRes?.bakeBound&&t?.combo?{tex:t.combo,cls4:t.cls4||material.uniforms.cls4Tex.value}:{tex:material.uniforms.clsTex.value,cls4:material.uniforms.cls4Tex.value}};
   partClsSync=()=>{if(!parts.length||!material)return;const o=partOrigCls();for(const q of parts){q.u.clsTex.value=o.tex;q.u.cls4Tex.value=o.cls4}};
   // the one synchronous step: the textures, the GPU's tables, the program choice (partBodySet / hideFreeOf read partRes.bakeBound) -- never a frame with the baked bytes and the tables of the other state
   const bakeSet=on=>{
    const r=partRes;if(!r||!material)return;
    const u=material.uniforms,t=comboT,b=on?r.bake:null,swap=!!(on&&r.bakeBound&&r.boundB!==b); // swap (F): the next bake replaces the bound one of the set before, in this one step
    if(!!r.bakeBound===on&&!swap)return;
    r.bakeBound=on;r.boundB=b;partLogEv('bakeSet',on?(swap?'swap':'on'):'off');
    if(on){u.clsTex.value=b.tex;if(b.cls4Tex)u.cls4Tex.value=b.cls4Tex}
    else if(t?.combo){u.clsTex.value=t.combo;if(four&&t.cls4)u.cls4Tex.value=t.cls4}
    bakeLight(on?b:null);
    partClsSync();
    skipTick(false); // the creep-skip bits follow the bytes in this same step
    try{refreshRegionLut();refreshChildLut()}catch(e){console.warn(e)} // on: the tables' GPU copy (partBakeRegion / partBakeChild); off: the normal tables with the targets hidden by the field's rule again
   };
   // n740: the baked cut is lit as the VRL_PART body lights it (the fragment shader's bakeGrad): the field the body is drawn with (r.body.u: partField .. partFieldB, by value) on the slots the bake lowered (b.cut)
   const bakeLight=b=>{const u=material.uniforms,f=b&&partRes?.body?.u;u.bakeCut.value=f?b.cut|0:0;u.bakeField.value=f?f.partField.value:null;if(!f)return;u.bakeFieldScale.value.copy(f.partFieldScale.value);u.bakeFieldOff.value.copy(f.partFieldOff.value);u.bakeFieldA.value.forEach((v,s)=>v.copy(f.partFieldA.value[s]));u.bakeFieldB.value.forEach((v,s)=>v.copy(f.partFieldB.value[s]))};
   const bakeFree=b=>{if(!b)return;if(!b.shared){b.tex?.dispose();b.cls4Tex?.dispose()}b.skipTex?.dispose();b.skipTex=null;b.keep=null;b.origTex?.dispose();b.orig4Tex?.dispose();b.srcTex?.dispose();b.src4Tex?.dispose();if(b.fld){fieldDrop(b.fld.tex,b.fld.key);b.fld=null}}; // b.fld: the body's field texture its cut's light reads (kept by partApply while the bake is bound after a new set is installed: F)
   const bakeDrop=()=>{
    bakeGen++;const r=partRes;if(!r)return;
    if(r.bakeBound)bakeSet(false);
    const b=r.bake,h=r.held;r.bake=null;r.held=null;bakeFree(b);bakeFree(h);
   };
   partBakeDrop=()=>{bakeDrop();for(const q of parts)pbDrop(q)}; // another grid / texture: the parts' baked bytes are those of the old one too (pbDrop: defined below)
   partBakeRegion=()=>{const r=partRes;if(!r?.bakeBound||!material)return;material.uniforms.regionLut.value=r.lutBakeR;material.uniforms.regionAnyHidden.value=bakeRegionAnyHidden(r.lutBakeR.image.data,regionList.length)};
   partBakeChild=()=>{const r=partRes;if(!r?.bakeBound||!material||!childList.length)return;material.uniforms.childLut.value=r.lutBakeC;material.uniforms.childAnyHidden.value=bakeChildAnyHidden(r.lutBakeC.image.data,childList.length)};
   // a copy of a combined texture's storage (nothing is sent: the bytes follow from the GPU, bakeStep); the same format / filter as the original
   const bakeTex=(src,format,dims=comboT.dims)=>{const x=new THREE.Data3DTexture(src.image.data,...dims);x.format=format;x.type=THREE.UnsignedByteType;x.minFilter=x.magFilter=THREE.LinearFilter;x.unpackAlignment=1;x.generateMipmaps=false;x.source.dataReady=false;x.needsUpdate=true;renderer.initTexture(x);return x};
   // the page's hidden results / children on the shown slots, for the box (vr-hide-field.js sources: the G bytes of the box and the bits): the alpha is then made for the visible tissue (hiddenClassBytes); null = nothing hidden there / an index that is not on this grid
   // (the alpha is then made without it: never wrong, only a shorter jump)
   const bakeHideOf=(t,box,mask)=>{
    const cur=hideCur(),n=t.dims[0]*t.dims[1]*t.dims[2];if(!hideBitsOn([cur[0],cur[1]],mask))return null;
    const srcs=[P.region?.rg,P.child?.rg],sources=[];
    for(let k=0;k<2;k++){const rg=srcs[k];if(!hideBitsAny([cur[k]]))continue;if(!rg||rg.length!==n*2)return null;
     const [bw,bh,bd]=box.size,ids=new Uint8Array(bw*bh*bd);for(let z=0;z<bd;z++)for(let y=0;y<bh;y++){const g=box.lo[0]+t.dims[0]*(box.lo[1]+y+t.dims[1]*(box.lo[2]+z)),o=bw*(y+bh*z);for(let x=0;x<bw;x++)ids[o+x]=rg[(g+x)*2+1]}
     sources.push({ids,bits:Uint8Array.from(cur[k])})}
    return sources.length?{sources}:null;
   };
   const bakeStart=(r,t)=>{
    const set=r.bodySet,body=set.body,cdims=t.dims,chan=P.cls.chan,box=partBakeBoxOf(body,set.dims,cdims),slots=partBakeSlots(body,chan,15);
    if(!box||!slots){r.bakeSkip=r.bodyGen;partLogEv('bakeSkip','body no-box-slot');return}
    const mask=t.comboMask,four4=!!(four&&t.cls4?.image?.data);
    // (b): the bake bound now (r.held: the set before) has the same box, slots, mask and source bytes, and the bytes it was baked to are kept (keep): the new bake shares its texture (shared / upd) and, when the worker's bytes come, only the box of the voxels that differ is rewritten in it (bakeInPlace); else a new texture as before
    // a box that moved (a new part makes the union of the fields larger) is rewritten in place too: bakeInPlace writes the voxels that differ in either box (partBakeRewriteMoved: the original outside the new box), so the texture is the new bake voxel for voxel; too many: a new texture as before
    const o=r.held,same=!!o&&o.box.lo.every((v,i)=>v===box.lo[i])&&o.box.size.every((v,i)=>v===box.size[i]),inPlace=!!(o&&o.ready&&o.keep&&r.bakeBound&&r.boundB===o&&o.slots===slots&&o.src===t.combo&&o.mask===mask&&!!o.cls4Tex===four4);
    let tex=null,cls4Tex=null;
    try{if(inPlace){tex=o.tex;cls4Tex=o.cls4Tex}else{tex=bakeTex(t.combo,THREE.RGBAFormat);if(four4)cls4Tex=bakeTex(t.cls4,THREE.RedFormat)}}catch(e){console.warn('[VR] part bake textures:',e);partLogEv('texExc','body '+(e?.message||e));tex?.dispose();r.bakeSkip=r.bodyGen;partLogEv('bakeSkip','body tex-exc');return}
    const b={gen:bakeGen,bodyGen:r.bodyGen,mask,src:t.combo,tex,cls4Tex,box,slots,z:inPlace?cdims[2]:0,patch:null,keep:null,shared:inPlace,upd:inPlace?o:null,pz:0,ready:false,cut:0,origTex:null,orig4Tex:null,srcTex:null,src4Tex:null,uids:new Set(parts.map(q=>q.uid)),fld:null};r.bake=b;partLogEv('bakeStart','body'+(inPlace&&!same?' moved':''));
    const job={rgba:partBakeCrop(t.combo.image.data,cdims,box,4),c4:four4?partBakeCrop(t.cls4.image.data,cdims,box,1):null,box,cdims:Array.from(cdims),idims:Array.from(set.dims),chan:Array.from(chan),body:{data:body.data,lo:body.lo,size:body.size,C:body.C,a:body.a,b:body.b},mask,hide:bakeHideOf(t,box,mask)};
    {const sk=t.skip,base=sk&&sk.mask===mask&&sk.tex?.image?.data;if(base){job.skip=true;job.skipBase=base.slice()}} // the creep-skip bits of the baked bytes, made by the worker from the original's (complete for this mask now; none: the body keeps the original's)
    (partRunner||(partRunner=createPartSetRunner(PART_FIELD,{poolWorkers:partPoolN}))).bake(job).then(res=>{if(partRes===r&&r.bake===b){b.patch=res;b.keep=res;b.cut=res.slots|0}},e=>{if(partRes===r&&r.bake===b){console.warn('[VR] part bake (the body keeps drawing by its field):',e?.message||e);partLogEv('bakeSkip','body worker-fail');r.bakeSkip=b.bodyGen;bakeDrop()}});
   };
   // the copy in slabs a frame (vr-part-view.js partBakeStep): first the whole original, then the baked box from the worker's bytes; a frame's bytes = the upload queue's current slab size (adaptive: what a copy from memory costs on this device)
   const bakeOps={
    wrap:(data,dims,C)=>{const x=new THREE.Data3DTexture(data,...dims);x.format=C===4?THREE.RGBAFormat:THREE.RedFormat;x.type=THREE.UnsignedByteType;x.unpackAlignment=1;return x},
    copy:(src,dst,lo,hi,at)=>{bakeBoxR.min.set(lo[0],lo[1],lo[2]);bakeBoxR.max.set(hi[0],hi[1],hi[2]);bakeAt.set(at[0],at[1],at[2]);renderer.copyTextureToTexture(src,dst,bakeBoxR,bakeAt)},
    drop:x=>x.dispose()};
   const bakeStep=(b,t)=>partBakeStep(b,t,uploadQueue.bytesPerTickNow,bakeOps);
   // (b): the new bytes of the body's box (b.patch) against the bytes the bound bake was made from (b.upd.keep, the same box): the box of the voxels that differ is written into the bound bake's texture (b.tex is that texture) in this one step, and bodyBakeFrame binds
   // the new bake in the same step (bakeSet), so no frame shows a half-written body. Nothing differs: nothing is written. More than a frame's bytes (uploadQueue.bytesPerTickNow) differ: a new texture is made and filled in slabs as for any bake (the bound one is drawn meanwhile).
   const bakeInPlace=(r,b,t)=>{
    const c0=performance.now(),o=b.upd,same=o.box.lo.every((v,i)=>v===b.box.lo[i])&&o.box.size.every((v,i)=>v===b.box.size[i]),w=same?partBakeRewrite(b,o.keep,b.patch,uploadQueue.bytesPerTickNow,bakeOps):partBakeRewriteMoved(b,o.box,o.keep,b.patch,{rgba:t.combo.image.data,c4:t.cls4?.image?.data||null},t.dims,uploadQueue.bytesPerTickNow,bakeOps); // the box moved: the voxels that differ in either box, the same one-step limit
    const cmpMs=Math.round(performance.now()-c0); // part log: the comparison (and the write, when it is done in this step) on the main thread
    if(w.state==='big'){
     const four4=!!b.patch.c4;let tx=null,c4=null;
     try{tx=bakeTex(t.combo,THREE.RGBAFormat);if(four4)c4=bakeTex(t.cls4,THREE.RedFormat)}catch(e){console.warn('[VR] part bake textures:',e);partLogEv('texExc','body '+(e?.message||e));tx?.dispose();r.bakeSkip=b.bodyGen;partLogEv('bakeSkip','body tex-exc');bakeDrop();return}
     b.tex=tx;b.cls4Tex=c4;b.shared=false;b.upd=null;b.z=0;b.pz=0;partLogEv('bakeInPlace','body too-much '+(same?'':'moved ')+(w.early?'early ':'')+'bytes='+w.bytes+' cmp='+cmpMs+'ms');return;
    }
    partLogEv('bakeInPlace','body '+(same?'':'moved ')+'bytes='+w.bytes+' cmp='+cmpMs+'ms');
    o.tex=null;o.cls4Tex=null;b.shared=false;b.upd=null;b.patch=null;b.ready=true; // the bound bake gives its textures to the new one (bakeFree frees what is left of it once the new one is bound)
   };
   const bakeOkNow=r=>{const t=comboT,u=material?.uniforms;return !!(parts.length&&r.body?.ok&&r.bodySet&&t?.combo&&u&&!diagAn.noRegion&&u.distInCls.value>0&&u.useCls.value>0)}; // the guard of bodyBakeFrame (a bake can be held), also what partBakeCan reads
   // G2: a bake of this body can start (the guard holds and no earlier try for this body failed): bodyCutDraws reads it while the page hides nothing, so that the hidden state asked for by the shown-set change (hideTick), by the combined texture's rebuild
   // and by the bake's hide (bakeHideOf) is the same one at once (the parts' targets are not hidden by the page's tables)
   partBakeCan=()=>{const r=partRes;return !!(r&&r.bakeSkip!==r.bodyGen&&bakeOkNow(r))};
   // true while some part's target is hidden in the body by something that the hidden state of the combined texture (hideCur) does not name: a part shown before its set is installed (A: its voxels), a part cut out after the bound bake was made (F: its
   // voxels in lutBakeR / lutBakeC), or the body's cut by the field / the bake while the page hides nothing (G2: hideCur leaves every target out). hideTick keeps hideVMode 0 then
   partHideLoose=cutDraws=>{const r=partRes;if(!parts.length||!r)return false;if(parts.some(q=>!q.pf))return true;if(r.bakeBound&&r.boundB&&parts.some(q=>!r.boundB.uids.has(q.uid)))return true;return !!cutDraws&&!partHideSrc()};
   const bodyBakeFrame=()=>{
    const r=partRes;if(!r)return;
    const t=comboT;
    const ok=bakeOkNow(r);
    const bad=x=>!ok||x.src!==t.combo||t.rb?.busy||t.comboMask!==x.mask||x.gen!==bakeGen;
    if((r.bake&&bad(r.bake))||(r.held&&bad(r.held)))bakeDrop(); // anything it was made from changed: the original again, at once
    // F: a new set of parts was installed (partApply with hold: bodyGen): the bake the body reads stays bound as r.held (the body keeps its ordinary draw on the picture of the set before) while the next one is made; one that was only being made is dropped
    if(r.bake&&r.bake.bodyGen!==r.bodyGen){const x=r.bake;r.bake=null;if(r.boundB===x){r.held=x;partLogEv('bakeStale','body')}else bakeFree(x)}
    if(!ok){if(r.bakeBound)bakeSet(false);return}
    if(!r.bake){
     if(bakeApplying>0||t.rb?.busy||ui.swapBusy||t.comboMask!==comboMask||comboMask<0)return;
     if(r.bakeSkip!==r.bodyGen)bakeStart(r,t);
     if(!r.bake){if(r.held)bakeDrop();return} // no new bake can be made (skipped / failed): the held one is not kept (the body draws by its field)
    }
    const nb=r.bake;
    if(!nb.ready){
     if(nb.upd){if(nb.patch)bakeInPlace(r,nb,t);if(r.bake!==nb)return} // (b): waiting for the worker's bytes (the bound bake is drawn), then the changed box is written and the bake is bound below in this very step
     if(!nb.ready&&!nb.upd)bakeStep(nb,t);
     if(!nb.ready)return;
    }
    bakeSet(true);
    if(r.held&&r.boundB===nb){const h=r.held;r.held=null;bakeFree(h)} // the new bake is bound in the step above: the held one goes
   };
   // ---- an earlier change: each detached part drawn by the ORDINARY program on ITS OWN baked bytes (the body's bake above, mirrored). The part's texture is a combined-texture-sized storage that holds ONLY the part (zero elsewhere: a fresh texture storage is
   // zero, so nothing is mirrored; the part's box is what is uploaded): the classification of every shown slot is min(original, the part's field as a byte) (vr-part-view.js partBakeOwn, on the part-set worker), the distance alpha is the part's own
   // (partBakeAlpha fresh: one shape, longer jumps). q.nu = the part's uniforms for the ordinary program (the part's own objects by reference, with its baked textures, its own hidden flags and bakeCut / bakeField for the cut's light: bit 4 of bakeCut = the
   // normal points out of the part). Until a part is baked (and whenever its bake is dropped) it is drawn by its VRL_PART programs exactly as before (partRender); the texture is a copy of the part's field only: a change of the field (q.bkey), of the combined
   // texture's bytes / mask, of the diagnostic or of the data drops it at once. One part is made at a time; every part is baked, however many there are.
   const partNuOf=u=>({...u,clsTex:{value:u.clsTex.value},cls4Tex:{value:u.cls4Tex.value},useSkip:{value:0},skipTex:{value:skipDummy()},hideVMode:{value:0},regionAnyHidden:{value:1},childAnyHidden:{value:1},bakeCut:{value:0},bakeField:{value:null},bakeFieldScale:{value:new THREE.Vector3(1,1,1)},bakeFieldOff:{value:new THREE.Vector3()},bakeFieldA:{value:[0,1,2,3].map(()=>new THREE.Vector4())},bakeFieldB:{value:[0,1,2,3].map(()=>new THREE.Vector4())},clsBoxScale:{value:new THREE.Vector3(1,1,1)},clsBoxOff:{value:new THREE.Vector3()}}); // clsBox*: the map of a box-sized texture (VRL_CLSBOX; pbBind)
   // (a): a part's bake whose field changed (q.bkey: a new set) is not dropped: it stays bound as q.pbOld and the part keeps its ORDINARY draw on it (the picture of the old set) while the next one is made as q.pb; the swap is one synchronous
   // step (pbBind). pbOld owns the field texture its cut's light reads (fld: the old q.ftex, kept by partApply). Every other reason (the bytes it was made from changed, the part is gone) drops both at once.
   const pbBoundOf=q=>q.pb?.bound?q.pb:q.pbOld?.bound?q.pbOld:null;
   const pbUnbind=q=>{const nu=q.nu;if(q.pb)q.pb.bound=false;if(q.pbOld)q.pbOld.bound=false;nu.clsTex.value=q.u.clsTex.value;nu.cls4Tex.value=q.u.cls4Tex.value;nu.bakeCut.value=0;nu.bakeField.value=null;skipTick(false)}; // skipTick(false): the part's creep-skip bits off with its bytes
   const pbFree=b=>{if(!b)return;if(!b.shared){b.tex?.dispose();b.cls4Tex?.dispose()}b.skipTex?.dispose();b.skipTex=null;b.origTex?.dispose();b.orig4Tex?.dispose();b.srcTex?.dispose();b.src4Tex?.dispose();if(b.fld){fieldDrop(b.fld.tex,b.fld.key);b.fld=null}};
   const pbDrop=(q,why='other(free / grid change)')=>{
    const b=q.pb,o=q.pbOld;if(!b&&!o)return;
    partLogEv('pbDrop','u'+q.uid+' '+why);if(pbBoundOf(q))pbUnbind(q);q.pb=null;q.pbOld=null;
    pbFree(b);pbFree(o);
   };
   const pbDropAll=()=>{for(const q of parts)pbDrop(q)};
   const pbOk=()=>{const t=comboT,u=material?.uniforms;return !!(t?.combo&&u&&!diagAn.noRegion&&u.distInCls.value>0&&u.useCls.value>0&&(!t.rb?.busy||t.rb.hideOnly)&&comboMask>=0&&(t.rb?.hideOnly?t.rb.skipContent===comboMask:t.comboMask===comboMask)&&!ui.swapBusy)}; // a rebuild that only changes the hidden state (vr-combo-rebuild.js hideOnly) keeps the classification bytes the parts' bakes were made from; its mask is skipContent meanwhile (contentMask reads -1 while it uploads)
   const pbStart=(q,t)=>{
    const pf=q.pf||q.pfE,early=!q.pf,cdims=t.dims,chan=P.cls.chan,box=partBakeBoxOf(pf,q.fieldDims,cdims,2),mask=t.comboMask,four4=!!(four&&t.cls4?.image?.data);
    let slots=0;for(let s=0;s<4;s++)if(((mask>>s)&1)&&chan[s]>=0&&(chan[s]!==3||four4))slots|=1<<s;
    if(!box||!slots||(four&&!four4)){q.pbSkip=q.bkey;partLogEv('pbSkip','u'+q.uid+(!box||!slots?' no-box-slot':' no-ch4'));return} // four stored segments without the fourth channel's bytes: the part would read the whole body's fourth segment (it keeps its VRL_PART draw)
    // the part's texture holds its box only (VRL_CLSBOX: clsBoxFragment), with one voxel of zeros on each face that has volume beyond it (what the combined-grid texture holds there: it is zero outside the box), where the programs of that
    // define can be linked off the main thread (parallelCompile: nEnsureX compiles them in the session); else the combined-grid texture as before (no new program on a device that would link it on the main thread)
    const useBox=(parallelCompile(renderer)||gpuBox?.k===setKey)&&!!clsBoxFragment(),org=useBox?box.lo.map(v=>v>0?v-1:0):null,tdims=useBox?box.size.map((v,a)=>v+(box.lo[a]>0?1:0)+(box.lo[a]+v<cdims[a]?1:0)):Array.from(cdims);
    const bytes=tdims[0]*tdims[1]*tdims[2]*(four4?5:4);
    // (b): the held bake of the set before (q.pbOld) has the same box, slots and bytes it was made from: its texture is rewritten in place where the new bytes differ (pbInPlace), no second texture is made; else (or when too much changed) a new texture as before
    const o=q.pbOld,inPlace=!!(o&&o.ready&&o.keep&&o.slots===slots&&o.src===t.combo&&o.mask===mask&&!!o.cls4Tex===four4&&o.box.lo.every((v,i)=>v===box.lo[i])&&o.box.size.every((v,i)=>v===box.size[i])&&!!o.org===useBox);
    let tex=null,cls4Tex=null;
    try{if(inPlace){tex=o.tex;cls4Tex=o.cls4Tex}else{tex=bakeTex(t.combo,THREE.RGBAFormat,tdims);if(four4)cls4Tex=bakeTex(t.cls4,THREE.RedFormat,tdims)}}catch(e){console.warn('[VR] part own bake textures:',e);partLogEv('texExc','u'+q.uid+' '+(e?.message||e));tex?.dispose();q.pbSkip=q.bkey;partLogEv('pbSkip','u'+q.uid+' tex-exc');return}
    const b={src:t.combo,mask,bkey:q.bkey,tex,cls4Tex,box,slots,z:cdims[2],patch:null,keep:null,pz:0,ready:false,bound:false,cut:0,bytes:inPlace?0:bytes,shared:inPlace,upd:inPlace?o:null,origTex:null,orig4Tex:null,srcTex:null,src4Tex:null,t0:performance.now(),org,tdims,early};q.pb=b;partLogEv('pbStart','u'+q.uid+' bytes='+bytes+' box='+box.size.join('x')+' slots='+slots+(org?' tex='+tdims.join('x'):'')+(early?' early':''));
    const job={own:true,rgba:partBakeCrop(t.combo.image.data,cdims,box,4),c4:four4?partBakeCrop(t.cls4.image.data,cdims,box,1):null,box,cdims:Array.from(cdims),idims:Array.from(q.fieldDims),chan:Array.from(chan),body:{data:pf.data,lo:pf.lo,size:pf.size,C:pf.C,a:pf.a,b:pf.b},mask,hide:null,skip:true},r=partRes; // skip: the creep-skip bits of the part's own bytes (the worker's, zero outside its box)
    (partRunner||(partRunner=createPartSetRunner(PART_FIELD,{poolWorkers:partPoolN}))).bake(job,early).then(res=>{if(partRes===r&&q.pb===b){b.patch=res;b.keep=res;b.cut=res.slots|0}},e=>{if(partRes===r&&q.pb===b){console.warn('[VR] part own bake (the part keeps drawing by its field):',e?.message||e);q.pbSkip=b.bkey;partLogEv('pbSkip','u'+q.uid+' worker-fail');pbDrop(q,'worker-fail')}});
   };
   // the ordinary variant a baked part is drawn by (partVariantKey) may not be in the body set's compiled keys (a session started without the page's prepared programs compiles only what it shows): it is compiled
   // here once (async, on the part's own nmats: three.js shares the program with the body set's by its text) and added to the set's keys; partRender keeps the VRL_PART draw until then
   const nCompiling=new Set();
   const nEnsure=q=>{
    if(!running||!q?.nmats||!unifs)return;
    const st=msets.get(setKey),kn=partVariantKey(unifs,q.u.planeCount.value);if(!st||st.compiled.has(kn))return; // the part's own variant: with a section it is the one with the section code
    const id=st.k+'|'+kn,vm=q.nmats.vars[kn],rm=q.nmats.rays[kn];if(nCompiling.has(id)||!vm||!rm)return;
    nCompiling.add(id);const t0=performance.now(),alive=()=>!!running&&msets.get(setKey)===st;partLogEv('nCompile','start k='+kn+' set='+st.k+' compiled='+st.compiled.size);
    compileVariantPrograms(renderer,[vm],[rm],[],alive).then(()=>{
     if(alive()){st.compiled.add(kn);partLogEv('nCompile','done ms='+Math.round(performance.now()-t0)+' k='+kn)}
     else{nCompiling.delete(id);partLogEv('nCompile','fail stale k='+kn)} // the session ended / the set was switched meanwhile: a later bound part asks again
    },e=>{if(running){console.warn('[VR] part ordinary programs:',e);partLogEv('nCompile','fail k='+kn+' '+(e?.message||e))}}); // a failure is not retried (the part keeps its VRL_PART draw)
   };
   // the other ordinary programs of a baked part (q.nm, by flavour; the same nu uniforms): 'h' = the hide-free copy (VRL_NOHIDE: hideFreeBase, the body set's st.nh programs by their text), 'b' = a box-sized texture (VRL_CLSBOX:
   // clsBoxFragment, pbStart), 'hb' both. The 'b' ones are compiled here once per set / variant (nEnsureX, only where the link runs off the main thread: pbStart uses a box-sized texture only there); 'h' is the body set's own
   // (hideFreeCompile). Until one is compiled the part keeps the program it had (partNDraw: the hidden-capable one, else VRL_PART)
   const nxDone=new Set(),nxBusy=new Set();
   const partNm=(q,fl)=>{
    if(!q.nm)q.nm={};let m=q.nm[fl];if(m&&m.k===setKey)return m;if(m){for(const x of Object.values(m.vars))x.dispose();for(const x of Object.values(m.rays))x.dispose()} // made for another set (its defines): made again
    const base=fl==='h'?hideFreeBase(setKey,q.nu):makeVolumeBase(fl==='hb'?{...definesOfKey(setKey),VRL_NOHIDE:'',VRL_CLSBOX:''}:{...definesOfKey(setKey),VRL_CLSBOX:''},q.nu,clsBoxFragment());
    const v=materialVariants(base);m=q.nm[fl]={k:setKey,fl,vars:v,rays:rayVariantsOf(v)};return m;
   };
   const nxReady=(fl,kn)=>{const st=msets.get(setKey);if(!st)return false;return fl==='h'?!!st.nh?.compiled.has(kn):nxDone.has(st.k+'|'+fl+'|'+kn)};
   const nEnsureX=(q,fl,kn)=>{
    if(!running||!unifs||!fl.includes('b')||!clsBoxFragment())return;
    const st=msets.get(setKey);if(!st)return;const id=st.k+'|'+fl+'|'+kn;if(nxDone.has(id)||nxBusy.has(id))return;
    if(!parallelCompile(renderer)&&!(gpuBox?.k===st.k&&gpuBox.keys.includes(kn)))return; // without a parallel compile only what the page compiled before the session (gpuBox: found in three.js' cache, nothing is linked here); any other variant keeps the program it had
    const m=partNm(q,fl),vm=m.vars[kn],rm=m.rays[kn];if(!vm||!rm)return;
    nxBusy.add(id);const t0=performance.now(),alive=()=>!!running&&msets.get(setKey)===st;partLogEv('nCompile','start k='+fl+':'+kn+' set='+st.k);
    compileVariantPrograms(renderer,[vm],[rm],[],alive).then(()=>{
     if(alive()){nxBusy.delete(id);nxDone.add(id);partLogEv('nCompile','done ms='+Math.round(performance.now()-t0)+' k='+fl+':'+kn)}
     else{nxBusy.delete(id);partLogEv('nCompile','fail stale k='+fl+':'+kn)}
    },e=>{if(running){console.warn('[VR] part box / hide-free programs:',e);partLogEv('nCompile','fail k='+fl+':'+kn+' '+(e?.message||e))}}); // a failure is not retried (the part keeps the program it had)
   };
   // the program a baked part is drawn by besides q.nmats (partRender): its bound bake's texture form (b.org: box-sized -> 'b') and, while nothing of it is hidden by ITS OWN tables (q.nu.regionAnyHidden and q.nu.childAnyHidden both 0, written
   // with those tables by partPatchRegion / partPatchChild, so a hide / show switches the program in the same frame as the tables), the hide-free copy ('h'). A set without results / children (k '-') has no hide code: no 'h'. -> {vars, rays} | null
   // (null: partRender's own choice, q.nmats or VRL_PART, as before; a box-sized bake is never drawn by q.nmats: q.nmats is made only for a combined-grid one)
   const partNDraw=(q,kn)=>{
    const b=pbBoundOf(q),st=msets.get(setKey);if(!b||!st||!q.nu)return null;
    const bx=b.org?'b':'',hf=st.k!=='-'&&q.nu.regionAnyHidden.value===0&&q.nu.childAnyHidden.value===0;
    if(hf){const fl='h'+bx;if(nxReady(fl,kn))return partNm(q,fl);nEnsureX(q,fl,kn)}
    if(bx){if(nxReady('b',kn))return partNm(q,'b');nEnsureX(q,'b',kn)}
    return null;
   };
   // the part's baked bytes are in place: its ordinary programs (made once, from the nu uniforms: three.js finds the body's compiled programs by their text) read them; the cut's light from the part's own field (by value)
   const pbBind=q=>{
    const b=q.pb,nu=q.nu,t=comboT;if(!b||!b.ready||b.bound||!t)return;
    if(!q.nmats&&!b.org){const v=materialVariants(makeVolumeBase(definesOfKey(setKey),nu));q.nmats={vars:v,rays:rayVariantsOf(v)}} // a box-sized bake is read by the VRL_CLSBOX programs only (partNDraw)
    nu.clsTex.value=b.tex;nu.cls4Tex.value=b.cls4Tex||t.cls4||q.u.cls4Tex.value;
    {const S=nu.clsBoxScale.value,O=nu.clsBoxOff.value,m=b.tdims,d=t.dims;if(b.org){S.set(d[0]/m[0],d[1]/m[1],d[2]/m[2]);O.set(-b.org[0]/m[0],-b.org[1]/m[1],-b.org[2]/m[2])}else{S.set(1,1,1);O.set(0,0,0)}} // VRL_CLSBOX: (tc N - org) / M
    const u=q.u;nu.bakeCut.value=(b.cut&15)|16;nu.bakeField.value=u.partField.value;nu.bakeFieldScale.value.copy(u.partFieldScale.value);nu.bakeFieldOff.value.copy(u.partFieldOff.value);
    nu.bakeFieldA.value.forEach((v,s)=>v.copy(u.partFieldA.value[s]));nu.bakeFieldB.value.forEach((v,s)=>v.copy(u.partFieldB.value[s]));
    b.bound=true;skipTick(false);partLogEv('pbDone','u'+q.uid+' ms='+Math.round(performance.now()-b.t0)); // skipTick(false): the part's creep-skip bits of these bytes, in this same step (before the held old one is freed)
    if(q.pbOld){const o=q.pbOld;q.pbOld=null;pbFree(o)} // (a): the new bake is bound in this very step: the held old one goes
    nEnsure(q);
    if(b.org)nEnsureX(q,'b',partVariantKey(unifs,q.u.planeCount.value)); // the box-sized texture's programs (the hidden-capable ones first: partNDraw asks for the hide-free ones when they are drawn)
   };
   // (b): the new bytes of the part's box (b.patch) against the bytes the held bake was made from (b.upd.keep, the same box): the box of the voxels that differ is written into the held texture (b.tex is that texture) in this one step and the new bake is
   // bound in it (pbBind), so no frame sees a half-written part. Nothing differs: nothing is written. More than a frame's bytes (uploadQueue.bytesPerTickNow) differ: a new texture is made and filled in slabs as for any bake (the held one stays bound meanwhile).
   const pbInPlace=(q,b,t)=>{
    const c0=performance.now(),o=b.upd,r=partBakeRewrite(b,o.keep,b.patch,uploadQueue.bytesPerTickNow,bakeOps),cmpMs=Math.round(performance.now()-c0);
    if(r.state==='big'){ // too much changed for one step: its own texture, filled as any bake (the textures are not shared any more)
     const four4=!!b.patch.c4;
     const td=b.tdims||t.dims;try{b.tex=bakeTex(t.combo,THREE.RGBAFormat,td);if(four4)b.cls4Tex=bakeTex(t.cls4,THREE.RedFormat,td)}catch(e){b.tex?.dispose();partLogEv('texExc','u'+q.uid+' '+(e?.message||e));q.pbSkip=q.bkey;partLogEv('pbSkip','u'+q.uid+' tex-exc');pbDrop(q,'worker-fail');return}
     b.shared=false;b.upd=null;b.bytes=td[0]*td[1]*td[2]*(four4?5:4);partLogEv('pbInPlace','u'+q.uid+' too-much bytes='+r.bytes+' cmp='+cmpMs+'ms');return;
    }
    partLogEv('pbInPlace','u'+q.uid+' bytes='+r.bytes+' cmp='+cmpMs+'ms');
    b.bytes=o.bytes;o.bytes=0;o.tex=null;o.cls4Tex=null;b.shared=false;b.upd=null;b.patch=null;b.ready=true; // the held bake gives its textures (and its bytes' count) to the new one (pbBind frees what is left of it)
   };
   // Q4: a part shown early on its own field (partDetach: q.pfE, q.bkey 'E|uid') is baked on that field while its set is made (its own worker: runner.bake(job,true)), so that it is drawn by the ordinary program as early as it can;
   // the set's field changes q.bkey: that bake is then held (bound: drawn on until the set's bake replaces it, rewritten in place where the same box) or dropped (not bound yet), as for any new set. One bake at a time, as pbFrame; its slab
   // steps wait while the set's field textures upload (partUpBusy), so the set is put in place first
   const pbEarly=t=>{
    let cur=parts.find(q=>q.pb&&!q.pb.ready);if(cur&&!cur.pb.early)return; // a bake of a set's field waits for the set (as before)
    if(!cur){const nx=parts.find(q=>!q.pb&&!q.pf&&q.pfE&&q.on&&!q.freed&&q.pbSkip!==q.bkey);if(!nx)return;pbStart(nx,t);if(!nx.pb)return;cur=nx}
    const b=cur.pb;if(!b.ready&&b.patch&&!partUpBusy)partBakeStep(b,t,uploadQueue.bytesPerTickNow,bakeOps);
    if(cur.pb===b&&b.ready)pbBind(cur);
   };
   const pbFrame=()=>{
    if(!partRes||!parts.length)return;
    const t=comboT,ok=pbOk(),cm=t?.rb?.hideOnly?t.rb.skipContent:t?.comboMask; // cm: the mask of the classification bytes (through a hide-only rebuild, the one they keep)
    for(const q of parts){
     const b=q.pb,o=q.pbOld,x=b||o;
     if(x&&(!ok||q.freed||x.src!==t.combo||cm!==x.mask||(o&&(o.src!==t.combo||cm!==o.mask)))){pbDrop(q,!ok?'not-ok':q.freed?'freed':x.src!==t.combo?'texture-changed':cm!==x.mask?'mask-changed':'texture-changed');continue}
     if(b&&b.bkey!==q.bkey){ // (a): the field changed (a new set): the bound bake is held (the ordinary draw goes on) and a new one is made; one that was only being made is dropped
      if(b.bound){q.pbOld=b;q.pb=null;partLogEv('pbStale','u'+q.uid+' field-changed')}
      else{q.pb=null;pbFree(b);partLogEv('pbDrop','u'+q.uid+' field-changed')}
     }
    }
    if(ok&&bakeApplying>0&&!t.rb?.busy){pbEarly(t);return} // Q4: while a set is being made, only a part shown on its own field (no set field yet) is baked, on that field
    if(!ok||bakeApplying>0||t.rb?.busy)return; // through a hide-only rebuild the bakes in place are kept; none is started or stepped until it is over
    let cur=parts.find(q=>q.pb&&!q.pb.ready);
    // the next part to bake: a part that draws by its VRL_PART programs (no bake bound: no q.pbOld) before one that holds the bake of the set before (q.pbOld: its ordinary draw goes on meanwhile); among each, the list order as before
    if(!cur){const can=q=>!q.pb&&q.pf&&q.on&&!q.freed&&q.pbSkip!==q.bkey,nx=parts.find(q=>can(q)&&!q.pbOld)||parts.find(can);if(nx){pbStart(nx,t);if(nx.pb)cur=nx;else if(nx.pbOld)pbDrop(nx,'skip')}} // (a): no new bake can be made: the held old one is not kept (the part draws by its VRL_PART programs)
    if(!cur)return;
    const b=cur.pb;if(!b.ready&&b.patch){if(b.upd)pbInPlace(cur,b,t);if(!b.upd&&!b.ready&&cur.pb===b)partBakeStep(b,t,uploadQueue.bytesPerTickNow,bakeOps)}
    if(cur.pb===b&&b.ready)pbBind(cur);
   };
   // Q1: while a part is drawn by its VRL_PART programs (no bake of its own bound: P), the parts' bakes go first (their bake job is posted to the worker before the body's; the body keeps the bake of the set before meanwhile)
   partBakeFrame=()=>{if(parts.some(q=>q.on&&!pbBoundOf(q))){pbFrame();bodyBakeFrame();return}bodyBakeFrame();pbFrame()};
   let cfgChain=Promise.resolve(),partUpBusy=0; // partUpBusy (Q4): a set's field textures are uploading (an early part's bake steps wait)
   const partApply=(listOf,done=()=>{},upStage=()=>{},hold=false,current=()=>true)=>{
    const pa0=performance.now(),paT={set:-1,up:-1,tm:null,ws:null,post:-1,mt:null};try{partLogEv('partApply','n='+listOf()?.length)}catch{} // paT: the part log's breakdown (the set's worker, its tasks by kind, the uploads)
    // P5: jz / fz = the slabs of a large joint field / smoothing (ms/n, P2); ws = the set worker's own stages (ms: prep, plan, union, occ, pack); mt = this thread's steps (ms: post = the fields copied to the worker, tex = the field textures made, inst = the fields put in place, occ = the occupancy textures, done = the part shown / the tables)
    const paTxt=()=>{const tm=paT.tm||{},k=x=>tm[x]?Math.round(tm[x].ms)+'/'+tm[x].n:'0/0',ws=paT.ws,mt=paT.mt,r=o=>Object.keys(o).map(x=>x+':'+Math.round(o[x])).join(',');return' set='+paT.set+' joint='+k('J')+' label='+k('L')+' smooth='+k('F')+' up='+paT.up+' jz='+k('JZ')+' fz='+k('FZ')+(ws?' ws='+r(ws):'')+' mt=post:'+paT.post+(mt?','+r(mt):'')};
    if(!hold)bakeDrop();bakeApplying++; // F (hold: the cut-out of a part): the bake the body reads stays until the next one is made (bodyBakeFrame: held); the put direction drops it here // n734: the parts are about to change: the baked bytes are the old set's (the body draws by its field until the new set is in place and baked again)
    const run=async()=>{
     let keepOk=true; // (c): the parts whose field the set below can leave out (keep: it is put back from q.pf); false after a set came back with a part left out that cannot be put back (made again in full)
     for(let tries=0;tries<4;tries++){
      const r=partRes;if(!r?.body||!running||!current())return false;
      // The worker's indices belong to this snapshot. A second restore may
      // splice the live list during the worker run or during the uploads.
      const b=r.body,list=listOf()?.slice();
      if(!list||list.some(q=>q.freed))return false;
      if(!list.length){partRunner?.clear();b.ok=false;r.bodyGen++;r.bodySet=null;fieldDrop(b.tex,b.texKey);b.tex=null;b.texKey=null;b.sig=null;b.u.partOcc.value=r.occBodyDummy;b.otex?.dispose();b.otex=null;fieldUniforms(b.u,{lo:[0,0,0],size:[1,1,1]},r.fieldDummy,[0,1,2,3].map(()=>[0,0,0,0]),[0,1,2,3].map(()=>[0,0,0,0]),[1,1,1]);if(r.hide||r.hidArgs){r.hide=null;r.hidArgs=null;hideSourcesChanged()}done();return true}
      const dims=list[0].fieldDims;if(list.some(q=>q.fieldDims.join()!==dims.join()))throw new Error('the parts are not of one grid');
      const ts0=performance.now(),set=await (partRunner||(partRunner=createPartSetRunner(PART_FIELD,{poolWorkers:partPoolN}))).run(list.map(q=>({...q.field,kind:q.target.kind,id:q.uid,keep:keepOk&&!!(q.pf&&q.ftex&&q.pf.sig===q.fsig)})));
      paT.set=Math.round(performance.now()-ts0);paT.tm=set?.tm||null;paT.ws=set?.ws||null;paT.post=set?.post??-1;const mt=paT.mt={tex:0,inst:0,occ:0,done:0};
      if(!set)return false;if(set.plain)console.warn('[VR] part seams: unsmoothed in '+set.plain+' group(s) (the worker failed)');if(set.merged)console.warn('[VR] part seams: '+set.merged+' merged (more than 4 on a part)');
      if(partRes!==r||!running||!current())return false;
      for(const o of set.own){const q=list[o.p];if(q&&!q.freed&&!q.field.data){q.field.data=o.data;q.field.codes=null}} // the own fields it smoothed (a part that was alone): kept, the next set reads them
      if(list.some(q=>q.freed))continue;
      // (c): a part that does not touch a part new in this set keeps the field it has (its picture, its bake and its textures stay): only the new part and the parts that touch it read a new seam / a changed joint field there
      if(set.touch)for(let i=0;i<list.length;i++){const q=list[i];if(!set.touch[i]&&q.pf&&q.ftex&&q.pf.sig===q.fsig)set.parts[i]=q.pf}
      if(set.parts.some(x=>x?.skipped)){keepOk=false;continue} // a part the worker left out (keep) whose field cannot be put back any more: the set is made again, every part in full
      upStage(); // n736: the fields are made: the uploads / the installation follow (the cut-out board: 仕上げ中)
      // a field whose bytes are those the texture has (the same sig) keeps its texture: nothing is made or uploaded again (the body's after a set that came out as before; a part whose group did not change)
      let tt=performance.now();const keepB=b.tex&&b.sig===set.body.sig,ups=[];
      const acquire=pf=>{const t=fieldTexture(pf,pf.C);ups.push(t);return t};
      let pts;
      try{
       if(!keepB)acquire(set.body);
       pts=list.map((q,i)=>{const pf=set.parts[i];return q.ftex&&q.fsig===pf.sig&&q.fC===pf.C?null:acquire(pf)});
      }catch(err){for(const t of ups)fieldDrop(t.tex,t.key);throw err}
      mt.tex=performance.now()-tt;
      partUpBusy++;const tu0=performance.now(),oks=await Promise.all(ups.map(t=>t.done.catch(()=>false))).finally(()=>{partUpBusy--});paT.up=Math.round(performance.now()-tu0); // Q4: an early part's bake waits while these upload (partUpBusy)
      const stale=partRes!==r||!running||!current()||list.some(q=>q.freed);
      if(stale||oks.some(x=>!x)){for(const t of ups)fieldDrop(t.tex,t.key);if(stale&&partRes===r&&running&&current()&&!listOf()?.some(q=>q.freed))continue;return false}
      tt=performance.now();if(!keepB){const ob=b.tex,obk=b.texKey;b.tex=ups[0].tex;b.texKey=ups[0].key;b.sig=set.body.sig;const bb=r.boundB;if(bb&&!bb.fld&&ob)bb.fld={tex:ob,key:obk};else fieldDrop(ob,obk)} // F: the bound bake's cut is lit by the old field texture (u.bakeField): it is kept with that bake
      fieldUniforms(b.u,set.body,b.tex,set.body.a,set.body.b,dims);if(set.body.occ){const ot=b.otex;b.otex=occBodyTexture(set.body.occ);b.u.partOcc.value=b.otex;ot?.dispose()}else{b.u.partOcc.value=r.occBodyDummy;b.otex?.dispose();b.otex=null}b.ok=true;r.bodyGen++;r.bodySet={body:set.body,dims:dims.slice()};if(!keepB||(!r.hide&&!r.hidArgs))partHideSet(r,set.body,dims); // n731 perf ③: the body's cut as a hide source, with the field it is made from
      list.forEach((q,i)=>{const pf=set.parts[i],t=pts[i];if(t){if(q.pb?.bound&&!q.pb.fld&&q.ftex)q.pb.fld={tex:q.ftex,key:q.ftexKey};else fieldDrop(q.ftex,q.ftexKey); // (a): the bound bake's cut is lit by this texture (nu.bakeField): it is kept with the bake and goes with it
       q.ftex=t.tex;q.ftexKey=t.key;q.fsig=pf.sig;q.fC=pf.C}fieldUniforms(q.u,pf,q.ftex,pf.a,pf.b,dims);q.pf=pf;q.pfE=null;q.bkey=pf.sig+'|'+pf.C+'|'+JSON.stringify(pf.a)+JSON.stringify(pf.b)+'|'+pf.lo.join()+'|'+pf.size.join(); // an earlier change: the field the part's own baked bytes are made from (a new key drops them)
      
       {const os=pf.sig+'|'+pf.C+'|'+JSON.stringify(pf.a)+JSON.stringify(pf.b);if(q.osig!==os||!q.otex){const to=performance.now();q.otex?.dispose();q.otex=occTexture(pf,set.occ?.[i]);q.osig=os;mt.occ+=performance.now()-to}q.u.partOcc.value=q.otex}}); // n731 perf 案②: the part's occupancy, with its field (the same set; P3: made by the set worker, set.occ)
      mt.inst=performance.now()-tt-mt.occ;tt=performance.now();done();mt.done=performance.now()-tt;return true;
     }
     return false;
    };
    const p=cfgChain.then(run);cfgChain=p.catch(e=>console.warn('[VR] part fields:',e));p.then(ok=>{bakeApplying--;partLogEv('partApplyEnd','ok='+ok+' ms='+Math.round(performance.now()-pa0)+paTxt())},()=>{bakeApplying--;partLogEv('partApplyEnd','error ms='+Math.round(performance.now()-pa0)+paTxt())});return p;
   };
   // -> {vars, rays, k}: the body's VRL_PART set and the variant to draw (vk when compiled, else the full one, right for every state, while vk compiles), or null (no part out / the field not on the GPU yet)
   const partBodySetRaw=vk=>{
    const r=partRes;if(!parts.length||!r?.body?.ok)return null;
    if(r.compiled.has(vk))return{vars:r.body.vars,rays:r.body.rays,k:vk};
    if(!r.kick){r.kick=true;partEnsure().catch(e=>console.warn('part programs:',e)).finally(()=>{r.kick=false})}
    const f=partFull();return r.compiled.has(f)?{vars:r.body.vars,rays:r.body.rays,k:f}:null;
   };
   partBodyDraws=partBodySetRaw;partBodySet=vk=>partRes?.bakeBound?null:partBodySetRaw(vk); // n734: while the cut is baked the body is the ordinary program's (null: as without a part); partBodyDraws keeps the VRL_PART answer for the hidden state
   // the program variant of a part: the body's rule (variantKey) with no sections ever (planeCount 0 -> noEvents when the combined texture is in use); an uncompiled one is drawn with 'full' (right for every state) while it compiles
   // an earlier change: np = the number of sections the part holds (its own planeCount): none -> noEvents as before, some -> combined (the body's rule: variantKey)
   const partVariantKey=(u,np=0)=>{const k=!(u.distInCls.value>0&&u.useCls.value>0)||(settings.diag|0)?'full':np>0?'combined':'noEvents';return cls4On?k+'4':k};
   const partFull=()=>cls4On?'full4':'full';
   const partVariant=q=>{
    const r=partRes,k=partVariantKey(unifs,q?q.u.planeCount.value:0);if(r.compiled.has(k))return k;
    if(!r.kick){r.kick=true;partEnsure().catch(e=>console.warn('part programs:',e)).finally(()=>{r.kick=false})}
    return r.compiled.has(partFull())?partFull():k;
   };
   // the parts' shared state (once per session data): the two tables (the parts' own copies), the template materials the programs are compiled with (the parts' own materials have the same programs: three.js shares a program by its text and defines),
   // the composite material. Compiled before a part is shown, as the partner's. Called when a part is cut out, and again by a variant that is needed later.
   const partEnsure=async()=>{
    if(!running||!P||!material||!unifs||!compMaterial)throw new Error('the session has no data');
    if(!partRes){
     const lutR=new THREE.DataTexture(new Float32Array(256*4),256,1,THREE.RGBAFormat,THREE.FloatType);lutR.minFilter=lutR.magFilter=THREE.NearestFilter;lutR.generateMipmaps=false;lutR.needsUpdate=true;
     const fieldDummy=new THREE.Data3DTexture(new Uint8Array(1),1,1,1);fieldDummy.format=THREE.RedFormat;fieldDummy.type=THREE.UnsignedByteType;fieldDummy.minFilter=fieldDummy.magFilter=THREE.LinearFilter;fieldDummy.needsUpdate=true;
     const occDummy=new THREE.Data3DTexture(new Uint8Array([255]),1,1,1);occDummy.format=THREE.RedFormat;occDummy.type=THREE.UnsignedByteType;occDummy.minFilter=occDummy.magFilter=THREE.NearestFilter;occDummy.unpackAlignment=1;occDummy.needsUpdate=true; // n731 perf 案②: every block in (nothing left out)
     const occBodyDummy=new THREE.Data3DTexture(new Uint8Array(4),1,1,1);occBodyDummy.format=THREE.RGBAFormat;occBodyDummy.type=THREE.UnsignedByteType;occBodyDummy.minFilter=occBodyDummy.magFilter=THREE.NearestFilter;occBodyDummy.unpackAlignment=1;occBodyDummy.needsUpdate=true; // no block left out
     const lutBakeR=new THREE.DataTexture(new Float32Array(256*4),256,1,THREE.RGBAFormat,THREE.FloatType);lutBakeR.minFilter=lutBakeR.magFilter=THREE.NearestFilter;lutBakeR.generateMipmaps=false;lutBakeR.needsUpdate=true; // n734: the GPU's copy of the results' table while the cut is baked (vr-part-view.js bakeRegionLut)
     partRes={lutR,lutC:makeChildLutTexture(),lutBakeR,lutBakeC:makeChildLutTexture(),fieldDummy,occDummy,occBodyDummy,tpl:null,comp:null,body:null,compiled:new Set(),job:null,kick:false,extra:true,bake:null,held:null,boundB:null,bakeBound:false,bodyGen:0,bodySet:null,bakeSkip:-1};
     const own=ownOf(lutR);for(const k of PART_OWN)if(!(k in own))throw new Error('part uniform missing: '+k);
     partRes.tpl=partMaterials(own);
     {const bm=partMaterials({partKind:{value:0},partId:{value:0},partMask:{value:0},...fieldOwn()});partRes.body={...bm,tex:null,ok:false};bm.u.partOcc.value=occBodyDummy} // an earlier change: the body's own uniforms on the same programs
     partRes.comp=new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:compositeVertex,fragmentShader:compositeFragment,side:THREE.BackSide,depthWrite:true,toneMapped:false,transparent:false,
      depthFunc:THREE.LessDepth, // as the partner's composite: where two boxes overlap on the screen the later one must not blend the same low-resolution pixel a second time
      blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,uniforms:{...compMaterial.uniforms,halfExt:{value:new THREE.Vector3(...vd.halfExt)}}});
    }
    const res=partRes;
    const job=(res.job||Promise.resolve()).then(async()=>{
     const wanted=[partVariantKey(unifs),partFull(),variantKey()].filter((k,i,a)=>a.indexOf(k)===i&&!res.compiled.has(k)); // an earlier change: and the body's own variant while a part is out (while a part is out its cut is drawn by these programs; without sections it is the part's own variant)
     {const ks=partVariantKey(unifs,1);if(parts.some(q=>q.u.planeCount.value>0)&&!res.compiled.has(ks)&&!wanted.includes(ks))wanted.push(ks)} // an earlier change: and the variant of a part that holds a section (only while one does: no extra compile otherwise)
     if(!wanted.length)return;
     await compileVariantPrograms(renderer,wanted.map(k=>res.tpl.vars[k]),wanted.map(k=>res.tpl.rays[k]),res.extra?[res.comp]:[],()=>!!running&&partRes===res);
     if(partRes===res){res.extra=false;wanted.forEach(k=>res.compiled.add(k))}
    });
    res.job=job.catch(()=>{});await job;return res;
   };
   const partShow=q=>{if(!q.mesh.parent){holder.add(q.mesh);partLogEv('attach','u'+q.uid)}if(!q.rayMesh.parent)volScene.add(q.rayMesh);q.rayMesh.visible=true;q.on=true};
   const partHide=q=>{q.mesh.parent?.remove(q.mesh);volScene.remove(q.rayMesh);q.on=false};
   const partFree=q=>{partRehomeFrames(q);partHide(q);q.held=null;pbDrop(q);n0.parts.delete(q.uid);if(q.nmats){for(const m of Object.values(q.nmats.vars))m.dispose();for(const m of Object.values(q.nmats.rays))m.dispose();q.nmats=null}if(q.nm){for(const x of Object.values(q.nm)){for(const m of Object.values(x.vars))m.dispose();for(const m of Object.values(x.rays))m.dispose()}q.nm=null}q.pf=null;for(const m of Object.values(q.mats.vars))m.dispose();for(const m of Object.values(q.mats.rays))m.dispose();q.geo.dispose();q.lutOwnR?.dispose();q.lutOwnC?.dispose();fieldDrop(q.ftex,q.ftexKey);q.ftex=null;q.otex?.dispose();q.otex=null;q.freed=true}; // freed: a set of fields being made with it is made again without it (partApply)
   const partTargetOfRing=(reg,child)=>{ // the ring's target as a part target (the same shape partTargetOf makes)
    if(child){const j=childList.findIndex(e=>e.key===child.key);return j>=0&&j<255?{kind:'child',index:j,id:j+1,key:child.key}:null}
    if(reg){const i=regionList.findIndex(e=>e.rid===reg.id);return i>=0&&i<255?{kind:'region',index:i,id:i+1,rid:reg.id}:null}
    return null;
   };
   // the cut-out: the part's box is the target's own bounding box (rays that miss it end at once; the march starts at it; its proxy geometry is that box, grown a few voxels), its pivot the box centre. It starts exactly where the target is in the body
   // and comes a little toward the viewer (PART_OUT_M): the hole shows where it came from. The hand does not hold it: the next grip on it takes it.
   // the hide index plane of an index (src: P.region / P.child) and every id's box in it (partBoundsAllOf: one scan, as partDetachAll), made once per index array and kept with it: src.rg is never written in place (a new index is a new
   // array: P.child=child in syncChildSegments, a new P on a data switch; vrHalfExt is set with P), so what was made from it stays valid while it lives
   // Fuse G extraction and bounds calculation: exactly one read of each
   // tag, and no second full-grid pass before the smooth-field worker starts.
   const preparePartIndex=async(rg,dims,he,live)=>{
    const [w,h,d]=dims,n=w*h*d;if(!Number.isSafeInteger(n)||n<1||rg.length!==2*n)return null;
    if(!live())return null;
    const ids=new Uint8Array(n),boxes=new Map(),x0=new Int32Array(256).fill(w),x1=new Int32Array(256).fill(-1),y0=new Int32Array(256).fill(h),y1=new Int32Array(256).fill(-1),z0=new Int32Array(256).fill(d),z1=new Int32Array(256).fill(-1),count=new Float64Array(256);
    const {breathe,close}=partTaskYield();
    try{
     let next=performance.now()+2,k=0;
     for(let z=0;z<d;z++)for(let y=0;y<h;y++){
      for(let x=0;x<w;x++,k++){
       const v=ids[k]=rg[2*k+1];if(!v)continue;
       count[v]++;if(x<x0[v])x0[v]=x;if(x>x1[v])x1[v]=x;
       if(y<y0[v])y0[v]=y;if(y>y1[v])y1[v]=y;if(z<z0[v])z0[v]=z;if(z>z1[v])z1[v]=z;
      }
      // At most a few rows more than the budget, never publish partial IDs.
      if((y&7)===7||y===h-1){if(performance.now()>=next&&k<n){await breathe();if(!live())return null;next=performance.now()+2}}
     }
     if(!live())return null;
     for(let v=1;v<256;v++)if(count[v]){
      const lo=[Math.max(0,x0[v]-2)/w,Math.max(0,y0[v]-2)/h,Math.max(0,z0[v]-2)/d],hi=[Math.min(w,x1[v]+3)/w,Math.min(h,y1[v]+3)/h,Math.min(d,z1[v]+3)/d];
      const b=boxFromRange(he,lo,hi,{c:[0,0,0],h:[0,0,0]});
      boxes.set(v,{c:b.c,h:b.h,count:count[v],full:!!b.full,vox:{lo:[x0[v],y0[v],z0[v]],hi:[x1[v],y1[v],z1[v]]}});
     }
     return {ids,boxes};
    }finally{close()}
   };
   const partTaskYield=()=>{
    // Use a task (not a microtask) so the XR loop can draw while scanning.
    // A channel avoids a nested timer's 4 ms minimum on supported browsers.
    let ch=null,resume=null,yields=0;
    const breathe=()=>new Promise(resolve=>{
     // Periodically use a timer to avoid monopolizing a channel's task queue.
     if((++yields&3)===0||typeof MessageChannel!=='function'){setTimeout(resolve,0);return}
     if(!ch){ch=new MessageChannel();ch.port1.onmessage=()=>{const cb=resume;resume=null;cb?.()}}
     resume=resolve;ch.port2.postMessage(0);
    });
    return {breathe,close:()=>{ch?.port1.close();ch?.port2.close()}};
   };
   // Same codes as partFieldCodesAsync + partAirOf. Build the nearest-cell
   // byte offsets once per axis, not once per unlabelled voxel. Bound a
   // main-thread slice by elapsed work instead of always walking 8 planes.
   const partCodesOf=async(ids,dims,id,box,vp,mask,live)=>{
    const cls=vp?.cls,cd=vp?.dims,channels=[];
    if(cls?.data&&cd&&cls.chan)for(let s=0;s<4;s++)if(((mask>>s)&1)&&cls.chan[s]>=0)channels.push(cls.chan[s]);
    if(!channels.length)return partFieldCodesAsync(ids,dims,id,box,null);
    const [w,h]=dims,[bw,bh,bd]=box.size,[lx,ly,lz]=box.lo,C=cls.C,bytes=cls.data;
    const axis=(a,stride)=>{
     const len=box.size[a],base=box.lo[a],n=cd[a],scale=n/dims[a],map=new Float64Array(len);
     for(let i=0;i<len;i++)map[i]=Math.min(n-1,Math.floor((base+i+0.5)*scale))*stride;
     return map;
    };
    const xs=axis(0,C),ys=axis(1,cd[0]*C),zs=axis(2,cd[0]*cd[1]*C);
    const out=new Uint8Array(bw*bh*bd),c0=channels[0],{breathe,close}=partTaskYield();
    try{
     let next=performance.now()+2,o=0;
     for(let z=0;z<bd;z++)for(let y=0;y<bh;y++){
      const k=lx+w*(ly+y+h*(lz+z)),row=zs[z]+ys[y];
      if(channels.length===1){
       for(let x=0;x<bw;x++,o++){const v=ids[k+x];out[o]=v===id?1:v===0&&!(bytes[row+xs[x]+c0]>=128)?2:0}
      }else{
       for(let x=0;x<bw;x++,o++){
        const v=ids[k+x];if(v===id){out[o]=1;continue}if(v!==0)continue;
        const p=row+xs[x];let i=0;while(i<channels.length&&!(bytes[p+channels[i]]>=128))i++;
        if(i===channels.length)out[o]=2;
       }
      }
      if(((y&7)===7||y===bh-1)&&o<out.length&&performance.now()>=next){
       await breathe();if(!live())return null;next=performance.now()+2;
      }
     }
     return live()?out:null;
    }finally{close()}
   };
   const partBoxMemo=new WeakMap();
   const partBoxesOf=async(src,live)=>{
    const rg=src?.rg,he=vrHalfExt;if(!rg||!src.dims||!he||!live())return null;
    const cached=partBoxMemo.get(rg);if(cached)return cached;
    const m=await preparePartIndex(rg,src.dims,he,live);
    if(m&&live())partBoxMemo.set(rg,m);
    return live()?m:null;
   };
   const partDetach=async tg=>{
    if(!tg||!running||!P||!material||ui.swapBusy)return false;
    if(pair?.on||pairLoading){flashMsg(PT.pairBusy,3000);return false}
    if(partBusy){flashMsg(PT.busy,2500);return false}
    if(parts.some(q=>partSame(q.target,tg)))return false;
    cancelSceneBenchOnPoseChange();partBusy=true;flashMsg(PT.preparing,5000);menu.refresh();const P0=P;partLogEv('cutStart','partDetach '+tg.kind+' id='+tg.id+' parts='+parts.length);
    // n736: the board in front of the head (the one of the data switch: loadBoard) says the cut-out is under way, from here to the part being shown / the failure / the end of the session; ended in the finally below, by partDispose (data switch, session end) and by the frame (partCutLive)
    const cutInfo={cut:true,name:cutNameOf(tg),stage:'prep',text:'',t0:performance.now(),error:'',frac:0,sub:0,peak:0};loadInfo=cutInfo;loadBoard.refresh();placeLoadNow();
    const cutStage=n=>{if(loadInfo!==cutInfo||cutInfo.stage===n)return;cutInfo.stage=n;loadBoard.refresh()};
    try{
     const isReg=tg.kind==='region',src=isReg?P.region:P.child,dims=src?.dims,ent=isReg?regionList[tg.index]:childList[tg.index];
     const sameTargetSource=()=>!!running&&P===P0&&!!material&&!ui.swapBusy&&src===(isReg?P.region:P.child);
     const tbl=await partBoxesOf(src,sameTargetSource);if(!sameTargetSource())return false;
     const ids=tbl?.ids||null;
     if(!ids||!dims||!ent||(isReg?ent.rid!==tg.rid:ent.key!==tg.key))throw new Error('the target is gone');
     ltMark('hideIndexPlane');const mask=isReg?regionSlotMask(ent,gpuSegmentOrder()):ent.segMask|0,box=tbl.boxes.get(tg.id)||null;ltMark('partBoundsOf');
     if(!box)throw new Error('the target has no voxel');
     // an earlier change: the field of the cut (vr-part-view.js partFieldOf) on a worker, on the part's own box, while the programs compile
     const fbox=partFieldBoxOf(box.vox,dims),vp=volPick;
     if(!fbox)throw new Error('the target has no voxel');
     // Compile/reuse existing part programs while preparing the exact codes,
     // rather than starting that work after walking the whole part box.
     const partPrograms=partEnsure();partPrograms.catch(()=>{});
     const fcodes=await partCodesOf(ids,dims,tg.id,fbox,vp,mask,sameTargetSource);if(!fcodes)return false;
     if(!sameTargetSource())return false;
     // a part that touches the parts already out, on every slot it has, is cut by their joint field and seams: its own smoothing is not read (partFieldNeedsOwn), so it is not made now (partFieldSet makes it when the part is alone, later)
     ltMark('partFieldCodes');const needOwn=fcodes?partFieldNeedsOwn([...parts.map(q=>({...q.field,kind:q.target.kind})),{lo:fbox.lo,size:fbox.size,mask,kind:tg.kind}]).pop():true,fieldJob=!fcodes?Promise.reject(new Error('the target has no voxel')):needOwn?runPartField(fcodes,fbox.size):Promise.resolve(null);fieldJob.catch(()=>{});
     ltMark('runPartField');const res=await partPrograms;ltMark('partEnsure');cutStage('calc'); // the programs are in place (compiled before the session: nothing to wait for here); the fields are made now
     const fdata=await fieldJob.catch(e=>{if(!fcodes)throw e;console.warn('[VR] part field: unsmoothed ('+(e?.message||e)+')');return partFieldPlain(fcodes,fbox.size)}); // the smoothed field failed (out of memory on a very large part): the cut as its voxels
     ltMark('fieldJob');if(!sameTargetSource()||partRes!==res)return false;
     const prox=partProxyBox(box,vrHalfExt,dims,4),he=vrHalfExt;
     const ownL=ownOf(res.lutR),own1=()=>{const t=new THREE.DataTexture(new Float32Array(256*4),256,1,THREE.RGBAFormat,THREE.FloatType);t.minFilter=t.magFilter=THREE.NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;return t};
     const lutOwnR=own1(),lutOwnC=makeChildLutTexture(); // (review): BOTH tables the part's own: the other kind's one keeps only the hidden bits of the shared one (partHideOnlyRegionLut / partHideOnlyChildLut)
     // the part's OWN table (partOwnRegionLut / partOwnChildLut): every entry is the part's, so the neighbour's id the grown colour index may hold at its surface gives no neighbour colour
     ownL.regionLut.value=lutOwnR;ownL.childLut.value=lutOwnC;
     const mats=partMaterials(ownL),u=mats.u;ltMark('partMaterials'); // its field: partApply below
     u.boxC.value.set(box.c[0],box.c[1],box.c[2]);u.boxH.value.set(box.h[0],box.h[1],box.h[2]);u.partKind.value=isReg?1:2;u.partId.value=tg.id;u.partMask.value=mask;
     const geo=new THREE.BoxGeometry(2*prox.h[0]/he[0],2*prox.h[1]/he[1],2*prox.h[2]/he[2]);geo.translate(prox.c[0]/he[0],prox.c[1]/he[1],prox.c[2]/he[2]); // the proxy: vertex shader position * halfExt
     const m=new THREE.Mesh(geo,mats.vars[partFull()]);m.frustumCulled=false;m.renderOrder=1.5;
     const r=new THREE.Mesh(geo,mats.rays[partFull()]);r.matrixAutoUpdate=false;r.matrixWorldAutoUpdate=false;r.frustumCulled=false;
     scene.updateMatrixWorld();holder.updateWorldMatrix(true,false);readHead();
     const apos=new THREE.Vector3(box.c[0],box.c[1],box.c[2]);holder.localToWorld(apos);const aquat=new THREE.Quaternion();holder.getWorldQuaternion(aquat);
     const to=apos.clone().addScaledVector(partV.subVectors(head,apos).normalize(),PART_OUT_M);
     const q={uid:++partUid,target:tg,u,mats,lutOwnR,lutOwnC,geo,mesh:m,rayMesh:r,c:new THREE.Vector3(box.c[0],box.c[1],box.c[2]),box,prox,mask,apos,aquat,on:false,nearer:false,held:null,anim:{from:apos.clone(),to,t0:performance.now()},
      ids,idims:dims.slice(),ectx:null,ectxGen:-1,ectxN:-1,rsEyes:[{},{}],rsBox:{c:[0,0,0],h:[1,1,1]},field:{data:fdata,codes:fdata?null:fcodes,lo:fbox.lo,size:fbox.size,mask},fieldDims:dims.slice(),ftex:null,ftexKey:null,fsig:null,fC:0,freed:false,nu:partNuOf(u),nmats:null,pb:null,pbOld:null,pf:null,bkey:'',pbSkip:'',
      skip:vp?partKeepVoxelOf({ids,idims:dims,cdims:vp.dims,id:tg.id,mask,chan:vp.cls.chan}):null};
     // an earlier change: the fields of the parts with this one (its own, the body's, and those of the parts it touches: the joint field and the seams) are made and put in place for all of them at once, and it is shown in that go
     // A: when a set of parts is already in place (the body's field is on the GPU), the part is shown as soon as ITS OWN smoothed field is on the GPU, drawn by its VRL_PART programs on that field alone (no seam, no joint field: where it touches a part out,
     // a groove / film may show); the set that follows replaces its field (and the fields of the parts it touches) in the one step that installs it. Until then the body's bake (or its field) is the set before's: the part's target is hidden in the body
     // by its voxels (partPatch*: not in the bound bake's uids). A part that is gone / freed meanwhile is not shown; a set that fails takes it out again.
     const attach=why=>{
      if(q.freed||parts.includes(q))return;
      parts.push(q);partLogEv('shown','u'+q.uid+' wait='+Math.round(performance.now()-cutInfo.t0)+'ms '+why);
      refreshRegionLut();refreshChildLut(); // the body's tables lose the target (partPatch*), the parts' copies keep it
      partShow(q);partPose();
     };
     const early=!!(res.body?.ok&&parts.length&&fcodes);
     if(early){
      const ownP=fdata?Promise.resolve(fdata):runPartField(fcodes,fbox.size).catch(()=>null);
      ownP.then(async d=>{
       const live=()=>!q.freed&&!parts.includes(q)&&running&&P===P0&&partRes===res&&!!material;
       if(!d||!live())return;
       const a=[0,1,2,3].map(s=>((mask>>s)&1)?[1,0,0,0]:[0,0,0,0]),b=[0,1,2,3].map(s=>((mask>>s)&1)?[0,1,1,1]:[0,0,0,0]); // a part alone: its own field on its slots (partFieldSet)
       const pf0={data:d,lo:fbox.lo,size:fbox.size,C:1,a,b},ft=fieldTexture(pf0,1),ok=await ft.done.catch(()=>false);
       if(!ok||!live()||q.ftex){fieldDrop(ft.tex,ft.key);return}
       q.pfE=pf0;q.bkey='E|'+q.uid; // Q4: the field its early bake is made from (pbEarly); the set's install replaces both
       q.ftex=ft.tex;q.ftexKey=ft.key;fieldUniforms(q.u,pf0,q.ftex,a,b,q.fieldDims);attach('own-field'); // q.fsig / q.pf stay unset: the set's install gives it its field (a new texture) and its bake
      }).catch(e=>console.warn('part early show:',e));
     }
     const shown=await partApply(()=>parts.includes(q)||q.freed?[...parts]:[...parts,q],()=>attach('set'),()=>cutStage('finish'),true).catch(e=>{console.warn('part fields:',e);return false}); // hold (F): the body's bake stays until the next is made
     if(!shown||!running||P!==P0||partRes!==res||!material||q.freed){
      partLogEv('cutFail','not shown');
      if(!q.freed){const i=parts.indexOf(q);if(i>=0){parts.splice(i,1);try{refreshRegionLut();refreshChildLut()}catch(e2){console.warn(e2)}}partFree(q)} // shown early and the set failed: it is taken out again (its target is back in the body)
      return false;
     }
     flashMsg(PT.done,3500);return true;
    }catch(e){console.warn('part cut-out:',e);partLogEv('cutFail',e?.message||e);if(running)flashMsg(PT.failed,3500);return false}
    finally{partBusy=false;partCutEnd(cutInfo);if(running)menu.refresh()}
   };
   // a part's pose: world-anchored (apos / aquat: its pivot), as the partner's: a hand that holds the body does not take it along, a hand that holds it moves the anchor. The mesh is a child of the holder (the magnification is the body's: real size);
   // its own position / turn are worked out EVERY FRAME from the anchor, about the pivot (c, the box centre in the body's object space). The first PART_ANIM_MS: it glides from where it was to PART_OUT_M toward the viewer (until a hand takes it)
   const partHold=(q,c)=>{cancelSceneBenchOnPoseChange();const a=holdOf(c);q.anim=null;scene.updateMatrixWorld();a.updateWorldMatrix(true,false);partM2.compose(q.apos,q.aquat,partS.set(1,1,1));q.held={c,rel:partM1.copy(a.matrixWorld).invert().multiply(partM2).clone()};const s=c.userData.source;if(s?.targetRayMode==='tracked-pointer'&&s.targetRaySpace&&(s.gamepad||s.gripSpace)&&!isHand(s))q.held.xrSource=s};
   // Three updates a physical controller's visibility from ray-or-grip pose before the XR callback.
   // Reuse it: no extra pose query, and a working grip fallback is not a tracking loss.
   const PART_TRACK_LOST_MS=200,PART_TRACK_MAX_GAP_MS=100;
   let partTrackLoss=new WeakMap();
   partResetHeldTrack=()=>{partTrackLoss=new WeakMap()};
   let partTrackRef=null,partTrackRefReset=null;
   const partObserveHeldRef=ref=>{
    if(ref===partTrackRef)return;
    const prior=partTrackRef,off=partTrackRefReset;
    partTrackRef=ref;partTrackRefReset=null;partResetHeldTrack();
    if(off)try{prior.removeEventListener('reset',off)}catch{}
    if(ref!==partTrackRef||typeof ref?.addEventListener!=='function'||typeof ref?.removeEventListener!=='function')return;
    // A reset can change the origin without replacing the reference object.
    const onReset=()=>{if(partTrackRef===ref&&partTrackRefReset===onReset)partResetHeldTrack()};
    partTrackRefReset=onReset;
    try{ref.addEventListener('reset',onReset)}catch{
     if(partTrackRefReset===onReset)partTrackRefReset=null;
     try{ref.removeEventListener('reset',onReset)}catch{}
    }
   };
   partTrackHeld=(now,frame,viewerRef)=>{
    // Drop only the old observer on a healthy frame; the new one is needed only on loss.
    if(partTrackRef&&viewerRef&&viewerRef!==partTrackRef)partObserveHeldRef(null);
    if(!parts.length)return;
    let ref;
    for(const c of controllers){
     let held;
     for(const q of parts){const h=q.held;if(h?.c!==c||!h.xrSource)continue;
      if(!q.on||!q.mesh.parent){partTrackLoss.delete(h);continue}
      if(!held)held=h;
     }
     if(!held)continue;
     const src=c.userData.source;
     if(src!==held.xrSource||!src.targetRaySpace||session.visibilityState!=='visible'||document.visibilityState==='hidden'||
        !Number.isFinite(now)||frame?.session!==session||typeof frame.getPose!=='function'||c.visible!==false){partTrackLoss.delete(held);continue}
     if(ref===undefined){try{ref=viewerRef&&renderer.xr.getSession?.()===session?viewerRef:null}catch{ref=null}}
     if(!ref){partTrackLoss.delete(held);continue}
     if(ref!==partTrackRef)partObserveHeldRef(ref);
     if(!partTrackRefReset||ref!==partTrackRef){partTrackLoss.delete(held);continue}
     const ray=src.targetRaySpace,grip=src.gripSpace,prev=partTrackLoss.get(held);
     if(!prev||prev.ref!==ref||prev.ray!==ray||prev.grip!==grip||now<prev.last||now-prev.last>PART_TRACK_MAX_GAP_MS){
      partTrackLoss.set(held,{ref,ray,grip,since:now,last:now});continue;
     }
     if(now===prev.last)continue;
     prev.last=now;
     if(now-prev.since>=PART_TRACK_LOST_MS){partTrackLoss.delete(held);partGripEnd(c)}
    }
   };
   partPose=()=>{
    if(!parts.length)return;
    holder.updateWorldMatrix(true,false);
    // Pure Three transform readback: while the holder is a direct child of
    // the scene, updating part/plane descendants cannot change its matrix.
    // Keep the existing path when a tracked controller owns the holder.
    const sharedHolder=parts.length>1&&holder.parent===scene&&ordinaryVolumeAncestry(holder);
    if(sharedHolder){
     partHolderInv.copy(holder.matrixWorld).invert();
     holder.matrixWorld.decompose(partHolderT,partHolderQInv,partHolderS);
     partHolderQInv.invert();
    }
    for(const pl of planes){const k=pl.part;if(k)k.carry=true} // the parts that hold a frame (an earlier change: the frames go with the part)
    for(const q of parts){
     if(!q.on||!q.mesh.parent)continue;
     if(q.held){const a=holdOf(q.held.c);a.updateWorldMatrix(true,false);partM1.multiplyMatrices(a.matrixWorld,q.held.rel).decompose(q.apos,q.aquat,partS)}
     else if(q.anim){const k=Math.min(1,(performance.now()-q.anim.t0)/PART_ANIM_MS),e=1-(1-k)*(1-k);q.apos.lerpVectors(q.anim.from,q.anim.to,e);if(k>=1)q.anim=null}
     partV.copy(q.apos);
     if(sharedHolder){partV.applyMatrix4(partHolderInv);partQ.copy(partHolderQInv).multiply(q.aquat)}
     else{holder.worldToLocal(partV);holder.getWorldQuaternion(partQ).invert().multiply(q.aquat)}
     const carry=q.carry===true;q.carry=false;if(carry)partCa.copy(q.mesh.matrix);
     const m=q.mesh;m.quaternion.copy(partQ);m.position.copy(partV).sub(partV2.copy(q.c).applyQuaternion(partQ));m.updateMatrix();m.updateMatrixWorld(true);
     if(carry)partCarryFrames(q);
    }
   };
   partFrame=()=>{
    if(!parts.length)return;
    for(const q of parts){
     if(!material||!mesh?.parent){if(q.on)partHide(q);continue}
     if(!q.on)partShow(q);
     mesh.getWorldPosition(partV);const dp=head.distanceTo(partV);q.mesh.localToWorld(partV2.copy(q.c));q.nearer=head.distanceTo(partV2)<dp; // which box is nearer to the head: partRender sets the draw order from it (as the partner's)
    }
   };
   partRender=low=>{
    if(!parts.length)return;
    const k=partVariant(),kn=partVariantKey(unifs),nOk=!!msets.get(setKey)?.compiled.has(kn); // an earlier change: kn = the ordinary variant of a part drawn on its own baked bytes (compiled with the body's set)
    for(const q of parts){
     if(!q.on)continue;
     q.mesh.renderOrder=low?(q.nearer?0.5:1.5):(q.nearer?1.5:0.5); // the partner's rule: translucent volumes blend back to front, the low-resolution pass wants the nearer first
     q.mesh.visible=true; // the low-resolution path may leave this part's composite out after this (the frame's composite choice); a direct draw / the next frame starts from drawn
     if(n0.parts.size&&n0.parts.has(q.uid)){q.mesh.visible=false;q.rayMesh.visible=false}else q.rayMesh.visible=true; // N0: this part left out of the drawing (its rays and its box)
     if(!nOk&&q.nmats&&pbBoundOf(q))nEnsure(q); // the variant changed after the bind (or its compile is still to start): nEnsure starts it once
     const nb=nOk&&q.nmats&&!!pbBoundOf(q); // baked (the bake of its field, or the held one of the set before while the new one is made: (a)): the ordinary program (no VRL_PART), else the part's VRL_PART programs as before
     if(low){q.rayMesh.matrixWorld.copy(q.mesh.matrixWorld);q.rayMesh.material=nb?q.nmats.rays[kn]:q.mats.rays[k];q.mesh.material=partRes.comp}
     else q.mesh.material=nb?q.nmats.vars[kn]:q.mats.vars[k];
     const nx=partNDraw(q,kn);q.nDraw=!!(nx||nb);q.nFl=nx?nx.fl:'';if(nx){if(low)q.rayMesh.material=nx.rays[kn];else q.mesh.material=nx.vars[kn]} // the box-sized / hide-free ordinary program when it is compiled (null: as above)
     if(q.u.planeCount.value>0){ // an earlier change: a part that holds a section is drawn by the variant that has the section code (combined; the full one while it compiles); a part without one keeps the one above (noEvents)
      const ks=partVariant(q),kns=partVariantKey(unifs,1),nOkS=!!msets.get(setKey)?.compiled.has(kns);
      if(!nOkS&&q.nmats&&pbBoundOf(q))nEnsure(q);
      const nbs=nOkS&&q.nmats&&!!pbBoundOf(q),nxs=partNDraw(q,kns);q.nDraw=!!(nxs||nbs);q.nFl=nxs?nxs.fl:'';
      if(low)q.rayMesh.material=nbs?q.nmats.rays[kns]:q.mats.rays[ks];else q.mesh.material=nbs?q.nmats.vars[kns]:q.mats.vars[ks];
      if(nxs){if(low)q.rayMesh.material=nxs.rays[kns];else q.mesh.material=nxs.vars[kns]}
     }
    }
   };
   // part log (vr-part-log.js): the parts' state for the once-a-second row; the draw is read as partRender reads it (N = the ordinary program, P = VRL_PART), no GPU call
   partLogSnap=()=>{
    const r=partRes,nOk=!!msets.get(setKey)?.compiled.has(partVariantKey(unifs));let bytes=0;
    const ps=parts.map(q=>{const b=q.pb;if(b)bytes+=b.bytes|0;if(q.pbOld)bytes+=q.pbOld.bytes|0;return{id:q.uid,f:q.nFl||'',n:!!(nOk&&q.nmats&&pbBoundOf(q))||!!(q.nDraw&&pbBoundOf(q)),s:b?(b.ready?'done':'making'):q.pbOld?'making':(q.pbSkip&&q.pbSkip===q.bkey?'skip':'idle')}});
    return{parts:ps,bodyBound:!!r?.bakeBound,bodyReady:!!(r?.boundB?.ready||r?.bake?.ready),bytes};
   };
   // the tables (called from refreshRegionLut / refreshChildLut after the body's was written): the body's copy loses every target, the parts' ONE shared copy keeps them
   // A: a part shown before its set is installed (no q.pf) is not cut by the body's field yet: its target is not marked cut-out (the VRL_PART body then hides it by its voxels, as before any field), so it is not drawn twice
   const pfUid=new Set(),pfUidOf=()=>{pfUid.clear();for(const q of parts)if(q.pf)pfUid.add(q.uid)};
   partPatchRegion=a=>{
    if(!parts.length)return;pfUidOf();
    const targets=[];for(const q of parts){const t=q.target;if(t.kind!=='region')continue;const e=regionList[t.index];if(e&&e.rid===t.rid)targets.push({i:t.index,mask:q.mask,colorShown:regionColorSeen(e.rid),uid:q.uid})}
    const out=partRes.lutR.image.data;patchRegionLutMany(a,out,targets);if(partRes.body)markCutRegionLut(a,targets.filter(t=>pfUid.has(t.uid)).map(t=>t.i)); // an earlier change: the body's PART programs cut these by the field
    {const bt=partRes.lutBakeR,bb=partRes.boundB;bakeRegionLut(a,bt.image.data,targets.filter(t=>!bb||bb.uids.has(t.uid)).map(t=>t.i));bt.needsUpdate=true} // n734: the GPU's copy while the cut is baked: the entries of the targets whose cut is in the bound bake empty (the table `a`, which the laser reads, keeps the hidden bits); F: a part cut out after that bake was made keeps its hidden bits (hidden by its voxels) until the next bake is bound
    for(const q of parts){if(q.target.kind==='region')partOwnRegionLut(out,q.target.index,q.lutOwnR.image.data);else partHideOnlyRegionLut(out,q.lutOwnR.image.data);q.lutOwnR.needsUpdate=true} // each result part's own table (its colour on every entry); a child part's: the hidden results only
    const any=anyHiddenIn(out,regionList.length);for(const q of parts){q.u.regionAnyHidden.value=q.target.kind==='region'?1:any;q.nu.regionAnyHidden.value=anyHiddenIn(q.lutOwnR.image.data,regionList.length);if(!childList.length)q.nu.childAnyHidden.value=0} // no child segments: no child is hidden (partPatchChild is not called then: refreshChildLut returns first) // a result's box always asks (it keeps only its own); a child's asks only when the table has a hidden result
    partRes.lutR.needsUpdate=true;
   };
   partPatchChild=a=>{
    if(!parts.length)return;pfUidOf();
    const targets=[];for(const q of parts){const t=q.target;if(t.kind!=='child')continue;const e=childList[t.index];if(e&&e.key===t.key)targets.push({j:t.index,mask:q.mask,colorOn:childColorSeen(e.key),uid:q.uid})}
    patchChildLutMany(a,partRes.lutC.image.data,targets);if(partRes.body)markCutChildLut(a,targets.filter(t=>pfUid.has(t.uid)).map(t=>t.j));partRes.lutC.needsUpdate=true; // (as the results')
    {const bt=partRes.lutBakeC,bb=partRes.boundB;bakeChildLut(a,bt.image.data,targets.filter(t=>!bb||bb.uids.has(t.uid)).map(t=>t.j));bt.needsUpdate=true} // n734 (as the results'; F: as there)
    for(const q of parts){if(q.target.kind==='child')partOwnChildLut(partRes.lutC.image.data,q.target.index,q.lutOwnC.image.data);else partHideOnlyChildLut(partRes.lutC.image.data,q.lutOwnC.image.data);q.lutOwnC.needsUpdate=true;q.nu.childAnyHidden.value=bakeChildAnyHidden(q.lutOwnC.image.data,childList.length)} // each child part's own table (its colour, range and material on every entry); a result part's: the hidden children only
   };
   // the laser on the parts (CPU, in each part's own space, only inside its box: only the target's voxels are tissue): the nearest hit, or null; skip = a part a hand holds. The hit reads like the body's (volumeHitRay): {part, distance (world metres along the ray),
   // key (the segment), id / childKey (the part's target: a result's 1-based list position, a child's key), local (the part mesh's space = the body's object space, so voxelFromLocalVr reads it as it does the body's), voxel (both point modes)}
   partHitOf=(c,skipHeld=false)=>{
    const vp=volPick;if(!parts.length||!vp||diagAn.noLabels)return null;
    const mk=shownMask(),chs=[];for(let i=0;i<4;i++)if(mk>>i&1&&vp.cls.chan[i]>=0)chs.push(vp.cls.chan[i]);if(!chs.length)return null;
    setRay(c);let best=null;
    for(const q of parts){
     if(!q.on||!q.mesh.parent||!q.skip||(skipHeld&&q.held))continue;
     q.mesh.updateWorldMatrix(true,false);
     const o=tmpVo.copy(raycaster.ray.origin),d=tmpVq.copy(o).add(raycaster.ray.direction);q.mesh.worldToLocal(o);q.mesh.worldToLocal(d);d.sub(o);
     const rg=partRayRange(o,d,q.prox);if(!rg)continue;
     const sk=partSkipOf(q); // a result's part leaves a child part's tissue to it (the shader's seams: a child before a result): the laser does not take it from the child
     const hi=marchClassificationHitInfo(o,d,vp.halfExt,vp.dims,vp.cls,chs,q.u.cutPlanes.value,q.u.planeCount.value,q.u.planeCut.value,rg[0],rg[1],sk); // the part's own sections cut its march as the body's cut the body's (count 0: none)
     if(hi&&(!best||hi.t<best.distance)){
      const tg=q.target,isR=tg.kind==='region',si=vp.cls.chan.indexOf(hi.ch),voxel=vrHalfExt&&vrDims?surfaceVoxelFromHit(hi,o,d,{halfExt:vrHalfExt,dims:vrDims,clsDims:vp.dims}):null; // the surface voxel in both point modes (断面 too: a point is put on the part's surface there)
      // a result's part: the part's own result (a result whose shape is hidden is not picked: as the body's hit). A child's part: the result at the hit voxel, found as volumeHitRay finds it (the colour index R, where that result is hidden the hide index G; a hidden shape is not picked), so the hit carries both targets of an overlap (hitLabelRids)
      const w=vp.dims[0],hk=hi.x+w*(hi.y+vp.dims[1]*hi.z),idR=vp.rg?vp.rg[2*hk]:0,idG=vp.rg?vp.rg[2*hk+1]:0,id0=idR&&regionHiddenVr(regionList[idR-1]?.rid)&&idG!==idR?idG:idR,idC=id0&&!regionCountedVr(regionList[id0-1]?.rid)?0:id0;
      best={part:q,distance:hi.t,key:gpuSegmentOrder()[si]||'',id:isR?(regionCountedVr(tg.rid)?tg.id:0):idC,childKey:isR?'':tg.key,voxel,local:new THREE.Vector3(o.x+d.x*hi.t,o.y+d.y*hi.t,o.z+d.z*hi.t)}; // a result whose shape is hidden is not picked (as the body's hit)
     }
    }
    return best;
   };
   partGripStart=c=>{
    if(!parts.length||!running||!P||!material||ui.swapBusy||!handIn.rayOn(c))return false;
    const u=c.userData,ph=partHitOf(c,true);if(!ph)return false;
    const vh=u.vhFrame===frameNo?u.volHit:volumeHit(c);
    if(vh&&vh.distance<=ph.distance)return false;
    partHold(ph.part,c);pulse(c);return true;
   };
   partGripEnd=c=>{let r=false;for(const q of parts)if(q.held?.c===c){q.held=null;pulse(c,0.2);r=true}return r};
   // after a part is put back: the fields of the parts left. When that fails (false, or an exception) the body's field is off (ok=false: it draws by its tables, where the restored part's hide is already gone), so a part put back is never left invisible
   let restoreTicket=0;
   const partApplyLeft=()=>{
    const r=partRes,ticket=++restoreTicket,current=()=>r===partRes&&ticket===restoreTicket;
    // A later restore owns the result, including failure fallback. An older
    // queued job must neither install its fields nor invalidate the new body.
    const bad=()=>{if(current()&&r?.body)r.body.ok=false};
    partApply(()=>parts,undefined,undefined,false,current).then(ok=>{if(!ok)bad()},e=>{console.warn('[VR] part fields (restore):',e);bad()});
   };
   const partRestoreOne=q=>{
    const i=parts.indexOf(q);if(i<0)return false;
    cancelSceneBenchOnPoseChange();parts.splice(i,1);partFree(q);partApplyLeft(); // the fields of the parts left (until they are in place the body keeps the old ones: its hole stays a moment, nothing is drawn twice)
    try{refreshRegionLut();refreshChildLut()}catch(e){console.warn(e)} // the body's tables lose that part's hide: its shape is back where it was
    if(ui.open)menu.refresh();return true;
   };
   partRestoreAll=()=>{
    if(!parts.length)return;
    cancelSceneBenchOnPoseChange();const all=parts.splice(0);for(const q of all)partFree(q);partApplyLeft(); // no part: the body draws as before at once (partBodySet), its field goes
    try{refreshRegionLut();refreshChildLut()}catch(e){console.warn(e)}
    if(ui.open)menu.refresh();
   };
   // an earlier change: すべて切り出す: every result and every child segment that partDetach takes (the same range: list positions 0..254, as partTargetOfRing makes them) not yet out. One pass finds every box, one set of fields is made for ALL of them (partApply, hold), and they
   // are shown together; no early show (the set is the only step). Each goes from where it is in the body outward along the line from the body's centre (partSpreadDist); no upper number.
   const partAllTargets=()=>{const t=[];regionList.forEach((e,i)=>{if(i<255)t.push({kind:'region',index:i,id:i+1,rid:e.rid})});childList.forEach((e,j)=>{if(j<255)t.push({kind:'child',index:j,id:j+1,key:e.key})});return t.filter(tg=>!parts.some(q=>partSame(q.target,tg)))};
   const partDetachAll=async()=>{
    if(!running||!P||!material||ui.swapBusy)return false;
    if(pair?.on||pairLoading){flashMsg(PT.pairBusy,3000);return false}
    if(partBusy){flashMsg(PT.busy,2500);return false}
    const tgs=partAllTargets();if(!tgs.length)return false;
    cancelSceneBenchOnPoseChange();partBusy=true;flashMsg(PT.preparing,5000);menu.refresh();const P0=P,t0=performance.now();partLogEv('cutStart','partDetachAll n='+tgs.length+' parts='+parts.length);
    const cutInfo={cut:true,name:String(tgs.length),stage:'prep',text:'',t0,error:'',frac:0,sub:0,peak:0};loadInfo=cutInfo;loadBoard.refresh();placeLoadNow();
    const cutStage=n=>{if(loadInfo!==cutInfo||cutInfo.stage===n)return;cutInfo.stage=n;loadBoard.refresh()};
    const made=[];let skipped=0,ok=false;
    try{
     const res=await partEnsure();
     if(!running||P!==P0||partRes!==res||!material)return false;
     const he=vrHalfExt,vp=volPick,srcRegion=P.region,srcChild=P.child;
     const still=()=>!!running&&P===P0&&partRes===res&&!!material&&!ui.swapBusy&&P.region===srcRegion&&P.child===srcChild;
     const ri=tgs.some(t=>t.kind==='region')?await partBoxesOf(srcRegion,still):null;
     const ci=tgs.some(t=>t.kind==='child')?await partBoxesOf(srcChild,still):null;
     if(!still())return false;
     const idsOf={region:ri?.ids,child:ci?.ids},dimsOf={region:srcRegion?.dims,child:srcChild?.dims};
     const boxOf={region:ri?.boxes,child:ci?.boxes};
     partLogEv('cutAllBoxes','ms='+Math.round(performance.now()-t0));
     const own1=()=>{const t=new THREE.DataTexture(new Float32Array(256*4),256,1,THREE.RGBAFormat,THREE.FloatType);t.minFilter=t.magFilter=THREE.NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;return t};
     const g0=parts.length?parts[0].fieldDims.join():'';let gridKey=g0,tText=0; // one set is made on one grid (partApply): a target on another grid than the parts out (or than the first taken) is not taken
     for(let n=0;n<tgs.length;n++){
      const tg=tgs[n],isReg=tg.kind==='region',ids=idsOf[tg.kind],dims=dimsOf[tg.kind],ent=isReg?regionList[tg.index]:childList[tg.index],box=boxOf[tg.kind]?.get(tg.id);
      if(!ids||!dims||!ent||(isReg?ent.rid!==tg.rid:ent.key!==tg.key)||!box){skipped++;continue}
      {const dk=dims.join();if(!gridKey)gridKey=dk;else if(dk!==gridKey){skipped++;continue}}
      const mask=isReg?regionSlotMask(ent,gpuSegmentOrder()):ent.segMask|0,fbox=partFieldBoxOf(box.vox,dims);
      if(!fbox){skipped++;continue}
      const fcodes=await partCodesOf(ids,dims,tg.id,fbox,vp,mask,still);if(!fcodes)return false; // the codes only: the set smooths the fields of all of them (the own field of one that is alone too)
      if(!still())return false;
      const nowT=performance.now();if(nowT-tText>250||n===tgs.length-1){tText=nowT;cutInfo.text=(n+1)+' / '+tgs.length;loadBoard.refresh()}
      const prox=partProxyBox(box,he,dims,4),ownL=ownOf(res.lutR),lutOwnR=own1(),lutOwnC=makeChildLutTexture();
      ownL.regionLut.value=lutOwnR;ownL.childLut.value=lutOwnC;
      const mats=partMaterials(ownL),u=mats.u;
      u.boxC.value.set(box.c[0],box.c[1],box.c[2]);u.boxH.value.set(box.h[0],box.h[1],box.h[2]);u.partKind.value=isReg?1:2;u.partId.value=tg.id;u.partMask.value=mask;
      const geo=new THREE.BoxGeometry(2*prox.h[0]/he[0],2*prox.h[1]/he[1],2*prox.h[2]/he[2]);geo.translate(prox.c[0]/he[0],prox.c[1]/he[1],prox.c[2]/he[2]);
      const m=new THREE.Mesh(geo,mats.vars[partFull()]);m.frustumCulled=false;m.renderOrder=1.5;
      const r=new THREE.Mesh(geo,mats.rays[partFull()]);r.matrixAutoUpdate=false;r.matrixWorldAutoUpdate=false;r.frustumCulled=false;
      made.push({uid:++partUid,target:tg,u,mats,lutOwnR,lutOwnC,geo,mesh:m,rayMesh:r,c:new THREE.Vector3(box.c[0],box.c[1],box.c[2]),box,prox,mask,apos:new THREE.Vector3(),aquat:new THREE.Quaternion(),on:false,nearer:false,held:null,anim:null,
       ids,idims:dims.slice(),ectx:null,ectxGen:-1,ectxN:-1,rsEyes:[{},{}],rsBox:{c:[0,0,0],h:[1,1,1]},field:{data:null,codes:fcodes,lo:fbox.lo,size:fbox.size,mask},fieldDims:dims.slice(),ftex:null,ftexKey:null,fsig:null,fC:0,freed:false,nu:partNuOf(u),nmats:null,pb:null,pbOld:null,pf:null,bkey:'',pbSkip:'',
       skip:vp?partKeepVoxelOf({ids,idims:dims,cdims:vp.dims,id:tg.id,mask,chan:vp.cls.chan}):null});
     }
     partLogEv('cutAllPrep','made='+made.length+' skipped='+skipped+' ms='+Math.round(performance.now()-t0));
     if(!made.length)return false;
     // shown together, when the set is in place: where each is in the body NOW (the body may have been moved meanwhile) -> outward from the body's centre
     const attachAll=()=>{
      const live=made.filter(q=>!q.freed&&!parts.includes(q));if(!live.length)return;
      scene.updateMatrixWorld();holder.updateWorldMatrix(true,false);readHead();
      const cen=holder.localToWorld(new THREE.Vector3()),sc=holder.getWorldScale(new THREE.Vector3()),sk=(sc.x+sc.y+sc.z)/3,aq=holder.getWorldQuaternion(new THREE.Quaternion()),dir=new THREE.Vector3(),now=performance.now();
      for(const q of live){
       q.apos.copy(q.c);holder.localToWorld(q.apos);q.aquat.copy(aq);
       dir.subVectors(q.apos,cen);const rr=dir.length();if(rr>1e-4)dir.divideScalar(rr);else dir.subVectors(head,q.apos).normalize(); // at the centre: toward the viewer
       q.anim={from:q.apos.clone(),to:q.apos.clone().addScaledVector(dir,partSpreadDist(rr,Math.hypot(q.box.h[0],q.box.h[1],q.box.h[2])*sk)),t0:now};
       parts.push(q);
      }
      refreshRegionLut();refreshChildLut(); // the body's tables lose every target (partPatch*), the parts' copies keep them
      for(const q of live)partShow(q);
      partPose();partLogEv('shownAll','n='+live.length+' wait='+Math.round(now-t0)+'ms');
     };
     cutStage('calc');
     const shown=await partApply(()=>[...parts,...made.filter(q=>!q.freed&&!parts.includes(q))],attachAll,()=>cutStage('finish'),true).catch(e=>{console.warn('part fields (all):',e);return false}); // one set for all of them
     if(!shown||!running||P!==P0||partRes!==res||!material||made.some(q=>q.freed)){partLogEv('cutFail','all not shown');return false}
     ok=true;partLogEv('cutAllDone','n='+made.length+' skipped='+skipped+' ms='+Math.round(performance.now()-t0));flashMsg(PT.done,3500);return true;
    }catch(e){console.warn('part cut-out (all):',e);partLogEv('cutFail','all '+(e?.message||e));if(running)flashMsg(PT.failed,3500);return false}
    finally{
     if(!ok){let any=false;for(const q of made){if(q.freed)continue;const i=parts.indexOf(q);if(i>=0){parts.splice(i,1);any=true}partFree(q)}if(any&&running){try{refreshRegionLut();refreshChildLut()}catch(e2){console.warn(e2)}}} // shown and the set failed / pending ones: taken out again (their targets are back in the body)
     partBusy=false;partCutEnd(cutInfo);if(running)menu.refresh();
    }
   };
   partDispose=()=>{
    partObserveHeldRef(null);
    partCutEnd(); // n736: a cut-out under way is over with the data / the session (its board goes)
    bakeDrop();partRestoreAll();partRunner?.dispose();partRunner=null;
    const r=partRes;partRes=null;if(!r)return;
    r.compiled.clear();for(const m of Object.values(r.tpl.vars))m.dispose();for(const m of Object.values(r.tpl.rays))m.dispose();r.comp.dispose();r.lutR.dispose();r.lutC.dispose();r.lutBakeR.dispose();r.lutBakeC.dispose();
    if(r.body){for(const m of Object.values(r.body.vars))m.dispose();for(const m of Object.values(r.body.rays))m.dispose();fieldDrop(r.body.tex,r.body.texKey)}r.fieldDummy.dispose();r.occDummy.dispose();r.occBodyDummy.dispose();r.body?.otex?.dispose();
   };
   // the long-press ring on a part (called by updatePress on a long press): the part the laser meets nearer than what the press resolved (the body's hit), when the press was on tissue or on nothing; 戻す is its one item
   partRingStart=(c,res)=>{
    if(!parts.length||msStart())return false;
    const k=res.kind;if(k!=='record'&&k!=='label'&&k!=='tissue'&&k!=='empty'&&k!=='none')return false;
    const ph=partHitOf(c);if(!ph)return false;
    const bd=(k==='record'||k==='label'||k==='tissue')&&res.ref?(res.ref.t??res.ref.distance):null;
    if(Number.isFinite(bd)&&bd<ph.distance)return false;
    return openPartRing(c,ph);
   };
   partBackPress=uid=>{const q=parts.find(x=>x.uid===uid);return q?partRestoreOne(q):false};
   partRestorePress=()=>{if(parts.length){partRestoreAll();flashMsg(PT.back,2500)}};
   partDetachRing=(reg,child)=>{void partDetach(partTargetOfRing(reg,child))}; // 切り出す of the ring: the target the laser was on, as it is (the ring was opened on it)
   partAllPress=()=>{void partDetachAll()}; // すべて切り出す: the same place and shape as すべて元に戻す
   partMenuInfo=()=>regionList.length||childList.length||parts.length?{active:parts.length>0,busy:partBusy,canAll:partAllTargets().length>0,text:{restore:PT.restore,all:PT.cutAll}}:null;
   partCutLive=()=>partBusy&&!!running;
  }
  // ---- swapData(setId): switch the practice data without ending the session. The ORDER (vr-data-switch.js runDataSwap): hide + free the old data -> the page opens the new data ->
  // wait until the page is quiet -> prepare off the main thread -> compile what is new -> upload the 256 grid in slices -> show it -> upload the 512 grid in slices. Nothing here
  // blocks a frame: the heavy steps are in the worker, the page work is the page's own (chunked) and every GPU upload is a few ms per frame. frameGaps measures the longest gap.
  swapData=async setId=>{
   if(!running||ui.swapBusy||selfCheck.active)return false;
   // Restore the old scene before unbinding, never publish a mixed-data result.
   stopSceneBench();
   resetZoomContext();
   stopPair(); // the partner belongs to the data in view: let it go before the data is replaced
   partDispose(); // an earlier change: so does a part taken out of it (and its programs: the new data may need another program set)
   vrHold(true);const gen=swapGuard.next();ui.swapBusy=true;ui.swapFailed=false;ui.swapArm=null;ui.swapLine='';
   const t0=performance.now(),stageLog=[];let prepTimes=null,prepInfo=null,pfSwap=null;swapOwn={};frameGaps.begin('switch '+setId);frameGaps.observe();
   loadInfo={name:levelNameOf(setId),stage:'release',text:'',t0,error:'',frac:0};loadBoard.refresh();placeLoadNow();
   const live=g=>ownsSession()&&swapGuard.isCurrent(g);
   const gate=createSettleGate({timeoutMs:SETTLE_TIMEOUT_MS,volumeReady:()=>globalThis.__vrlVolumeReady===true,busy:()=>{try{const b=globalThis.__vrlBusyModal?.();return !!(b&&(b.active||b.visible))}catch{return false}},key:()=>{try{return vrDataKey()}catch{return ''}}});
   const stageNow=(name)=>{if(!loadInfo||loadInfo.error)return;loadInfo.stage=name;loadInfo.text='';loadInfo.sub=0;loadInfo.peak=0;loadBoard.refresh()};
   const env={
    isCurrent:g=>live(g),
    stage:(name)=>{stageLog.push([name,Math.round(performance.now()-t0)]);stageNow(name);ui.status=L.sw.stages[name]||ui.status;
     if(name==='refine'){ui.flash=L.sw.stages.refine;ui.flashUntil=performance.now()+180000} // the fine grid comes in the background: the volume is shown, a line says so (the status line is rewritten every frame, the flash is not)
     else if(name==='done')ui.flash='';
     menu.refresh()},
    hide:()=>{const t=performance.now();unbindData();loadBoard.mesh.visible=true;ownNote('unbind',t)},
    releaseGpu:()=>{const t=performance.now();releaseSessionData();ownNote('release',t)},
    releaseCpu:async()=>{await flushVrStores(()=>{if(live(gen)&&loadInfo&&!loadInfo.error){loadInfo.text=L.sw.saving;loadBoard.refresh()}});if(!live(gen))return;releaseVrForSwap();pfSwap=activeSwapPf=startVrPrefetch(setId)}, // the old data is gone: the finished VR data of the new level (if the device has it) is read beside the page's load
    load2d:async id=>{
     const lv=levelForSample(id);chooseEventLevel(lv?lv.id:null); // a dataset that is not a level (the marmoset) chooses none, as its card on the page does
     if(tutLive&&!tutEnded&&id!==TUT_SAMPLE){ // the live tutorial belongs to its practice data
      // switching in the 'data' ステップ (the visitor does what it explains) does not end the tutorial: that ステップ is done, the way-out ステップ starts and going back is shut (tutorial-engine.js dataSwitched).
      // A further switch after that changes nothing (the engine is already past the data ステップ). Any other ステップ: the tutorial ends as before.
      // the way-out ステップ must not start before the new data is on screen: here the switch is only noted (tutSwitchPending); swapData calls dataSwitched of the engine when the swap is done (a failed one ends the tutorial like any other switch).
      let stay=false;try{const eng=tutVr?.engine;if(eng){const st=eng.getState();if(st.mission==='data'){tutSwitchPending=true;stay=true}else stay=!!st.backLocked||!!eng.currentStep()?.free}}catch(e){console.warn('[tutorial] data switch',e)}
      if(stay)help.refresh();
      else{tutEnded=true;try{tutVr?.dispose()}catch(e){console.warn('[tutorial] dispose',e)}tutVr=null;helpShow='list';help.refresh()}
     }
     if(!live(gen))return;
     swapPageAbort?.abort();
     const ac=new AbortController();swapPageAbort=ac;
     const detail={sampleSet:id,done:null,signal:ac.signal,isCurrent:()=>live(gen),requireProject:!!lv};
     try{
      document.dispatchEvent(new CustomEvent('vrl-event-sample',{detail}));
      if(!detail.done)throw new Error('the page did not open the data');
      const stopped=new Promise((_,reject)=>{if(ac.signal.aborted)reject(ac.signal.reason);else ac.signal.addEventListener('abort',()=>reject(ac.signal.reason),{once:true})});
      await withTimeout(Promise.race([detail.done,stopped]),LOAD_TIMEOUT_MS,'opening the data');
     }catch(e){ac.abort();throw e}
     finally{if(swapPageAbort===ac)swapPageAbort=null}
    },
    settle:async()=>{const ok=await gate.wait(()=>live(gen));if(!ok&&live(gen))console.warn('VR data switch: the page did not settle, the data is used as it is')},
    prepare:async()=>{for(let again=0;;again++){const Pn=await env.prepareOnce();let now='';try{now=vrDataKey()}catch{}
     if(Pn.key===now||again>=3||!live(gen))return Pn; // the page changed the data while it was converted (a bundled project's filters / segments / analysis finishing late): convert again from the settled data
     console.warn('VR data switch: the data changed while it was converted, converting again');stageLog.push(['prepare:again',Math.round(performance.now()-t0)]);swapOwn.reprepare=(swapOwn.reprepare||0)+1;gate.reset();await env.settle();if(!live(gen))return Pn}},
    prepareOnce:()=>{let lastPhase='';return prepareVrData(({phase,done,total})=>{if(phase!==lastPhase){lastPhase=phase;stageLog.push(['prepare:'+phase,Math.round(performance.now()-t0)])}
     if(!loadInfo)return;loadInfo.text=L.sw.phases[phase]?L.sw.phases[phase]+(phase==='read'||phase==='copy'?' '+done+' / '+total:phase==='cache'&&total?' '+Math.round(done*100/total)+' %':''):'';loadInfo.sub=(phase==='read'||phase==='copy'||phase==='cache')&&total?done/total:0;loadBoard.refresh()},{sliceMs:4,deferBody:true,prefetch:pfSwap,fresh:true}).then(Pn=>{prepTimes=Object.fromEntries(Object.entries(Pn.times||{}).map(([k,v])=>[k,Math.round(v)]));prepInfo=Pn.prepInfo||null;if(swapOwn&&Pn.times?.collect!=null)swapOwn.prepareCollect=Math.round(Pn.times.collect*10)/10;return Pn})},
    compile:async Pn=>{const st=getSet(Pn);await compileSet(Pn,st,()=>live(gen))},
    uploadCoarse:Pn=>{const t=performance.now();return uploadCoarse(Pn,()=>ownNote('allocate',t))},
    bind:(Pn,assets)=>{
     resetForNewData();swapPlace=true;
     {const t=performance.now();install(Pn,assets,false);ownNote('install',t)}
     loadBoard.mesh.visible=false;loadInfo=null;
     refreshEvBoard();
     ui.status=L.stNone;menu.refresh();void refreshPairInfo(); // the new data's partner (the old one went with stopPair)
    },
    uploadFine:(Pn,assets)=>uploadFine(Pn,assets,gen),
    discard:()=>{}, // the textures of an overtaken switch are in swapMade: the next release (or the session end) disposes them
    fail:e=>{console.error('VR data switch failed',e);ui.swapFailed=true;ui.flash='';ui.flashUntil=0;if(loadInfo){loadInfo.error=String(e&&e.message||e).slice(0,80);loadBoard.refresh()}ui.status=L.failed+String(e&&e.message||e).slice(0,40);menu.refresh()},
   };
   let r;
   try{r=await runDataSwap(env,setId,gen)}finally{if(activeSwapPf===pfSwap)activeSwapPf=null;if(pfSwap){pfSwap.cancelled=true;pfSwap.V=null;pfSwap.D=null}if(live(gen)){ui.swapBusy=false;vrHold(false,3000)}}
   if(!live(gen))return false;
   if(tutSwitchPending){ // the data switch the 'data' ステップ explains is over: done = the new data is shown, now the way-out ステップ starts; anything else = the practice data is gone for nothing, the tutorial ends as for any other switch
    tutSwitchPending=false;
    if(r.status==='done'&&running&&!tutEnded){try{tutVr?.engine?.dataSwitched()}catch(e){console.warn('[tutorial] data switch',e)}help.refresh()}
    else if(tutLive&&!tutEnded&&running){tutEnded=true;try{tutVr?.dispose()}catch(e){console.warn('[tutorial] dispose',e)}tutVr=null;helpShow='list';help.refresh()}
   }
   const rep=frameGaps.end();
   if(r.status==='done'&&rep){
    const secs=Math.round((performance.now()-t0)/100)/10;
    const pcomp=parallelCompile(renderer),ls={...globalThis.__vrlLoadStats},res={...rep,seconds:secs,setId,build:APP_BUILD,stages:stageLog,prepare:prepTimes,own:swapOwn,worker:prepInfo?prepInfo.worker:null,parallelCompile:pcomp,load2d:ls,vrCache:prepInfo?.cache||null};ui.swapLine=(ja?'切替 ':'switch ')+secs+(ja?' 秒 · 最長フレーム間隔 ':' s · longest frame gap ')+Math.round(rep.maxGapMs)+' ms · '+(ja?'最長タスク ':'longest task ')+Math.round(rep.maxTaskMs)+' ms · '+(ja?'止まったフレーム ':'stalled frames ')+rep.stalls+(ja?' · 並列コンパイル ':' · parallel compile ')+(pcomp?(ja?'あり':'yes'):(ja?'なし':'no'))+' · '+(prepInfo?.worker?'Worker':(ja?'Worker なし':'no worker'))+(ja?' · 自前の同期処理の最長 ':' · own longest sync step ')+Math.max(0,...Object.values(swapOwn||{}))+' ms'+stagesLine(stageLog,ls,prepInfo,ja);
    console.log('[VR data switch]',JSON.stringify(res));(globalThis.__vrSwapReports||=[]).push(res);
    flashMsg((ja?'データを切り替えました: ':'Data switched: ')+levelNameOf(setId),4000);
   }else if(r.status==='cancelled'&&loadInfo&&!running)loadInfo=null;
   return r.status==='done';
  };
  // the session's state for the new data: what 最初の状態に戻す puts back (resetToStart) for the parts that live here
  const resetForNewData=()=>{
   zoomWarning=0;
   if(pw?.kind==='region')closePointWheel(); // stage 3: a region / child ring belongs to the data in view (a region id of the new data may equal the old one's)
   if(eventModeOn()){resetEventViewSettings(settings);saveSettings(settings)} // 体験会モード: a new practice dataset starts from the default view (the settings the page's own reset also puts back)
   for(const k of Object.keys(segMode))delete segMode[k];
   vrWindow.c=+wc.value||0;vrWindow.w=Math.max(1,+ww.value||1);
   if(menuHeld){scene.attach(menu.mesh);menuHeld=null}if(helpHeld){scene.attach(help.mesh);helpHeld=null}if(evHeld&&ev){scene.attach(ev.mesh);evHeld=null}
   if(evMenu){ui.open=true;menu.mesh.visible=true;ui.tab=10}
  };
  const refreshEvBoard=()=>{evSlide=evSlideFor();if(ev){ev.refresh();ev.flush()}else buildEv();if(ev&&poseAt)withFront(placeEvNow)};
  // first start: the page-prepared assets (or fresh ones) are bound as before
  const gpuOk=!!gpu&&gpu.key===P.key;
  ui.status=L.compiling;menu.refresh();await nextFrames(session);if(!ownsSession())return; // the first volume frame compiles the shaders; the menu says so first
  // If normal page preparation could not supply the renderer, the loading
  // display remains active until this renderer has had its own warmup.
  if(P.cls&&P.dist&&settings?.precompileSets!==false){
   await prepareSectionLayouts(renderer,scWarm,gpuWarm,setKeyOf(P),P4(P),sectionAlive,!!P.half);
   if(!ownsSession())return;
  }
  install(P,{full:(gpuOk&&gpu.full)||makeTextures(vd),half:(gpuOk&&gpu.half)||null,edit:(gpuOk&&gpu.edit)||makeEditTexture(P),region:(gpuOk&&gpu.region)||makeRegionTexture(P),child:(gpuOk&&gpu.child)||makeChildTexture(P),childPrefixReceipt:gpuOk?gpu.childPrefixReceipt:null},true);
  gpu=null;
  ui.status=L.stNone;menu.refresh();vrHold(false,4000); // the saves wait for the first seconds of the picture
  void refreshPairInfo(); // stage 3: does the data in view have a partner (sample-pairs.json)
 }catch(e){
  if(!ownsSession())return;
  console.error(e);ui.status=L.failed+String(e.message||e).slice(0,40);menu.refresh();
 }
 }catch(e){
  if(!startupHanded){
   while(startupStops.length)startupSafe(startupStops.pop());
   if(startupSession)startupSafe(()=>{void Promise.resolve(startupSession.end()).catch(()=>{})});
   if(startupGpu){
    for(const t of [startupGpu.full,startupGpu.half])if(t)for(const x of [t.vThin,t.v,t.b,t.combo,t.cls4])startupSafe(()=>x?.dispose());
    for(const x of [startupGpu.edit,startupGpu.region,startupGpu.child,...(startupGpu.warm||[]),...(startupGpu.warmMore||[])])startupSafe(()=>x?.dispose());
   }
   if(startupRenderer){
    startupSafe(()=>startupRenderer.dispose());startupSafe(()=>startupRenderer.forceContextLoss?.());startupSafe(()=>startupRenderer.domElement.remove());
   }
   if(startupSession&&running?.session===startupSession){
    vrSaveGate.flushToken=null;vrSaveGate.flushing=false;const f=vrSaveGate.frame;
    f.live=false;f.fast=f.slow=f.last=f.n=0;
    running=null;startupSafe(()=>vrHold(false));startupSafe(()=>setShadeAutoPageHeld(false));
    if(startupEmitted)startupSafe(()=>emit('session-end'));
    resumeStartupCache=true;step('ended','session-init-failed');
   }
   if(resumeStartupCache)startupSafe(()=>startCtCacheRecovery(prepared,prepareGen));
  }
  throw e;
 }
}
