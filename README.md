# Forge Studio

**An unofficial, free and friendlier interface for [Forge Neo](https://github.com/Haoming02/sd-webui-forge-classic) on Windows.**

Forge Studio sits on top of the Forge Neo you already have. It is not a fork: Forge stays exactly as it is, in its own folder, with your models and your extensions. Studio starts Forge in the background and talks to it through Forge's own API. Nothing inside the Forge folder is changed (Studio only writes there when you download a model from CivitAI with it, or install a missing extension from its panel).

Forge Studio is a separate project. It is not made by, affiliated with or endorsed by the Forge Neo developers. All the image generation is done by Forge Neo; please support that project.

## What you get

- One clean page for Text → Image, Image → Image, Inpaint and Video (Wan 2.2), with presets, a prompt library and character cards.
- A **Simple** view for newcomers (Model, Size, Seed, Hires fix, ADetailer) and an **Advanced** view with everything from Forge's txt2img tab.
- Your Forge extensions in plain panels: ADetailer, ControlNet, Dynamic Prompts, Forge Couple, Detail Daemon, Never OOM, X/Y/Z plot and more.
- A queue, undo / redo, LoRA chips with weight sliders, tag suggestions, recent prompts and a pose library.
- A gallery with favorites, albums, compare, export and PNG Info; a CivitAI browser that downloads straight into the right Forge folder.
- Incognito mode, a light / dark / black theme with color palettes, custom backgrounds, and a phone-friendly layout.
- Errors in plain words, with what to try.

## Screenshots

![Create](docs/screenshots/create.png)

| Gallery | Characters |
|---|---|
| ![Gallery](docs/screenshots/gallery.jpg) | ![Characters](docs/screenshots/characters.png) |
| **Simple view** | **Settings** |
| ![Simple view](docs/screenshots/simple.png) | ![Settings](docs/screenshots/settings.png) |
| **Themes** | **Phone** |
| ![Themes](docs/screenshots/themes.png) | ![Phone](docs/screenshots/phone.png) |

### Sample pictures

Made in Studio with ordinary community models through Forge Neo, the same models you would use in Forge itself. Studio adds no model of its own.

| | | |
|---|---|---|
| ![](docs/samples/01-anime-archer.jpg) | ![](docs/samples/05-anime-scenery-islands.jpg) | ![](docs/samples/07-real-cliffs.jpg) |
| ![](docs/samples/09-real-cosplay.jpg) | ![](docs/samples/10-3d-fox-inventor.jpg) | ![](docs/samples/12-cartoon-cafe.jpg) |
| ![](docs/samples/13-anime-chibi.jpg) | ![](docs/samples/14-3d-anime-hero.jpg) | ![](docs/samples/17-anime-idol-glossy.jpg) |

More in [docs/samples](docs/samples).

## Requirements

- **Windows** 10 or 11, ideally with an **NVIDIA** graphics card (AMD cards need the extra steps in Forge Neo's README).
- About **20 GB** free disk space for Forge, plus your models.
- Everything else (Node.js, git, Python, Forge Neo itself) the installer sets up for you.

## Install

1. On GitHub press **Code → Download ZIP** and unzip it to a folder of your choice (or `git clone https://github.com/xShizuChan/Forge-Studio.git`).
2. Double-click **Install Forge Studio.bat** in that folder. It:
   - installs what is missing, through Windows' own installer (winget): Node.js, git, uv, Python 3.13, ffmpeg (for Video mode) and Microsoft's Visual C++ runtime;
   - uses your Forge Neo if you already have one, otherwise downloads it next to Studio's folder (`sd-webui-forge-neo`);
   - puts a **Forge Studio** shortcut on your desktop and starts Studio.
3. The first time Forge starts, it downloads its own packages (about 5 GB). That takes 10 to 20 minutes; Studio shows "waiting for Forge" meanwhile.

You can run the installer again at any time: it skips everything that is already there. Already have Node.js and Forge Neo? You can skip it and just double-click **Start Forge Studio.bat**.

Put your models in Forge's `models` folders (`Stable-diffusion`, `Lora`, `VAE`, `text_encoder`), or download them from CivitAI inside Studio.

## First run

A short welcome guide opens:

1. **Forge's folder.** Studio looks for Forge in the usual places (`C:\sd-webui-forge-classic-neo`, folders with "forge" in their name on `C:\` and `D:\`, in your user folder, Desktop, Documents and Downloads, and next to Studio's folder). If it found exactly one, it is already filled in; otherwise type the folder that holds Forge's `webui.bat`.
2. **Save folder.** Where your pictures go. The default is `Pictures\Forge Studio` in your user folder.
3. **Model type and a first picture.** Pick the kind of model you use; Studio loads Forge's own defaults for it.

The left sidebar has four **starter presets** (SDXL / Illustrious / NoobAI, SD 1.5, Flux.1, Anima) with Forge's default settings and simple example prompts. They name no checkpoint: they use the one Forge has saved for that model type, or else the one you have picked. Make them your own with **Update**, or save new ones with **+ New**.

## Updating

- **git copy:** Settings → About and updates checks GitHub for a new release once a day (switch **Check for updates** off to stop that). If your copy has no changes of your own, **Update now** runs `git pull --ff-only`. Or run `git pull` yourself.
- **Zip copy:** download the new zip and unzip it over the old folder. Your own data (`studio-data.json`, see below) is not in the zip, so it is kept.
- Restart Studio after an update.
- **Forge itself:** Studio also checks Forge Neo's GitHub once a day (if Forge is a git copy, as the installer makes it). When there is an update, a banner says so; **Settings → Forge → Forge updates** shows what changed, and **Update Forge** stops Forge, updates it and starts it again. If your Forge has changes of its own that would clash, Studio stops and tells you instead of overwriting them.

## FAQ and troubleshooting

- **"Node.js is missing"**: install Node.js from nodejs.org, then start Studio again.
- **The page says it is waiting for Forge**: Forge needs about half a minute to load. If it never comes, open **Settings → Forge**: check Forge's folder and press **Show log** to see what Forge said.
- **Studio can't find Forge**: set the folder in **Settings → Forge** (the folder with `webui.bat` or `launch.py`).
- **I already run Forge myself**: fine. Studio uses the running Forge (it must have `--api`) and starts no second one.
- **Out of memory**: make the picture smaller, set Batch size to 1, turn Hires fix off, or switch on Never OOM.
- **Video mode or a video export says ffmpeg is missing**: install ffmpeg, make sure `ffmpeg -version` works in a new command window, then restart Studio.
- **I want to see Studio's messages**: double-click **Start Forge Studio.bat** instead; it runs Studio in a console window.
- **Reset everything**: close Studio and delete `studio-data.json` (your pictures stay in your save folder).
- **Port 7900 is taken**: Studio is probably already running; starting it again just opens its page.

## License

The code is under the [MIT license](LICENSE), Copyright (c) 2026 xShizuChan.

**The logo is not:** `public/logo.png`, `icon.ico` and anything made from them are all rights reserved by xShizuChan and may not be reused, also not in modified versions or other projects. If you publish a modified version, use your own logo. See [LICENSE](LICENSE) for the exact terms.

---

# Full guide

## Start it

Double-click **Forge Studio** on your desktop (Studio's round logo). Studio runs in the background with no window of its own (its messages go to `logs\studio.log`; closing its page ends it, and the Forge it started), opens its page at http://127.0.0.1:7900, and starts Forge by itself. Until Forge has loaded (about half a minute) the page says "Forge is starting"; it connects by itself. While Forge is off or starting, a bar under the header says so (with **Show log** after a crash) and stays in view as you scroll; its ✕ hides it until Forge's state changes. Start Forge with the power button at the top right. Double-clicking again while it runs just opens the page again: there is never a second Forge.

No shortcut (or it was deleted)? Settings → General → **Put a shortcut on my desktop**, or double-click **Start Forge Studio.bat** in this folder.

**How Studio opens** (Settings → General): a normal browser tab (your default browser), or its **own app window** (Edge, else Chrome, without an address bar; it is a separate browser, so theme and layout start fresh there).

**Closing:** close Studio's tab (or its window). About 15 seconds later Studio ends, and with it the Forge it started, which frees the graphics card. A picture still being made is finished first. A reload doesn't count. To keep both running in the background instead: Settings → General → When I close Studio → **Keep it running**; then **Quit Studio and Forge** in the same card ends both.

**Settings → Forge** shows whether Forge is running, with **Start**, **Restart** and **Stop**, and Forge's own messages (press the header's "Forge connected" to get there). Also there:
- **Start Forge with Studio** (on): switch off to start Forge yourself with the buttons.
- **Show Forge's own page too** (off): Forge normally runs without its own web page (faster start, less memory). Switch it on and press Restart to get Forge's page back, for styles, extensions or its own settings; **Open Forge's page** then opens it.
- **Models on another drive**: tell Forge where they are in **Extra options for Forge**, for example `--ckpt-dirs "D:\AI\Checkpoints" --lora-dirs "D:\AI\Lora"` (quotes around each folder), then press **Restart**. Studio reads those folders too, so their model types show; renaming and model previews work only in Forge's own `models` folder.
- **Extra options for Forge**: added after your own `COMMANDLINE_ARGS` from Forge's `webui-user.bat` (Studio only reads that file). Studio always adds `--api --port 7860 --no-prompt-history --nowebui --server-name 127.0.0.1` itself, so Forge listens on this PC only and doesn't write your last prompt to its `params.txt`.

If Forge was started some other way (its own `webui-user.bat`), Studio uses that one, starts no second one, and leaves it alone: its Stop and Restart are greyed out.

**Logs:** Forge's messages go to `logs\forge.log` in this folder (the previous start's in `forge.prev.log`), Studio's own to `logs\studio.log`. Settings → Forge shows Forge's live; **Show log file** opens the folder.

