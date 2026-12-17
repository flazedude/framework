# FrameWork

## Run the studio

Use Node.js 22 or newer. In this folder run `node scripts/serve.mjs` and open the address it prints. All runtime dependencies are included.

Start with **Preview** to watch the eight-second sample. To create your own film, open the project name menu and choose **New project**. Upload an image, select it, type a camera direction such as “slow push in” and click **Generate**. Use the clapperboard on an image or clip to include it in the storyboard. Your first generated clip goes into an empty storyboard automatically.

For a quick sequence, press **S** on the canvas, choose **Use example** and click **Create 3 shots**. Use your own camera directions and images to change the film. Each line makes one editable shot.

The editor saves to this browser. **Save project file** stores a portable copy, including your imported media. Open the copy through **Import project file**. Use **Export** for a rendered MP4 or WebM. A recent desktop Chrome or Edge is recommended for video encoding.

## Optional Google models

Copy `.env.example` to `.env` in this folder. Set `GEMINI_API_KEY` there, then restart the server. Pick [Omni Flash](https://aistudio.google.com/docs/omni) for generated video or [Nano Banana 3](https://aistudio.google.com/docs/image-generation) for images. Generation sends your prompt and selected frames to Google after confirmation. Provider charges may apply.

Keep this folder private once it contains a key. The server binds to this computer only. Only the contents of `dist` are intended for use as static web files. Static hosting supports local tools without the Google connection.

**Depth Motion** uses a local depth model and camera presets for parallax. It animates a still or dissolves between two frames. It cannot generate new people, objects or actions. **Color Studio** crops a reference and applies a color look.
