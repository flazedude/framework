<img src="assets/mark.svg" width="46" height="46" alt="">

# FrameWork

A canvas for making short films. Connect a prompt and reference frames, generate alternate takes, then assemble a cut in **Storyboard**. The sample project, **The Last Signal**, opens with two shots, three original stills, and a synthesized score.

[Download the offline editor](https://github.com/flazedude/framework/releases/latest/download/FrameWork.html) · [Sample film](https://github.com/flazedude/framework/releases/latest/download/The-Last-Signal.mp4) · [All downloads](https://github.com/flazedude/framework/releases/latest)

![The FrameWork canvas connecting a prompt and a mountain reference to a keyframe and an eclipse video](docs/canvas.png)

## Get started

- **Offline editor.** Open the downloaded `FrameWork.html` in a recent desktop Chrome or Edge. The depth model, music, typeface and editor are all inside. The first opening can take a few seconds.
- **Optional cloud generation.** Extract [FrameWork.zip](https://github.com/flazedude/framework/releases/latest/download/FrameWork.zip), open a terminal in that folder, and run `node scripts/serve.mjs` with Node.js 22 or newer. Open the printed address. This package needs no dependency installation. Follow the [quick start](docs/quick-start.md) to connect a Google key.
- **Source checkout.** With Node.js 22 or newer, run `npm ci` and `npm run dev`. Open [the local studio](http://127.0.0.1:5173/). The server rebuilds when source files change. Refresh the browser to see the new build. Run `npm run package` to build the editor and ZIP files in `exports/`.

## Make a first cut

1. Click **Preview** to watch the eight-second sample. Open the project name menu and use **New project** for a blank canvas. You can also duplicate the sample.
2. Press **S** or use **+ → Build a shot list**. Enter one direction per line. **Use example** fills in the following three shots.

   ```text
   3s Pan right over the highlands at dawn
   4s Slowly push in on the explorer
   5s Pull back from the eclipse
   ```

3. Choose an image for each line, or use **Add images** to provide your own. **Create 3 shots** appends a 12-second sequence to the storyboard and creates corresponding nodes on the canvas. Undo reverts the entire addition. Omit the duration for a five-second shot. A list accepts up to 12 lines with durations from 3 to 15 whole seconds.
4. Select a shot in **Storyboard** to set its timing, framing, color, transition and caption. Drag shots to rearrange them or use the move arrows. Add a soundtrack and balance its volume against clip audio.
5. **Export** renders a landscape, portrait or square movie in the browser. Choose MP4 with H.264 and AAC, or WebM with VP9 and Opus. Export supports 540p, 720p and 1080p at 24 or 30 fps. Available encoders depend on your browser. Keep the window open until the download starts.

## Work one shot at a time

Drag in a photo, paste an image or use **Asset library**. Select the image, enter a direction such as “slow orbit in cool light” and choose **Generate**. Add an end frame for a dissolve. A new video enters an empty storyboard automatically. Use the clapperboard button on other nodes to add them to the cut.

To branch the scene, drag an output dot to a new location and choose a node type. Click a connection to remove it. Generating on a video node adds a take. Its version menu lets you return to an earlier take. Use the plus on a finished video or **Use last frame** to make a still for the next shot.

The storyboard follows a linked node when its take changes. Duplicating a storyboard shot creates an independent copy. Removing the node preserves its existing shot in the cut. **Find on canvas** returns to a shot's inputs.

Use **F** to frame the graph, **H** to pan, **V** to select, **Shift** and drag to select several nodes, and **?** to see shortcuts. The project menu includes undo and redo on smaller screens.

## What runs where

| Tool | Input and result | Where it runs |
| --- | --- | --- |
| Depth Motion | One or two images, estimated depth and a moving 3D camera. The second frame adds a dissolve. | Local browser worker and WebGL 2 |
| Color Studio | Crop and color a reference image | Local browser |
| [Omni Flash](https://aistudio.google.com/docs/omni) | Generate video with a prompt and optional reference frames | Google, through the local server |
| [Nano Banana 3](https://aistudio.google.com/docs/image-generation) | Create a new image from text and optional references | Google, through the local server |

Depth Motion uses [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) with ONNX Runtime Web. It recognizes movement and color keywords or accepts explicit settings. It cannot invent scenery, animate people, or synthesize action. WebGL 2 enables depth parallax. The fallback uses a flat camera move. The sample ships with precomputed depth maps. New images are processed locally when you generate a moving take.

To enable the cloud options, put `GEMINI_API_KEY` in a private `.env` file alongside `package.json`, restart the local server and check **Model settings**. Each request requires confirmation. A confirmed generation sends the prompt, settings and up to two JPEG references to Google. Requests use [stateless Interactions](https://aistudio.google.com/docs/interactions-overview) with `store: false`. Provider data policies and charges may still apply. Canceling stops the local request and may not stop work already accepted by the provider.

## Storage and limits

- Projects autosave to this browser's IndexedDB. A file opened from disk and a local web address can have separate workspaces. Use **Save project file** and **Import project file** to transfer your work. Imports open as a new project.
- A `.framework` file includes the project, settings, uploaded media, generated media and depth maps. Built-in sample assets are referenced by ID. Back up important work before clearing browser storage or changing browsers.
- The editor accepts images, video and audio that your browser can decode. Individual uploads can be up to 150 MiB. Large images are reduced to 2,560 pixels on the longest side. A portable project has a 512 MiB limit. Export, playback and import use memory proportional to media size. The editor is intended for short cuts.
- The avatar is a local display name. There is no account service, sharing link or cross-device sync. The optional Node server listens only on the local machine. For static hosting, publish only `dist/`. Keep server configuration and credentials private.

## Build and verify

| Command | Result |
| --- | --- |
| `npm run typecheck` | Checks the TypeScript editor |
| `npm test` | Runs model, history, archive, sequence, provider and local server tests without provider calls |
| `npm run build` | Generates the static application and `dist/NOTICE.txt` |
| `npm start` | Starts the loopback server, building first if needed in a source checkout |
| `npm run package` | Creates the standalone editor, bundled local server and editable source ZIP |
| `npm run test:studio` | Builds the release and exercises interactive layouts, offline depth estimation, both encoders, project portability and simulated Google generation in Chromium |

The browser suite uses Playwright Core and a Chromium executable. Set `CHROMIUM_PATH` if it is not in a standard location. The tests write screenshots and rendered files in `tmp/qa/`. FFmpeg and FFprobe check real exports for motion, dimensions, duration, audio and codec. The suite uses simulated Google responses and never requires a paid key.

The canvas is an original interpretation of the node-based filmmaking workflow in [LibTV](https://www.libtv.com/). See the [artwork and prompts](docs/film-art.md), the [score generator](scripts/score.mjs), the [depth preprocessing script](scripts/film-depth.mjs) and the [notices script](scripts/notices.mjs) for asset provenance and bundled dependency information.