**With a console window**: double-click **Start Forge Studio.bat** yourself. Studio's messages show in that window; Forge still starts in the background. Closing that window ends Studio and its Forge. From PowerShell:

```powershell
cd "path\to\Forge Studio"
```
```powershell
node server.mjs
```

**First start:** a fresh install (no `studio-data.json` yet) opens a short welcome guide: find Forge's folder, pick a save folder, make a first picture. **Skip** shows it again next time; tick **Don't show this again** to stop it. It never opens by itself once you have your own data, and Settings → About and updates → **Open the welcome guide** brings it back.

**Version and updates:** Settings → About and updates shows the version. Studio asks GitHub (`api.github.com` only) for the newest release of `xShizuChan/Forge-Studio` once a day, or when you press **Check now**; switch **Check for updates** off to stop that. Nothing about you or your PC is sent. A newer release shows a slim bar at the top of the page; its ✕ hides it until the next version, and Settings → About keeps offering the update. If this folder is a git copy with no changes of your own, **Update now** runs `git pull --ff-only`; otherwise you get the release page. Nothing is downloaded or replaced by itself.

## Using it

- **Presets** (left): one click sets checkpoint, VAE and text encoder, size, sampler and scheduler, steps, CFG, shift, clip skip, hires fix, and the prompts. **+ New** saves what's on screen as a preset. **Update** overwrites the highlighted one.
- **Saved prompts** (the **Saved** button above the prompt box): saves prompt and negative pairs only. **+ Save this prompt** keeps the one on screen; click one to load it.
- **Folders** (Presets and Saved prompts): **Folder** makes one. Drag an item onto a folder, or use its **⋯** button → Move to folder (works on touch). A folder's ⋯ renames or deletes it; deleting a folder moves its items to the top level and never deletes them. Click a folder to fold it (remembered). Search finds items inside folders.
- **Characters** (left, under Presets): a card for one character with its LoRA and weight for each model type, trigger words, a negative, and any number of **outfits** and **expressions** (each can have its own wording per model type: sentences for Anima, tags for Illustrious).
  - **+ New** makes a card by hand. **From presets…** makes a draft from presets you already have (the ones in a folder, or whose names start with the words you type): whatever every preset of a model type has in common becomes the character's words and one outfit "From presets". Quality and style tags (masterpiece, best quality, score_9, absurdres, very aesthetic, newest, anime coloring…) are left out of the card; they stay in your presets. Check the draft, then Save. Your presets are never changed.
  - Click a card, then **Insert** to put its LoRA, trigger words and negative into the prompt for the model type in use (it swaps another type's LoRA and words for this type's). Click an outfit or expression to put it in; it replaces the card's other outfit or expression, or goes in where the cursor was. Ctrl+Z takes it back. A card changes only the prompt text, never the model, size or preset.
  - **⋯** on a card: Edit, Duplicate, **Make a sheet…** (Text → Image only) or Delete. A sheet makes one picture for every outfit (rows) × expression (columns) you tick, with the same seed, as queue jobs, and puts them together into one picture when all are done. The single pictures stay as unsaved ones unless you tick "Also keep every single picture".
