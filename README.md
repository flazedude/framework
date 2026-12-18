<img src="assets/mark.svg" width="46" height="46" alt="">

# FrameWork

A canvas for making short films. Connect a prompt and reference frames, generate alternate takes, then assemble a cut in **Storyboard**. The sample project, **The Last Signal**, opens with two shots, three original stills, and a synthesized score.

**[Download FrameWork for Mac](https://github.com/flazedude/framework/releases/latest/download/FrameWork.dmg)** · [Offline editor](https://github.com/flazedude/framework/releases/latest/download/FrameWork.html) · [Sample film](https://github.com/flazedude/framework/releases/latest/download/The-Last-Signal.mp4) · [All downloads](https://github.com/flazedude/framework/releases/latest)

![The FrameWork canvas connecting a prompt and a mountain reference to a keyframe and an eclipse video](docs/canvas.png)

## Install on a Mac

1. Open [FrameWork.dmg](https://github.com/flazedude/framework/releases/latest/download/FrameWork.dmg) and drag **FrameWork** to **Applications**. Eject the disk image and open the app. This universal build supports Apple Silicon and Intel and requires macOS 13 or newer.
2. The app has an ad hoc signature and has not been notarized by Apple. If macOS blocks the first launch, review [Apple’s instructions](https://support.apple.com/en-us/102445). Only if you trust the download, open **System Settings → Privacy & Security → Open Anyway** after trying to launch it. The release includes [SHA-256 checksums](https://github.com/flazedude/framework/releases/latest/download/SHA256SUMS.txt).
3. Start offline or press **⌘,** to open **Model settings**. Use **Proxy** to route all in-app cloud requests, **Subscriptions** to connect an eligible plan, and **Models** to enter API keys. See the [account and proxy guide](docs/connections.md) for supported services, billing and network settings.

## Other ways to run FrameWork

- **Offline editor.** Open the downloaded [FrameWork.html](https://github.com/flazedude/framework/releases/latest/download/FrameWork.html) in a recent desktop Chrome or Edge. The depth model, music, typeface and editor are all inside. The first opening can take a few seconds.
- **Local server.** Extract [FrameWork.zip](https://github.com/flazedude/framework/releases/latest/download/FrameWork.zip), open a terminal in that folder and run `node scripts/serve.mjs` with Node.js 22 or newer. Open the printed address. The server includes its dependencies. Follow the [quick start](docs/quick-start.md) to configure provider keys and a proxy.
- **Source checkout.** Run `npm ci` and `npm run dev` with Node.js 22 or newer. Open [the local studio](http://127.0.0.1:5173/). The server rebuilds when source files change. Refresh the browser to see the new build.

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
5. **Export** renders a landscape, portrait or square movie on your device. Choose MP4 with H.264 and AAC, or WebM with VP9 and Opus. Export supports 540p, 720p and 1080p at 24 or 30 fps. Available encoders depend on your device. Keep the window open until the file is ready to save.

## Work one shot at a time

Drag in a photo, paste an image or use **Asset library**. Select the image, enter a direction such as “slow orbit in cool light” and choose **Generate**. Add an end frame for a dissolve. A new video enters an empty storyboard automatically. Use the clapperboard button on other nodes to add them to the cut.

To branch the scene, drag an output dot to a new location and choose a node type. Click a connection to remove it. Generating on a video node adds a take. Its version menu lets you return to an earlier take. Use the plus on a finished video or **Use last frame** to make a still for the next shot.

The storyboard follows a linked node when its take changes. Duplicating a storyboard shot creates an independent copy. Removing the node preserves its existing shot in the cut. **Find on canvas** returns to a shot's inputs.

Use **F** to frame the graph, **H** to pan, **V** to select, **Shift** and drag to select several nodes, and **?** to see shortcuts. The project menu includes undo and redo on smaller screens.

## What runs where

| Tool | Input and result | Where it runs |
| --- | --- | --- |
| Depth Motion | Animate a still with depth parallax or dissolve between two images | Local worker and WebGL 2 |
| Color Studio | Crop and color a reference image | Local |
| [ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) | Draft an editable shot list from a brief | ChatGPT plan on Mac |
| [Omni Flash](https://aistudio.google.com/docs/omni) | Generate video with sound from text and up to two images | Google AI |
| [Nano Banana 3](https://aistudio.google.com/docs/image-generation) | Create an image from text and optional references | Google AI |
| [Gen-4.5](https://docs.dev.runwayml.com/api/) | Create a video from text or a start frame | Runway API |
| [Wan 2.2](https://fal.ai/models/fal-ai/wan/v2.2-a14b/image-to-video/api) | Create a video from text or a start frame | Hugging Face Inference Providers via fal |
| [GPT Image 2.6](https://developers.openai.com/api/reference/resources/images/methods/generate) | Generate or edit keyframes with Flare or Sunburst | OpenAI Images API |

Depth Motion uses [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) with ONNX Runtime Web. It recognizes movement and color keywords or accepts explicit settings. It cannot invent scenery, animate people, or synthesize action. WebGL 2 enables depth parallax. The fallback uses a flat camera move. The sample ships with precomputed depth maps. New images are processed locally when you generate a moving take.

Review the provider, route, inputs and billing before confirming cloud generation. A confirmed request sends the prompt, settings and selected JPEG references to the chosen service. Canceling stops the local request. A provider may continue and bill for an accepted job. See [Connections](docs/connections.md) for details, including how to use a web subscription and import the result.

## Storage and limits

- Projects autosave in local IndexedDB. The Mac app, a downloaded HTML file and a local server each have their own workspace. Use **Save project file** and **Import project file** to transfer your work. Imports open as a new project.
- A `.framework` file includes the project, shot settings, uploaded media, generated media and depth maps. Connection settings, tokens and API keys stay outside the project. Built-in sample assets are referenced by ID. Back up important work before clearing browser storage or changing browsers.
- The editor accepts images, video and audio that your browser can decode. Individual uploads can be up to 150 MiB. Large images are reduced to 2,560 pixels on the longest side. A portable project has a 512 MiB limit. Export, playback and import use memory proportional to media size. The editor is intended for short cuts.
- The avatar is a local display name. Projects stay local, even when you connect a cloud account. The optional Node server listens only on the local machine. For static hosting, publish only `dist/`. Keep server configuration and credentials private.

## Build and verify

| Command | Result |
| --- | --- |
| `npm run typecheck` | Checks the TypeScript editor |
| `npm test` | Tests editing, archives, providers, OAuth, encrypted storage and real loopback TLS proxy tunnels |
| `npm run build` | Generates the static application and `dist/NOTICE.txt` |
| `npm start` | Starts the loopback server, building first if needed in a source checkout |
| `npm run package` | Creates the standalone editor, bundled local server and editable source ZIP |
| `npm run test:studio` | Builds the release and exercises interactive layouts, offline depth estimation, both encoders, project portability and simulated provider workflows in Chromium |
| `npm run mac` | Builds a universal Mac app and a drag-to-install DMG on macOS |

The browser suite uses Playwright Core and a Chromium executable. Set `CHROMIUM_PATH` if it is not in a standard location. The tests write screenshots and rendered files in `tmp/qa/`. FFmpeg and FFprobe check real exports for motion, dimensions, duration, audio and codec. The suite uses simulated provider responses and requires no paid accounts. OpenSSL enables the authenticated tunnel test.

### Build the macOS release

On macOS with Xcode Command Line Tools, Node.js 24 and Python 3.13, run the following from the source root.

```sh
npm ci
npm ci --prefix desktop --ignore-scripts
python3 -m venv tmp/dmg-tools
source tmp/dmg-tools/bin/activate
python -m pip install dmgbuild==2.0.0
npm run mac
bash desktop/verify-mac.sh
```

The result is `exports/FrameWork.dmg`. The [manual macOS workflow](.github/workflows/macos.yml) builds one image and tests a copy installed from it on Apple Silicon and Intel macOS 15 runners. Verification uses a temporary profile with dummy credentials. It checks the disk image, signature, two architectures, proxy handling, restart, local depth estimation and MP4 rendering.

The canvas is an original interpretation of the node-based filmmaking workflow in [LibTV](https://www.libtv.com/). See the [artwork and prompts](docs/film-art.md), the [score generator](scripts/score.mjs), the [depth preprocessing script](scripts/film-depth.mjs) and the [notices script](scripts/notices.mjs) for asset provenance and bundled dependency information.
