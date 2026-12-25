// Run: node test.mjs   (checks file naming, reading Forge's results, the model-folder guard, the inpaint mask, poses, PNG Info, CivitAI downloads, Video and renaming model files)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { editNotes, mayReplace, recycleWhy, lessons, fillTokens, pickFilename, parseInfotext, keepIndexes, insideModelDirs, splitImages, videoArgs, exportArgs, localPath, fileBase, overridesFor, guardForgeDirs, forDisk, imageType, cleanBackground, sheetPng, albumName, exportOk, recycleFiles, psJson, newerVersion, forgeDirProblem, forgeDirFrom, dataDir, findForgeDirs, gitWords, ownerDir, forgeFix, cleanDraft, previewPlan, modelDirTarget, backupDay, backupsToDrop, restoreData, pngParts, pngText, samePixels, pngHead, importOk, SECRETS, pageSettings, parseGpu, gpuNext, typePresets, presetOpts, presetWith, wallpaperWhy, webhookOk, stripPngText, discordBody, discordAnswer, markArgs, markClipArgs, cleanStill, readAnswer, metaLeft, datasetDir, queueFor, ownerOpen, Q_GRACE, postFit, lapseArgs, lapseFrames } from './server.mjs';
import { cmdMatch } from './public/cmdk.js';
import { setOver, cellOf, nineSeeds, shootoutForm, NEEDS_PARTS, previewPrompt, needPreview, withoutLoras, catalogPut, styleText, CATALOG_MAX } from './public/sets.js';
import { alphaBox, fitBox, EMOTES, tidyAlpha } from './public/emote.js';
import { markBox, stampSpec } from './public/mark.js';
import { classify, readHeader, archFromText, scan, nameProblem, sidecars, planRename, planDelete, planMerge, renameFiles, sameFile } from './models.mjs';
import { renameIn, renameLoras } from './public/rename.mjs';
import { makeHistory } from './public/undo.js';
import { layout, leaves, mirror, relayout, TEMPLATES, atFor, sizeFor, cover, panelPrompt, panelNegative, wrap, crc32, zip, screentone } from './public/manga.js';
import { snapFrames, framesFor, secsOf, videoSize, wanModels, withLora, splitLoras, seedFor } from './public/video.js';
import * as CV from './public/comfy-video.js';
import { dilate, buildMask, sketchGrow, expandPlan, turned, cropRect } from './public/inpaint.js';
import { BUILTIN_POSES, POSE_CATS, ADULT_CAT, poseForm, poseSlot, findPoseSlot, putPose } from './public/poses.js';
import { infotextToForm, parseInfo, splitParams, pngChunks, infoDiff, varySize, tagsToPrompt, guessArch } from './public/pnginfo.js';
import { allowedUrl, safeName, inside, sdVersion, isMature, newerOf, checkUpdates, onDisk, license, LICENSE_FILTERS } from './civitai.mjs';
import { allowedUrl as dbUrl, searchFor, slimPost, wikiSummary } from './danbooru.mjs';
import { tagsToText, isMature as dbMature } from './public/danbooru.js';
import { repoFrom } from './extinstall.mjs';
import { filterExts, toggled, groupExts } from './public/extbrowse.js';
import { lastTags, rankRelated } from './public/suggest.js';
import { recipeSteps, recipeLabel, jobForDisk, jobFromDisk, dueAt } from './public/recipe.js';
import { splitSampler, applyPatch, CKPT_KEYS, ckptPick, ckptWords, firstSettings } from './public/modelnotes.js';
import { notesFrom, creatorOf } from './civitai.mjs';
import { parseLesson, rich } from './public/learn.js';
import { explainError } from './public/errors.js';
import { editLoras, editSize, changedCells, likeness, fitParts, editIdeas, editAvoid, whose, layers, plainOf, groundOf } from './public/edit.js';
import { eyesOf, mouthOf, spotMask } from './public/avatar.js';
import { VIEWS, whoLooks, viewPrompt, lookTags, cropBox, trimEdges, W as VIEW_W, H as VIEW_H } from './public/onepic.js';
import * as FL from './public/arrange.js';
import { addRecent, mergeRecent, removeRecent, MAX as RECENT_MAX } from './public/recent.js';
import { speechWhy, findLoras, setLoraWeight, removeLora, tagWord, tagInsert, tagKey, promptTags, sureType, loraClash, promptStyle, styleClash } from './public/prompttools.js';
import * as GF from './public/galfilter.js';
import { cardHead, blockText, cardNegative, applyCard, applyNegative, splitParts, findPart, cardFromPresets, isQuality, cleanCard, cleanPreset, readLibrary, sheetCells, whoIn, looksIn } from './public/cards.js';
import { parseTagLine, indexTags, searchTags, tagQuery } from './tags.mjs';
import { parseUserBat, extraProblem, forgeArgs, cleanLog, pageOpen, closeDue, pageBook, isForge, forgePython, killList, withChildren, PAGE_TTL, SLEEP_TTL, CLOSE_AFTER, BUSY_WAIT } from './forge-proc.mjs';
import zlib from 'node:zlib';
import { EXTENSIONS, extInfo, presentAs, loadErrors, installState, installExtension, mend } from './extinstall.mjs';
import { autoScripts, argKind, autoArgs, slugOf, compat, worksWith } from './public/autoext.js';
import { pictureStats, brokenLook, shrink } from './public/corrupt.js';
import { makeCull } from './public/cull.js';
import { tagList, captionOf, promptAsTags, jaccard, similarTo, dhash, hamming, nearGroups, keeper, pickTagger } from './public/picmath.js';
import { setup as picsSetup, TAG_WAIT, looksOf } from './picindex.mjs';
import { versionPrompts } from './public/train.js';
import { setup as ollamaSetup, modelOk, cleanAnswer, slotsKept, ollamaPrompt, MODELS } from './ollama.mjs';
import { helperStyle, protect, restore } from './public/helper.js';
import { surprise, swapSurprise, OUTFITS, SCENES, LOOKS } from './public/surprise.js';
import { metaToInfotext, metaParts, picResources, fixLoraNames } from './public/civitai.js';
import { nsfwNum, slimPic, ttlCache, slimPage } from './civitai.mjs';
import { pace, learned, noteProgress } from './train.mjs';
import { helperDefault, VISION } from './ollama.mjs';
import crypto from 'node:crypto';
import { KINDS, filesOf, trainRes, isSmall, isKlein9, fluxWhy, kreaNames, presetOf, prepareFlux, blocksOf, renamed, prepare } from './trainfiles.mjs';
import { trainerProblem, trainConfig, trainConcepts, trainProgress, trainSteps, loraNameTaken, setup as trainSetup } from './train.mjs';
import { trainProgressText, trainGpuWhy, TRAIN_GB, KIND_NAMES, trainLeft, aboutTime, guessText, repeatsFor } from './public/train.js';
import { placeNote, TOURS } from './public/tour.js';

const t = { date: new Date(2026, 10, 29, 9, 5, 7), seed: 42, preset: 'Maple – Krea real', model: 'MyModel.safetensors' };
assert.equal(fillTokens('[date] [time] [seed]', t), '2026-11-29 09-05-07 42');
assert.equal(fillTokens('[preset]/[model] [nope]', t), 'Maple – Krea real/MyModel [nope]');
assert.equal(fillTokens('[preset]', { ...t, preset: 'a:b?' }), 'a_b_');

const taken = new Set(['D/x.png', 'D/x-1.png'].map(p => p.replace('/', process.platform === 'win32' ? '\\' : '/')));
const ex = p => taken.has(p);
assert.match(pickFilename('D', 'x', 'Number Suffix', ex), /x-2\.png$/);
assert.match(pickFilename('D', 'x', 'Override', ex), /x\.png$/);
{ // Override: a picture may replace an older one of its name, but never a copy its source, nor the source its copy (a joined clip has the first clip's seed)
  const old = { file: 'D:\\p\\1.png' }, copy = { file: 'D:\\p\\2.png', edited: ['x'] }, clip = { file: 'D:\\p\\3.mp4', kind: 'video' }, h = [old, copy, clip];
  assert.equal(mayReplace({ file: 'n' }, 'D:\\p\\1.png', h), true); assert.equal(mayReplace({ file: 'n' }, 'd:\\P\\2.png', h), false); assert.equal(mayReplace({ file: 'n' }, 'D:\\p\\9.png', h), true); assert.equal(mayReplace(copy, 'D:\\p\\2.png', h), false);
  for (const o of [{ fixed: 'face' }, { upscaled: 2 }, { cutout: true }, { edited: ['x'] }, { view: 'from the side' }, { vmode: 'join' }]) assert.equal(mayReplace({ file: 'n', ...o }, 'D:\\p\\3.mp4', h), false, JSON.stringify(o));
}
assert.match(pickFilename('D', 'y', 'Number Suffix', ex), /y\.png$/);
// a video's name must be free for its poster and exports too: x.mp4 is free, but x.poster.png / x-1 12fps.gif are taken
const vids = new Set(['D/x.poster.png', 'D/x-1 12fps.gif'].map(p => path.join(...p.split('/'))));
assert.match(pickFilename('D', 'x', 'Number Suffix', p => vids.has(p), '.mp4', ['.poster.png', ' 12fps.gif']), /[\\/]x-2\.mp4$/);
assert.match(pickFilename('D', 'x', 'Override', p => vids.has(p), '.mp4', ['.poster.png']), /[\\/]x\.mp4$/);
// the whole file name is made safe (the folder pattern may hold \, the name may not)
assert.equal(fileBase('a/b\\c:d*e?"f<g>h|i. . '), 'a_b_c_d_e__f_g_h_i');
assert.equal(fileBase('CON'), '_CON'); assert.equal(fileBase('nul.txt'), '_nul.txt'); assert.equal(fileBase('lpt1'), '_lpt1'); assert.equal(fileBase('Console'), 'Console');
assert.equal(fileBase(' ... '), 'image'); assert.equal(fileBase('Maple Art'), 'Maple Art');

// infotext -> prompt / negative / seed (multi-line prompts survive)
assert.deepEqual(parseInfotext('a cat\nsecond line\nNegative prompt: ugly\nSteps: 4, Sampler: Euler, Seed: 123, Size: 8x8'), { prompt: 'a cat\nsecond line', negative: 'ugly', seed: 123 });
assert.deepEqual(parseInfotext('just a prompt\nSteps: 4, Seed: -5'), { prompt: 'just a prompt', negative: '', seed: -5 });
assert.equal(parseInfotext('').seed, undefined);

// which images to keep: batch grid dropped, script grid kept, ControlNet/LayerDiffuse extras dropped
const it = n => ({ infotexts: Array(n).fill('x') });
assert.deepEqual(keepIndexes(1, it(1), false), [0]);
assert.deepEqual(keepIndexes(3, { ...it(3), index_of_first_image: 1 }, false), [1, 2]);          // batch of 2 + grid
assert.deepEqual(keepIndexes(1, { ...it(6), index_of_first_image: 1 }, true), [0]);              // X/Y/Z: grid only
assert.deepEqual(keepIndexes(5, { ...it(5), index_of_first_image: 1 }, true), [0, 1, 2, 3, 4]);   // prompt matrix
assert.deepEqual(keepIndexes(2, it(1), false), [0]);                                              // + detected map
assert.deepEqual(keepIndexes(5, { ...it(3), index_of_first_image: 1 }, false), [1, 2]);                // batch of 2 + grid + 2 ControlNet maps

// thumbnails: only image files inside the model folders
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-')), lora = path.join(tmp, 'Lora'), other = path.join(tmp, 'Other');
fs.mkdirSync(path.join(lora, 'sub'), { recursive: true }); fs.mkdirSync(other);
for (const f of ['Lora/a.png', 'Lora/sub/b.preview.jpg', 'Lora/c.safetensors', 'Other/x.png']) fs.writeFileSync(path.join(tmp, f), '');
assert.ok(insideModelDirs(path.join(lora, 'a.png'), [lora]));
assert.ok(insideModelDirs(path.join(lora, 'sub', 'b.preview.jpg'), [lora]));
assert.ok(!insideModelDirs(path.join(lora, 'c.safetensors'), [lora]));
assert.ok(!insideModelDirs(path.join(other, 'x.png'), [lora]));
assert.ok(!insideModelDirs(path.join(lora, '..', 'Other', 'x.png'), [lora]));
assert.ok(!insideModelDirs(path.join(lora, 'missing.png'), [lora]));
assert.ok(!insideModelDirs(path.join(tmp, 'Lora2', 'a.png'), [lora]));
// UNC / device paths (an <img> on another site pointing at \\attacker\share) are refused before any file call: no realpath,
// so Windows never connects to that host. Paths outside the model folders don't touch the disk either.
const calls = [], spy = p => { calls.push(p); return fs.realpathSync(p); };
for (const p of ['\\\\attacker\\s\\a.png', '//attacker/s/a.png', '\\\\?\\UNC\\attacker\\s\\a.png', '\\\\?\\C:\\x\\a.png', '\\\\.\\pipe\\a.png', '\\/attacker/s/a.png',
  'a.png', 'C:a.png', '\\x\\a.png', path.join(other, 'x.png'), path.join(lora, '..', '..', 'a.png'), lora + '\0.png', null, 42])
  assert.ok(!insideModelDirs(p, [lora], spy), String(p));
assert.deepEqual(calls, []);
assert.ok(insideModelDirs(path.join(lora, 'a.png'), [lora], spy) && calls.length > 0);
assert.ok(localPath('C:\\x\\a.png') && localPath('c:/x/a.png') && !localPath('\\\\h\\s') && !localPath('//h/s') && !localPath('\\\\?\\C:\\x') && !localPath('C:x') && !localPath(undefined));
fs.rmSync(tmp, { recursive: true });
// Use as preview: the preview Browse shows now, and the file to write (name.png when that is the one shown)
assert.deepEqual(previewPlan([], 'a'), { now: '', to: 'a.preview.png' });
assert.deepEqual(previewPlan(['a.safetensors', 'a.preview.jpg'], 'a'), { now: 'a.preview.jpg', to: 'a.preview.png' });
assert.deepEqual(previewPlan(['A.PNG', 'a.safetensors'], 'a'), { now: 'A.PNG', to: 'A.PNG' });
assert.deepEqual(previewPlan(['a.preview.png', 'a.jpg'], 'a'), { now: 'a.preview.png', to: 'a.preview.png' });
assert.deepEqual(previewPlan(['ab.png', 'a.b.png'], 'a'), { now: '', to: 'a.preview.png' });
{ // ...written only inside the model folders once links are resolved (a stub stands in for the disk: J is a junction to D:\Elsewhere)
  const L = 'C:\\F\\models\\Lora', real = p => { const r = path.win32.resolve(p); if (/^c:\\f\\models\\lora\\j(\\|$)/i.test(r)) return 'D:\\Elsewhere' + r.slice(L.length + 2); return r; };
  assert.ok(modelDirTarget(L + '\\sub\\a.preview.png', [L], real)); assert.ok(modelDirTarget(L + '\\a.preview.png', [L], real));
  assert.ok(!modelDirTarget(L + '\\..\\x.preview.png', [L], real)); assert.ok(!modelDirTarget(L + '\\J\\a.preview.png', [L], real));
  assert.ok(!modelDirTarget('\\\\host\\share\\Lora\\a.preview.png', ['\\\\host\\share\\Lora'], real)); assert.ok(!modelDirTarget(L + '\\a.png', [L], () => { throw new Error('gone'); }));
}

// Forge's options: Studio's own override must not stick. A folder inside Studio is put back to the known-good one; the
// known-good folders are learned at start (and never from a value inside Studio, nor from relative paths Forge resolves).
const fakeForge = opts => { const posts = []; return { posts, call: async (m, p, body) => m === 'GET' ? opts : posts.push(body) } };
let f1 = fakeForge({ outdir_videos: 'D:\\Pictures\\AI', outdir_samples: '' }), st = {};
assert.deepEqual((await guardForgeDirs(f1.call, st, true, 'C:\\Studio')).learned, true);
assert.deepEqual(st.forgeOutdirs, { outdir_samples: '', outdir_videos: 'D:\\Pictures\\AI' }); assert.deepEqual(f1.posts, []);
let f2 = fakeForge({ outdir_videos: 'c:\\studio\\unsaved\\forge-123', outdir_samples: 'C:\\Studio' });
await guardForgeDirs(f2.call, st, true, 'C:\\Studio');
assert.deepEqual(f2.posts, [{ outdir_samples: '', outdir_videos: 'D:\\Pictures\\AI' }]); assert.equal(st.forgeOutdirs.outdir_videos, 'D:\\Pictures\\AI');
let f3 = fakeForge({ outdir_videos: 'output\\videos', outdir_samples: '' });
await guardForgeDirs(f3.call, st, false, 'C:\\Studio'); assert.deepEqual(f3.posts, []);  // relative: Forge's own folder, left alone
assert.deepEqual(overridesFor('inpaint'), { return_mask: false, return_mask_composite: false }); // no mask instead of the picture
assert.deepEqual(overridesFor('img2img'), { return_mask: false, return_mask_composite: false });
assert.deepEqual(overridesFor('txt2img'), {}); assert.deepEqual(overridesFor('video', 'T'), { outdir_videos: 'T' });

// inpaint mask: square dilation (like PIL MaxFilter), and mask-brush + grown color strokes, alpha cut at 128
const grid = (w, rows) => Uint8Array.from(rows.join('').split(''), c => c === '#' ? 255 : 0);
const show = (a, w) => [...a].map(v => v ? '#' : '.').join('').match(new RegExp(`.{${w}}`, 'g'));
assert.deepEqual(show(dilate(grid(5, ['.....', '.....', '..#..', '.....', '.....']), 5, 5, 1), 5), ['.....', '.###.', '.###.', '.###.', '.....']);
assert.deepEqual(show(dilate(grid(4, ['#...', '....', '...#']), 4, 3, 1), 4), ['##..', '####', '..##']);  // edges clip
assert.deepEqual(show(dilate(grid(3, ['...', '.#.']), 3, 2, 5), 3), ['###', '###']);                      // r bigger than the image
const rgba = (w, rows) => { const a = grid(w, rows), out = new Uint8ClampedArray(a.length * 4); a.forEach((v, i) => out[i * 4 + 3] = v); return out; };
const none = rgba(5, ['.....', '.....', '.....']), half = rgba(5, ['.....', '.....', '.....']); half[3] = 128; // alpha 128: not painted
assert.deepEqual(buildMask(none, half, 5, 3, 1), { mask: new Uint8Array(15), any: false, sketched: false });
const r = buildMask(rgba(5, ['#....', '.....', '.....']), rgba(5, ['.....', '.....', '....#']), 5, 3, 1);
assert.deepEqual(show(r.mask, 5), ['#....', '...##', '...##']); assert.ok(r.any && r.sketched);
assert.equal(sketchGrow(832, 1216), 12);

// poses: tags or sentences by model type, the {a|b} slot, finding a pose slot, and putting a pose in the prompt
assert.equal(poseForm('anima'), 'tags'); assert.equal(poseForm('xl'), 'tags'); assert.equal(poseForm('krea'), 'text'); assert.equal(poseForm('zit'), 'text');
assert.equal(poseForm('', 'Krea2-photo.safetensors'), 'text');
assert.equal(poseSlot(['a, b', 'c|d', 'a, b', ' ']), '{a, b|c d}');                       // no duplicates, no stray | or {}
assert.equal(poseSlot(['only one']), 'only one');
assert.equal(new Set(BUILTIN_POSES.map(p => p.name)).size, BUILTIN_POSES.length);          // names are unique (the pose selections use them)
assert.ok(BUILTIN_POSES.length >= 180 && new Set(BUILTIN_POSES.map(p => p.name)).size === BUILTIN_POSES.length && BUILTIN_POSES.every(p => POSE_CATS.includes(p.cat) && p.tags && p.text && !/[{}|]/.test(p.tags + p.text)));
assert.equal(new Set(BUILTIN_POSES.map(p => p.name)).size, BUILTIN_POSES.length, 'pose names are unique');
assert.ok(BUILTIN_POSES.filter(p => p.cat === ADULT_CAT).length >= 10 && POSE_CATS.at(-1) === ADULT_CAT);
const pr = 'maple, silver hair, {peace sign, v|hand on own hip, smile|arms behind back}, park';
assert.deepEqual(findPoseSlot(pr), { start: pr.indexOf('{'), end: pr.indexOf('}') + 1, count: 3 });
assert.equal(findPoseSlot('a {red|blue|green} dress, {cat|dog}'), null);                   // colors are not poses
assert.equal(findPoseSlot('a {red|blue} dress, {cool thing|other}', ['other']).count, 2);  // matches a library pose
assert.equal(putPose(pr, 'waving', 0, findPoseSlot(pr)).value, 'maple, silver hair, waving, park');
assert.deepEqual(putPose('maple, smile', 'waving', 12), { value: 'maple, smile, waving', cursor: 20 });
assert.equal(putPose('maple, smile', 'waving', 5).value, 'maple, waving, smile');
assert.equal(putPose('', 'waving', 0).value, 'waving');
assert.equal(putPose('a photo.\n', 'she waves', 9).value, 'a photo.\nshe waves');
// PNG Info: infotext -> Studio's form, from real infotexts (Forge Neo with hires + ADetailer, and an A1111-style CivitAI one)
const NEO = '1girl, maple, silver hair, smile, park, <lora:ANIMA_Soft_Style_v4:0.6>\nNegative prompt: lowres, bad hands\nSteps: 8, Sampler: ER SDE, Schedule type: Beta, CFG scale: 4.0, Shift: 3.0, Seed: 12345, Size: 512x512, Model: AnimaBase_v1.0, Model hash: 0c7c68c719, Module 1: Anima VAE, Module 2: Anima Encoder, Denoising strength: 0.5, RNG: CPU, ADetailer model: face_yolov8n.pt, ADetailer confidence: 0.3, ADetailer dilate erode: 4, ADetailer mask blur: 4, ADetailer denoising strength: 0.4, ADetailer inpaint only masked: True, ADetailer inpaint padding: 32, ADetailer use separate steps: True, ADetailer steps: 6, ADetailer Version: Neo, Hires Module 1: Use same choices, Hires upscale: 1.25, Lora hashes: "ANIMA_Soft_Style_v4: 41e243458987", Beta schedule alpha: 0.6, Beta schedule beta: 0.6, Hires Shift: 3.0, Hires upscaler: Latent, Hires steps: 4, Hires CFG Scale: 4.0, Version: neo-2.33';
const CIV = 'score_9, abstractionism, 1girl <lora:Abstract Painting - Style [LoRA] - Pony V6 XL:0.8>\nNegative prompt: blurry, jpeg artifacts\nSteps: 35, Sampler: DPM++ 2M SDE, Schedule type: Karras, CFG scale: 5, Seed: 319863695, Size: 768x1152, Model hash: 67ab2fd8ec, Model: ponyDiffusionV6XL_v6, VAE hash: 27d98dcc64, VAE: sd_xl_0.9.vae.pt, Lora hashes: "Abstract Painting - Style [LoRA] - Pony V6 XL: ed4b441296ac", Version: f1.1.5-v1.10.1RC-latest-897-g7efd0947';
const ctx = { models: [{ title: 'AnimaBase_v1.0.safetensors [0c7c68c719]', model_name: 'AnimaBase_v1.0', hash: '0c7c68c719' },
  { title: 'WaiWalNutPlantMilkillustV10.safetensors', model_name: 'WaiWalNutPlantMilkillustV10', hash: null }],
  modules: [{ model_name: 'Anima VAE.safetensors' }, { model_name: 'Anima Encoder.safetensors' }], loras: [{ name: 'ANIMA_Soft_Style_v4' }],
  samplers: ['ER SDE', 'Euler', 'DPM++ 2M', 'DPM++ 2M SDE'], opts: { forge_checkpoint_anima: 'AnimaBase_v1.0.safetensors' }, archs: ['sd', 'xl', 'anima', 'krea'] };
const neo = infotextToForm(NEO, ctx);
assert.deepEqual(neo.form, { prompt: '1girl, maple, silver hair, smile, park, <lora:ANIMA_Soft_Style_v4:0.6>', negative: 'lowres, bad hands',
  steps: 8, sampler: 'ER SDE', scheduler: 'Beta', cfg: 4, shift: 3, seed: 12345, width: 512, height: 512, clipSkip: 1, subseed: -1, subseedStrength: 0,
  hr: true, hrMode: 'scale', hrScale: 1.25, hrResizeX: 0, hrResizeY: 0, hrUpscaler: 'Latent', hrSteps: 4, hrDenoise: 0.5, hrCfg: 4,
  hrSampler: 'Use same sampler', hrScheduler: 'Use same scheduler', hrPrompt: '', hrNegative: '',
  checkpoint: 'AnimaBase_v1.0.safetensors', modules: ['Anima VAE.safetensors', 'Anima Encoder.safetensors'], arch: 'anima',
  ad: true, ad1On: true, ad1Model: 'face_yolov8n.pt', ad1Prompt: '', ad1Neg: '', ad1Conf: 0.3, ad1Denoise: 0.4, ad1Blur: 4, ad1Pad: 32, ad1Steps: 6,
  ad1UseSteps: true, ad1UseCfg: false, ad2On: false });
assert.deepEqual(neo.notes, []);
assert.deepEqual(neo.loras, [{ name: 'ANIMA_Soft_Style_v4', weight: 0.6, installed: true }]);
const civ = infotextToForm(CIV, ctx); // checkpoint and VAE not installed: kept, said so; no hires, no ADetailer
assert.equal(civ.form.checkpoint, undefined); assert.equal(civ.form.modules, undefined); assert.equal(civ.form.arch, undefined);
assert.equal(civ.form.hr, false); assert.equal(civ.form.ad, false); assert.equal(civ.form.scheduler, 'Karras'); assert.equal(civ.form.negative, 'blurry, jpeg artifacts');
assert.match(civ.notes[0], /ponyDiffusionV6XL_v6.*isn't installed/);
assert.deepEqual(civ.loras, [{ name: 'Abstract Painting - Style [LoRA] - Pony V6 XL', weight: 0.8, installed: false }]);
assert.deepEqual(infotextToForm('Steps: 4, Sampler: DPM++ 2M Karras, Seed: 1, Size: 64x64', ctx).form.sampler, 'DPM++ 2M');              // old A1111 sampler names
assert.equal(infotextToForm('a\nSteps: 4, Seed: 1, Size: 8x8, Hires resize: 1024x1536, Hires upscaler: Latent, Model: WaiWalNutPlantMilkillustV10, Clip skip: 2', ctx).form.hrResizeY, 1536);
assert.equal(infotextToForm('a\nSteps: 4, Seed: 1, Size: 8x8, Model: WaiWalNutPlantMilkillustV10, Clip skip: 2', ctx).form.arch, 'xl');      // type guessed from the name
assert.equal(infotextToForm('a\nSteps: 4, Seed: 1, Size: 8x8, Denoising strength: 0.3', ctx).form.i2iDenoise, 0.3);                         // no hires: image to image
assert.ok(infotextToForm('', ctx).empty);
assert.deepEqual(parseInfo('just a prompt'), { prompt: 'just a prompt', negative: '', params: {} });
assert.deepEqual(splitParams('A: 1, B: "x, \\"y\\"", C: z'), { A: '1', B: 'x, "y"', C: 'z' });
// the PNG text chunk, read without Forge (tEXt and compressed iTXt)
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); return b; };
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('tEXt', Buffer.from('parameters\0a cat\nSteps: 4', 'latin1')),
  chunk('iTXt', Buffer.concat([Buffer.from('note\0\x01\0\0\0', 'latin1'), zlib.deflateSync(Buffer.from('ünï'))])), chunk('IEND', Buffer.alloc(0))]);
assert.deepEqual(await pngChunks(png), { parameters: 'a cat\nSteps: 4', note: 'ünï' });
assert.deepEqual(await pngChunks(Buffer.from('not a png')), {});

// CivitAI downloads: allowed hosts, safe names inside the folder, Forge's "sd version"
{ // Installed marks: a hash is proof; a name only with a matching size ("Checkpoint.safetensors" is on CivitAI thousands of times)
  const have = { names: new Map([['checkpoint.safetensors', 4182219654], ['mika.safetensors', 0]]), shas: new Set(['ABC']) };
  assert.ok(onDisk(have, { name: 'Checkpoint.safetensors', sizeKB: 4084199.9 }, 'Checkpoint')); // same size (within 1%)
  assert.ok(!onDisk(have, { name: 'Checkpoint.safetensors', sizeKB: 6938000 }, 'Checkpoint')); // same name, another file
  assert.ok(onDisk(have, { name: 'Checkpoint.safetensors', sizeKB: 6938000, sha256: 'abc' }, 'Checkpoint')); // the hash wins
  assert.ok(onDisk(have, { name: 'Mika.safetensors', sizeKB: 123 }, 'LORA') && !onDisk(have, { name: 'Nope.safetensors', sizeKB: 1 }, 'LORA')); // size unknown on disk: name is enough
}
{ // License flags: array (live API) and "{a,b}" string (docs) read the same; the filters pick on them
  const a = license({ allowCommercialUse: ['Image', 'RentCivit'], allowNoCredit: false, allowDerivatives: true, allowDifferentLicense: false }), b = license({ allowCommercialUse: '{Image,RentCivit}', allowDerivatives: true });
  assert.deepEqual(a, { credit: true, merge: true, sameLicense: true, images: true, sell: true }); assert.deepEqual(b, a);
  const none = license({ allowCommercialUse: [], allowNoCredit: true, allowDerivatives: false, allowDifferentLicense: true });
  assert.deepEqual(none, { credit: false, merge: false, sameLicense: false, images: false, sell: false });
  assert.ok(LICENSE_FILTERS.images(a) && LICENSE_FILTERS.sell(a) && LICENSE_FILTERS.merge(a) && !LICENSE_FILTERS.nocredit(a) && LICENSE_FILTERS.nocredit(none) && !LICENSE_FILTERS.images(none));
}
assert.ok(allowedUrl('https://civitai.com/api/download/models/1') && allowedUrl('https://b2.civitai.com/file/x') && allowedUrl('https://civitai-delivery-worker-prod.5ac0637cfd0766c97916cefa3764fbdf.r2.cloudflarestorage.com/x'));
for (const u of ['http://civitai.com/x', 'https://civitai.com.evil.io/x', 'https://evilcivitai.com/x', 'https://user@civitai.com/x', 'https://x.r2.cloudflarestorage.com/a', 'https://civitai.com:8080/x', 'file:///c:/x'])
  assert.ok(!allowedUrl(u), u);
assert.equal(safeName('Abstract Painting - Style [LoRA] - Pony V6 XL.safetensors'), 'Abstract Painting - Style [LoRA] - Pony V6 XL.safetensors');
assert.equal(safeName('..\\..\\Windows\\evil.safetensors'), 'evil.safetensors');
assert.equal(safeName('a:b*c?.safetensors'), 'a_b_c_.safetensors');
assert.equal(safeName('CON.safetensors'), '_CON.safetensors');
assert.equal(safeName('readme.txt'), null); assert.equal(safeName('hair.txt', 'Wildcards'), 'hair.txt'); assert.equal(safeName('pack.zip', 'Wildcards'), 'pack.zip'); assert.equal(safeName('x.exe', 'Wildcards'), null); assert.equal(safeName('model.safetensors.part'), null); assert.equal(safeName('.safetensors'), null);
assert.ok(inside('C:\\F\\models\\Lora', 'C:\\F\\models\\Lora\\x.safetensors') && !inside('C:\\F\\models\\Lora', 'C:\\F\\models\\Lora\\..\\VAE\\x') && !inside('C:\\F\\models\\Lora', 'C:\\F\\models\\Lora'));
assert.deepEqual(['Illustrious', 'Pony', 'SDXL 1.0', 'Anima', 'Krea 2', 'Flux.2 Klein 9B', 'Flux.1 D', 'Wan Video 14B t2v', 'SD 1.5', 'Qwen 2.1', 'Hunyuan 1'].map(sdVersion),
  ['xl', 'xl', 'xl', 'anima', 'krea', 'klein', 'flux', 'wan', 'sd', 'qwen21', 'Unknown']);
assert.ok(!isMature({ nsfwLevel: 2 }) && isMature({ nsfwLevel: 4 }));
// Video: Forge's big answer split without one giant string, frame counts (4k+1), sizes (multiples of 16), Wan files, ffmpeg args
const b64 = s => Buffer.from(s).toString('base64');
const answer = Buffer.from(`{"images":["${b64('frame0')}", "${b64('frame1')}"],"parameters":{"prompt":"a \\"images\\" b"},"info":"{\\"seed\\": 7}"}`);
const sp = splitImages(answer);
assert.deepEqual(sp.images.map(String), ['frame0', 'frame1']); assert.equal(sp.parameters.prompt, 'a "images" b'); assert.equal(JSON.parse(sp.info).seed, 7);
assert.deepEqual(splitImages(Buffer.from('{"images":[],"info":"x"}')).images, []);
assert.equal(splitImages(Buffer.from('{"images":null,"info":"x"}')).images, null);
assert.equal(splitImages(Buffer.from('{"detail":"nope"}')).detail, 'nope');
assert.match(pickFilename('D', 'clip', 'Number Suffix', () => false, '.mp4'), /clip\.mp4$/);
assert.deepEqual([1, 5, 6, 7, 80, 81, 82, 83, 84].map(snapFrames), [5, 5, 5, 9, 81, 81, 81, 85, 85]);
assert.equal(framesFor(5), 81); assert.equal(framesFor(1), 17); assert.equal(framesFor(0.1), 5); assert.equal(secsOf(81), 5);
for (let n = 5; n <= 161; n += 4) assert.equal(snapFrames(n), n);
assert.deepEqual(videoSize('480p', 'auto', 832 / 1216), [528, 768]);   // portrait picture: same area as 832 × 480
assert.deepEqual(videoSize('480p', 'auto', 16 / 9), [848, 480]);
assert.deepEqual(videoSize('720p', 'auto', 1), [960, 960]);
assert.deepEqual(videoSize('480p', 'landscape'), [832, 480]); assert.deepEqual(videoSize('720p', 'portrait', 2), [720, 1280]);
assert.deepEqual(videoSize('480p', 'auto', 0), [832, 480]);              // Text → video: no picture to follow
for (const a of [0.3, 0.56, 0.75, 1.33, 2.4, 9]) for (const r of ['480p', '720p']) assert.ok(videoSize(r, 'auto', a).every(v => v % 16 === 0 && v >= 16));
const CK = ['wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors', 'wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors', 'wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors', 'Anima.safetensors'];
const LO = ['wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise', 'wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise', 'wan2.2_t2v_lightx2v_4steps_lora_v1.1_high_noise'];
assert.deepEqual(wanModels('i2v', CK, LO), { high: CK[0], low: CK[1], lora: LO[0] });
assert.deepEqual(wanModels('t2v', CK, LO), { high: CK[2], low: '', lora: LO[2] });                   // low noise still downloading
assert.equal(withLora('she waves', LO[0]), `<lora:${LO[0]}:1>, she waves`);
assert.equal(withLora(`<lora:${LO[0]}:0.8> she waves`, LO[0]), `<lora:${LO[0]}:0.8> she waves`);        // already there
assert.equal(withLora('she waves', ''), 'she waves');
// Video leaves image LoRAs out (the prompt box keeps them); Wan LoRAs stay
const wanish = n => /wan|lightx2v/i.test(n);
assert.deepEqual(splitLoras('<lora:Maple Anima Lora:0.8>, maple waves, <lora:wan_motion:1>', wanish), { prompt: 'maple waves, <lora:wan_motion:1>', dropped: ['Maple Anima Lora'] });
assert.deepEqual(splitLoras('maple, <lora:a:1>, smiles <lora:a:0.5>', wanish), { prompt: 'maple, smiles', dropped: ['a'] });
assert.deepEqual(splitLoras('she waves', wanish), { prompt: 'she waves', dropped: [] });
// seed: an empty box (readForm gives '') or a bad value is Random; a number counts up per picture
assert.equal(seedFor('', 3), -1); assert.equal(seedFor(NaN, 1), -1); assert.equal(seedFor(undefined), -1); assert.equal(seedFor(-1, 2), -1);
assert.equal(seedFor(10, 2), 12); assert.equal(seedFor(0, 0), 0);
const va = videoArgs({ out: 'C:\o\a b.mp4', info: 'x "y"\nSteps: 4' });
assert.deepEqual(va.slice(va.indexOf('-f'), va.indexOf('-i') + 2), ['-f', 'image2pipe', '-framerate', '16', '-c:v', 'png', '-i', '-']);
assert.ok(va.join(' ').includes('-c:v libx264') && va.join(' ').includes('-pix_fmt yuv420p') && va.at(-1) === 'C:\o\a b.mp4' && va.includes('description=x "y"\nSteps: 4'));
const gif = exportArgs({ kind: 'gif', src: 's.mp4', out: 'o.gif', w: 512, h: 512, fps: 12 });
assert.equal(gif[gif.indexOf('-filter_complex') + 1], 'fps=12,scale=512:512:force_original_aspect_ratio=increase:flags=lanczos,crop=512:512:(iw-ow)/2:0,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle');
assert.deepEqual(gif.slice(gif.indexOf('-i'), gif.indexOf('-i') + 2), ['-i', 's.mp4']); assert.equal(gif.at(-1), 'o.gif');
const webp = exportArgs({ kind: 'webp', src: 's.mp4', out: 'o.webp', fps: 16 });
assert.equal(webp[webp.indexOf('-vf') + 1], 'fps=16'); assert.ok(webp.includes('libwebp_anim'));
const mp4 = exportArgs({ kind: 'mp4', src: 's.mp4', out: 'o.mp4', w: 851, h: 315, fps: 8, at: 'middle' });
assert.equal(mp4[mp4.indexOf('-vf') + 1], 'fps=8,scale=850:314:force_original_aspect_ratio=increase:flags=lanczos,crop=850:314:(iw-ow)/2:(ih-oh)/2');   // even sides for H.264
assert.throws(() => exportArgs({ kind: 'avi', src: 's', out: 'o' }));
assert.ok(mp4.join(' ').includes('-map 0:v:0 -map 0:a? -c:a copy') && !mp4.includes('-an') && gif.includes('-an') && webp.includes('-an'), 'an MP4 keeps the sound');
assert.ok(exportArgs({ kind: 'mp4', src: 's', out: 'o', fps: 30, loop: 'pingpong', own: true }).includes('-an'), 'no sound backward');
const own30 = exportArgs({ kind: 'mp4', src: 's', out: 'o', w: 512, h: 512, fps: 30, own: true }); assert.ok(own30[own30.indexOf('-vf') + 1].startsWith('fps=30,scale='), 'its own rate: nothing drawn in between');

// Model types from safetensors headers: synthetic headers for each of Forge's signatures, then the real model folders
const hdr = (keys, meta) => ({ ...(meta && { __metadata__: meta }), ...Object.fromEntries(Object.entries(keys).map(([k, shape]) => [k, { dtype: 'BF16', shape, data_offsets: [0, 0] }])) });
const ck = (keys, meta, name = 'x.safetensors') => classify({ kind: 'ckpt', name, header: hdr(keys, meta) });
const MD = 'model.diffusion_model.';
assert.deepEqual(ck({ [MD + 'input_blocks.0.0.weight']: [320, 4, 3, 3], [MD + 'input_blocks.1.1.transformer_blocks.0.attn2.to_k.weight']: [320, 768] }), { arch: 'sd', sub: '', how: 'keys' });
assert.equal(ck({ [MD + 'input_blocks.0.0.weight']: [320, 4, 3, 3], [MD + 'label_emb.0.0.weight']: [1280, 2816] }).arch, 'xl');
assert.deepEqual(ck({ 'conditioner.embedders.1.model.ln_final.weight': [1280] }, null, 'ponyDiffusionV6XL.safetensors'), { arch: 'xl', sub: 'Pony', how: 'keys' });
assert.equal(ck({ [MD + 'double_blocks.0.img_attn.norm.key_norm.scale']: [128], [MD + 'img_in.weight']: [3072, 64] }).arch, 'flux');
assert.equal(ck({ 'double_blocks.0.img_attn.norm.key_norm.scale': [128], 'img_in.weight': [3072, 128], 'double_stream_modulation_img.lin.weight': [1, 1] }).arch, 'klein');
assert.deepEqual(ck({ 'head.modulation': [1, 2, 5120], 'patch_embedding.weight': [5120, 36, 1, 2, 2] }), { arch: 'wan', sub: 'I2V', how: 'keys' });
assert.equal(ck({ 'head.modulation': [1, 2, 5120], 'patch_embedding.weight': [5120, 16, 1, 2, 2] }).sub, 'T2V');
assert.equal(ck({ 'net.blocks.0.mlp.layer1.weight': [8192, 2048], 'net.llm_adapter.blocks.0.cross_attn.q_proj.weight': [1024, 1024] }).arch, 'anima');
assert.equal(ck({ [MD + 'txtfusion.projector.weight']: [1, 12], [MD + 'first.weight']: [6144, 64] }).arch, 'krea');
assert.equal(ck({ 'cap_embedder.1.weight': [3840, 2560], 'noise_refiner.0.attention.k_norm.weight': [128] }).arch, 'zit');
assert.equal(ck({ 'cap_embedder.1.weight': [2304, 2304] }).arch, 'lumina');
assert.equal(ck({ 'txt_norm.weight': [3584], 'img_in.weight': [3072, 64] }).arch, 'qwen');
assert.equal(ck({ 'txt_in.text_norm.weight': [1], 'modulation.1.weight': [1] }).arch, 'qwen21');
assert.equal(ck({ 'shared_block_modulation.weight': [1], 'layers.0.proj.ffn_up_gate.weight': [1] }).arch, 'moss');
assert.equal(ck({ 'lq_proj.latent_proj.0.weight': [1, 16] }).arch, 'pid');
assert.deepEqual(classify({ kind: 'ckpt', name: 'mystery.safetensors', header: hdr({ 'foo.bar': [1] }) }), { arch: '', sub: '', how: '' }); // Needs sorting
assert.deepEqual(classify({ kind: 'ckpt', name: 'flux1-dev-Q4_K_S.gguf', header: null }), { arch: 'flux', sub: '', how: 'name' });     // .gguf: by name
const lo = (keys, meta, name = 'x.safetensors', sidecar) => classify({ kind: 'lora', name, header: hdr(keys, meta), sidecar });
assert.deepEqual(lo({ 'lora_unet_input_blocks_4_1_transformer_blocks_0_attn2_to_k.lora_down.weight': [16, 2048] }, { ss_sd_model_name: 'Illustrious-XL-v0.1.safetensors' }), { arch: 'xl', sub: 'Illustrious', how: 'keys' });
assert.equal(lo({ 'lora_unet_input_blocks_1_1_transformer_blocks_0_attn2_to_k.lora_down.weight': [8, 768] }).arch, 'sd');
assert.equal(lo({ 'lora_unet_down_blocks_3_resnets_0_conv1.lora_down.weight': [4, 1280, 3, 3] }).arch, 'sd');
assert.equal(lo({ 'lora_unet_blocks_0_cross_attn_k_proj.alpha': [] }, { 'modelspec.architecture': 'stable-diffusion-v1/lora', ss_base_model_version: 'anima' }).arch, 'anima'); // wrong modelspec
assert.equal(lo({ 'diffusion_model.blocks.0.cross_attn.k.lora_A.weight': [64, 5120] }, null, 'wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors').sub, 'I2V');
assert.equal(lo({ 'diffusion_model.layers.0.attention.to_q.lora_A.weight': [32, 3840] }, null, 'detail.safetensors', { 'sd version': 'SDXL' }).arch, 'zit'); // sidecar says SDXL, the tensors don't
assert.equal(lo({ 'lora_unet_double_blocks_0_img_attn_qkv.lora_down.weight': [16, 3072] }).arch, 'flux');
assert.deepEqual(lo({ 'lora_unet_double_blocks_0_img_attn_qkv.lora_down.weight': [16, 3072] }).cands, ['flux', 'klein']); // the tensors leave it open
assert.ok(!('cands' in lo({ 'lora_unet_blocks_0_cross_attn_k_proj.alpha': [] })));
assert.equal(lo({ 'lora_unet_down_blocks_1_attentions_0_proj_in.lora_down.weight': [8, 640] }, null, 'x.safetensors', { 'sd version': 'SD1' }).arch, 'sd');   // layout unclear: the sidecar decides
assert.equal(lo({ 'weird.alpha': [] }, null, 'Krea2 skin.safetensors').arch, 'krea');                                                                  // only the name is left
assert.equal(lo({ 'weird.alpha': [] }, { ss_base_model_version: 'sdxl_base_v1-0', ss_sd_model_name: 'noobaiXLNAIXL_epsilonPred11Version.safetensors' }).sub, 'NoobAI');
const vae = (c, name) => classify({ kind: 'vae', name, header: hdr(c) }).arch;
assert.equal(vae({ 'decoder.conv_in.weight': [512, 4, 3, 3] }, 'Illustrious VAE.safetensors'), 'xl');
assert.equal(vae({ 'decoder.conv_in.weight': [512, 16, 3, 3] }, 'ae.safetensors'), 'flux');
assert.equal(vae({ 'decoder.conv1.weight': [384, 16, 3, 3, 3] }, 'wan_2.1_vae.safetensors'), 'wan');
assert.equal(vae({ 'decoder.conv1.weight': [384, 16, 3, 3, 3] }, 'qwenImageVAESharpKrea2.safetensors'), 'krea');
assert.equal(vae({ 'decoder.conv1.weight': [384, 16, 3, 3, 3] }, 'Anima VAE.safetensors'), 'anima');
const te = (c, name = 'te.safetensors') => classify({ kind: 'te', name, header: hdr(c) }).arch;
assert.equal(te({ 'shared.weight': [256384, 4096] }), 'wan'); assert.equal(te({ 'shared.weight': [32128, 4096] }), 'flux');
assert.equal(te({ 'model.embed_tokens.weight': [151936, 1024] }), 'anima'); assert.equal(te({ 'model.language_model.embed_tokens.weight': [151936, 2560] }), 'krea');
assert.equal(archFromText('Wan Video 2.2 I2V-A14B'), 'wan'); assert.equal(archFromText('ZImageTurbo'), 'zit'); assert.equal(archFromText('SD 1.5'), 'sd'); assert.equal(archFromText('Waifu'), '');
// a real file's header is read without reading the weights: 8 bytes of length, then the JSON
const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-')), sf = path.join(tmp2, 'a.safetensors'), json = Buffer.from(JSON.stringify(hdr({ 'head.modulation': [1, 2, 5120] })));
const len = Buffer.alloc(8); len.writeBigUInt64LE(BigInt(json.length)); fs.writeFileSync(sf, Buffer.concat([len, json, Buffer.alloc(64)]));
assert.ok(readHeader(sf)['head.modulation']);
const bad = Buffer.alloc(8); bad.writeBigUInt64LE(200n * 1024n * 1024n); fs.writeFileSync(path.join(tmp2, 'b.safetensors'), bad); // claims a 200 MB header: refused
assert.equal(readHeader(path.join(tmp2, 'b.safetensors')), null); assert.equal(readHeader(path.join(tmp2, 'missing.safetensors')), null);
fs.rmSync(tmp2, { recursive: true });
// Undo: one step per change, nothing for a change that changes nothing, redo cleared by a new change, capped
const hi = makeHistory(3);
hi.reset('a'); assert.equal(hi.undoLabel, ''); assert.equal(hi.undo(), null);
assert.ok(hi.push('b', 'Edited the prompt')); assert.ok(!hi.push('b', 'same again'));
hi.push('c', 'Applied preset “Maple – Krea real”'); assert.equal(hi.undoLabel, 'Applied preset “Maple – Krea real”');
assert.equal(hi.undo(), 'b'); assert.equal(hi.redoLabel, 'Applied preset “Maple – Krea real”'); assert.equal(hi.undo(), 'a'); assert.equal(hi.undo(), null);
assert.equal(hi.redo(), 'b'); hi.push('d', 'x'); assert.equal(hi.redo(), null); assert.equal(hi.current, 'd');
hi.push('e', 'y'); hi.push('f', 'z'); assert.equal(hi.size, 4); // 3 steps back at most
assert.equal(hi.undo(), 'e'); assert.equal(hi.undo(), 'd'); assert.equal(hi.undo(), 'b'); assert.equal(hi.undo(), null);
hi.replace('B'); assert.equal(hi.current, 'B'); assert.equal(hi.redo(), 'd');

// Errors in plain words: Forge's memory error, a dead Forge (the page then shows it as off), Forge's unknown text, Studio's own words
const oom = explainError(new Error('Forge 500: {"error":"OutOfMemoryError","detail":"","body":"","errors":"CUDA out of memory. Tried to allocate 2.00 GiB"}'));
assert.equal(oom.title, 'Your graphics card ran out of memory'); assert.ok(oom.advice.length > 1 && !oom.offline); assert.match(oom.raw, /Tried to allocate/);
const dead = explainError(new Error("Can't reach Forge at http://127.0.0.1:7860 (is it running with --api?) connect ECONNREFUSED 127.0.0.1:7860"));
assert.equal(dead.title, 'Forge isn’t answering'); assert.equal(dead.offline, true);
assert.equal(explainError(Object.assign(new Error('502 Bad Gateway'), { status: 502 })).offline, true);
const odd = explainError(new Error('Forge 500: {"error":"RuntimeError","detail":"","body":"","errors":"The size of tensor a (77) must match the size of tensor b (154)"}'));
assert.equal(odd.title, 'Forge reported a problem'); assert.deepEqual(odd.advice, ['The size of tensor a (77) must match the size of tensor b (154)']);
assert.equal(explainError(new Error('Forge 500: {"error":"TypeError","errors":"\'NoneType\' object is not callable"}')).title, 'Forge got stuck switching models');
assert.equal(explainError(new Error('Forge 500: {"error":"AssertionError","message":"You do not have Qwen3 state dict!"}')).title, 'This model needs its text encoder');
assert.equal(explainError(new Error('Forge 500: {"error":"AssertionError","message":"You do not have VAE state dict!"}')).title, 'This model needs a VAE');
assert.equal(explainError(new Error('Forge 500: {"error":"AssertionError","message":"You do not have model state dict!"}')).title, 'Forge could not read this checkpoint');
assert.ok(explainError(new Error('Forge 500: {"error":"AttributeError","errors":"\'NoneType\' object has no attribute \'model\'"}')).restart);
const cut = explainError(new Error('Forge 500: {"error":"RuntimeError","errors":"Something odd \\"here\\" and the rest was cut off at 2000 charac'));
assert.equal(cut.advice[0], 'Something odd "here" and the rest was cut off at 2000 charac'); // JSON cut in the middle: still readable
assert.equal(explainError(new Error('Forge 500: {"error":"ValueError","errors":"Could not find checkpoint with name \\"nope.safetensors\\""}')).title, 'Forge can’t find that model');
assert.equal(explainError(new Error('Forge 500: {"error":"KeyError","detail":"","body":"","errors":"\'anima_do_reference\'"}')).title, 'Your Forge is too old for this');
assert.equal(explainError(new Error('Forge 500: {"errors":"Could not find upscaler named \\"x\\""}')).title, 'Forge doesn’t know that upscaler');
assert.equal(explainError(Object.assign(new Error('RuntimeError'), { status: 500, body: { error: 'RuntimeError', errors: 'controlnet model not found' } })).title, 'ControlNet has no model that fits');
const own = explainError(new Error('Paint over the part to redo first (mask brush or color brush)'));
assert.equal(own.title, 'Paint over the part to redo first (mask brush or color brush)'); assert.deepEqual(own.advice, []);
assert.equal(explainError('TypeError: Failed to fetch').title, 'No connection to Studio'); assert.equal(explainError('TypeError: Failed to fetch').studio, true); // offline: a running job waits for Studio
// Incognito: what reaches studio-data.json. Incognito pictures never; while on, the settings from switch-on; presets as they are now.
const live = { settings: { autoSave: false, startup: 'blank' }, presets: [{ name: 'new' }], history: [{ file: 'a', incog: true }, { file: 'b' }] };
const disk = forDisk(live, { settings: { autoSave: true, startup: 'continue' } });
assert.deepEqual(disk.history, [{ file: 'b' }]); assert.deepEqual(disk.settings, { autoSave: true, startup: 'continue' }); assert.deepEqual(disk.presets, [{ name: 'new' }]);
assert.deepEqual(forDisk(live, null).settings, live.settings); assert.equal(live.history.length, 2); // off: settings as they are; the live data is untouched
// Recent prompts: newest first, the same prompt + negative moves up, slots kept as typed, at most 20; the two lists only merge for showing
let rl = []; for (const [p, at] of [['a {x|y}', 1], ['b', 2], ['c', 3]]) rl = addRecent(rl, { prompt: p, negative: '', at });
assert.deepEqual(rl.map(r => r.prompt), ['c', 'b', 'a {x|y}']);
rl = addRecent(rl, { prompt: 'a {x|y}', negative: '', at: 4 }); assert.deepEqual(rl.map(r => r.prompt), ['a {x|y}', 'c', 'b']);
assert.equal(addRecent(rl, { prompt: 'b', negative: 'n', at: 5 }).length, 4); // another negative: another entry
for (let i = 0; i < 30; i++) rl = addRecent(rl, { prompt: 'p' + i, negative: '', at: 10 + i }); assert.equal(rl.length, RECENT_MAX);
const mem = [{ prompt: 'secret', negative: '', at: 100, priv: true }, { prompt: 'p29', negative: '', at: 99, priv: true }];
assert.deepEqual(removeRecent([{ prompt: 'a', negative: 'n', at: 1 }, { prompt: 'a', at: 2 }, { prompt: 'b', at: 3 }], { prompt: 'a', negative: 'n' }).map(r => r.at), [2, 3], 'only that prompt and negative go');
const shownR = mergeRecent(rl, mem); assert.deepEqual(shownR.slice(0, 3).map(r => [r.prompt, !!r.priv]), [['secret', true], ['p29', true], ['p28', false]]);
assert.equal(shownR.length, RECENT_MAX); assert.ok(!rl.some(r => r.priv)); // merging never changes the stored list
// Background pictures: the type from the first bytes only; the options cleaned, the file name always the server's
const by = (...a) => Buffer.from([...a, ...Array(12).fill(0)]);
assert.equal(imageType(by(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)), 'png'); assert.equal(imageType(by(0xff, 0xd8, 0xff, 0xe0)), 'jpg');
assert.equal(imageType(Buffer.from('GIF89a......')), 'gif'); assert.equal(imageType(Buffer.from('RIFFxxxxWEBPVP8 ')), 'webp');
assert.equal(imageType(Buffer.from('not a picture, just text.png')), null); assert.equal(imageType(Buffer.from('RIFFxxxxWAVE')), null); assert.equal(imageType(Buffer.alloc(0)), null);
const cb = cleanBackground({ kind: 'image', file: '../studio-data.json', color: 'red; x: url(y)', c1: '#AABBCC', angle: 999, blur: -5, dim: 3, glass: 'yes', fit: 'stretch' }, 'bg-1.png');
assert.deepEqual(cb, { kind: 'image', color: '#f4d9e6', c1: '#aabbcc', c2: '#cfe3ff', angle: 360, fit: 'cover', blur: 0, dim: 0.9, glass: false, file: 'bg-1.png' });
assert.equal(cleanBackground({ kind: 'image', file: 'bg-1.png' }).kind, 'default'); // no picture on the server: no picture
assert.equal(cleanBackground({ kind: 'script' }).kind, 'default'); assert.equal(cleanBackground(null).dim, 0.35); assert.equal(cleanBackground({ kind: 'gradient', glass: true }).glass, true);
// A draft's form as the page sends it: plain values only, never the prompt, negative or seed, never too big
for (const bad of ['x', ['hr'], null, 5]) assert.equal(cleanDraft(bad), null);
assert.deepEqual(cleanDraft(JSON.parse('{"hr":true,"hrScale":2,"sampler":"Euler a","modules":["ae.safetensors"],"prompt":"no","negative":"no","seed":5,"big":{"a":1},"__proto__":{"x":1},"long":"' + 'x'.repeat(5001) + '","nan":null,"list":[1],"bad key":1}')),
  { hr: true, hrScale: 2, sampler: 'Euler a', modules: ['ae.safetensors'] });
assert.equal(cleanDraft(Object.fromEntries([...Array(8)].map((_, i) => ['k' + i, 'x'.repeat(4000)]))), null); // 32 KB
// LoRA chips: only the weight of the one tag changes; extra :parts, slots and the text around stay as typed
const lp = 'a {red|blue} hat, <lora:one:0.5>, <lora:Some Name:0.7>, <lora:x:0.8:0.6>, <lora:bare>, cat';
assert.deepEqual(findLoras(lp).map(t => [t.name, t.weight, t.rest]), [['one', '0.5', ''], ['Some Name', '0.7', ''], ['x', '0.8', ':0.6'], ['bare', undefined, '']]);
assert.equal(setLoraWeight(lp, 1, 1.1), 'a {red|blue} hat, <lora:one:0.5>, <lora:Some Name:1.1>, <lora:x:0.8:0.6>, <lora:bare>, cat');
assert.equal(setLoraWeight(lp, 2, '1.25'), lp.replace('<lora:x:0.8:0.6>', '<lora:x:1.25:0.6>'));
assert.equal(setLoraWeight(lp, 3, 0.9), lp.replace('<lora:bare>', '<lora:bare:0.9>'));
assert.equal(setLoraWeight(lp, 9, 1), lp); // no such tag: unchanged
assert.equal(removeLora('<lora:Some Name:0.7>, cat', 0), 'cat');
assert.equal(removeLora('cat, <lora:a:1>', 0), 'cat, ');
assert.equal(removeLora('x {<lora:a:1>|<lora:b:0.8>} y', 0), 'x {|<lora:b:0.8>} y'); // the slot stays a slot
assert.equal(setLoraWeight('x {<lora:a:1>|<lora:b:0.8>} y', 1, 0.5), 'x {<lora:a:1>|<lora:b:0.5>} y');
assert.equal(removeLora('__colors__, (smile:1.2), <lora:a:1>,\n<lora:b>', 1), '__colors__, (smile:1.2), <lora:a:1>,\n');
// Does it fit the model: only a type read from the tensors (not left open) or the user's own tag counts
const K = (arch, more) => ({ arch, how: 'keys', ...more });
assert.equal(sureType(K('xl')), 'xl'); assert.equal(sureType({ arch: 'flux', how: 'name' }), ''); assert.equal(sureType({ arch: 'flux', how: 'name' }, 'flux'), 'flux');
assert.equal(sureType({ arch: 'flux', how: 'name' }, 'xl'), ''); assert.equal(sureType(K('anima', { tag: 'anima' })), 'anima'); assert.equal(sureType({ arch: '', how: 'keys', tag: 'skip' }), '');
assert.equal(sureType(undefined), ''); assert.equal(sureType(K('flux', { cands: ['flux', 'klein'] })), ''); assert.equal(sureType({ arch: 'xl', how: 'sidecar' }, 'xl'), 'xl');
assert.deepEqual(loraClash(K('anima'), 'xl'), ['anima']); assert.equal(loraClash(K('xl'), 'xl'), null); assert.equal(loraClash({ arch: 'anima', how: 'name' }, 'xl'), null);
assert.equal(loraClash({ arch: 'xl', how: 'sidecar' }, 'flux'), null); assert.equal(loraClash(K('anima'), ''), null); assert.equal(loraClash(undefined, 'xl'), null);
assert.deepEqual(loraClash(K('flux', { cands: ['flux', 'klein'] }), 'xl'), ['flux', 'klein']); assert.equal(loraClash(K('flux', { cands: ['flux', 'klein'] }), 'klein'), null);
assert.deepEqual(loraClash({ arch: 'flux', how: 'name', cands: ['flux', 'klein'] }, 'anima'), ['flux', 'klein']); // the name picked one of them: only the tensors count
assert.equal(loraClash(K('xl', { tag: 'xl', cands: ['flux', 'klein'] }), 'xl'), null); assert.deepEqual(loraClash(K('flux', { tag: 'flux' }), 'xl'), ['flux']); // your tag wins
assert.equal(loraClash({ arch: '', how: 'keys', tag: 'skip', cands: ['flux', 'klein'] }, 'xl'), null);
const tags10 = '1girl, solo, long hair, blue eyes, smile, school uniform, outdoors, cherry blossoms, looking at viewer, upper body';
const prose = 'A young woman with long silver hair stands on a quiet beach at sunset, the warm light falling across her face while gentle waves roll in behind her. She wears a light summer dress that moves in the breeze, and she smiles softly as she looks toward the horizon where the sky slowly turns orange and pink above the calm sea.';
assert.equal(promptStyle(tags10), 'tags'); assert.equal(promptStyle('<lora:Mika:0.8>, ' + prose), 'sentences'); assert.equal(promptStyle('1girl, smile'), '');
assert.equal(styleClash(tags10, 'flux', ''), 'tags'); assert.equal(styleClash(tags10, 'anima', ''), ''); assert.equal(styleClash('1girl, smile', 'flux', ''), '');
assert.equal(styleClash(prose, 'xl', 'Illustrious'), 'sentences'); assert.equal(styleClash(prose, 'xl', ''), ''); assert.equal(styleClash(prose, 'flux', ''), '');
for (const p of JSON.parse(fs.readFileSync(new URL('./default-data.json', import.meta.url), 'utf8')).presets) assert.equal(styleClash(p.prompt, p.arch, ''), '', p.name); // the starter presets fit their type
// Tag suggestions: the word at the caret, where no list belongs, and what goes in
assert.deepEqual(tagWord('1girl, long h', 13), { start: 7, word: 'long h' });
assert.deepEqual([...promptTags('1girl, (long hair:1.2), ganyu \\(genshin impact\\)\n[smile] | <lora:x:1>BLUE_eyes')].sort(), ['1girl', 'blue eyes', 'ganyu genshin impact', 'long hair', 'smile']);
assert.equal(tagKey('ganyu_(genshin_impact)'), 'ganyu genshin impact');
assert.equal(tagKey(tagInsert('ganyu_(genshin_impact)').replace(/, $/, '')), 'ganyu genshin impact');
assert.deepEqual(tagWord('{red h|blue}', 6), { start: 1, word: 'red h' });
assert.equal(tagWord('1girl, l', 8), null); // shorter than 2
assert.equal(tagWord('a woman stands in the rain', 26), null); // a sentence
assert.equal(tagWord('<lora:Maple An', 14), null); assert.equal(tagWord('x, __col', 8), null); assert.equal(tagWord('__a__ __b', 9), null);
assert.equal(tagInsert('long_hair', ''), 'long hair, '); assert.equal(tagInsert('red_hair', '|'), 'red hair');
assert.equal(tagInsert('yorha_no._2_type_b_(cosplay)', '}'), 'yorha no. 2 type b \\(cosplay\\)'); assert.equal(tagInsert('smile', ':'), 'smile');
// The tag list: names, quoted names, aliases, order (starts with, then contains, then alias), the limit
assert.deepEqual(parseTagLine('long_hair,0,4350743,"/lh,longhair"'), { t: 'long_hair', c: 0, n: 4350743, a: ['/lh', 'longhair'] });
assert.deepEqual(parseTagLine('"don\'t_say_""lazy""",0,1076,don\'t_say_lazy'), { t: 'don\'t_say_"lazy"', c: 0, n: 1076, a: ["don't_say_lazy"] });
assert.deepEqual(parseTagLine('x,1,5,'), { t: 'x', c: 1, n: 5, a: [] });
const tix = indexTags('1girl,0,600,"1girls,sole_female"\nlong_hair,0,435,"/lh,longhair"\nvery_long_hair,0,200,\nlong_sleeves,0,150,\nhair_ornament,0,100,"hairpin_x"\n"a_""b""",0,5,\n');
assert.deepEqual(searchTags(tix, 'long').map(x => x.t), ['long_hair', 'long_sleeves', 'very_long_hair']);
assert.deepEqual(searchTags(tix, 'long', 2).map(x => x.t), ['long_hair', 'long_sleeves']);
assert.deepEqual(searchTags(tix, 'hairp'), [{ t: 'hair_ornament', c: 0, n: 100, alias: 'hairpin_x' }]);
assert.deepEqual(searchTags(tix, 'sole').map(x => [x.t, x.alias]), [['1girl', 'sole_female']]);
assert.equal(searchTags(tix, 'a_"b').length, 1);
assert.equal(tagQuery('Long H'), 'long_h'); assert.equal(tagQuery('a'), ''); assert.equal(tagQuery('x'.repeat(41)), ''); assert.equal(tagQuery(null), '');
assert.deepEqual(searchTags(tix, tagQuery('../../x')), []);
{ // Character cards: the head per model type, swapping only the card's own pieces; slots and other tags stay as typed
const card = { name: 'Maple', trigger: 'Maple', negative: 'bad hands',
  types: { anima: { lora: 'Maple Anima Lora', weight: 1.1 }, xl: { lora: 'Maple Illustrious Lora', weight: 0.9, negative: 'bad hands, lowres' }, krea: { lora: '', weight: 1, trigger: 'a young woman' } },
  outfits: [{ name: 'A', text: 'black halter top, skirt', alt: { anima: 'She wears a black halter top.' } }, { name: 'B', text: 'school uniform', alt: {} }],
  expressions: [{ name: 'Smile', text: 'smile', alt: {} }, { name: 'Light', text: 'light smile', alt: {} }] };
assert.equal(cardHead(card, 'anima'), '<lora:Maple Anima Lora:1.1>, Maple');
assert.equal(cardHead(card, 'krea'), 'a young woman'); assert.equal(cardHead(card, 'sd'), 'Maple');
assert.equal(blockText(card.outfits[0], 'anima'), 'She wears a black halter top.'); assert.equal(blockText(card.outfits[0], 'xl'), 'black halter top, skirt');
assert.equal(cardNegative(card, 'xl'), 'bad hands, lowres'); assert.equal(cardNegative(card, 'anima'), 'bad hands');
assert.deepEqual(applyCard('', 0, card, 'anima'), { text: '<lora:Maple Anima Lora:1.1>, Maple', caret: 34 });
const slot = 'masterpiece, {red|blue} hat, __colors__, <lora:Other:0.5>';
let r = applyCard(slot, slot.length, card, 'anima');
assert.equal(r.text, '<lora:Maple Anima Lora:1.1>, Maple, ' + slot);
r = applyCard(r.text, r.text.length, card, 'xl'); // a type change replaces only the tag
assert.equal(r.text, '<lora:Maple Illustrious Lora:0.9>, Maple, ' + slot);
assert.equal(findLoras(applyCard('<lora:maple anima lora:0.7>, Maple, cat', 0, card, 'anima').text).find(l => /maple/i.test(l.name)).weight, '0.7'); // same LoRA: your weight stays
r = applyCard('<lora:Maple Anima Lora:1.1>, Maple, cat', 40, card, 'krea'); // no LoRA for Krea: the tag goes, its trigger comes
assert.equal(r.text, 'a young woman, cat');
r = applyCard('<lora:Maple Anima Lora:1>, Maple, {a|b}, x', 999, card, 'xl', { outfit: 0 }); // outfit A at the caret (the end)
assert.equal(r.text, '<lora:Maple Illustrious Lora:0.9>, Maple, {a|b}, x, black halter top, skirt');
r = applyCard(r.text, 0, card, 'xl', { outfit: 1 }); // an outfit change replaces only the outfit text
assert.equal(r.text, '<lora:Maple Illustrious Lora:0.9>, Maple, {a|b}, x, school uniform');
r = applyCard('Maple, cat, light smile', 0, card, 'sd', { expression: 0 }); // the longer wording is found first
assert.equal(r.text, 'Maple, cat, smile');
assert.equal(applyCard('Maple, smiles, cat', 0, card, 'sd', { expression: 0 }).text, 'smile, Maple, smiles, cat'); // only whole parts count
{ // the chosen wording inside a longer one of the same card is not "already there": the longer one is replaced
  const c2 = { ...card, expressions: [{ name: 'S', text: 'smile', alt: {} }, { name: 'O', text: 'smile, open mouth', alt: {} }] };
  assert.equal(applyCard('Maple, cat, smile, open mouth', 0, c2, 'sd', { expression: 0 }).text, 'Maple, cat, smile');
  assert.equal(applyCard('Maple, cat, smile', 0, c2, 'sd', { expression: 0 }).text, 'Maple, cat, smile');
  assert.equal(applyCard('Maple, cat, smile', 0, c2, 'sd', { expression: 1 }).text, 'Maple, cat, smile, open mouth');
}
r = applyCard('Maple, cat, She wears a black halter top. bare legs', 0, card, 'xl', { outfit: 0 }); // the Anima wording becomes the general one
assert.equal(r.text, '<lora:Maple Illustrious Lora:0.9>, Maple, cat, black halter top, skirt bare legs');
assert.equal(applyNegative('', card, 'anima'), 'bad hands'); assert.equal(applyNegative('nsfw, bad hands', card, 'xl'), 'nsfw, bad hands, lowres');
assert.equal(applyNegative('nsfw, bad hands, lowres', card, 'anima'), 'nsfw, bad hands, lowres'); // already holds it
assert.deepEqual(splitParts('a, {b, c|d} ,e,, f'), ['a', '{b, c|d}', 'e', 'f']);
assert.equal(findPart('<lora:Maple:1>, Maple', 'Maple'), 16);
// a draft card from made-up presets of two types (presets are never changed)
const ps = [
  { name: 'S a1', arch: 'anima', prompt: '<lora:S Anima:1.1>, S, best, solo, smile, She wears a top.', negative: 'bad, worse' },
  { name: 'S a2', arch: 'anima', prompt: '<lora:S Anima:1.1>, S, best, solo, angry, She wears a top.', negative: 'bad, worst' },
  { name: 'S x1', arch: 'xl', prompt: '<lora:S XL:0.9>, S, best, {a|b}, black top', negative: 'bad, worse' },
  { name: 'S k', arch: 'krea', prompt: 'A photo of a woman, she smiles', negative: '3d' }];
const before = JSON.stringify(ps), draft = cardFromPresets(ps, 'S');
assert.equal(JSON.stringify(ps), before);
assert.deepEqual(draft.types.anima, { lora: 'S Anima', weight: 1.1 });
assert.deepEqual(draft.types.xl, { lora: 'S XL', weight: 0.9, negative: 'bad, worse' });
assert.deepEqual(draft.types.krea, { lora: '', weight: 1, trigger: 'A photo of a woman', negative: '3d' });
assert.equal(draft.trigger, 'S'); assert.equal(draft.negative, 'bad');
assert.deepEqual(draft.outfits, [{ name: 'From presets', text: 'best, She wears a top.', alt: { xl: 'best, {a|b}, black top', krea: 'she smiles' } }]);
// quality / style tags every preset shares stay out of the outfit (and never become the trigger)
{ // a trigger with looks (From presets, or typed in Looks and trigger words): a preset that has them all gets nothing twice
  const P = '<lora:Z:1>, Z, masterpiece, solo, 1girl, full body, long hair, silver hair, pink eyes, black dress, simple background';
  const z = { ...cardFromPresets([{ arch: 'sdxl', prompt: P }], 'Z'), id: 'z' };
  assert.equal(z.trigger, 'Z, long hair, silver hair, pink eyes');
  assert.equal(applyCard(P, P.length, z, 'sdxl', { outfit: 0 }).text, P);
  assert.equal(applyCard('<lora:Z:1>, Z, smile', 99, z, 'sdxl').text, '<lora:Z:1>, long hair, silver hair, pink eyes, Z, smile');
  assert.deepEqual(whoIn(P.replace('<lora:Z:1>, ', ''), [{ ...z, types: {} }]).map(x => x.id), ['z']); // no LoRA: found by its parts
  const k = cardFromPresets([{ arch: 'sdxl', prompt: 'K, hair ribbon, closed eyes, long hair, kimono' }], 'K');
  assert.equal(k.trigger, 'K, long hair'); assert.equal(k.outfits[0].text, 'hair ribbon, closed eyes, kimono');
}
const qd = cardFromPresets([
  { name: 'Q 1', arch: 'xl', prompt: '<lora:Q:1>, Q, masterpiece, best quality, score_9, score_8_up, absurdres, very aesthetic, newest, anime coloring, 1girl, red dress, smile', negative: 'bad' },
  { name: 'Q 2', arch: 'xl', prompt: '<lora:Q:1>, Q, masterpiece, best quality, score_9, score_8_up, absurdres, very aesthetic, newest, anime coloring, 1girl, red dress, angry', negative: 'bad' }], 'Q');
assert.equal(qd.trigger, 'Q'); assert.deepEqual(qd.outfits, [{ name: 'From presets', text: 'red dress', alt: {} }]);
// one preset: hair, eyes and body tags become the looks; framing and background are left out; a sentence stays in the outfit
const one = cardFromPresets([{ name: 'Z full', arch: 'anima', prompt: '<lora:Z:1>, Z, masterpiece, solo, 1girl, full body, looking at viewer, long hair, silver hair, pink eyes, medium breasts, She wears a dress with long sleeves and a hair ribbon on her back., black dress, simple background, pastel pink background', negative: '' }], 'Z');
assert.equal(one.trigger, 'Z, long hair, silver hair, pink eyes, medium breasts');
assert.equal(one.outfits[0].text, 'She wears a dress with long sleeves and a hair ribbon on her back., black dress');
assert.equal(cardFromPresets([{ name: 'Q 3', arch: 'xl', prompt: 'masterpiece, best quality, a cat', negative: '' }], 'Q').trigger, '');
assert.ok(isQuality('Best Quality') && isQuality('score_7_up') && !isQuality('red dress') && !isQuality('quality control'));
// cleaners: only known keys and types, a fresh id, no paths, nothing spread from the file
const dirty = JSON.parse('{"__proto__": {"x": 1}, "name": "  N  ", "evil": 1, "id": "keep?", "types": {"anima": {"lora": "C:\\\\x\\\\Maple<1>.safetensors", "weight": "9", "bad": 1}, "nope": {"lora": "a"}, "__proto__": {"lora": "b"}}, "outfits": [{"name": "o", "text": "t\\u0007x", "alt": {"anima": "w", "nope": "z"}, "x": 1}, {}]}');
const cc = cleanCard(dirty, ['anima', 'xl']);
assert.deepEqual(Object.keys(cc), ['id', 'name', 'trigger', 'negative', 'types', 'outfits', 'expressions']);
assert.match(cc.id, /^c-/); assert.notEqual(cc.id, 'keep?'); assert.equal(cc.name, 'N');
assert.deepEqual(cc.types, { anima: { lora: 'Maple1.safetensors', weight: 1 } });
assert.deepEqual(cc.outfits, [{ name: 'o', text: 'tx', alt: { anima: 'w' } }]);
assert.equal({}.x, undefined);
const BASE0 = { prompt: '', steps: 20, eta: '', hr: false, checkpoint: '', modules: [], ad1Model: 'face_yolov8n.pt', sampler: 'Euler a' };
const cp = cleanPreset(JSON.parse('{"name": "P", "arch": "zzz", "folder": "F", "civitaiKey": "k", "saveFolder": "\\\\\\\\evil\\\\x", "__proto__": {"steps": 1}, "steps": "30", "eta": 0.5, "hr": "yes", "prompt": "a {b|c}", "checkpoint": "C:\\\\x\\\\model.safetensors", "modules": ["\\\\\\\\srv\\\\vae.safetensors", "te.safetensors"], "ad1Model": "/x/y.pt", "sampler": 3}'), BASE0, ['anima']);
assert.deepEqual(cp, { name: 'P', arch: '', prompt: 'a {b|c}', eta: 0.5, checkpoint: 'model.safetensors', modules: ['vae.safetensors', 'te.safetensors'], ad1Model: 'y.pt', folder: 'F' });
const lib = readLibrary(JSON.stringify({ app: 'forge-studio', settings: { saveFolder: '\\\\evil\\x' }, presets: [{ name: 'Q', steps: 5 }, 'x'], characters: [{ name: 'C' }] }), BASE0, []);
assert.deepEqual(lib.presets, [{ name: 'Q', arch: '', steps: 5 }]); assert.equal(lib.characters[0].name, 'C'); assert.equal('settings' in lib, false);
assert.equal(readLibrary('{nope', BASE0, []), null); assert.equal(readLibrary('{"app":"other","presets":[]}', BASE0, []), null);
assert.throws(() => sheetPng('data:image/png;base64,AAAA'), { code: 400 }); assert.throws(() => sheetPng('data:image/png;base64,' + Buffer.from('GIF89a' + 'x'.repeat(30)).toString('base64')), { code: 400 });
assert.equal(sheetPng('data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(20)]).toString('base64')).length, 28);
assert.deepEqual(sheetCells([0, 1], [0]), [{ o: 0, e: 0 }, { o: 1, e: 0 }]); assert.deepEqual(sheetCells([], [2, 3]), [{ o: null, e: 2 }, { o: null, e: 3 }]);
}
// gallery bulk actions (album names, export folder, what goes to the Recycle Bin, PowerShell's stdin) and the compare table
{
  assert.equal(albumName('  Best '), 'Best'); assert.equal(albumName(''), null); assert.equal(albumName('x'.repeat(61)), null); assert.equal(albumName('a\nb'), null); assert.equal(albumName(5), null);
  const roots = ['C:\\Studio', 'C:\\Forge'];
  assert.equal(exportOk('D:\\Pics\\Export', roots), true); assert.equal(exportOk('C:\\Studio\\..\\Other', roots), true);
  for (const bad of ['C:\\Studio', 'c:\\studio\\public', 'C:\\Forge\\outputs\\..\\x', 'C:\\Studio\\', '\\\\server\\share\\x', '//server/share', 'relative\\x', '\\\\?\\C:\\x', 5]) assert.equal(exportOk(bad, roots), false, String(bad));
  const all = () => true, h = { file: 'D:\\Pics\\a.mp4', poster: 'D:\\Pics\\a.poster.png', exports: [{ file: 'D:\\Pics\\a 12fps.gif' }, { file: '\\\\srv\\x.gif' }] };
  assert.deepEqual(recycleFiles(h, all), ['D:\\Pics\\a.mp4', 'D:\\Pics\\a.poster.png', 'D:\\Pics\\a 12fps.gif']);
  assert.deepEqual(recycleFiles({ file: 'C:\\Windows\\win.ini' }, all), []); // not a picture or video
  assert.deepEqual(recycleFiles(h, f => f.endsWith('.mp4')), ['D:\\Pics\\a.mp4']); // only what Studio knows
  { const own = ['C:\\Studio\\public', 'C:\\Studio\\unsaved', 'C:\\Studio\\backups'];
    assert.equal(recycleWhy('C:\\Studio\\pictures\\a.png', all, own), '');            // a save folder inside Studio's folder is fine
    assert.equal(recycleWhy('C:\\Studio\\unsaved\\a.png', all, own), "one of Studio's own files");
    assert.equal(recycleWhy('C:\\Studio\\public\\logo.png', all, own), "one of Studio's own files");
    assert.equal(recycleWhy('\\\\nas\\pics\\a.png', all, own), 'a network path has no Recycle Bin');
    assert.equal(recycleWhy('D:\\Pics\\a.png', () => false, own), 'not a gallery file');
    assert.equal(recycleWhy('D:\\Pics\\a.txt', all, own), 'not a picture or video'); }
  assert.equal(psJson(["it's $x; \u2013 \u00fc"]), '["it\'s $x; \\u2013 \\u00fc"]');
  const d = infoDiff(['a cat, red hat\nSteps: 20, Seed: 1, Size: 64x48', 'a cat, red hat\nSteps: 20, Seed: 2, Size: 64x48']);
  assert.deepEqual(d.rows.map(r => r.key), ['Seed']); assert.deepEqual(d.rows[0].values, ['1', '2']);
  const e = infoDiff(['a cat, red hat\nSteps: 20, Seed: 1, Size: 64x48', 'a cat,blue hat\nSteps: 30, Seed: 1, Size: 64x48', '']);
  assert.deepEqual(e.rows.map(r => r.key), ['Prompt', 'Steps']); assert.equal(e.compared, 2);
  assert.deepEqual(e.rows[0].parts, [[['a cat', false], [', ', false], ['red hat', true]], [['a cat', false], [',', false], ['blue hat', true]], null]);
  assert.deepEqual(e.rows[1].values, ['20', '30', undefined]);
  assert.deepEqual(infoDiff(['x\nSteps: 1, Seed: 1, Size: 1x1', '']).rows, []);
}
// Vary: the first-pass size when it has the picture's shape, else the picture's size within 2 megapixels, in steps of 16
assert.deepEqual(varySize('x\nSteps: 20, Seed: 1, Size: 832x1216', 1664, 2432), [832, 1216]);
assert.deepEqual(varySize('x\nSteps: 20, Seed: 1, Size: 832x1216', 1024, 1024), [1024, 1024]);
{ const [w, h] = varySize('', 3000, 2000); assert.ok(w % 16 === 0 && h % 16 === 0 && w * h <= 2 ** 21 && w > 1700, `${w} × ${h}`); }
assert.deepEqual(varySize('x\nSteps: 20, Seed: 1, Size: 64x48', 64, 48), [64, 48]);
// update check versions, Forge's folder checks
assert.equal(newerVersion('v1.2.0', '1.10.0'), false); assert.equal(newerVersion('1.10.0', 'v1.2.0'), true);
assert.equal(newerVersion('1.0.0', '1.0.0'), false); assert.equal(newerVersion('v1.0', '1.0.0'), false); assert.equal(newerVersion('1.0.1', '1.0'), true);
assert.equal(newerVersion('2', '1.9.9'), true); assert.equal(newerVersion('', '1.0.0'), false); assert.equal(newerVersion('release-x', '1.0.0'), false);
// Forge updates: git pull's answer in plain words
assert.equal(gitWords('error: Your local changes to the following files would be overwritten by merge:\n\twebui-user.bat\n\tmodules/x.py\nPlease commit your changes or stash them before you merge.\nAborting'),
  'Forge has changes of its own that block the update: webui-user.bat, modules/x.py');
assert.match(gitWords('error: The following untracked working tree files would be overwritten by merge:\n\tnew.py\nPlease move or remove them before you merge.'), /files of its own.*new\.py$/);
assert.match(gitWords('hint: Diverging branches can\'t be fast-forwarded\nfatal: Not possible to fast-forward, aborting.'), /commits of its own/);
assert.match(gitWords("fatal: unable to access 'https://github.com/x/y/': Could not resolve host: github.com"), /reach GitHub/);
assert.equal(gitWords('warning: something\nfatal: bad thing'), 'fatal: bad thing'); assert.equal(gitWords(''), 'git did not work');
{ // another Windows user's folder: the exact command for the user to run (git's own path, else the folder with forward slashes)
  const e = "fatal: detected dubious ownership in repository at 'C:/sd forge/neo'\n'C:/sd forge/neo' is owned by:\n\tBUILTIN/Administrators";
  assert.equal(ownerDir(e), 'C:/sd forge/neo'); assert.equal(ownerDir('fatal: other', 'C:\\a\\b'), 'C:/a/b');
  assert.match(gitWords(e), /another Windows user.*git config --global --add safe\.directory "C:\/sd forge\/neo"$/);
}
{
  const seen = [], has = new Set(['C:\\Forge', 'C:\\Forge\\launch.py', 'C:\\Other']), ex = f => (seen.push(f), has.has(f));
  for (const bad of ['\\\\server\\share', '//server/share', '\\\\?\\C:\\Forge', 'Forge', '', null, 'C:\\a\0b']) assert.ok(forgeDirProblem(bad, ex), String(bad));
  assert.deepEqual(seen, []); // no file call for any of them
  assert.match(forgeDirProblem('C:\\Nope', ex), /no folder/); assert.match(forgeDirProblem('C:\\Other', ex), /not Forge/);
  assert.equal(forgeDirProblem('C:\\Forge\\', ex), ''); assert.equal(forgeDirProblem('C:/Forge', ex), '');
  assert.equal(forgeDirFrom([{ filename: 'C:\\AI\\Forge\\models\\Stable-diffusion\\x.safetensors' }]), 'C:\\AI\\Forge');
  assert.equal(forgeDirFrom([{ filename: 'D:/Forge/Models/Stable-diffusion/x.safetensors' }]), 'D:\\Forge');
  // the usual places: standard folder, "forge" folders in a base, nested same-name and \webui folders; only real Forge folders count
  const fx = new Set(['C:\\sd-webui-forge-classic-neo\\sd-webui-forge-classic-neo\\webui.bat', 'D:\\Apps\\Forge Studio\\server.mjs',
    'D:\\Apps\\webui_forge_cu121\\webui\\launch.py', 'D:\\Apps\\sd-webui-forge-x\\sd-webui-forge-x\\webui.bat']);
  const fex = f => fx.has(f) || [...fx].some(x => x.startsWith(f + '\\'));
  const dirs = { 'D:\\Apps': ['Forge Studio', 'webui_forge_cu121', 'sd-webui-forge-x', 'Other'], 'D:\\Apps\\webui_forge_cu121': ['webui', 'system'], 'D:\\Apps\\sd-webui-forge-x': ['sd-webui-forge-x'] };
  assert.deepEqual(findForgeDirs(['D:\\Apps'], fex, d => dirs[d] || []), ['C:\\sd-webui-forge-classic-neo\\sd-webui-forge-classic-neo', 'D:\\Apps\\webui_forge_cu121\\webui', 'D:\\Apps\\sd-webui-forge-x\\sd-webui-forge-x']);
  assert.deepEqual(findForgeDirs(['D:\\Nope'], () => false, () => []), []);
  for (const m of [[], null, [{ filename: '\\\\srv\\f\\models\\x' }], [{ filename: 'C:\\x.safetensors' }], [{ filename: 5 }]]) assert.equal(forgeDirFrom(m), '');
  assert.equal(dataDir(JSON.stringify({ error: 'x', body: { controlnet_dir: null, data_dir: 'D:\\AI\\Forge "2"', f: false } })), 'D:\\AI\\Forge "2"'); assert.equal(dataDir('{"data_dir": "D:/F"}'), 'D:/F'); assert.equal(dataDir('Not Found'), '');
}
// the launcher (forge-proc.mjs)
{
  const bat = '@echo off\r\n\r\nset PYTHON=C:\\Py\\python.exe\r\n:: set GIT=\r\n:: set VENV_DIR=\r\n:: set COMMANDLINE_ARGS=--old\r\nset COMMANDLINE_ARGS=--cuda-malloc --api\r\n\r\n:: --xformers --sage\r\ncall webui.bat\r\n';
  const none = { args: '', venv: '', git: '', python: '', skipVenv: '' };
  assert.deepEqual(parseUserBat(bat), { ...none, args: '--cuda-malloc --api', python: 'C:\\Py\\python.exe' });
  assert.deepEqual(parseUserBat('set "COMMANDLINE_ARGS=--a"\nREM set COMMANDLINE_ARGS=--no\nrem\nset COMMANDLINE_ARGS=%COMMANDLINE_ARGS% --b\nset VENV_DIR=D:\\venv\n@set GIT=C:\\git\\git.exe\nset SKIP_VENV=1\n'),
    { ...none, args: '--a --b', venv: 'D:\\venv', git: 'C:\\git\\git.exe', skipVenv: '1' });
  assert.deepEqual(parseUserBat(''), none); assert.deepEqual(parseUserBat(undefined), none);
  assert.equal(parseUserBat('set COMMANDLINE_ARGS_X=--x\nset COMMANDLINE_ARGS=\n').args, '');
  assert.equal(extraProblem(''), ''); assert.equal(extraProblem('--pin-shared-memory --cuda-stream'), '');
  assert.equal(extraProblem('--api --api-log --ckpt-dir "D:\\My models" --gradio-debug --no-hashing'), ''); // --api is an option of its own, not the start of --api-auth
  for (const bad of ['--listen', '--xformers --share', '--port 7861', '--port=7861', '--server-name 0.0.0.0', '--nowebui', '--API-AUTH a:b', '--gradio-auth x', '--ngrok tok', 'a'.repeat(301), '--a\n--listen', 5, null,
    '"--listen"', '--li"sten"', "'--share'", '--lis\\ten', '--liste', '--shar', '--server-nam=0.0.0.0', '--serv 0.0.0.0', '--now', '--ngrok-options {}', '--gradio-auth-path f', '--x --', '--api-a u:p'])
    assert.ok(extraProblem(bad), String(bad));
  assert.equal(forgeArgs({ user: '--cuda-malloc --api', port: 7860 }), '--cuda-malloc --api --port 7860 --no-prompt-history --nowebui --server-name 127.0.0.1');
  assert.equal(forgeArgs({ user: ' --listen', extra: '--x ', port: 7999, page: true }), '--listen --x --api --port 7999 --no-prompt-history --server-name 127.0.0.1'); // page mode too: Forge prefers it to --listen
  { // which Python: webui.bat's rule
    const D = 'C:\\Für Forge', has = (...f) => p => f.includes(p), u = o => ({ ...none, ...o });
    assert.deepEqual(forgePython(u({}), D, {}, has(D + '\\venv\\Scripts\\python.exe')), { py: D + '\\venv\\Scripts\\python.exe', venv: D + '\\venv' });
    assert.deepEqual(forgePython(u({}), D, {}, has()), { py: '', venv: D + '\\venv' }); // needs setup
    assert.deepEqual(forgePython(u({ venv: 'D:\\envs\\f' }), D, {}, has('D:\\envs\\f\\Scripts\\python.exe')).py, 'D:\\envs\\f\\Scripts\\python.exe');
    assert.deepEqual(forgePython(u({ venv: '%~dp0v2' }), D, {}, has(D + '\\v2\\Scripts\\python.exe')).py, D + '\\v2\\Scripts\\python.exe');
    assert.deepEqual(forgePython(u({}), D, { VENV_DIR: 'E:\\v' }, has('E:\\v\\Scripts\\python.exe')).py, 'E:\\v\\Scripts\\python.exe'); // set outside the .bat
    // no venv: VENV_DIR=- or SKIP_VENV=1 → PYTHON, default python from Forge's folder or PATH
    assert.deepEqual(forgePython(u({ venv: '-', python: '"C:\\Py 3\\python.exe"' }), D, {}, has('C:\\Py 3\\python.exe')), { py: 'C:\\Py 3\\python.exe', venv: '' });
    assert.deepEqual(forgePython(u({ skipVenv: '1', python: '%~dp0py\\python' }), D, {}, has(D + '\\py\\python.exe')), { py: D + '\\py\\python.exe', venv: '' });
    assert.deepEqual(forgePython(u({ venv: '-' }), D, { PATH: 'C:\\x;;C:\\Py' }, has('C:\\Py\\python.exe')), { py: 'C:\\Py\\python.exe', venv: '' });
    assert.deepEqual(forgePython(u({ venv: '-' }), D, { PATH: 'C:\\Py' }, has('C:\\Py\\python.exe', D + '\\python.exe')).py, D + '\\python.exe'); // cmd looks in the folder first
    assert.deepEqual(forgePython(u({}), D, { SKIP_VENV: '1', PATH: 'C:\\x' }, has()), { py: '', venv: '' });
    assert.deepEqual(forgePython(u({ venv: '-', python: 'C:\\Py\\python.exe' }), D, { VENV_DIR: 'E:\\v' }, has('C:\\Py\\python.exe')).py, 'C:\\Py\\python.exe'); // the .bat wins
  }
  const log = 'Startup\r\n\x1b[32mINFO\x1b[0m:     Uvicorn running on http://127.0.0.1:7860\nINFO:     127.0.0.1:52144 - "GET /sdapi/v1/progress HTTP/1.1" 200 OK\n' +
    '  0%|   | 0/8\r 50%|##  | 4/8\r100%|####| 8/8\r\nDone\n';
  assert.equal(cleanLog(log), 'Startup\nINFO:     Uvicorn running on http://127.0.0.1:7860\n100%|####| 8/8\nDone');
  assert.equal(cleanLog('a\nb\nc\nd', 2), 'c\nd');
  assert.equal(cleanLog('  0%|  | 0/32 [00:00<?, ?it/s]INFO:     127.0.0.1:50191 - "GET /sdapi/v1/progress HTTP/1.1" 200 OK\r\n 50%|# | 16/32\rINFO:     127.0.0.1:1 - "GET /x HTTP/1.1" 200 OK\nnext'),
    ' 50%|# | 16/32\nnext'); // request lines glued to a progress bar; the bar's newest state only
  assert.equal(cleanLog('Hires:  10%|a\nHires:  90%|b\nx 5%|c\n 7%|d\n 9%|e\nend'), 'Hires:  90%|b\nx 5%|c\n 9%|e\nend');
  const now = 1e9;
  assert.equal(pageOpen({ at: now - PAGE_TTL + 1 }, now), true); assert.equal(pageOpen({ at: now - PAGE_TTL }, now), false);
  assert.equal(pageOpen({ at: now - PAGE_TTL * 10, sleep: true }, now), true); assert.equal(pageOpen({ at: now - SLEEP_TTL, sleep: true }, now), false);
  assert.deepEqual(closeDue({ open: 0, hadPage: false, emptySince: 0, now }), { emptySince: 0, due: false }); // no page yet: never "closed"
  assert.deepEqual(closeDue({ open: 1, hadPage: true, emptySince: now - 99e3, now }), { emptySince: 0, due: false }); // a page (re)opened
  assert.deepEqual(closeDue({ open: 0, hadPage: true, emptySince: 0, now }), { emptySince: now, due: false });
  assert.equal(closeDue({ open: 0, hadPage: true, emptySince: now - CLOSE_AFTER + 1, now }).due, false); // a reload says hello well inside this
  assert.equal(closeDue({ open: 0, hadPage: true, emptySince: now - CLOSE_AFTER, now }).due, true);
  assert.equal(closeDue({ open: 0, hadPage: true, emptySince: now - CLOSE_AFTER, now, generating: 1 }).due, false); // the picture is finished first
  assert.equal(closeDue({ open: 0, hadPage: true, emptySince: now - CLOSE_AFTER - BUSY_WAIT, now, generating: 1 }).due, true); // …for 10 minutes at most
  { // the open pages, looked at every 2 s as the server does. steps: { second: what happens then } → when Studio closes, and which unsaved pictures go: those from before the user was asked (0 not asked, null a crash)
    const closes = (steps, till = 200, busy = () => false) => { let s = 0; const b = pageBook(() => s * 1e3); for (; s <= till; s++) { steps[s]?.(b); if (s % 2 === 0) { const r = b.due(busy(s)); if (r.due) return [s, r.until]; } } return 'open'; };
    const ping = (from, to) => Object.fromEntries(Array.from({ length: Math.floor((to - from) / 20) + 1 }, (_, i) => [from + i * 20, b => b.say('a', 'ping')]));
    const open = b => { b.say('a', 'hello'); b.cut = b.line('a', {}); }, cut = b => b.cut();
    assert.equal(closes({}), 'open', 'no page yet'); assert.equal(closes({ 1: open }, 4000), 'open', 'the open line is enough');
    assert.equal(closes({ ...ping(20, 2000), 1: open, 47: cut }, 2000), 'open', 'the line was cut and never came back, but the page still pings');
    assert.equal(closes({ 1: open, 47: cut, 48: b => b.line('a', {}) }, 4000), 'open', 'the page opened a new line'); assert.equal(closes({ 1: open, 47: b => { b.line('a', {}); b.cut(); } }, 4000), 'open', 'the new one before the old one ended');
    assert.equal(closes({ 1: b => { open(b); b.say('a', 'sleep'); }, 47: b => { b.cut(); b.line('a', {}); } }, 4000), 'open', 'a hidden page too');
    const bye = b => b.say('a', 'bye', 4e3), sleep = b => b.say('a', 'sleep'); // a closing page, the browser asked 4 s before: bye, sleep and the end of its line, in any order
    for (const all of [[bye, sleep, cut], [sleep, bye, cut], [cut, sleep, bye], [cut, bye, sleep], [sleep, cut, bye], [bye, cut, sleep]]) assert.deepEqual(closes({ 1: open, 47: b => all.forEach(f => f(b)) }), [64, 43e3]);
    assert.deepEqual([closes({ 1: open, 47: b => b.say('a', 'bye') }), closes({ 1: open, 47: b => b.say('a', 'bye', -5) })], [[64, 0], [64, 0]], 'closed without a question');
    for (const all of [[cut], [cut, sleep], [sleep, cut]]) assert.deepEqual(closes({ 1: open, 47: b => all.forEach(f => f(b)) }), [124, null], 'the browser crashed: a minute more');
    const two = b => { open(b); b.other = b.line('b', {}); }; // the last window decides: the other one's question is not about its pictures
    assert.deepEqual([closes({ 1: two, 47: cut, 150: b => b.say('b', 'bye') }), closes({ 1: two, 47: bye, 60: b => b.other() })], [[166, 0], [136, null]]);
    assert.deepEqual(closes({ 1: open, 47: bye }, 300, s => s < 100), [100, 43e3], 'the picture is finished first');
    const b = pageBook(() => 0); open(b); assert.ok(b.open('a')); b.cut(); assert.ok(!b.open('a') && b.count() === 1, 'another tab may take its jobs'); b.say('a', 'ping'); assert.ok(b.open('a'));
    for (let i = 0; i < 120; i++) b.say('p' + i, 'hello'); assert.deepEqual([b.count(), b.full('new'), b.full('a')], [100, true, false]);
  }
  const F = 'C:\\Forge';
  assert.equal(isForge({ exe: 'C:\\Forge\\venv\\Scripts\\python.exe', cmd: '"C:\\Forge\\venv\\Scripts\\Python.exe" launch.py' }, F), true);
  assert.equal(isForge({ exe: 'c:\\forge\\VENV\\Scripts\\python.exe', cmd: 'python.exe launch.py --api' }, 'C:\\Forge\\'), true);
  assert.equal(isForge({ exe: 'C:\\Py\\python.exe', cmd: 'python launch.py' }, F), false); // the real Python is outside: its launcher is the one
  assert.equal(isForge({ exe: 'C:\\Forge2\\venv\\Scripts\\python.exe', cmd: 'python launch.py' }, F), false);
  assert.equal(isForge({ exe: 'C:\\Forge\\venv\\Scripts\\python.exe', cmd: 'python other.py' }, F), false);
  assert.equal(isForge({ exe: null, cmd: null }, F), false);
  assert.equal(isForge({ exe: 'D:\\envs\\f\\Scripts\\python.exe', cmd: 'python launch.py' }, F, 'd:\\ENVS\\f\\Scripts\\python.exe'), true); // a venv elsewhere
  assert.equal(isForge({ exe: 'C:\\Py\\python.exe', cmd: 'python launch.py' }, F, 'C:\\Py\\python.exe'), true); // no venv
  assert.equal(isForge({ exe: 'C:\\Py\\python.exe', cmd: 'python C:\\forge\\launch.py' }, F), true); // the folder's launch.py named in full
  assert.equal(isForge({ exe: 'C:\\Py\\python.exe', cmd: 'python C:\\Forge2\\launch.py' }, F), false);
  const procs = [{ pid: 10, ppid: 1, created: 500 }, { pid: 11, ppid: 10, created: 501 }, { pid: 12, ppid: 10, created: 400 }, { pid: 13, ppid: 99, created: 600 }];
  assert.deepEqual(killList(procs, 10), [10, 11]); // 12 is older than 10: its parent was another process with that PID
  assert.deepEqual(killList(null, 10), [10]); assert.deepEqual(killList(procs, 77), [77]);
  { // Forge's own children at any depth (cmd → aria2), not an older process whose dead parent's PID was reused
    const all = [{ pid: 10, ppid: 1, created: 100 }, { pid: 11, ppid: 10, created: 110 }, { pid: 20, ppid: 11, created: 120 }, { pid: 21, ppid: 20, created: 121 },
      { pid: 30, ppid: 10, created: 50 }, { pid: 40, ppid: 2, created: 130 }];
    assert.deepEqual(withChildren(all, [10, 11]).sort((a, b) => a - b), [10, 11, 20, 21]);
    assert.deepEqual(withChildren(null, [10]), [10]);
  }
}
{ // extension install: a fixed list of repositories; nothing from the page becomes a URL or a folder
  assert.deepEqual(Object.fromEntries(Object.entries(EXTENSIONS).map(([k, v]) => [k, v.repo])), { adetailer: 'Haoming02/ADetailer-Neo', dynprompts: 'abzaloff/sd-dynamic-prompts',
    couple: 'Haoming02/sd-forge-couple', layerdiffuse: 'lllyasviel/sd-forge-layerdiffuse', detaildaemon: 'muerrilla/sd-webui-detail-daemon', rembg: 'AUTOMATIC1111/stable-diffusion-webui-rembg', tagger: 'hirorohi03/stable-diffusion-webui-wd14-tagger' });
  const x = extInfo('detaildaemon');
  assert.equal(x.url, 'https://github.com/muerrilla/sd-webui-detail-daemon.git'); assert.equal(x.zipPath, '/muerrilla/sd-webui-detail-daemon/zip/HEAD'); assert.equal(x.folder, 'sd-webui-detail-daemon');
  for (const bad of ['controlnet', 'toString', '__proto__', '../x', 'https://github.com/evil/x', '', null, undefined, 1, ['adetailer']]) assert.equal(extInfo(bad), null);
  // which folder holds it: the clone of its repository under any name, one with its name, GitHub's zip unpacked by hand; never another extension's clone
  const ad = { repo: 'a/adetailer', folder: 'adetailer' }, from = o => n => o[n] || '';
  assert.equal(presentAs(['x', 'ADetailer-main'], ad), 'ADetailer-main');
  assert.equal(presentAs(['adetailer-ultimate'], ad, from({ 'adetailer-ultimate': 'b/adetailer-ultimate' })), '');
  assert.equal(presentAs(['adetailer', 'adetailer-main'], ad, from({ adetailer: 'b/adetailer', 'adetailer-main': 'A/ADetailer' })), 'adetailer-main');
  assert.equal(presentAs(['adetailerX', 'other'], ad), '');
}
{ // why an extension did not load, from Forge's log (blocks as Forge Neo writes them), and what else keeps one from working
  const X = 'C:\\Forge\\extensions\\', tb = (what, file, ...err) => ['*** ' + what, '    Traceback (most recent call last):', '      File "C:\\Forge\\modules\\scripts.py", line 5, in load', ...file.map(f => '      File "' + X + f + '", line 7, in <module>'), ...err.map(e => '    ' + e), '', '---'].join('\r\n');
  const log = ['Python 3.13', '*** Error running install.py for extension ' + X + 'old-rembg.', '*** Command: "python.exe" "' + X + 'old-rembg\\install.py"', '*** Error code: 1', '*** stderr: Traceback (most recent call last):',
    '***     raise RuntimeError(message)', '*** ERROR: No matching distribution found for rembg==2.0.50', '***', 'Installing something else', 'RuntimeError: not part of it', 'huggingface: Read timed out', '*** Error completing request', '*** ERROR: much later',
    '*** Error running install.py for extension ' + X + 'offline.', '*** Error code: 1', '*** stderr: ERROR: Could not find a version (NewConnectionError: getaddrinfo failed)', 'More text',
    tb('Error loading script: tagger.py', ['tagger\\scripts\\tagger.py', 'tagger\\tagger\\ui.py'], "ModuleNotFoundError: No module named 'modules.deepbooru'"),
    tb('Error loading script: tagger.py', ['tagger\\scripts\\again.py'], 'ValueError: a later one'), tb('Error loading script: own.py', [], 'ValueError: Forge’s own script'),
    tb('Error calling: ' + X + 'couple\\scripts\\fc.py/ui', ['couple\\scripts\\fc.py'], "FileNotFoundError: [WinError 3] The system cannot find the path specified: 'tmp'"), 'Startup time: 40s',
    tb('Error executing callback app_started_callback for ' + X + 'late\\scripts\\api.py', ['late\\scripts\\api.py'], 'KeyError: 1'), tb('Error running process: ' + X + 'fine\\scripts\\p.py', ['fine\\scripts\\p.py'], 'ValueError: in one picture')].join('\r\n');
  const errs = loadErrors(log), no = 'Forge could not load it: ';
  assert.deepEqual(Object.fromEntries(Object.entries(errs).map(([k, v]) => [k, v.why])), { 'old-rembg': 'Its installer reported a problem: ERROR: No matching distribution found for rembg==2.0.50.', offline: 'The packages it needs could not be downloaded: no connection to pypi.org. Forge tries again at every start.',
    tagger: no + "ModuleNotFoundError: No module named 'modules.deepbooru'.", couple: no + "FileNotFoundError: [WinError 3] The system cannot find the path specified: 'tmp'.", late: no + 'KeyError: 1.' });
  assert.deepEqual(Object.keys(errs).filter(k => errs[k].net), ['offline']);
  assert.deepEqual([loadErrors(''), loadErrors(null)], [{}, {}]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-ext-')), tag = 'stable-diffusion-webui-wd14-tagger', git = (name, repo) => { fs.mkdirSync(path.join(dir, 'extensions', name, '.git'), { recursive: true }); fs.writeFileSync(path.join(dir, 'extensions', name, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/' + repo + '.git\n'); };
  git(tag, 'picobyte/' + tag); git('ADetailer-Neo-main', 'Haoming02/ADetailer-Neo'); fs.mkdirSync(path.join(dir, 'venv', 'Scripts'), { recursive: true });
  const st = (forge, cfg) => { fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg || {})); return installState(dir, forge).list; }, py = path.join(dir, 'venv', 'Scripts', 'python.exe'), bad = tb('Error loading script: t.py', [tag + '\\t.py'], "ModuleNotFoundError: No module named 'jsonschema'");
  let l = st({ started: Date.now() + 6e4, log: bad.replaceAll('C:\\Forge', dir) });
  assert.deepEqual([l.tagger.present, l.tagger.other, l.tagger.off, l.tagger.wait, l.tagger.why, l.tagger.again], [tag, 'picobyte/' + tag, false, false, no + "ModuleNotFoundError: No module named 'jsonschema'.", true]); // the other tagger with the same folder name
  assert.deepEqual([l.adetailer.present, l.adetailer.other, l.couple.present, l.rembg.present], ['ADetailer-Neo-main', '', '', '']);
  l = st({ started: Date.now() - 6e4, args: '--api --skip-install', log: bad }, { disabled_extensions: [tag.toUpperCase()] });
  assert.ok(l.tagger.off === true && l.tagger.wait && !l.tagger.again && /--skip-install/.test(l.tagger.why) && !l.adetailer.off); // another download would not help there
  l = st({}, { disable_all_extensions: 'extra' }).adetailer; assert.deepEqual([l.off, l.wait], ['all', false]); assert.match(l.why, /skip every added extension/); // no Forge runs: nothing to wait for
  l = st({ args: '--disable-extra-extensions' }).adetailer; assert.deepEqual([l.off, l.again], [false, false]); assert.match(l.why, /starts with --disable-extra-extensions/);
  for (const p of ['rembg', 'pymatting', 'pooch', 'jsonschema']) { // all four, or the remover can't start
    assert.equal(st({ py }).rembg.present, ''); const d = path.join(dir, 'venv', 'Lib', 'site-packages', p); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, '__init__.py'), '');
  }
  assert.equal(st({ py }).rembg.present, 'rembg'); assert.equal(st({}).rembg.present, '');
  fs.mkdirSync(path.join(dir, 'elsewhere')); fs.symlinkSync(path.join(dir, 'elsewhere'), path.join(dir, 'extensions', 'sd-forge-couple'), 'junction'); assert.equal(st({}).couple.present, 'sd-forge-couple'); // a link to a folder, as Forge takes it
  // LayerDiffuse as it comes can't make a picture in Forge Neo; Studio's repair, once
  const ld = path.join(dir, 'extensions', 'sd-forge-layerdiffuse'), file = path.join(ld, 'scripts', 'forge_layerdiffusion.py'), old = () => st({}).layerdiffuse.old, how = EXTENSIONS.layerdiffuse.mend;
  git('sd-forge-layerdiffuse', 'lllyasviel/sd-forge-layerdiffuse'); fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, "def process():\r\n    unet.load_frozen_patcher('x', m, weight)\r\n");
  const unet = path.join(dir, 'backend', 'patcher', 'unet.py'), other = path.join(ld, 'other.py'); fs.mkdirSync(path.dirname(unet), { recursive: true }); fs.writeFileSync(unet, 'def load_frozen_patcher(self):');
  assert.equal(old(), false); fs.mkdirSync(path.join(dir, 'modules_forge', 'packages', 'comfy', 'weight_adapter'), { recursive: true }); assert.equal(old(), true); // only Forge Neo needs it…
  fs.writeFileSync(unet, 'from x import LoRAAdapter'); assert.equal(old(), false); fs.writeFileSync(unet, ''); fs.writeFileSync(other, 'import weight_adapter'); assert.equal(old(), false); fs.writeFileSync(other, ''); assert.equal(old(), true); // …until it reads the old form itself, and not a copy somebody repaired
  mend(ld, how); const mended = fs.readFileSync(file, 'utf8'); assert.equal(old(), false); assert.ok(mended.startsWith("def process():\n    load_frozen_patcher(unet, 'x', m, weight)\n") && mended.includes('\ndef load_frozen_patcher(unet, filename'));
  mend(ld, how); assert.equal(fs.readFileSync(file, 'utf8'), mended);
  fs.rmSync(dir, { recursive: true, force: true });
}
{ // installing again, for real, from repositories on this disk: under the name it has, with the user's wildcards; when the new copy can't take its place, the old one comes back
  const { spawnSync } = await import('node:child_process'), git = (cwd, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...a], { cwd, windowsHide: true, encoding: 'utf8' });
  if (!git('.', '--version').error) {
    const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'studio-ext-'))), hub = path.join(top, 'hub', 'abzaloff', 'sd-dynamic-prompts.git'), forge = path.join(top, 'forge'), ext = path.join(forge, 'extensions'), has = (...p) => fs.existsSync(path.join(ext, ...p));
    fs.mkdirSync(path.join(hub, 'wildcards'), { recursive: true }); fs.mkdirSync(ext, { recursive: true }); fs.writeFileSync(path.join(hub, 'wildcards', 'theirs.txt'), 'a'); git(hub, 'init', '-q', '-b', 'main'); git(hub, 'add', '.'); git(hub, 'commit', '-q', '-m', 'one');
    const env = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.file:///${path.join(top, 'hub').replaceAll('\\', '/')}/.insteadOf`, GIT_CONFIG_VALUE_0: 'https://github.com/' }, was = { ...process.env }, rename = fs.renameSync; Object.assign(process.env, env);
    const again = () => installExtension('dynprompts', forge, { again: true }), away = () => fs.readdirSync(path.join(forge, 'extensions-old')).length, left = () => fs.readdirSync(ext).filter(n => n.startsWith('.studio')).length;
    try {
      await installExtension('dynprompts', forge); assert.ok(has('sd-dynamic-prompts', 'wildcards', 'theirs.txt'));
      await assert.rejects(installExtension('dynprompts', forge), /is already in/);
      // it has another name, a look-alike has its own, and the user's wildcards are a link to a folder of theirs
      fs.renameSync(path.join(ext, 'sd-dynamic-prompts'), path.join(ext, 'dp-neo')); fs.mkdirSync(path.join(ext, 'sd-dynamic-prompts', '.git'), { recursive: true }); fs.writeFileSync(path.join(ext, 'sd-dynamic-prompts', '.git', 'config'), 'url = https://github.com/adieyal/sd-dynamic-prompts\n');
      fs.mkdirSync(path.join(top, 'mine')); fs.writeFileSync(path.join(top, 'mine', 'mine.txt'), 'b'); fs.writeFileSync(path.join(top, 'mine', 'theirs.txt'), 'changed by me'); fs.rmSync(path.join(ext, 'dp-neo', 'wildcards'), { recursive: true }); fs.symlinkSync(path.join(top, 'mine'), path.join(ext, 'dp-neo', 'wildcards'), 'junction');
      let n = 0; fs.renameSync = (a, b) => { if (b === path.join(ext, 'dp-neo') && n++ < 2) throw Object.assign(new Error('held'), { code: 'EPERM' }); return rename(a, b); }; // Windows' virus scanner still looks at the new files
      await again(); assert.ok(n === 3 && has('dp-neo', 'wildcards', 'mine.txt') && has('sd-dynamic-prompts')); assert.equal(fs.readFileSync(path.join(ext, 'dp-neo', 'wildcards', 'theirs.txt'), 'utf8'), 'changed by me'); assert.deepEqual([away(), left()], [1, 0]);
      fs.writeFileSync(path.join(ext, 'dp-neo', 'here.txt'), ''); fs.renameSync = (a, b) => { if (b === path.join(ext, 'dp-neo') && a.includes('.studio-install')) throw Object.assign(new Error('no'), { code: 'EXDEV' }); return rename(a, b); };
      await assert.rejects(again(), /nothing was changed/); assert.ok(has('dp-neo', 'here.txt') && has('dp-neo', 'wildcards', 'mine.txt')); assert.deepEqual([away(), left()], [1, 0]);
    } finally { fs.renameSync = rename; for (const k of Object.keys(env)) if (k in was) process.env[k] = was[k]; else delete process.env[k]; fs.rmSync(top, { recursive: true, force: true, maxRetries: 9, retryDelay: 100 }); }
  }
}
{ // Other extensions: which scripts get a panel, and the exact args sent
  const info = [
    { name: 'fancy tweaks', is_alwayson: true, is_img2img: false, args: [
      { label: 'Fancy Tweaks Enabled', value: false }, { label: 'Strength', value: 0.5, minimum: 0, maximum: 2, step: 0.1 }, { label: null, value: 3 },
      { label: 'Style', value: 'soft', choices: ['soft', 'hard'] }, { label: 'Note', value: '' }, { label: 'Reference', value: null }, { label: 'Range', value: [0.1, 0.9], minimum: 0, maximum: 1 },
      { label: 'Keep colors', value: true }] },
    { name: 'fancy tweaks', is_alwayson: true, is_img2img: true, args: [{ label: 'Fancy Tweaks Enabled', value: false }] },
    { name: 'adetailer', is_alwayson: true, is_img2img: false, args: [{ label: 'ADetailer', value: false }] },
    { name: 'dynamic prompts v2.17.1', is_alwayson: true, is_img2img: false, args: [{ label: 'x', value: true }] },
    { name: 'seed', is_alwayson: true, is_img2img: false, args: [{ label: 'Seed', value: -1 }] },
    { name: 'extra options', is_alwayson: true, is_img2img: false, args: [] },
    { name: 'no args here', is_alwayson: true, is_img2img: false, args: [] },
    { name: 'x/y/z plot', is_alwayson: false, is_img2img: false, args: [{ label: 'X type', value: 'Seed' }] },
  ];
  const list = autoScripts(info, ['adetailer', 'dynamic prompts', 'x/y/z plot']);
  assert.deepEqual(list.map(e => [e.name, e.slug, !!e.t2i, !!e.i2i]), [['fancy tweaks', 'fancy_tweaks', true, true]]);
  const s = list[0].t2i;
  assert.deepEqual(s.args.map(argKind), ['switch', 'slider', 'number', 'select', 'text', null, null, 'switch']);
  const k = i => `ext_fancy_tweaks_${i}`;
  assert.deepEqual(autoArgs(s, { [k(1)]: 1.4, [k(2)]: '', [k(3)]: 'hard', [k(4)]: 'hi {a|b}', [k(7)]: false }, 'fancy_tweaks'), [true, 1.4, 3, 'hard', 'hi {a|b}', null, [0.1, 0.9], false]);
  assert.deepEqual(autoArgs(s, {}, 'fancy_tweaks'), [true, 0.5, 3, 'soft', '', null, [0.1, 0.9], true]); // no fields yet: Forge's defaults
  assert.deepEqual(autoArgs({ name: 'n', args: [{ label: 'Mode', value: 2, choices: [1, 2, 3] }] }, { ext_n_0: '3' }, 'n'), [3]); // a number choice stays a number
  assert.deepEqual(autoArgs({ name: 'n', args: [{ label: 'Use it', value: false }] }, { ext_n_0: true }, 'n'), [true]); // a plain first switch is a field
  assert.equal(slugOf('Sparse Attention Integrated!'), 'sparse_attention_integrated');
  assert.deepEqual(autoScripts([{ name: 'a b', is_alwayson: true, args: [{ value: 1 }] }, { name: 'a-b', is_alwayson: true, args: [{ value: 1 }] }], []).map(e => e.slug), ['a_b', 'a_b_2']);
}
{ // which detail tools work with which model type
  assert.equal(compat('xl', 'adetailer'), 'ok'); assert.equal(compat('anima', 'adetailer'), 'some'); assert.equal(compat('anima', 'hires'), 'ok');
  for (const a of ['flux', 'krea', 'klein']) assert.deepEqual(['adetailer', 'hires', 'daemon'].map(t => compat(a, t)), ['bad', 'bad', 'ok']);
  assert.equal(compat('qwen', 'adetailer'), 'bad'); assert.equal(compat('zit', 'adetailer'), ''); assert.equal(compat('', 'hires'), ''); assert.equal(compat('wan', 'adetailer'), '');
  assert.equal(worksWith('adetailer', a => a), 'Works with: sd, xl, and usually anima. Not with flux, krea, klein, qwen.');
  assert.equal(worksWith('hires', a => a), 'Works with: sd, xl, anima. Not with flux, krea, klein.');
  assert.equal(worksWith('daemon', a => a), 'Works with: every model type.');
}
{ // broken-picture check: real pictures shrunk to 192 px by shrink() (test-pictures.json: RGB, deflated) and made-up ones
  const pics = JSON.parse(fs.readFileSync(new URL('./test-pictures.json', import.meta.url), 'utf8')), rgba = (rgb, n) => { const p = new Uint8Array(n * 4).fill(255); for (let i = 0; i < n; i++) p.set(rgb.subarray(i * 3, i * 3 + 3), i * 4); return p; };
  const look = {}, st = {};
  for (const [k, { w, h, rgb }] of Object.entries(pics)) { const p = rgba(zlib.inflateSync(Buffer.from(rgb, 'base64')), w * h); look[k] = brokenLook(p, w, h); st[k] = pictureStats(p, w, h); }
  assert.equal(look['glitter-15-real-insta-sofa-v2'], 'glitter'); assert.ok(st['glitter-15-real-insta-sofa-v2'].glitter > .125); // the faintest of 6 glitter ones (.130-.234)
  assert.equal(look['rainbow-badjpg-2'], 'rainbow'); assert.ok(st['rainbow-badjpg-2'].dC > 55); // rainbow ones: dC 55-80, 1.5-1.75 × dY
  assert.equal(look['good-v2-09-c1'], ''); assert.ok(st['good-v2-09-c1'].glitter < .09); // holographic cosplay: the most glitter-like of 40 good ones (next: .02)
  assert.equal(look['good-03-anime-cyberpunk-rider'], ''); assert.ok(st['good-03-anime-cyberpunk-rider'].dC < 34); // rain and neon: the most colorful edges of 40 good ones
  const fill = (w, h, f) => { const p = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.set([...f(x, y), 255], (y * w + x) * 4); return p; };
  assert.equal(brokenLook(fill(192, 128, () => [0, 0, 0]), 192, 128), 'black');
  assert.equal(brokenLook(fill(192, 128, (x, y) => [(x * y) % 4, 0, 1]), 192, 128), 'black'); // nearly black
  assert.equal(brokenLook(fill(192, 128, (x, y) => (x * 7 + y * 13) % 97 ? [3, 4, 12] : [255, 250, 235]), 192, 128), ''); // a starry night
  assert.equal(brokenLook(fill(192, 128, () => [128, 128, 128]), 192, 128), ''); // one flat color
  const flat = [[230, 40, 40], [40, 200, 60], [40, 80, 230], [250, 220, 40], [240, 120, 200], [60, 210, 220]];
  assert.equal(brokenLook(fill(192, 128, (x, y) => flat[(Math.floor(x / 24) + Math.floor(y / 32)) % 6]), 192, 128), ''); // flat cartoon colors
  assert.equal(brokenLook(fill(192, 128, (x, y) => flat[(x * 5 + y * 3 + ((x * y) >> 2)) % 6]), 192, 128), 'rainbow'); // per-pixel color noise
  const big = shrink(fill(1248, 1824, (x, y) => [x % 2 ? 200 : 100, y >= 912 ? 255 : 0, 7]), 1248, 1824); // 6.5 × 9.5 pixels per square: an average
  assert.deepEqual([big.w, big.h, ...big.px.slice(0, 4), big.px[(191 * 131) * 4 + 1]], [131, 192, 150, 0, 7, 255, 255]);
  const small = shrink(fill(64, 48, () => [60, 60, 60]), 64, 48); assert.deepEqual([small.w, small.h, small.px[0]], [64, 48, 60]); // never made bigger
}
{ // Renaming a model file (models.mjs, public/rename.mjs, server.mjs forgeFix): name rules, sidecars, clashes, undo on failure, what follows
  for (const ch of '<>:"/\\|?*{}') assert.ok(nameProblem(`a${ch}b`), ch);
  for (const n of ['', 'a\x01b', 'a\x7fb', 'con', 'CON', 'nul.v2', 'com1', 'lpt9', '.x', 'x.', ' x', 'x ', 'a'.repeat(151), 5]) assert.ok(nameProblem(n), String(n));
  for (const n of ['Console', 'my.model v2', 'Mika ✿ 春', 'a'.repeat(150)]) assert.equal(nameProblem(n), '', n);
  const ns = ['my.model.v2.safetensors', 'my.model.v2.json', 'my.model.v2.preview.png', 'my.model.v2.civitai.info', 'foo.safetensors', 'foo.json', 'foo.high.safetensors', 'foo.high.json', 'foo.png', 'FOO.TXT', 'foobar.json', 'foo.notes.md'];
  assert.deepEqual(sidecars(ns, 'my.model.v2'), ['my.model.v2.json', 'my.model.v2.preview.png', 'my.model.v2.civitai.info']);
  assert.deepEqual(sidecars(ns, 'foo'), ['foo.json', 'foo.png', 'FOO.TXT']); // not foo.high.*, foobar.json or foo.notes.md
  assert.deepEqual(sidecars(ns, 'foo.high'), ['foo.high.json']);
  // a made-up model folder
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-rn-')), M = path.join(root, 'models');
  const put = r => { const f = path.join(M, ...r.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, r); };
  ['Stable-diffusion/anima.safetensors', 'Stable-diffusion/sub/illu.safetensors', 'Stable-diffusion/sub/illu.png', 'Lora/Mika Test.safetensors', 'Lora/Mika Test.json',
    'Lora/Mika Test.preview.png', 'Lora/Mika Test.civitai.info', 'Lora/Mika Test 2.safetensors', 'Lora/sub/Other.safetensors', 'Lora/twin.safetensors', 'Lora/twin.gguf',
    'Lora/twin.json', 'Lora/taken.json', 'VAE/ae.safetensors', 'text_encoder/qwen.safetensors'].forEach(put);
  const cats = scan(M, path.join(root, 'cache.json')), plan = (rel, name) => planRename(cats, M, rel, name), code = (fn, c) => assert.throws(fn, e => e.code === c && !!e.message);
  const a = plan('Stable-diffusion/anima.safetensors', 'anima v2');
  assert.deepEqual([a.kind, a.was, a.now, a.rel, a.pairs.length, a.to], ['ckpt', 'anima.safetensors', 'anima v2.safetensors', 'Stable-diffusion/anima v2.safetensors', 1, path.join(M, 'Stable-diffusion', 'anima v2.safetensors')]);
  const s = plan('Stable-diffusion/sub/illu.safetensors', 'illu2');
  assert.deepEqual([s.was, s.now, s.pairs.length], ['sub\\illu.safetensors', 'sub\\illu2.safetensors', 2]); // Forge's name for it, and its preview
  const l = plan('Lora/Mika Test.safetensors', 'Mika New');
  assert.deepEqual([l.kind, l.was, l.now, l.pairs.map(([, t]) => path.basename(t)).sort()], ['lora', 'Mika Test', 'Mika New', ['Mika New.civitai.info', 'Mika New.json', 'Mika New.preview.png', 'Mika New.safetensors']]);
  assert.equal(plan('Lora/twin.safetensors', 'twin2').pairs.length, 1); // twin.gguf too: whose twin.json is it? Neither moves
  const v = plan('VAE/ae.safetensors', 'flux ae'); assert.deepEqual([v.kind, v.was, v.now], ['vae', 'ae.safetensors', 'flux ae.safetensors']);
  code(() => plan('Lora/Mika Test.safetensors', 'Mika Test 2'), 409); // that file is there
  code(() => plan('Lora/Mika Test.safetensors', 'taken'), 409); // its .json would land on taken.json
  code(() => plan('Lora/Mika Test.safetensors', 'other'), 409); // Lora\sub\Other: Forge names LoRAs by stem
  code(() => plan('text_encoder/qwen.safetensors', 'ae'), 409); // VAEs and text encoders share one list
  const dl = planDelete(cats, M, 'Lora/Mika Test.safetensors');
  assert.deepEqual([dl.kind, path.basename(dl.file), dl.sides.map(x => path.basename(x)).sort()], ['lora', 'Mika Test.safetensors', ['Mika Test.civitai.info', 'Mika Test.json', 'Mika Test.preview.png']]);
  assert.deepEqual(planDelete(cats, M, 'Lora/twin.safetensors').sides, []); // twin.json stays: twin.gguf may need it
  assert.equal(planDelete(cats, M, 'Stable-diffusion/sub/illu.safetensors').sides.length, 1); // its preview
  code(() => planDelete(cats, M, 'Lora/nope.safetensors'), 404);
  code(() => plan('Lora/nope.safetensors', 'x'), 404); code(() => plan('../x.safetensors', 'x'), 404);
  // merging: the request becomes paths from the scan and a new name in Stable-diffusion
  const mg = o => planMerge(cats, M, { a: 'Stable-diffusion/anima.safetensors', b: 'Stable-diffusion/sub/illu.safetensors', method: 'sum', m: 0.3, name: '', ...o });
  const g = mg({});
  assert.deepEqual([path.basename(g.a), path.basename(g.b), g.c, g.name, g.out], ['anima.safetensors', 'illu.safetensors', '', '0.7(anima) + 0.3(illu)', path.join(M, 'Stable-diffusion', '0.7(anima) + 0.3(illu).safetensors')]);
  const gd = mg({ method: 'diff', c: 'Stable-diffusion/anima.safetensors', m: '1' }); assert.deepEqual([gd.name, path.basename(gd.c), gd.m], ['anima + 1(illu - anima)', 'anima.safetensors', 1]);
  assert.equal(mg({ name: ' mine ' }).name, 'mine');
  code(() => mg({ name: 'ANIMA' }), 409); // that checkpoint is there already (whatever the case)
  code(() => mg({ b: '' }), 400); code(() => mg({ method: 'diff' }), 400); code(() => mg({ m: 2 }), 400); code(() => mg({ m: 'x' }), 400); code(() => mg({ method: 'avg' }), 400);
  code(() => mg({ a: 'Lora/Mika Test.safetensors' }), 404); code(() => mg({ b: '../anima.safetensors' }), 404); code(() => mg({ name: 'a/b' }), 400); code(() => mg({ name: 'x'.repeat(151) }), 400);
  code(() => plan('Lora/Mika Test.safetensors', 'Mika Test'), 400); code(() => plan('Lora/Mika Test.safetensors', 'a/b'), 400);
  code(() => planRename({ x: { kind: 'lora', rel: 'Lora/a.safetensors' } }, 'C:\\' + 'd'.repeat(100), 'Lora/a.safetensors', 'b'.repeat(150), () => ['a.safetensors', 'a.civitai.info']), 400); // path too long
  // the files: case only, a sidecar target that turns up meanwhile (all goes back), then for real
  renameFiles(plan('Stable-diffusion/anima.safetensors', 'Anima').pairs);
  assert.ok(fs.readdirSync(path.join(M, 'Stable-diffusion')).includes('Anima.safetensors'));
  const before = fs.readdirSync(path.join(M, 'Lora')).sort(), late = path.join(M, 'Lora', 'Mika New.preview.png');
  assert.throws(() => renameFiles(l.pairs, f => f === late || fs.existsSync(f)), e => e.code === 'EEXIST');
  assert.deepEqual(fs.readdirSync(path.join(M, 'Lora')).sort(), before);
  renameFiles(l.pairs);
  assert.deepEqual(fs.readdirSync(path.join(M, 'Lora')).filter(n => n.startsWith('Mika')).sort(), ['Mika New.civitai.info', 'Mika New.json', 'Mika New.preview.png', 'Mika New.safetensors', 'Mika Test 2.safetensors']);
  assert.equal(fs.readFileSync(path.join(M, 'Lora', 'Mika New.json'), 'utf8'), 'Lora/Mika Test.json');
  // the Kelvin sign: JS lower-cases it to k, NTFS keeps the two names apart. A "case-only" rename must never land on the other file
  const kel = 'Koala.safetensors', L = n => path.join(M, 'Lora', n);
  fs.writeFileSync(L(kel), 'kelvin'); fs.writeFileSync(L('koala.safetensors'), 'other');
  assert.ok(sameFile(L('koala.safetensors'), L('KOALA.safetensors'))); // one file, two spellings: a case-only rename may go ahead
  if (fs.readdirSync(path.join(M, 'Lora')).includes(kel)) { // two files on this drive
    assert.equal(sameFile(L(kel), L('koala.safetensors')), false);
    assert.throws(() => renameFiles([[L(kel), L('koala.safetensors')]]), e => e.code === 'EEXIST');
    assert.equal(fs.readFileSync(L('koala.safetensors'), 'utf8'), 'other'); assert.equal(fs.readFileSync(L(kel), 'utf8'), 'kelvin');
    code(() => planRename(scan(M, path.join(root, 'cache.json')), M, 'Lora/' + kel, 'koala'), 409);
  }
  // a file that can't be put back: one error naming what is now called what, and the first error as its cause
  const busy = (x, y) => { if (x === 'd/B' || y === 'd/A') throw Object.assign(new Error('busy'), { code: 'EBUSY' }); };
  assert.throws(() => renameFiles([['d/A', 'd/A2'], ['d/B', 'd/B2']], () => false, busy), e => e.code === 'ROLLBACK' && /A2 \(was A\)/.test(e.message) && e.cause.code === 'EBUSY');
  // a junction inside Lora (Forge follows it): a LoRA in there still counts for the name check
  const away = path.join(root, 'away'); fs.mkdirSync(away); fs.writeFileSync(path.join(away, 'Deep.safetensors'), 'x');
  fs.symlinkSync(away, L('linked'), 'junction');
  const jc = scan(M, path.join(root, 'cache2.json'));
  assert.ok(Object.values(jc).some(c => c.rel === 'Lora/linked/Deep.safetensors'));
  code(() => planRename(jc, M, 'Lora/Mika New.safetensors', 'deep'), 409);
  fs.rmSync(root, { recursive: true });
  // what names the file: LoRA tags (weight and further parts kept), card LoRA fields, checkpoints, VAE / text encoder lists
  const lr = { kind: 'lora', was: 'Mika Test', now: 'Mika $& New' };
  const txt = '<lora:Mika Test>, <lora:Mika Test:0.8:lbw=1>, <LORA:Mika Test:1>, <lora:Mika Test 2:1>, <lora:mika test:1>, <lora: Mika Test :0.5>, Mika Test';
  assert.deepEqual(findLoras(renameLoras(txt, lr.was, lr.now)).map(t => [t.name, t.weight, t.rest]),
    [['Mika $& New', undefined, ''], ['Mika $& New', '0.8', ':lbw=1'], ['Mika $& New', '1', ''], ['Mika Test 2', '1', ''], ['mika test', '1', ''], [' Mika $& New ', '0.5', '']]);
  assert.ok(renameLoras(txt, lr.was, lr.now).endsWith(', Mika Test')); // words outside a tag stay
  const presets = [{ name: 'p', checkpoint: 'sub/ILLU.safetensors', hrCheckpoint: 'Use same checkpoint', refinerCheckpoint: 'sub\\illu.safetensors', prompt: 'x, <lora:Mika Test:0.8>', modules: ['ae.safetensors', 'qwen.safetensors'], hrModules: ['AE.safetensors'] }];
  const cards = [{ name: 'Mika Test', trigger: 'mika', types: { anima: { lora: 'Mika Test', weight: 1 }, xl: { lora: 'Mika Test 2', weight: 1 } }, outfits: [{ name: 'o', text: '<lora:Mika Test:0.4>, dress' }] }];
  const frozen = JSON.stringify([presets, cards]);
  const ck = renameIn(presets, { kind: 'ckpt', was: 'sub\\illu.safetensors', now: 'sub\\illu v2.safetensors' })[0];
  assert.deepEqual([ck.checkpoint, ck.hrCheckpoint, ck.refinerCheckpoint, ck.prompt], ['sub\\illu v2.safetensors', 'Use same checkpoint', 'sub\\illu v2.safetensors', 'x, <lora:Mika Test:0.8>']);
  const md = renameIn(presets, { kind: 'vae', was: 'ae.safetensors', now: 'flux ae.safetensors' })[0];
  assert.deepEqual([md.modules, md.hrModules, md.checkpoint], [['flux ae.safetensors', 'qwen.safetensors'], ['flux ae.safetensors'], 'sub/ILLU.safetensors']);
  const lc = renameIn(cards, lr)[0], lp = renameIn(presets, lr)[0];
  assert.deepEqual([lc.name, lc.types.anima.lora, lc.types.xl.lora, lc.outfits[0].text, lp.prompt, lp.checkpoint], ['Mika Test', 'Mika $& New', 'Mika Test 2', '<lora:Mika $& New:0.4>, dress', 'x, <lora:Mika $& New:0.8>', 'sub/ILLU.safetensors']);
  assert.equal(JSON.stringify([presets, cards]), frozen); // copies: the input is never changed
  // Forge's settings that name it
  assert.deepEqual(forgeFix({ sd_model_checkpoint: 'sub\\illu.safetensors [abc123ef]', forge_checkpoint_xl: 'sub/ILLU.safetensors', forge_checkpoint_anima: 'anima.safetensors', other: 'sub\\illu.safetensors' },
    { kind: 'ckpt', was: 'sub\\illu.safetensors', now: 'sub\\illu v2.safetensors' }), { sd_model_checkpoint: 'sub\\illu v2.safetensors', forge_checkpoint_xl: 'sub\\illu v2.safetensors' });
  const from = 'C:\\F\\models\\VAE\\ae.safetensors', to = 'C:\\F\\models\\VAE\\flux ae.safetensors';
  assert.deepEqual(forgeFix({ forge_additional_modules: ['c:/f/models/vae/AE.safetensors', 'C:\\F\\models\\text_encoder\\q.safetensors'], forge_additional_modules_flux: ['C:\\F\\models\\VAE\\ae.safetensors'], forge_additional_modules_xl: [], forge_preset: 'ae.safetensors' },
    { kind: 'vae', was: 'ae.safetensors', now: 'flux ae.safetensors', from, to }), { forge_additional_modules: ['c:/f/models/vae/flux ae.safetensors', 'C:\\F\\models\\text_encoder\\q.safetensors'], forge_additional_modules_flux: ['C:\\F\\models\\VAE\\flux ae.safetensors'] });
  assert.deepEqual(forgeFix({ sd_model_checkpoint: 'x', forge_additional_modules: [from] }, { kind: 'lora', was: 'x', now: 'y', from, to }), {});
}
// Gallery filters: model, LoRA tags in the prompt, mode, shape, date; all must hold
{
  const now = new Date(2026, 5, 15, 14), at = (d, h = 9) => new Date(2026, 5, d, h).toISOString(), sizeOf = h => h.w ? [h.w, h.h] : null;
  const hs = [
    { model: 'a\\Illu.safetensors [abc123ef]', prompt: '1girl, <lora:Mika:0.8>, <LORA:mika:0.5>, <lora:Glow v2 :1>', mode: 'txt2img', w: 832, h: 1216, time: at(15) },
    { model: 'a\\Illu.safetensors', prompt: 'cat', w: 1216, h: 832, time: at(9), mode: 'img2img' },
    { model: 'Flux.safetensors', prompt: '<lora:Glow v2:.6> sky', mode: 'video', w: 1024, h: 1024, time: at(16, 23) },
    { prompt: 'old entry', time: at(1) }, // no model, no mode, no size
  ];
  const ids = f => hs.map((h, i) => GF.match(h, { ...GF.BLANK, ...f }, sizeOf(h), now) ? i : -1).filter(i => i >= 0);
  assert.deepEqual(ids({}), [0, 1, 2, 3]); assert.equal(GF.active(GF.BLANK), 0); assert.equal(GF.active({ ...GF.BLANK, lora: 'x', date: 'week' }), 2);
  assert.equal(GF.modelOf(hs[0]), 'a\\Illu.safetensors'); // Forge's [hash] is not part of the name
  assert.deepEqual(GF.loraNames(hs[0]), ['Mika', 'Glow v2']); // once per name, any case, spaces trimmed
  assert.deepEqual(ids({ model: 'a\\Illu.safetensors' }), [0, 1]); assert.deepEqual(ids({ model: 'nope' }), []);
  assert.deepEqual(ids({ lora: 'mika' }), [0]); assert.deepEqual(ids({ lora: 'glow v2' }), [0, 2]);
  assert.deepEqual(ids({ mode: 'txt2img' }), [0, 3]); assert.deepEqual(ids({ mode: 'video' }), [2]); // an old entry is text to image
  assert.deepEqual([GF.shapeOf([832, 1216]), GF.shapeOf([1216, 832]), GF.shapeOf([1024, 1000]), GF.shapeOf(null)], ['portrait', 'landscape', 'square', '']);
  assert.deepEqual(ids({ shape: 'portrait' }), [0]); assert.deepEqual(ids({ shape: 'square' }), [2]); // no stored size: in no shape
  assert.deepEqual(ids({ date: 'today' }), [0, 2]); assert.deepEqual(ids({ date: 'week' }), [0, 1, 2]); assert.deepEqual(ids({ date: 'month' }), [0, 1, 2, 3]);
  assert.deepEqual(ids({ lora: 'glow v2', date: 'today', mode: 'video' }), [2]); assert.deepEqual(ids({ lora: 'mika', mode: 'video' }), []);
  assert.equal(GF.since('week', now), new Date(2026, 5, 9).getTime()); assert.equal(GF.since('', now), 0);
  assert.equal(GF.match({ time: 'not a date' }, { ...GF.BLANK, date: 'month' }, null, now), false);
  const t = GF.tally(hs, sizeOf);
  assert.deepEqual([...t.model], [['a\\Illu.safetensors', { label: 'a\\Illu.safetensors', n: 2 }], ['Flux.safetensors', { label: 'Flux.safetensors', n: 1 }]]);
  assert.deepEqual([...t.lora].map(([k, x]) => [k, x.label, x.n]), [['mika', 'Mika', 1], ['glow v2', 'Glow v2', 2]]);
  assert.deepEqual([...t.mode].map(([k, x]) => [k, x.n]), [['txt2img', 2], ['img2img', 1], ['video', 1]]);
  assert.deepEqual([...t.shape].map(([k, x]) => [k, x.n]), [['portrait', 1], ['landscape', 1], ['square', 1]]);
  // by character: the cards a picture shows (h.chars, or what the page worked out), outfit and expression of that character
  const who = [[{ id: 'm', name: 'Mika', outfit: 'School' }], [{ id: 'm', name: 'Mika', expression: 'Smile' }, { id: 'g', name: 'Glow' }], [], []];
  const wid = f => hs.map((h, i) => GF.match(h, { ...GF.BLANK, ...f }, sizeOf(h), now, who[i]) ? i : -1).filter(i => i >= 0);
  assert.deepEqual(wid({ char: 'm' }), [0, 1]); assert.deepEqual(wid({ char: 'm', outfit: 'School' }), [0]); assert.deepEqual(wid({ char: 'm', expr: 'Smile' }), [1]);
  assert.deepEqual(wid({ char: 'g', outfit: 'School' }), []); assert.deepEqual(wid({ char: 'x' }), []);
  assert.ok(GF.match({ ...hs[3], chars: [{ id: 'm', name: 'Mika' }] }, { ...GF.BLANK, char: 'm' }, null, now)); assert.ok(!GF.match(hs[3], { ...GF.BLANK, char: 'm' }, null, now)); // default: h.chars
  const tc = GF.tally(hs, sizeOf, h => who[hs.indexOf(h)], 'm');
  assert.deepEqual([...tc.char].map(([k, x]) => [k, x.label, x.n]), [['m', 'Mika', 2], ['g', 'Glow', 1]]);
  assert.deepEqual([...tc.outfit].map(([k, x]) => [k, x.n]), [['School', 1]]); assert.deepEqual([...tc.expr].map(([k, x]) => [k, x.n]), [['Smile', 1]]);
  assert.equal(GF.tally(hs, sizeOf).char.size, 0); assert.equal(GF.active(GF.BLANK), 0);
}
{ // which character cards a prompt shows
  const mika = { id: 'm', name: 'Mika', trigger: 'mika', types: { anima: { lora: 'Mika Anima', weight: 1 }, xl: { lora: 'Mika XL', weight: 0.8 } },
    outfits: [{ name: 'School', text: 'school uniform', alt: { anima: 'She wears a school uniform.' } }, { name: '', text: 'red dress', alt: {} }],
    expressions: [{ name: 'Smile', text: 'smile', alt: {} }, { name: 'Light', text: 'light smile', alt: {} }] };
  const twin = { id: 't', name: 'Twin', trigger: 'twin', types: { xl: { lora: 'Mika XL', weight: 1 } }, outfits: [], expressions: [] };
  const plain = { id: 'p', name: 'Plain', trigger: 'plain girl, freckles', types: { xl: { lora: '', weight: 1 } }, outfits: [], expressions: [] };
  const none = { id: 'n', name: 'None', trigger: '', types: {}, outfits: [], expressions: [] }, cards = [mika, twin, plain, none];
  assert.deepEqual(whoIn('<lora:mika anima:0.8>, 1girl, school uniform, smile', cards), [{ id: 'm', name: 'Mika', outfit: 'School', expression: 'Smile' }]); // a LoRA of any type, any case
  assert.deepEqual(whoIn('<lora:Mika XL:1>, She wears a school uniform., light smile', cards).map(c => [c.id, c.outfit, c.expression]), [['m', 'School', 'Light'], ['t', undefined, undefined]]); // shared LoRA, no trigger: both
  assert.deepEqual(whoIn('<lora:Mika XL:1>, twin, red dress', cards), [{ id: 't', name: 'Twin' }]); // shared LoRA: the trigger settles it
  assert.deepEqual(whoIn('<lora:Mika XL:1>, mika, red dress', cards), [{ id: 'm', name: 'Mika', outfit: 'red dress' }]); // no name: the wording
  assert.deepEqual(whoIn('1girl, plain girl, freckles, light smile', cards), [{ id: 'p', name: 'Plain' }]); // no LoRA: the trigger
  assert.deepEqual(whoIn('mika, smile', cards), []); // a card with a LoRA needs its tag
  assert.deepEqual(whoIn('1girl', cards), []); assert.deepEqual(whoIn('', null), []);
}
// Backups: one name a day, the newest 14 kept; a restore takes the collections and settings, never the gallery or the server's own settings
{
  assert.equal(backupDay(new Date(2026, 0, 5)), '2026-01-05');
  const names = [...Array(16)].map((_, i) => `studio-data-2026-01-${String(i + 1).padStart(2, '0')}.json`);
  assert.deepEqual(backupsToDrop(['notes.txt', 'studio-data-x.json', ...names].reverse()), names.slice(0, 2));
  assert.deepEqual(backupsToDrop(names.slice(0, 14)), []);
  assert.deepEqual(backupsToDrop([...names.slice(2), 'studio-data-2026-01-16-090000.json']), [names[2]]); // a timed one is newer than its day's own
  const cur = { history: [{ file: 'a' }], albums: ['A'], rev: { presets: 3 }, presets: [], prompts: [], characters: [],
    settings: { civitaiKey: 'k', forgeDir: 'C:\\F', background: { kind: 'color' }, saveFolder: 'C:\\Now', autoSave: true } };
  const b = { presets: [{ name: 'Mika' }], prompts: [{ name: 'p' }], characters: [{ id: 'm', name: 'Mika' }], history: [], albums: [],
    settings: { civitaiKey: 'old', civitaiKeySet: true, forgeDir: 'D:\\Old', background: { kind: 'image', file: 'bg-1.png' }, saveFolder: '\\\\server\\share\\[date]', autoSave: false } };
  const r = restoreData(cur, b);
  assert.deepEqual([r.presets, r.prompts, r.characters], [b.presets, b.prompts, b.characters]);
  assert.ok(r.history === cur.history && r.albums === cur.albums && r.rev === cur.rev);
  assert.deepEqual(r.settings, { civitaiKey: 'k', forgeDir: 'C:\\F', background: { kind: 'color' }, saveFolder: 'C:\\Now', autoSave: false }); // network folder: the current one stays
  assert.equal(restoreData(cur, { ...b, settings: { saveFolder: 'D:\\Old\\[date]' } }).settings.saveFolder, 'D:\\Old\\[date]');
  for (const bad of [[], null, { ...b, presets: null }, { ...b, presets: undefined }, { ...b, presets: {} }, { ...b, settings: [] }]) assert.throws(() => restoreData(cur, bad), { code: 400 });
  const books = [{ id: 'k', name: 'Book', pages: [] }]; // manga books come back; a backup from before Manga leaves today's
  assert.deepEqual(restoreData({ ...cur, manga: [] }, { ...b, manga: books }).manga, books);
  assert.deepEqual(restoreData({ ...cur, manga: books }, b).manga, books);
}
// Fix face / hands: the result gets the source's settings text; a picture that came back unchanged is found
{
  const ihdr = (w, h) => { const d = Buffer.alloc(13); d.writeUInt32BE(w); d.writeUInt32BE(h, 4); d[8] = 8; d[9] = 2; return d; };
  const mk = (w, h, v, text) => Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr(w, h)), ...(text ? [chunk('tEXt', Buffer.from('parameters\0' + text, 'latin1'))] : []),
    chunk('IDAT', zlib.deflateSync(Buffer.alloc((w * 3 + 1) * h, v))), chunk('IEND', Buffer.alloc(0))]);
  const a = mk(4, 3, 9, 'old\nSteps: 1, Seed: 1'), text = 'Mika, 笑顔, café\nSteps: 20, Seed: 5, Size: 4x3';
  const b = pngText(a, text);
  assert.deepEqual(await pngChunks(b), { parameters: text });
  assert.deepEqual(pngParts(b).map(p => p.type), ['IHDR', 'iTXt', 'IDAT', 'IEND']);
  assert.ok(pngParts(b).every((p, i, all) => { const at = 8 + all.slice(0, i).reduce((n, q) => n + 12 + q.data.length, 0); return b.readUInt32BE(at + 8 + p.data.length) === zlib.crc32(b.subarray(at + 4, at + 8 + p.data.length)); })); // CRCs
  assert.deepEqual(await pngChunks(pngText(a, '')), {});
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]); assert.equal(pngText(jpg, text), jpg);
  assert.ok(samePixels(a, b) && samePixels(a, mk(4, 3, 9)));
  assert.ok(!samePixels(a, mk(4, 3, 10)) && !samePixels(a, mk(3, 4, 9)) && !samePixels(a, jpg) && !samePixels(jpg, jpg));
  // Import: a PNG's settings and size from its first bytes; only folders on this PC outside Studio's own
  assert.deepEqual(await pngHead(b), { infotext: text, w: 4, h: 3 });
  for (const x of [mk(4, 3, 9), jpg, b.subarray(0, 30), Buffer.alloc(0)]) assert.equal(await pngHead(x), null);
  assert.ok(!importOk('C:\\Studio', 'C:\\Studio') && !importOk('c:\\studio\\unsaved', 'C:\\Studio') && !importOk('\\\\server\\share\\pics', 'C:\\Studio') && !importOk('//server/share', 'C:\\Studio'));
  assert.ok(importOk('C:\\x', 'C:\\Studio') && importOk('C:\\Studio Old', 'C:\\Studio'));
}
{ // Cull: marks in memory, undo steps back through every decision, next skips the decided ones and wraps
  const c = makeCull(5);
  assert.deepEqual(c.counts(), { keep: 0, reject: 0, left: 5 }); assert.equal(c.next(0), 1); assert.equal(c.undo(), -1);
  c.decide(0, 'keep'); c.decide(1, 'reject'); c.decide(2, 'reject');
  assert.equal(c.undo(), 2); assert.deepEqual(c.counts(), { keep: 1, reject: 1, left: 3 });
  assert.equal(c.next(4), 2); assert.equal(c.next(2), 3);
  c.decide(1, 'keep'); assert.equal(c.mark[1], 'keep'); assert.equal(c.undo(), 1); assert.equal(c.mark[1], 'reject'); // a changed mind undone
  for (const i of [2, 3, 4]) c.decide(i, 'keep');
  assert.equal(c.next(0), -1); assert.deepEqual(c.counts(), { keep: 4, reject: 1, left: 0 });
}
{ // Expand: the bigger canvas and the masked new parts, reaching a little into the old picture
  assert.deepEqual(expandPlan(64, 48, { r: 128, b: 128 }), { W: 192, H: 176, x: 0, y: 0, rects: [[52, 0, 140, 176], [0, 36, 192, 140]] });
  assert.deepEqual(expandPlan(832, 1216, { l: 256 }), { W: 1088, H: 1216, x: 256, y: 0, rects: [[0, 0, 288, 1216]] });
  assert.deepEqual(expandPlan(832, 1216, {}), { W: 832, H: 1216, x: 0, y: 0, rects: [] });
  assert.deepEqual(expandPlan(64, 48, { t: 128 }).rects, [[0, 0, 64, 140]]);
}
{ // Describe: the tagger's scores as a prompt, surest first; faces like ^_^ and :d kept as they are, brackets escaped
  const cap = { tag: { long_hair: .9, '1girl': .99, ':d': .5, '^_^': .6, 'ganyu_(genshin_impact)': .7 } };
  assert.equal(tagsToPrompt(cap), '1girl, long hair, ganyu \\(genshin impact\\), ^_^, :d');
  assert.equal(tagsToPrompt(cap, 2), '1girl, long hair');
  for (const x of [{}, { tag: {} }, null, undefined]) assert.equal(tagsToPrompt(x), '');
}
{ // CivitAI new versions: ask, hash and wait are stubs, so nothing goes out
  const V = (id, baseModel, publishedAt, x) => ({ id, baseModel, publishedAt, ...x });
  const vs = [V(1, 'Illustrious', '2026-01-01'), V(2, 'Illustrious', '2026-03-01'), V(5, 'Illustrious', '2026-02-01'), V(3, 'Pony', '2026-05-01'), V(4, 'Illustrious', '2026-06-01', { availability: 'EarlyAccess' })];
  assert.equal(newerOf(vs, 1).id, 2); // two newer: the latest; another base and early access left out
  assert.equal(newerOf(vs, 2), null); assert.equal(newerOf(vs, 99), null);
  assert.equal(newerOf([V(1, 'SDXL 1.0', '2026-01-01'), V(3, 'Pony', '2026-05-01')], 1), null);
  const model = { name: 'Mika style', modelVersions: [{ id: 10, name: 'v1', baseModel: 'Illustrious', publishedAt: '2026-01-01' }, { id: 11, name: 'v2', baseModel: 'Illustrious', publishedAt: '2026-04-01' }] };
  const stub = answers => { const calls = []; return { calls, ask: async p => { calls.push(p); if (answers[p] instanceof Error) throw answers[p]; return answers[p] ?? null; } }; };
  let hashed = 0, waits = 0; const hash = async () => (hashed++, 'abc'), wait = async () => { waits++; }, now = Date.parse('2026-12-03T12:00:00Z');
  const side = { rel: 'Lora/mika.safetensors', file: 'C:\\F\\models\\Lora\\mika.safetensors', size: 10, mtime: 1, side: { modelId: 7, modelVersionId: 10 } };
  const bare = { rel: 'Stable-diffusion/x.safetensors', file: 'C:\\F\\models\\Stable-diffusion\\x.safetensors', size: 5, mtime: 2, side: null };
  // a Studio download's sidecar: no hashing, one model request
  let s = stub({ 'models/7': model }), cache = {};
  await checkUpdates({ files: [side], cache, ask: s.ask, hash, wait, now });
  assert.deepEqual(s.calls, ['models/7']); assert.equal(hashed, 0); assert.equal(cache.checked, now); assert.equal(cache.error, undefined);
  assert.deepEqual(cache.items, { 'lora/mika.safetensors': { modelId: 7, name: 'Mika style', latest: { id: 11, name: 'v2', published: '2026-04-01' } } });
  s = stub({}); await checkUpdates({ files: [side], cache, ask: s.ask, hash, wait, now: now + 36e5 }); // within 20 h: nothing asked, the badge stays
  assert.deepEqual(s.calls, []); assert.ok(cache.items['lora/mika.safetensors']);
  // no sidecar: hashed once, found by its hash, then its model; one wait between the two requests
  s = stub({ 'model-versions/by-hash/ABC': { id: 10, modelId: 7 }, 'models/7': model }); cache = {};
  await checkUpdates({ files: [bare], cache, ask: s.ask, hash, wait, now });
  assert.deepEqual(s.calls, ['model-versions/by-hash/ABC', 'models/7']); assert.equal(hashed, 1); assert.equal(waits, 1); assert.ok(cache.items['stable-diffusion/x.safetensors']);
  s = stub({ 'model-versions/by-hash/ABC': { id: 10, modelId: 7 } }); // the file changed: hashed and asked again
  await checkUpdates({ files: [{ ...bare, mtime: 3 }], cache, ask: s.ask, hash, wait, now: now + 36e5 });
  assert.equal(hashed, 2); assert.deepEqual(s.calls, ['model-versions/by-hash/ABC']);
  // not on CivitAI (404): kept, asked again only after 30 days
  s = stub({}); cache = {};
  await checkUpdates({ files: [bare], cache, ask: s.ask, hash, wait, now });
  assert.equal(cache.files[bare.file.toLowerCase()].ver, null); assert.deepEqual(cache.items, {});
  await checkUpdates({ files: [bare], cache, ask: s.ask, hash, wait, now: now + 29 * 864e5 }); assert.equal(s.calls.length, 1);
  await checkUpdates({ files: [bare], cache, ask: s.ask, hash, wait, now: now + 31 * 864e5 }); assert.equal(s.calls.length, 2);
  // an error on the second request ends the run and keeps what the first learned
  s = stub({ 'model-versions/by-hash/ABC': { id: 10, modelId: 7 }, 'models/7': Object.assign(new Error('CivitAI 429: slow down'), { status: 429 }) }); cache = {};
  await checkUpdates({ files: [bare], cache, ask: s.ask, hash, wait, now });
  assert.equal(cache.error, 'CivitAI 429: slow down'); assert.deepEqual(cache.files[bare.file.toLowerCase()].ver, { modelId: 7, versionId: 10 }); assert.deepEqual(cache.items, {});
  // the newest is installed already as another file: no badge
  s = stub({ 'models/7': model }); cache = {};
  await checkUpdates({ files: [side, { ...side, rel: 'Lora/mika-v2.safetensors', file: 'C:\\F\\models\\Lora\\mika-v2.safetensors', side: { modelId: 7, modelVersionId: 11 } }], cache, ask: s.ask, hash, wait, now });
  assert.deepEqual(s.calls, ['models/7']); assert.deepEqual(cache.items, {});
  // at most max requests a run, and stopping there is no error
  s = stub({ 'model-versions/by-hash/ABC': { id: 10, modelId: 7 }, 'models/7': model }); cache = {};
  await checkUpdates({ files: [bare], cache, ask: s.ask, hash, wait, now, max: 1 });
  assert.equal(s.calls.length, 1); assert.equal(cache.error, undefined);
}
// The page: ids are unique, every Settings id that code and links use is still there, each Settings tab has its panel
{
  const html = fs.readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), []);
  for (const id of ('settings updNote updNoteText updOpen updClose stabs sAutoSave sFolder sName sReplace sExample sSave sOpen sIncog sIncogForge sIncogPurge sStartup shareExport shareImport shareFile sTags ' +
    'sBg sBgKind sBgColor sBgDrop sBgFit sBgReset sChimeTest sChime sNotify sCivKey sCivSave sCivClear sCivState sForge sForgeRun sForgeWhy sForgeStart sForgeRestart sForgeStop sForgePage ' +
    'sForgeAuto sForgeWebui sOnClose sQuit sOpenAs sForgeExtra sForgeExtraSet sForgeArgs sForgeReveal sForgeLog sShortcut sFound sFoundDir sFoundUse sForgeDir sForgeSet sForgeState ' +
    'sModelScan sModelsSeg sModelsTodo sModelSearch sModelList sVersion sUpd sUpdates sUpdState sUpdCheck sUpdShow sUpdPull sFupdState sFupdCmd sFupdShow sFupdPull sForgeUpd sWelcome sBackups sBackupNow sBackupOpen sCivUpd sCivUpdState sCivUpdCheck gpuMeter gpuLine lbWall lbShare shareDlg shPrompt shNote shMark shGo expDlg expFolder expMark exPing exMark sDiscUrl sDiscSave sDiscClear sDiscState sMarkSave sMarkRemove sMarkExport sMarkPrev sMarkAt').split(' ')) assert.ok(ids.includes(id), `#${id} is gone`);
  const tabs = [...html.matchAll(/<button data-tab="([\w-]+)"/g)].map(m => m[1]), panels = [...html.matchAll(/class="stab" data-tab="([\w-]+)"/g)].map(m => m[1]);
  assert.ok(tabs.length > 1); assert.deepEqual(tabs, panels);
  const secs = [...html.matchAll(/<(?:details|div)[^>]* data-sec="([^"]+)"/g)].map(m => m[1]).filter(s => s !== 'uniqueId'); // uniqueId: the how-to comment
  assert.equal(new Set(secs).size, secs.length);
}
// argDirs: Forge's own extra model folders
{
  const { argDirs } = await import('./server.mjs');
  assert.deepEqual(argDirs('--xformers --ckpt-dirs "D:/My Models/SD" --lora-dirs=E:/Lora --lora-dir F:/L2'), [['D:/My Models/SD', 'ckpt'], ['E:/Lora', 'lora'], ['F:/L2', 'lora']]);
  assert.deepEqual(argDirs('--ckpt-dirs --api'), []);
  assert.deepEqual(argDirs(''), []);
  // scan: an extra folder's files get their full path as rel, Forge's own keep the short one
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xdir-')), far = path.join(root, 'far'), mdl = path.join(root, 'models');
  fs.mkdirSync(far); fs.mkdirSync(path.join(mdl, 'Lora'), { recursive: true });
  fs.writeFileSync(path.join(far, 'a.safetensors'), 'x'); fs.writeFileSync(path.join(mdl, 'Lora', 'b.safetensors'), 'x');
  const cats = Object.values(scan(mdl, path.join(root, 'c.json'), [[far, 'ckpt'], [path.join(mdl, 'Lora'), 'lora']]));
  assert.deepEqual(cats.map(c => [c.kind, c.rel]).sort(), [['ckpt', path.join(far, 'a.safetensors').replace(/\\/g, '/')], ['lora', 'Lora/b.safetensors']]);
  fs.rmSync(root, { recursive: true });
}
// lorapick.js: a LoRA in and out of the prompt, with the tags the user chose for it
{
  const { hasLora, loraText, removeLoraText, loraWords, prefKey } = await import('./public/lorapick.js');
  assert.equal(prefKey(' My LoRA '), 'my lora');
  assert.deepEqual(loraWords({ trig: 'ganyu, blue hair\nhorns', tags: ['horns', 'bell'] }), ['ganyu', 'blue hair', 'horns', 'bell']);
  assert.ok(hasLora('1girl, <lora:Ganyu_v2:0.8>, smile', 'ganyu_v2')); assert.ok(hasLora('<lora:ganyu_v2>', 'ganyu_v2')); assert.ok(!hasLora('<lora:ganyu_v2b:1>', 'ganyu_v2'));
  assert.equal(loraText('ganyu_v2', 0.8), '<lora:ganyu_v2:0.8>, ');
  assert.equal(loraText('ganyu_v2', 1, { tags: ['ganyu', 'blue hair'], extra: 'horns, bell' }), '<lora:ganyu_v2:1>, ganyu, blue hair, horns, bell, ');
  assert.equal(removeLoraText('1girl, <lora:ganyu_v2:0.8>, ganyu, blue hair, smile', 'ganyu_v2', ['ganyu', 'blue hair']), '1girl, smile');
  assert.equal(removeLoraText('<lora:ganyu_v2:0.8>, ganyu, smile\nmasterpiece', 'ganyu_v2', ['ganyu']), 'smile\nmasterpiece');
  assert.equal(removeLoraText('smile, <lora:Ganyu_v2:1>', 'ganyu_v2'), 'smile'); // case apart, trailing comma gone
  assert.equal(removeLoraText('a, (ganyu:1.2), b', 'x', ['ganyu']), 'a, (ganyu:1.2), b'); // only whole parts
}
// poses.js: a second click on a pose takes it out
{
  const { hasPiece, removePiece } = await import('./public/poses.js');
  assert.ok(hasPiece('1girl, sitting, hands on own knees, smile', 'sitting, hands on own knees')); // every tag of the pose is there
  assert.ok(!hasPiece('1girl, sitting, smile', 'sitting, hands on own knees'));
  assert.ok(hasPiece('1girl, Sitting, smile', 'sitting'));
  assert.ok(hasPiece('1girl, {sitting|standing}, smile', 'standing'));
  assert.equal(removePiece('1girl, sitting, hands on own knees, smile', 'sitting, hands on own knees'), '1girl, smile');
  assert.equal(removePiece('1girl, smile, standing, hand on own hip, smile', 'standing, hand on own hip, smile'), '1girl, smile'); // the user's own smile stays
  assert.equal(removePiece('sitting, smile', 'sitting'), 'smile');
  assert.equal(removePiece('she sits on a bench', 'she sits on a bench'), '');
}
// explain.js: the settings check names what spoils a picture, worst first, two at most
{
  const { checkSettings, WHY } = await import('./public/explain.js');
  const ok = { arch: 'xl', checkpoint: 'wai.safetensors', cfg: 5, steps: 28, width: 832, height: 1216, hr: false, hrDenoise: 0.4, clipSkip: 2 };
  assert.deepEqual(checkSettings(ok), []);
  assert.deepEqual(checkSettings({ ...ok, cfg: 15 }).map(x => x.id), ['cfg']);
  assert.deepEqual(checkSettings({ ...ok, cfg: 15 })[0].fix, { cfg: 5 });
  assert.deepEqual(checkSettings({ ...ok, arch: 'sd', cfg: 15, width: 512, height: 768 })[0].fix, { cfg: 7 });
  assert.deepEqual(checkSettings({ ...ok, arch: 'flux', cfg: 5 }).map(x => x.id), ['dcfg']);
  assert.deepEqual(checkSettings({ ...ok, checkpoint: 'juggernaut-lightning.safetensors' }).map(x => x.id), ['fast']);
  assert.deepEqual(checkSettings({ ...ok, checkpoint: 'sdxl-turbo.safetensors', steps: 6, cfg: 1.5 }), []);
  assert.deepEqual(checkSettings({ ...ok, steps: 5 }).map(x => x.id), ['steps']);
  assert.deepEqual(checkSettings({ ...ok, steps: 80 }).map(x => x.id), ['many']);
  assert.deepEqual(checkSettings({ ...ok, width: 512, height: 768 })[0], { id: 'small', msg: checkSettings({ ...ok, width: 512, height: 768 })[0].msg, fix: { width: 1024, height: 1536 }, label: 'Use 1024×1536' });
  assert.deepEqual(checkSettings({ ...ok, width: 512, height: 768 }, 'img2img'), []); // the start image sets the size
  assert.deepEqual(checkSettings({ ...ok, arch: 'sd', width: 1024, height: 1536 })[0].fix, { width: 640, height: 960, hr: true });
  assert.deepEqual(checkSettings({ ...ok, arch: 'sd', width: 1024, height: 1536, hr: true }), []);
  assert.deepEqual(checkSettings({ ...ok, hr: true, hrDenoise: 0.8 }).map(x => x.id), ['hrdn']);
  assert.deepEqual(checkSettings({ ...ok, hr: true, hrDenoise: 0.8 }, 'img2img'), []);
  assert.deepEqual(checkSettings({ ...ok, clipSkip: 4 }).map(x => x.id), ['clip']);
  assert.deepEqual(checkSettings({ ...ok, arch: '', cfg: 15, steps: 3, clipSkip: 5 }).map(x => x.id), ['cfg', 'steps']); // worst first, two at most
  assert.deepEqual(checkSettings({ ...ok, cfg: 30, steps: 2 }, 'video'), []);
  assert.deepEqual(checkSettings({ ...ok, arch: 'zit', cfg: 1, steps: 9 }), [], 'few-step types are not "too few steps"');
  const { recommendFor } = await import('./public/explain.js');
  assert.equal(recommendFor('krea', 'Lox Krea 2 V5').steps, 8); assert.equal(recommendFor('krea', 'Krea-2-Raw').cfg, 3.5);
  assert.equal(recommendFor('qwen', 'qwen-image-lightning').steps, 8); assert.equal(recommendFor('xl', 'waifu').shift, undefined); assert.equal(recommendFor('wan'), undefined);
  for (const [k, w] of Object.entries(WHY)) assert.ok(w.name && w.what && w.range, k);
}
// ---- danbooru.mjs / danbooru.js ----
{
  assert.equal(dbUrl('https://danbooru.donmai.us/posts.json'), true);
  assert.equal(dbUrl('https://cdn.donmai.us/original/ab/cd/abcd.jpg'), true);
  assert.equal(dbUrl('http://danbooru.donmai.us/x'), false, 'https only');
  assert.equal(dbUrl('https://donmai.us.evil.com/x'), false);
  assert.equal(dbUrl('https://evil.com/?u=danbooru.donmai.us'), false);
  assert.equal(dbUrl('https://user@danbooru.donmai.us/x'), false);
  assert.equal(dbUrl('nope'), false);
  assert.deepEqual(searchFor('1girl', '', true), { tags: '1girl rating:g,s', filter: null, dropped: false });
  assert.deepEqual(searchFor('1girl solo', 'order:score', true), { tags: '1girl solo order:score', filter: ['g', 's'], dropped: false }, 'two tags: rating filtered here');
  assert.deepEqual(searchFor('a b c', '', false), { tags: 'a b', filter: null, dropped: true });
  assert.equal(searchFor('', 'order:rank', false).tags, 'order:rank');
  assert.equal(searchFor('rating:e cat', '', true).tags, 'cat rating:g,s', 'a typed rating is dropped');
  assert.equal(searchFor('cat order:favcount', 'order:score', false).tags, 'cat order:favcount', 'the typed order wins');
  const post = slimPost({ id: 5, preview_file_url: 'p', large_file_url: 'l', file_url: 'f', file_ext: 'png', rating: 's', image_width: 1, image_height: 2, tag_string_general: '1girl smile', tag_string_character: 'ganyu_(genshin_impact)', tag_string_copyright: '', tag_string_artist: 'a', tag_string_meta: '' });
  assert.equal(post.video, false); assert.deepEqual(post.tags.general, ['1girl', 'smile']); assert.deepEqual(post.tags.copyright, []); assert.equal(post.sample, 'l');
  assert.equal(slimPost({ id: 6 }), null, 'no preview: hidden post');
  assert.equal(slimPost({ id: 7, preview_file_url: 'p', file_ext: 'mp4' }).video, true);
  assert.equal(tagsToText(['1girl', 'long_hair', 'ganyu_(genshin_impact)', '^_^', ':d']), '1girl, long hair, ganyu \\(genshin impact\\), ^_^, :d');
  assert.equal(dbMature({ rating: 'q' }), true); assert.equal(dbMature({ rating: 's' }), false);
}
// ---- extinstall.mjs repoFrom / extbrowse.js ----
{
  assert.deepEqual(repoFrom('https://github.com/Owner/some-ext'), { repo: 'Owner/some-ext', folder: 'some-ext', url: 'https://github.com/Owner/some-ext.git', zipPath: '/Owner/some-ext/zip/HEAD' });
  assert.equal(repoFrom('https://github.com/Owner/some-ext.git/').folder, 'some-ext');
  assert.equal(repoFrom('http://github.com/a/b'), null); assert.equal(repoFrom('https://git.mmaker.moe/a/b'), null);
  assert.equal(repoFrom('https://github.com/a/b/tree/main'), null); assert.equal(repoFrom('https://github.com/../x'), null); assert.equal(repoFrom(''), null);
  const items = [{ name: 'Beta', description: 'tags helper', folder: 'beta', tags: ['prompting'], stars: 5, updated: '2025-01-01', present: '' }, { name: 'Alpha', description: '', folder: 'alpha', tags: ['forge-neo', 'tab'], stars: 1, updated: '2024-01-01', present: 'alpha' }, { name: 'Gamma', description: 'video maker', folder: 'gamma', tags: ['animation'], stars: 9, updated: '2026-01-01', present: '' }];
  assert.deepEqual(filterExts(items).map(x => x.name), ['Alpha', 'Gamma', 'Beta'], 'Neo first, then stars');
  assert.deepEqual(filterExts(items, { sort: 'stars' }).map(x => x.name), ['Gamma', 'Beta', 'Alpha']);
  assert.deepEqual(filterExts(items, { sort: 'updated' }).map(x => x.name), ['Gamma', 'Beta', 'Alpha']);
  assert.deepEqual(filterExts(items, { show: 'in' }).map(x => x.name), ['Alpha']); assert.deepEqual(filterExts(items, { show: 'out', sort: 'name' }).map(x => x.name), ['Beta', 'Gamma']);
  assert.deepEqual(filterExts(items, { query: 'VIDEO' }).map(x => x.name), ['Gamma']); assert.deepEqual(filterExts(items, { tag: 'tab' }).map(x => x.name), ['Alpha']);
  const g = groupExts([{ name: 'A', folder: 'adetailer', present: '' }, { name: 'B', folder: 'beta', present: 'beta' }, { name: 'C', folder: 'gamma', present: '' }]);
  assert.deepEqual(g.map(([t, l]) => [t, l.map(x => x.name)]), [['Installed', ['B']], ['Popular', ['A']], ['Everything else', ['C']]], 'sections: installed, popular, the rest');
  assert.deepEqual(groupExts([{ name: 'A', folder: 'adetailer', present: '' }], { query: 'x' }).map(([t]) => t), [''], 'a search: one flat list');
  assert.deepEqual(toggled(['a', 'B'], 'b', true), ['a']); assert.deepEqual(toggled(['a'], 'b', false), ['a', 'b']); assert.deepEqual(toggled(['a', 'b'], 'B', false), ['a', 'b'], 'not twice');
}
// ---- suggest.js ----
{
  assert.deepEqual(lastTags('1girl, (long hair:1.2), <lora:x:1>, ganyu \\(genshin impact\\)\nsmile'), ['long_hair', 'ganyu_(genshin_impact)', 'smile']);
  assert.deepEqual(lastTags(''), []); assert.deepEqual(lastTags('a, b, a, c', 2), ['b', 'c'], 'repeats count once, in order');
  const L1 = [{ t: 'blue_eyes', cat: 0, f: .5 }, { t: 'smile', cat: 0, f: .4 }, { t: 'highres', cat: 5, f: .9 }, { t: 'some_artist', cat: 1, f: .3 }];
  const L2 = [{ t: 'blue_eyes', cat: 0, f: .2 }, { t: 'hat', cat: 0, f: .3 }];
  assert.deepEqual(rankRelated([L1, L2], new Set(['smile'])).map(x => x.t), ['blue_eyes', 'hat'], 'summed, prompt tags and artist/meta left out');
  assert.deepEqual(rankRelated([L1], new Set(), 1).map(x => x.t), ['blue_eyes']);
}
// ---- recipe.js / modelnotes.js / civitai.mjs notesFrom ----
{
  assert.deepEqual(recipeSteps({ recFace: true, recUp: true }), ['face', 'up']); assert.deepEqual(recipeSteps({}), []); assert.deepEqual(recipeSteps(null), []);
  assert.equal(recipeLabel({ recHands: true, recCut: true }), 'Fix hands → Remove background');
  assert.deepEqual(splitSampler('DPM++ 2M Karras'), { sampler: 'DPM++ 2M', scheduler: 'Karras' }); assert.deepEqual(splitSampler('Euler a'), { sampler: 'Euler a' }); assert.deepEqual(splitSampler(null), { sampler: '' });
  assert.deepEqual(applyPatch({ sampler: 'DPM++ 2M Karras', steps: 28, cfg: 5, clip: 2 }, ['Euler a', 'DPM++ 2M'], ['Automatic', 'Karras']), { sampler: 'DPM++ 2M', scheduler: 'Karras', steps: 28, cfg: 5, clipSkip: 2 });
  assert.deepEqual(applyPatch({ sampler: 'Weird', steps: 0, cfg: null }, ['Euler a'], []), {}, 'nothing this Forge has');
  // ComfyUI-style names from CivitAI
  assert.deepEqual(applyPatch({ sampler: 'er_sde_simple', steps: 12, cfg: 1 }, ['Euler', 'ER SDE'], ['Automatic', 'Simple']), { sampler: 'ER SDE', scheduler: 'Simple', steps: 12, cfg: 1 });
  assert.deepEqual(applyPatch({ sampler: 'euler_ancestral' }, ['Euler', 'Euler a'], []), { sampler: 'Euler a' });
  assert.deepEqual(applyPatch({ sampler: 'dpmpp_2m_sde_gpu_sgm_uniform' }, ['DPM++ 2M', 'DPM++ 2M SDE'], ['SGM Uniform']), { sampler: 'DPM++ 2M SDE', scheduler: 'SGM Uniform' });
  const v = { id: 9, modelId: 4, name: 'v2', baseModel: 'Illustrious', trainedWords: ['x'], model: { name: 'Thing' }, images: [{ meta: { sampler: 'Euler a', steps: 28, cfgScale: 5 } }, { meta: { sampler: 'Euler a', steps: 30, cfgScale: 5, 'Clip skip': 2 } }, { meta: { sampler: 'DDIM', steps: 28 } }, {}] };
  assert.deepEqual(notesFrom(v), { name: 'Thing', version: 'v2', base: 'Illustrious', words: ['x'], url: 'https://civitai.com/models/4?modelVersionId=9', sampler: 'Euler a', steps: 28, cfg: 5, clip: 2, n: 3 });
  assert.deepEqual(creatorOf({ ...v, model: { ...v.model, type: 'Checkpoint' } }), { creator: { sampler: 'Euler a', steps: 28, cfg: 5, clip: 2 } }); assert.deepEqual(creatorOf({ ...v, model: { type: 'LORA' } }), {});
  assert.deepEqual(firstSettings({ sampler: 'Euler', scheduler: 'Beta', steps: 8, cfg: 1, shift: 1.15, width: 832 }, { sampler: 'er_sde_simple', steps: 12 }, ['Euler', 'ER SDE'], ['Beta', 'Simple']),
    { sampler: 'ER SDE', scheduler: 'Simple', steps: 12, cfg: 1, shift: 1.15 }, 'the creator wins, the type fills the rest, never the size');
  assert.equal(notesFrom(null), null); assert.equal(notesFrom({}), null);
}
// ---- learn.js / server lessons ----
{
  const L = parseLesson('# Title here\n~ 3 min\naudio: a.mp3\nvideo: v.mp4\nIntro line one\nline two\n\n## Step\n- a\n- **b**\n[try: Set it | {"steps":25,"mode":"img2img"}]\n[go: Gallery | gallery]\nimage: pic.png A caption\n[try: broken | {nope}]');
  assert.equal(L.title, 'Title here'); assert.equal(L.minutes, '3 min'); assert.equal(L.audio, 'a.mp3'); assert.equal(L.video, 'v.mp4');
  assert.deepEqual(L.blocks, [{ t: 'p', text: 'Intro line one line two' }, { t: 'h', text: 'Step' }, { t: 'ul', items: ['a', '**b**'] }, { t: 'try', label: 'Set it', patch: { steps: 25, mode: 'img2img' } }, { t: 'go', label: 'Gallery', view: 'gallery' }, { t: 'img', src: 'pic.png', alt: 'A caption' }, { t: 'p', text: '[try: broken | {nope}]' }]);
  assert.equal(rich('a **b** c', x => x.replace(/</g, '&lt;')), 'a <b>b</b> c');
  const ls = lessons(); assert.ok(ls.length >= 10 && ls.every(l => l.file.endsWith('.txt') && l.title && l.minutes), JSON.stringify(ls.slice(0, 2)));
  // a lesson's video is its own name (or none yet: a new lesson gets one when it is recorded)
  for (const l of ls) { const P = parseLesson(fs.readFileSync(path.join('public', 'learn', l.file), 'utf8')); assert.ok(P.blocks.length > 3 && P.audio === l.file.replace(/\.txt$/, '.mp3') && (!P.video || P.video === l.file.replace(/\.txt$/, '.mp4')), l.file); for (const b of P.blocks) if (b.t === 'try') assert.ok(Object.keys(b.patch).length, l.file); }
  assert.deepEqual(lessons('C:\\no\\such\\folder'), []);
}
// ---- tour.js: where the note goes, and every spot a tour points at is still in the page ----
{
  const at = (l, t, w, h) => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h }), n = { w: 300, h: 150 };
  assert.deepEqual(placeNote(null, n, 1000, 800), { x: 350, y: 325 }); // no spot: the middle
  assert.deepEqual(placeNote(at(400, 100, 200, 40), n, 1000, 800), { x: 350, y: 152 }); // under it
  assert.deepEqual(placeNote(at(400, 700, 200, 40), n, 1000, 800), { x: 350, y: 538 }); // no room under: over it
  assert.deepEqual(placeNote(at(10, 10, 300, 780), n, 1000, 800), { x: 322, y: 325 }); // tall: beside it
  assert.deepEqual(placeNote(at(0, 0, 1000, 800), n, 1000, 800), { x: 350, y: 642 }); // fills the window: at the bottom
  assert.deepEqual(placeNote(at(950, 100, 40, 40), n, 1000, 800), { x: 692, y: 152 }); // kept inside the window
  const html = fs.readFileSync('public/index.html', 'utf8');
  for (const [v, steps] of Object.entries(TOURS)) {
    assert.ok(html.includes(`id="${v}" class="view`), v);
    for (const s of steps) for (const id of (s.at || '').match(/#[\w-]+/g) || []) assert.ok(html.includes(`id="${id.slice(1)}"`), `${v}: ${id}`);
  }
}
console.log('ok');

// ---------- zoom.js: where a picture sits in its box, tags added to a prompt ----------
{
  const { scanBase } = await import('./server.mjs');
  assert.equal(scanBase('D:\\Pictures\\AI\\[date]'), 'D:\\Pictures\\AI');   // the save folder up to its first token
  assert.equal(scanBase('D:\\Pictures\\AI'), 'D:\\Pictures\\AI');
  assert.equal(scanBase('\\\\server\\share\\[date]'), '');                  // not a local folder
  assert.equal(scanBase(''), '');
  const { fitRect, appendTags, zoomStep, keepPoint } = await import('./public/zoom.js');
  assert.equal(zoomStep(1, 2, 10), 2); assert.equal(zoomStep(8, 2, 10), 10); assert.equal(zoomStep(1.2, 1 / 1.2, 10), 1); assert.equal(zoomStep(1, 0.5, 10), 1); assert.equal(zoomStep(1, 2, 1), 2); // never under 1, never over max (at least 4)
  assert.equal(keepPoint(0, 0, 1, 2, 100), 0);        // zoom at the center: no shift
  assert.equal(keepPoint(50, 0, 1, 2, 100), -50);     // the point 50 right of center stays there: the picture shifts left
  assert.equal(keepPoint(50, -50, 2, 1, 100), 0);     // and back out: no shift at 1
  assert.equal(keepPoint(400, 0, 1, 2, 100), -100);   // clamped: the edge stays in reach
  assert.deepEqual(fitRect(100, 50, 200, 200), [0, 50, 200, 100]);   // wide picture: full width, centered
  assert.deepEqual(fitRect(50, 100, 200, 200), [50, 0, 100, 200]);   // tall picture
  assert.deepEqual(fitRect(200, 200, 100, 50), [25, 0, 50, 50]);     // shrunk
  assert.equal(fitRect(0, 10, 100, 100), null);
  assert.deepEqual(appendTags('', ['1girl', 'smile']), { text: '1girl, smile', added: 2 });
  assert.deepEqual(appendTags('1girl, red hair, ', ['smile', '1girl']), { text: '1girl, red hair, smile', added: 1 }); // no repeats, trailing comma tidied
  assert.deepEqual(appendTags('1girl', ['1Girl']), { text: '1girl', added: 0 });
  assert.deepEqual(appendTags('a cat', []), { text: 'a cat', added: 0 });
  console.log('zoom ok');
}
{ // manga.js: page layout, reading order, mirror, panel sizes, prompts, text wrapping, the .zip
  const box = p => p.poly.reduce((b, [x, y]) => ({ x0: Math.min(b.x0, Math.round(x)), y0: Math.min(b.y0, Math.round(y)), x1: Math.max(b.x1, Math.round(x)), y1: Math.max(b.y1, Math.round(y)) }), { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
  const four = TEMPLATES.four.make(), { panels, gaps } = layout(four, 1414, 40, 20);
  assert.equal(panels.length, 4); assert.equal(gaps.length, 3);
  assert.deepEqual(box(panels[0]), { x0: 40, y0: 40, x1: 490, y1: 697 }); // inside the margin, a 20-wide gap at the middle of each side
  assert.deepEqual(box(panels[3]), { x0: 510, y0: 717, x1: 960, y1: 1374 });
  const order = leaves(four, false).map(l => l.id), m = mirror(four);
  assert.deepEqual(leaves(m, true).map(l => l.id), order); // right to left: the same panels in the same order...
  assert.equal(box(layout(m, 1414, 40, 20).panels.find(p => p.leaf.id === order[0])).x0, 510); // ...the first one now at the top right
  assert.equal(atFor(gaps[0].node, gaps[0].poly, 500, 40 + 1334 * .25), .25); // a dragged gap
  assert.equal(atFor(gaps[0].node, gaps[0].poly, 500, 0), .05); // kept inside the page
  for (const [k, t] of Object.entries(TEMPLATES)) { const r = t.make(), n = leaves(r).length; assert.equal(layout(r, 1414, 40, 18).panels.length, n, k); assert.equal(layout(mirror(r), 3000, 40, 18).panels.length, n, k); }
  const ls = leaves(four, false); ls[0].text = 'one'; ls[3].pic = { file: 'x.png' };
  const re = relayout(four, TEMPLATES.two.make, false); // a new layout keeps the panels in reading order
  assert.equal(leaves(re.root, false).length, 2); assert.equal(leaves(re.root, false)[0].text, 'one'); assert.equal(re.lost.length, 2); assert.equal(re.lost[1].pic.file, 'x.png');
  assert.deepEqual(sizeFor(1, 1024, 1024), [1024, 1024]); assert.deepEqual(sizeFor(2, 1024, 1024), [1472, 704]); assert.deepEqual(sizeFor(10, 512, 512), [896, 320]); // 3:1 at most
  assert.deepEqual(cover(1000, 500, { x: 0, y: 0, w: 100, h: 100 }), { x: -50, y: 0, w: 200, h: 100 });
  assert.deepEqual(cover(1000, 500, { x: 0, y: 0, w: 100, h: 100 }, 1, -1), { x: 0, y: 0, w: 200, h: 100 }); // its left edge shows
  const card = { id: 'c1', name: 'Mia', trigger: 'mia', negative: 'extra fingers', types: { sdxl: { lora: 'mia_v1', weight: 0.8 } }, outfits: [{ name: 'School', text: 'school uniform' }], expressions: [{ name: 'Smile', text: 'smile' }] };
  const bk = { style: 'monochrome, greyscale', negative: 'color' }, lf = { who: [{ id: 'c1', outfit: 0, expr: 0 }], frame: 'upper body', angle: '', text: 'waving' };
  assert.equal(panelPrompt(bk, lf, [card], 'sdxl'), 'monochrome, greyscale, <lora:mia_v1:0.8>, mia, school uniform, smile, upper body, waving');
  assert.equal(panelNegative(bk, lf, [card], 'sdxl', 'lowres'), 'color, extra fingers'); // the manga's own negative instead of Create's
  assert.equal(panelNegative({ ...bk, negative: '' }, lf, [card], 'sdxl', 'lowres'), 'lowres, extra fingers'); // none: Create's
  assert.equal(panelPrompt(bk, { ...lf, who: [{ id: 'gone' }] }, [card], 'sdxl'), 'monochrome, greyscale, upper body, waving'); // a deleted card is left out
  const ten = { measureText: s => ({ width: s.length * 10 }) };
  assert.deepEqual(wrap(ten, 'aa bb cc', 50), ['aa bb', 'cc']); assert.deepEqual(wrap(ten, 'abcdefgh', 30), ['abc', 'def', 'gh']); assert.deepEqual(wrap(ten, 'a\n\nb', 50), ['a', '', 'b']);
  assert.equal(crc32(new TextEncoder().encode('hello')), 0x3610a686);
  const z = zip([{ name: 'a.txt', data: new TextEncoder().encode('hi') }]), dv = new DataView(z.buffer), end = z.length - 22;
  assert.equal(dv.getUint32(0, true), 0x04034b50); assert.equal(new TextDecoder().decode(z.slice(30, 37)), 'a.txthi');
  assert.equal(dv.getUint32(end, true), 0x06054b50); assert.equal(dv.getUint16(end + 10, true), 1); assert.equal(dv.getUint32(end + 16, true), 37); // one file; its directory entry after it
  { // screentone: dots on even gray as dark as it was, black and white untouched, a thin line kept
    const n = 60, flat = v => screentone(new Float32Array(n * n).fill(v), n, n, 1), avg = a => a.reduce((x, y) => x + y) / a.length;
    const mid = flat(.5); assert.ok(Math.min(...mid) < .05 && Math.max(...mid) > .95 && Math.abs(avg(mid) - .5) < .08);
    assert.equal(avg(flat(0)), 0); assert.equal(avg(flat(1)), 1); assert.ok(avg(flat(.3)) < avg(mid) && avg(mid) < avg(flat(.8)));
    const g = new Float32Array(n * n).fill(1); for (let y = 0; y < n; y++) g[y * n + 30] = .1;
    const o = screentone(g, n, n, 1); for (let y = 0; y < n; y++) assert.ok(o[y * n + 30] < .15 && o[y * n + 10] === 1);
  }
  console.log('manga ok');
}
{ // batch 1: the graphics card meter, wallpaper, Discord, smooth and ping-pong exports, the watermark
  // secrets: the page gets a yes / no flag, never the value; a flag from the page or a backup is dropped
  assert.deepEqual(SECRETS, { civitaiKey: 'civitaiKeySet', discordWebhook: 'discordSet' });
  const st = { saveFolder: 'D:\\P', civitaiKey: 'ck-secret-value', discordWebhook: 'https://discord.com/api/webhooks/1/hook-secret' };
  assert.deepEqual(pageSettings(st), { saveFolder: 'D:\\P', civitaiKeySet: true, discordSet: true });
  assert.ok(!JSON.stringify(pageSettings(st)).includes('secret')); assert.deepEqual(pageSettings({ saveFolder: 'D:\\P' }), { saveFolder: 'D:\\P', civitaiKeySet: false, discordSet: false });
  const rs = restoreData({ history: [], rev: {}, albums: [], presets: [], prompts: [], characters: [], settings: { saveFolder: 'C:\\Now', discordWebhook: 'https://discord.com/api/webhooks/1/now' } },
    { presets: [], prompts: [], settings: { saveFolder: 'C:\\Now', discordSet: true, discordWebhook: 'https://discord.com/api/webhooks/2/old' } });
  assert.deepEqual(rs.settings, { saveFolder: 'C:\\Now', discordWebhook: 'https://discord.com/api/webhooks/1/now' }); // the backup's address and flag never come back
  // nvidia-smi's line: whole MiB, temperature rounded
  assert.deepEqual(parseGpu('4564, 32607, 35.31, 18\n'), { used: 4564, total: 32607, temp: 35, load: 18 });
  assert.deepEqual(parseGpu('\r\n4564, 32607, 35.6, 18\r\n1, 2, 3, 4\n'), { used: 4564, total: 32607, temp: 36, load: 18 }); // the first card, blank lines skipped
  for (const bad of ['N/A, N/A, 35, 1', '', '4564, 32607, 35', '1, 0, 35, 1', ', 100, 35, 1', 'a,b,c,d', null, undefined]) assert.equal(parseGpu(bad), null, String(bad));
  { // Forge's newer presets, read and written under the old names
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-presets-')), s = { sampler: 'ER SDE', scheduler: 'Beta', step: 32, cfg: 4, width: 0, height: 0, batch_size: 1, shift: 3 };
    assert.equal(typePresets(d), null); fs.mkdirSync(path.join(d, 'presets'));
    const anima = { name: 'Anima', arch: 'anima', shift: true, t2i: s, hr: { ...s, sampler: 'Use same sampler' }, i2i: { ...s } }, sd = { name: 'SD1', arch: 'sd', t2i: { ...s, shift: undefined }, hr: s, i2i: s };
    fs.writeFileSync(path.join(d, 'presets', 'builtin.json'), JSON.stringify([sd, anima]));
    const o = presetOpts(typePresets(d), { Anima: { checkpoint: 'a.safetensors', modules: ['C:\\m\\v.safetensors'] } });
    assert.deepEqual([o.forge_checkpoint_anima, o.forge_additional_modules_anima, o.anima_t2i_step, o.anima_t2i_dcfg, o.forge_checkpoint_sd, 'sd_t2i_dcfg' in o], ['a.safetensors', ['C:\\m\\v.safetensors'], 32, 3, '', false]);
    const n = presetWith(anima, 'anima', { anima_t2i_step: 20, anima_t2i_dcfg: 5, anima_t2i_hr_step: 9, anima_t2i_width: 832, anima_t2i_cfg: NaN });
    assert.deepEqual([n.t2i.step, n.t2i.shift, n.t2i.width, n.t2i.cfg, n.hr.step, n.hr.sampler, n.i2i.step, n.name, anima.t2i.step], [20, 5, 832, 4, 9, 'Use same sampler', 32, 'Anima', 32]);
    fs.writeFileSync(path.join(d, 'presets', 'overrides.json'), JSON.stringify({ anima: n })); assert.equal(typePresets(d).anima.t2i.step, 20); assert.equal(typePresets(d).anima.saved, true); assert.equal(presetOpts(typePresets(d), {}).anima_t2i_saved, true);
    fs.writeFileSync(path.join(d, 'presets', 'overrides.json'), '{broken'); assert.equal(typePresets(d).anima.t2i.step, 32); fs.rmSync(d, { recursive: true });
    assert.deepEqual(forgeFix({ forge_preset_models: { Anima: { checkpoint: 'x.safetensors', dtype: 'A' }, SDXL: { checkpoint: 'y.safetensors' } } }, { kind: 'ckpt', was: 'x.safetensors', now: 'z.safetensors' }),
      { forge_preset_models: { Anima: { checkpoint: 'z.safetensors', dtype: 'A' }, SDXL: { checkpoint: 'y.safetensors' } } });
    assert.deepEqual(forgeFix({ forge_preset_models: { Anima: { checkpoint: 'x.safetensors' } } }, { kind: 'ckpt', was: 'q.safetensors', now: 'z.safetensors' }), {});
  }
  // a card too busy to answer comes back; only a PC without NVIDIA's program is never asked again
  let gs = gpuNext({ last: null, fails: 0, seen: false }, undefined, { used: 1 }); for (let i = 0; i < 2; i++) { gs = gpuNext(gs, null, null); assert.deepEqual(gs.last, { used: 1 }); }
  for (let i = 0; i < 5; i++) gs = gpuNext(gs, 'ENOENT', null); assert.equal(gs.last, null); assert.equal(gs.none, false); assert.equal(gs.wait, 15000);
  gs = gpuNext(gs, undefined, { used: 2 }); assert.deepEqual([gs.last, gs.wait], [{ used: 2 }, 2000]); assert.equal(gpuNext({ last: null, fails: 0, seen: false }, 'ENOENT', null).none, true);
  // wallpaper: only a saved picture on Windows
  const pic = { file: 'D:\\a.png', saved: true };
  assert.equal(wallpaperWhy(pic, 'win32'), '');
  assert.deepEqual(wallpaperWhy(pic, 'linux'), { msg: 'Setting the wallpaper works on Windows only', code: 501 });
  assert.deepEqual(wallpaperWhy(undefined, 'win32'), { msg: 'not in gallery', code: 404 });
  assert.deepEqual(wallpaperWhy({ ...pic, kind: 'video' }, 'win32'), { msg: 'A clip can’t be a wallpaper: pick a picture', code: 400 });
  for (const en of [{ ...pic, saved: false }, { ...pic, incog: true }]) assert.deepEqual(wallpaperWhy(en, 'win32'), { msg: 'Save the picture first: Windows needs the file to stay where it is', code: 409 });
  // Discord: the webhook address, the file without its settings text, the message, Discord's answers
  for (const ok of ['https://discord.com/api/webhooks/123/abc-DEF_1', 'https://discordapp.com/api/v10/webhooks/1/x', 'https://ptb.discord.com/api/webhooks/1/x', 'https://canary.discord.com/api/webhooks/1/x']) assert.ok(webhookOk(ok), ok);
  for (const bad of ['http://discord.com/api/webhooks/1/x', 'https://discord.com.evil.io/api/webhooks/1/x', 'https://evil.io/discord.com/api/webhooks/1/x', 'https://user@discord.com/api/webhooks/1/x', 'https://user:pw@discord.com/api/webhooks/1/x',
    'https://discord.com:8443/api/webhooks/1/x', 'https://discord.com/api/webhooks/1/x?thread_id=1', 'https://discord.com/api/webhooks/1/x#a', 'https://discord.com/api/webhooks/../x', 'https://discord.com/api/webhooks/1/x/y',
    'https://discord.com\\@evil.io/api/webhooks/1/x', 'https://discord.com/api/webhooks/abc/x', 'https://sub.discord.com/api/webhooks/1/x', '', 'not a url', null, undefined]) assert.ok(!webhookOk(bad), String(bad));
  const ihdr = (w, h) => { const d = Buffer.alloc(13); d.writeUInt32BE(w); d.writeUInt32BE(h, 4); d[8] = 8; d[9] = 2; return d; };
  const png = (...extra) => Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr(4, 3)), ...extra, chunk('IDAT', zlib.deflateSync(Buffer.alloc(13 * 3, 7))), chunk('IEND', Buffer.alloc(0))]);
  const secret = png(chunk('tEXt', Buffer.from('parameters\0secret prompt', 'latin1')), chunk('iTXt', Buffer.from('other\0\0\0\0\0more secret')), chunk('eXIf', Buffer.from('exif')), chunk('zTXt', Buffer.from('k\0\0x')));
  const clean = stripPngText(pngText(secret, 'Mika, secret')), kinds = pngParts(clean).map(p => p.type);
  assert.deepEqual(kinds, ['IHDR', 'IDAT', 'IEND']); assert.ok(!clean.includes('secret') && samePixels(secret, clean));
  assert.deepEqual(await pngChunks(clean), {});
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]); assert.equal(stripPngText(jpg), jpg);
  const bytes = Buffer.from('PNGDATA'), { boundary, body } = discordBody({ name: 'pic"ture\r\n.png', type: 'image/png', bytes, content: 'hi @everyone' });
  const text = body.toString('latin1'), pj = /name="payload_json"[^]*?\r\n\r\n(\{.*\})\r\n--/.exec(text);
  assert.ok(boundary.length > 20 && text.startsWith(`--${boundary}\r\n`) && text.endsWith(`\r\n--${boundary}--\r\n`));
  assert.deepEqual(JSON.parse(pj[1]), { content: 'hi @everyone', allowed_mentions: { parse: [] } });
  assert.ok(text.includes('name="files[0]"; filename="pic_ture__.png"\r\nContent-Type: image/png\r\n\r\nPNGDATA\r\n'));
  assert.notEqual(discordBody({ name: 'a', type: 'x', bytes, content: '' }).boundary, boundary); // a new boundary each time
  assert.equal(discordAnswer(200, ''), null); assert.equal(discordAnswer(204, ''), null);
  for (const s of [401, 404]) assert.deepEqual(discordAnswer(s, ''), { code: 409, msg: 'Discord says this webhook is gone: make a new one and save it in Settings' });
  assert.deepEqual(discordAnswer(429, '{"retry_after":1}'), { code: 409, msg: 'Discord asks to wait a moment: try again' });
  assert.equal(discordAnswer(413, '').code, 413);
  assert.deepEqual(discordAnswer(400, '{"message":"Cannot send an empty message"}'), { code: 500, msg: 'Discord says: Cannot send an empty message' });
  assert.deepEqual(discordAnswer(302, '<html>'), { code: 500, msg: 'Discord answered with 302' }); // a redirect is never followed
  // smooth and ping-pong exports; the plain ones are exactly what they were (asserted above)
  const at = (a, f) => a[a.indexOf(f) + 1], ins = a => a.filter(x => x === '-i').length;
  const m60 = exportArgs({ kind: 'mp4', src: 's.mp4', out: 'o.mp4', w: 512, h: 512, fps: 60 }), vf60 = at(m60, '-vf');
  assert.ok(vf60.endsWith('minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir') && vf60.startsWith('scale=512:512') && !vf60.includes(',fps=') && !vf60.startsWith('fps=') && !vf60.includes('vsbmf')); // after the size step
  assert.equal(at(exportArgs({ kind: 'webp', src: 's', out: 'o', fps: 32 }), '-vf'), 'minterpolate=fps=32:mi_mode=mci:mc_mode=aobmc:me_mode=bidir');
  assert.equal(at(exportArgs({ kind: 'mp4', src: 's', out: 'o', fps: 16 }), '-vf'), 'fps=16'); // 16 and under: fps first, as always
  const pp = exportArgs({ kind: 'mp4', src: 's.mp4', out: 'o.mp4', fps: 60, loop: 'pingpong' }), gpp = at(pp, '-filter_complex');
  assert.ok(!pp.includes('-vf') && gpp.startsWith('[0:v]split[f][b];[b]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[r];[f][r]concat=n=2:v=1:a=0,minterpolate=fps=60') && ins(pp) === 1);
  const gp = at(exportArgs({ kind: 'gif', src: 's', out: 'o.gif', w: 256, h: 256, fps: 12, loop: 'pingpong' }), '-filter_complex');
  assert.ok(gp.includes('reverse') && gp.includes('concat=n=2') && gp.includes(',fps=12,scale=256:256') && gp.endsWith('paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle'));
  const mk = { stamp: 'stamp.png', tw: 200, th: 50, x: 780, y: 1930 }, mm = exportArgs({ kind: 'gif', src: 's.mp4', out: 'o.gif', fps: 12, mark: mk }), gm = at(mm, '-filter_complex');
  assert.equal(ins(mm), 2); assert.deepEqual(mm.slice(mm.indexOf('-i', 5), mm.indexOf('-i', 5) + 2), ['-i', 'stamp.png']);
  assert.ok(gm.startsWith('[0:v]fps=12[v];[1:v]scale=200:50:flags=lanczos[wm];[v][wm]overlay=x=780:y=1930:format=auto,split[a][b];[a]palettegen') && gm.endsWith('diff_mode=rectangle')); // the mark goes on before the palette
  const wm = exportArgs({ kind: 'webp', src: 's', out: 'o', fps: 12, loop: 'pingpong', mark: mk }); assert.ok(at(wm, '-filter_complex').includes('concat=n=2') && at(wm, '-filter_complex').includes('overlay=') && ins(wm) === 2);
  // the watermark on one picture: every pixel outside the mark stays as it was (format=auto), a cutout keeps its see-through background
  const box = { tw: 200, th: 50, x: 780, y: 1930 };
  const ma = markArgs({ src: 'a.png', stamp: 's.png', out: 'o.png', box, alpha: false }), mb = markArgs({ src: 'a.png', stamp: 's.png', out: 'o.png', box, alpha: true });
  assert.ok(at(ma, '-filter_complex').includes('format=auto') && at(ma, '-filter_complex').includes('overlay=x=780:y=1930') && at(ma, '-pix_fmt') === 'rgb24' && at(mb, '-pix_fmt') === 'rgba' && ins(ma) === 2 && at(ma, '-frames:v') === '1' && ma.at(-1) === 'o.png');
  const mc = markClipArgs({ src: 'a.mp4', stamp: 's.png', out: 'o.mp4', box, strip: true });
  assert.ok(mc.join(' ').includes('-map 0:a? -c:a copy') && !mc.includes('-an') && mc.includes('libx264') && at(mc, '-map_metadata') === '-1' && !markClipArgs({ src: 'a', stamp: 's', out: 'o', box }).includes('-map_metadata'));
  // where the stamp goes (mark.js)
  assert.deepEqual(markBox(1000, 2000, 400, 100, { size: 5, margin: 2, at: 'br' }), { tw: 200, th: 50, x: 780, y: 1930 });
  assert.deepEqual(markBox(1000, 2000, 400, 100, { size: 5, margin: 2, at: 'tl' }), { tw: 200, th: 50, x: 20, y: 20 });
  assert.deepEqual(markBox(1000, 2000, 400, 100, { size: 5, margin: 2, at: 'mc' }), { tw: 200, th: 50, x: 400, y: 975 });
  assert.deepEqual(markBox(1000, 2000, 400, 100, { size: 5, margin: 2, at: 'tc' }), { tw: 200, th: 50, x: 400, y: 20 });
  assert.deepEqual(markBox(1000, 2000, 400, 100, { size: 5, margin: 0, at: 'mr' }), { tw: 200, th: 50, x: 800, y: 975 });
  const wide = markBox(100, 100, 1000, 100, { size: 20, margin: 0, at: 'tl' }); assert.deepEqual(wide, { tw: 90, th: 9, x: 0, y: 0 }); // a very wide stamp: 90 % of the width
  const tiny = markBox(40, 40, 100, 100, { size: 2, margin: 0, at: 'tl' }); assert.deepEqual(tiny, { tw: 8, th: 8, x: 0, y: 0 }); // at least 8 px high
  const small = markBox(10, 10, 100, 100, { size: 20, margin: 0, at: 'br' }); assert.ok(small.tw <= 9 && small.th <= 9 && small.x + small.tw <= 10 && small.y + small.th <= 10); // never bigger than the picture
  assert.deepEqual(stampSpec(null), { kind: 'text', text: '', font: 'Segoe UI', bold: false, color: '#ffffff', size: 6, opacity: 70, at: 'br', margin: 2, on: { export: false } });
  const junk = stampSpec({ kind: 'x'.repeat(5), text: 'a'.repeat(200) + '\n', font: 7, bold: 'yes', color: 'red', size: 99, opacity: 1, at: 'zz', margin: -5, sw: 3, sh: 100, on: { export: 'true' } });
  assert.deepEqual(junk, { kind: 'text', text: 'a'.repeat(80), font: 'Segoe UI', bold: false, color: '#ffffff', size: 20, opacity: 10, at: 'br', margin: 0, on: { export: false } });
  assert.deepEqual(stampSpec({ kind: 'image', color: '#AbCdEf', size: 3.4, at: 'tl', sw: 400, sh: 100, on: { export: true } }), { kind: 'image', text: '', font: 'Segoe UI', bold: false, color: '#abcdef', size: 3, opacity: 70, at: 'tl', margin: 2, on: { export: true }, sw: 400, sh: 100 });
  console.log('batch 1 ok');
}

{ // batch 2: the command bar, voice, start image crop, per-checkpoint settings, tag meanings, emotes, and batch 1's review fixes
  // Ctrl+K: every word must be there, the name's start wins, then word starts, then anywhere; accents and case ignored
  const names = a => a.map(x => x.name);
  assert.deepEqual(names(cmdMatch('fol', [{ name: 'Open the save folder' }, { name: 'Folders' }])), ['Folders', 'Open the save folder']);
  assert.deepEqual(names(cmdMatch('save fold', [{ name: 'Open the save folder' }, { name: 'Folders' }])), ['Open the save folder']);
  assert.deepEqual(names(cmdMatch('SAVE   FOLD', [{ name: 'Open the save folder' }])), ['Open the save folder']);
  assert.deepEqual(names(cmdMatch('cafe', [{ name: 'Caf\u00e9 settings' }, { name: 'Other' }])), ['Caf\u00e9 settings']);
  assert.deepEqual(names(cmdMatch('', [{ name: 'b' }, { name: 'a' }, { name: 'c' }], 2)), ['b', 'a']); // empty: the first n, in order
  assert.deepEqual(names(cmdMatch('back', [{ name: 'Set background' }, { name: 'Back up now' }, { name: 'Rollback' }])), ['Back up now', 'Set background', 'Rollback']); // start, word start, inside a word
  assert.deepEqual(names(cmdMatch('x', [{ name: 'Open', keys: 'xyz' }])), ['Open']); // keys count
  assert.deepEqual(names(cmdMatch('(', [{ name: 'a (b)' }, { name: 'c' }])), ['a (b)']); // a regex character in the box is just a character
  assert.equal(cmdMatch('a', Array.from({ length: 30 }, () => ({ name: 'a' }))).length, 12);
  assert.deepEqual(names(cmdMatch('incog', [{ name: 'Incognito: switch on or off' }, { name: 'Incognito' }])), ['Incognito: switch on or off', 'Incognito']); // equal ranks keep their order
  assert.deepEqual(cmdMatch('zzz', [{ name: 'a' }]), []);
  // voice: the words for the browser's speech errors
  assert.match(speechWhy('not-allowed'), /blocked the microphone/); assert.equal(speechWhy('service-not-allowed'), speechWhy('not-allowed'));
  assert.match(speechWhy('network'), /did not answer/); assert.match(speechWhy('no-speech'), /Nothing heard/); assert.equal(speechWhy('audio-capture'), 'No microphone was found.');
  assert.equal(speechWhy('aborted'), ''); assert.equal(speechWhy('weird'), 'Speech input stopped (weird)');
  // start image: quarter turns and the crop box of a drag
  assert.deepEqual(turned(100, 50, 1), [50, 100]); assert.deepEqual(turned(100, 50, 2), [100, 50]); assert.deepEqual(turned(100, 50, -1), [50, 100]); assert.deepEqual(turned(100, 50, 0), [100, 50]);
  const A = { x: 10.4, y: 20 }, B = { x: 210, y: 170 };
  assert.deepEqual(cropRect(A, B, 400, 300), { x: 10, y: 20, w: 200, h: 150 });
  assert.deepEqual(cropRect(B, A, 400, 300), { x: 10, y: 20, w: 200, h: 150 }); // corners in any order
  assert.deepEqual(cropRect({ x: -50, y: -9 }, { x: 999, y: 999 }, 400, 300), { x: 0, y: 0, w: 400, h: 300 }); // clamped to the picture
  const lock = cropRect({ x: 300, y: 250 }, { x: 100, y: 20 }, 400, 300, 2 / 3); // a drag up and to the left, locked to 2:3
  assert.ok(lock.x >= 0 && lock.y >= 0 && lock.x + lock.w <= 400 && lock.y + lock.h <= 300 && Math.abs(lock.w / lock.h - 2 / 3) < 0.02 && lock.x + lock.w === 300 && lock.y + lock.h === 250, JSON.stringify(lock)); // the first point stays put
  assert.equal(cropRect({ x: 5, y: 5 }, { x: 15, y: 15 }, 400, 300), null); // a 10 px drag
  assert.equal(cropRect({ x: 5, y: 5 }, { x: 500, y: 5 }, 400, 300), null); // no height
  assert.equal(cropRect({ x: 0, y: 0 }, { x: 63, y: 200 }, 400, 300), null); assert.ok(cropRect({ x: 0, y: 0 }, { x: 64, y: 64 }, 400, 300));
  // per-checkpoint settings: only the six keys, only the ones that have a value
  assert.deepEqual(CKPT_KEYS, ['sampler', 'scheduler', 'steps', 'cfg', 'shift', 'clipSkip']);
  assert.deepEqual(ckptPick({ sampler: 'Euler', steps: 20, prompt: 'x', cfg: undefined }), { sampler: 'Euler', steps: 20 });
  assert.deepEqual(ckptPick({ sampler: '', steps: 0, cfg: null, shift: 3, clipSkip: 2, width: 512 }), { steps: 0, shift: 3, clipSkip: 2 }); assert.deepEqual(ckptPick(null), {});
  assert.equal(ckptWords({ sampler: 'Euler a', steps: 28, cfg: 5, shift: 3 }), 'Euler a \u00b7 28 steps \u00b7 CFG 5'); assert.equal(ckptWords({ steps: 12 }), '12 steps'); assert.equal(ckptWords({}), 'saved settings');
  // Danbooru's wiki text as plain words
  const wiki = 'h4. Description\r\n\r\nA [[long_hair|girl\'s long hair]] with [[twintails]] and "a link":/wiki_pages/help:x or "another":[https://example.com] {{blue_eyes}}. [b]Bold[/b] [tn]note[/tn]\r\n\r\nSecond paragraph.\r\n\r\nh4. See also\r\n* [[other]]\r\n';
  assert.equal(wikiSummary(wiki), 'A girl\'s long hair with twintails and a link or another blue eyes. Bold note Second paragraph.');
  assert.equal(wikiSummary('Short text.\n* item one\n* item two'), 'Short text.'); // a list after the paragraph ends it
  assert.equal(wikiSummary('* only a list\n* second'), 'only a list'); assert.equal(wikiSummary('Intro\nh2. Heading\nMore'), 'Intro');
  assert.equal(wikiSummary(''), ''); assert.equal(wikiSummary(null), ''); assert.equal(wikiSummary('h4. Only a heading'), '');
  const long = wikiSummary('word '.repeat(200)); assert.ok(long.length <= 280 && long.endsWith('word\u2026'), long.slice(-20)); assert.equal(wikiSummary('x'.repeat(500)).length, 280); assert.equal(wikiSummary('a'.repeat(280)).length, 280);
  assert.ok(wikiSummary('abc def ghi', 8).length <= 8 && wikiSummary('abc def ghi', 8) === 'abc def\u2026'.slice(0, 8) || wikiSummary('abc def ghi', 8) === 'abc\u2026');
  // emotes: the box of the see-through-free pixels, and where the part goes in the square
  const px = new Uint8ClampedArray(10 * 10 * 4); for (let y = 3; y < 6; y++) for (let x = 4; x < 6; x++) px[(y * 10 + x) * 4 + 3] = 255;
  assert.deepEqual(alphaBox(px, 10, 10), { x: 4, y: 3, w: 2, h: 3 }); assert.equal(alphaBox(new Uint8ClampedArray(400), 10, 10), null);
  assert.equal(alphaBox(new Uint8ClampedArray(400).fill(255), 10, 10), null); // review fix: an opaque picture has no cut-out part
  px[3] = 8; assert.deepEqual(alphaBox(px, 10, 10), { x: 4, y: 3, w: 2, h: 3 }); // alpha at the limit (8) does not count
  assert.deepEqual(fitBox(200, 100, 128, 10), { x: 13, y: 38, w: 102, h: 51 }); assert.deepEqual(fitBox(100, 200, 128, 0), { x: 32, y: 0, w: 64, h: 128 });
  assert.deepEqual(EMOTES.map(e => e[0]), ['Discord emote', 'Discord sticker', 'Twitch emote', 'Twitch badge']); assert.deepEqual(EMOTES[0].slice(1), [[128], 256e3]);
  // review fixes: a dropped connection settles the post once, with the status already received
  { const { EventEmitter } = await import('node:events'), res = new EventEmitter(), got = []; res.statusCode = 200;
    readAnswer(res, a => got.push(a)); res.emit('data', 'part'); res.emit('close'); res.emit('end'); res.emit('aborted');
    assert.deepEqual(got, [{ status: 200, text: 'part' }]);
    const r2 = new EventEmitter(), g2 = []; r2.statusCode = 204; readAnswer(r2, a => g2.push(a)); r2.emit('end'); r2.emit('close'); assert.deepEqual(g2, [{ status: 204, text: '' }]); }
  // a JPEG under a .png name (Forge set to jpg): its EXIF holds the prompt, so posting without the prompt re-encodes it (needs ffmpeg)
  { const { spawnSync } = await import('node:child_process'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-t2-')); try {
    const jpg = path.join(dir, 't.jpg'), made = spawnSync(process.env.FFMPEG || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=64x48', '-frames:v', '1', jpg], { windowsHide: true });
    if (!made.error && made.status === 0) {
      // batch 3 review fix: a real EXIF block (TIFF header, the prompt in UserComment), an XMP block and a comment, as cameras and editors write them
      const note = Buffer.concat([Buffer.from('ASCII\0\0\0'), Buffer.from('parameters: secret prompt 123, Seed: 9')]), tf = Buffer.alloc(44);
      tf.write('II', 0, 'latin1'); tf.writeUInt16LE(42, 2); tf.writeUInt32LE(8, 4); // little-endian TIFF, IFD0 at 8
      tf.writeUInt16LE(1, 8); tf.writeUInt16LE(0x8769, 10); tf.writeUInt16LE(4, 12); tf.writeUInt32LE(1, 14); tf.writeUInt32LE(26, 18); tf.writeUInt32LE(0, 22); // → the Exif IFD
      tf.writeUInt16LE(1, 26); tf.writeUInt16LE(0x9286, 28); tf.writeUInt16LE(7, 30); tf.writeUInt32LE(note.length, 32); tf.writeUInt32LE(44, 36); tf.writeUInt32LE(0, 40); // UserComment
      const seg = (m, body) => { const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]); };
      const exif = seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), tf, note])), xmp = seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:sd="x" sd:parameters="secret xmp prompt"/></rdf:RDF></x:xmpmeta>'));
      const j = fs.readFileSync(jpg), withExif = path.join(dir, 'pic.png'); fs.writeFileSync(withExif, Buffer.concat([j.subarray(0, 2), exif, xmp, seg(0xfe, Buffer.from('secret comment')), j.subarray(2)]));
      assert.ok(fs.readFileSync(withExif).includes('secret prompt')); assert.equal(imageType(fs.readFileSync(withExif)), 'jpg');
      assert.equal(metaLeft(fs.readFileSync(withExif)), true); assert.equal(metaLeft(j), true); // even ffmpeg's own name in a comment counts
      // review fix: re-encoded in its own format (a PNG of a big JPEG could pass Discord's 10 MB limit), settings gone, and proven gone
      const out = await cleanStill(withExif, dir); assert.equal(imageType(out.bytes), 'jpg'); assert.equal(out.ext, '.jpg'); assert.ok(!out.bytes.includes('secret') && !out.bytes.includes('Seed:') && !out.bytes.includes('xmpmeta')); assert.ok(out.bytes.length < j.length * 2);
      assert.equal(metaLeft(out.bytes), false);
      // anything left after the re-encode: fail closed, a PNG without text
      const png = await cleanStill(withExif, dir, { left: () => true }); assert.equal(png.ext, '.png'); assert.equal(imageType(png.bytes), 'png'); assert.ok(!png.bytes.includes('secret'));
      // over the cap at every quality: the smallest try comes back (the caller refuses it with 413)
      const small = await cleanStill(withExif, dir, { cap: 1 }); assert.equal(small.ext, '.jpg'); assert.ok(small.bytes.length <= out.bytes.length);
      const webp = path.join(dir, 't.webp'), w = spawnSync(process.env.FFMPEG || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', jpg, webp], { windowsHide: true });
      if (!w.error && w.status === 0) { const ow = await cleanStill(webp, dir); assert.equal(imageType(ow.bytes), 'webp'); assert.equal(ow.ext, '.webp'); assert.equal(metaLeft(ow.bytes), false);
        const wb = fs.readFileSync(webp), chunk = Buffer.concat([Buffer.from('EXIF'), Buffer.from([4, 0, 0, 0]), Buffer.from('II*\0')]), withChunk = Buffer.concat([wb, chunk]); withChunk.writeUInt32LE(withChunk.length - 8, 4);
        assert.equal(metaLeft(withChunk), true); } // a WebP's EXIF chunk counts
    } else console.log('(no ffmpeg here: the JPEG re-encode check was skipped)');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); } }
  console.log('batch 2 ok');
}

{ // batch 3: picture sets (Pick from 9, Compare checkpoints, previews, the style catalog)
  // a set is over when none of its jobs runs or waits; a stopped job with no picture counts as over
  const cells = [{ jobId: 1 }, { jobId: 2 }, { jobId: 3 }];
  assert.equal(setOver(cells, null, []), true);
  assert.equal(setOver(cells, null, [3]), false); // one still waits
  assert.equal(setOver(cells, 2, []), false); // one runs
  assert.equal(setOver(cells, 7, [8, 9]), true); // other jobs: this set has stopped or been cleared
  assert.equal(setOver([{ jobId: 1, entry: {} }, { jobId: 2 }], null, []), true); // job 2 was stopped: no entry, still over
  // Pick from 9: a set seed gives that seed and the next eight; no seed gives nine different numbers
  assert.deepEqual(nineSeeds(5), [5, 6, 7, 8, 9, 10, 11, 12, 13]); assert.deepEqual(nineSeeds(0), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  for (const bad of [-1, undefined, NaN, '']) { const n = nineSeeds(bad, () => 0.5); assert.equal(new Set(n).size, 9); assert.ok(n.every(x => Number.isInteger(x) && x >= 0 && x < 2 ** 32)); } // a rand that repeats still gives nine
  let r = 0; const seq = nineSeeds(-1, () => [0.1, 0.2, 0.1, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9][r++ % 10]); assert.equal(seq.length, 9); assert.equal(new Set(seq).size, 9);
  // Compare checkpoints: same type changes the checkpoint only; another type takes the type's saved defaults, never size or checkpoint
  const form = { arch: 'xl', checkpoint: 'a.safetensors', steps: 30, width: 832 }, defaults = { arch: 'anima', checkpoint: 'x.safetensors', modules: ['ae.safetensors', 'qwen.safetensors'], sampler: 'ER SDE', scheduler: 'simple', steps: 25, cfg: 4, shift: 3, width: 1024, height: 1024 };
  assert.deepEqual(shootoutForm(form, 'b.safetensors', 'xl', { steps: 99 }), { checkpoint: 'b.safetensors' });
  assert.deepEqual(shootoutForm(form, 'b.safetensors', '', { steps: 99 }), { checkpoint: 'b.safetensors' }); // type not known: as the form's
  assert.deepEqual(shootoutForm(form, 'anima.safetensors', 'anima', defaults), { checkpoint: 'anima.safetensors', arch: 'anima', modules: ['ae.safetensors', 'qwen.safetensors'], sampler: 'ER SDE', scheduler: 'simple', steps: 25, cfg: 4, shift: 3 });
  assert.ok(!('width' in shootoutForm(form, 'anima.safetensors', 'anima', defaults)) && !('height' in shootoutForm(form, 'anima.safetensors', 'anima', defaults)));
  assert.deepEqual(shootoutForm(form, 'anima.safetensors', 'anima', defaults, { steps: 40, clipSkip: 2, junk: 1 }), { checkpoint: 'anima.safetensors', arch: 'anima', modules: ['ae.safetensors', 'qwen.safetensors'], sampler: 'ER SDE', scheduler: 'simple', steps: 40, cfg: 4, shift: 3, clipSkip: 2 }); // memory wins over the defaults
  assert.deepEqual(shootoutForm(form, 'b.safetensors', 'xl', {}, { sampler: 'Euler a', cfg: 0 }), { checkpoint: 'b.safetensors', sampler: 'Euler a', cfg: 0 });
  // review fix: text encoder / VAE: the checkpoint's own first, then the type's saved ones when not empty; a type that needs them and has none: null
  assert.ok(NEEDS_PARTS.includes('anima') && !NEEDS_PARTS.includes('xl'));
  assert.equal(shootoutForm(form, 'anima.safetensors', 'anima', { ...defaults, modules: [] }), null);
  assert.deepEqual(shootoutForm(form, 'anima.safetensors', 'anima', { ...defaults, modules: [] }, undefined, ['ae2.safetensors', 'qwen2.safetensors']).modules, ['ae2.safetensors', 'qwen2.safetensors']);
  assert.deepEqual(shootoutForm(form, 'anima.safetensors', 'anima', defaults, undefined, ['own.safetensors']).modules, ['own.safetensors']); // its own wins
  assert.deepEqual(shootoutForm(form, 'anima.safetensors', 'anima', defaults, undefined, []).modules, defaults.modules);
  const animaForm = { arch: 'anima', checkpoint: 'a.safetensors', modules: ['ae.safetensors', 'qwen.safetensors'] };
  assert.deepEqual(shootoutForm(animaForm, 'b.safetensors', 'anima', {}), { checkpoint: 'b.safetensors' }); // same type: the form's own stay
  assert.equal(shootoutForm({ ...animaForm, modules: [] }, 'b.safetensors', 'anima', {}), null);
  // batch 4 review fix: another type never takes the form's text encoder / VAE: its saved ones, even none
  assert.deepEqual(shootoutForm(form, 'z.safetensors', 'flux', { modules: [] }).modules, []);
  assert.deepEqual(shootoutForm(form, 'z.safetensors', 'flux', {}).modules, []);
  assert.deepEqual(shootoutForm({ ...form, modules: ['ae.safetensors', 'qwen.safetensors'] }, 'z.safetensors', 'flux', {}).modules, []);
  assert.equal(shootoutForm({ ...form, modules: ['ae.safetensors', 'qwen.safetensors'] }, 'anima.safetensors', 'anima', {}), null); // the form's are an SDXL form's: refused
  // LoRA previews: the tag at its weight, six trigger words at most, then the test prompt
  assert.equal(previewPrompt('mika', 0.8, 'mika, pink hair', '1girl'), '<lora:mika:0.8>, mika, pink hair, 1girl');
  assert.equal(previewPrompt('mika', 1, 'a, b\nc, d, e, f, g, h', ' 1girl, '), '<lora:mika:1>, a, b, c, d, e, f, 1girl');
  assert.equal(previewPrompt('mika', 1, '', ''), '<lora:mika:1>');
  const lor = [{ name: 'a', preview: '' }, { name: 'b', preview: 'b.png' }, { name: 'c' }, { name: 'd' }];
  assert.deepEqual(needPreview(lor, it => it.name !== 'd').map(x => x.name), ['a', 'c']); assert.deepEqual(needPreview([], () => true), []);
  assert.equal(withoutLoras('<lora:a:0.8>, 1girl, <lora:b:1>, smile'), '1girl, smile'); assert.equal(withoutLoras('1girl, <lora:a:1>'), '1girl'); assert.equal(withoutLoras('<lora:a:1>'), ''); assert.equal(withoutLoras('1girl'), '1girl');
  // style catalog: the same kind, name and type is replaced and goes first; 500 at most
  const it = (name, arch = 'xl', kind = 'tag', n = 1) => ({ id: 'i' + name + n, kind, name, add: name, arch, file: 'f' + n, time: 't' + n });
  let list = catalogPut([], it('by x', 'xl', 'tag', 1)); list = catalogPut(list, it('by y', 'xl', 'tag', 2)); list = catalogPut(list, it('by x', 'xl', 'tag', 3));
  assert.deepEqual(list.map(x => [x.name, x.file]), [['by x', 'f3'], ['by y', 'f2']]);
  assert.equal(catalogPut(list, it('BY X', 'xl', 'tag', 4)).length, 2); // case does not matter
  assert.equal(catalogPut(list, it('by x', 'anima', 'tag', 5)).length, 3); assert.equal(catalogPut(list, it('by x', 'xl', 'lora', 6)).length, 3); // another type, another kind
  let big = []; for (let i = 0; i < CATALOG_MAX + 20; i++) big = catalogPut(big, it('s' + i, 'xl', 'tag', i));
  assert.equal(big.length, CATALOG_MAX); assert.equal(big[0].name, 's' + (CATALOG_MAX + 19)); assert.ok(!big.some(x => x.name === 's0'));
  assert.equal(styleText('tag', '  by greg rutkowski, oil painting '), 'by greg rutkowski, oil painting');
  assert.equal(styleText('lora', 'mika', 0.8, 'mika, pink hair'), '<lora:mika:0.8>, mika, pink hair'); assert.equal(styleText('lora', 'mika', 1, ''), '<lora:mika:1>');
  // the data file's catalog: restored from a backup as a list, 500 at most; anything else becomes an empty list
  const cur = { history: [], rev: {}, albums: [], presets: [], prompts: [], characters: [], catalog: [{ id: 'old' }], settings: { saveFolder: 'C:\\Now' } }, bk = { presets: [], prompts: [], settings: { saveFolder: 'C:\\Now' } };
  assert.deepEqual(restoreData(cur, bk).catalog, [{ id: 'old' }]); // a backup from before the catalog leaves it alone
  assert.deepEqual(restoreData(cur, { ...bk, catalog: [{ id: 'new' }] }).catalog, [{ id: 'new' }]);
  assert.deepEqual(restoreData(cur, { ...bk, catalog: { id: 'x' } }).catalog, []); assert.equal(restoreData(cur, { ...bk, catalog: Array(600).fill({ id: 'z' }) }).catalog.length, 500);
  console.log('batch 3 ok');
}
{ // batch 4: what is in the picture (tags, Find similar, duplicates, the LoRA dataset)
  assert.deepEqual(tagList({ tag: { long_hair: .9, '1girl': .99, ':d': .5, weak: .2, '^_^': .6, blue_eyes: .35 } }), ['1girl', 'long hair', '^_^', ':d', 'blue eyes']);
  assert.deepEqual(tagList({ tag: { ab_cd: .9, c: .8, d: .7 } }, 2), ['ab cd', 'c']); assert.deepEqual(tagList(null), []);
  assert.equal(captionOf(['1girl', 'long hair', 'blue eyes'], { trigger: 'mika', drop: ['blue_eyes'], max: 2 }), 'mika, 1girl, long hair');
  assert.equal(captionOf(['Mika', '1girl', '1girl', 'smile'], { trigger: 'mika' }), 'mika, 1girl, smile'); // the trigger is not repeated, nor a tag
  assert.equal(captionOf(['(long hair:1.2)', 'smile'], { drop: ['long_hair'] }), 'smile'); assert.equal(captionOf([], { trigger: ' mika ' }), 'mika'); assert.equal(captionOf(['a']), 'a');
  assert.deepEqual(promptAsTags('<lora:x:1>, (smile:1.2), long_hair'), ['smile', 'long hair']);
  assert.deepEqual(promptAsTags('ganyu \\(genshin impact\\), BREAK, [blush], {{masterpiece}}, smile, Smile\n:d, ^_^'), ['ganyu (genshin impact)', 'blush', 'masterpiece', 'smile', ':d', '^_^']);
  assert.deepEqual(promptAsTags(''), []); assert.deepEqual(promptAsTags(undefined), []);
  assert.equal(jaccard(['a', 'b'], ['b', 'c']), 1 / 3); assert.equal(jaccard([], []), 0); assert.equal(jaccard(['Long_Hair'], ['long hair']), 1);
  const rows = [{ file: 'x', tags: ['a', 'b', 'c', 'd'] }, { file: 'y', tags: ['a', 'b'] }, { file: 'z', tags: ['q'] }, { file: 'w', tags: ['a', 'b'] }];
  assert.deepEqual(similarTo(['a', 'b'], rows), [{ file: 'y', score: 1 }, { file: 'w', score: 1 }, { file: 'x', score: .5 }]); // best first, ties in order, z cut off
  assert.deepEqual(similarTo(['a', 'b'], rows, 1).map(r => r.file), ['y']); assert.deepEqual(similarTo(['a', 'b'], rows, 200, .6).map(r => r.file), ['y', 'w']);
  const ramp = Array.from({ length: 72 }, (_, i) => (i % 9) * 10), mirror = Array.from({ length: 72 }, (_, i) => (8 - i % 9) * 10);
  assert.equal(dhash(ramp), 'ffffffffffffffff'); assert.equal(dhash(mirror), '0000000000000000');
  assert.equal(hamming(dhash(ramp), dhash(mirror)), 64); assert.equal(hamming(dhash(ramp), dhash(ramp)), 0);
  assert.equal(hamming('0000000000000000', '000000000000000f'), 4); assert.equal(hamming('8000000000000001', '0000000000000000'), 2); assert.equal(hamming('zz', '0000000000000000'), 64);
  const a = { f: 'a', dh: '0000000000000000' }, b = { f: 'b', dh: '0000000000000007' }, c = { f: 'c', dh: '00000000000001ff' }, d = { f: 'd', dh: 'ffffffffffffffff' }, e = { f: 'e', dh: 'bad' };
  assert.deepEqual(nearGroups([a, b, c, d, e]).map(g => g.map(x => x.f)), [['a', 'b', 'c']]); // a~b and b~c: one group (a and c are 9 bits apart)
  assert.deepEqual(nearGroups([a, b, c, d], 6, (x, y) => x.f === 'a' && y.f === 'b').map(g => g.map(x => x.f)), [['b', 'c']]); // skip keeps a pair apart
  assert.deepEqual(nearGroups([a, c], 6), []); assert.deepEqual(nearGroups([a, b], 2), []);
  const k = (o) => ({ time: '2026-01-02', saved: true, w: 100, h: 100, ...o });
  assert.equal(keeper([k({ id: 1 }), k({ id: 2, fav: true })]).id, 2);
  assert.equal(keeper([k({ id: 1 }), k({ id: 2, albums: ['x'] })]).id, 2);
  assert.equal(keeper([k({ id: 1, saved: false }), k({ id: 2 })]).id, 2);
  assert.equal(keeper([k({ id: 1 }), k({ id: 2, w: 200 })]).id, 2);
  assert.equal(keeper([k({ id: 1, time: '2026-01-03' }), k({ id: 2, time: '2026-01-01' })]).id, 2);
  assert.equal(keeper([k({ id: 1, fav: true, w: 10 }), k({ id: 2, albums: ['x'], w: 999 })]).id, 1); // a favorite wins over everything else
  assert.equal(pickTagger(['wd14-vit.v1', 'wd-vit-tagger-v3']), 'wd-vit-tagger-v3'); assert.equal(pickTagger(['other']), 'other'); assert.equal(pickTagger([]), '');
  // the index in a temp folder: tags kept, a changed file starts over, incognito pictures never in it, the tagger never while busy
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b4-'));
  try {
    const pic = path.join(dir, 'p1.png'), pinc = path.join(dir, 'inc.png'), file = path.join(dir, 'picture-index.json');
    fs.writeFileSync(pic, Buffer.from('89504e470d0a1a0a00', 'hex')); fs.writeFileSync(pinc, Buffer.from('89504e470d0a1a0a11', 'hex'));
    const hist = [{ file: pic, time: 't1', prompt: '1girl, smile, outdoors, blue sky, cloud, tree, grass, long hair' }, { file: pinc, time: 't2', incog: true, prompt: 'secret' }];
    const sent = [], st = { autoTag: false }; let isBusy = false;
    const forge = async (m, p, body) => { sent.push([p, body?.model]); if (p === '/tagger/v1/interrogators') return { models: ['wd14-vit.v1', 'wd-vit-tagger-v3'] }; if (p === '/tagger/v1/interrogate') return { caption: { tag: { '1girl': .99, long_hair: .9, weak: .2 } } }; };
    const mk = () => picsSetup({ file, forge, forgeUp: async () => true, busy: () => isBusy, history: () => hist, entryOf: (f, t) => hist.find(h => h.file === f && h.time === t),
      incognito: () => false, settings: () => st, exportDir: f => { fs.mkdirSync(f, { recursive: true }); return path.resolve(f); }, keepFolder: () => {} });
    const call = (r, m, p, body) => r(new URL('http://x/studio/pics/' + p), { method: m }, body ? JSON.stringify(body) : '');
    let r = mk(), s1 = await call(r, 'GET', 'tags');
    assert.equal(s1.state, 'off'); assert.equal(s1.tagger, true); assert.equal(s1.total, 1); assert.equal(s1.done, 0); // the incognito picture is not counted
    const wait = ms => new Promise(ok => setTimeout(ok, ms));
    isBusy = true; await assert.rejects(call(r, 'POST', 'tag', { file: pic, time: 't1' }), e => e.code === 409); // never while a picture is being made
    st.autoTag = true; assert.equal((await call(r, 'GET', 'tags')).state, 'working'); await wait(100); // the background run starts, and waits
    assert.ok(!sent.some(([p]) => p === '/tagger/v1/interrogate')); isBusy = false;
    await assert.rejects(call(r, 'POST', 'tag', { file: pinc, time: 't2' }), e => e.code === 409); // never an incognito picture
    for (let i = 0; i < 50 && (await call(r, 'GET', 'tags')).state !== 'done'; i++) await wait(50); // the next kick: tagged in the background
    assert.deepEqual(await call(r, 'POST', 'tag', { file: pic, time: 't1' }), { tags: '1girl, long hair' }); // known: not asked again
    assert.equal(sent.filter(([p]) => p === '/tagger/v1/interrogate').length, 1);
    assert.deepEqual(sent.find(([p]) => p === '/tagger/v1/interrogate'), ['/tagger/v1/interrogate', 'wd-vit-tagger-v3']);
    const s2 = await call(r, 'GET', 'tags'); assert.equal(s2.state, 'done'); assert.deepEqual(s2.tags, { [pic]: '1girl, long hair' });
    assert.deepEqual(await call(r, 'POST', 'hashes', { rows: [{ file: pic, time: 't1', dh: '0123456789abcdef' }, { file: pinc, time: 't2', dh: '0123456789abcdef' }, { file: pic, time: 't1', dh: 'nope' }] }), { kept: 1 });
    assert.deepEqual(await call(r, 'GET', 'hashes'), { [pic]: '0123456789abcdef' });
    r.flush();
    const disk = JSON.parse(fs.readFileSync(file, 'utf8')); assert.equal(disk.v, 1); assert.deepEqual(Object.keys(disk.files), [pic.toLowerCase()]); assert.equal(disk.files[pic.toLowerCase()].tags, '1girl, long hair');
    assert.ok(!fs.readFileSync(file, 'utf8').includes('inc.png') && !fs.readFileSync(file, 'utf8').includes('secret'));
    fs.appendFileSync(pic, 'more'); // the file changed: a new run of Studio starts its row over
    r = mk(); const s3 = await call(r, 'GET', 'tags'); assert.equal(s3.done, 0); assert.deepEqual(s3.tags, {}); assert.deepEqual(await call(r, 'GET', 'hashes'), {});
    // exact copies: same bytes, grouped; another size is not
    const cp = path.join(dir, 'p1 copy.png'); fs.copyFileSync(pic, cp); hist.push({ file: cp, time: 't3', prompt: hist[0].prompt });
    const other = path.join(dir, 'p2.png'); fs.writeFileSync(other, 'xx'); hist.push({ file: other, time: 't4' });
    assert.deepEqual(await call(r, 'POST', 'exact', {}), { groups: [[{ file: pic, time: 't1' }, { file: cp, time: 't3' }]] });
    // the dataset: 001.png + 001.txt "trigger, tags"; tags from the tagger, the clip skipped; the same folder again is refused
    hist.push({ file: path.join(dir, 'c.mp4'), time: 't5', kind: 'video' });
    const ds = path.join(dir, 'ds1'), files = [{ file: pic, time: 't1' }, { file: path.join(dir, 'c.mp4'), time: 't5' }, { file: 'C:\\nope.png', time: 'x' }];
    await assert.rejects(call(r, 'POST', 'dataset', { files, folder: ds, trigger: 'a\nb' }), e => e.code === 400);
    await assert.rejects(call(r, 'POST', 'dataset', { files, folder: ds, max: 4 }), e => e.code === 400);
    let v = await call(r, 'POST', 'dataset', { files, folder: ds, trigger: 'mika', drop: ['long_hair'] });
    for (let i = 0; v.busy && i < 100; i++) { await new Promise(ok => setTimeout(ok, 20)); v = await call(r, 'GET', 'dataset'); }
    assert.equal(v.busy, false); assert.equal(v.images, 1); assert.equal(v.skipped, 2); assert.equal(v.error, '');
    assert.deepEqual(fs.readdirSync(ds).sort(), ['.studio-dataset', '001.png', '001.txt']); assert.equal(fs.readFileSync(path.join(ds, '001.txt'), 'utf8'), 'mika, 1girl');
    await assert.rejects(call(r, 'POST', 'dataset', { files, folder: ds, trigger: 'mika' }), e => e.code === 409 && /already has files/.test(e.message));
    { // made from one picture: the looks that its captions leave out are noted, for the LoRA to list them
      const at = path.join(dir, 'ds-one'); let w = await call(r, 'POST', 'dataset', { files: [{ file: cp, time: 't3' }], folder: at, trigger: 'mika', tagger: false, drop: ['blonde hair', 'green\neyes', 'maid outfit'], looks: ['blonde hair', 'green\neyes', 5] });
      for (let i = 0; w.busy && i < 100; i++) { await new Promise(ok => setTimeout(ok, 20)); w = await call(r, 'GET', 'dataset'); }
      assert.deepEqual([looksOf(at), looksOf(ds), looksOf(path.join(dir, 'none'))], ['blonde hair, green eyes', '', '']);
      const [alone, pose, outfit] = versionPrompts('mika', false, '1girl, solo', looksOf(at)).map(p => p.text); assert.ok(/^mika, 1girl, solo, looking/.test(alone) && [pose, outfit].every(t => t.startsWith('mika, 1girl, solo, blonde hair, green eyes, ')));
      assert.equal(versionPrompts('mika', true, '', 'blonde hair')[1].text, 'mika with blonde hair, sitting on a chair and smiling at the viewer');
      assert.deepEqual(looksIn(['long silver hair', 'maid outfit', 'emerald eyes', 'mole'], ['long silver hair', 'mole', 'red eyes']), ['long silver hair', 'emerald eyes', 'mole'], 'a typed outfit is left out of the captions, but it is no look');
    }
    // without the tagger: the prompt's own tags (it reads like tags)
    const ds2 = path.join(dir, 'ds2'); v = await call(r, 'POST', 'dataset', { files: [{ file: cp, time: 't3' }], folder: ds2, trigger: 'mika', tagger: false, max: 5 });
    for (let i = 0; v.busy && i < 100; i++) { await new Promise(ok => setTimeout(ok, 20)); v = await call(r, 'GET', 'dataset'); }
    assert.equal(fs.readFileSync(path.join(ds2, '001.txt'), 'utf8'), 'mika, 1girl, smile, outdoors, blue sky, cloud');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log('batch 4 ok');
}
{ // batch 4 review fixes: exact copies by real file, the tagger's rests and waits, dataset folders, Discord's metadata check
  const seg = (m, body) => { const b = Buffer.alloc(4 + body.length); b[0] = 0xff; b[1] = m; b.writeUInt16BE(body.length + 2, 2); Buffer.from(body).copy(b, 4); return b; };
  const jpg = (...mid) => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, 'JFIF\0xx'), ...mid, seg(0xda, 'sos'), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4]), Buffer.from([0xff, 0xd9])]);
  assert.equal(metaLeft(jpg(), 'jpg'), false);
  assert.equal(metaLeft(Buffer.concat([jpg(), Buffer.from('prompt')]), 'jpg'), true); // text after the end
  assert.equal(metaLeft(jpg().subarray(0, -2), 'jpg'), true); // no end marker
  assert.equal(metaLeft(jpg(seg(0xe1, 'Exif\0\0prompt')), 'jpg'), true);
  const j2 = jpg(), at = j2.length - 2; // a comment after the first scan (progressive JPEGs have segments there)
  assert.equal(metaLeft(Buffer.concat([j2.subarray(0, at), seg(0xfe, 'a prompt'), j2.subarray(at)]), 'jpg'), true);
  assert.equal(metaLeft(Buffer.concat([j2.subarray(0, at), seg(0xc4, 'huff'), seg(0xda, 'sos'), Buffer.from([7]), j2.subarray(at)]), 'jpg'), false);
  const chunk = (id, n) => { const b = Buffer.alloc(8 + n + (n & 1)); b.write(id, 0, 'latin1'); b.writeUInt32LE(n, 4); return b; };
  const webp = (...cs) => { const body = Buffer.concat([Buffer.from('WEBP'), ...cs]), h = Buffer.alloc(8); h.write('RIFF'); h.writeUInt32LE(body.length, 4); return Buffer.concat([h, body]); };
  assert.equal(metaLeft(webp(chunk('VP8X', 10), chunk('ICCP', 3), chunk('VP8 ', 5)), 'webp'), false);
  assert.equal(metaLeft(webp(chunk('VP8 ', 4), chunk('EXIF', 4)), 'webp'), true);
  assert.equal(metaLeft(webp(chunk('VP8 ', 4), chunk('ABCD', 4)), 'webp'), true); // an unknown chunk counts
  const bad = webp(chunk('VP8 ', 4)); bad.writeUInt32LE(99, 16); assert.equal(metaLeft(bad, 'webp'), true); // a length past the end
  assert.equal(metaLeft(Buffer.concat([webp(chunk('VP8 ', 4)), Buffer.from('x')]), 'webp'), true); // bytes after the RIFF
  const dirent = n => ({ name: n, isFile: () => true });
  assert.equal(datasetDir(['.studio-dataset', '001.png', '001.txt'].map(dirent)), true); assert.equal(datasetDir(['.Studio-Dataset'].map(dirent)), true);
  assert.equal(datasetDir(['001.png', '001.txt', 'notes.md'].map(dirent)), false); // Forge's infotext .txt beside each picture: not a dataset (batch 5 review)
  assert.equal(datasetDir(['a.png', 'b.txt', 'readme.txt'].map(dirent)), false); assert.equal(datasetDir([]), false);
  assert.equal(datasetDir([{ name: '.studio-dataset', isFile: () => false }]), false);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b4r-'));
  try {
    const pic = path.join(dir, 'p1.png'), cp = path.join(dir, 'p1 copy.png'), hl = path.join(dir, 'p1 link.png'), file = path.join(dir, 'picture-index.json');
    fs.writeFileSync(pic, 'same bytes'); fs.copyFileSync(pic, cp); fs.linkSync(pic, hl);
    const hist = [{ file: pic, time: 't1' }, { file: pic, time: 't2' }, { file: hl, time: 't3' }, { file: cp, time: 't4' }]; // t2: the same file again (a name overwritten)
    let failList = 1, hang = false; const sent = [], st = { autoTag: false };
    const forge = async (m, p) => { sent.push(p);
      if (p === '/tagger/v1/interrogators') { if (failList-- > 0) throw new Error('Forge 404: not ready'); return { models: ['wd-vit-tagger-v3'] }; }
      if (hang) return new Promise(() => {}); return { caption: { tag: { '1girl': .9 } } }; };
    const r = picsSetup({ file, forge, forgeUp: async () => true, busy: () => false, history: () => hist, entryOf: (f, t) => hist.find(h => h.file === f && h.time === t),
      incognito: () => false, settings: () => st, exportDir: f => f, keepFolder: () => {} });
    const call = (m, p, body) => r(new URL('http://x/studio/pics/' + p), { method: m }, body ? JSON.stringify(body) : '');
    assert.deepEqual(await call('POST', 'exact', {}), { groups: [[{ file: pic, time: 't1' }, { file: cp, time: 't4' }]] }); // one entry per real file: t2 and the hard link are the same file
    fs.writeFileSync(cp, 'other byte'); // same size, new bytes, changed after it was hashed
    assert.deepEqual(await call('POST', 'exact', {}), { groups: [] });
    // a failed tagger list is not kept: asked again next time
    assert.equal((await call('GET', 'tags')).tagger, false); assert.equal((await call('GET', 'tags')).tagger, true);
    hang = true; TAG_WAIT.ms = 60; // a tagger that never answers gives up
    await assert.rejects(call('POST', 'tag', { file: pic, time: 't1' }), /did not answer in time/);
    hang = false; TAG_WAIT.ms = 180e3;
    // pictures too big for the tagger are skipped for good and never make the run rest: the small one after them still gets its tags
    const big = [1, 2, 3].map(i => path.join(dir, `big${i}.png`)); for (const f of big) { fs.writeFileSync(f, ''); fs.truncateSync(f, 21 * 2 ** 20); }
    hist.length = 0; hist.push(...big.map((f, i) => ({ file: f, time: 'b' + i })), { file: cp, time: 't4' });
    st.autoTag = true; sent.length = 0;
    for (let i = 0; i < 60 && !(await call('GET', 'tags')).tags[cp]; i++) await new Promise(ok => setTimeout(ok, 50));
    assert.equal((await call('GET', 'tags')).tags[cp], '1girl'); assert.equal(sent.filter(p => p === '/tagger/v1/interrogate').length, 1);
    st.autoTag = false; r.flush();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log('batch 4 review ok');
}
{ // batch 5: the prompt helper (Ollama), Surprise me, the CivitAI picture feed
  assert.equal(helperStyle('xl'), 'tags'); assert.equal(helperStyle('sd'), 'tags'); assert.equal(helperStyle('anima'), 'sentences'); assert.equal(helperStyle('krea'), 'sentences'); assert.equal(helperStyle(''), 'sentences');
  assert.ok(modelOk('gemma3:4b') && MODELS.every(modelOk)); for (const bad of ['a b', 'x;y', '--flag', '', 'a'.repeat(70), null]) assert.equal(modelOk(bad), false);
  const pr = protect('<lora:mika:0.8>, 1girl, smile, <lora:style one:1>, outdoors');
  assert.deepEqual(pr, { text: '1girl, smile, outdoors', loras: ['<lora:mika:0.8>', '<lora:style one:1>'] });
  assert.equal(restore(pr.text, pr.loras), '1girl, smile, outdoors, <lora:mika:0.8>, <lora:style one:1>');
  assert.equal(restore('A girl smiles.', ['<lora:a:1>']), 'A girl smiles. <lora:a:1>'); assert.equal(restore('x', []), 'x'); assert.deepEqual(protect(''), { text: '', loras: [] });
  assert.equal(cleanAnswer('<think>x</think>"1girl, Long_Hair, smile, 1girl"', 'tags'), '1girl, long hair, smile');
  assert.equal(cleanAnswer('Here is your prompt:\n```\n1girl, ^_^, o_o, {red dress, hat|blue dress}, __Outfits__, a b c d e f g\n```', 'tags'), '1girl, ^_^, o_o, {red dress, hat|blue dress}, __Outfits__');
  assert.equal(cleanAnswer('- 1girl\n- smile.', 'tags'), '1girl, smile'); assert.equal(cleanAnswer('<think>only thinking', 'tags'), ''); assert.equal(cleanAnswer('', 'sentences'), '');
  assert.equal(cleanAnswer('Sure, here it is:\n"A girl stands in the rain.\n\nShe smiles."', 'sentences'), 'A girl stands in the rain. She smiles.');
  assert.ok(cleanAnswer('Word. '.repeat(400), 'sentences').length <= 1200); assert.equal(cleanAnswer(', , ,', 'tags'), '');
  assert.equal(cleanAnswer(Array.from({ length: 50 }, (_, i) => 't' + i).join(', '), 'tags').split(', ').length, 40);
  assert.equal(slotsKept('a {b|c}, __hair__', 'x {b|c} __hair__'), true); assert.equal(slotsKept('a {b|c}', 'a b'), false); assert.equal(slotsKept('plain', ''), true);
  assert.match(ollamaPrompt('convert', 'tags', 'x').system, /Keep anything inside \{ \}/); assert.equal(ollamaPrompt('convert', 'tags', 'x').prompt, 'x');
  assert.match(ollamaPrompt('idea', 'sentences', 'a girl').system, /plain English/); assert.match(ollamaPrompt('idea', 'sentences', 'a girl').prompt, /a girl$/);
  assert.match(ollamaPrompt('surprise', 'tags', 'Start: 1girl').system, /Do not repeat the start/);
  // the routes, with fetch stubbed: no ollama.exe → nothing is asked; a running one → the answer cleaned, the model unloaded at once
  const realFetch = globalThis.fetch, asked = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b5-')), realPath = process.env.PATH;
  let tags = { models: [{ name: 'huihui_ai/qwen2.5-abliterate:7b-instruct' }, { name: 'other:1b' }] };
  globalThis.fetch = async (u, o = {}) => { asked.push([String(u).replace('http://127.0.0.1:11434', ''), o.body ? JSON.parse(o.body) : null]);
    const p = String(u).replace('http://127.0.0.1:11434', ''), json = j => ({ ok: true, status: 200, json: async () => j });
    if (p === '/api/tags') return json(tags); if (p === '/api/generate') return json({ response: '"1girl, Long_Hair, smile"\n' }); return { ok: false, status: 404, json: async () => ({ error: 'nope' }) }; };
  try {
    process.env.PATH = tmp; const set = { helperModel: 'other:1b' };
    const r = ollamaSetup({ settings: () => set, localAppData: tmp }), call = (m, p, b) => r(new URL('http://x/studio/ollama' + p), { method: m }, b ? JSON.stringify(b) : '');
    const s0 = await call('GET', ''); assert.equal(s0.exe, false); assert.equal(s0.up, false); assert.equal(asked.length, 0);
    await assert.rejects(call('POST', '/pull', { model: '--flag' }), e => e.code === 400);
    await assert.rejects(call('POST', '/start', {}), e => e.code === 409 && /not installed/.test(e.message));
    fs.mkdirSync(path.join(tmp, 'Programs', 'Ollama'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'Programs', 'Ollama', 'ollama.exe'), '');
    const s1 = await call('GET', '?fresh=1'); assert.equal(s1.exe, true); assert.equal(s1.up, true); assert.equal(s1.models.length, 2); assert.equal(s1.winget, false);
    await assert.rejects(call('POST', '/install', {}), e => e.code === 409);
    const a = await call('POST', '/ask', { task: 'idea', style: 'tags', text: 'a girl' });
    assert.equal(a.text, '1girl, long hair, smile'); assert.equal(a.model, 'other:1b');
    const gen = asked.find(x => x[0] === '/api/generate')[1]; assert.equal(gen.keep_alive, 0); assert.equal(gen.stream, false); assert.equal(gen.model, 'other:1b');
    set.helperModel = 'gone:1b'; await call('POST', '/ask', { task: 'convert', style: 'sentences', text: 'x' }); assert.equal(asked.at(-1)[1].model, 'huihui_ai/qwen2.5-abliterate:7b-instruct'); // not installed: the first one
    await assert.rejects(call('POST', '/ask', { task: 'nope', style: 'tags', text: 'x' }), e => e.code === 400);
    await assert.rejects(call('POST', '/ask', { task: 'idea', style: 'tags', text: 'x'.repeat(4001) }), e => e.code === 413);
    tags = { models: [] }; await assert.rejects(call('POST', '/ask', { task: 'idea', style: 'tags', text: 'x' }), e => e.code === 409 && /no model yet/.test(e.message));
    assert.ok(asked.every(([p]) => p.startsWith('/api/')));
  } finally { globalThis.fetch = realFetch; process.env.PATH = realPath; fs.rmSync(tmp, { recursive: true, force: true }); }
  // Surprise me: fixed picks for a fixed rand, never the adult group, swapped not stacked
  let n = 0; const seq = () => [0, 0.5, 0.99, 0.25][n++ % 4];
  const s1 = surprise(seq, 'tags'); n = 0; assert.deepEqual(surprise(seq, 'tags'), s1);
  assert.deepEqual(s1.kinds, ['Pose', 'Outfit', 'Place', 'Mood']); assert.equal(s1.parts[1], OUTFITS[15].tags); assert.equal(s1.parts[2], SCENES[29].tags); assert.equal(s1.parts[3], LOOKS[3].tags);
  n = 0; assert.equal(surprise(seq, 'text').parts[1], OUTFITS[15].text);
  assert.equal(surprise(Math.random, 'tags', undefined, { outfit: false }).parts.length, 3); assert.deepEqual(surprise(() => 0, 'tags', undefined, { outfit: false }).kinds, ['Pose', 'Place', 'Mood']);
  const spicy = new Set(BUILTIN_POSES.filter(p => p.cat === ADULT_CAT).map(p => p.name));
  for (let i = 0; i < 500; i++) assert.ok(!spicy.has(surprise(Math.random, 'tags').names[0]));
  assert.ok(OUTFITS.length >= 30 && SCENES.length >= 30 && LOOKS.length >= 15);
  const first = swapSurprise('1girl, mika, smile', null, ['standing', 'sundress, sun hat']);
  assert.equal(first, '1girl, mika, smile, standing, sundress, sun hat');
  assert.equal(swapSurprise(first, ['standing', 'sundress, sun hat'], ['sitting']), '1girl, mika, smile, sitting');
  assert.equal(swapSurprise('standing, 1girl, sundress', ['standing', 'sundress, sun hat'], ['x']), 'standing, 1girl, sundress, x'); // the old ones are not all there: added
  assert.equal(swapSurprise('smile, 1girl, smile', ['smile'], ['x']), 'smile, 1girl, x'); // the last copy goes; the one typed before stays
  // CivitAI pictures
  assert.equal(nsfwNum(4), 4); assert.equal(nsfwNum('None'), 1); assert.equal(nsfwNum('Soft'), 2); assert.equal(nsfwNum('X'), 8); assert.equal(nsfwNum('XXX'), 16); assert.equal(nsfwNum('weird'), 32); assert.equal(nsfwNum(undefined), 32); assert.equal(nsfwNum('constructor'), 32);
  assert.ok(!isMature({ nsfwLevel: nsfwNum('Soft') }) && isMature({ nsfwLevel: nsfwNum('Mature') }) && isMature({ nsfwLevel: nsfwNum('?') }));
  const img = { id: 7, type: 'image', url: 'https://image.civitai.com/a/b/original=true/c.jpeg', width: 832, height: 1216, nsfwLevel: 'None', username: 'Mika',
    stats: { likeCount: 3, heartCount: 2, laughCount: 1, cryCount: 0 }, meta: { prompt: 'p', comfy: '{"huge": 1}' } };
  assert.deepEqual(slimPic(img), { id: 7, url: img.url, w: 832, h: 1216, nsfwLevel: 1, user: 'Mika', likes: 6, meta: { prompt: 'p' } });
  assert.equal(slimPic({ ...img, type: 'video' }), null); assert.equal(slimPic({ ...img, url: 'https://evil.example/c.jpeg' }), null); assert.equal(slimPic(null), null);
  assert.equal(slimPic({ ...img, meta: null }).meta, null);
  const meta = { prompt: '1girl, smile, <lora:Mika_v2:0.8>', negativePrompt: 'lowres, bad hands', steps: 28, sampler: 'Euler a', cfgScale: 5.5, seed: 1234567890123, Size: '832x1216',
    Model: 'illu, merged', 'Model hash': 'd463b3a7de', clipSkip: 2, 'Schedule type': 'Karras', comfy: 'x',
    resources: [{ name: 'Mika_v2', type: 'lora', weight: 0.8, hash: 'AA11BB22CC' }, { hash: 'd463b3a7de', name: 'illu, merged', type: 'model' }],
    hashes: { model: 'd463b3a7de', 'lora:Mika_v2': 'aa11bb22cc', 'lora:Other': 'ff00ff00ff', vae: 'e3b0c44298' },
    civitaiResources: [{ type: 'checkpoint', modelVersionId: 111 }, { type: 'lora', weight: 0.6, modelVersionId: 222 }] };
  const it = metaToInfotext(meta), back = parseInfo(it);
  assert.equal(back.prompt, meta.prompt); assert.equal(back.negative, meta.negativePrompt);
  assert.deepEqual([back.params.Steps, back.params.Sampler, back.params['CFG scale'], back.params.Seed, back.params.Size, back.params.Model, back.params['Clip skip'], back.params['Schedule type']],
    ['28', 'Euler a', '5.5', '1234567890123', '832x1216', 'illu, merged', '2', 'Karras']);
  const form = infotextToForm(it).form; assert.equal(form.steps, 28); assert.equal(form.cfg, 5.5); assert.equal(form.width, 832); assert.equal(form.height, 1216); assert.equal(form.scheduler, 'Karras');
  assert.equal(parseInfo(metaToInfotext({ prompt: 'a\nb', steps: 4, width: 512, height: 768, seed: 1 })).params.Size, '512x768');
  assert.equal(metaToInfotext({ comfy: 'x' }), ''); assert.equal(metaToInfotext(null), '');
  const pr2 = picResources(meta);
  assert.equal(pr2.filter(r => r.hash === 'd463b3a7de').length, 1); assert.equal(pr2.filter(r => r.hash === 'aa11bb22cc').length, 1); // resources, hashes and Model hash: once each
  assert.deepEqual(pr2.find(r => r.hash === 'aa11bb22cc'), { kind: 'lora', name: 'Mika_v2', weight: 0.8, versionId: 0, hash: 'aa11bb22cc' });
  assert.ok(pr2.some(r => r.versionId === 222 && r.kind === 'lora' && r.weight === 0.6) && pr2.some(r => r.name === 'Other' && r.hash === 'ff00ff00ff'));
  assert.equal(pr2.length, 5); assert.ok(!pr2.some(r => r.hash === 'e3b0c44298')); assert.deepEqual(picResources(undefined), []);
  assert.equal(fixLoraNames('1girl, <lora:Mika_v2:0.8>, smile', [{ name: 'Mika_v2', installedName: 'mika-anima-v2', weight: 0.8 }, { name: '', files: ['shiny'], installedName: 'shiny_style', weight: 0.6 }]),
    '1girl, <lora:mika-anima-v2:0.8>, smile, <lora:shiny_style:0.6>');
  assert.equal(fixLoraNames('a, <lora:shiny:1>', [{ name: 'Shiny Style', files: ['shiny'], installedName: 'shiny_style', weight: 0.6 }]), 'a, <lora:shiny_style:1>'); // a CivitAI file name in the tag
  assert.equal(fixLoraNames('', [{ installedName: 'x' }]), '<lora:x:1>'); assert.equal(fixLoraNames('a', [{ name: 'y', installedName: '' }]), 'a');
  console.log('batch 5 ok');
}
{ // batch 5 review fixes: CivitAI settings read straight from meta, outside values clamped, made-up LoRA tags, unrated pictures, pulls, the feed cache
  const m = { prompt: '1girl, smile', negativePrompt: '(worst quality:1.4), (low quality:1.4), bad hands', steps: 20, seed: 5 };
  const r = infotextToForm(metaParts(m));
  assert.equal(r.form.negative, m.negativePrompt); assert.equal(r.form.prompt, '1girl, smile'); assert.equal(r.form.steps, 20); assert.equal(r.form.seed, 5);
  assert.deepEqual(metaParts({ prompt: 'a', negativePrompt: 'b', steps: 4, Size: '512x768' }), { prompt: 'a', negative: 'b', params: { Steps: '4', Size: '512x768' } });
  assert.equal(metaParts({ comfy: 'x' }), null); assert.equal(infotextToForm(metaParts({ prompt: 'only a prompt' })).form.prompt, 'only a prompt');
  assert.equal(metaToInfotext({ prompt: 'p', steps: 28, sampler: 'Euler a' }), 'p\nSteps: 28, Sampler: Euler a');
  const big = infotextToForm('a\nSteps: 999, Size: 99999x10, CFG scale: 100, Seed: 1, Clip skip: 40, Hires upscale: 9, Denoising strength: 3').form;
  assert.deepEqual([big.steps, big.width, big.height, big.cfg, big.clipSkip, big.hrScale, big.hrDenoise, big.seed], [150, 8192, 64, 30, 12, 4, 1, 1]);
  assert.equal(infotextToForm('a\nSteps: 28, Size: 832x1216, CFG scale: 5').form.width, 832); // within the limits: as it was
  assert.equal(cleanAnswer('1girl, <lora:made_up:0.8>, smile, <lyco:x:1>, <hypernet:y:1>', 'tags'), '1girl, smile');
  assert.equal(cleanAnswer('A girl <lora:x:1> smiles.', 'sentences'), 'A girl smiles.');
  for (const v of [0, -1, 3, 1.5, NaN, Infinity]) assert.equal(nsfwNum(v), 32); for (const v of [1, 2, 4, 8, 16, 32]) assert.equal(nsfwNum(v), v);
  const ol = ollamaSetup({ settings: () => ({}), localAppData: os.tmpdir() });
  await assert.rejects(ol(new URL('http://x/studio/ollama/pull'), { method: 'POST' }, JSON.stringify({ model: 'gemma3:4b' })), e => e.code === 400); // a valid name, but not offered
  let n = 0; const c = ttlCache(async u => ({ u, n: ++n }), 2);
  assert.equal((await c('a', 1e4)).n, 1); assert.equal((await c('a', 1e4)).n, 1); // kept
  assert.equal((await c('b', -1)).n, 2); assert.equal((await c('b', -1)).n, 3); // past its time: asked again
  assert.equal((await c('d', 1e4, x => ({ kept: x.n }))).kept, 4); // shape: only that is kept
  const page = slimPage({ items: [{ id: 1, type: 'image', url: 'https://image.civitai.com/a/b/original=true/c.jpeg', nsfwLevel: 'None', meta: { prompt: 'p', comfy: '{"huge":1}', workflow: {} } }, { id: 2, type: 'video', url: 'https://image.civitai.com/v.mp4' }], metadata: { nextCursor: 'n2' } });
  assert.equal(page.items.length, 1); assert.deepEqual(page.items[0].meta, { prompt: 'p' }); assert.equal(page.next, 'n2'); assert.deepEqual(slimPage(null), { items: [], next: null });
  console.log('batch 5 review ok');
}
{ // batch 6: the saved queue and "Start at", the Train a LoRA tab (OneTrainer)
  const done = () => {}, job = { id: 3, kind: 'gen', body: { payload: { prompt: 'x' } }, set: { id: 1, i: 2 }, onDone: done, count: 2, done: 0 };
  const kept = jobForDisk(job); assert.equal('onDone' in kept, false); assert.deepEqual(kept.set, { id: 1, i: 2 }); assert.equal(kept.body, job.body); assert.equal(job.onDone, done); // the page's job is left as it is
  assert.equal(jobForDisk({ ...job, pageOnly: true }), null); assert.equal(jobForDisk({ ...job, kind: 'manga', manga: { leaf: 1 } }), null); assert.equal(jobForDisk(null), null);
  assert.deepEqual(JSON.parse(JSON.stringify(jobForDisk({ id: 1, kind: 'gen', body: {}, form: { prompt: 'p' }, thumb: '' }))), { id: 1, kind: 'gen', body: {}, form: { prompt: 'p' }, thumb: '' });
  const at = (h, mi = 0) => new Date(2026, 11, 10, h, mi, 0, 0);
  assert.equal(dueAt('02:00', at(1)), 36e5); assert.equal(dueAt('02:00', at(3)), 23 * 36e5); assert.equal(dueAt('02:00', at(2)), 24 * 36e5); // the same minute: tomorrow
  assert.equal(dueAt('23:30', at(23, 0)), 30 * 6e4); assert.equal(dueAt('2:00', at(1)), null); assert.equal(dueAt('25:00', at(1)), null); assert.equal(dueAt('', at(1)), null);
  const q = { token: 'tabA', page: 'pageA', order: [1, 2] }, alive = id => id === 'pageA', gone = () => false;
  assert.equal(queueFor(q, 'tabA', alive), true); // a reload of the owner (same token, new page)
  assert.equal(queueFor(q, 'tabB', alive), false); // another tab while the owner's page lives
  assert.equal(queueFor(q, 'tabB', gone, true), true); // the owner's page is gone: the next one takes them (by the GET that hands them over)
  assert.equal(queueFor({ ...q, order: [] }, 'tabB', alive), true); assert.equal(queueFor({ ...q, token: '' }, 'tabB', alive, true), true); // nothing kept, or no owner yet
  // OneTrainer
assert.equal(KINDS.xl.preset, 'training_presets/SDXL/#sdxl 1.0 LoRA.json');
  assert.deepEqual(trainProgress('epoch:  30%|███       | 3/10 [05:00<11:40, 100.00s/it]'), { epoch: 3, epochs: 10 });
  assert.deepEqual(trainProgress('step:  45%|████▌     | 45/100 [00:30<00:37,  1.47it/s, loss=0.123, smooth loss=0.118]'), { step: 45, steps: 100, loss: 0.123 });
  assert.deepEqual(trainProgress('\x1b[Astep: 100%|##########| 4/4 [00:01<00:00, 4.00it/s, loss=0.1]'), { step: 4, steps: 4, loss: 0.1 });
  assert.deepEqual(trainProgress('step:   0%|          | 0/100 [00:00<?, ?it/s]'), { step: 0, steps: 100 });
  assert.equal(trainProgress('validation_step: 50%|##| 1/2'), null); assert.equal(trainProgress('Saving C:\\x.safetensors'), null); assert.equal(trainProgress(''), null);
  const cfg = trainConfig({ base: 'C:\\F\\models\\Stable-diffusion\\illu.safetensors', out: 'C:\\S\\train\\mika\\out\\mika.safetensors', concepts: 'C:\\S\\train\\mika\\concepts.json', work: 'C:\\S\\train\\mika', epochs: 10, rank: 16, lr: 1e-4 });
  assert.equal(cfg.lora_alpha, 8); assert.equal(cfg.tensorboard, false); assert.equal(cfg.lora_rank, 16); assert.equal(cfg.learning_rate, 1e-4); assert.equal(cfg.epochs, 10); assert.deepEqual(cfg.samples, []);
  assert.equal(cfg.base_model_name, 'C:\\F\\models\\Stable-diffusion\\illu.safetensors'); assert.equal(cfg.concept_file_name, 'C:\\S\\train\\mika\\concepts.json');
  assert.equal(cfg.workspace_dir, path.join('C:\\S\\train\\mika', 'workspace')); assert.equal(cfg.cache_dir, path.join('C:\\S\\train\\mika', 'cache'));
  assert.deepEqual(Object.keys(cfg).sort(), ['base_model_name', 'cache_dir', 'concept_file_name', 'epochs', 'learning_rate', 'lora_alpha', 'lora_rank', 'output_model_destination', 'samples', 'tensorboard', 'workspace_dir']);
  assert.deepEqual(trainConcepts({ name: 'mika', path: 'D:\\ds', repeats: 4 }), [{ name: 'mika', path: 'D:\\ds', enabled: true, include_subdirectories: false, balancing: 4, balancing_strategy: 'REPEATS', text: { prompt_source: 'sample' } }]);
  assert.deepEqual([5, 16, 45, 75, 200, 0].map(n => repeatsFor(n)), [30, 25, 9, 6, 4, 30]); assert.deepEqual([repeatsFor(16, 2), repeatsFor(45, 2)], [13, 5]); assert.equal(trainSteps(24, 4, 10, 2), 480); assert.equal(trainSteps(5, 1, 1, 4), 2); assert.equal(trainSteps(10, 1, 3, 0), 30);
  assert.equal(trainProgressText({ epoch: 2, epochs: 10, step: 45, steps: 100, loss: 0.1234 }), 'Epoch 3 of 10 · step 45 of 100 · loss 0.12');
  assert.equal(trainProgressText({ epoch: 10, epochs: 10 }), 'Epoch 10 of 10'); assert.match(trainProgressText({}), /^Starting OneTrainer/);
  const has = set => f => set.has(f.toLowerCase());
  const full = new Set(['c:\\onetrainer', 'c:\\onetrainer\\scripts\\train.py', 'c:\\onetrainer\\training_presets', 'c:\\onetrainer\\venv\\scripts\\python.exe']);
  assert.equal(trainerProblem('C:\\OneTrainer', has(full)), ''); assert.equal(trainerProblem('C:\\OneTrainer\\', has(full)), '');
  assert.match(trainerProblem('\\\\server\\share\\OneTrainer', () => { throw new Error('no file call for a network path'); }), /network/);
  assert.match(trainerProblem('OneTrainer', has(full)), /whole path/); assert.match(trainerProblem('D:\\Nope', has(full)), /There is no folder/);
  assert.match(trainerProblem('C:\\OneTrainer', has(new Set([...full].filter(f => !f.includes('venv'))))), /install\.bat/);
  assert.match(trainerProblem('C:\\OneTrainer', has(new Set([...full].filter(f => !f.endsWith('train.py'))))), /not OneTrainer’s folder/);
  console.log('batch 6 ok');
}
{ // batch 6 review fixes: queue ownership, unique ids, set cells, the thumb kept once, training names, sizes from outside, unrated pictures, marked JPEG / WebP
  const q = { token: 'tabA', page: 'pageA', order: [1, 2] }, gone = () => false, alive = id => id === 'pageA';
  assert.equal(queueFor(q, 'tabB', gone), false); // a POST from a tab that never got the jobs: refused, even with the owner's page gone
  assert.equal(queueFor({ ...q, page: '' }, 'tabB', gone), false); // the same after a Studio restart (the page comes back as '')
  assert.equal(queueFor(q, 'tabA', gone), true); assert.equal(queueFor(q, 'tabB', alive, true), false); // the owner's own POST; a GET while the owner lives
  assert.equal(queueFor({ ...q, token: '' }, 'tabB', alive), false); assert.equal(queueFor({ ...q, order: [] }, 'tabB', gone), true); // no owner: only a GET takes them; nothing kept: anyone
  // a restored set job never lands in a new set that has the same index
  const sets = new Map([['p1-1', { cells: [{ jobId: 50 }, { jobId: 51 }] }]]);
  assert.equal(cellOf(sets, { id: 51, set: { id: 'p1-1', i: 1 } }), sets.get('p1-1').cells[1]);
  assert.equal(cellOf(sets, { id: 7, set: { id: 'p1-1', i: 1 } }), null); assert.equal(cellOf(sets, { id: 50, set: { id: 'p0-1', i: 0 } }), null); assert.equal(cellOf(sets, { id: 50 }), null);
  // an Image → Image job keeps its start image once; the thumb comes back on the way in
  const img = 'data:image/png;base64,AAAA', i2i = { id: 9, kind: 'gen', body: { payload: { init_images: [img] } }, thumb: img, count: 1, done: 0 };
  const disk = jobForDisk(i2i); assert.equal('thumb' in disk, false); assert.equal(i2i.thumb, img); assert.equal(JSON.stringify(disk).split(img).length, 2);
  assert.equal(jobFromDisk(JSON.parse(JSON.stringify(disk))).thumb, img);
  const own = jobForDisk({ ...i2i, thumb: 'data:image/png;base64,BBBB' }); assert.equal(own.thumb, 'data:image/png;base64,BBBB'); assert.equal(jobFromDisk(own).thumb, own.thumb);
  assert.equal(jobFromDisk({ id: 1, body: { payload: { prompt: 'x' } } }).thumb, undefined); assert.equal(jobFromDisk(null), null);
  // a LoRA name is taken by any LoRA Forge lists (other folders, subfolders, .pt / .ckpt) and by sidecars and previews where it goes
  assert.equal(loraNameTaken('Mika', ['c:\\f\\models\\lora\\chars\\mika.pt'], []), true);
  assert.equal(loraNameTaken('mika', ['d:\\more loras\\Mika.ckpt'], []), true);
  assert.equal(loraNameTaken('mika', [], ['Mika.json']), true); assert.equal(loraNameTaken('mika', [], ['mika.preview.png']), true);
  assert.equal(loraNameTaken('mika', ['c:\\f\\models\\lora\\mika2.safetensors', 'c:\\f\\models\\lora\\mika.v2.safetensors'], ['mika2.json', 'mikan.png']), false);
  // sizes read from a picture: a big one keeps its shape, inside 8192 a side
  assert.deepEqual(['width', 'height'].map(k => infotextToForm('a\nSteps: 20, Size: 2560x1440, CFG scale: 5').form[k]), [2560, 1440]);
  assert.deepEqual(['width', 'height'].map(k => infotextToForm('a\nSteps: 20, Size: 16384x9216, CFG scale: 5').form[k]), [8192, 4608]);
  // model-version pictures: unrated (0) or unknown is mature, as in the feed
  assert.ok(isMature({ nsfwLevel: 0 }) && isMature({}) && isMature({ nsfwLevel: 'X' }) && !isMature({ nsfwLevel: 1 }) && !isMature({ nsfwLevel: 'Soft' }));
  // the watermark on a JPEG or WebP: its own format, no metadata; a PNG as before
  const box = { tw: 20, th: 10, x: 5, y: 5 }, at = (a, k) => a[a.indexOf(k) + 1];
  const mj = markArgs({ src: 's.png', stamp: 'w.png', out: 'm.jpg', box, as: 'jpg' }), mw = markArgs({ src: 's.png', stamp: 'w.png', out: 'm.webp', box, alpha: true, as: 'webp' });
  assert.ok(at(mj, '-c:v') === 'mjpeg' && at(mj, '-map_metadata') === '-1' && at(mj, '-filter_complex').includes('format=auto') && mj.at(-1) === 'm.jpg' && !mj.includes('-update'));
  assert.ok(at(mw, '-c:v') === 'libwebp' && at(mw, '-pix_fmt') === 'yuva420p' && at(mw, '-map_metadata') === '-1');
  assert.ok(!markArgs({ src: 'a', stamp: 'w', out: 'o.png', box }).includes('-map_metadata'));
  console.log('batch 6 review ok');
}
{ // batch 6 second review: the owner tab keeps its jobs over a Studio restart for a while; marked JPEG / WebP posts are encoded down
  const q = { token: 'tabA', page: 'pageA', order: [1] }, up = 1e6, at = now => id => ownerOpen(q, id, false, now, up);
  assert.equal(queueFor(q, 'tabB', at(up + 5e3), true), false); // just after a restart: the owner's page may still come back
  assert.equal(queueFor(q, 'tabB', at(up + Q_GRACE), true), true); // it did not: the next tab takes them
  assert.equal(queueFor(q, 'tabB', id => ownerOpen(q, id, true, up + 9e5, up), true), false); // it did (hello again): still held
  assert.equal(ownerOpen({ ...q, page: '' }, '', false, up, up), false); assert.equal(ownerOpen(q, 'pageB', false, up, up), false);
  const MB = 2 ** 20, fit = o => postFit({ clip: false, withPrompt: false, marked: false, png: false, size: MB, ...o });
  assert.equal(fit({ marked: true, size: 14 * MB }), 'encode'); assert.equal(fit({ marked: true, withPrompt: true, size: 14 * MB }), 'encode'); // a marked JPEG / WebP: a step down
  assert.equal(fit({ marked: true, withPrompt: true }), 'as is'); assert.equal(fit({ size: 14 * MB }), 'encode'); // small enough: as it is; unmarked: as before
  assert.equal(fit({ marked: true, png: true, size: 14 * MB }), 'big'); assert.equal(fit({ clip: true, marked: true, size: 14 * MB }), 'big'); // PNG and clip copies: refused
  assert.equal(fit({ withPrompt: true, size: 14 * MB }), 'big'); assert.equal(fit({ clip: true }), 'as is'); assert.equal(fit({ png: true }), 'encode');
  console.log('batch 6 second review ok');
}

// ---------- the video engine (comfy.mjs) ----------
{
  const C = await import('./comfy.mjs'), { explainError } = await import('./public/errors.js');
  const graphs = {};
  for (const [k, f] of Object.entries(C.FEATURES)) {
    const g = graphs[k] = JSON.parse(fs.readFileSync(new URL(`./comfy-graphs/${f.graph}`, import.meta.url), 'utf8'));
    assert.equal(typeof f.minVram, 'number', k);
    for (const [c, [node, input]] of Object.entries(f.map)) assert.ok(input in (g[node]?.inputs || {}), `${k}.${c}: ${node}.${input}`);
    for (const [id, n] of Object.entries(g)) for (const [i, v] of Object.entries(n.inputs)) if (Array.isArray(v)) assert.ok(g[v[0]], `${k}: ${id}.${i} links to a missing node ${v[0]}`);
    const text = JSON.stringify(g);
    for (const m of f.files) { assert.ok(text.includes(JSON.stringify(m.name)), `${k}: the graph never names ${m.name}`); assert.match(m.url, /^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\//); assert.match(m.sha256, /^[0-9a-f]{64}$/); assert.ok(m.bytes > 0); }
  }
  assert.equal(C.ENGINE.sha256.length, 64); assert.ok(C.ENGINE.unpackedBytes > C.ENGINE.bytes);
  // fill: sets values, ignores unknown keys, throws on a missing node or input, never touches its input
  const d = graphs.dance, before = JSON.stringify(d), f2 = C.fill(d, C.FEATURES.dance.map, { prompt: 'hello', seed: 7, width: 480, nope: 1 });
  assert.equal(f2['672:582'].inputs.text, 'hello'); assert.equal(f2['672:597'].inputs.noise_seed, 7); assert.equal(f2['672:600'].inputs['resize_type.width'], 480);
  assert.equal(JSON.stringify(d), before); assert.equal(C.fill(d, C.FEATURES.dance.map, {})['189'].inputs.image, 'input.png');
  assert.throws(() => C.fill(d, { image: ['999', 'image'] }, { image: 'a' }), /graph has no 999\.image/);
  assert.throws(() => C.fill(d, { image: ['189', 'nope'] }, { image: 'a' }), /graph has no 189\.nope/);
  // plain: its sentences pass through the page's error rules unchanged
  for (const raw of ['torch.OutOfMemoryError: CUDA out of memory', 'Prompt outputs failed validation: Value not in list', 'moov atom not found', 'Invalid data found when processing input', 'KeyError: x', '']) {
    const s = C.plain(raw), e = explainError(new Error(s));
    assert.equal(e.title, s, raw); assert.deepEqual(e.advice, []); assert.ok(!e.offline);
  }
  assert.match(C.plain('CUDA out of memory'), /ran short of memory/); assert.match(C.plain('Value not in list'), /missing a file/); assert.match(C.plain('moov atom not found'), /could not read the dance video/); assert.match(C.plain('KeyError'), /Open log/);
  // the card
  assert.deepEqual(C.parseSmi('\nNVIDIA GeForce RTX 5090, 32607, 621.47, 12.0\n'), { name: 'NVIDIA GeForce RTX 5090', nvidia: true, vramGB: 32, driver: '621.47', cc: 12 });
  assert.deepEqual(C.parseSmi('NVIDIA GeForce RTX 3060, 12288, 581.57'), { name: 'NVIDIA GeForce RTX 3060', nvidia: true, vramGB: 12, driver: '581.57', cc: null });
  assert.equal(C.parseSmi(''), null); assert.equal(C.parseSmi('nonsense'), null);
  for (const n of ['NVIDIA GeForce GTX 1080 Ti', 'NVIDIA GeForce GTX 980', 'GeForce GTX 750 Ti', 'NVIDIA TITAN Xp', 'NVIDIA TITAN V', 'Quadro P4000', 'Quadro GV100', 'Tesla P100-PCIE-16GB', 'Tesla V100-SXM2-16GB', 'GeForce MX250', 'GeForce GT 1030']) assert.ok(C.oldCard(n), n);
  for (const n of ['NVIDIA GeForce RTX 3060', 'NVIDIA GeForce GTX 1660 Ti', 'NVIDIA GeForce GTX 1650', 'GeForce MX450', 'GeForce MX550', 'Quadro RTX 4000', 'NVIDIA T1000', 'Quadro T2000', 'Tesla T4', 'NVIDIA A100-SXM4-40GB', 'NVIDIA L40S', 'NVIDIA H100', 'NVIDIA B200', 'NVIDIA TITAN RTX', 'NVIDIA RTX A4000']) assert.ok(!C.oldCard(n), n);
  const dance = C.FEATURES.dance, g = line => C.parseSmi(line), NEWER = n => `Needs a newer NVIDIA graphics card (RTX 20 series, GTX 16 series or newer; yours: ${n}).`;
  const cases = [
    [g('NVIDIA GeForce RTX 5090, 32607, 621.47, 12.0'), ''],
    [g('NVIDIA GeForce RTX 3060, 12288, 581.57, 8.6'), `Needs a stronger graphics card (${dance.minVram} GB or more; yours has 12 GB).`],
    [g('NVIDIA GeForce GTX 1080 Ti, 11264, 581.57, 6.1'), NEWER('NVIDIA GeForce GTX 1080 Ti')],
    [g('NVIDIA GeForce GTX 1080 Ti, 11264, 581.57'), NEWER('NVIDIA GeForce GTX 1080 Ti')], // cc unknown: by name
    [g('NVIDIA GeForce RTX 4090, 24564, 566.03, 8.9'), 'Needs a newer NVIDIA driver (580 or newer; yours is 566.03). Update it from nvidia.com, then restart Studio.'],
    [{ name: 'AMD Radeon RX 7900 XT', nvidia: false, vramGB: null, driver: null, cc: null }, 'Needs an NVIDIA graphics card (yours: AMD Radeon RX 7900 XT).'],
    [null, 'Needs an NVIDIA graphics card (yours: none found).'],
    [{ name: 'NVIDIA GeForce RTX 4080', nvidia: true, vramGB: null, driver: null, cc: null }, 'Needs a newer NVIDIA driver (580 or newer). Update it from nvidia.com, then restart Studio.'],
  ];
  for (const [gpu, why] of cases) assert.deepEqual(C.gate(dance, { gpu }), { ok: !why, why }, why || 'ok');
  assert.equal(C.gate({ minVram: 8 }, { gpu: g('NVIDIA GeForce RTX 3060, 12288, 581.57, 8.6') }).ok, true);
  // the ffmpeg -i text
  const probe = C.probeParse(`Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'a.mp4':
  Duration: 00:00:05.04, start: 0.000000, bitrate: 2500 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1280x720 [SAR 1:1 DAR 16:9], 2400 kb/s, 29.97 fps, 30 tbr, 15360 tbn (default)
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, stereo, fltp, 128 kb/s (default)`);
  assert.deepEqual(probe, { w: 1280, h: 720, fps: 29.97, secs: 5.04, audio: true });
  assert.deepEqual(C.probeParse('Duration: 01:02:03.50\n  Stream #0:0: Video: vp9, yuv420p, 640x360, 25 tbr, 1k tbn'), { w: 640, h: 360, fps: 25, secs: 3723.5, audio: false });
  assert.deepEqual(C.probeParse(''), { w: null, h: null, fps: null, secs: null, audio: false });
  // an upright phone video: stored on its side with a rotation flag, so its size swaps (newer ffmpeg: side data; older: rotate)
  const upright = C.probeParse(`  Duration: 00:00:05.00, start: 0.000000, bitrate: 9000 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1920x1080, 8000 kb/s, 29.97 fps, 29.97 tbr, 600 tbn (default)
      Metadata:
        handler_name    : Core Media Video
      Side data:
        displaymatrix: rotation of -90.00 degrees
  Stream #0:1[0x2](und): Audio: aac (LC), 44100 Hz, stereo, fltp, 128 kb/s (default)`);
  assert.deepEqual([upright.w, upright.h, upright.fps, upright.audio], [1080, 1920, 29.97, true]);
  assert.deepEqual(Object.values(C.probeParse('Stream #0:0: Video: h264, yuv420p, 1280x720, 30 fps\n    Metadata:\n      rotate          : 270')).slice(0, 2), [720, 1280]);
  assert.equal(C.probeParse('Stream #0:0: Video: h264, yuv420p, 1280x720, 30 fps\n      Side data:\n        displaymatrix: rotation of 180.00 degrees').w, 1280); // upside down: same size
  assert.equal(C.probeParse('Stream #0:0: Video: h264, yuv420p, 1280x720, 30 fps\n  Stream #0:1: Video: mjpeg, 600x600 (attached pic)\n      Side data:\n        displaymatrix: rotation of 90.00 degrees').w, 1280); // another stream's flag
  // the paths file: single-quoted, a ' is doubled
  const y = C.pathsYaml({ models: "D:\\My Stuff\\Kid's Forge\\models" });
  assert.match(y, /^forge:\n  base_path: 'D:\\My Stuff\\Kid''s Forge\\models'\n  text_encoders: text_encoder\n  clip: text_encoder\n  vae: VAE\n  loras: Lora\n$/m);
  console.log('comfy ok');
}
{ // comfy-proc.mjs: the engine's command line and which processes are an engine of this folder
  const P = await import('./comfy-proc.mjs');
  const dir = path.join(os.tmpdir(), 'st comfy'), u = path.join(os.tmpdir(), 'st', 'unsaved', 'comfy');
  const a = P.comfyArgs({ dir, port: 8190, paths: { yaml: path.join(u, 'paths.yaml'), input: path.join(u, 'in'), output: path.join(u, 'out'), temp: u } });
  assert.deepEqual(a.slice(0, 7), ['-s', P.GUARD, 'ComfyUI\\main.py', '--listen', '127.0.0.1', '--port', '8190']); // the guard runs main.py
  assert.equal(path.basename(P.GUARD), 'comfy-guard.py'); assert.ok(fs.existsSync(P.GUARD));
  for (const f of ['--disable-auto-launch', '--disable-all-custom-nodes', '--disable-metadata', '--offline']) assert.ok(a.includes(f), f);
  const val = f => a[a.indexOf(f) + 1];
  assert.equal(val('--max-upload-size'), '1');
  const guard = fs.readFileSync(P.GUARD, 'utf8'); // the Host check goes first on every web app, and main.py runs as __main__
  assert.match(guard, /middlewares=\(guard, \*middlewares\)/); assert.match(guard, /HOSTS = \{f'127\.0\.0\.1:\{port\}', f'localhost:\{port\}'\}/);
  assert.match(guard, /SITES = \{'none', 'same-origin'\}/); assert.match(guard, /run_path\(main, run_name='__main__'\)/);
  assert.equal(val('--base-directory'), dir); assert.equal(val('--extra-model-paths-config'), path.join(u, 'paths.yaml'));
  assert.equal(val('--input-directory'), path.join(u, 'in')); assert.equal(val('--output-directory'), path.join(u, 'out')); assert.equal(val('--temp-directory'), u);
  assert.ok(!a.includes('--windows-standalone-build') && !a.includes('--enable-assets')); // no auto-launch, no asset database
  const D = 'C:\\Studio\\comfy', py = D + '\\ComfyUI_windows_portable\\python_embeded\\python.exe';
  assert.equal(P.isComfy({ exe: py, cmd: `"${py}" -s ComfyUI\\main.py --port 8189` }, D), true);
  assert.equal(P.isComfy({ exe: py.toUpperCase(), cmd: 'python.exe -s comfyui\\MAIN.PY' }, 'c:\\studio\\COMFY\\'), true);
  assert.equal(P.isComfy({ exe: py, cmd: `"${py}" -s "C:\\Studio\\comfy-guard.py" ComfyUI\\main.py --port 8189` }, D), true); // started through the guard
  assert.equal(P.isComfy({ exe: 'C:\\ComfyUI_windows_portable\\python_embeded\\python.exe', cmd: 'python.exe -s ComfyUI\\main.py' }, D), false); // another install
  assert.equal(P.isComfy({ exe: 'C:\\Studio\\comfy2\\python.exe', cmd: 'python.exe -s ComfyUI\\main.py' }, D), false); // a folder that only starts the same
  assert.equal(P.isComfy({ exe: py, cmd: 'python.exe other\\main.py' }, D), false);
  assert.equal(P.isComfy({ exe: null, cmd: null }, D), false);
  assert.ok(/^[\w%.-]+$/.test(P.LIKE)); // listPythons only takes a plain pattern
  console.log('comfy-proc ok');
}
{ // comfy-get.mjs: resuming a .part, the download hosts, the disk sentence
  const G = await import('./comfy-get.mjs');
  const r = (partBytes, status, contentRange) => G.resumeFrom({ partBytes, total: 1000, status, contentRange });
  assert.equal(r(400, 206, 'bytes 400-999/1000'), 'append');
  assert.equal(r(400, 206, 'bytes 0-999/1000'), 'restart'); // a range that doesn't match the .part
  assert.equal(r(400, 206, 'bytes 400-999/2000'), 'restart'); // another file size
  assert.equal(r(400, 206, undefined), 'restart');
  assert.equal(r(400, 200), 'restart'); // the server ignored the range: start over
  assert.equal(r(1000, 416), 'verify'); // the .part is already whole
  assert.equal(r(400, 416), 'restart');
  assert.equal(r(400, 404), 'fail'); assert.equal(r(400, 500), 'fail');
  for (const u of ['https://huggingface.co/Comfy-Org/x/resolve/abc/f.safetensors', 'https://us.aws.cdn.hf.co/xet-bridge-us/1/2', 'https://cas-bridge.xethub.hf.co/x',
    'https://github.com/ip7z/7zip/releases/download/26.06/7zr.exe', 'https://release-assets.githubusercontent.com/github-production-release-asset/1/2', 'https://HuggingFace.co/x', 'https://huggingface.co:443/x'])
    assert.equal(G.hostOk(u), true, u);
  for (const u of ['http://huggingface.co/x', 'https://huggingface.co.evil.io/x', 'https://evilhuggingface.co/x', 'https://evilhf.co/x', 'https://hf.co.evil.io/x',
    'https://user@huggingface.co/x', 'https://u:p@github.com/x', 'https://huggingface.co:8443/x', 'https://raw.githubusercontent.com/x', 'https://gist.github.com/x', 'ftp://github.com/x', 'not a url', ''])
    assert.equal(G.hostOk(u), false, u);
  assert.equal(G.diskWhy(5e9, 6e9, 'C'), null);
  assert.equal(G.diskWhy(10.2e9, 3.9e9, 'D'), 'Needs 11 GB free on drive D: (you have 3 GB).'); // the need rounded up, the free space down
  assert.equal(G.diskWhy(8e9, 7.99e9, 'E:'), 'Needs 8 GB free on drive E: (you have 7 GB).');
  // a reply longer than the file is cut off and its .part deleted; an engine.7z of the right size but the wrong sha256 is never unpacked
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'st-get-')), realFetch = globalThis.fetch, said = [];
  try {
    const sha = '0'.repeat(64), getter = G.makeGetter({ dir: tmp, log: m => said.push(m) });
    globalThis.fetch = async () => new Response(Buffer.alloc(20), { status: 200 });
    await assert.rejects(getter.getFiles('t', [{ kind: 'k', name: 'f.bin', url: 'https://huggingface.co/x', bytes: 10, sha256: sha }]), /^Error: The download was damaged\. Try again\.$/);
    assert.ok(!fs.existsSync(path.join(tmp, 'models', 'k', 'f.bin.part'))); assert.ok(said.includes('f.bin.part: more data than expected, deleted'), said.join('\n'));
    fs.writeFileSync(path.join(tmp, 'engine.7z'), 'not-engine'); // 10 bytes
    globalThis.fetch = async () => new Response(null, { status: 404 });
    await assert.rejects(getter.installEngine({ version: 't', url: 'https://github.com/x', bytes: 10, sha256: sha, folder: 'E' }), /answered 404/);
    assert.ok(!fs.existsSync(path.join(tmp, 'engine.7z')) && !fs.existsSync(path.join(tmp, 'E')));
    // Remove everything: also the engine's own input\ and user\ (or the folder could never be changed), and nothing else
    assert.deepEqual(G.REMOVE_ALL({ folder: 'E' }), ['E', 'input', 'user', 'version.txt', 'engine.7z', 'engine.7z.part', '7zr.exe', '7zr.exe.part', 'unpack-temp']);
    for (const d of ['E', 'models\\k', 'input', 'user\\default']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'version.txt'), 't');
    getter.removeAll({ folder: 'E' }); assert.ok(!fs.existsSync(tmp));
    fs.mkdirSync(path.join(tmp, 'input'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'mine.txt'), 'x');
    getter.removeAll({ folder: 'E' }); assert.deepEqual(fs.readdirSync(tmp), ['mine.txt']); // not Studio's: left, and so is the folder
    const ours = [{ kind: 'k', name: 'f.bin' }, { kind: 'j', name: 'g.bin' }];
    for (const d of ['E', 'models\\k', 'models\\j', 'models\\made\\by\\engine', 'user']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
    for (const f of ['models\\k\\f.bin', 'models\\j\\g.bin.part', 'models\\k\\my-own.safetensors']) fs.writeFileSync(path.join(tmp, f), 'x');
    assert.equal(getter.left({ folder: 'E' }, ours), true);
    getter.removeAll({ folder: 'E' }, ours);
    assert.deepEqual([fs.readdirSync(tmp).sort(), fs.readdirSync(path.join(tmp, 'models')), fs.readdirSync(path.join(tmp, 'models', 'k'))], [['mine.txt', 'models'], ['k'], ['my-own.safetensors']]);
    assert.equal(getter.left({ folder: 'E' }, ours), false); // only the user's own files are left: the folder can be changed
    // still to download (the size Set up shows, also after a Cancel): less what the .part files hold
    const eng = { folder: 'E', bytes: 500, version: 'v' };
    fs.writeFileSync(path.join(tmp, 'models', 'k', 'a.bin.part'), Buffer.alloc(30));
    assert.equal(getter.toFetch(eng, [{ kind: 'k', name: 'a.bin', bytes: 100 }, { kind: 'k', name: 'b.bin', bytes: 7 }]), 70 + 7 + 500);
    fs.writeFileSync(path.join(tmp, 'engine.7z.part'), Buffer.alloc(200)); assert.equal(getter.toFetch(eng, []), 300);
    fs.renameSync(path.join(tmp, 'engine.7z.part'), path.join(tmp, 'engine.7z')); fs.truncateSync(path.join(tmp, 'engine.7z'), 500); assert.equal(getter.toFetch(eng, []), 0); // whole: only checked
  } finally { globalThis.fetch = realFetch; fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log('comfy-get ok');
}
{ // comfy.mjs setup(): the run body, uploads, the install folder, progress for the page's poll, step text
  const C = await import('./comfy.mjs'), { explainError } = await import('./public/errors.js');
  const said = Object.values(C.SAY).flatMap(v => typeof v === 'function' ? [v('Copy a dance'), v(2, 3), v('video'), v('audio')] : [v]);
  for (const s of said) { const e = explainError(new Error(s)); assert.equal(e.title, s, s); assert.ok(!e.offline, s); }
  // uploads: the extension from the list, matching the declared type
  assert.equal(C.uploadExt('video', 'mp4', 'video/mp4'), 'mp4'); assert.equal(C.uploadExt('video', '.MOV', ''), 'mov'); assert.equal(C.uploadExt('video', 'mkv', 'application/octet-stream'), 'mkv');
  assert.equal(C.uploadExt('video', 'mp4', 'video/webm'), null); assert.equal(C.uploadExt('video', 'exe', ''), null); assert.equal(C.uploadExt('video', 'mp3', 'audio/mpeg'), null);
  assert.equal(C.uploadExt('audio', 'mp3', 'audio/mpeg; charset=x'), 'mp3'); assert.equal(C.uploadExt('nope', 'mp4', ''), null); assert.equal(C.uploadExt('video', '__proto__', ''), null);
  assert.equal(C.uploadExt('__proto__', 'constructor', ''), null); assert.equal(C.uploadExt('constructor', 'name', ''), null); // not an upload kind
  // the start picture: the bytes decide, not the data URL's type
  const png = 'data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]).toString('base64'), jpg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64');
  assert.equal(C.imageOf(png).ext, 'png'); assert.equal(C.imageOf(jpg).ext, 'jpg'); assert.equal(C.imageOf('data:image/png;base64,' + Buffer.from('RIFF0000WEBPVP8 ').toString('base64')).ext, 'webp');
  assert.throws(() => C.imageOf('data:image/png;base64,' + Buffer.from('<svg>').toString('base64')), e => e.code === 400);
  assert.throws(() => C.imageOf('data:image/gif;base64,R0lG'), e => e.code === 400);
  assert.throws(() => C.imageOf('data:image/png;base64,' + 'A'.repeat(43e6)), e => e.code === 413);
  // the run body
  const vid = '0b8f2a4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp4', base = { feature: 'dance', video: vid, image: png, payload: { seed: 42 } };
  const b = C.runBody({ ...base, seconds: 8, res: '720p', prompt: ' hi ', priv: true }, () => 7);
  assert.deepEqual(C.RES, ['480p']); // 720p dance clips took over an hour
  assert.deepEqual({ ...b, image: b.image.ext }, { feature: 'dance', video: vid, image: 'png', seconds: 8, res: '480p', prompt: 'hi', negative: '', seed: 42, priv: true, preset: 'custom' });
  const d = C.runBody({ ...base, payload: { seed: -1 }, seconds: 7, res: '1080p', priv: 'yes' }, () => 7);
  assert.equal(d.seed, 7); assert.equal(d.seconds, 5); assert.equal(d.res, '480p'); assert.equal(d.priv, false);
  for (const bad of [null, [], { ...base, feature: 'toString' }, { ...base, feature: 'nope' }, { ...base, video: '..\\..\\x.mp4' }, { ...base, video: vid.replace('mp4', 'mp3') }, { ...base, image: undefined }])
    assert.throws(() => C.runBody(bad), e => e.code === 400);
  // parts of 81 frames (one shared), and the ffmpeg line
  assert.deepEqual([1, 81, 82, 150, 161, 162, 300].map(C.partsFor), [1, 1, 2, 2, 2, 3, 4]);
  const n = C.normArgs({ src: 'a.mov', out: 'b.mp4', secs: 5, fps: 29.97, w: 480, h: 832 });
  assert.equal(n[n.indexOf('-t') + 1], '5'); assert.match(n[n.indexOf('-vf') + 1], /^fps=29\.97,scale=480:832:/); assert.ok(n.includes('0:a:0?') && n.at(-1) === 'b.mp4');
  // the install folder
  const list = d2 => { if (d2 === 'D:\\Full') return ['x']; if (d2 === 'D:\\Locked') throw Object.assign(new Error('no'), { code: 'EPERM' }); throw Object.assign(new Error('none'), { code: 'ENOENT' }); };
  const opt = { forge: 'C:\\Forge', unsaved: 'C:\\Studio\\unsaved', list };
  assert.deepEqual(C.dirCheck('D:\\Video engine\\', opt), ['D:\\Video engine', '']);
  for (const [d2, why] of [['\\\\server\\share', C.SAY.dirLocal], ['//server/share', C.SAY.dirLocal], ['relative', C.SAY.dirLocal], [5, C.SAY.dirLocal], ['C:\\forge\\models', C.SAY.dirForge], ['C:\\', C.SAY.dirLocal], ['D:\\', C.SAY.dirLocal], ['D:', C.SAY.dirLocal], ['D:/', C.SAY.dirLocal],
    ['D:\\Video.', C.SAY.dirLocal], ['D:\\Video. \\x', C.SAY.dirLocal], ['D:\\a.\\b', C.SAY.dirLocal], ['D:\\a \\b', C.SAY.dirLocal],
    ['C:\\Studio\\unsaved\\x', C.SAY.dirUnsaved], ['D:\\Full', C.SAY.dirFull], ['D:\\Locked', C.SAY.dirBad]]) assert.deepEqual(C.dirCheck(d2, opt), [null, why], String(d2));
  // the page's progress poll and the step text
  assert.equal(C.progressOf(null).state.job_count, 0);
  const job = { step: C.SAY.loading, part: 0, parts: 2, value: 0, max: 0, live: true, sent: 1 }, graph = { 1: { class_type: 'UNETLoader' }, '672:597': { class_type: 'SamplerCustom' }, 9: { class_type: 'SaveVideo' } };
  C.track(job, graph, { type: 'executing', data: { node: '1' } }); assert.equal(job.step, C.SAY.loading);
  for (const v of [1, 6, 1, 3]) C.track(job, graph, { type: 'progress', data: { value: v, max: 6, node: v < 6 && job.value === 6 ? '672:642.0.0.1_672:597' : '672:642.0.0.0_672:597' } });
  assert.equal(job.part, 2); assert.equal(job.step, 'Making frames, part 2 of 2…');
  const pr = C.progressOf(job); assert.equal(pr.progress, 0.75); assert.equal(pr.state.sampling_step, 3); assert.equal(pr.state.sampling_steps, 6); assert.equal(pr.textinfo, job.step);
  C.track(job, graph, { type: 'progress', data: { value: 1, max: 4, node: '77' } }); assert.equal(job.value, 3); // not the sampler: ignored
  C.track(job, graph, { type: 'executing', data: { node: '672:642.0.0.1_9', display_node: '9' } }); assert.equal(job.step, C.SAY.saving);
  const quiet = { ...job, step: C.SAY.loading, live: false, sent: 1000 }; assert.equal(C.progressOf(quiet, 5000).textinfo, C.SAY.loading); assert.equal(C.progressOf(quiet, 60e3).textinfo, C.SAY.making); assert.equal(C.progressOf({ ...quiet, step: C.SAY.saving }, 60e3).textinfo, C.SAY.saving);
  // uploads: the newest 5 stay, and the running job's clip always stays
  const up = fs.mkdtempSync(path.join(os.tmpdir(), 'st-up-'));
  try {
    for (let i = 0; i < 8; i++) { const f = path.join(up, `${i}.mp4`); fs.writeFileSync(f, 'x'); fs.utimesSync(f, 1e6 + i, 1e6 + i); }
    C.pruneUploads(up, '0.mp4'); assert.deepEqual(fs.readdirSync(up).sort(), ['0.mp4', '3.mp4', '4.mp4', '5.mp4', '6.mp4', '7.mp4']);
    C.pruneUploads(up); assert.deepEqual(fs.readdirSync(up).sort(), ['3.mp4', '4.mp4', '5.mp4', '6.mp4', '7.mp4']);
    C.pruneUploads(path.join(up, 'none')); // no folder: nothing to do
  } finally { fs.rmSync(up, { recursive: true, force: true }); }
  { // busy for now (a LoRA training, another tab's picture or video): the refusal says wait, so a queued clip waits and tries again
    const r2 = fs.mkdtempSync(path.join(os.tmpdir(), 'st-wait-'));
    try {
      const s = C.setup({ root: r2, unsaved: path.join(r2, 'unsaved'), incogDir: path.join(r2, 'incog'), forgeDir: () => r2, getDir: () => path.join(r2, 'comfy'), setDir: () => {},
        forgeBusy: () => 'A LoRA is being trained: wait until it is done, or stop it in the Train tab', log: () => {} });
      await assert.rejects(s.route(new URL('http://x/studio/comfy/run'), { method: 'POST', headers: {} }), e => e.code === 409 && e.wait === true && /LoRA is being trained/.test(e.message));
    } finally { fs.rmSync(r2, { recursive: true, force: true }); }
  }
  { // Studio closed while a whole download was being checked: Set up checks and renames it, and the feature is ready
    const r3 = fs.mkdtempSync(path.join(os.tmpdir(), 'st-part-')), d3 = path.join(r3, 'eng'), keep = C.FEATURES.dance.files, fake = process.env.COMFY_FAKE_GPU, realFetch = globalThis.fetch;
    const crypto = await import('node:crypto'), { Readable } = await import('node:stream'), body = Buffer.from('hello world');
    try {
      process.env.COMFY_FAKE_GPU = 'NVIDIA GeForce RTX 5090, 32607, 621.47, 12.0';
      C.FEATURES.dance.files = [{ kind: 'loras', name: 'x.safetensors', url: 'https://huggingface.co/x', bytes: body.length, sha256: crypto.createHash('sha256').update(body).digest('hex') }];
      fs.mkdirSync(path.join(d3, C.ENGINE.folder, 'python_embeded'), { recursive: true }); fs.writeFileSync(path.join(d3, C.ENGINE.folder, 'python_embeded', 'python.exe'), '');
      fs.writeFileSync(path.join(d3, 'version.txt'), C.ENGINE.version);
      fs.mkdirSync(path.join(d3, 'models', 'loras'), { recursive: true }); fs.writeFileSync(path.join(d3, 'models', 'loras', 'x.safetensors.part'), body);
      globalThis.fetch = async () => { throw new Error('no network in this test'); };
      const s = C.setup({ root: r3, unsaved: path.join(r3, 'unsaved'), incogDir: path.join(r3, 'incog'), forgeDir: () => path.join(r3, 'forge'), getDir: () => d3, setDir: () => {}, log: () => {} });
      await s.route(new URL('http://x/studio/comfy/setup'), Object.assign(Readable.from([Buffer.from('{"feature":"dance"}')]), { method: 'POST', headers: {} }));
      let st3; for (let i = 0; i < 100 && !st3?.features.dance.ready; i++) { await new Promise(r => setTimeout(r, 20)); st3 = await s.route(new URL('http://x/studio/comfy'), { method: 'GET', headers: {} }); }
      assert.equal(st3.features.dance.ready, true); assert.ok(fs.existsSync(path.join(d3, 'models', 'loras', 'x.safetensors')));
    } finally {
      C.FEATURES.dance.files = keep; globalThis.fetch = realFetch; if (fake === undefined) delete process.env.COMFY_FAKE_GPU; else process.env.COMFY_FAKE_GPU = fake;
      fs.rmSync(r3, { recursive: true, force: true });
    }
  }
  // a signal ends only Studio's own engine: never the pid a comfy.pid left over from a crash names
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'st-sig-')), other = (await import('node:child_process')).spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore' });
  try {
    fs.writeFileSync(path.join(root, 'comfy.pid'), JSON.stringify({ pid: other.pid }));
    const s = C.setup({ root, unsaved: path.join(root, 'unsaved'), incogDir: path.join(root, 'incog'), forgeDir: () => root, getDir: () => path.join(root, 'comfy'), setDir: () => {} });
    s.stopSync(); await new Promise(r => setTimeout(r, 300));
    assert.equal(other.exitCode, null); assert.equal(other.signalCode, null);
  } finally { other.kill(); fs.rmSync(root, { recursive: true, force: true }); }
  console.log('comfy setup ok');
}
// comfy-video.js: the setup line, sizes in GB, LoRA tags left out
{
  const s = { feature: 'dance', what: 'dance', step: 'downloading', done: 3.24e9, total: 18.66e9 };
  assert.equal(CV.setupLine(s, 'Copy a dance'), 'Downloading Copy a dance… 3.2 of 18.7 GB');
  assert.equal(CV.setupLine({ ...s, what: 'engine', done: 0, total: 2.05e9 }, 'Copy a dance'), 'Downloading the video engine… 0.0 of 2.1 GB');
  assert.equal(CV.setupLine({ ...s, step: 'checking' }, 'x'), 'Checking the download…'); assert.equal(CV.setupLine({ ...s, step: 'unpacking' }, 'x'), 'Unpacking the engine…');
  assert.equal(CV.setupLine({ ...s, step: null }, 'Copy a dance'), 'Setting up Copy a dance…'); assert.equal(CV.setupLine({ ...s, feature: null }, 'x'), ''); assert.equal(CV.setupLine(null, 'x'), '');
  assert.equal(CV.gb(null), '0.0'); assert.equal(CV.gb(439066112000), '439.1');
  assert.equal(CV.noLoras('<lora:wan_x:1>, a girl dancing, <LORA:b:0.5>'), 'a girl dancing'); assert.equal(CV.noLoras(''), '');
  console.log('comfy page ok');
}

// the trainer greys out on a card too small for the kind of LoRA; unknown card: nothing blocked
assert.equal(trainGpuWhy(null, 'xl'), ''); assert.equal(trainGpuWhy(32, 'xl'), ''); assert.equal(trainGpuWhy(8, 'sd'), '');
assert.match(trainGpuWhy(8, 'xl'), /12 GB or more; yours has 8 GB/); assert.match(trainGpuWhy(6, undefined), /8 GB or more/); assert.match(trainGpuWhy(0, 'sd'), /NVIDIA/);

{ // training files, checkpoint headers, the time estimate
  for (const k of Object.keys(KINDS)) { assert.equal(KINDS[k].rates.length, 3); for (const f of filesOf(k, true)) { assert.match(f.sha256, /^[0-9a-f]{64}$/); assert.ok(f.bytes > 0 && f.url.startsWith('https://huggingface.co/')); } }
  assert.equal(filesOf('xl', true).length, 0); assert.equal(filesOf('anima', true).length - filesOf('anima', false).length, 1);
  for (const k of ['zit', 'klein', 'krea']) { assert.ok(KINDS[k].only); assert.equal(filesOf(k, false).length, filesOf(k, true).length); assert.ok(filesOf(k, true).some(f => /^(diffusion_pytorch_model|krea2_raw)/.test(f.name) && f.bytes > 7e9)); } // always on the official model: one download
  assert.deepEqual(Object.keys(TRAIN_GB).map(k => [k, TRAIN_GB[k], KIND_NAMES[k]]), Object.keys(KINDS).map(k => [k, KINDS[k].gb, KINDS[k].label])); // the page's list is the server's
  assert.equal(trainRes('anima', 32), 1024); assert.equal(trainRes('anima', 8), 512); assert.equal(trainRes('anima', null), 768); assert.equal(trainRes('xl', 32), undefined);
  const t = (dtype = 'BF16', shape = [2, 2]) => ({ dtype, shape, data_offsets: [0, 8] });
  assert.equal(isSmall({ 'a.weight': t('F8_E4M3') }), true); assert.equal(isSmall({ 'a.weight': t('I8') }), true); assert.equal(isSmall({ __metadata__: {}, 'a.weight': t(), 'pos.ids': t('I64', [1, 77]) }), false); assert.equal(isSmall({ 'a.weight': t('U8'), 'a.comfy_quant': t('U8', [40]) }), true);
  assert.equal(isKlein9({ 'img_in.weight': t('BF16', [4096, 128]) }), true); assert.equal(isKlein9({ 'model.diffusion_model.img_in.weight': t('BF16', [3072, 128]) }), false);
  assert.deepEqual(trainConfig({ base: 'b', out: 'o', concepts: 'c', work: 'w', epochs: 1, rank: 16, lr: 1, model: '' }).transformer, { model_name: '' }); // replaces the preset's download address
  assert.ok(pace('zit', 0, { name: 'RTX 3060' }, null, 512).step < pace('zit', 0, { name: 'RTX 3060' }, null, 1024).step / 3);
  const fx = (ch, more) => ({ 'model.diffusion_model.img_in.weight': t('BF16', [3072, ch]), ...more }), gd = { 'model.diffusion_model.guidance_in.in_layer.weight': t() };
  assert.equal(fluxWhy(fx(64, gd)), ''); assert.match(fluxWhy(fx(64)), /Schnell/); assert.match(fluxWhy(fx(384, gd)), /filling in/); assert.match(fluxWhy({}), /not a kind/);
  assert.deepEqual(Object.entries(kreaNames({ __metadata__: {}, 'blocks.3.mod.lin': t('F32', [36864]), 'blocks.3.attn.qknorm.knorm.scale': t(), 'txtfusion.refiner_blocks.1.mlp.up.weight': t(), 'last.norm.scale': t(), 'txtmlp.3.bias': t() })).map(([k, v]) => k + (k.endsWith('table') ? v.shape : '')),
    ['transformer_blocks.3.scale_shift_table6,6144', 'transformer_blocks.3.attn.norm_k.weight', 'text_fusion.refiner_blocks.1.ff.up.weight', 'final_layer.norm.weight', 'txt_in.linear_2.bias']);
  assert.throws(() => kreaNames({ 'new.thing': t() }), /does not know/); assert.match(presetOf('krea', 16), /16GB/); assert.match(presetOf('krea', 32), /24GB/); assert.equal(presetOf('xl', 8), KINDS.xl.preset);
  assert.equal(helperDefault([VISION[0], 'text:14b']), 'text:14b'); assert.equal(helperDefault([VISION[0]]), VISION[0]);
  assert.equal(blocksOf({ 'net.blocks.0.x': t(), 'net.blocks.39.x': t(), 'net.llm_adapter.blocks.55.x': t() }), 40); assert.equal(blocksOf({ 'model.diffusion_model.input_blocks.1.x': t() }), 0);
  assert.deepEqual(Object.keys(renamed({ __metadata__: {}, 'model.diffusion_model.blocks.0.a': t(), 'net.llm_adapter.b': t(), 'blocks.1.a': t() })), ['net.blocks.0.a', 'net.llm_adapter.b', 'net.blocks.1.a']);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-tf-')), files = path.join(d, 'files'), src = path.join(d, 'c.safetensors');
  for (const p of ['transformer', 'vae']) { fs.mkdirSync(path.join(files, p), { recursive: true }); fs.writeFileSync(path.join(files, p, 'config.json'), '{"num_layers":28}'); }
  const h = Buffer.from(JSON.stringify({ 'model.diffusion_model.blocks.2.a': t() })), n = Buffer.alloc(8); n.writeBigUInt64LE(BigInt(h.length)); fs.writeFileSync(src, Buffer.concat([n, h, Buffer.from('DATADATA')]));
  const p = await prepare({ file: src, files, home: path.join(d, 'home') }), got = readHeader(p.model);
  assert.deepEqual(Object.keys(got), ['net.blocks.2.a']); assert.equal(fs.readFileSync(p.model).subarray(-8).toString(), 'DATADATA');
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.base, 'transformer', 'config.json'))).num_layers, 3); assert.ok(fs.existsSync(path.join(p.base, 'vae', 'config.json')));
  const pf = prepareFlux({ file: src, files, home: path.join(d, 'home2') }); assert.equal(pf.base, files); assert.equal(pf.env.HF_HUB_OFFLINE, '1');
  assert.ok(fs.existsSync(path.join(pf.env.HF_HUB_CACHE, 'models--black-forest-labs--FLUX.1-dev', 'snapshots', fs.readFileSync(path.join(pf.env.HF_HUB_CACHE, 'models--black-forest-labs--FLUX.1-dev', 'refs', 'main'), 'utf8'), 'transformer', 'config.json')));
  { // a big training file this PC has already is linked, not downloaded; another file of that size is not, and neither is touched
    const good = Buffer.alloc(5e7, 1), bad = Buffer.alloc(5e7, 2), te = path.join(d, 'te.safetensors'), root = path.join(d, 'studio'), sha = crypto.createHash('sha256').update(good).digest('hex');
    KINDS.tst = { label: 'T', files: [['vae/m.safetensors', 5e7, sha, 'https://example.invalid/m']] };
    const tr = trainSetup({ root, forgeDir: () => d, settings: () => ({}), models: () => ({ [te]: { kind: 'te' } }), busy: () => false, forgeUp: async () => false, forgeCtl: { managed: () => false } });
    const post = b => tr(new URL('http://x/studio/train'), { method: 'POST' }, JSON.stringify(b)), wait = async () => { for (let i = 0; i < 200; i++) { const s = await tr(new URL('http://x/studio/train'), { method: 'GET' }); if (!s.get.busy) return s; await new Promise(r => setTimeout(r, 20)); } throw new Error('never ended'); };
    fs.writeFileSync(te, bad); await post({ op: 'files', kind: 'tst' }); let st = await wait(), to = path.join(root, 'train', 'models', 'tst', 'vae', 'm.safetensors');
    assert.match(st.get.error, /different version/); assert.equal(st.files.tst.parts, false); assert.equal(st.files.tst.partsBytes, 5e7); assert.ok(!fs.existsSync(to));
    const te2 = path.join(d, 'te2.safetensors'); fs.writeFileSync(te2, good);
    const tr2 = trainSetup({ root, forgeDir: () => d, settings: () => ({}), models: () => ({ [te2]: { kind: 'te' } }), busy: () => false, forgeUp: async () => false, forgeCtl: { managed: () => false } });
    await tr2(new URL('http://x/studio/train'), { method: 'POST' }, JSON.stringify({ op: 'files', kind: 'tst' }));
    for (let i = 0; i < 200 && !fs.existsSync(to); i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(fs.statSync(to).ino, fs.statSync(te2).ino);
    await new Promise(r => setTimeout(r, 50)); await tr2(new URL('http://x/studio/train'), { method: 'POST' }, JSON.stringify({ op: 'filesremove', kind: 'tst' }));
    assert.ok(!fs.existsSync(to)); assert.ok(fs.readFileSync(te2).equals(good)); assert.ok(fs.readFileSync(te).equals(bad)); delete KINDS.tst;
    const run = path.join(root, 'train', '1234567890123', 'base'); fs.mkdirSync(run, { recursive: true }); // a run of a Studio that is still open
    const tr3 = trainSetup({ root, forgeDir: () => d, settings: () => ({}), models: () => ({}), busy: () => false, forgeUp: async () => false, forgeCtl: { managed: () => false } });
    assert.ok(fs.existsSync(run)); tr3.tidy(); assert.ok(!fs.existsSync(run)); // only the Studio that owns the port tidies
  }
  fs.rmSync(path.join(d, 'home'), { recursive: true, force: true }); assert.ok(fs.existsSync(path.join(files, 'vae', 'config.json'))); // the links go, the official files stay
  fs.rmSync(d, { recursive: true, force: true });
  assert.equal(pace('xl', 0, { name: 'NVIDIA GeForce RTX 5090' }).step, 1.2); assert.ok(pace('xl', 0, { name: 'NVIDIA GeForce RTX 3060' }).step > 5); assert.equal(pace('xl', 0, { name: 'Odd card', gb: 24 }).sure, 0);
  assert.ok(pace('anima', 40, { name: 'RTX 5090' }).step > pace('anima', 28, { name: 'RTX 5090' }).step); assert.deepEqual(pace('xl', 0, null, { step: 2, start: 30 }), { step: 2, start: 30, sure: 2 });
  { // two epochs of 10 steps, 2 s each: the epoch line after the last step must not count as ten more steps
    const me = { epoch: 0, epochs: 0, step: 0, steps: 0, at: 0, from: 0, total: 99 }; let now = 0; noteProgress(me, { epoch: 0, epochs: 2 }, now);
    for (let e = 1; e <= 2; e++) { for (let i = 1; i <= 10; i++) noteProgress(me, { step: i, steps: 10 }, now += 2000); noteProgress(me, { epoch: e, epochs: 2 }, now); if (e === 1) { noteProgress(me, { step: 0, steps: 10 }, now); assert.equal(me.n, 10); } }
    assert.equal(learned({ ...me, t0: 0 }).step, 2); assert.equal(learned({ ...me, t0: -50e3 }).start, 50); assert.equal(learned({ t0: 0, at: 1000e3, from: 400, last: 1080e3, n: 440, warm: [180e3, 40] }).start, 100); assert.equal(me.total, 20); assert.equal(me.n, 20); assert.equal((me.last - me.at) / 1000 / (me.n - me.from), 2);
  }
  { // OneTrainer writes every step twice (the new loss, then the new count): 40 steps are measured, not 20, or the speed is never kept
    const me = { epoch: 0, epochs: 0, step: 0, steps: 0, at: 0, from: 0, total: 99 }; let now = 0; noteProgress(me, { epoch: 0, epochs: 1 }, now);
    for (let i = 1; i <= 60; i++) { noteProgress(me, { step: i - 1, steps: 60, loss: .1 }, now += 1990); noteProgress(me, { step: i, steps: 60, loss: .1 }, now += 10); }
    assert.equal(me.n - me.from, 40); assert.equal(learned({ ...me, t0: 0 }).step, 2);
  }
  const P = { step: 1, start: 60 };
  assert.equal(trainLeft({ t0: 0, total: 100, pace: P, now: 60e3 }), 110); // nothing measured yet: the estimate runs down
  assert.equal(trainLeft({ t0: 0, at: 100e3, from: 3, last: 200e3, n: 53, total: 103, pace: P, now: 200e3 }), 110); // measured: 2 s a step
  assert.equal(aboutTime(30), 'less than a minute'); assert.equal(aboutTime(27 * 60), 'about 25 minutes'); assert.equal(aboutTime(71 * 60), 'about 1 hour 10 minutes'); assert.equal(aboutTime(120 * 60), 'about 2 hours');
  assert.match(guessText(100, { ...P, sure: 1 }, 'NVIDIA GeForce RTX 5090'), /about 3 minutes on your RTX 5090/);
  console.log('training files ok');
}

{ // tidyAlpha: a lone speck goes, a pinhole is filled, see-through touching the edge stays
  const w = 12, h = 12, a = new Uint8Array(w * h);
  for (let y = 2; y < 10; y++) for (let x = 2; x < 8; x++) a[y * w + x] = 255; // the subject
  a[5 * w + 5] = 0;   // a pinhole in it
  a[1 * w + 10] = 255; // a speck of background
  const filled = tidyAlpha(a, w, h, 4);
  assert.equal(a[5 * w + 5], 255); assert.deepEqual(filled, [5 * w + 5]);
  assert.equal(a[1 * w + 10], 0); assert.equal(a[0], 0); assert.equal(a[3 * w + 3], 255);
  console.log('tidy alpha ok');
}

// ---- Phase 1 of the 18 Dec batch: Why it looks this way, Why was it slow, time-lapse, slot machine, Ideas ----
{
  const { explainPicture, checkSettings } = await import('./public/explain.js');
  const form = { arch: 'xl', checkpoint: 'wai.safetensors', cfg: 5, steps: 28, width: 832, height: 1216, sampler: 'DPM++ 2M', hr: false, clipSkip: 2 };
  const r = (f = {}, loras = []) => ({ form: { ...form, ...f }, loras, checkpoint: null, empty: false });
  assert.match(explainPicture(r({ cfg: 14 }))[0].msg, /CFG/); assert.equal(explainPicture(r({ cfg: 14 }))[0].warn, true);
  assert.ok(explainPicture(r({}, [{ name: 'bigstyle', weight: 1.5 }])).some(x => x.warn && /bigstyle/.test(x.msg)));
  assert.ok(explainPicture(r({ hr: true, hrScale: 1.5, hrDenoise: 0.4 })).some(x => /Hires fix made it ×1.5/.test(x.msg)));
  assert.ok(explainPicture(r({ hr: true, hrMode: 'size', hrResizeX: 1536, hrResizeY: 2048 })).some(x => /1536×2048/.test(x.msg)));
  assert.ok(explainPicture(r()).some(x => /inside the usual range/.test(x.msg) && !x.warn));
  assert.deepEqual(explainPicture({ form: { prompt: '' }, loras: [], empty: true }).length, 1);
  assert.deepEqual(explainPicture(r(), 'video'), []);
  assert.ok(explainPicture({ ...r({ arch: undefined, checkpoint: undefined, width: 64, height: 48 }) }, 'txt2img', { model: 'anima.safetensors' }).some(x => x.warn && /small for this model type/.test(x.msg)), 'the gallery knows the model');
  assert.ok(explainPicture(r({ arch: undefined, checkpoint: undefined })).some(x => /can't tell/.test(x.msg)));
  const all = explainPicture(r({ cfg: 14, steps: 5, width: 512, height: 512, clipSkip: 4, hr: true, hrScale: 2, hrDenoise: 0.9, ad: true, sampler: 'Euler a' }, [{ name: 'a', weight: 1.5 }, { name: 'b' }, { name: 'c' }, { name: 'd' }]), 'txt2img', { draft: true });
  assert.equal(all.length, 6); assert.ok(all.slice(0, 4).every(x => x.warn), 'warnings first');
  const three = { ...form, arch: 'xl', cfg: 14, steps: 5, width: 512, height: 512 };
  assert.equal(checkSettings(three).length, 2); assert.equal(checkSettings(three, 'txt2img', true).length, 3);
  { // whySlow: at least twice the usual time and 10 s more, then the reasons in order
    const { median, whySlow } = await import('./public/explain.js');
    assert.equal(median([3, 1, 2]), 2); assert.equal(median([4, 1, 2, 3]), 2.5); assert.equal(median([]), 0);
    const s = (o = {}) => ({ secs: 20, w: 832, h: 1216, steps: 28, hr: false, ad: false, batch: 1, ckpt: 'a', ...o }), past = [s(), s({ secs: 19 }), s({ secs: 21 })];
    assert.equal(whySlow(s({ secs: 50 }), [s()]), null, 'fewer than two to compare');
    assert.equal(whySlow(s({ secs: 30 }), past), null, 'not twice the usual');
    assert.equal(whySlow(s({ secs: 14 }), [s({ secs: 4 }), s({ secs: 5 })]), null, 'twice, but under 10 s more');
    const hr = whySlow(s({ secs: 45, hr: true }), past); assert.equal(hr.times, 2); assert.equal(hr.usual, 20); assert.deepEqual(hr.reasons, ['Hires fix was on: the picture is drawn a second time, bigger.']);
    assert.match(whySlow(s({ secs: 45 }), past, { prevCkpt: 'b' }).reasons[0], /load this checkpoint/);
    assert.match(whySlow(s({ secs: 45 }), past, { prevCkpt: 'a', gpu: 0.95 }).reasons[0], /memory was almost full/);
    assert.deepEqual(whySlow(s({ secs: 45 }), past).reasons.length, 1); assert.match(whySlow(s({ secs: 45 }), past).reasons[0], /^Nothing in your settings explains it/);
    assert.deepEqual(whySlow(s({ secs: 60, hr: true, ad: true, w: 1216, h: 1824, steps: 40, batch: 2 }), past).reasons.length, 5);
  }
  { // time-lapse: the plan, thinning, sizes, and what the server accepts
    const { lapsePlan, thin, fitEven, sameShape, halve, passOf } = await import('./public/lapse.js');
    assert.deepEqual(lapsePlan(10), { fps: 8, hold: 12 }); assert.equal(lapsePlan(40).fps, 12); assert.equal(lapsePlan(100).fps, 16);
    const many = Array.from({ length: 300 }, (_, i) => i), t = thin(many); assert.ok(t.length <= 120 && t.length > 60); assert.equal(t.at(-1), 299); assert.equal(thin([1, 2, 3]).length, 3);
    const [fw, fh] = fitEven(832, 1216); assert.ok(fw % 2 === 0 && fh % 2 === 0); assert.equal(Math.max(fw, fh), 768); assert.deepEqual(fitEven(64, 48), [64, 48]); assert.deepEqual(fitEven(1, 1), [2, 2]);
    assert.equal(sameShape(16, 12, 64, 48), true); assert.equal(sameShape(10, 10, 64, 48), false);
    assert.deepEqual(halve([1, 2, 3, 4, 5, 6]), [1, 3, 5, 6]);
    { // which pass a progress reading belongs to: main pass, Hires pass, then ADetailer (a step number going back down, or a new step total)
      let t = { pass: 0 }; const seen = []; for (const [s, n] of [[1, 20], [10, 20], [19, 20], [3, 12], [11, 12], [2, 20], [10, 20]]) { t = passOf(t, s, n); seen.push(t.pass); }
      assert.deepEqual(seen, [0, 0, 0, 1, 1, 2, 2]);
      assert.equal(passOf({ pass: 0, step: 5, steps: 20 }, undefined, undefined).pass, 0, 'no step numbers: the same pass');
      assert.equal(passOf({ pass: 0, step: 5, steps: 20 }, 6, 12).pass, 1, 'a new step total');
      assert.equal(passOf({ pass: 0 }, 0, 20).pass, 0, 'the first reading never starts a new pass');
    }
    const a = lapseArgs({ fps: 8, out: 'x.mp4' }); assert.ok(a.includes('mjpeg')); assert.equal(a.at(-1), 'x.mp4'); assert.equal(a[a.indexOf('-framerate') + 1], '8');
    const jpg = 'data:image/jpeg;base64,' + Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 16]).toString('base64'), bad = c => assert.throws(() => lapseFrames(c), e => e.code === 400);
    assert.equal(lapseFrames([jpg, jpg, jpg, jpg]).length, 4); assert.deepEqual([...lapseFrames([jpg, jpg, jpg, jpg])[0].subarray(0, 3)], [0xFF, 0xD8, 0xFF]);
    bad([jpg, jpg, jpg]); bad([jpg, jpg, jpg, 'data:image/png;base64,iVBORw0KGgo=']); bad('nope'); bad([jpg, jpg, jpg, 'data:image/jpeg;base64,AAAAAAAA']); bad(Array(131).fill(jpg));
  }
  { // slot machine: where the reels stop, and the words each adds
    const { spinReels, reelPart, swapSurprise } = await import('./public/surprise.js');
    assert.deepEqual(spinReels(() => 0, [[1, 2], [1], []]), [0, 0, -1]); assert.deepEqual(spinReels(() => 0.999, [[1, 2, 3], [1, 2], []]), [2, 1, -1]);
    assert.deepEqual(spinReels(() => 0, [[1, 2], [1, 2], [1, 2]], [true, false, false], [1, 1, 1]), [1, 0, 0]);
    assert.deepEqual(spinReels(() => 0, [[1, 2]], [true], null), [0], 'nothing to hold yet');
    assert.deepEqual(spinReels(() => 0, [[1, 2]], [true], [5]), [0], 'a held place the list no longer has');
    assert.equal(reelPart({ add: '<lora:mika:1>, mika', tags: 'x' }, 'tags'), '<lora:mika:1>, mika'); assert.equal(reelPart({ tags: 'beach, ocean', text: 'on a beach' }, 'tags'), 'beach, ocean');
    assert.equal(reelPart({ tags: 'beach, ocean', text: 'on a beach' }, 'text'), 'on a beach'); assert.equal(reelPart(undefined, 'tags'), ''); assert.equal(reelPart({ name: 'x' }, 'tags'), '');
    const one = ['mika', 'rooftop', 'golden hour'], two = ['kira', 'beach', 'dreamy'];
    assert.equal(swapSurprise(swapSurprise('red scarf', null, one), one, two), 'red scarf, kira, beach, dreamy', 'a second pull replaces the first');
  }
  { // Ideas: seasons, the list, sizes, and putting an idea into the prompt
    const { seasonOf, ideasFor, ideaSize, applyIdea, IDEAS, WHO } = await import('./public/ideas.js');
    assert.equal(seasonOf(new Date(2026, 9, 31)), 'halloween'); assert.equal(seasonOf(new Date(2026, 10, 1)), 'halloween'); assert.equal(seasonOf(new Date(2026, 10, 2)), '');
    assert.equal(seasonOf(new Date(2026, 9, 1)), 'halloween'); assert.equal(seasonOf(new Date(2026, 8, 30)), '');
    assert.equal(seasonOf(new Date(2026, 11, 18)), 'christmas'); assert.equal(seasonOf(new Date(2026, 11, 26)), 'christmas'); assert.equal(seasonOf(new Date(2026, 11, 27)), '');
    assert.equal(seasonOf(new Date(2027, 6, 4)), 'summer'); assert.equal(seasonOf(new Date(2027, 5, 1)), 'summer'); assert.equal(seasonOf(new Date(2027, 7, 31)), 'summer'); assert.equal(seasonOf(new Date(2027, 0, 15)), '');
    const xmas = ideasFor(new Date(2026, 11, 18)); assert.equal(xmas.length, 10); assert.ok(xmas.slice(0, 4).every(x => x.season === 'christmas')); assert.ok(xmas.slice(4).every(x => !x.season)); // the Everyday ones (Phase 2) after the season's
    const shapes = ['square', 'portrait', 'landscape', 'tall', 'wide'];
    assert.equal(new Set(IDEAS.map(x => x.id)).size, IDEAS.length); assert.equal(IDEAS.length, 18);
    for (const x of IDEAS) { assert.ok(x.tags && x.text && x.name && x.hint, x.id); assert.ok(shapes.includes(x.shape), x.id); assert.ok(!/\b(tick|ticked)\b/i.test(x.name + x.hint + x.text), x.id); }
    for (const s of shapes) { for (const v of ideaSize(s, 'xl')) assert.equal(v % 16, 0); for (const v of ideaSize(s, 'sd')) assert.equal(v % 16, 0); assert.ok(ideaSize(s, 'sd')[0] * ideaSize(s, 'sd')[1] < ideaSize(s, 'xl')[0] * ideaSize(s, 'xl')[1] + 1); }
    const cabin = IDEAS.find(x => x.id === 'c-cabin'), santa = IDEAS.find(x => x.id === 'c-santa');
    const a = applyIdea('', null, cabin, 'tags', 'xl'); assert.ok(a.prompt.startsWith(WHO.tags + ', christmas, snowy cabin')); assert.deepEqual(a.select, [0, WHO.tags.length]); assert.equal(a.count, null); assert.deepEqual(Object.keys(a.form), ['width', 'height']); assert.deepEqual(a.form, { width: 1216, height: 832 });
    assert.equal(applyIdea('', null, cabin, 'text', 'xl').prompt.startsWith(WHO.text + ', by a snowy cabin'), true);
    const b = applyIdea('mika, red scarf', null, cabin, 'tags', 'xl'); assert.ok(b.prompt.startsWith('mika, red scarf, christmas, snowy cabin')); assert.equal(b.select, null);
    const c = applyIdea(a.prompt, a.last, santa, 'tags', 'xl'); assert.ok(c.prompt.startsWith(WHO.tags + ', christmas, santa hat')); assert.ok(!/cabin/.test(c.prompt)); assert.equal(c.select, null, 'the subject is typed or placeholder text, kept');
    const d = applyIdea(b.prompt, b.last, santa, 'tags', 'xl'); assert.ok(d.prompt.startsWith('mika, red scarf, christmas, santa hat')); assert.ok(!/cabin/.test(d.prompt));
    const e = applyIdea('mika, snowy cabin, hello', b.last, santa, 'tags', 'xl'); assert.ok(e.prompt.includes('santa hat'), 'words changed by hand: the old ones are not taken out');
    // Then steps and the count: an idea turns off only what an idea turned on
    const up = { ...cabin, up: true, count: 4 }, u = applyIdea('mika', null, up, 'tags', 'xl', { recUp: false }); assert.equal(u.form.recUp, true); assert.equal(u.count, 4); assert.deepEqual(u.last.on, ['recUp']);
    const v = applyIdea(u.prompt, u.last, santa, 'tags', 'xl', { recUp: true }); assert.equal(v.form.recUp, false); assert.equal(v.count, 1);
    const w = applyIdea('mika', null, up, 'tags', 'xl', { recUp: true }); assert.deepEqual(w.last.on, [], 'the user had it on: it stays'); assert.equal(applyIdea(w.prompt, w.last, santa, 'tags', 'xl', { recUp: true }).form.recUp, undefined);
  }
  console.log('batch 7 ok');
}

// ---- 22 Dec batch, E: Best LoRA version ----
{
  const { versionPlan, versionEpoch, versionClash, versionCells, epochsText } = await import('./public/train.js'), { trainConfig, whole, setup, whoOf } = await import('./train.mjs');
  const at = n => versionPlan(n)?.at;
  assert.equal(versionPlan(1), null); assert.deepEqual(at(2), [1]); assert.deepEqual(at(3), [1, 2]); assert.deepEqual(at(7), [4, 5, 6]); assert.deepEqual(versionPlan(10), { every: 2, skip: 4, at: [4, 6, 8] });
  assert.deepEqual(at(20), [5, 10, 15]); assert.deepEqual(at(100), [25, 50, 75]); for (let n = 2; n <= 100; n++) { const l = at(n); assert.ok(l.length >= 1 && l.length <= 3 && l.at(-1) < n, String(n)); }
  assert.equal(versionEpoch('2026-01-01_00-00-00-save-480-4-0.safetensors'), 4); assert.equal(versionEpoch('mika.safetensors'), null);
  assert.deepEqual(versionClash('Mika', ['mika-e04.safetensors', 'mika-e04.json', 'mika-e100.pt', 'mika-extra.safetensors', 'mika-e4x.safetensors', 'mika.safetensors', 'mika-e06.json', 'xmika-e04.safetensors']), ['mika-e04', 'mika-e100']);
  const c0 = { base: 'b', out: 'o', concepts: 'c', work: 'w', epochs: 10, rank: 16, lr: 1 }, c1 = trainConfig({ ...c0, versions: versionPlan(10) });
  assert.ok(!('save_every' in trainConfig(c0)) && !('save_every' in trainConfig({ ...c0, versions: null }))); assert.deepEqual([c1.save_every, c1.save_every_unit, c1.save_skip_first], [2, 'EPOCH', 4]);
  assert.equal(epochsText([4, 6, 8]), '4, 6 and 8 epochs'); assert.equal(epochsText([1]), '1 epoch');
  const cells = versionCells([{ epoch: 4, lora: 'mika-e04' }, { epoch: 10, lora: 'mika' }], versionPrompts('mika', false, '1girl, solo'));
  assert.deepEqual(cells.map(c => c.seed), [1111, 1111, 2222, 2222, 3333, 3333]); assert.equal(cells[1].prompt, '<lora:mika:1>, mika, 1girl, solo, looking at viewer, masterpiece, best quality'); assert.equal(cells[4].prompt, '<lora:mika-e04:1>, mika, 1girl, solo, red hoodie, holding umbrella, city street at night, rain, looking at viewer, masterpiece, best quality'); assert.equal(cells[0].cap, 'after 4 epochs · trigger word alone');
  assert.match(versionPrompts('mika', true, '1girl')[1].text, /^mika sitting on a chair and smiling/); assert.match(versionPrompts('mika', false)[0].text, /^mika, looking/); assert.ok(versionPrompts('mika', true).every(p => !/quality/.test(p.text))); assert.equal(versionPrompts('', false)[0].text, '1girl, looking at viewer, masterpiece, best quality');
  assert.equal(whoOf(['mika, 1girl, solo, smile', 'mika, 1girl, Solo, hat', 'mika, 2girls, hat']), '1girl, solo'); assert.equal(whoOf(['mika smiles in a garden.']), ''); assert.equal(whoOf([]), '');

  // the files: a stand-in Forge folder and trainings that ended, were cut off, or were left by a Studio that closed
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e-')), D = path.join(T, 'forge', 'models', 'Lora'), root = path.join(T, 'studio'); fs.mkdirSync(D, { recursive: true });
  const st = (mark, cut = 0) => { const j = Buffer.from(JSON.stringify({ __metadata__: { mark }, x: { dtype: 'U8', shape: [16], data_offsets: [0, 16] } })), n = Buffer.alloc(8); n.writeBigUInt64LE(BigInt(j.length)); return Buffer.concat([n, j, Buffer.alloc(16 - cut)]); };
  const markOf = n => { const b = fs.readFileSync(path.join(D, n)); return JSON.parse(b.subarray(8, 8 + Number(b.readBigUInt64LE(0)))).__metadata__.mark; }, inD = () => fs.readdirSync(D).filter(f => f.endsWith('.safetensors')).sort();
  let bin = [], stuck = false, isBusy = false; const held = [];
  const tr = setup({ root, forgeDir: () => path.join(T, 'forge'), settings: () => ({}), models: () => ({}), busy: () => isBusy, hold: on => held.push(on), forge: async () => ({}), forgeUp: async () => false, forgeCtl: { managed: () => false },
    recycle: async l => { if (stuck) return 'in use'; for (const f of l) { bin.push(path.basename(f)); fs.rmSync(f, { force: true }); } return ''; } });
  const post = b => tr(new URL('http://x/studio/train'), { method: 'POST' }, JSON.stringify(b)), get = () => tr(new URL('http://x/studio/train'), { method: 'GET' }, ''), rec = id => JSON.parse(fs.readFileSync(path.join(root, 'train', id, 'versions.json'), 'utf8'));
  let nr = 1e12;
  const made = (name, saves, final) => { const id = String(nr++), home = path.join(root, 'train', id), save = path.join(home, 'workspace', 'save'); fs.mkdirSync(save, { recursive: true }); fs.mkdirSync(path.join(home, 'out')); // as a training leaves it when Studio closes
    for (const [f, b] of Object.entries(saves)) fs.writeFileSync(path.join(save, `2026-01-01_00-00-0${f}-0.safetensors`), b); if (final) fs.writeFileSync(path.join(home, 'out', name + '.safetensors'), final);
    fs.writeFileSync(path.join(home, 'versions.json'), JSON.stringify({ id, name, trigger: 'mika', kind: 'xl', base: 'b', epochs: 10, target: path.join(D, name + '.safetensors'), side: { 'activation text': 'mika' }, how: 'rank 16', list: [], closed: false })); return id; };
  try {
    fs.writeFileSync(path.join(T, 'a.safetensors'), st('a')); fs.writeFileSync(path.join(T, 'b.safetensors'), st('b', 3)); fs.writeFileSync(path.join(T, 'c.safetensors'), 'x');
    assert.deepEqual(['a', 'b', 'c', 'none'].map(f => whole(path.join(T, f + '.safetensors'))), [true, false, false, false]);
    { // whole versions come over with their notes; a cut-off one does not; a file of that name is never replaced: the version is kept elsewhere
      const id = made('mika', { '0-save-1-4': st('four'), '1-save-2-6': st('six', 5), '2-save-3-8': st('eight') }, st('ten')); fs.writeFileSync(path.join(D, 'mika-e08.safetensors'), 'not ours');
      tr.tidy(); assert.deepEqual(inD(), ['mika-e04.safetensors', 'mika-e08.safetensors', 'mika.safetensors']); assert.equal(fs.readFileSync(path.join(D, 'mika-e08.safetensors'), 'utf8'), 'not ours');
      assert.equal(JSON.parse(fs.readFileSync(path.join(D, 'mika-e04.json'))).notes, 'Version after 4 of 10 epochs, rank 16'); assert.ok(!fs.existsSync(path.join(root, 'train', id, 'workspace')));
      let v = (await get()).versions; assert.equal(v.length, 1); assert.equal(v[0].main, 10); assert.deepEqual(v[0].list.map(x => [x.epoch, x.lora]), [[4, 'mika-e04'], [8, undefined], [10, 'mika']]); assert.ok(fs.existsSync(v[0].list[1].kept)); assert.match(v[0].list[1].why, /another mika-e08/);
      await assert.rejects(post({ op: 'pick', id, epoch: 8 }), e => e.code === 409 && /kept in/.test(e.message));
      fs.rmSync(path.join(D, 'mika-e08.safetensors')); tr.tidy(); assert.equal(markOf('mika-e08.safetensors'), 'eight', 'the next start tries again');
      // pick an earlier one: it gets the name, the rest goes to the Recycle Bin with its notes and preview
      fs.writeFileSync(path.join(D, 'mika-e08.preview.png'), 'p'); isBusy = true; await assert.rejects(post({ op: 'pick', id, epoch: 4 }), e => e.code === 409); isBusy = false;
      await assert.rejects(post({ op: 'pick', id, epoch: 5 }), e => e.code === 404); await assert.rejects(post({ op: 'pick', id: '../' + id, epoch: 4 }), e => e.code === 404);
      stuck = true; let r = await post({ op: 'pick', id, epoch: 8, keep: false }); stuck = false; // the Recycle Bin says no: said, nothing lost, still on offer
      assert.match(r.warned, /mika-e04, mika-e10 to the Recycle Bin \(in use\)\. They are still/); assert.deepEqual(inD(), ['mika-e04.safetensors', 'mika-e10.safetensors', 'mika.safetensors']); assert.equal(r.versions[0].main, 8); assert.equal(markOf('mika.safetensors'), 'eight'); assert.ok(fs.existsSync(path.join(D, 'mika.preview.png')));
      r = await post({ op: 'pick', id, epoch: 4, keep: false }); assert.equal(r.warned, ''); assert.deepEqual(inD(), ['mika.safetensors']); assert.equal(markOf('mika.safetensors'), 'four'); assert.deepEqual(r.versions, []);
      assert.deepEqual(bin.sort(), ['mika-e08.json', 'mika-e08.preview.png', 'mika-e08.safetensors', 'mika-e10.json', 'mika-e10.safetensors']); assert.equal(JSON.parse(fs.readFileSync(path.join(D, 'mika.json'))).notes, 'Version after 4 of 10 epochs, rank 16');
      assert.deepEqual(held.splice(0), [true, false, true, false]); await assert.rejects(post({ op: 'pick', id, epoch: 4 }), e => e.code === 404);
    }
    { // keep every version: names change, nothing goes; the final one; keep them all
      bin = []; let id = made('kira', { '0-save-1-4': st('four'), '1-save-2-6': st('six') }, st('ten')); const save = path.join(root, 'train', id, 'workspace', 'save'), hour = new Date(Date.now() - 36e5);
      for (const f of fs.readdirSync(save)) fs.utimesSync(path.join(save, f), hour, hour); tr.tidy();
      let r = await post({ op: 'pick', id, epoch: 6, keep: true }); assert.deepEqual(['kira', 'kira-e04', 'kira-e10'].map(n => markOf(n + '.safetensors')), ['six', 'four', 'ten']); assert.deepEqual(bin, []); assert.deepEqual(r.versions, []);
      assert.deepEqual(['kira', 'kira-e04'].map(n => Date.now() - fs.statSync(path.join(D, n + '.safetensors')).mtimeMs < 6e4), [true, false], 'the picked one is new: Forge works out its fingerprint again');
      id = made('rin', { '0-save-1-4': st('four') }, st('ten')); tr.tidy(); await post({ op: 'pick', id, epoch: 10, keep: false }); assert.equal(markOf('rin.safetensors'), 'ten'); assert.deepEqual(bin, ['rin-e04.safetensors', 'rin-e04.json']);
      id = made('yui', { '0-save-1-4': st('four') }); tr.tidy(); assert.equal((await get()).versions[0].main, 0); r = await post({ op: 'versionsdone', id }); assert.deepEqual(r.versions, []); assert.equal(markOf('yui-e04.safetensors'), 'four');
    }
    { // something that can't be read just now (another program has it, or a record cut off by a power cut): the versions stay for the next start
      const id = made('sora', { '0-save-1-4': st('four') }, st('ten')), home = path.join(root, 'train', id), notes = path.join(home, 'versions.json'), was = fs.readFileSync(notes); fs.writeFileSync(notes, '');
      tr.tidy(); assert.equal(fs.readdirSync(path.join(home, 'workspace', 'save')).length, 1); assert.ok(fs.existsSync(path.join(home, 'out', 'sora.safetensors'))); fs.writeFileSync(notes, was);
      const odd = path.join(home, 'workspace', 'save', '2026-01-01_00-00-01-save-2-6-0.safetensors'); fs.mkdirSync(odd); tr.tidy(); assert.ok(fs.existsSync(odd), 'a version that does not open keeps the folder'); assert.equal(markOf('sora-e04.safetensors'), 'four');
      fs.rmdirSync(odd); tr.tidy(); assert.ok(!fs.existsSync(path.join(home, 'workspace'))); await post({ op: 'versionsdone', id });
    }
    { // a file the user replaced is not ours any more: never moved, never thrown away. A name taken meanwhile: everything stays
      bin = []; const id = made('aoi', { '0-save-1-4': st('four'), '1-save-2-6': st('six') }, st('ten')); tr.tidy(); fs.writeFileSync(path.join(D, 'aoi-e04.safetensors'), 'a file of the user’s'); fs.writeFileSync(path.join(D, 'aoi-e10.safetensors'), 'one more');
      await assert.rejects(post({ op: 'pick', id, epoch: 6, keep: false }), e => e.code === 409 && /already a file called aoi-e10/.test(e.message)); assert.equal(markOf('aoi.safetensors'), 'ten'); assert.equal(markOf('aoi-e06.safetensors'), 'six');
      const from = path.join(D, 'aoi-e06.json'), to = path.join(D, 'aoi.txt'); fs.rmSync(path.join(D, 'aoi-e10.safetensors')); fs.writeFileSync(path.join(D, 'aoi-e06.txt'), '1'); fs.writeFileSync(to, 'final'); fs.mkdirSync(path.join(D, 'aoi-e10.txt'));
      await assert.rejects(post({ op: 'pick', id, epoch: 6, keep: false }), e => e.code === 409); assert.equal(markOf('aoi.safetensors'), 'ten', 'a move that fails halfway goes back'); assert.ok(fs.existsSync(from)); fs.rmdirSync(path.join(D, 'aoi-e10.txt'));
      await post({ op: 'pick', id, epoch: 6, keep: false }); assert.equal(markOf('aoi.safetensors'), 'six'); assert.ok(!bin.includes('aoi-e04.safetensors')); assert.ok(bin.includes('aoi-e10.safetensors')); assert.equal(fs.readFileSync(path.join(D, 'aoi-e04.safetensors'), 'utf8'), 'a file of the user’s');
    }
    { // Studio ended between (or in) the two renames of a pick: every file is found again under the name it has
      const id = made('mio', { '0-save-1-4': st('four') }, st('ten')); tr.tidy(); const save = r => fs.writeFileSync(path.join(root, 'train', id, 'versions.json'), JSON.stringify(r));
      save({ ...rec(id), moving: { epoch: 10, to: path.join(D, 'mio-e10.safetensors') } }); let v = (await get()).versions[0]; assert.equal(v.main, 10, 'written down, not moved yet'); assert.equal(rec(id).moving, undefined);
      save({ ...rec(id), moving: { epoch: 10, to: path.join(D, 'mio-e10.safetensors') } }); fs.renameSync(path.join(D, 'mio.safetensors'), path.join(D, 'mio-e10.safetensors')); // moved, its notes not yet
      v = (await get()).versions[0]; assert.equal(v.main, 0); assert.deepEqual(v.list.map(x => x.lora), ['mio-e04', 'mio-e10']); assert.ok(fs.existsSync(path.join(D, 'mio-e10.json')) && !fs.existsSync(path.join(D, 'mio.json')));
      await post({ op: 'pick', id, epoch: 10, keep: true }); assert.equal(markOf('mio.safetensors'), 'ten'); assert.equal(markOf('mio-e04.safetensors'), 'four');
    }
    { // a training from Start to its end, with a stand-in OneTrainer: the LoRA and its versions list the looks that the dataset notes
      const O = path.join(T, 'ot'), ds = path.join(T, 'ds'), base = path.join(T, 'base.safetensors'), was = process.env.STUDIO_TRAIN_PY; fs.mkdirSync(ds);
      for (const n of ['base.safetensors', 'four', 'ten']) fs.writeFileSync(path.join(T, n), st(n));
      for (const [f, t] of [['package.json', '{}'], ['venv/Scripts/python.exe', ''], [KINDS.xl.preset, '{}'], ['scripts/train.py', `const fs = require('fs'), c = JSON.parse(fs.readFileSync(process.argv.at(-1), 'utf8')), s = c.workspace_dir + '/save/'; fs.mkdirSync(s, { recursive: true });
        fs.copyFileSync('../four', s + '2026-01-01_00-00-00-save-1-4-0.safetensors'); fs.copyFileSync('../ten', c.output_model_destination);`]]) { fs.mkdirSync(path.dirname(path.join(O, f)), { recursive: true }); fs.writeFileSync(path.join(O, f), t); }
      for (let i = 0; i < 5; i++) { fs.writeFileSync(path.join(ds, i + '.png'), 'x'); fs.writeFileSync(path.join(ds, i + '.txt'), 'mika, 1girl, smile'); } fs.writeFileSync(path.join(ds, '.studio-dataset'), 'Made by Studio.\nLooks: blonde hair, green eyes\n');
      const two = setup({ root, forgeDir: () => path.join(T, 'forge'), settings: () => ({ trainerDir: O }), models: () => ({ b: { kind: 'ckpt', rel: base, arch: 'xl' } }), busy: () => false, incognito: () => false, hold: () => {}, forge: async () => ({}), forgeUp: async () => false, forgeCtl: { managed: () => false } });
      const ask = b => two(new URL('http://x/studio/train'), { method: b ? 'POST' : 'GET' }, JSON.stringify(b)); process.env.STUDIO_TRAIN_PY = process.execPath;
      try { await ask({ op: 'start', dataset: ds, base, name: 'emi', trigger: 'mika', epochs: 10, rank: 16, speed: 1, repeats: 1 }); } finally { if (was === undefined) delete process.env.STUDIO_TRAIN_PY; else process.env.STUDIO_TRAIN_PY = was; }
      let s; for (let i = 0; i < 400; i++) { s = await ask(); if (!s.busy) break; await new Promise(r => setTimeout(r, 25)); }
      const words = 'mika, blonde hair, green eyes', v = s.versions.find(v => v.name === 'emi'); assert.deepEqual([s.error, s.done, s.trigger], ['', 'emi', words]);
      assert.deepEqual(['emi', 'emi-e04'].map(n => JSON.parse(fs.readFileSync(path.join(D, n + '.json')))['activation text']), [words, words]); assert.deepEqual([v.trigger, v.looks, v.who], ['mika', 'blonde hair, green eyes', '1girl']);
    }
    assert.deepEqual(fs.readdirSync(D).filter(f => f.endsWith('.part')), []);
  } finally { fs.rmSync(T, { recursive: true, force: true }); }
  console.log('batch 14 ok');
}

// ---- Phase 2 of the 18 Dec batch: Make it…, Everyday ideas, Fix a spot ----
{
  { // Make it…: two strengths per kind, then nothing more; Zoomed out takes the close-up words out
    const { MORE, morePrompt } = await import('./public/prompttools.js');
    for (const [k, v] of Object.entries(MORE)) { assert.equal(v.tags.length, 2, k); assert.equal(v.text.length, 2, k); }
    const a = morePrompt('1girl, smile', 'cute', 'tags'); assert.ok(a.prompt.endsWith('cute, adorable, big eyes, blush')); assert.equal(a.level, 1); assert.equal(a.added, 'cute, adorable, big eyes, blush');
    const b = morePrompt(a.prompt, 'cute', 'tags'); assert.ok(b.prompt.endsWith('chibi, very cute, sparkling eyes')); assert.equal(b.level, 2); assert.ok(b.prompt.startsWith('1girl, smile, cute'));
    const c = morePrompt(b.prompt, 'cute', 'tags'); assert.equal(c.added, ''); assert.equal(c.prompt, b.prompt); assert.equal(c.level, 2);
    const z = morePrompt('1girl, close-up, upper body, smile', 'zoomout', 'tags').prompt; assert.ok(z.includes('full body')); assert.ok(!/close-up|upper body/.test(z)); assert.ok(z.startsWith('1girl, smile'));
    assert.ok(morePrompt('a girl smiling.', 'dark', 'text').prompt.endsWith('in dim and moody light with deep shadows'));
    assert.equal(morePrompt('1girl, ', 'detail', 'tags').prompt, '1girl, highly detailed, intricate details, detailed background', 'trailing comma');
    assert.equal(morePrompt('', 'cute', 'tags').prompt, 'cute, adorable, big eyes, blush');
    assert.equal(morePrompt('1girl', 'nope', 'tags'), null);
  }
  { // Everyday ideas: always on offer; the sticker pack's count and cut-out are taken back by the next pick, the user's own Then steps never
    const { ideasFor, ideaSize, applyIdea, IDEAS } = await import('./public/ideas.js');
    assert.equal(ideasFor(new Date(2027, 2, 1)).length, 6);
    const by = id => IDEAS.find(x => x.id === id), st = by('e-stickers'), pro = by('e-profile'), ph = by('e-phone');
    const a = applyIdea('mika', null, st, 'tags', 'xl', { recCut: false }); assert.equal(a.count, 4); assert.equal(a.form.recCut, true); assert.deepEqual(a.last.on, ['recCut']);
    assert.deepEqual(a.form, { width: 1024, height: 1024, recCut: true }); assert.ok(a.prompt.startsWith('mika, chibi, sticker'));
    assert.deepEqual(applyIdea('mika', null, st, 'tags', 'xl', { recCut: true }).last.on, [], 'the user had it on');
    const b = applyIdea(a.prompt, a.last, pro, 'tags', 'xl', { recCut: true }); assert.equal(b.form.recCut, false); assert.equal(b.count, 1); assert.ok(!/sticker/.test(b.prompt)); assert.ok(b.prompt.startsWith('mika, portrait'));
    const c = applyIdea('mika', null, ph, 'tags', 'xl', { recUp: true }), d = applyIdea(c.prompt, c.last, pro, 'tags', 'xl', { recUp: true }); assert.equal(c.form.recUp, true); assert.notEqual(d.form.recUp, false, 'the user had Upscale on');
    assert.deepEqual(ideaSize(ph.shape, 'xl'), [768, 1344]); assert.deepEqual(ideaSize(ph.shape, 'sd'), [448, 768]);
    assert.ok(applyIdea('', null, by('e-scenery'), 'text', 'xl').prompt.startsWith('a mountain lake at sunrise, a wide landscape'));
    assert.equal(applyIdea('', null, { ...st, cut: false }, 'tags', 'xl').form.recCut, undefined, 'no background remover: no cut-out');
  }
  { // Fix a spot: the loop, the strength and room by model type, and what the typed words mean
    const { loopBox, spotLoop, spotSettings, spotWords } = await import('./public/spot.js');
    assert.deepEqual(loopBox([{ x: 10, y: 20 }, { x: 30, y: 5 }, { x: 15, y: 40 }]), { x: 10, y: 5, w: 20, h: 35 });
    const tap = spotLoop([{ x: 500, y: 250 }], 1000, 500); assert.equal(tap.length, 24); assert.ok(tap.every(p => Math.hypot(p.x - 500, p.y - 250) <= 40.001));
    const edge = spotLoop([{ x: -50, y: 10 }, { x: 300, y: 900 }, { x: 200, y: 100 }], 1000, 500); assert.ok(edge.every(p => p.x >= 0 && p.x <= 1000 && p.y >= 0 && p.y <= 500)); assert.equal(edge.length, 3);
    assert.ok(spotLoop([{ x: 2, y: 2 }], 1000, 500).every(p => p.x >= 0 && p.y >= 0), 'a tap at the corner stays inside');
    assert.equal(spotSettings({ w: 100, h: 50 }, 'xl').ipDenoise, 0.5); assert.equal(spotSettings({ w: 100, h: 50 }, 'flux').ipDenoise, 0.65); assert.equal(spotSettings({ w: 100, h: 50 }, '').ipDenoise, 0.5);
    assert.equal(spotSettings({ w: 4, h: 4 }, 'xl').ipPad, 32); assert.equal(spotSettings({ w: 2000, h: 10 }, 'xl').ipPad, 128); assert.equal(spotSettings({ w: 100, h: 50 }, 'sd').ipPad, 50); assert.equal(spotSettings({ w: 1, h: 1 }, 'sd').ipBlur, 8);
    const six = spotWords('six fingers', 'tags'); assert.ok(six.add.includes('five fingers')); assert.equal(six.avoid[0], 'six fingers'); assert.ok(six.avoid.includes('extra fingers'));
    assert.deepEqual(spotWords('', 'tags'), { add: [], avoid: [] }); assert.deepEqual(spotWords('   ', 'text'), { add: [], avoid: [] });
    assert.deepEqual(spotWords('weird watermark', 'text').add, []); assert.ok(spotWords('weird watermark', 'text').avoid.includes('signature'));
    assert.deepEqual(spotWords('the eyes look in two directions', 'text').add, ['clear', 'symmetrical eyes']);
    assert.equal(spotWords('blurry, odd hand', 'tags').avoid[0], 'blurry, odd hand', 'the typed text stays one piece');
    assert.equal(spotWords('x'.repeat(300), 'tags').avoid[0].length, 200);
    assert.equal(spotWords('hand and finger', 'tags').add.length, 2, 'a row adds its words once');
    for (const t of ['handbag', 'a broken handle', 'palm tree', 'two palm trees', 'iris flowers', 'eyebrow', 'armor', 'legend', 'toenail polish', 'texture', 'lipstick'])
      assert.deepEqual(spotWords(t, 'tags').add, [], t); // whole words only
    for (const [t, w] of [['two hands', 'five fingers'], ['extra fingers', 'five fingers'], ['twisted palm', 'five fingers'], ['red eyes', 'symmetrical eyes'], ['the irises', 'symmetrical eyes'], ['three legs', 'correct anatomy'], ['toes', 'five toes'], ['Hand', 'five fingers']])
      assert.ok(spotWords(t, 'tags').add.includes(w), t);
    assert.ok(spotWords('logos everywhere', 'tags').avoid.includes('watermark'));
  }
  console.log('batch 8 ok');
}
// Prompt X-ray (public/xray.js): the pieces of a prompt, the prompt without some of them, the drafts' size, how much a picture changed
{
  const { pieces, groupPieces, without, holds, trimmed, draftPlan, estimate, picDiff, levelOf, changeText, TUNE } = await import('./public/xray.js');
  const texts = (p, s) => pieces(p, s).map(x => x.text), cut = (p, ...i) => without(p, i.map(k => pieces(p)[k]));
  { // pieces
    const p = '1girl, (red hair, smile:1.2), <lora:Mika:0.8> mika\nBREAK night sky, {a|b, c}, \\(x, y\\)';
    assert.deepEqual(texts(p), ['1girl', '(red hair, smile:1.2)', '<lora:Mika:0.8>', 'mika', 'night sky', '{a|b, c}', '\\(x', 'y\\)']);
    assert.deepEqual(pieces(p).map(x => x.kind).filter(k => k === 'lora').length, 1); for (const x of pieces(p)) assert.equal(p.slice(x.start, x.end), x.text);
    assert.deepEqual(texts('>:(, 1girl, smile'), ['>:(', '1girl', 'smile'], 'a face is not a bracket');
    assert.deepEqual(texts('([)], b'), ['([)]', 'b']); assert.deepEqual(texts('BREAKFAST, a BREAK, b'), ['BREAKFAST', 'a', 'b']);
    assert.deepEqual(pieces('(<lora:A:1>, cat), dog').map(x => x.kind), ['lora', 'text']);
    assert.deepEqual(texts('A girl, in the rain. She smiles at 2.5 m; the sky is red.\nNight', 'sentences'), ['A girl, in the rain.', 'She smiles at 2.5 m;', 'the sky is red.', 'Night']);
    assert.deepEqual(texts(''), []); assert.deepEqual(texts(' , ,\n'), []); assert.equal(pieces('a cat').length, 1);
  }
  { // groups: each alone when they fit; LoRAs alone; nothing lost, order kept
    const tags = n => Array.from({ length: n }, (_, i) => 'tag' + i), long = pieces([...tags(20), '<lora:A:1>', '<lora:B:1>', ...tags(18)].join(', '));
    assert.equal(long.length, 40); assert.equal(groupPieces(pieces('a, b, c')).length, 3);
    const g = groupPieces(long); assert.ok(g.length <= 16); assert.deepEqual(g.flat(), long); assert.equal(g.filter(x => x.length === 1 && x[0].kind === 'lora').length, 2); assert.ok(g.every(x => x.length === 1 || x.every(p => p.kind === 'text')));
    const many = pieces(tags(20).map((t, i) => `<lora:L${i}:1> ${t}`).join(', ')), m = groupPieces(many); assert.ok(m.length <= 16); assert.deepEqual(m.flat(), many);
    assert.equal(groupPieces(pieces(tags(17).join(', '))).length, 9);
  }
  { // without: no doubled commas, no empty lines or BREAKs left behind, the rest untouched
    const p = '1girl, smile, (red hair:1.2), night';
    assert.equal(cut(p), p); assert.equal(cut(p, 0), 'smile, (red hair:1.2), night'); assert.equal(cut(p, 1, 2), '1girl, night'); assert.equal(cut(p, 0, 1, 2), 'night'); assert.equal(cut(p, 3), '1girl, smile, (red hair:1.2)'); assert.equal(cut(p, 0, 1, 2, 3), '');
    assert.equal(cut('<lora:Mika:1> 1girl <lora:B:1>, smile', 0), '1girl <lora:B:1>, smile'); assert.equal(cut('a, b\nc,\n\nd', 2), 'a, b\n\nd', 'your own empty line stays');
    assert.equal(cut('a BREAK b BREAK c', 1), 'a BREAK c'); assert.equal(cut('a BREAK b', 1), 'a'); assert.equal(cut('a BREAK b', 0), 'b');
    const s = 'A girl in the rain. She smiles. Night sky.', q = pieces(s, 'sentences'); assert.equal(without(s, [q[1]]), 'A girl in the rain. Night sky.'); assert.equal(without(s, []), s);
  }
  { // the draft's size and steps, and the time
    const a = draftPlan('xl', 1024, 1536, 28); assert.ok(a.width * a.height <= 6e5 && a.width * a.height > 5.5e5); assert.ok(a.width % 16 === 0 && a.height % 16 === 0); assert.ok(Math.abs(a.width / a.height - 2 / 3) < .02); assert.equal(a.steps, 17);
    assert.deepEqual(draftPlan('sd', 512, 768, 20), { width: 512, height: 768, steps: 12 }); assert.equal(draftPlan('flux', 1024, 1024, 8).steps, 8); assert.equal(draftPlan('', 320, 320, 14).width, 320);
    const s = (secs, o) => ({ secs, w: 1000, h: 1000, steps: 20, batch: 1, ...o }), plan = { width: 500, height: 1000, steps: 10 };
    assert.equal(estimate([s(20), s(40, { batch: 2 }), s(20), s(500, { hr: true })], plan, 4), 20); assert.equal(estimate(undefined, plan, 4), 0); assert.equal(estimate([s(9, { ad: true })], plan, 4), 0);
  }
  { // how much changed: nothing, one quarter, everything, and lines that only moved a little
    const N = 32, pic = f => { const d = new Uint8ClampedArray(N * N * 4); for (let i = 0; i < N * N; i++) d.set([...f(i % N, Math.floor(i / N)), 255], i * 4); return d; }, gray = pic(() => [90, 90, 90]);
    assert.deepEqual(picDiff(gray, gray), { share: 0 }); assert.equal(changeText(picDiff(gray, gray)), 'Hardly any change');
    const q = picDiff(gray, pic((x, y) => x < 16 && y < 16 ? [220, 30, 90] : [90, 90, 90])); assert.equal(q.share, .25); assert.equal(levelOf(q), 'mid'); assert.equal(changeText(q), 'Changed 25% of the picture');
    const all = picDiff(gray, pic(() => [220, 220, 220])); assert.equal(all.share, 1); assert.equal(levelOf(all), 'high');
    assert.equal(picDiff(gray, pic((x, y) => (x + y) % 2 ? [115, 115, 115] : [70, 70, 70])).share, 0, 'a line that moved a little');
    const night = pic(() => [22, 24, 80]), hat = picDiff(night, pic((x, y) => y < 4 ? [80, 22, 77] : [22, 24, 80])); assert.equal(levelOf(hat), 'low', 'another hue in the dark counts');
    assert.deepEqual([0, TUNE.low, TUNE.mid, TUNE.high].map(share => levelOf({ share })), ['none', 'low', 'mid', 'high']);
  }
  { // taking out what does nothing: never a locked piece
    const p = '<lora:Mika:1>, mika, smile, night', g = groupPieces(pieces(p)); assert.equal(holds('(mika smiling:1.2)', ['Mika']), true); assert.equal(holds('mikado', ['mika']), false); assert.equal(holds('red_hair, x', ['red hair']), true); assert.equal(holds('a', ['']), false);
    assert.deepEqual(trimmed(p, g, ['none', 'none', 'none', 'high'], [true, true, false, false]), { prompt: '<lora:Mika:1>, mika, night', removed: 1 });
    assert.deepEqual(trimmed(p, g, ['low', '', 'high', 'high']), { prompt: p, removed: 0 });
  }
  console.log('batch 13 ok');
}
// Free layout (public/arrange.js): the pure functions of the Arrange editor
{
  const { keyOf, kindOf, follow, template, sane, settle, land, move, nudge, resize, snapTo, guide, closed, colTemplate, fits, migrate } = FL;
  const o = { W: 1880, H: 864 }, P = template('plain', o), S = template('start', o);
  const clear = l => { const r = Object.values(l); return r.every((a, i) => r.every((b, j) => i >= j || !(a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]))); };
  // one layout per mode; a mode not arranged yet follows the newest layout with the same blocks
  assert.equal(keyOf('txt2img'), 'txt2img'); assert.equal(keyOf('video', 't2v'), 't2v'); assert.equal(keyOf('video', 'i2v'), 'video'); assert.equal(keyOf('bogus'), 'txt2img');
  assert.equal(kindOf('txt2img'), 'plain'); assert.equal(kindOf('t2v'), 'plain'); assert.equal(kindOf('img2img'), 'start'); assert.equal(kindOf('inpaint'), 'start'); assert.equal(kindOf('video'), 'start');
  assert.equal(follow(undefined, 'inpaint'), null); assert.equal(follow({ txt2img: 1 }, 'inpaint'), null); assert.equal(follow({ txt2img: 1 }, 't2v'), 'txt2img');
  assert.equal(follow({ inpaint: 1, txt2img: 1, img2img: 1 }, 'video'), 'img2img'); assert.equal(follow({ inpaint: 1, img2img: 1 }, 'inpaint'), 'inpaint');
  // the standard page as a layout
  assert.deepEqual(P, { library: [0, 0, 70, 360], settings: [400, 0, 80, 360], modes: [70, 0, 140, 30], prompt: [70, 30, 140, 280], generate: [70, 310, 140, 50], picture: [210, 0, 190, 360] });
  assert.deepEqual(S.start, [210, 0, 190, 360]); assert.deepEqual(S.picture, [70, 360, 140, 360]); assert.ok(clear(P) && clear(S));
  const X = template('plain', { ...o, order: ['right', 'stage', 'left'], swap: true });
  assert.deepEqual(X.settings, [0, 0, 80, 360]); assert.deepEqual(X.library, [410, 0, 70, 360]); assert.deepEqual(X.picture, [80, 0, 190, 360]); assert.equal(X.prompt[0], 270); assert.ok(clear(X));
  for (const W of [1340, 1880, 2520]) { const t = template('plain', { W }); assert.ok(clear(t), 'clear at ' + W); assert.ok(fits(t, W), 'fits at ' + W); }
  // saved data is cleaned, never trusted
  assert.equal(sane(null, 'plain'), null); assert.equal(sane('x', 'plain'), null); assert.equal(sane({}, 'plain'), null);
  assert.deepEqual(sane({ ...P, bogus: [0, 0, 10, 10], start: [0, 0, 10, 10] }, 'plain'), P);
  const s2 = sane({ prompt: [470, -5, 100, 3] }, 'plain'); assert.deepEqual(s2.prompt, [380, 0, 100, 10]); assert.equal(Object.keys(s2).length, 6); assert.ok(clear(s2));
  assert.equal(sane({ ...P, picture: [NaN, 0, 10, 10] }, 'plain').picture[1], 360);
  assert.ok(clear(sane({ prompt: [0, 0, 100, 100], picture: [50, 50, 100, 100] }, 'plain')));
  assert.deepEqual(settle({ a: [0, 0, 100, 100], b: [50, 50, 100, 100], c: [50, 120, 100, 50] }, 'b'), { b: [50, 50, 100, 100], a: [0, 150, 100, 100], c: [50, 250, 100, 50] });
  // a dropped block lands on the nearest free spot and never pushes a neighbor
  assert.deepEqual(land(P, 'picture', 222, 0), [210, 0, 190, 360]);
  assert.deepEqual(land(P, 'library', 30, 0), [0, 0, 70, 360]);
  assert.deepEqual(land(S, 'picture', 210, 350), [210, 360, 140, 360]);
  assert.deepEqual(land(P, 'generate', 70, 40), [70, 310, 140, 50]);
  assert.deepEqual(land(P, 'picture', 210, 130), [210, 130, 190, 360]);
  assert.deepEqual(land(P, 'picture', 9999, 0), [210, 0, 190, 360]);
  // dropped on the middle of another block: the two swap
  const m1 = move(P, 'picture', 0, 0, [140, 170]); assert.equal(m1.swap, 'prompt'); assert.deepEqual(m1.layout, { ...P, picture: P.prompt, prompt: P.picture });
  const m2 = move(P, 'generate', 0, 0, [140, 170]); assert.equal(m2.swap, 'prompt'); assert.deepEqual(m2.layout, { ...P, generate: [70, 30, 140, 50], prompt: [70, 80, 140, 280] });
  const m3 = move(P, 'modes', 0, 0, [140, 335]); assert.equal(m3.swap, 'generate'); assert.deepEqual(m3.layout, { ...P, generate: [70, 0, 140, 50], prompt: [70, 50, 140, 280], modes: [70, 330, 140, 30] });
  assert.deepEqual(move(P, 'generate', 0, 0, [140, 15]).layout, m3.layout);
  const m4 = move(P, 'generate', 70, 40, [140, 45]); assert.equal(m4.swap, null); assert.deepEqual(m4.layout, P);
  const m5 = move(S, 'picture', 0, 0, [300, 180]); assert.equal(m5.swap, 'start'); assert.deepEqual(m5.layout, { ...S, picture: S.start, start: S.picture });
  const m6 = move(P, 'generate', 0, 0, [300, 180], { picture: [60, 90] }); assert.equal(m6.swap, 'picture'); assert.deepEqual(m6.layout, { ...P, generate: [210, 0, 190, 50], picture: [70, 310, 140, 90] });
  const m7 = move(P, 'prompt', 0, 0, [35, 180], { prompt: [80, 10] }); assert.equal(m7.swap, null); assert.deepEqual(m7.layout, P);   // the library's place is too narrow for the prompt: no swap
  // keyboard steps
  assert.deepEqual(nudge(P, 'picture', -10, 0), { ...P, picture: P.prompt, prompt: P.picture });
  assert.deepEqual(nudge(P, 'picture', 0, 10), { ...P, picture: [210, 10, 190, 360] });
  assert.deepEqual(nudge(P, 'generate', 0, -10), { ...P, generate: [70, 30, 140, 50], prompt: [70, 80, 140, 280] });
  assert.deepEqual(nudge(P, 'library', -10, 0), P); assert.deepEqual(nudge(P, 'picture', 0, -10), P);
  assert.deepEqual(nudge(P, 'picture', 10, 0), { ...P, picture: P.settings, settings: P.picture });
  // edges
  const r1 = resize(P, 'library', 'r', 100); assert.deepEqual(r1, { ...P, library: [0, 0, 100, 360], modes: [100, 0, 110, 30], prompt: [100, 30, 110, 280], generate: [100, 310, 110, 50] });
  const r2 = resize(P, 'prompt', 'r', 250); assert.deepEqual(r2, resize(P, 'picture', 'l', 250));
  assert.deepEqual(r2, { ...P, modes: [70, 0, 180, 30], prompt: [70, 30, 180, 280], generate: [70, 310, 180, 50], picture: [250, 0, 150, 360] });
  assert.deepEqual(resize(P, 'settings', 'l', 300, { picture: [150, 10] }), { ...P, settings: [360, 0, 120, 360], picture: [210, 0, 150, 360] });
  assert.deepEqual(resize(P, 'settings', 'r', 600), P);
  const r8 = resize(P, 'library', 'r', 0, { library: [50, 10] }); assert.equal(r8.library[2], 50); assert.equal(r8.prompt[0], 50); assert.ok(clear(r8));
  assert.deepEqual(resize(P, 'picture', 'b', 500), { ...P, picture: [210, 0, 190, 500] });
  assert.deepEqual(resize(P, 'prompt', 'b', 400), { ...P, prompt: [70, 30, 140, 370], generate: [70, 400, 140, 50] });
  assert.deepEqual(resize(P, 'prompt', 't', 0), P);
  // a neighbor that is only nearly lined up never ends on top of a third block, and a block under its minimum width never jumps
  const G = { a: [100, 0, 100, 100], k: [60, 64, 40, 40], m: [100, 100, 60, 50] };
  assert.deepEqual(resize(G, 'a', 'l', 150), G); assert.deepEqual(resize(G, 'a', 'l', 80), { ...G, a: [80, 0, 120, 100], k: [60, 64, 20, 40] });
  const U = { a: [0, 0, 40, 100], c: [40, 50, 100, 100] }; assert.deepEqual(resize(U, 'a', 'r', 45, { a: [80, 10] }), U);
  assert.equal(snapTo(14, 10), 10); assert.equal(snapTo(15, 10), 20);
  // guide lines when snap is off
  const ot = [{ l: 100, t: 50, r: 300, b: 250, u: [20, 10, 40, 40] }];
  assert.deepEqual(guide({ l: 96, t: 400, r: 196, b: 500 }, ot), { x: { d: 4, at: 100, u: 20, edge: 'l' }, y: null });
  assert.equal(guide({ l: 91, t: 400, r: 180, b: 500 }, ot).x, null);
  const g2 = guide({ l: 152, t: 400, r: 252, b: 500 }, ot).x; assert.equal(g2.edge, 'c'); assert.equal(g2.u, 40);
  assert.deepEqual(guide({ l: 96, t: 400, r: 303, b: 500 }, ot, 'r').x, { d: -3, at: 300, u: 60, edge: 'r' });
  // the hidden library's columns close up
  assert.deepEqual(closed(P, ['library']), [[0, 70]]); assert.equal(colTemplate(closed(P, ['library'])), 'repeat(70, 0px) repeat(410, minmax(0, 1fr))');
  assert.deepEqual(closed({ library: [0, 0, 70, 100], prompt: [0, 100, 70, 100] }, ['library']), []); assert.equal(colTemplate([]), '');
  assert.ok(fits(P, 1880)); assert.ok(!fits(P, 1100)); assert.ok(!fits(P, 1100, ['library'])); assert.ok(fits(P, 1500, ['library']));
  // the store of 2.0.x
  assert.deepEqual(migrate({ nav: ['gallery'], cols: ['left', 'stage', 'right'], swap: false, secs: {}, w: {} }), { v: 1, snap: true, nav: ['gallery'], secs: {} });
  const mg = migrate({ cols: ['right', 'stage', 'left'], swap: true, w: { left: 300, frame: 500 } }, o);
  assert.deepEqual(Object.keys(mg.lays), ['txt2img', 'img2img']); assert.ok(clear(mg.lays.txt2img) && clear(mg.lays.img2img) && mg.lays.img2img.start); assert.equal(mg.lays.txt2img.settings[0], 0);
  assert.equal(migrate({ w: { frame: 500 } }).lays, undefined);
  assert.deepEqual(migrate({ v: 1, lays: { bogus: P, txt2img: 'x', inpaint: S, t2v: { ...P, start: [0, 0, 10, 10] } } }).lays, { inpaint: S, t2v: P }); assert.equal(migrate({ v: 1, lays: null }).lays, undefined);
  assert.deepEqual(migrate(null), { v: 1, snap: true, nav: [], secs: {} }); assert.deepEqual(migrate('x'), migrate(null));
  assert.deepEqual(migrate(mg), mg); assert.equal(migrate({ v: 1, snap: false }).snap, false);
  // final check: in the start modes the Picture block is one screen tall, never shorter than what it holds; every layout still fits
  for (const W of [1100, 1280, 1440, 1600, 1920, 2560]) for (const kind of ['plain', 'start']) { const L = template(kind, { W: W < 1380 ? W + 280 : W });
    assert.equal(L.picture[3], 360, kind + ' ' + W); assert.ok(fits(L, W, W < 1380 ? ['library'] : []), 'fits ' + kind + ' ' + W); }
  for (const H of [650, 794, 974]) assert.ok(template('start', { H }).picture[3] / 360 * H >= FL.MIN.picture[1], 'tall enough for its buttons at ' + H);
  // review fixes: a refused swap leaves the block where it was; a no-op is not a change; nothing lands below the last block
  const { same, NX, NY, MIN } = FL, minAt = (W, H = 800) => Object.fromEntries(Object.entries(MIN).map(([k, [w, h]]) => [k, [Math.ceil(Math.ceil(w / (W / NX)) / 10) * 10, Math.ceil(Math.ceil(h / (H / NY)) / 10) * 10]]));
  const P16 = template('plain', { W: 1600, H: 800 }); assert.deepEqual(nudge(P16, 'generate', -10, 0, minAt(1600)), P16, 'Generate cannot swap with the narrow library: it stays');
  const orders = [['left', 'stage', 'right'], ['right', 'stage', 'left'], ['stage', 'left', 'right'], ['left', 'right', 'stage'], ['stage', 'right', 'left'], ['right', 'left', 'stage']];
  for (const W of [1100, 1200, 1300, 1380, 1440, 1600, 1920, 2560]) for (const kind of ['plain', 'start']) for (const order of orders) for (const swap of [false, true]) {
    const L = template(kind, { W: W < 1380 ? W + 280 : W, H: 800, order, swap }), mn = minAt(W);
    for (const id in L) for (const [dx, dy] of [[-10, 0], [10, 0], [0, -10], [0, 10]]) {
      const N = nudge(L, id, dx, dy, mn), why = `${W} ${kind} ${order} ${swap} ${id} ${dx},${dy}`;
      assert.ok(clear(N), why);
      if (Object.keys(L).every(k => k === id || L[k].join() === N[k].join())) assert.ok(Math.abs(N[id][0] - L[id][0]) <= 10 && Math.abs(N[id][1] - L[id][1]) <= 10, 'one step at most unless it swapped: ' + why);
    }
  }
  assert.ok(same(resize(P, 'prompt', 'b', 310), P) && JSON.stringify(resize(P, 'prompt', 'b', 310)) !== JSON.stringify(P), 'same blocks in another key order: the same layout');
  assert.ok(!same(P, { ...P, picture: [210, 0, 190, 350] })); assert.ok(!same(P, { ...P, start: [0, 0, 10, 10] })); assert.ok(!same(P, null));
  assert.deepEqual(land(P, 'picture', 210, 99999), [210, 360, 190, 360]); assert.equal(sane({ prompt: [0, 1e9, 100, 100] }, 'plain').prompt[1], 20 * NY);
  // the 2.0.x columns, swap and resize strips are gone
  const page = fs.readFileSync('public/index.html', 'utf8'), css = fs.readFileSync('public/style.css', 'utf8');
  assert.ok(page.includes('id="arrangeSnap"') && !page.includes('arrangeSwap')); assert.ok(!/--cols-nolib|data-swap|\.rsz/.test(css));
  console.log('free layout ok');
}
// ---- Phase 3 of the 18 Dec batch: a character's whole set, Style DNA ----
{
  { // The whole set: pages for the manga, the seven cells, the prompt of one picture
    const { takePlan } = await import('./public/manga.js');
    const plan = (n, t) => takePlan(n, t).map(p => `${p.n} ${p.tpl}`);
    assert.deepEqual(plan(6, 'four'), ['4 four', '2 two']); assert.deepEqual(plan(1, 'splash'), ['1 splash']); assert.deepEqual(plan(0, 'four'), []);
    assert.deepEqual(plan(5, 'nope'), ['4 four', '1 splash'], 'an unknown template counts as Four');
    assert.deepEqual(plan(1, 'four'), ['1 splash'], 'one picture: One big panel'); assert.deepEqual(plan(8, 'four'), ['4 four', '4 four']);
    assert.deepEqual(plan(10, 'six'), ['6 six', '4 four']); assert.deepEqual(plan(4, 'three'), ['3 three', '1 splash']); assert.deepEqual(plan(9, 'koma'), ['8 koma', '1 splash']);
    assert.deepEqual(plan(15, 'koma'), ['8 koma', '7 koma'], 'no layout has 7 panels: the template stays');
    const { kitCells, withCard, qualityOf } = await import('./public/kit.js');
    const mika = { id: 'c1', name: 'Mika', trigger: 'mika', negative: '', types: { anima: { lora: 'Mika Test', weight: 0.8 } }, outfits: [], expressions: [] };
    const k = kitCells(mika, 'anima', 'tags');
    assert.equal(k.length, 7); assert.equal(new Set(k.map(x => x.key)).size, 7); assert.equal(k.filter(x => x.cut).length, 4);
    assert.deepEqual(k.map(x => x.shape), ['square', 'tall', 'square', 'square', 'square', 'square', 'portrait']);
    assert.deepEqual(k.filter(x => x.cut).map(x => x.cap), ['Sticker · Happy', 'Sticker · Sad', 'Sticker · Angry', 'Sticker · Surprised']);
    assert.ok(k.every(x => !('outfit' in x.pick)), 'no outfit on the card: none picked');
    const two = { ...mika, outfits: [{ name: 'School', text: 'school uniform', alt: {} }], expressions: [{ name: 'Wink', text: 'wink', alt: {} }, { name: 'Happy', text: 'grin', alt: {} }] };
    const st = kitCells(two, 'anima', 'tags').filter(x => x.cut);
    assert.deepEqual(st.map(x => x.pick.expression), [0, 1, undefined, undefined]); assert.deepEqual(st.map(x => x.cap.slice(10)), ['Wink', 'Happy', 'Sad', 'Angry'], 'Happy is the card’s own');
    assert.ok(kitCells(two, 'anima', 'tags').every(x => x.pick.outfit === 0), 'the first outfit in every picture');
    assert.ok(!/smile, happy/.test(st[1].words)); assert.ok(/sad, teary eyes/.test(st[2].words));
    assert.ok(/black and white manga panel/.test(kitCells(mika, 'flux', 'text').at(-1).words));
    const p = withCard(mika, 'anima', k[2].words, qualityOf('masterpiece, 1girl, cafe'), k[2].pick);
    assert.ok(p.startsWith('<lora:Mika Test:0.8>, mika, ')); assert.ok(p.endsWith(', masterpiece'));
    for (const w of ['mika', 'sticker', 'masterpiece', 'smile']) assert.equal(p.split(', ').filter(x => x === w).length, 1, w);
    assert.equal(withCard(two, 'anima', 'portrait', [], { outfit: 0, expression: 0 }), '<lora:Mika Test:0.8>, mika, school uniform, wink, portrait');
    assert.equal(withCard(mika, 'xl', 'portrait'), 'mika, portrait', 'no LoRA for that type: the words only');
    assert.deepEqual(qualityOf('masterpiece, 1girl, cafe'), ['masterpiece']); assert.deepEqual(qualityOf('<lora:Mika Test:0.8>, <lora:Mika Test 2:1>, 1girl, smile'), []);
  }
  { // Style DNA: which checkpoints and LoRAs made the most alike gallery pictures, and the style words of a picture
    const { styleDna, styleWords } = await import('./public/picmath.js');
    const mine = ['1girl', 'monochrome', 'smile', 'cafe'], row = (tags, model, loras = []) => ({ tags, model, loras });
    const rows = [row(['1girl', 'monochrome', 'smile'], 'A', ['Mika Test']), row(['1girl', 'monochrome', 'cafe'], 'A'), row(['1girl', 'smile', 'cafe', 'monochrome'], 'A', ['Mika Test', 'ink']),
      row(['car', 'road', 'city', 'night'], 'B', ['Speed'])];
    const d = styleDna(mine, rows);
    assert.equal(d.used, 3, 'the unrelated row is under min'); assert.deepEqual(d.checkpoints.map(x => [x.name, x.n]), [['A', 3]]); assert.equal(d.checkpoints[0].share, 1);
    assert.deepEqual(d.loras.map(x => [x.name, x.n]), [['Mika Test', 2], ['ink', 1]], 'a row with two LoRAs counts both');
    assert.ok(Math.abs(d.loras.reduce((t, x) => t + x.share, 0) - (1 + 1 + 0.75) / 2.5) < 1e-9);
    assert.equal(styleDna(mine, [row(['1girl', 'x', 'y', 'z', 'w', 'v', 'u', 't', 'q'], 'C')]).used, 0, 'a row under min is not counted');
    assert.deepEqual(styleDna(mine, []), { used: 0, checkpoints: [], loras: [] });
    assert.deepEqual(styleDna(mine, rows, { has: (k, n) => n !== 'A' && n !== 'ink' }), { used: 3, checkpoints: [], loras: [{ name: 'Mika Test', n: 2, share: 1.75 / 2.5 }] }, 'not installed: left out');
    assert.deepEqual(styleDna(mine, rows, { top: 1 }).checkpoints.map(x => x.n), [1]);
    assert.equal(styleDna(mine, [row(mine, 'A', ['Mika Test', 'mika test'])]).loras[0].n, 1, 'one LoRA twice in a picture counts once');
    assert.deepEqual(styleWords(['1girl', 'monochrome', 'smile', 'Back_Lighting', 'backlighting']), ['monochrome', 'backlighting']);
    assert.deepEqual(styleWords(['Film Grain', 'NIGHT', 'sunset', 'dark'], 2), ['film grain', 'night']); assert.deepEqual(styleWords([]), []);
    const { dnaCandidate } = await import('./public/pnginfo.js'), info = '1girl, smile\nSteps: 20, Seed: 7';
    assert.equal(dnaCandidate({ file: 'a.png', infotext: '1girl\nSteps: 20, Seed: 1' }, info), true);
    assert.equal(dnaCandidate({ file: 'a.png', infotext: info + '\n' }, info), false, 'the dropped picture itself');
    for (const k of ['source', 'draft', 'grid', 'sheet']) assert.equal(dnaCandidate({ file: 'a.png', [k]: k === 'draft' ? { steps: 8 } : 'x' }, info), false, k);
    assert.equal(dnaCandidate({ file: 'a.png', infotext: '' }, ''), true, 'a picture without settings matches nothing by text'); assert.equal(dnaCandidate({}, info), false);
  }
  console.log('batch 9 ok');
}
// Join clips (public/join.js, server.mjs joinArgs / probeClip): the chain Continue leaves, the filter graph, and real joins when ffmpeg is here
{
  const { chainOf, joinOrder, joinSum } = await import('./public/join.js'), { joinArgs, probeClip } = await import('./server.mjs');
  const v = (time, after, o) => ({ kind: 'video', time, w: 320, h: 240, fps: 16, frames: 33, ...(after && { after }), ...o });
  const a = v('1'), b = v('2', '1'), c = v('3', '2'), lone = v('4'), gone = v('5', 'deleted'), pic = { time: '6', after: '3' }, H = [pic, gone, lone, c, b, a];
  for (const h of [a, b, c]) assert.deepEqual(chainOf(H, h), [a, b, c]);
  assert.deepEqual(chainOf(H, lone), [lone]); assert.deepEqual(chainOf(H, gone), [gone]); // no link; a link to a clip that is gone
  const b2 = v('7', '1'); assert.deepEqual(chainOf([...H, b2], a), [a]); assert.deepEqual(chainOf([...H, b2], c), [a, b, c]); assert.deepEqual(chainOf([...H, b2], b2), [a, b2]); // two clips go on from the first
  const l1 = v('8', '9'), l2 = v('9', '8'); assert.equal(chainOf([l1, l2], l1).length, 2); // a loop in a damaged file ends
  assert.deepEqual(joinOrder([c, pic, a, b]), [a, b, c]);
  const near = (x, y, d = 1e-6) => assert.ok(Math.abs(x - y) < d, `${x} is not ${y}`);
  near(joinSum([a, b, c], false).secs, (33 + 32 + 32) / 16); near(joinSum([a, lone], true).secs, 66 / 16 - 0.3);
  { const s = joinSum([a, b], false); assert.deepEqual([s.linked, s.mixed, s.rates, s.short, s.fps], [true, false, false, false, 16]); }
  { const s = joinSum([b, a, v('8', '', { w: 100, fps: 90 }), v('9', '', { frames: 5 })], true); assert.deepEqual([s.linked, s.mixed, s.rates, s.short, s.fps], [false, true, true, true, 60]); }
  const cl = (secs, audio = false, cut = 0) => ({ file: 'c.mp4', secs, audio, cut }), at = o => { const x = joinArgs({ w: 320, h: 240, fps: 16, out: 'o.mp4', ...o }); return [x[x.indexOf('-filter_complex') + 1], x]; };
  { const [g, x] = at({ clips: [cl(2), cl(1, true)] }); assert.match(g, /anullsrc=r=48000:cl=stereo,atrim=duration=2\[a0\]/); assert.match(g, /\[1:a\]aresample/); assert.match(g, /\[v0\]\[a0\]\[v1\]\[a1\]concat=n=2:v=1:a=1\[v\]\[a\]/); assert.ok(x.includes('aac') && !x.includes('-an')); assert.equal(x.at(-1), 'o.mp4'); }
  { const [g, x] = at({ clips: [cl(2), cl(1, false, 1 / 16)] }); assert.ok(x.includes('-an') && !x.includes('[a]')); assert.match(g, /concat=n=2:v=1:a=0\[v\]$/); assert.ok(!g.includes('[0:v]trim') && g.includes('[1:v]trim=start_frame=1,setpts=PTS-STARTPTS,')); }
  { const [g] = at({ clips: [cl(2, true), cl(3), cl(1)], fade: true }), d = 5 / 16; // 0.3 s in whole frames
    assert.deepEqual([...g.matchAll(/xfade=transition=fade:duration=([\d.]+):offset=([\d.]+)/g)].map(m => [+m[1], +m[2]]), [[d, 2 - d], [d, 5 - 2 * d]]); assert.equal(g.match(/acrossfade=d=0\.3125/g).length, 2); assert.ok(!g.includes('concat')); }
  { const [g, x] = at({ clips: [cl(2, true), cl(1)], song: 's.mp3' }); assert.match(g, /\[2:a\]aresample.*apad,atrim=duration=3,afade=t=out:st=2:d=1\[a\]$/); assert.ok(!g.includes('[0:a]')); assert.equal(x.filter(y => y === '-i').length, 3); }
  const { spawnSync } = await import('node:child_process'), FF = process.env.FFMPEG || 'ffmpeg', run = args => spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, maxBuffer: 2 ** 28 });
  if (run(['-version']).error) console.log('(no ffmpeg here: the join check was skipped)');
  else { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-join-')), f = n => path.join(dir, n); try {
    const mk = (...args) => { const r = run(args); assert.equal(r.status, 0, String(r.stderr)); };
    mk('-f', 'lavfi', '-i', 'testsrc=s=320x240:r=16', '-frames:v', '17', '-pix_fmt', 'yuv420p', f('1.mp4'));
    mk('-f', 'lavfi', '-i', 'testsrc=s=480x480:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=2', '-frames:v', '45', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f('2.mp4'));
    mk('-f', 'lavfi', '-i', 'testsrc=s=320x240:r=16', '-frames:v', '16', '-pix_fmt', 'yuv420p', f('3.mp4'));
    const join = async (names, o, cut = []) => { const ps = await Promise.all(names.map(n => probeClip(f(n)))), fps = Math.max(...ps.map(p => p.fps));
      mk(...joinArgs({ clips: ps.map((p, i) => ({ file: f(names[i]), secs: p.frames / p.fps - (cut[i] ? 1 / p.fps : 0), audio: p.audio, cut: cut[i] ? 1 / p.fps : 0 })), w: ps[0].w, h: ps[0].h, fps, ...o, out: f('o.mp4') }).slice(4)); return probeClip(f('o.mp4')); }; // slice: joinArgs' own HEAD
    { const p = await join(['1.mp4', '2.mp4', '3.mp4'], {}); assert.deepEqual([p.w, p.h, p.fps, p.audio, p.frames], [320, 240, 30, true, 32 + 45 + 30]); near(p.secs, 17 / 16 + 1.5 + 1, 0.2); }
    { const p = await join(['1.mp4', '2.mp4', '3.mp4'], { fade: true }); assert.deepEqual([p.audio, p.frames], [true, 32 + 45 + 30 - 18]); }
    { const p = await join(['1.mp4', '3.mp4'], { song: f('2.mp4') }, [0, 1]); assert.deepEqual([p.fps, p.audio, p.frames], [16, true, 17 + 15]); near(p.secs, 2, 0.2); }
    { const p = await join(['1.mp4', '3.mp4'], {}, [0, 1]); assert.deepEqual([p.audio, p.frames], [false, 32]); }
    // three parts of one moving picture, each starting on the frame the part before ends on: joined, every frame is the next one, none twice, none lost
    const src = `color=white:s=160x32:r=16[w];color=black:s=8x32:r=16[k];[w][k]overlay=x='4*n':y=0:eval=frame`, px = file => { const r = run(['-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-']).stdout, n = 160 * 32; return Array.from({ length: r.length / n }, (_, i) => { const row = r.subarray(i * n + 160 * 16, i * n + 160 * 17); let s = 0, k = 0; row.forEach((y, x) => { if (y < 128) { s += x; k++; } }); return Math.round((s / k - 3.5) / 4); }); };
    [[0, 13], [12, 25], [24, 37], [0, 37]].forEach(([s, e], i) => mk('-f', 'lavfi', '-i', `${src},trim=start_frame=${s}:end_frame=${e},setpts=PTS-STARTPTS`, '-pix_fmt', 'yuv420p', f(`p${i}.mp4`)));
    await join(['p0.mp4', 'p1.mp4', 'p2.mp4'], {}, [0, 1, 1]);
    const all = px(f('p3.mp4')); assert.ok(all.length === 37 && all.every((x, i) => !i || x === all[i - 1] + 1)); assert.deepEqual(px(f('o.mp4')), all);
    await join(['p0.mp4', 'p1.mp4', 'p2.mp4'], {}); assert.equal(px(f('o.mp4')).length, 39); // without the skip the two frames are there twice
    assert.equal((await probeClip(f('none.mp4'))).frames, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); } }
  console.log('batch 12 ok');
}
// Story mode (public/story.js, ollama.mjs task 'story'): scenes by sentences or from the helper, the page template, the name
{
  const { splitStory, parseScenes, storyTpl, storyName, parseCast, castIn } = await import('./public/story.js');
  const cast = parseCast('best friend: blond hair, white armor\nmage: blue robe\nno colon here\n: no name');
  assert.deepEqual(cast.map(c => c.name), ['best friend', 'mage']);
  assert.deepEqual(castIn('His Best Friend charged', cast), ['blond hair, white armor']); assert.deepEqual(castIn('the magenta sky', cast), [], 'whole words only');
  const three = splitStory('She woke up. She ran to school! It rained…');
  assert.deepEqual(three.map(s => s.prompt), ['She woke up', 'She ran to school', 'It rained']); assert.equal(three[1].caption, 'She ran to school!');
  const long = Array.from({ length: 75 }, (_, i) => `Line ${i + 1} happens.`).join(' '), twelve = splitStory(long);
  assert.equal(twelve.length, 30); assert.equal(twelve.map(s => s.caption).join(' '), long, 'every sentence, in order');
  assert.ok(twelve.every(s => /^(Line \d+ happens\. ?){2,3}$/.test(s.caption + ' ')), 'joined evenly');
  assert.deepEqual(splitStory(''), []); assert.deepEqual(splitStory('  \n ... !'), []);
  assert.deepEqual(splitStory('First line\nSecond line.').map(s => s.prompt), ['First line', 'Second line'], 'a line break ends a scene');
  assert.equal(splitStory('x'.repeat(300) + '.')[0].caption.length, 200, 'no space: cut at 199 plus …');
  const cut = splitStory(('word '.repeat(60)).trim() + '.')[0].caption; assert.ok(cut.length <= 200 && cut.endsWith('word…'), cut.slice(-12));
  assert.deepEqual(splitStory('1. She wakes up.\n2. She runs.').map(s => s.prompt), ['She wakes up', 'She runs'], 'a list number is not a scene');
  assert.deepEqual(splitStory('1. She wakes up. 2. She runs.').map(s => s.caption), ['She wakes up.', 'She runs.']);
  assert.deepEqual(splitStory('Mr. Sato opened the door. Dr. Mika and Mrs. Tanaka waited, e.g. by the gate. It was late.').map(s => s.prompt),
    ['Mr. Sato opened the door', 'Dr. Mika and Mrs. Tanaka waited, e.g. by the gate', 'It was late'], 'abbreviations go on');
  assert.deepEqual(splitStory('She walked 3.5 km to school. It was 7.30 am.').map(s => s.prompt), ['She walked 3.5 km to school', 'It was 7.30 am'], 'decimals');
  assert.deepEqual(splitStory('ミカは寝坊した。学校へ走った！「待って？」友達が言った。').map(s => s.prompt), ['ミカは寝坊した', '学校へ走った', '「待って？」', '友達が言った']);
  assert.deepEqual(splitStory('She said "Wait!" and ran. Then?').map(s => s.prompt), ['She said "Wait!" and ran', 'Then']);
  assert.deepEqual(splitStory('"Wait!" she said. I stopped.').map(s => s.prompt), ['"Wait!" she said', 'I stopped']);
  assert.equal(splitStory('she woke up. she ran.').length, 2, 'small letters after a plain end still split');
  assert.deepEqual(splitStory('She ran. J. K. waited. !').map(s => s.caption), ['She ran.', 'J. K. waited. !'], 'single letters and a stray end join');
  const sc = parseScenes('1. She wakes up | waking up, bed\n- "She runs" | running, street\nnot a scene\nempty | \n | no caption');
  assert.deepEqual(sc, [{ caption: 'She wakes up', prompt: 'waking up, bed' }, { caption: 'She runs', prompt: 'running, street' }]);
  assert.equal(parseScenes(Array(40).fill('a | b').join('\n')).length, 30);
  { const { TEMPLATES, mirror, tplName, tplLike } = await import('./public/manga.js'); // Story mode: pages like the open manga's page
    for (const k of Object.keys(TEMPLATES)) { assert.equal(tplName(TEMPLATES[k].make()), k); assert.equal(tplName(mirror(TEMPLATES[k].make()), true), k, k + ' right to left'); }
    const moved = TEMPLATES.four.make(); moved.at = .4; assert.equal(tplName(moved), ''); assert.equal(tplLike(moved), 'four', 'a changed page: a layout with as many panels'); } assert.deepEqual(parseScenes(''), []);
  assert.equal(storyTpl(832, 1216), 'four'); assert.equal(storyTpl(1216, 832), 'three'); assert.equal(storyTpl(1024, 1024), 'six'); assert.equal(storyTpl(1024, 1000), 'six');
  assert.equal(storyName('Mika woke up late. She ran.'), 'Mika woke up late'); assert.equal(storyName('She woke. She ran to school.'), 'She woke');
  assert.equal(storyName('Mr. Sato went home early.'), 'Mr. Sato went home'); assert.equal(storyName('1. Mika woke up late.'), 'Mika woke up late'); assert.equal(storyName('ミカは寝坊した。走った。'), 'ミカは寝坊した');
  assert.ok(storyName('Supercalifragilisticexpialidocious '.repeat(5)).length <= 40); assert.equal(storyName(''), 'My story'); assert.equal(storyName('...'), 'My story');
  // the server side, with fetch stubbed: no stand-in on Ollama's port
  const { cleanStory } = await import('./ollama.mjs');
  assert.equal(cleanStory('<think>x</think>a | b\nc | d'), 'a | b\nc | d'); assert.equal(cleanStory('```\n a | <lora:x:1>b \n\n c | d\n```'), 'a | b\nc | d');
  assert.ok(cleanStory('x | y\n'.repeat(1000)).length <= 4000);
  assert.match(ollamaPrompt('story', 'tags', 'x').system, /\| sign/); assert.match(ollamaPrompt('story', 'sentences', 'x').system, /plain English sentence/); assert.equal(ollamaPrompt('story', 'tags', 'x').prompt, 'x');
  const realFetch = globalThis.fetch, asked = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b10-'));
  globalThis.fetch = async (u, o = {}) => { const p = String(u).replace('http://127.0.0.1:11434', ''); asked.push([p, o.body ? JSON.parse(o.body) : null]);
    const json = j => ({ ok: true, status: 200, json: async () => j });
    return p === '/api/tags' ? json({ models: [{ name: 'other:1b' }] }) : json({ response: '1. She wakes up | waking up, bed\n\n2. She runs | running, street\n' }); };
  try {
    const r = ollamaSetup({ settings: () => ({}), localAppData: tmp });
    const a = await r(new URL('http://x/studio/ollama/ask'), { method: 'POST' }, JSON.stringify({ task: 'story', style: 'tags', text: 'She woke up. She ran.' }));
    assert.equal(a.text, '1. She wakes up | waking up, bed\n2. She runs | running, street'); assert.equal(parseScenes(a.text).length, 2);
    const gen = asked.find(x => x[0] === '/api/generate')[1]; assert.equal(gen.options.num_predict, 900); assert.match(gen.system, /\| sign/);
    await r(new URL('http://x/studio/ollama/ask'), { method: 'POST' }, JSON.stringify({ task: 'idea', style: 'tags', text: 'x' }));
    assert.equal(asked.at(-1)[1].options.num_predict, 400, 'the other tasks keep 400');
  } finally { globalThis.fetch = realFetch; fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log('batch 10 ok');
}

{ // Send (send.js): the choices a picture gets, and what happens in which order
  const { sendRows, send } = await import('./public/send.js'), { missingOf } = await import('./public/missing.js'), { slimPage } = await import('./civitai.mjs');
  const N = { txt2img: 'Text → Image', img2img: 'Image → Image', inpaint: 'Inpaint', video: 'Video' }, gos = p => sendRows(p, N).map(([t, r]) => `${t}: ${r.map(x => x[0]).join(', ')}`);
  const only = 'Picture only: img2img pic, inpaint pic, video pic, pose pic, pnginfo pic';
  assert.deepEqual(gos({ still: true, words: 'tags' }), ['Tags: txt2img words', 'Picture and tags: img2img both, inpaint both, video both', only]);
  assert.deepEqual(gos({ still: false, words: 'tags' }), ['Tags: txt2img words']); // a video post
  assert.deepEqual(gos({ still: true, words: 'prompt', all: true }), ['Prompt: txt2img all, txt2img words', 'Picture and prompt: img2img both, inpaint both, video both', only]);
  assert.deepEqual(gos({ still: true, words: '', all: true }), ['Prompt: txt2img all', only]); assert.deepEqual(gos({ still: true, words: '' }), [only]);
  const realFetch = globalThis.fetch, log = [], waits = []; let start = null;
  const page = { MODES: N, $: () => ({ scrollIntoView() {} }), $$: () => [], show: v => log.push('show ' + v), setMode: m => log.push('mode ' + m), toast: t => log.push('say ' + t), landed: (at, t) => log.push('landed ' + t),
    window: { Video: { wantImage: () => log.push('video takes a picture') }, Poses: { openCopy: async b => log.push('pose ' + (await b)?.size) }, PngInfo: { read: async (b, i) => log.push(`png info ${(await b)?.size} ${i.from}`) }, // both get the picture while it is on its way
      Inpaint: { image: () => start, setImage: async b => { start = {}; log.push('picture ' + b.size); } } } };
  const pic = size => ({ url: 'p' + size, still: true, words: 'tags', info: { from: 'Danbooru' }, write: (what, alone) => { log.push(`write ${what}${alone ? ' alone' : ''}`); return ', 2 tags'; } }), said = () => log.splice(0).join(' | ');
  Object.assign(globalThis, page);
  globalThis.fetch = url => new Promise(ok => waits.push(() => ok(new Response(new Uint8Array(+url.slice(1)), { status: url === 'p404' ? 404 : 200, headers: { 'content-type': url === 'p7' ? 'text/html' : 'image/png' } }))));
  const run = async (p, go) => { const done = send(p, go); waits.splice(0).forEach(w => w()); await done; return said(); };
  try {
    assert.equal(await run(pic(5), 'img2img both'), 'show create | mode img2img | write both | picture 5 | landed Start image set: Image → Image, 2 tags'); // the mode first: each one keeps its own prompt
    assert.equal(await run(pic(5), 'txt2img words'), 'show create | mode txt2img | write words alone');
    assert.equal(await run(pic(5), 'video pic'), 'show create | mode video | video takes a picture | picture 5 | landed Start image set: Video');
    assert.equal(await run(pic(5), 'pnginfo pic'), 'show pnginfo | png info 5 Danbooru'); assert.equal(await run(pic(5), 'pose pic'), 'pose 5');
    assert.equal(await run({ ...pic(5), stop: 'Select some tags first' }, 'img2img both'), 'say Select some tags first'); assert.match(await run({ ...pic(5), stop: 'x' }, 'img2img pic'), /picture 5/);
    for (const bad of [404, 7]) assert.match(await run(pic(bad), 'inpaint pic'), /^show create \| mode inpaint \| say That picture could not be fetched[^|]*$/); // gone, or a web page instead of a picture
    assert.match(await run(pic(404), 'img2img both'), /write both \| say The tags went in, but the picture could not be fetched[^|]*$/); // the words are in the prompt: said
    { const slow = send(pic(5), 'img2img pic'); start = { dropped: true }; waits.splice(0).forEach(w => w()); await slow; assert.equal(said(), 'show create | mode img2img'); assert.ok(start.dropped); } // a start image put in while it was loading stays
    const a = send(pic(5), 'img2img pic'), b = send(pic(6), 'inpaint pic'), [slow, quick] = waits.splice(0); quick(); await b; slow(); await a;
    assert.equal(said(), 'show create | mode img2img | show create | mode inpaint | picture 6 | landed Start image set: Inpaint'); // the newest Send counts, also when an older picture arrives last
  } finally { globalThis.fetch = realFetch; for (const k of Object.keys(page)) delete globalThis[k]; }
  // PNG Info gets CivitAI's own list of what a picture used: every strength stays, and a LoRA without a fingerprint too
  const meta = { prompt: 'a girl', steps: 20, Model: 'illu', 'Model hash': 'd463b3a7de', resources: [{ name: 'Mika_v2', type: 'lora', weight: 0.8, hash: 'aa11bb22cc' }, { name: 'Plain', type: 'lora', weight: 0.4 }, { type: 'lora', hash: 'cc33' }],
    civitaiResources: [{ type: 'lora', weight: 0.6, modelVersionId: 222 }] }, text = metaToInfotext(meta), used = missingOf(text, infotextToForm(metaParts(meta)), [], [], meta);
  assert.deepEqual(used.filter(r => r.kind === 'lora').map(r => [r.name, r.weight, r.hash, r.versionId]).sort(), [['', undefined, 'cc33', 0], ['', 0.6, '', 222], ['Mika_v2', 0.8, 'aa11bb22cc', 0], ['Plain', 0.4, '', 0]]);
  for (const odd of [{ resources: 'x', civitaiResources: 3 }, { resources: [null, 5], hashes: 'x' }]) missingOf('', infotextToForm(''), [], [], odd);
  // the other places CivitAI keeps them in (ComfyUI pictures), with a folder, a file ending or the strength elsewhere; an empty file's fingerprint is none
  const comfy = { prompt: 'a, <lora:folder/Mika.safetensors:0.5>', steps: 9, Model: 'made.safetensors', VAE: 'mika_vae.safetensors', hashes: { model: 'abcdef0123', vae: '0123456789', 'LORA:Slide_v1': '72497bc941' }, resources: [{ name: 'folder/Mika.safetensors', type: 'lora', weight: 0.5 }, { name: 'made', type: 'model' }],
    additionalResources: [{ name: 'krea2\\Ink_K2.safetensors', type: 'lora', strength: 0.9 }], 'Lora_0 Model name': 'Slide_v1.safetensors', 'Lora_0 Strength model': '-1.3', 'Lora_0 Model hash': '72497bc941', 'Lora weights': { Bloom: '0.44' }, 'Model hash': 'abcdef0123' };
  const rows = picResources(comfy), said3 = rows.filter(r => r.kind === 'lora').map(r => [r.name, r.weight]).sort();
  assert.deepEqual(said3, [['Bloom', 0.44], ['Ink_K2', 0.9], ['Mika', 0.5], ['Slide_v1', -1.3]]); assert.equal(rows.filter(r => r.kind === 'ckpt').length, 1); assert.deepEqual(rows.filter(r => r.kind === 'other').map(r => [r.name, r.hash]), [['mika_vae', '0123456789']]);
  assert.deepEqual(picResources({ hashes: { vae: 'e3b0c44298' }, resources: [{ type: 'lora' }], additionalResources: 'x', 'Lora weights': 'y' }), []); assert.equal(picResources({ resources: [{ name: 'Detail / Glow', type: 'lora' }] })[0].name, 'Detail / Glow'); // a title, not a file
  // a tag with a folder or ending gets the name Forge knows (exact names and aliases stay); what is here under that name is not missing; a strength nobody says is told
  const mine = [{ name: 'other', alias: 'Mika' }, { name: 'Mika', alias: '' }, { name: 'long_name', alias: 'short' }], as = t => infotextToForm(t + '\nSteps: 9, Sampler: Euler, Seed: 1', { loras: mine }), guessed = [];
  assert.equal(as('a <lora:folder/Mika.safetensors:0.5> <lora:Mika:1> <lora:short:0.3> <lora:mika:0.2> <lora:gone/x:1>').form.prompt, 'a <lora:Mika:0.5> <lora:Mika:1> <lora:short:0.3> <lora:Mika:0.2> <lora:gone/x:1>');
  assert.deepEqual(missingOf('', infotextToForm(metaParts(comfy), { loras: mine }), [], ['Mika', 'slide_V1'], comfy).filter(r => r.kind === 'lora').map(r => r.name).sort(), ['Bloom', 'Ink_K2']);
  assert.equal(fixLoraNames('a <lora:krea2/Ink_K2.safetensors:0.9>', [{ name: 'Ink_K2', installedName: 'ink' }, { name: 'x', installedName: 'x', weight: 0.2 }, { name: 'y', installedName: 'y' }], guessed), 'a <lora:ink:0.9>, <lora:x:0.2>, <lora:y:1>'); assert.deepEqual(guessed, ['y']);
  // Forge off: nobody knows what is here, so nothing is called missing
  const off = infotextToForm('a <lora:folder/Mika.safetensors:1>\nSteps: 9, Sampler: Euler, Seed: 1, Model: made'), here = infotextToForm('a <lora:x:1>\nSteps: 9, Sampler: Euler, Seed: 1, Model: made', { loras: mine, models: [{ title: 'y', model_name: 'y' }] });
  assert.deepEqual([off.loras[0].installed, off.checkpoint.found, off.form.prompt], [null, null, 'a <lora:folder/Mika.safetensors:1>']); assert.deepEqual([here.loras[0].installed, here.checkpoint.found], [false, false]);
  // an installed checkpoint's type is what its file says, not a guess (but one Forge has)
  const typed = (arch, more) => infotextToForm('a\nSteps: 9, Sampler: Euler, Seed: 1, Model: made, Module 1: qwen_image_vae, Module 2: qwen_3_06b', { models: [{ title: 'made.safetensors', model_name: 'made', filename: 'f' }], typeOf: m => m.filename === 'f' ? arch : '?', ...more }).form.arch;
  assert.deepEqual([typed('anima'), typed(''), typed('anima', { archs: ['xl', 'qwen'] }), typed('anima', { opts: { forge_checkpoint_xl: 'made.safetensors' } })], ['anima', 'qwen', 'qwen', 'xl']);
  // two LoRAs whose names differ only in capitals: the one written exactly so, as Forge looks it up. Named with a folder in the hashes too: one chip
  for (const [tag, loras] of [['mika', [{ name: 'mika_v5', alias: 'Mika' }, { name: 'mika_v6', alias: 'mika' }]], ['mika', [{ name: 'Mika' }, { name: 'mika_v6', alias: 'mika' }]], ['Mika', [{ name: 'mika' }, { name: 'Mika' }]]])
    assert.equal(infotextToForm(`a <lora:${tag}:1>\nSteps: 9, Sampler: Euler, Seed: 1`, { loras }).form.prompt, `a <lora:${tag}:1>`);
  assert.deepEqual(infotextToForm('a <lora:sub/Mika:1>\nSteps: 9, Sampler: Euler, Seed: 1, Lora hashes: "sub/Mika: 7c6bad76eb54"', { loras: mine }).loras, [{ name: 'Mika', weight: 1, installed: true }]);
  // a LoRA only the hires pass used stays in the hires prompt
  assert.equal(fixLoraNames('a <lora:Mika:1>', [{ name: 'glow', installedName: 'Glow' }, { name: 'x', installedName: 'x', weight: 0.2 }], guessed, 'b <lora:sub/glow:0.6>'), 'a <lora:Mika:1>, <lora:x:0.2>'); assert.deepEqual(guessed, ['y']);
  // the model type by its own name, then its text encoder: Wan's VAE goes with Krea and Qwen too
  assert.equal(guessArch('qwen_image_2512', ['qwen_2.5_vl_7b', 'wan_2.1_vae']), 'qwen'); assert.equal(guessArch('mystery', ['umt5_xxl', 'some_vae']), 'wan'); assert.equal(guessArch('mystery', ['wan_2.1_vae', 'qwen_image_vae']), ''); assert.equal(guessArch('madeAnimeXL_v1', ['sdxl_vae']), 'xl', 'the other VAEs tell'); assert.equal(guessArch('mix', ['krea2RealVae_v10', 'qwen3VLInstruct4b']), 'krea'); assert.equal(guessArch(undefined), '');
  const krea = 'a\nSteps: 8, Sampler: Euler, CFG scale: 1, Seed: 1, Model: made_up_mix, Module 1: wan_2.1_vae, Module 2: qwen3vl_4b_fp8_scaled'; assert.equal(infotextToForm(krea).wan, false); assert.equal(infotextToForm(krea, { models: [{ title: 'x', model_name: 'x' }] }).wan, false);
  // a video model's settings, told by its text encoder when Forge is off or its checkpoint has an odd name; a picture's never are
  const wan = (t, ctx) => infotextToForm(t, ctx).wan, clip = 'a girl walks\nSteps: 8, Sampler: Euler, CFG scale: 1, Seed: 1, Size: 640x480, Model: smoothMixWan22_i2vHigh, Module 1: umt5_xxl_fp8_e4m3fn_scaled, Module 2: vae_21';
  const pic1 = 'a girl\nSteps: 28, Sampler: Euler a, CFG scale: 5, Seed: 1, Size: 832x1216, Model: illu';
  assert.equal(wan(clip), true); assert.equal(wan(clip, { models: [{ title: 'smoothMixWan22_i2vHigh.safetensors', model_name: 'smoothMixWan22_i2vHigh' }], modules: [] }), true);
  assert.equal(wan(pic1), false); assert.equal(wan(pic1, { models: [{ title: 'illu.safetensors', model_name: 'illu' }] }), false); assert.equal(wan('only a prompt'), undefined);
  // one picture asked for by its number: CivitAI wraps its settings once more than in the feed
  const one = m => slimPage({ items: [{ id: 5, url: 'https://image.civitai.com/a.jpeg', type: 'image', nsfwLevel: 1, meta: m }] }).items[0]?.meta;
  assert.deepEqual(one({ id: 5, meta: { prompt: 'a', steps: 20, comfy: '{}' } }), { prompt: 'a', steps: 20 }); assert.deepEqual(one({ prompt: 'a', steps: 20 }), { prompt: 'a', steps: 20 });
  console.log('send ok');
}
// batch 11: model sizes and last used (models.mjs), Get what's missing in PNG Info (missing.js, civitai.mjs pickFile)
{
  const { scan, usedKeys, seedUse, noteUse } = await import('./models.mjs');
  const { jsonAfter, infoMeta, missingOf } = await import('./public/missing.js');
  const { pickFile, folderOf, setup } = await import('./civitai.mjs');
  { // what server.mjs hands over: a note inside that line once cut off all that came after it, and the quiet defaults hid it
    const src = fs.readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), at = src.indexOf('= civitaiSetup({'), call = src.slice(at, src.indexOf('});', at)).replace(/\/\/.*$/gm, '');
    assert.deepEqual(['getKey', 'listModels', 'canAuto', 'incognito', 'cacheFile', 'mayWrite', 'blocked'].filter(k => !new RegExp(`\\b${k}:`).test(call)), [], 'server.mjs gives civitai.mjs all it needs');
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'b11-'));
  try {
    for (const [rel, n] of [['Stable-diffusion/anima.safetensors', 30], ['Stable-diffusion/sub/illu.safetensors', 40], ['Lora/sub/Mika Test.safetensors', 50], ['VAE/ae.safetensors', 60], ['text_encoder/qwen.safetensors', 70]]) {
      const f = path.join(tmp, 'models', ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.alloc(n));
    }
    const cats = scan(path.join(tmp, 'models'), path.join(tmp, 'cache.json'));
    assert.deepEqual(Object.values(cats).map(c => c.size).sort(), [30, 40, 50, 60, 70], 'every file has its size');
    const used = o => usedKeys(cats, o).sort();
    assert.deepEqual(used({ models: ['sub\\illu.safetensors [0123abcd]', 'Use same checkpoint', '', undefined], prompts: ['1girl, <lora:mika test:0.8>'], modules: ['C:\\x\\VAE\\ae.safetensors', 'qwen', 'Use same choices'] }),
      ['lora/sub/mika test.safetensors', 'stable-diffusion/sub/illu.safetensors', 'text_encoder/qwen.safetensors', 'vae/ae.safetensors']);
    assert.deepEqual(used({ models: ['illu.safetensors'] }), ['stable-diffusion/sub/illu.safetensors'], 'without its sub-folder');
    assert.deepEqual(used({ models: ['illu', 'lu', 'anima v2'] }), ['stable-diffusion/sub/illu.safetensors'], 'an imported picture names it without its ending');
    assert.deepEqual(used({ models: ['gone.safetensors'], prompts: ['<lora:gone:1>'], modules: ['gone'] }), []);

    const at = d => new Date(Date.UTC(2026, 0, d)).toISOString(), t = d => Date.UTC(2026, 0, d);
    const rec = seedUse([{ time: at(5), model: 'anima.safetensors', prompt: '' }, { time: at(3), model: 'anima.safetensors', prompt: '<lora:Mika Test:1>', infotext: 'a\nSteps: 2, Module 1: qwen, Module 2: ae, Version: x' }], cats, t(20));
    assert.equal(rec.since, t(3), 'since the oldest picture');
    assert.deepEqual(rec.used, { 'stable-diffusion/anima.safetensors': t(5), 'lora/sub/mika test.safetensors': t(3), 'vae/ae.safetensors': t(3), 'text_encoder/qwen.safetensors': t(3) });
    assert.deepEqual(seedUse([], cats, 99), { since: 99, used: {} });

    const use = { since: 0, used: { a: 1000 } };
    assert.equal(noteUse(use, ['a'], 1000 + 1000), false, 'within the hour: no write'); assert.equal(use.used.a, 1000);
    assert.equal(noteUse(use, ['a', 'b'], 1000 + 36e5), true); assert.deepEqual(use.used, { a: 1000 + 36e5, b: 1000 + 36e5 });
    const big = { since: 0, used: Object.fromEntries(Array.from({ length: 3000 }, (_, i) => ['k' + i, i + 1])) };
    noteUse(big, ['new'], 1e9); assert.equal(Object.keys(big.used).length, 2500); assert.ok(big.used.new && big.used.k2999 && !big.used.k0, 'the longest unused go');

    assert.deepEqual(jsonAfter('x, Hashes: {"a": "]}", "b": [1, {"c": 2}]}, Version: 1', 'Hashes:'), { a: ']}', b: [1, { c: 2 }] });
    assert.equal(jsonAfter('Hashes: {"a": 1', 'Hashes:'), null); assert.equal(jsonAfter('Hashes: {nope}', 'Hashes:'), null); assert.equal(jsonAfter('no label', 'Hashes:'), null);

    const forge = '1girl, <lora:Mika:0.8>\nNegative prompt: bad\nSteps: 20, Sampler: Euler a, CFG scale: 7, Model: nothing, Model hash: 0000000000, Lora hashes: "Mika: 7c6bad76eb54", Module 1: ae, Module 2: t5';
    assert.deepEqual(infoMeta(forge).hashes, { 'lora:Mika': '7c6bad76eb54' }); assert.equal(infoMeta(forge)['Model hash'], '0000000000');
    const civ = 'a girl\nSteps: 20, Sampler: Euler, CFG scale: 7, Civitai resources: [{"type":"checkpoint","modelVersionId":123},{"type":"lora","weight":0.8,"modelVersionId":456}], Civitai metadata: {}';
    assert.deepEqual(infoMeta(civ).civitaiResources.map(r => r.modelVersionId), [123, 456]);
    const a1111 = 'a <lora:Mika:1>\nSteps: 20, Sampler: Euler, CFG scale: 7, Model: m, Hashes: {"model": "abcdef0123", "lora:Mika": "def012345678", "vae": "0123456789"}';
    assert.ok(picResources(infoMeta(a1111)).some(r => r.kind === 'other' && r.hash === '0123456789'), 'the VAE too'); assert.equal(infoMeta(a1111).hashes['lora:Mika'], 'def012345678');

    const read = (text, loras = []) => infotextToForm(text, { models: [{ title: 'anima.safetensors [1111111111]', model_name: 'anima', hash: '1111111111' }], loras });
    const short = list => list.map(r => [r.kind, r.name, r.versionId, r.hash]);
    assert.deepEqual(short(missingOf(forge, read(forge), ['ae.safetensors'])).sort(), [['ckpt', 'nothing', 0, '0000000000'], ['lora', 'Mika', 0, '7c6bad76eb54'], ['other', 't5', 0, '']]);
    assert.equal(missingOf(forge, read(forge), ['ae.safetensors']).find(r => r.name === 't5').mod, true);
    const have = 'x, <lora:Mika:1>\nSteps: 2, Sampler: Euler, CFG scale: 7, Model: anima, Model hash: 1111111111, Lora hashes: "Mika: 7c6bad76eb54", Module 1: ae';
    assert.deepEqual(missingOf(have, read(have, [{ name: 'Mika' }]), ['ae.safetensors'], ['Mika']), [], 'what is installed is not missing');
    assert.deepEqual(short(missingOf(civ, read(civ), [])), [['ckpt', '', 123, ''], ['lora', '', 456, '']]);
    const tagged = 'x, <lora:Nohash:0.5>\nSteps: 2, Sampler: Euler, CFG scale: 7, Model: elsewhere';
    assert.deepEqual(short(missingOf(tagged, read(tagged), [])).sort(), [['ckpt', 'elsewhere', 0, ''], ['lora', 'Nohash', 0, '']], 'no fingerprint: still listed, to be searched for');

    for (const [name, type, model, sizeKB, want] of [['qwen_image_vae.safetensors', 'Model', 'Checkpoint', 247000, 'VAE'], ['mixBakedVAE.safetensors', 'Model', 'Checkpoint', 2.08e6, 'Stable-diffusion'], ['mix.safetensors', 'Model', 'Checkpoint', 9e5, 'Stable-diffusion'], ['x.safetensors', 'VAE', 'Checkpoint', 3e5, 'VAE'],
      ['vaeStyle.safetensors', 'Model', 'LORA', 2e5, 'Lora'], ['x.zip', 'Model', 'Workflows', 1, undefined]]) assert.equal(folderOf({ name, type, sizeKB }, model), want, name);
    const files = [{ id: 1, hashes: { AutoV3: 'AAAAAAAAAAAA' } }, { id: 2, primary: true, hashes: { SHA256: 'BBBBBBBBBBBB99' } }, { id: 3, hashes: { AutoV3: '7C6BAD76EB54' } }];
    assert.equal(pickFile(files, '7c6bad76eb54').id, 3, 'AutoV3'); assert.equal(pickFile(files, 'bbbbbbbbbbbb').id, 2, 'start of SHA256');
    assert.equal(pickFile(files, 'ffffffff').id, 2, 'else the main file'); assert.equal(pickFile([{ id: 9 }]).id, 9);

    // the resources route names the file and its Forge folder, which is what Download sends on (CivitAI is stood in for)
    const https = (await import('node:https')).default, real = https.get, { Readable } = await import('node:stream');
    https.get = (u, o, cb) => {
      const res = Object.assign(Readable.from([Buffer.from(JSON.stringify({ items: [{ id: 1, name: 'Made', type: 'Checkpoint', modelVersions: [{ id: 2, name: 'v1', files: [['made.safetensors', 6.6e6], ['qwen_image_vae.safetensors', 247000]].map(([name, sizeKB], i) => ({ id: i + 3, name, sizeKB, type: 'Model' })) }] }], id: 62833, modelId: 58390, name: 'v1', model: { name: 'Detail', type: 'LORA' },
        files: [{ id: 44319, name: 'add_detail.safetensors', sizeKB: 36000, type: 'Model', primary: true, hashes: { AutoV3: '7C6BAD76EB54' } }] }))]), { statusCode: 200, headers: {} });
      queueMicrotask(() => cb(res)); return { on() {}, setTimeout() {} };
    };
    try {
      const route = setup({ forgeDir: () => tmp, forge: async () => [], getKey: () => '', cacheFile: path.join(tmp, 'civ.json') });
      const [r] = (await route(new URL('http://x/studio/civitai/resources'), { method: 'POST' }, JSON.stringify({ items: [{ hash: '7c6bad76eb54' }] }))).items;
      assert.deepEqual([r.file, r.folder, r.versionId], [{ id: 44319, name: 'add_detail.safetensors', sizeKB: 36000 }, 'Lora', 62833]);
      const [m] = (await route(new URL('http://x/studio/civitai/models?q=made'), { method: 'GET' })).items; assert.deepEqual([m.folder, m.versions[0].files.map(f => f.folder)], ['Stable-diffusion', ['Stable-diffusion', 'VAE']], 'a model page names the folder of each file');
    } finally { https.get = real; }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log('batch 11 ok');
}

{ // Say what to change (public/edit.js) and LoRA from one picture (public/onepic.js): what they work out without a page
  assert.deepEqual(editLoras([{ name: 'AnimeEditV2', t: 'anima' }, { name: 'anima_edit_v3', t: 'anima' }, { name: 'Anima Edition', t: 'anima' }, { name: 'My edits', t: 'anima' }, { name: 'QwenEdit', t: 'qwen' }], l => l.t).map(l => l.name), ['AnimeEditV2', 'anima_edit_v3'], 'made for Anima, "edit" and not "edition"');
  for (const [w, h] of [[832, 1216], [1280, 1856], [3000, 1000], [512, 512], [100, 4000]]) {
    const [x, y] = editSize(w, h); assert.ok(x % 16 === 0 && y % 16 === 0 && x >= 256 && y >= 256, 'steps of 16'); if (Math.max(w, h) / Math.min(w, h) < 4) { assert.ok(x * y <= 1.12e6); assert.ok(Math.abs(x / y - w / h) < 0.05 * w / h, 'the same shape'); }
  }
  const vae = { filename: 'C:\\F\\models\\VAE\\a.safetensors', model_name: 'a' }, te = { filename: 'C:\\F\\models\\text_encoder\\t.safetensors', model_name: 't' }, no = { filename: 'C:\\F\\models\\text_encoder\\clip.safetensors', model_name: 'clip' };
  assert.deepEqual(fitParts([vae, no, te], m => m !== no), ['t', 'a']); assert.deepEqual(fitParts([vae, no], m => m !== no), [], 'one without the other is no use');

  // a made-up picture (stripes, so there are lines), and what the model could send back
  const w = 320, h = 320, pic = (fn = () => null) => { const d = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, c = fn(x, y) || [(x >> 5) % 2 ? 180 : 90, (y >> 4) % 2 ? 160 : 100, 120]; d.set([...c, 255], i); } return d; };
  const base = pic(), at = (m, x, y) => m.mask[(y >> 3) * m.cols + (x >> 3)] > 0, patch = pic((x, y) => x >= 96 && x < 160 && y >= 160 && y < 224 ? [250, 20, 40] : null);
  assert.equal(changedCells(base, base, w, h).share, 0, 'the same picture: nothing changed');
  { // a see-through picture: what the finished picture looks like after a change. was: the picture, ans: the model's answer (it was shown the picture on G)
    const G = [165, 205, 165], S = 40, none = [0, 0, 0, 0], see = (fn, s = S) => Uint8ClampedArray.from({ length: s * s * 4 }, (_, i) => fn((i >> 2) % s, Math.floor((i >> 2) / s))[i % 4]), mix = (c, a, g = G) => [0, 1, 2].map(k => c[k] * a + g[k] * (1 - a)).concat(255);
    const shown = (p, s = S, g = G) => see((x, y) => { const i = (y * s + x) * 4; return mix(p.slice(i, i + 3), p[i + 3] / 255, g); }, s); // the picture as the model sees it
    const done = (was, ans, s = S, g = G) => { // the three layers put on, as the canvas does it
      const { colors, cut, add } = layers(was, ans, s, s, g);
      return (x, y) => { const n = y * s + x, i = n * 4, m = ans[i + 3] / 255, k = (add?.[n] || 0) / 255, a = was[i + 3] / 255 * (1 - (cut?.[n] || 0) / 255), all = k + a * (1 - k); return [0, 1, 2].map(c => all && (colors[i + c] * k + (colors[i + c] * m + was[i + c] * (1 - m)) * a * (1 - k)) / all).concat(all * 255).map(Math.round); };
    };
    const near = (got, want, why, by = 6) => assert.ok(got.every((v, k) => Math.abs(v - want[k]) <= by), `${why}: ${got} for ${want}`), body = (x, y) => x > 9 && x < 30, skin = [90, 60, 50];
    // cat ears: they stay, the plain color goes
    const was = see((x, y) => [...skin, !body(x, y) || y < 14 ? 0 : y < 20 ? (y - 13) * 36 : 255]), ear = (x, y) => x > 13 && x < 20 && y > 4 && y < 21, fur = [30, 30, 40]; // its upper edge is soft over 6 pixels
    const cat = done(was, see((x, y) => ear(x, y) ? [...fur, 255] : x === 20 && y > 4 && y < 13 ? mix(fur, 0.5) : x === 3 && y === 6 ? [187, 205, 165, 255] : body(x, y) ? shown(was).slice((y * S + x) * 4, (y * S + x) * 4 + 4) : [165, 205, 168, 255]));
    near(cat(20, 10), [...fur, 128], 'the soft edge of the ear: its color, half see-through'); near(cat(16, 10), [...fur, 255], 'the ear'); for (const [x, y] of [[3, 6], [3, 3]]) assert.equal(cat(x, y)[3], 0, 'the plain color, also where it is uneven');
    for (let y = 14; y < 20; y++) near(cat(16, y), [...fur, 255], 'no seam under the ear'); near(cat(25, 16), [...skin, 108], 'the soft edge elsewhere'); near(cat(16, 25), [...skin, 255], 'the rest');
    { const like = done(was, see((x, y) => ear(x, y) ? [...skin, 255] : shown(was).slice((y * S + x) * 4, (y * S + x) * 4 + 4))); for (let y = 14; y < 20; y++) near(like(16, y), [...skin, 255], 'nor under one in the color that was there', 12); }
    // glass and smoke: something in front hides it, the rest stays as see-through as it was
    const smoke = see(() => [120, 120, 120, 100]), front = done(smoke, see((x, y) => x > 10 && x < 30 && y > 10 && y < 30 ? [...fur, 255] : shown(smoke).slice(0, 4))); near(front(20, 20), [...fur, 255], 'in front of smoke'); near(front(5, 5), [120, 120, 120, 100], 'the smoke');
    const lens = see(() => [200, 200, 210, 128]); near(done(lens, see(() => mix([200, 30, 30], 0.5)))(9, 9), [200, 30, 30, 128], 'a lens turned red');
    // another hair color: the soft edge keeps its transparency and shows nothing of the old color or the plain one
    const eye = c => [...c.slice(0, 3).map(v => v * c[3] / 255), c[3]]; // what a color that see-through adds to what is behind it
    const soft = [255, 255, 216, 131, 60, 20, 0, 0], edge = c => see((x, y) => y < 4 || y > 35 ? none : [...c, soft[Math.min(7, Math.max(0, x - 20))]]);
    for (const g of [G, [165, 190, 225], [200, 200, 200]]) for (const [a, b] of [[[230, 200, 150], [25, 25, 30]], [[25, 25, 30], [180, 30, 40]], [[204, 202, 206], [60, 90, 200]]]) {
      const hair = done(edge(a), shown(edge(b), S, g), S, g); for (let x = 19; x < 27; x++) near(eye(hair(x, 20)), eye([...b, soft[Math.max(0, x - 20)]]), `hair ${a} → ${b} on ${g} at ${x}`, 13);
    }
    // a hat comes off: what was behind it is see-through too, and so is a gap further in that shows the plain color. A button in a color like it stays, and so does a patch that was in that color before
    const like = [168, 204, 170, 255], hat = (x, y) => y > 4 && y < 16 && x > 12 && x < 27, patch = (x, y) => y > 33 && y < 38 && x > 12 && x < 20, head = see((x, y) => hat(x, y) ? [40, 40, 90, 255] : patch(x, y) ? like : body(x, y) && y > 15 ? [...skin, 255] : none);
    const off = done(head, see((x, y) => patch(x, y) ? like : body(x, y) && y > 15 ? (y > 26 && y < 32 && x > 12 && x < 17 ? [173, 213, 171, 255] : y > 26 && y < 32 && x > 20 && x < 26 ? [190, 212, 185, 255] : [...skin, 255]) : [165, 206, 165, 255]));
    for (const [x, y] of [[20, 5], [20, 10], [13, 14], [3, 3]]) assert.equal(off(x, y)[3], 0, `the hat at ${x}, ${y}`); assert.equal(off(14, 29)[3], 0, 'the gap'); assert.equal(off(23, 29)[3], 255, 'the button'); assert.equal(off(16, 36)[3], 255, 'the patch'); near(off(20, 18), [...skin, 255], 'the head');
    const S2 = 80, arm = (x, y) => x > 9 && x < 40 && y > 9 && y < 60, bare = done(see((x, y) => !arm(x, y) ? none : x === 20 && y > 50 ? [165, 203, 167, 255] : [250, 240, 235, 255], S2), see(() => [...G, 255], S2), S2); assert.ok(bare(20, 55)[3] === 0 && bare(30, 55)[3] === 0, 'a line in that color goes along with the arm');
    // its own soft edge goes along, a wide glow does not, and what is left gets a clean edge
    const cap = see((x, y) => y > 25 ? [...skin, 255] : y > 9 ? [40, 40, 90, x > 9 && x < 30 ? 255 : x === 9 || x === 30 ? 120 : x === 8 || x === 31 ? 40 : 0] : none), bald = done(cap, see((x, y) => y > 26 ? [...skin, 255] : y === 26 ? mix(skin, 0.45) : [...G, 255]));
    for (const x of [8, 9, 15, 31]) assert.equal(bald(x, 15)[3], 0, `the edge of the cap at ${x}`); near(bald(15, 26), [...skin, 128], 'the new edge, soft and without the plain color', 14); near(bald(15, 30), [...skin, 255], 'the head');
    const glow = see((x, y) => [255, 255, 255, Math.max(0, 120 - x * 4)]), lit = shown(glow);
    for (const [off, rough] of [[0, 0], [-14, 0], [14, 0], [-24, 3]]) { // drawn exactly as it was, a little darker, a little lighter, darker and a bit rough
      const ball = done(glow, see((x, y) => x > 12 && x < 24 && y > 12 && y < 24 ? [160, 30, 30, 255] : [...lit.slice((y * S + x) * 4, (y * S + x) * 4 + 3)].map(v => v + (x < 30 ? off + (x * 5 + y * 3) % 7 / 3 * rough - rough : 0)).concat(255))); near(ball(18, 18), [160, 30, 30, 255], 'the ball');
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (x < 10 || x > 26 || y < 10 || y > 26) assert.equal(ball(x, y)[3], Math.max(0, 120 - x * 4), `the glow beside it at ${x}, ${y}, ${off} lighter`);
    }
    // light clothes with a bluish shadow at the outline, on blue: no holes
    { const B = [165, 190, 225], white = done(see(x => x < 20 ? none : [120, 120, 130, 255]), see(x => x < 20 ? [...B, 255] : [...[26, 19, 8].map((v, k) => B[k] + v * (1 + Math.min(7, x - 20) / 15)), 255]), S, B); for (let x = 20; x < 28; x++) assert.ok(white(x, 20)[3] > 180, `the shadow on white at ${x}: ${white(x, 20)}`); }
    // only where the mask of the change is (the answer's own alpha), and as much as that where it fades out: a bar comes, and one goes
    const bar = (x, y) => y > 1 && y < 5, red = [160, 30, 30], fade = x => x < 15 ? 255 : x < 18 ? 200 : 0, bare2 = see((x, y) => y > 20 ? [...skin, 255] : none), full = see((x, y) => y > 20 ? [...skin, 255] : bar(x, y) ? [...red, 255] : none), on = see((x, y) => [...(y > 20 ? skin : bar(x, y) ? red : G), fade(x)]), gone = see((x, y) => [...(y > 20 ? skin : G), fade(x)]);
    assert.deepEqual([5, 16, 25].map(x => done(bare2, on)(x, 3)[3]), [255, 200, 0], 'a bar'); assert.deepEqual([5, 16, 25].map(x => done(full, gone)(x, 3)[3]), [0, 55, 255], 'no bar');
    { const { colors } = layers(bare2, on, S, S, G); for (const y of [5, 6, 7]) near([...colors.slice((y * S + 5) * 4, (y * S + 5) * 4 + 3)], red, `its color goes on beyond its edge at ${y}: enlarged, that edge mixes with it`, 32); }
    // a white collar with a dark line two pixels in is no mix of the two
    const tie = see((x, y) => x < 10 ? none : x < 20 ? [40, 40, 90, 255] : x < 22 ? [250, 250, 250, 255] : [20, 20, 20, 255]), open = done(tie, see((x, y) => x < 20 ? [...G, 255] : x < 22 ? [250, 250, 250, 255] : [20, 20, 20, 255])); assert.equal(open(15, 20)[3], 0); near(open(20, 20), [250, 250, 250, 255], 'the collar');
    { const r = layers(was, shown(was), S, S, G); assert.deepEqual([r.cut, r.add], [null, null], 'nothing changed'); }
    // the plain color as the model gave it back: a little off; a background is there now; nothing was fully see-through
    const half = see((x, y) => x < 20 ? none : [...skin, 255]), back = (fn, words) => plainOf(half, see((x, y) => x < 20 ? fn(x, y) : [...skin, 255]), G, words);
    assert.deepEqual([back(() => [158, 211, 160, 255]), back((x, y) => [x * 9, y * 6, 99, 255]), plainOf(smoke, shown(smoke), G)], [[158, 211, 160], null, G]);
    const wings = (x, y) => y < 35 ? [240, 235 - x, 250 - y, 255] : [158, 211, 160, 255], forest = (x, y) => [140 + x * 3, 190 + y, 150 + x, 255], round = see((x, y) => x + y < 2 ? none : [...skin, 255]);
    assert.deepEqual([back(wings), back(forest), back((x, y) => x < 2 && y < 20 ? [165, 205, 165, 255] : [x * 9, y * 6, 99, 255]), plainOf(round, see(() => [255, 255, 255, 255]), G)], [[158, 211, 160], null, null, G], 'wings over most of it are no background, a forest in that color or with a patch of it is one, and rounded corners say nothing');
    const wall = (x, y) => y < 12 ? [178, 214, 180, 255] : [x * 9, y * 6, 99, 255]; assert.deepEqual(['Put her in a classroom', 'Put her in front of a white wall', 'Give her a mushroom hat', 'a sky blue dress', 'Put a cat in front of her'].map(t => back(wall, t)), [null, null, ...Array(3).fill([178, 214, 180])], 'a wall in that color is a background when one was asked for');
    const eyes = n => Uint8ClampedArray.from({ length: 4000 }, (_, i) => (i < n * 4 ? [170, 200, 160, 255] : [90, 60, 50, 255])[i % 4]); assert.deepEqual([groundOf(eyes(5)), groundOf(eyes(30))], [G, [165, 190, 225]], 'a little of that color in the picture is fine');
    const one = (...c) => Uint8ClampedArray.from({ length: 400 }, (_, i) => c[i % 4]); assert.deepEqual([[one(90, 60, 50, 255)], [one(170, 200, 160, 255)], [one(170, 200, 160, 0)], [one(90, 60, 50, 255), 'Change her dress to mint green'], [one(90, 60, 50, 255), 'a white dress and green eyes'], [one(140, 180, 240, 255), 'a green hat']].map(v => groundOf(...v)),
      [G, [165, 190, 225], G, [165, 190, 225], G, [200, 200, 200]], 'the plain color is neither in the picture nor in the words (shadows on white are bluish, so green is the best for a white dress even with green eyes)');
  }
  assert.deepEqual([editNotes({ cutout: 'Auto', edited: ['a'] }, { words: ' b ' }), editNotes({ cutout: 'Auto' }, { words: 'x', solid: true }), editNotes({}, {})], [{ edited: ['a', 'b'], cutout: 'Auto' }, { edited: ['x'] }, { edited: [''] }], 'still see-through, or not anymore');
  const m = changedCells(base, patch, w, h); assert.ok(at(m, 128, 190) && !at(m, 20, 20) && !at(m, 300, 190), 'only the patch'); assert.ok(m.share > 0.04 && m.share < 0.12, String(m.share));
  const warm = patch.map((v, i) => i % 4 === 0 ? Math.min(255, v + 10) : v), m2 = changedCells(base, warm, w, h);
  assert.ok(at(m2, 128, 190) && !at(m2, 20, 20) && Math.round(m2.shift[0]) === 10 && Math.round(m2.shift[2]) === 0, 'a checkpoint that draws everything redder: measured, not counted');
  { const own = base.map((v, i) => i % 4 === 3 ? (i >> 2) % w < 100 ? 255 : 0 : v), r = changedCells(base, base.map((v, i) => i % 4 || (i >> 2) % w < 100 ? v : v - 12), w, h, { own }); assert.deepEqual([Math.round(r.shift[0]), r.share], [0, 0], 'only the plain color came back darker: that is not the picture’s own tone'); }
  assert.equal(changedCells(base, base.map((v, i) => i % 4 === 3 ? v : Math.min(255, v + (i % 7) * 3)), w, h).share, 0, 'drawn a little differently everywhere: nothing changed');
  assert.ok(likeness(base, base, w, h) > 0.99 && likeness(base, warm, w, h) > 0.6, 'still the same picture'); let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647, blob = Array.from({ length: 400 }, () => rnd() * 255);
  assert.ok(likeness(base, pic((x, y) => Array(3).fill(blob[Math.floor((y + 5) / 23) * 20 + Math.floor((x + 9) / 27)])), w, h) < 0.35, 'another picture');
  assert.ok(editIdeas('1boy, black hair').every(t => !/\bher\b|\bshe\b/i.test(t)) && editIdeas('1girl, 1boy').some(t => /\bher\b/.test(t)) && editIdeas().length === 6);
  assert.deepEqual(['1girl, solo', '1boy, black hair', 'a young man in a coat', '1boy, 1girl, hug', 'a woman and a man', '', undefined, 'mannequin, boyish'].map(whose), ['her', 'his', 'his', 'her', 'her', 'her', 'her', 'her']); // both, or nobody named: her
  assert.ok(/speech bubble, text/.test(editAvoid('close her eyes')) && !/speech bubble/.test(editAvoid('add a speech bubble that says hi')));

  const who = whoLooks('masterpiece, best quality, <lora:Mika:0.8>, 1girl, solo, (long silver hair:1.2), bob cut, red eyes, hair ribbon, black dress, white collar, smile, from side, city street, looking at viewer, closed eyes');
  assert.deepEqual(who, { look: '1girl, long silver hair, bob cut, red eyes', wear: 'hair ribbon, black dress, white collar' }); assert.deepEqual(whoLooks(''), { look: '', wear: '' });
  const v = VIEWS.find(x => x.name === 'From behind'), p = viewPrompt(v, who.look, who.wear), coat = viewPrompt(VIEWS.find(x => x.other), who.look, who.wear);
  assert.ok(/multiple views.*1girl, solo, long silver hair, bob cut, red eyes, hair ribbon, black dress, white collar, on the left: front view\. on the right: the same girl, upper body, seen from behind/.test(p.prompt));
  assert.ok(p.tags.startsWith('1girl, solo, long silver hair') && !/on the left|multiple views/.test(p.tags), 'its caption says nothing about the trick'); assert.ok(!/black dress/.test(coat.prompt), 'in other clothes');
  assert.ok(/the same boy/.test(viewPrompt(v, '1boy, short hair', '').prompt)); assert.ok(viewPrompt(v, 'pink hair', '').tags.startsWith('1girl, solo, pink hair'));
  assert.equal(lookTags('1girl, solo, long silver hair, red eyes'), 'long silver hair, red eyes', 'the trigger word learns the looks');
  assert.equal(new Set(VIEWS.map(x => x.name)).size, VIEWS.length); assert.ok(VIEWS.filter(x => x.other).length >= 2);
  for (const [a, b, at] of [[832, 1216, 0.5], [1920, 1080, 0], [1920, 1080, 1], [600, 3000, 0.5]]) { const c = cropBox(a, b, at); assert.ok(c.x >= 0 && c.x + c.w <= a + 0.01 && c.y === 0 && c.h <= b + 0.01 && Math.abs(c.w / c.h - VIEW_W / VIEW_H) < 1e-6); }
  assert.equal(cropBox(1920, 1080, 1).x + cropBox(1920, 1080, 1).w, 1920, 'moved all the way to the right');
  const soft = fn => pic((x, y) => fn?.(x, y) || [80 + (x * 7 + y * 3) % 23, 100, 120]); assert.deepEqual(trimEdges(soft(), w, h), { x: 0, y: 0, w, h }, 'no strip: nothing cut');
  const strip = trimEdges(soft((x, y) => y < 14 || x < 9 ? [255, 255, 255] : null), w, h); assert.ok(strip.x >= 9 && strip.x < 13 && strip.y >= 14 && strip.y < 18 && strip.x + strip.w === w && strip.y + strip.h === h, JSON.stringify(strip));
  assert.deepEqual(trimEdges(soft((x, y) => y < 100 ? [255, 255, 255] : null), w, h), { x: 0, y: 0, w, h }, 'a wide one belongs to the picture');
  assert.ok(trimEdges(soft((x, y) => x >= w - 40 ? [255, 255, 255] : null), w, h).w <= w - 40, 'a wider plain strip goes too'); assert.equal(trimEdges(soft((x, y) => x >= w - 40 ? [y % 200, 255, 255] : null), w, h).w, w, 'but not a wider part with something in it');
  assert.equal(trimEdges(soft((x, y) => y % 20 < 3 ? [250, 200, 140] : null), w, h).h, h, 'paving has many lines: it stays'); // it once took a girl's feet off
  const band = trimEdges(soft((x, y) => x < 24 ? [255 - Math.max(0, x - 12) * 13, 255 - Math.max(0, x - 12) * 11, 255 - Math.max(0, x - 12) * 9] : null), w, h); assert.ok(band.x >= 16 && band.x < 34, `a strip that fades into the picture: ${band.x}`);
  const white = fn => pic((x, y) => fn(x, y) ? [40, 60, 90] : [255, 255, 255]), body = (x, y) => x > w * .4 && x < w * .7 && y > 20, smudge = trimEdges(white((x, y) => body(x, y) || x < 12 && (x * 13 + y * 7) % 5), w, h);
  assert.ok(smudge.x >= 12 && smudge.x < 16 && smudge.x + smudge.w === w, 'a smudge apart from the picture goes'); assert.equal(trimEdges(white((x, y) => body(x, y) || x < w * .6 && y > h * .8), w, h).x, 0, 'an arm that reaches the side stays');

  // the talking avatar: the eyes and the mouth among everything that changed (how much each cell moved: noise, a wide faint part, the spots)
  const cols = 100, rows = 120, moved = (...boxes) => { const d = new Float32Array(cols * rows).fill(0.03); for (const [x0, y0, x1, y1, v] of [[0, 100, 99, 119, 0.28], ...boxes]) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) d[y * cols + x] = v; return d; };
  const eyes = eyesOf(moved([30, 40, 36, 44, 0.9], [54, 38, 60, 42, 0.8], [70, 10, 71, 11, 0.6]), cols, rows);
  assert.deepEqual([eyes.x, eyes.y, eyes.dx, eyes.dy, eyes.cells.length], [45, 41, 24, -2, 70], 'the two sharpest spots, at about the same height');
  const oneEye = eyesOf(moved([30, 40, 36, 44, 0.9]), cols, rows); assert.ok(oneEye.dx === 14 && oneEye.one, 'one eye'); assert.equal(eyesOf(moved(), cols, rows), null, 'no strong change: no eyes');
  const night = eyesOf(moved([5, 50, 24, 63, 0.65], [44, 23, 50, 25, 0.4], [58, 23, 64, 25, 0.4], [70, 40, 73, 44, 0.6]), cols, rows); assert.deepEqual([night.x, night.y, night.dx], [54, 24, 14], 'the two that are alike, not the neon signs that changed more');
  const small = eyesOf(moved([46, 12, 49, 14, 0.6], [54, 12, 58, 14, 0.55], [47, 32, 49, 33, 0.7], [56, 32, 58, 33, 0.7]), cols, rows); assert.deepEqual([small.x, small.y], [51.75, 13], 'a small face: her eyes, not the two buttons further down that are more alike');
  assert.equal(eyesOf(moved([20, 40, 35, 48, 0.36], [97, 60, 99, 65, 0.66], [80, 45, 81, 48, 0.55]), cols, rows), null, 'closed already: spots that are no pair, one at the very edge');
  const mouth = mouthOf(moved([44, 55, 48, 57, 0.4], [80, 60, 90, 70, 0.9], [45, 41, 46, 41, 0.9]), cols, rows, eyes);
  assert.ok(mouth && mouth.x === 46 && mouth.y === 56 && mouth.cells.length === 15, 'under the eyes, not the stronger spot beside the face'); assert.equal(mouthOf(moved([80, 60, 90, 70, 0.9]), cols, rows, eyes), null, 'open already: nothing changes there');
  const dim = mouthOf(moved([30, 45, 60, 75, 0.09], [44, 55, 46, 56, 0.2]), cols, rows, eyes); assert.equal(dim.cells.length, 6, 'the skin around it came back lighter: only the mouth counts');
  const collar = mouthOf(moved([44, 55, 46, 56, 0.3], [47, 63, 50, 66, 0.65]), cols, rows, eyes); assert.deepEqual([collar.x, collar.y], [45, 55.5], 'the mouth, not the button on the collar that changed more');
  const smile = mouthOf(moved([42, 54, 48, 58, 0.5], [39, 53, 41, 53, 0.06], [38, 52, 38, 52, 0.2]), cols, rows, eyes); assert.equal(smile.cells.length, 39, 'the thin ends of the old smile too');
  const half = mouthOf(moved([41, 57, 45, 59, 0.4]), cols, rows, { ...oneEye, x: 53, y: 42 }); assert.ok(half && half.x === 43, 'one eye: the mouth is beside it too');
  const side = moved([42, 56, 45, 58, 0.17], [46, 57, 46, 57, 0.06], [30, 60, 40, 63, 0.29]), redder = side.map((v, i) => i % cols < 41 ? -v : v), lips = mouthOf(side, cols, rows, { ...oneEye, x: 53, y: 42 }, redder);
  assert.deepEqual([lips.cells.length, Math.max(...lips.cells.map(i => i % cols))], [13, 46], 'from the side: the lips that turned darker, with the end of the old mouth, not the sky that got lighter'); assert.equal(mouthOf(side, cols, rows, { ...oneEye, x: 53, y: 42 }, side.map(v => -v)), null, 'only lighter: no mouth opened'); assert.equal(mouthOf(moved([46, 56, 46, 56, 0.3]), cols, rows, eyes), null, 'one cell: the open mouth opened a little more'); assert.ok(mouthOf(moved([46, 56, 47, 57, 0.15]), cols, rows, eyes), 'a tiny one counts');
  const k = spotMask(mouth.cells, cols, rows); assert.ok(k[56 * cols + 46] === 255 && k[56 * cols + 42] === 255 && k[56 * cols + 41] === 0, 'two cells bigger');
  console.log('batch 15 ok');
}

{ // Living pictures (public/living.js): the hair, the wind map, the hole behind the character, what falls; and clips the page draws (server.mjs filmArgs)
  const { depth, hairOf, windOf, patch, FX, fxFor, bits, spot } = await import('./public/living.js'), { filmArgs } = await import('./server.mjs');
  const w = 100, h = 160, draw = f => { const px = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y); if (c) px.set([...c, 255], (y * w + x) * 4); } return px; };
  const PINK = [235, 120, 170], SKIN = [250, 220, 205], BLUE = [40, 60, 150], round = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) < r;
  const girl = (hair, cloth) => (x, y) => round(x, y, 50, 42, 15) && y > 36 ? SKIN : round(x, y, 50, 38, 24) || y > 38 && y < 130 && (x > 26 && x < 36 || x > 64 && x < 74) ? hair : y > 56 && x > 36 && x < 64 ? cloth : null;
  const px = draw(girl(PINK, BLUE)), at = (x, y) => y * w + x, f = hairOf(px, w, h);
  assert.ok(f && f.hair[at(50, 20)] && f.hair[at(30, 100)] && f.hair[at(70, 120)], 'the hair, down to its ends'); assert.ok(!f.hair[at(50, 45)] && !f.hair[at(50, 90)] && !f.hair[at(5, 5)], 'not the face, the clothes or the background');
  assert.ok(Math.hypot(f.head[0] - 50, f.head[1] - 38) < 8 && f.head[2] > 18 && f.head[2] < 32, `the head: ${f.head.map(Math.round)}`);
  const wind = windOf(px, w, h); assert.ok(wind[at(50, 20)] === 0 && wind[at(30, 125)] > 120 && wind[at(30, 125)] > wind[at(30, 70)] && wind[at(50, 90)] === 0, 'still on the head, the more the farther it hangs, nothing on the body');
  assert.equal(windOf(draw(girl(PINK, PINK)), w, h), null, 'clothes in the same color: no hair found, so the picture is not torn'); assert.equal(windOf(draw(() => null), w, h), null, 'an empty picture');
  const d = depth(Uint8Array.from({ length: 49 }, (_, i) => +(i % 7 > 0 && i % 7 < 6 && i > 6 && i < 42)), 7, 7); assert.deepEqual([d[0], d[8], Math.round(d[24])], [0, 1, 3], 'how far from the outline');
  const hole = draw((x, y) => x < 40 ? [200, 0, 0] : x > 60 ? [0, 0, 200] : null); patch(hole, w, h); assert.deepEqual([...hole.slice(at(45, 0) * 4, at(45, 0) * 4 + 4), ...hole.slice(at(56, 0) * 4, at(56, 0) * 4 + 4)], [200, 0, 0, 255, 0, 0, 200, 255], 'the nearest color, no hole left');
  assert.deepEqual(['1girl, snowy street', 'rainbow, 1girl', 'cherry blossoms', 'autumn forest', 'forest at night', 'heavy rain, city', ''].map(fxFor), ['snow', 'dust', 'petals', 'leaves', 'fireflies', 'rain', 'dust'], 'what falls, by the prompt');
  for (const kind of Object.keys(FX)) { const all = bits(kind, 1); assert.equal(all.length > 0, kind !== 'none'); assert.deepEqual(bits(kind, 1), all, 'the clip has the same pieces as the preview');
    for (const b of all) { const a = spot(b, kind, 0, 832, 1216), z = spot(b, kind, 1, 832, 1216), u = 832 / 880; // the last picture leads back to the first: the same place, or gone out at one side and in again at the other
      const same = (p, q, ...spans) => [0, ...spans].some(s => Math.abs(Math.abs(p - q) - s) < 1e-4); assert.ok(same(a.x, z.x, 832 + 180 * u, 832 * 1.2 + .1 * (1216 + 2 * a.s)) && same(a.y, z.y, 1216 + 180 * u, 1216 + 2 * a.s) && same(a.a, z.a) && same(a.s, z.s), `${kind}: ${JSON.stringify([a, z])}`);
      if (a.turn !== undefined) assert.ok(same(Math.cos(a.turn), Math.cos(z.turn)) && same(a.flat, z.flat), kind + ' turns whole times'); } }
  const { spawnSync } = await import('node:child_process'), sound = filmArgs({ fps: 30, song: 's.wav', out: 'o.mp4' });
  assert.ok(!sound.some(a => /apad|-shortest/.test(a)), 'no endless silence: it runs ahead of the pictures while the page still draws them, until ffmpeg gives up'); assert.ok(filmArgs({ fps: 30, out: 'o.mp4' }).includes('-an'));
  if (!spawnSync('ffmpeg', ['-version'], { windowsHide: true }).error) {
    const { track } = await import('./public/mangafilm.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-film-')), file = n => path.join(dir, n), run = (args, input) => { const r = spawnSync('ffmpeg', args, { input, maxBuffer: 1e8, windowsHide: true }); assert.equal(r.status, 0, String(r.stderr).slice(-400)); return r.stdout; };
    try {
      const { probeClip } = await import('./server.mjs'), shots = run(['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=128x96:rate=30', '-frames:v', '45', '-f', 'mjpeg', '-']); fs.writeFileSync(file('s.wav'), track(1.5, [], 'calm', false));
      for (const song of [null, file('s.wav')]) { run(filmArgs({ fps: 30, song, out: file('o.mp4') }), shots); const o = await probeClip(file('o.mp4')); assert.deepEqual([o.frames, o.w, o.h, o.fps, o.audio], [45, 128, 96, 30, !!song], JSON.stringify(o)); }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  console.log('batch 16 ok');
}

{ // Manga to video (public/mangafilm.js): the order, the camera, what is in view while it is read, and the sound
  const { plan, camera, reading, track, SHAPES, TUNES } = await import('./public/mangafilm.js'), { W, layout, leaves, TEMPLATES } = await import('./public/manga.js');
  let seed = 5; const rnd = (a = 0, b = 1) => { seed = seed * 48271 % 2147483647; return a + (b - a) * seed / 2147483647; }, pick = l => l[Math.floor(rnd(0, l.length))];
  const page = (tpl, rtl, bubbles, empty = () => false, h = 1414) => { const root = TEMPLATES[tpl].make(), L = layout(root, h, 40, 18).panels; return { h, bubbles, panels: leaves(root, rtl).map((lf, n) => ({ poly: L.find(p => p.leaf === lf).poly, empty: empty(n) })) }; };
  const B = (kind, x, y, o = {}) => ({ kind, x, y, w: 200, h: 90, text: 'Hello there, you two!', tail: null, rot: 0, ...o }), four = Object.keys(TEMPLATES).find(k => leaves(TEMPLATES[k].make()).length === 4);

  // which panel when: in reading order, nothing for an empty one without a bubble, the whole page at the start and at the end of each page
  const p1 = page(four, false, [B('speech', 250, 1000), B('shout', 250, 120), B('box', 300, 300)], n => n === 1), f = plan([p1, page(four, false, [])], SHAPES.tall);
  assert.deepEqual(f.shots.map(s => [s.page, s.panel].join()), ['0,-1', '0,0', '0,2', '0,3', '0,-1', '1,0', '1,1', '1,2', '1,3', '1,-1']); assert.deepEqual(f.of[0], [2, 0, 0]); assert.ok(f.pops[0][1] < f.pops[0][2] && f.pops[0][2] < f.pops[0][0], 'the upper bubble first');
  assert.ok(f.shots.every((s, i) => !i || s.t === f.shots[i - 1].end) && f.secs === f.shots.at(-1).end, 'no gaps'); assert.deepEqual(f.events.map(e => e.t), f.events.map(e => e.t).toSorted((a, b) => a - b));
  assert.ok(f.shots.at(-1).ox > W && plan([p1, p1], SHAPES.tall, 1, true).shots.at(-1).ox < -W, 'the next page: to the right, or to the left in a right-to-left book');
  const two = [B('speech', 200, 200), B('speech', 700, 210)], one = b => ({ h: 1414, bubbles: b, panels: [{ poly: [[40, 40], [960, 40], [960, 1374], [40, 1374]], empty: false }] });
  assert.ok(plan([one(two)], SHAPES.tall).pops[0][0] < plan([one(two)], SHAPES.tall).pops[0][1]); const r = plan([one(two)], SHAPES.tall, 1, true).pops[0]; assert.ok(r[1] < r[0], 'right to left: the right one first');
  const far = page(four, false, [B('speech', 500, 1410), B('speech', 20, 20, { tail: { x: 900, y: 1300 } })]); assert.deepEqual(plan([far], SHAPES.tall).of[0], [plan([far], SHAPES.tall).of[0][0], 3], 'in the margin: where the tail points'); assert.ok(plan([far], SHAPES.tall).of[0][0] >= 2, 'else the nearest');
  const [slow, quick] = [1.35, .75].map(p => plan([p1], SHAPES.tall, p).secs); assert.ok(slow > quick * 1.3); assert.ok(reading('') < 1 && Math.abs(reading('one two three four five') - 2.1) < .01 && reading('今日はとても良い天気ですね。') > 1.5, 'Japanese has no spaces, and still takes time');

  // the camera: what is being read stays wholly in view for as long as it takes, nothing jumps, and the film ends on the whole page
  for (let n = 0; n < 60; n++) {
    const rtl = n % 2 === 1, out = SHAPES[Object.keys(SHAPES)[n % 3]], pace = pick([1.35, 1, .75]), book = Array.from({ length: 1 + n % 3 }, () => { const tpl = pick(Object.keys(TEMPLATES)), h = pick([1414, 3000]);
      return page(tpl, rtl, Array.from({ length: Math.floor(rnd(0, 9)) }, () => { const kind = pick(['speech', 'thought', 'shout', 'whisper', 'box', 'sfx']); return B(kind, rnd(20, 980), rnd(20, h - 20), { w: rnd(60, 700), h: rnd(40, 420), rot: kind === 'sfx' ? rnd(-90, 90) : 0, text: 'word '.repeat(rnd(0, 30)) }); }), () => rnd() < .2, h); });
    const film = plan(book, out, pace, rtl), view = t => { const c = camera(film, t); return { ...c, l: c.x - out[0] / 2 / c.s, r: c.x + out[0] / 2 / c.s, t: c.y - out[1] / 2 / c.s, b: c.y + out[1] / 2 / c.s }; };
    book.forEach((pg, i) => pg.bubbles.forEach((b, k) => { const t0 = film.pops[i][k], t1 = t0 + (b.kind === 'sfx' ? .75 : reading(b.text)) * pace, shot = film.shots.find(s => s.page === i && s.panel === film.of[i][k]); assert.ok(t0 > shot.at && t1 < shot.end, 'read while its panel is shown');
      const q = Math.abs(b.rot) * Math.PI / 180, z = b.kind === 'shout' ? 1.14 : 1, bw = (b.w * Math.cos(q) + b.h * Math.sin(q)) * z / 2, bh = (b.w * Math.sin(q) + b.h * Math.cos(q)) * z / 2;
      for (const t of [t0, (t0 + t1) / 2, t1]) { const v = view(t), x = shot.ox + b.x; assert.ok(v.l <= x - bw && v.r >= x + bw && v.t <= b.y - bh && v.b >= b.y + bh, `bubble ${k} of film ${n} at ${t.toFixed(2)}`); } }));
    const far = (t, d) => { const a = camera(film, t), b = camera(film, t + d); return Math.hypot(b.x - a.x, b.y - a.y) * a.s + Math.abs(Math.log(b.s / a.s)) * 1e3; }; // how far the picture moves on the screen: a glide spreads it over the whole step, a jump does not
    for (let t = 0; t < film.secs - 1 / 30; t += 1 / 30) { const d = far(t, 1 / 30); if (d > 40) for (let k = 0; k < 20; k++) assert.ok(far(t + k / 600, 1 / 600) < d / 4, `a jump at ${t.toFixed(2)} in film ${n}`); }
    const v = view(film.secs - .1), x = film.shots.at(-1).ox; assert.ok(v.l <= x && v.r >= x + W && v.t <= 0 && v.b >= book.at(-1).h, 'the whole page');
  }

  // the sound: a WAV of exactly the film's length, never too loud, quiet at the end; a short song starts again
  const wav = (...a) => { const u = track(...a), v = new DataView(u.buffer); assert.equal(String.fromCharCode(...u.slice(0, 4), ...u.slice(8, 12)), 'RIFFWAVE'); assert.equal(v.getUint32(40, true), u.length - 44); return new Int16Array(u.buffer, 44); }, top = (p, a = 0, b = p.length / 88200) => { let m = 0; for (let i = Math.round(a * 88200); i < Math.round(b * 88200); i++) m = Math.max(m, Math.abs(p[i])); return m; };
  for (const tune of Object.keys(TUNES)) { const p = wav(12, f.events.filter(e => e.t < 12), tune, true); assert.equal(p.length, 12 * 88200); assert.ok(top(p) > 9000 && top(p) <= 26870 && top(p, 11.99) < 300 && top(p, 5, 6) > 3000, `${tune}: ${[top(p), top(p, 11.99)]}`); }
  assert.equal(top(wav(3, f.events, null, false)), 0, 'nothing chosen: silence'); const only = wav(4, [{ t: 1, kind: 'speech' }, { t: 2, kind: 'shout' }], null, true); assert.ok(top(only, 0, .99) === 0 && top(only, 1, 1.2) > 1500 && top(only, 2, 2.2) > top(only, 1, 1.2) && top(only, 1.3, 1.99) === 0, 'a pop, then a thump');
  const song = [0, 1].map(c => Float32Array.from({ length: 44100 }, (_, i) => .5 * Math.sin(i / (20 + c)))), own = wav(5, [], song, false); assert.ok(own[2 * 1000] === own[2 * (44100 + 1000)] && own[1] !== undefined && top(own, 2, 3) > 9000, 'a short song starts again');
  console.log('batch 17 ok');
}

// A Studio of its own for a test: a copy in a temp folder on a free port, without Forge. end() closes it and removes the folder
async function ownStudio(settings, env, again) { // again: the folder of one that was stopped, to start it a second time. STUDIO_HIDDEN: as the desktop shortcut starts it, with shorter waits
  const { spawn } = await import('node:child_process'), net = await import('node:net'), root = again || fs.mkdtempSync(path.join(os.tmpdir(), 'studio-route-')), port = await new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  if (!again) for (const [d, kind] of [['.', /\.mjs$|^default-data\.json$/], ['public', /\.(m?js|json)$/]]) { fs.mkdirSync(path.join(root, d), { recursive: true }); for (const f of fs.readdirSync(path.join(import.meta.dirname, d))) if (kind.test(f)) fs.copyFileSync(path.join(import.meta.dirname, d, f), path.join(root, d, f)); }
  if (!again) fs.writeFileSync(path.join(root, 'studio-data.json'), JSON.stringify({ settings: { saveFolder: path.join(root, 'saved'), autoSave: false, ...settings } }));
  if (env?.STUDIO_HIDDEN) { const f = path.join(root, 'forge-proc.mjs'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('PAGE_TTL = 60e3', 'PAGE_TTL = 3e3').replace('CLOSE_AFTER = 15e3', 'CLOSE_AFTER = 1e3')); }
  const p = spawn(process.execPath, ['server.mjs'], { cwd: root, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: port, STUDIO_NO_BROWSER: '1', STUDIO_FORGE_AUTOSTART: '0', STUDIO_UPDATE_REPO: 'off', FORGE_URL: 'http://127.0.0.1:9', FORGE_DIR: path.join(root, 'forge'), ...env } }), gone = new Promise(ok => p.on('close', ok));
  const stop = () => { p.kill(); return gone; }, end = async () => { await stop(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 9, retryDelay: 100 }); };
  for (let i = 0; ; i++) try { await fetch(`http://127.0.0.1:${port}/`); break; } catch (e) { if (i > 100) { await end(); throw e; } await new Promise(ok => setTimeout(ok, 100)); }
  return { root, port, gone, stop, end };
}
{ // The way a clip takes (server.mjs /studio/film), asked as the page asks: in a Studio of its own
  const { spawnSync } = await import('node:child_process'), { track } = await import('./public/mangafilm.js');
  if (!spawnSync('ffmpeg', ['-version'], { windowsHide: true }).error) {
    const { root, port, gone, end } = await ownStudio(), hid = path.join(root, 'unsaved', 'incognito');
    const ask = async (what, id, body = '{}', type = 'application/octet-stream') => { const r = await fetch(`http://127.0.0.1:${port}/studio/${what}?id=${id}`, { method: 'POST', body, headers: { 'content-type': type } }); return { s: r.status, ...await r.json() }; };
    const start = (id, o) => ask('film/start', id, JSON.stringify({ id, vmode: 'manga', title: 'A title', w: 128, h: 96, fps: 30, ...o })), tmps = () => [path.dirname(hid), hid].flatMap(d => fs.existsSync(d) ? fs.readdirSync(d) : []).filter(f => f.startsWith('tmp-')).length;
    try {
      const [A, B, C] = [1, 2, 3].map(() => crypto.randomUUID()), shots = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=128x96:rate=30', '-frames:v', '12', '-f', 'mjpeg', '-'], { windowsHide: true }).stdout, wav = track(.4, [], 'calm', false);
      assert.deepEqual([(await start('x')).s, (await start(A)).s, (await start(B)).s, (await ask('film/frames', B, shots)).s, (await ask('film/frames', A, 'not a picture')).s], [400, 200, 409, 409, 400], 'one clip at a time, only by its own id, only pictures');
      assert.equal((await ask('film/sound', A, wav)).s, 200); assert.equal((await ask('film/frames', A, shots)).s, 200); const en = await ask('film/end', A);
      assert.deepEqual([en.s, en.frames, en.sound, en.vmode, en.prompt, !!en.incog, fs.existsSync(en.file), fs.existsSync(en.poster), tmps()], [200, 12, true, 'manga', 'A title', false, true, true, 0], JSON.stringify(en));
      await start(B); await ask('film/frames', B, shots); assert.deepEqual([tmps(), (await ask('film/stop', B)).s, tmps(), (await ask('film/end', B)).s], [1, 200, 0, 409], 'stopped: nothing is left');
      await start(C, { priv: true }); await ask('film/sound', C, wav); for (let i = 0; i < 20; i++) await ask('film/frames', C, shots); const [dir] = fs.readdirSync(hid); // incognito: in its own folder
      for (let i = 0; i < 80 && !fs.existsSync(path.join(hid, dir, 'film.mp4')); i++) await new Promise(ok => setTimeout(ok, 50)); assert.ok(fs.existsSync(path.join(hid, dir, 'film.mp4')), 'ffmpeg writes to it');
      // the background remover's pictures (no Forge here, so both only fail): the Cutout tab's goes at once, smart select's newest stays, since a helper stopped meanwhile reads it again
      const pic = { image: 'data:image/png;base64,AAAA' }, others = () => fs.readdirSync(hid).filter(f => f !== dir), look = async (what, o) => { assert.ok((await ask(what, '', JSON.stringify({ ...pic, ...o }))).s >= 400); return others(); };
      assert.deepEqual(await look('rembg-any', { model: 'isnet-anime' }), []); const [one] = await look('smart'), two = await look('smart'); assert.ok(two.length === 1 && two[0] !== one && fs.existsSync(path.join(hid, two[0], 'pic.png')), `${one} ${two}`);
      await ask('quit', '', '{"force":true}'); await gone; assert.ok(!fs.existsSync(hid), 'nothing of it is left when Studio closes in the middle');
    } finally { await end(); }
  }
  console.log('batch 18 ok');
}
{ // Updates: the version in Studio's folder counts, not the running one; a Forge updated outside Studio isn't behind anymore. Both answers are from today, so nobody asks GitHub
  const { spawnSync } = await import('node:child_process'), git = (cwd, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...a], { cwd, windowsHide: true, encoding: 'utf8' });
  if (!git('.', '--version').error) {
    const top = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-git-')), hub = path.join(top, 'hub'), dir = path.join(top, 'forge'), at = new Date().toISOString(), commit = m => git(hub, 'commit', '-q', '--allow-empty', '-m', m);
    fs.mkdirSync(hub); git(hub, 'init', '-q', '-b', 'main'); commit('one'); git(top, 'clone', '-q', 'hub', 'forge'); commit('two'); git(dir, 'fetch', '-q');
    const { root, port, end } = await ownStudio({ updateCheck: { at, repo: 'a/b', tag: 'v99.0.0' }, forgeUpdateCheck: { at, dir, branch: 'main', upstream: 'x', behind: 1, log: '' } }, { STUDIO_UPDATE_REPO: 'a/b', FORGE_DIR: dir });
    const ask = async what => (await fetch(`http://127.0.0.1:${port}/studio/${what}`)).json(), own = path.join(root, 'server.mjs');
    try {
      let u = await ask('update'); assert.deepEqual([u.newer, u.installed === u.current], [true, true], 'an update waits');
      fs.writeFileSync(own, fs.readFileSync(own, 'utf8').replace(`VERSION = '${u.current}'`, "VERSION = '99.0.0'")); u = await ask('update');
      assert.deepEqual([u.newer, u.installed, u.current !== '99.0.0'], [false, '99.0.0', true], 'updated, not restarted yet');
      assert.equal((await ask('forge-update')).behind, 1); git(dir, 'merge', '-q', '--ff-only', '@{u}'); assert.equal((await ask('forge-update')).behind, 0, 'updated outside Studio');
    } finally { await end(); fs.rmSync(top, { recursive: true, force: true, maxRetries: 9, retryDelay: 100 }); }
  }
  { // a Forge that runs from another folder than the one Studio is set to: said, offered in Settings, and no extension goes into the wrong one
    const http = await import('node:http'), top = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-two-')), [set, runs] = ['set', 'runs'].map(n => { const d = path.join(top, n); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'launch.py'), ''); return d; });
    let asked = 0, says = runs; const f = http.createServer((q, s) => { if (q.url !== '/sdapi/v1/cmd-flags') return s.end('[]'); asked++; s.statusCode = 500; s.end(JSON.stringify({ error: 'x', body: { data_dir: says } })); }); await new Promise(ok => f.listen(0, '127.0.0.1', ok));
    const trial = async then => {
      const { port, end } = await ownStudio({}, { FORGE_DIR: set, FORGE_URL: `http://127.0.0.1:${f.address().port}` }), at = `http://127.0.0.1:${port}`, get = async p => (await fetch(at + p)).json();
      try { for (let i = 0; i < 80 && (await get('/studio/forge')).state !== 'external'; i++) await new Promise(ok => setTimeout(ok, 100)); await then(get, (p, b) => fetch(at + p, { method: 'POST', headers: { origin: at, 'content-type': 'application/json' }, body: JSON.stringify(b) })); } finally { await end(); }
    };
    try {
      await trial(async (get, post) => {
        assert.equal((await get('/studio/extensions')).runs, runs); assert.equal((await get('/studio/forge-dir')).suggestion, runs);
        for (const [p, b] of [['/studio/extensions', { id: 'couple' }], ['/studio/extindex', { url: 'https://github.com/a/b' }]]) { const r = await post(p, b); assert.equal(r.status, 409); assert.match((await r.json()).error, /^Forge is running from .*runs, but Studio is set to .*set\. /); }
        assert.ok(!fs.existsSync(path.join(set, 'extensions'))); assert.equal(asked, 1, 'asked once per run');
      });
      says = set.toUpperCase() + '\\'; await trial(async get => { assert.equal((await get('/studio/extensions')).runs, '', 'the same folder, written differently'); assert.equal(asked, 2); });
    } finally { f.closeAllConnections(); f.close(); fs.rmSync(top, { recursive: true, force: true, maxRetries: 9, retryDelay: 100 }); }
  }
  console.log('batch 19 ok');
}
{ // A picture whose request the browser cuts off, asked for again as the page does; then a crash, and closing. With a stand-in Forge
  const http = await import('node:http'), png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='; let made = 0;
  const f = http.createServer((q, s) => { const pic = q.url === '/sdapi/v1/txt2img', say = o => s.end(JSON.stringify(o)); q.resume().on('end', () => { if (!pic) return say(q.url.endsWith('/options') ? {} : []); made++;
    setTimeout(say, 700, { images: [png], parameters: {}, info: JSON.stringify({ seed: made, all_seeds: [made], infotexts: [`a cat\nSteps: 1, Seed: ${made}`] }) }); }); }); await new Promise(ok => f.listen(0, '127.0.0.1', ok));
  const env = { FORGE_URL: `http://127.0.0.1:${f.address().port}` }; let my = await ownStudio({ filenamePattern: '[seed]' }, env);
  const at = (p, s = my) => `http://127.0.0.1:${s.port}/studio/${p}`, data = async () => (await fetch(at('data'))).json(), left = (s = my) => fs.readdirSync(path.join(s.root, 'unsaved')).filter(n => n.endsWith('.png')).length;
  const wait = ms => new Promise(ok => setTimeout(ok, ms)), ends = s => Promise.race([s.gone, new Promise((ok, no) => setTimeout(no, 12e3, new Error('Studio did not end')).unref())]);
  const ask = (key, signal, s) => fetch(at('generate', s), { method: 'POST', signal, headers: { 'content-type': 'application/json', ...(key && { 'x-job': key }) }, body: JSON.stringify({ mode: 'txt2img', payload: { prompt: 'a cat', steps: 1, width: 64, height: 64 } }) });
  try {
    const key = crypto.randomUUID(), cutOff = new AbortController(); setTimeout(() => cutOff.abort(), 300); await assert.rejects(ask(key, cutOff.signal)); // cut in the middle
    const [en] = await (await ask(key)).json(); assert.deepEqual([made, fs.existsSync(en.file), (await data()).history.length], [1, true, 1], 'the same picture, made once'); assert.equal((await (await ask(key)).json())[0].file, en.file, 'also when it was finished meanwhile');
    await ask(crypto.randomUUID()); await ask(); assert.deepEqual([made, left()], [3, 3], 'another job, or one without a key, is a new picture');
    await my.stop(); my = await ownStudio({}, env, my.root); let d = await data(); // a crash: nobody was asked about the unsaved pictures
    assert.deepEqual([d.history.length, d.history.every(h => h.saved === false && fs.existsSync(h.file)), left()], [3, true, 3], 'still there at the next start'); assert.match(d.notice, /^3 unsaved pictures from last time are still here/);
    fs.rmSync(d.history[0].file); await my.stop(); my = await ownStudio({}, env, my.root); d = await data(); assert.deepEqual([d.history.length, left()], [2, 2], 'one whose file is gone is not listed');
    await fetch(at('save'), { method: 'POST', body: JSON.stringify(d.history[0]) }); await ask(); d = await data(); assert.equal(d.history.length, 3); assert.match(d.notice, /^An unsaved picture from last time is still here/, 'not the saved one, nor a new one');
    const held = path.join(my.root, 'studio-data.json.tmp'); fs.mkdirSync(held); // the data file can't be written just now: Studio ends all the same
    await fetch(at('quit'), { method: 'POST', body: '{"force":true}' }); await ends(my); assert.equal(left(), 0, 'closed by the user: they go');
    my = await ownStudio({}, { ...env, STUDIO_HIDDEN: '1' }, my.root); d = await data(); assert.deepEqual([d.history.map(h => h.saved), d.notice], [[true], undefined]); // still held: the start goes on, up to the watch over its pages
    for (const state of ['hello', 'bye']) await fetch(at('page'), { method: 'POST', body: JSON.stringify({ id: key, state }) }); await ends(my);
    const hidden = async (what, stay, steps) => { // one page, one unsaved picture, then steps; how many pictures are left when Studio has closed itself
      const s = await ownStudio({}, { ...env, STUDIO_HIDDEN: '1' }), id = crypto.randomUUID(), line = new AbortController(), say = (state, ago) => fetch(at('page', s), { method: 'POST', body: JSON.stringify({ id, state, ago }) });
      try {
        await say('hello'); await fetch(at('alive?id=' + id, s), { signal: line.signal }); await (await ask('', undefined, s)).text(); fs.mkdirSync(path.join(s.root, 'unsaved/incognito')); fs.writeFileSync(path.join(s.root, 'unsaved/incognito/1.png'), '');
        await steps(say, () => line.abort(), s); await ends(s); assert.deepEqual([left(s), fs.existsSync(path.join(s.root, 'unsaved/incognito'))], [stay, false], what);
      } finally { await s.end(); }
    };
    await Promise.all([
      hidden('the page goes on without its line, then it is closed with the question: a picture finished after that stays', 1, async (say, cut, s) => {
        cut(); for (let i = 0; i < 8; i++) { await wait(1000); await say('ping'); } // a rejected ping: Studio closed itself with its page open
        const more = ask('', undefined, s); await wait(200); await say('bye', 0); await more; }),
      hidden('the browser crashed', 1, async (say, cut) => cut()), hidden('closed without a question', 1, async (say, cut) => { await say('bye'); cut(); }), hidden('closed with the question', 0, async (say, cut) => { cut(); await say('bye', 0); }),
    ]);
  } finally { await my.end(); f.closeAllConnections(); f.close(); }
  // The page's side (app.js): a picture is asked for again with the same key while Studio still answers, else the error goes on to run(); and the open line
  const app = fs.readFileSync(path.join(import.meta.dirname, 'public/app.js'), 'utf8').replace(/\r\n/g, '\n'), cut = () => new TypeError('Failed to fetch'), up = { boot: 'b' };
  const go = async (answers, boots, stop) => { const job = { url: 'u', body: {} }, keys = [], api = async (p, o) => { const x = p === 'u' ? (keys.push(o.headers['x-job']), answers.shift()) : boots.shift(); if (x instanceof Error) throw x; return x; };
    const r = await new Function('api', 'D', 'setTimeout', 'stopReq', `${/async function askFor\(job\) \{[\s\S]*?\n\}/.exec(app)[0]}\nreturn askFor;`)(api, up, f => f(), stop)(job).catch(e => e.message); return [r, keys.length, new Set(keys).size, !!job.key]; };
  assert.deepEqual(await go([cut(), cut(), ['pic']], [cut(), up, up]), [['pic'], 3, 1, false]); assert.deepEqual(await go([Object.assign(new Error('no'), { status: 500 })], [], true), ['no', 1, 1, true], 'Studio said no');
  for (const boots of [[cut(), cut(), cut()], [{ boot: 'c' }]]) assert.deepEqual(await go([cut()], boots), ['Failed to fetch', 1, 1, true], 'Studio is gone, or was started again: the job waits, with its key');
  assert.deepEqual(await go([cut()], [up], true), [[], 1, 1, true], 'Stop was pressed'); assert.deepEqual((await go(Array.from({ length: 9 }, cut), Array(9).fill(up))).slice(0, 2), ['Failed to fetch', 5], 'it ends');
  const lines = [], later = [], keep = new Function('EventSource', 'setTimeout', 'PAGE_ID', `${/let alive = null; const keepAlive = .*/.exec(app)[0]}\nreturn keepAlive;`)(class { constructor() { this.readyState = 1; lines.push(this); } }, f => later.push(f), 'x');
  keep(); keep(); lines[0].readyState = 0; lines[0].onerror(); assert.deepEqual([lines.length, later.length], [1, 0], 'the browser opens it again by itself'); lines[0].readyState = 2; lines[0].onerror(); later.pop()(); assert.equal(lines.length, 2, 'cut for good: a new one');
  console.log('batch 20 ok');
}

{ // batch 21: trigger words from CivitAI (triggerwords.mjs), found for LoRAs that are here (civitai.mjs words) and saved with a download
  const { saidWords, wordsOf, findWords } = await import('./triggerwords.mjs'), { setup } = await import('./civitai.mjs'), https = (await import('node:https')).default, { Readable } = await import('node:stream');
  for (const [html, want] of [
    ['<p><strong>Trigger Word:</strong> <code>mika_v1</code></p><p><strong>Strength:</strong> 0.8</p>', ['mika_v1']], ['<p>Trigger: M1kaStyle,</p><p>Works fine around 1.0-1.3</p>', ['M1kaStyle']],
    ['<p>The trigger word is <strong>“@MikaStyle” . </strong></p>', ['@MikaStyle']], ['<p>Trigger is:&quot;in the style of mika,&quot;</p>', ['in the style of mika']], ['Trigger word - mk4 (v4+)', ['mk4']],
    ['触发词：mika,1girl,light blue hair，使用时建议放在开头', ['mika', '1girl', 'light blue hair']], ['需要触发词:@mika<br>krea2版本需要触发词:Mika style. 放在提示词首位', ['@mika', 'Mika style']], ['触发词 / Trigger word：<code>mika_x</code>', ['mika_x']],
    ['<p>Trigger words:</p><p>Appearance:</p><p>mika (some game), long hair, blue eyes</p><p>Outfit:</p><p>red hoodie, black skirt, boots</p><p>Weight: 0.8, 0.9, 1.0</p>', ['mika (some game)', 'long hair', 'blue eyes', 'red hoodie', 'black skirt', 'boots']],
    ['<h3>Additional Triggers</h3><p>Rain coat: <code>MikaRain</code></p><p>Armor: <code>MikaArmor outfit</code></p><p>Outfit Controls</p>', ['MikaRain', 'MikaArmor outfit']], ['<p>Trigger</p><p>mkk</p><p>Strength</p><p>0.8</p>', ['mkk']],
    ['Trigger words — Separated Appearance &amp; Official Outfits<br>Look (always keep): <code>mika, long hair</code>', ['mika', 'long hair']], ['trigger word: mika \\(style\\), rain coat (optional)', ['mika \\(style\\)', 'rain coat']], ['Trigger: &lt;lora:theirs:1&gt;, mika', ['mika']],
    ['The only trigger word you need for this model is “m1s”.', ['m1s']], ['Select your LoRA and use the triggerword<br>Make sure to change the weight if needed', []], ['The trigger words are in the description of each version', []], ['Trigger words help you to get better hands', []], ['Just a nice style.', []],
  ]) assert.deepEqual(saidWords(html), { words: want, none: false }, html);
  for (const html of ['No trigger word needed.', '<b>Trigger Word</b>: none', 'Trigger:NONE | Weight: 0.8～1', "This LoRA doesn't need a trigger word", '暖光细绘 · 无触发词', 'Trigger Word: not needed', 'Trigger words are no longer required!']) assert.deepEqual(saidWords(html), { words: [], none: true }, html);
  assert.deepEqual(saidWords('Trigger: new', 'Trigger: old').words, ['new'], 'the version’s own text first'); assert.deepEqual(saidWords('No trigger word', 'Trigger: mika').words, ['mika']); assert.deepEqual(saidWords(undefined, null), { words: [], none: false }); assert.deepEqual(saidWords('', saidWords('Trigger: mika')).words, ['mika'], 'one that was read before');
  { const t0 = Date.now(); for (const s of ['trigger word' + ' '.repeat(5e4) + 'x', '<'.repeat(6e4), 'trigger: ' + '('.repeat(5e4), 'trigger: ' + '“'.repeat(5e4), 'trigger '.repeat(7e3), 'no '.repeat(2e4), '&'.repeat(6e4), ...['’', '/', '触发词 (', '“', '”x'].map(x => ('Trigger:<br>' + x.repeat(3000 / x.length) + 'x<br>').repeat(19))]) saidWords(s, s); assert.ok(Date.now() - t0 < 2000, 'quick on any text'); }
  assert.deepEqual(wordsOf({ trainedWords: ['mika, blue hair', 'mika', '<lora:theirs:1>'], description: 'Trigger: other' }), { words: ['mika', 'blue hair'], from: 'list', none: false });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'b21-')), lora = path.join(tmp, 'models', 'Lora'), sha = c => c.repeat(64), real = [https.get, https.request], asked = [], at = n => path.join(lora, n + '.safetensors'), json = n => JSON.parse(fs.readFileSync(path.join(lora, n + '.json'), 'utf8'));
  const ver = (id, c, more) => ({ id, modelId: id * 10, name: 'v' + id, baseModel: 'Anima', model: { name: 'Model ' + id, type: 'LORA' }, trainedWords: [], files: [{ id, name: `dl${id}.safetensors`, primary: true, sizeKB: 1, downloadUrl: 'https://civitai.com/api/download/models/' + id, hashes: { SHA256: c } }], ...more });
  const vers = [ver(1, sha('A'), { trainedWords: ['mika, rain coat'] }), ver(2, sha('B'), { description: '<p>Trigger: mika_two</p>' }), ver(3, sha('C')), ver(4, sha('D')), ver(5, sha('A'))], texts = { 30: 'Trigger word: <code>mika_three</code>', 40: 'No trigger word needed', 60: 'Trigger word: mika_six' };
  let down = false, file = Buffer.from('a lora'), then = () => {};
  const answer = (u, o, body) => { asked.push([o.method || 'GET', u, body, o.headers.authorization]); then(u); const id = +/(\d+)$/.exec(u)?.[1];
    if (/models\/70$/.test(u)) return [200, JSON.stringify({ id: 70, name: 'm', type: 'LORA', description: 'Trigger: mika_seven', modelVersions: [ver(71, '', { trainedWords: ['listed'] }), ver(72, '')] })];
    return down ? [503, '{"error":"busy"}'] : /\/download\//.test(u) ? [200, file] : /by-hash$/.test(u) ? [200, JSON.stringify(vers.filter(v => JSON.parse(body).includes(v.files[0].hashes.SHA256)))] : /model-versions\/[68]$/.test(u) ? [200, JSON.stringify(ver(id, ''))]
      : /models\?/.test(u) ? [200, JSON.stringify({ items: new URL(u).searchParams.get('ids').split(',').map(i => ({ id: +i, description: texts[i] || '' })) })] : [200, JSON.stringify({ id, description: texts[id] || '' })]; };
  const fakeReq = (u, o, cb) => { const go = body => { const [statusCode, b] = answer(u, o, body); setTimeout(() => cb(Object.assign(Readable.from([Buffer.from(b)]), { statusCode, headers: {} })), /models\/60$/.test(u) ? 80 : /models\/80$/.test(u) ? 1500 : 0); }; if (o.method !== 'POST') go(); return { on() {}, setTimeout() {}, destroy() {}, end: go }; };
  try {
    fs.mkdirSync(lora, { recursive: true }); https.get = https.request = fakeReq;
    for (const n of ['one', 'two', 'three', 'four', 'mine', 'broken', 'named', 'late', 'away']) fs.writeFileSync(at(n), n);
    fs.writeFileSync(path.join(lora, 'two.json'), JSON.stringify({ description: 'my note', 'activation text': ' ', 'preferred weight': 0.7, extra: [1] })); fs.writeFileSync(path.join(lora, 'broken.json'), '{ broken'); fs.writeFileSync(path.join(lora, 'named.json'), JSON.stringify({ 'activation text': 'named' }));
    const shas = { one: 'A', two: 'B', three: 'C', four: 'D', mine: 'E', broken: 'A', late: 'B', away: 'A' }; let incog = false, held = '', gate;
    const listModels = async () => (await gate, fs.readdirSync(lora)).filter(f => /\.safetensors$/.test(f)).map(f => { const n = f.slice(0, -12), st = fs.statSync(path.join(lora, f)); let j = null; try { j = json(n); } catch {} return { rel: 'Lora/' + f, kind: 'lora', file: path.join(lora, f), size: st.size, mtime: st.mtimeMs, side: j?.civitai || null, words: !!String(j?.['activation text'] || '').trim(), sha: shas[n] && sha(shas[n]) }; });
    const make = () => setup({ forgeDir: () => tmp, forge: async () => [], getKey: () => 'the-key', listModels, incognito: () => incog, cacheFile: path.join(tmp, 'civ.json'), mayWrite: f => !/away/.test(f), blocked: () => held }); let route = make();
    const get = () => route(new URL('http://x/studio/civitai/words'), { method: 'GET' }), post = b => route(new URL('http://x/studio/civitai/words'), { method: 'POST' }, JSON.stringify(b)), run = async () => { await post({ op: 'find' }); assert.ok(route.busy(), 'no renames meanwhile'); for (let i = 0; i < 100; i++) { const s = await get(); if (!s.busy) return s; await new Promise(r => setTimeout(r, 5)); } };
    assert.deepEqual([(await get()).missing, (await get()).outside], [7, 1], 'named has its words, away is in a folder outside Forge');
    down = true; assert.match((await run()).error, /503/); assert.deepEqual((await get()).found, []); down = false; asked.length = 0;
    const s = await run(), by = n => s.found.find(x => x.name === n), show = n => [by(n).words, by(n).from, by(n).none]; assert.equal(s.error, ''); assert.equal(route.busy(), false);
    assert.deepEqual([show('one'), show('two'), show('three'), show('four'), show('mine')], [['mika, rain coat', 'list', false], ['mika_two', 'text', false], ['mika_three', 'text', false], ['', '', true], ['', '', false]], 'the list, the version’s text, the model’s text; on two pages: the one with a list');
    assert.equal(by('three').url, 'https://civitai.com/models/30?modelVersionId=3'); assert.equal(by('mine').url, '', 'not on CivitAI');
    assert.deepEqual(asked.map(a => a[0]), ['POST', 'GET'], 'two requests for all of them'); assert.deepEqual(JSON.parse(asked[0][2]).sort(), ['A', 'B', 'C', 'D', 'E'].map(sha)); assert.ok(asked.every(a => !a[3]), 'without the key');
    fs.writeFileSync(path.join(lora, 'late.json'), JSON.stringify({ 'activation text': 'typed meanwhile' })); held = 'busy'; await assert.rejects(post({ op: 'save', items: [] }), /busy/); held = '';
    const r = await post({ op: 'save', items: [...s.found.filter(x => x.words).map(x => ({ rel: x.rel, words: x.words })), { rel: by('mine').rel, words: ' my  own\n,words,\n' }, { rel: by('four').rel, words: '  ' }, { rel: 'Lora/../../x.safetensors', words: 'x' }] });
    const why = r => r.failed.map(f => [path.basename(f.rel).split('.')[0], f.why]);
    assert.equal(r.saved, 4); assert.deepEqual(why(r).sort(), [['broken', 'broken.json can’t be read, so it was left alone'], ['late', 'it has other trigger words by now'], ['x', 'the file is gone']]); assert.equal(fs.readFileSync(path.join(lora, 'broken.json'), 'utf8'), '{ broken', 'left alone');
    const two = json('two'); assert.deepEqual([two['activation text'], two.description, two['preferred weight'], two.extra, two.civitai.sha256], ['mika_two', 'my note', 0.7, [1], sha('B')], 'only the empty words are filled in');
    assert.deepEqual([json('one')['sd version'], json('one').description, json('mine'), json('late')], ['anima', 'Model 1 (v1)', { 'activation text': 'my own, words' }, { 'activation text': 'typed meanwhile' }]); assert.ok(!fs.existsSync(path.join(lora, 'four.json'))); assert.deepEqual(fs.readdirSync(lora).filter(f => /tmp/.test(f)), []);
    assert.equal((await get()).missing, 2, 'four and broken are left'); incog = true; await assert.rejects(get(), /incognito/); await assert.rejects(post({ op: 'find' }), /incognito/); incog = false;
    // incognito or a stop in the middle: nothing more is sent, and it is over
    for (const [when, sent] of [['list', 0], ['by-hash', 1]]) for (const end of [() => { incog = true; }, () => post({ op: 'stop' })]) {
      asked.length = 0; let open; if (when === 'list') gate = new Promise(ok => { open = ok; }); then = u => { if (u.endsWith(when)) end(); }; await post({ op: 'find' }); if (open) { end(); open(); gate = null; }
      for (let i = 0; i < 100 && (route.busy() || asked.length < sent); i++) await new Promise(r => setTimeout(r, 2)); await new Promise(r => setTimeout(r, 10)); assert.deepEqual([asked.length, route.busy()], [sent, false], when); then = () => {}; await post({ op: 'stop' }); incog = false;
    }
    // Studio started again while the window was open: what was typed is saved all the same. The same words again are no failure
    route = make(); const save = (n, words) => post({ op: 'save', items: [{ rel: `Lora/${n}.safetensors`, words }] }); assert.equal((await save('four', 'typed')).saved, 1); assert.deepEqual(json('four'), { 'activation text': 'typed' }); assert.equal((await save('four', 'typed')).saved, 1);
    // what can't be written again as it was stays as it is: another text encoding, a number too big for JavaScript, a file that may not be written; and nothing is cut off
    const long = Array.from({ length: 900 }, (_, i) => 'word' + i).join(', '), texts2 = { latin: Buffer.from('{"notes":"caf\xe9","activation text":""}', 'latin1'), big: Buffer.from('{"id":12345678901234567890}'), list: Buffer.from('[1]'), locked: Buffer.from('{}') };
    for (const [n, b] of Object.entries(texts2)) { fs.writeFileSync(at(n), n); fs.writeFileSync(path.join(lora, n + '.json'), b); } fs.chmodSync(path.join(lora, 'locked.json'), 0o444);
    for (const [n, b] of Object.entries(texts2)) { assert.match(why(await save(n, 'mika'))[0]?.[1] || '', n === 'locked' ? /can’t be written/ : /left alone/, n); assert.ok(fs.readFileSync(path.join(lora, n + '.json')).equals(b), n); } fs.chmodSync(path.join(lora, 'locked.json'), 0o666);
    fs.writeFileSync(at('long'), 'x'); assert.match(why(await save('long', 'word, '.repeat(9000)))[0][1], /too much/); await save('long', long); assert.equal(json('long')['activation text'], long); assert.deepEqual(fs.readdirSync(lora).filter(f => /tmp/.test(f)), []);
    { const c = {}; let n = 0; const f = { file: at('one'), size: 1, mtime: 1 }, go = () => findWords({ files: [f, { ...f, file: 'gone' }], cache: c, hash: async p => { n++; if (p === 'gone') throw new Error('no'); return 'aa'; }, versionsOf: async () => [], modelsOf: async () => [] }); assert.deepEqual((await go()).map(x => x.sha), ['AA', '']); await go(); assert.equal(n, 3, 'a file is read once; one that can’t be read is tried again');
      for (const files of [[f], [f, { ...f, file: 'next' }]]) { n = 0; assert.deepEqual([await findWords({ files, cache: {}, hash: async () => { n++; return 'aa'; }, versionsOf: async () => assert.fail('asks nothing'), modelsOf: async () => [], stopped: () => n > 0 }), n], [[], 1], 'stopped while a file was read'); } }
    { const say = new Function(`${/const apiError = .*/.exec(fs.readFileSync(path.join(import.meta.dirname, 'public/app.js'), 'utf8'))[0]}\nreturn (status, error) => apiError({ status, url: 'http://x/studio/civitai/words' }, { error }).message;`)();
      assert.match(say(404, 'not found'), /Restart Studio once/, 'an older Studio, still running, has no such address'); assert.equal(say(404, 'The clip is gone'), 'The clip is gone'); }
    { // a model's page: said only for the version without a list, and what the page makes of it
      const page = new Function(`${/const wordsOf = .*/.exec(fs.readFileSync(path.join(import.meta.dirname, 'public/civitai.js'), 'utf8'))[0]}\nreturn wordsOf;`)(), m = await route(new URL('http://x/studio/civitai/model/70?mature=0'), { method: 'GET' });
      assert.deepEqual(m.versions.map(v => [v.said, page(v)]), [[undefined, ['listed']], [{ words: ['mika_seven'], none: false }, ['mika_seven']]]); assert.deepEqual(page({ trainedWords: ['<lora:theirs:1>'], said: { words: ['mika'], none: false } }), ['mika']); }
    // a download: with an empty list the words come from the model's text, and they are there as soon as the page hears "done", also when that text comes late
    await route(new URL('http://x/studio/civitai/download'), { method: 'POST' }, JSON.stringify({ versionId: 6, fileId: 6 })); const jobs = () => route(new URL('http://x/studio/civitai/downloads'), { method: 'GET' });
    for (let i = 0; i < 200 && !['done', 'failed'].includes((await jobs())[0].state); i++) await new Promise(r => setTimeout(r, 2)); assert.equal((await jobs())[0].state, 'done', (await jobs())[0].error); assert.equal(json('dl6')['activation text'], 'mika_six'); assert.match(json('dl6').notes, /read from its description/);
    // canceled while only that text is still missing: over at once, nothing left behind, so the same file can be had again
    for (const what of ['canceled', 'and once more']) {
      const at8 = async () => (await jobs()).find(j => j.id === id), id = (await route(new URL('http://x/studio/civitai/download'), { method: 'POST' }, JSON.stringify({ versionId: 8, fileId: 8 }))).id;
      for (let i = 0; i < 200 && (await at8()).got !== file.length; i++) await new Promise(r => setTimeout(r, 2)); await new Promise(r => setTimeout(r, 30)); assert.deepEqual([(await at8()).state, (await at8()).error], ['downloading', undefined], what);
      await route(new URL('http://x/studio/civitai/cancel'), { method: 'POST' }, JSON.stringify({ id })); await new Promise(r => setTimeout(r, 100)); assert.equal((await at8()).state, 'canceled'); assert.deepEqual(fs.readdirSync(lora).filter(f => /dl8/.test(f)), [], what);
    }
  } finally { [https.get, https.request] = real; fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log('batch 21 ok');
}

{ // the extension panels (public/extensions.js, app.js): with every state of an extension and of Forge, the words are true and there is a way on
  const read = f => fs.readFileSync(path.join(import.meta.dirname, 'public', f), 'utf8').replace(/\r\n/g, '\n'), ext = read('extensions.js');
  const need = new Function('extState', 'forgeInfo', 'forgeUp', `const esc = s => s, lists = { models: [1] }; ${/const forgeOff = .*/.exec(ext)[0]}\n${/function extNeed\(id\) \{[\s\S]*?\n\}/.exec(ext)[0]}\nreturn extNeed('t');`);
  const there = { wait: { wait: true }, off: { off: true }, all: { off: 'all', why: 'All off.' }, old: { old: true }, other: { other: 'a/b' }, failedOther: { other: 'a/b', why: 'No.', again: true }, failed: { why: 'No.', again: true }, net: { why: 'No.', again: false }, plain: {} };
  for (const state of ['off', 'crashed', 'needs-setup', 'starting', 'stopping', 'ready', 'external']) {
    const ask = (x, more, up = true) => need({ list: { t: { name: 'Tagger', ...x } }, ...more }, { state }, up), off = ['off', 'crashed', 'needs-setup'].includes(state);
    assert.match(ask({})[1], /extInstall.*Install Tagger</); assert.match(ask({ present: 'x' }, { runs: 'D:\\F' }).join(), /running from D:\\F.*extFolder/); assert.match(ask({ present: 'x' }, { busy: 't' }).join(), /being installed.*disabled/);
    if (!off) { const [say, btn] = ask({ present: 'x' }, {}, false); assert.ok(/installed\./.test(say) && !btn, 'the page has not read yet what Forge loaded: ' + say); }
    for (const [k, x] of Object.entries(there)) {
      const [say, btn] = ask({ present: 'x', ...x }), at = `${k}, Forge ${state}: ${say} ${btn}`;
      assert.ok(say && !/>Install Tagger</.test(btn), at); // it is there: never "install" again
      if (['starting', 'stopping'].includes(state)) assert.equal(btn, '', at); // a restart now would cut its installer short
      else if (state === 'external') assert.ok(!/extRestart/.test(btn) && (btn || /own window/.test(say)), at); // not Studio's to restart
      else assert.ok(btn && (!off || !/extOn|>Restart/.test(btn)), at); // off: what needs a running Forge is not offered
    }
  }
  const drawn = [], polls = ['starting', 'starting', 'ready', 'ready', 'stopping'].map(state => ({ state, up: true }));
  const watch = new Function('api', 'drawn', `let watching = false, running = false, queue = [], forgeUp = false, forgeState = 'off', forgeInfo = {}, bannerFor = '', D = {}; const document = {}, clearTimeout = () => {}, setTimeout = clearTimeout, drawPower = clearTimeout, loadLists = clearTimeout, $ = () => ({ classList: { contains: () => false } });
    const setForge = (up, why) => { forgeUp = up; forgeState = up ? 'on' : why; bannerFor = forgeInfo.state; if (up) drawn.push(bannerFor); }; ${/async function watchForge\(\) \{[\s\S]*?\n\}/.exec(read('app.js'))[0]}\nreturn watchForge;`)(async () => polls.shift(), drawn);
  while (polls.length) await watch();
  assert.deepEqual(drawn, ['starting', 'ready', 'stopping'], 'drawn again when the state changes, and only then');
}

// ---- the page's files ----
{ // each one reads without a mistake: most run only in a browser, so nothing above opens them
  const { execFile } = await import('node:child_process'), dir = path.join(import.meta.dirname, 'public'), all = fs.readdirSync(dir).filter(f => f.endsWith('.js')), bad = [];
  await Promise.all(Array.from({ length: 8 }, async () => { for (let f; f = all.pop();) await new Promise(ok => execFile(process.execPath, ['--check', path.join(dir, f)], e => { if (e) bad.push(`${f}: ${/\w*Error: .*/.exec(e.message)?.[0]}`); ok(); })); }));
  assert.deepEqual(bad, []);
  console.log('page files ok');
}
