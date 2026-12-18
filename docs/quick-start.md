# FrameWork local server

## Run the studio

Use Node.js 22 or newer. In the extracted folder, run `node scripts/serve.mjs` and open the address it prints. All runtime dependencies are included. A current desktop Chrome or Edge is recommended for video encoding.

Start with **Preview** to watch the eight-second sample. To create your own film, open the project name menu and choose **New project**. Upload an image, select it, type a camera direction such as “slow push in” and click **Generate**. Use the clapperboard on an image or clip to include it in the storyboard. Your first generated clip goes into an empty storyboard automatically.

For a quick sequence, press **S** on the canvas, choose **Use example** and click **Create 3 shots**. Use your own camera directions and images to change the film. Each line makes one editable shot.

The editor saves to this browser. **Save project file** stores a portable copy, including your imported media. Open the copy through **Import project file**. Use **Export** for a rendered MP4 or WebM.

**Depth Motion** uses a local depth model and camera presets for parallax. It animates a still or dissolves between two frames. It cannot generate new people, objects or actions. **Color Studio** crops a reference and applies a color look.

## Connect cloud providers

Copy `.env.example` to `.env` in this folder. Fill in only the settings you need. Restart the server after editing the file and open **Workspace settings → Model settings**.

| Setting | Use |
| --- | --- |
| `GEMINI_API_KEY` | [Google AI](https://aistudio.google.com/api-keys) for Omni Flash video or Nano Banana 3 images |
| `RUNWAYML_API_SECRET` | [Runway API](https://dev.runwayml.com/) for Gen-4.5 video |
| `HF_TOKEN` | [Hugging Face](https://huggingface.co/settings/tokens) token with Inference Providers permission for Wan 2.2 video via fal |
| `OPENAI_API_KEY` | [OpenAI](https://platform.openai.com/api-keys) for GPT Image 2.6 Flare and Sunburst |
| `FRAMEWORK_PROXY` | One SOCKS5, SOCKS5H, HTTP or HTTPS proxy for all cloud providers, for example `socks5://127.0.0.1:1080` |

Choose **Test proxy** under **Proxy** to check reachability. If you configure a proxy, FrameWork stops failed requests without switching to a direct connection. Remove the variable and restart to connect directly. Provider websites opened in a separate browser use that browser’s own settings.

Generation sends your prompt, shot settings and selected references to the chosen provider after confirmation. Charges may apply even if you cancel after submission. To work with an existing web plan, choose **Model → Use a web subscription** and import the result from the provider’s site.

The [Mac app](https://github.com/flazedude/framework/releases/latest/download/FrameWork.dmg) includes an encrypted key manager and ChatGPT plan sign-in for shot lists. See the [account and billing guide](https://github.com/flazedude/framework/blob/main/docs/connections.md) for details.

Keep the server folder private once it contains a key. The server listens on this computer only. For static hosting, publish only the contents of `dist`. Static hosting supports the local editing tools.