- **Share presets and characters** (Settings): **Export…** writes a file with the presets and character cards you tick, for a backup or to give a friend (model files are named in it, not included). **Import…** reads only presets and character cards from such a file, never settings, keys, folders or pictures; a name you already have gets a choice.
- **Undo / Redo** (↶ ↷ next to Generate, or Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z on the Create view, also inside the prompt boxes): every change to the prompts and settings, up to 100 steps. A burst of typing is one step; a preset, model type defaults, PNG Info settings, a pose, a LoRA and switching mode are each one step. Hover the buttons to see what would be undone. The start image and the inpaint mask keep their own undo (Ctrl+Z while painting).
- **Model types**: Studio reads what each checkpoint, LoRA, VAE and text encoder is for from the file's header (its list of contents, never the whole file) and caches the answer in `model-cache.json`. The Checkpoint and VAE / Text encoder lists are grouped by type (Illustrious / NoobAI / Pony under SDXL, I2V / T2V under Wan) and show only the chosen model type's files (plus whatever is picked now); **Show all types** lists everything. Browse has a chip per type with counts, and the type in each card's corner can be changed. Files Studio can't place are listed in a "New models to sort" window when it starts; **Settings → Models** lists every file to fix one later. Your choice always wins. **Rename** there renames a file in its own folder (the extension stays), with its preview, `.json`, `.civitai.info` and other info files beside it; presets, saved prompts, character cards and poses that name it follow, and so do Forge's model type defaults. Past pictures and recent prompts keep the old name. Renaming a VAE or text encoder restarts Forge (only a Forge that Studio started). Not while a picture is being made or in incognito. **Open folder** there opens Forge's folder or one of its model folders in Explorer.
- **Generate** (or Ctrl+Enter). "×" sets how many images. **Stop** interrupts. The bar shows the step, time left and time taken; the tab title shows the progress too.
- **Queue**: press **+ Queue** (or Generate while something is running) to line up more jobs. Each job keeps the prompt, settings and start image from the moment you pressed it, so you can go on editing. **Queue (n)** next to Stop lists them: move up or down, remove, **Load settings** back into the form, **Skip** the running one, **Pause** / **Resume**, **Clear waiting**. Stop, or a job that fails, pauses the rest until you press Resume. While Forge is off, + Queue still works and the jobs start when Forge is back. The queue lives in the page: closing the tab forgets it.
- **4 variations** and **Upscale** (under the picture, and in an open gallery image): **4 variations** queues four more of that picture with small changes (same prompt and seed, a new variation seed each; Text → Image pictures only, with your current settings). **Upscale** makes a bigger copy with Forge's upscaler; the original stays as it is. The first time it uses the Hires fix upscaler at ×2; **▾** next to it picks the upscaler and ×1.5, ×2, ×3 or ×4, and one click then repeats that choice. Both go through the queue.
- **Fix: Face / Hands** (under the picture, and in an open gallery image): redraws only the face or the hands in more detail with ADetailer's Face or Hands tab settings, as a new picture with a new seed; the rest stays as it is, and so does the original. Needs ADetailer and a model type it works with; when nothing is found, Studio says so and keeps nothing.
- **Expand** (Use in → Expand, or **Expand…** on the start image): makes the canvas bigger on the sides you tick (128 to 512 px) and masks the new part for Inpaint (Masked content Fill, Denoise 0.9, Mask blur 16, whole picture). Describe the whole scene in the prompt, then Generate. A mask or color you painted is cleared; ↶ next to Generate puts the inpaint settings back (to go back to the old picture, send it again).
- **Vary: Subtle / Strong / Remix** (under the picture, and in an open gallery image): **Subtle** redraws the picture lightly, **Strong** freely (new pose and details), both in Image → Image with the picture's own prompt and settings, as a queue job; the Image → Image editor keeps its own picture. **Remix** opens Image → Image with the picture and its settings, ready for a new prompt.
- **Draft** (switch next to Auto-save, Text → Image only): pictures are made without Hires fix and ADetailer, for a quick look. **Finish** on a draft (under it, in the open image, or **Finish drafts** in Select mode) makes it again in full with the same seed and settings. The gallery marks drafts and has a **Drafts** button.
- **LoRA chips** (under the prompt, whenever it has a `<lora:…>` tag): one chip per LoRA with a weight slider and number box, and × to take the tag out of the prompt. A chip marked **Not installed** names a LoRA Forge doesn't have (Forge would ignore it). Only the tag changes; the rest of your prompt stays as typed.
  - **Test** on a chip makes four pictures with the same seed at weights 0.4, 0.6, 0.8 and 1 (kept unsaved) and opens them side by side when they are done; **Use** under one sets that weight in the prompt.
  - **Doesn't fit the model**: a chip and a note show when a LoRA was made for another model type than the checkpoint (read from both files, or the type you set), and a note when the prompt is a tag list on a model that reads sentences (Flux, Krea 2, Klein, Qwen, Z-Image) or sentences on Illustrious / NoobAI / Pony. A note only: nothing is blocked. Switch it off in Settings → General → Prompt box.
- **Tag suggestions** (in the prompt and negative boxes): as you type a word of two letters or more, a list of matching Danbooru tags with how often each is used (from Forge's tag-autocomplete list). ↓ ↑ move through it, **Tab** (or Enter after ↓) takes one, **Esc** closes it. Not shown for sentences (more than three words) or inside a `<lora:…>` tag. Switch it off in Settings → General → Prompt box.
- **Recent** (next to Copy above the prompt): the last 20 prompts you generated with, as you typed them (`{a|b}` slots included), newest first. Click one to put it and its negative back (Ctrl+Z undoes that). **Clear list** empties it.
- **Errors** are shown in plain words with what to try. Press a red message (or **Details** next to the progress line) to see exactly what Forge said, and copy it.
- Closing or reloading the tab while there are unsaved pictures or queued jobs: the browser asks first.
- `{a|b|c}` slots go to Forge untouched, and Dynamic Prompts picks one per image. The gallery stores the prompt it actually picked.
- **Sliders**: Steps, CFG, the denoise strengths (Image → Image, Hires fix, ADetailer) and Detail Daemon's amount have a slider beside their number box. The box is still the real field: type a number outside the slider's range (steps 150, CFG 30) and it is kept.
- **Size**: click the size button for the picker. Search it ("banner", "discord", "16:9"), or type your own width and height below it.
- **Cull** (Gallery): goes through the pictures on show one at a time, full window: **K** (or ↑) keeps, **X** (or ↓, Delete) rejects, **Z** undoes, ← → look without deciding, F favorites. Nothing happens until the end: a summary says what will happen, and **Apply** moves rejected saved pictures to the Recycle Bin, deletes rejected unsaved ones and saves kept unsaved ones. **Keep sorting** goes back; **Leave without changing anything** drops the marks.
- **Import…** (Gallery): adds older pictures from another folder (Forge's own output folder is suggested) and the folders inside it to the gallery, with their prompt and settings. PNG files with stored settings only, the newest 5,000 per import; the files stay where they are and nothing is copied. Pictures already in the gallery are skipped. Type "imported" in the search box to see only them.
- **Describe this picture** (PNG Info): asks the WD14 Tagger extension inside Forge what is in the picture and shows it as tags, with **Use as prompt**, **Add to prompt** and Copy. Without the tagger, an **Install WD14 Tagger** button installs it (it asks for an older OpenCV than Forge's, so Forge's start can take longer while it is installed). The first use downloads the tagger's model.
- **New versions of my models** (Settings → Models & CivitAI, off until you switch it on): once a day Studio works out each checkpoint's and LoRA's fingerprint (SHA-256, read once and kept in `civitai-cache.json`) and asks civitai.com whether a newer version exists. Only the fingerprints and CivitAI's own model numbers are sent, never your key. Models with a newer version get a **New version** badge in Browse and a **New versions** chip; the badge opens the model's page in the CivitAI tab. Nothing is downloaded by itself.
- **Backups** (Settings → Saving & privacy): once a day, before the first change, Studio copies `studio-data.json` into `backups\` and keeps the last 14. **Back up now** makes one at once; **Restore…** brings back that day's presets, saved prompts, character cards, poses, folders, model types and settings (the gallery, albums, Forge folder and CivitAI key stay as they are now), after backing up the current state. If `studio-data.json` can't be read at start, Studio loads the newest backup and says so.
- **Auto-save** (switch next to Generate, also in Settings): on, every image goes to your save folder. Off, images are kept until you close Studio; press **Save** (or **Save all unsaved**) on the ones you want. Unsaved images carry an "Unsaved" badge.
- **Picture settings** (the panel on the right): click a section title to fold it. **Customize** hides sections you don't use, and the Presets / Characters cards. Hidden sections keep their values and still apply. **Reset layout** brings everything back. **Simple / Advanced** (top of the panel): Simple shows only Model, Size, Seed, Hires fix, ADetailer and the current mode's own section; hidden sections still apply, and a line at the bottom names the ones that are switched on. The first time Studio opens in a browser it starts in Simple, with only Model unfolded.
- **Screen sizes**: from 1100 px wide the picture sits beside the prompt. Between 1100 and 1379 px the left sidebar slides over the page (sidebar button or **0**; a click outside closes it). On a phone the page is mode, start image, prompt, picture; **Library** and **Picture settings** at the bottom open the sidebar and the settings panel as sheets.
  - Everything from Forge's txt2img tab is here: batch size (Size), variation seed (Seed), hires resize-to-size, hires checkpoint / sampler / VAE / prompts ("More hires options"), Refiner, Styles, and Advanced (tiling, eta and other sampler fine-tuning). Rarely used sections start folded.
  - **ADetailer** (Face and Hands tabs), **ControlNet** (3 units; drop an image, pick a Type, press "Preview preprocessor" to see what it sees), **Dynamic Prompts**, **Never OOM**, and the experimental **Spectrum** and **LayerDiffuse**. Each has a switch in its title; off means nothing is sent. Dynamic Prompts is on by default, as in Forge. With a Krea 2 model, ADetailer's own CFG is always sent as 1.
  - **A panel your Forge doesn't have** is grayed out and sends nothing. For ADetailer, Dynamic Prompts, Forge Couple, Detail Daemon and LayerDiffuse it has an **Install** button: Studio asks first, then puts the extension into Forge's `extensions` folder, straight from its official GitHub page (with git when it is installed, else as a zip). Nothing else in Forge's folder is touched. Forge must restart to load it, and on that start it also installs what the extension needs (it can take a few minutes); Studio offers **Restart Forge** when it started Forge itself. ControlNet, Never OOM, Spectrum and the scripts are part of Forge: if one is missing, update Forge.
  - **Other extensions** (end of the panel, Advanced view): an extension Studio has no panel of its own for gets a simple one, made from the options it tells Forge about: switches, sliders, choices and text boxes. It is off until you switch it on; then it is sent with what the panel shows. Options a panel can't show (a picture, for example) keep Forge's default, and the panel says so: use Forge's own page for those. These panels are kept in presets and undo like everything else.  - **Script**: X/Y/Z plot (compare settings in one grid picture), Prompt matrix, or Prompts from a list. The grid is saved as one picture in the gallery.
  - Presets store all of it, except ControlNet images.
- **Text → Image / Image → Image / Inpaint** (tabs above the prompt): all three share the prompt, model, sampling and extension settings.
  - **Start image**: drop or choose a picture, paste one with Ctrl+V, drag one in from the recent strip, or press **Use in: Image → Image / Inpaint** under the preview or in an open gallery image.
  - **Image to image** section: Denoise (Image → Image starts at 0.6, Inpaint at 0.45), Fit, and the size: the start image × a scale, or the Size section's width and height.
  - **Inpaint**: paint over what to redo with the **Mask** brush. **Color** paints a rough shape in color first (inpaint sketch: the colored part is redrawn too). Eraser, Undo/Redo (Ctrl+Z / Ctrl+Y), Invert, Clear. `[` `]` change the brush size; mouse wheel or pinch zooms; middle button, Space or two fingers move the picture. Works with mouse, pen and touch.
  - **Inpaint** section: Inpaint area (Only masked is best for hands and details), padding, masked content, mask blur, redraw the painted part or everything else, and Soft inpainting.
  - ADetailer and ControlNet work here too. A ControlNet unit without its own image uses the start image.
  - The gallery shows which mode made each picture (search "inpaint" finds them). Presets don't store the start image, the mask, or the Image to image / Inpaint settings.
- **Video** (fourth tab, Wan 2.2): **Animate image** (your picture comes to life), **Text → video**, or **First + last frame** (a clip from one picture to another).
  - Picking Video loads the Wan settings: the high-noise checkpoint as the model and the low-noise one as the Refiner (switching at 0.9, or 0.875 for text to video), umt5 + Wan VAE, Euler / Simple, 4 steps, CFG 1, shift 5. Leaving Video puts your image settings back. A preset loaded in Video gives its prompts now and its model when you leave.
  - **Video** section: length (in seconds; Wan makes 4k+1 frames at 16 per second, 5 s = 81 frames), 480p or 720p, shape (like the start image, or portrait / landscape / square; sides are multiples of 16), and **Speed LoRA** (the lightx2v 4-step LoRA is added to the prompt when it's sent; off = 20 steps at CFG 3.5, many times slower). Motion: Shift in Sampling, and the prompt.
  - **Continue** (under a video, in the preview and in an open gallery video): takes that clip's last frame as the start image of the next clip, so you can chain clips. Generate then makes the next one.
  - Start image: **Animate** under any picture (preview, gallery, PNG Info), or drop / paste one. First + last frame takes a second picture: drop it in **Last frame**, or press **Last frame** under a picture.
  - Each clip is saved as an H.264 MP4 (16 fps) with the save folder and name rules, plus its first frame as `name.poster.png`. The gallery plays it on hover and in the open view, with a Video badge and a **Videos** filter.
  - **Export** (open a video): GIF (good palette), animated WebP or MP4, at 8 / 12 / 16 fps, in the clip's size, half, or a profile-picture / banner size from the size picker (cropped, keeping the top, middle or bottom). Exports are saved next to the video and listed under it with their size; Discord's 10 MB limit is shown where it applies.
  - Needs ffmpeg (on PATH) and, the first time after new model files, a Forge restart (Settings → Forge → Restart) so Forge lists the new text encoder / VAE (Studio says so).
- **Poses…** (under the prompt):
  - **Pose library**: 60 poses in 7 groups (standing, sitting, lying, action, cute / idol, hands, camera and framing). Each has Danbooru tags (Anima, Illustrious) and a sentence (Krea 2); "Auto" picks by model type. Click one to add it; tick several and press **Random** for a `{a|b|c}` slot. If the prompt already has a random pose slot, you choose to replace it or keep it. **Edit** and **+ New pose** change the list (saved in `studio-data.json`); **Reset** brings the built-in list back.
  - **Copy from a picture** (or **Pose** under any picture): with SDXL / Illustrious / NoobAI, **Use as pose reference** sets ControlNet unit 1 to OpenPose and shows the skeleton it found (the first time, Forge downloads the pose detector). Anima and Krea 2 can't follow a skeleton in Forge Neo, so they get **Image → Image** from the picture (denoise 0.6 / 0.65), or **Two steps**: Illustrious + OpenPose makes the pose, then **Redraw in Anima / Krea 2** under the result brings your settings and prompt back and redraws it. Both leave your random pose slot out, so it doesn't fight the picture.
  - **Draw a skeleton**: drag 18 points; it goes into ControlNet as a ready skeleton (SDXL / Illustrious / NoobAI, or step 1 of Two steps).
- **Detail Daemon** (settings panel): more or less fine detail. Start with 0.1; 0.4 is already too much at CFG 4–5. Krea 2 (CFG 1) needs a bigger amount.
- **Forge Couple** (settings panel): one prompt line per region, left to right (or top to bottom, or boxes you set in Advanced). SD 1.5, SDXL / Illustrious / NoobAI and Anima only; with Krea 2 it shows why and sends nothing. Studio checks the number of lines before it sends.
- **Add a LoRA…** (under the prompt, or press **L**) and **Browse** (next to Checkpoint): cards with search, trigger words from the LoRA's `.json` file (written by Forge's "edit metadata" button), and a preview if `name.png` or `name.preview.png` sits next to the file in Forge's model folder. Clicking a LoRA adds `<lora:name:weight>` and its trigger words at the cursor; leave Weight empty to use the LoRA's own suggested weight.
- **Gallery**: grouped by day. Hover an image for the ♥, click it for its full settings, copy or reuse its prompt and seed, or show it in its folder. "Remove from gallery" keeps the file on disk. Filters: All, Favorites, Videos, Unsaved; the Album list shows one album; the slider sets the thumbnail size. **Filters** narrows the pictures by model, LoRA (from the `<lora:…>` tags in the prompt), mode, shape (portrait, landscape, square) and date; they combine with the buttons, album and search, and **Clear filters** resets them. **Character** (with that character's outfit and expression) finds the pictures of a character card, by its LoRA or trigger words in the prompt; a card's **Pictures (n)** button opens the gallery on it. **Delete unsaved…** picks every unsaved picture for you to review; nothing is deleted until you press Delete.
  - **Select** (top right) switches on Select mode: click pictures to pick them (Shift+click picks a range, **Select all** takes what is on screen, **Select none** empties the pick), then use the bar at the bottom. **Esc** or **Done** leaves it.
  - **Favorite** / **Unfavorite** the picked pictures together. **Album…** adds them to an album, takes them out, or starts a new one; an album is just a label, the files don't move, and a picture can be in several. With an album shown, its list also offers "Rename or delete…"; deleting one never deletes pictures. New albums are off in incognito.
  - **Compare** (2 to 4 pictures, no videos): side by side, or with a slider over two, and a list of the settings that differ.
  - **Export…** copies the picked files into a folder you name (a video as its mp4). Nothing there is overwritten: a taken name gets a number. It must be a folder on this PC, not inside Studio's or Forge's own folders.
  - **Remove from gallery** keeps the files. **Delete…** asks "Delete N pictures?" first and moves saved ones to the Windows **Recycle Bin**, so you can put them back from there. Caveat: files on a USB stick or a network drive have no Recycle Bin, so Studio leaves them alone (they are not deleted). A picture that was never saved has no file in your folder and is gone for good, and Studio says so first.
- **PNG Info**: drop, paste or choose any picture (PNG, JPEG, WebP from Forge, Studio, A1111 or CivitAI) to see its prompt, negative, LoRAs (marked if you don't have them) and every setting. **Use all settings** puts the prompt, checkpoint (matched by name or hash; if you don't have it, yours stays), VAE / text encoder, model type, sampler, steps, CFG, shift, seed, size, clip skip, hires fix and ADetailer into Create; **Use prompt only**; or send the picture to Image → Image / Inpaint. An open gallery image has **Use all settings** too. Without Forge running, PNG files are still read.
- **Use as preview…** (open gallery image): makes the picture the preview of the checkpoint or a LoRA it was made with, as `name.preview.png` next to the model file (or replacing `name.png` when that is the preview shown), so Browse shows it. A preview that is there already is replaced only after you say yes. PNG pictures only, not in incognito, and only inside Forge's own model folders.
- **CivitAI**: search CivitAI's models by type, base models (tick several; they show as chips, × removes one, **Any** clears them), sort (**Hot** is CivitAI's own "popular right now") and time. **SFW only** is the default; with **Include mature**, mature pictures stay blurred until you click them, unless you switch **Blur mature previews** off (saved in Settings). Click a card for its pictures, versions, trigger words (copy, or add to the prompt), files, example settings and description. **Download** puts the file straight into the right Forge folder (checkpoints, LoRAs, embeddings, VAE, ControlNet, upscalers, wildcards) with its trigger words and a preview picture next to it, so it shows up in Add a LoRA… / Browse at once.
  - **Upscaler** downloads go into Forge's `models\ESRGAN` folder. Forge only reads that folder when it starts, so **restart Forge** (Settings → Forge → Restart) before the new upscaler shows up in the Hires fix and Upscale lists; Studio says so when the download is done.
  - **Wildcards** downloads go into the wildcards folder of the Dynamic Prompts extension (`extensions\sd-dynamic-prompts\wildcards` inside Forge's folder), where `__name__` in a prompt finds them. A `.zip` pack is unpacked into a folder of its own next to it (the zip stays, so the card says Installed; if that folder already exists nothing is unpacked, and Studio says so). Wildcards get no preview or trigger-words file.
  - Studio checks the file's SHA256 and never replaces a file you already have; cards you already have say **Installed**. Up to 2 downloads run at a time; the Downloads box shows progress and can cancel. Some files need a CivitAI API key: add yours in Settings → Models & CivitAI (it is only ever sent to civitai.com).
- **Settings**: when Studio opens, continue where you left off or start blank (empty prompt, Text → Image, the first preset's settings; nothing is deleted); save folder, file name (`[date] [time] [seed] [preset] [model]`), whether a taken name gets a number or is replaced, and a chime or desktop notification for when a batch finishes while you're in another window. Settings has tabs (General, Saving & privacy, Appearance, Forge, Models & CivitAI, About); click a section's title to fold it. Studio remembers both.
- **Theme and colors** (palette button, top right): Mode is Light, Dark or Black (true black, for OLED screens); Studio starts in Dark. Colors are Pink, Lavender, Sky, Mint, Peach, Gold, or Color-coded, where every part of Studio gets its own color (the popover has a legend). Each browser remembers its own choice.
- **Background** (Settings → Appearance): put a color, a two-color gradient or a picture (PNG, JPEG, WebP or GIF, up to 15 MB) behind the panels. For a picture you choose the fit (fill the window, whole picture, repeat) and a blur; **Soften** blends it toward the theme's page color so the text stays easy to read, and **Glassy panels** lets it show faintly through the panels. **Reset to theme default** brings the normal look back. Changes apply as you move the control and are saved when you let go. The picture is copied into a `backgrounds` folder here.
- Keyboard: press **?** for the list (1-5 switch tabs in their order: Create, Gallery, PNG Info, CivitAI, Settings; / searches, S opens sizes, 0 shows or hides the sidebar, Q opens the queue, T changes theme; ← → F C in an open image; B P E H, [ ], F and Ctrl+Z / Ctrl+Y while inpainting).

The model you pick here applies only to Studio's own requests. Forge's dropdowns and settings are put back after each image.

## Incognito

Press the crossed-out eye at the top (or **Settings → Saving & privacy**) to switch it on. A violet frame, an **Incognito** badge and "Generate (incognito)" show it is on. What is on screen stays as it is when you switch it on or off.

- **Not kept:** new pictures are never auto-saved; they wait in Studio's own `unsaved\incognito` folder and are deleted when Studio closes (and again when it starts, in case it was killed). **Delete incognito pictures now** in Settings does it at once. Press Save on one to keep its file in your folder; the gallery forgets it when Studio closes. Settings you change, and in the browser the form, mode, layout, theme, filters and recent prompts, live in memory only. Switching off brings your settings and auto-save back exactly as they were; from then on, what is on screen is remembered again.
- **Still kept:** what you save yourself (presets, saved prompts, poses, folders, model types), and favorites or removals of pictures made before incognito.
- **Backups and CivitAI:** backups hold nothing from incognito (they are copies of what is kept on disk), and the daily check for new model versions is off while incognito. Importing pictures is off too.
- **Queue:** each job follows incognito as it is when that job starts.
- **Ends** when Studio closes. Reloading the page keeps it on, but the form comes back as it was before you switched it on.
- **Outside Studio:** a Forge that Studio starts doesn't write your last prompt to `params.txt` (one you start yourself does, unless it has `--no-prompt-history`; Settings → Saving & privacy says which). Forge's messages, with model and LoRA names and errors, stay in `logs\forge.log` until Forge starts again, in incognito too. The browser keeps the page's address in its history.

## Files

- `studio-data.json`: your presets, prompts, character cards, albums, settings (and your CivitAI API key, if you saved one), and gallery list. Back this up. Delete it to reset to `default-data.json`.
- `public/`: the page itself (`index.html`, `style.css`, `app.js`, `extensions.js` for the extension panels and scripts, `inpaint.js` for the start image and mask editor, `poses.js` for the pose library and pose tools, `pnginfo.js` for PNG Info, `civitai.js` for the CivitAI browser, `video.js` for Video mode and exports, `undo.js` for undo / redo, `recent.js` for the recent prompts list, `cards.js` for character cards, sheets and export / import, `prompttools.js` for LoRA chips and tag suggestions, `rename.mjs` for what follows a renamed model file, `errors.js` for the plain-words error messages, and `logo.png`). `civitai.mjs`: the server side of the CivitAI browser and its downloads. `models.mjs`: reads model file headers to tell their type. `tags.mjs`: the tag list for tag suggestions. `forge-proc.mjs`: starts, watches and stops Forge. `tools\`: the installer (`install.ps1`, run by `Install Forge Studio.bat`) and the script that makes the desktop shortcut. `Start Forge Studio.bat` starts Studio (`Forge Studio.vbs` only forwards desktop shortcuts made before v1.3). `backgrounds\`, `logs\`, `unsaved\` and `backups\` are made as needed: your background picture, the log files, pictures not saved yet, and the daily copies of `studio-data.json` (a backup holds your CivitAI API key too, like the data file). `model-cache.json`: those answers, so the next start is fast (safe to delete). `civitai-cache.json`: the model fingerprints and answers of the new-version check (safe to delete; the files are read again). `public/cull.js`: Cull's marks and undo. Layout choices, theme and the last view are remembered per browser, not in `studio-data.json`.
- `test.mjs`: `node test.mjs` checks file naming, how Forge's results are read, the model-folder guard for previews, how the inpaint mask is built, the pose slot helpers, how PNG Info maps a picture's settings, the CivitAI download guards (allowed hosts, safe file names), Video (frame counts, sizes, Wan file names, reading Forge's big answers, ffmpeg arguments), the model type reader (made-up headers), the undo steps, finding Forge's folder, character cards (putting a card into a prompt, drafts from presets, export / import, sheets), the gallery's Select tools (albums, export folder, Recycle Bin rules) and filters (also by character), LoRA chips and tag suggestions, the LoRA and prompt style checks, Vary's size, drafts, model previews, the recent prompts, and renaming model files (name rules, sidecars, clashes, undo on failure, what follows the new name), backups (names, which to drop, what a restore takes), Fix face's PNG text and same-picture check, Import's folder rules and PNG reader, Cull's marks and undo, Expand's canvas and mask, the tagger's tags as a prompt, and the CivitAI new-version check (with made-up answers, nothing sent).
- Studio reads Forge's `models\Lora` and `models\Stable-diffusion` for the browser. It writes there only when you press Download in CivitAI (new files only, into `Stable-diffusion`, `Lora`, `embeddings`, `VAE`, `ControlNet` or `ESRGAN`, and wildcards into the Dynamic Prompts extension's wildcards folder; unfinished downloads end in `.part` and are removed if cancelled), and when you press Rename in Settings → Models (that file and its info files, in their folder; Forge's own settings that name it are changed through Forge's API). Until you set Forge's folder, Studio uses the one Forge it finds in the usual places (see First run); if it finds none or several, set the folder in Settings → Forge (Studio checks that it holds `webui.bat` or `launch.py`; network folders are refused). Studio starts Forge from that folder too. A `FORGE_DIR` environment variable, if you set one yourself, still wins over the setting.
