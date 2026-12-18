# Connect your models

On a Mac, press **⌘,** or choose **FrameWork → Model Settings**. You can also click the workspace avatar and choose **Model settings**. If you use a proxy, set it up before connecting accounts. The editor, Depth Motion, Color Studio, storyboard and export all work offline.

## Route in-app requests through a proxy

1. Open **Proxy** and paste one proxy URL. FrameWork accepts SOCKS5, SOCKS5H, HTTP CONNECT and HTTPS CONNECT.
2. Select **Test proxy** to check Google AI, Runway, Hugging Face, OpenAI and ChatGPT. This checks connectivity without sending API credentials, film ideas or reference frames. A reachable service can still require account access or credits.
3. Choose **Save and enable**. Check the route shown when you confirm a generation or draft a shot list. If the proxy stops working, cloud requests fail without falling back to a direct connection.
4. Use the switch to turn routing off while keeping the saved URL. **Remove proxy** deletes the setting. Both choices restore direct connections.

| Example address | Use |
| --- | --- |
| `socks5://127.0.0.1:1080` | Local SOCKS5 service |
| `socks5h://user:password@proxy.example:1080` | SOCKS5 with a username and password |
| `http://127.0.0.1:8080` | Local HTTP CONNECT proxy |
| `https://proxy.example:8443` | CONNECT over TLS |

Use the host and port supplied by your proxy service. The URL identifies a running proxy server. Configuration files, PAC URLs and subscription feeds are unsupported. Percent-encode special characters in the username and password, for example `%40` for `@`. The saved address hides credentials. Both SOCKS5 spellings resolve provider hostnames at the proxy, so the saved address appears as `socks5h://`.

The proxy covers requests from FrameWork to cloud models, key checks, ChatGPT token exchange and renewal, model discovery, job polling and media downloads. Providers still receive your submitted content. A proxy can see destination hosts. Use a trusted proxy, especially when authentication to the proxy itself is unencrypted. Provider connections use HTTPS with certificate verification.

The sign-in page and provider websites open in your normal browser and follow its network settings. Configure that browser separately if you want those pages to use a proxy too. Let it reach the local `127.0.0.1` sign-in callback.

![Proxy settings with an example local SOCKS5 endpoint and the routing switch enabled](proxy.png)

## Use a subscription

**Subscriptions** shows ways to use an existing account. Access and available credits depend on the provider, plan and region. Check your balance and spending limits before generating.

![Subscriptions in FrameWork, with ChatGPT sign-in, plan credit choices and the web workflow](subscriptions.png)

### ChatGPT shot planning

1. Select **Continue with ChatGPT**. Sign in through your system browser and allow plan usage for FrameWork. The Mac app listens on a temporary loopback port during sign-in.
2. Select **Build a shot list**. You can also press **S** on the canvas and choose **Draft with ChatGPT**. Enter a film idea and choose from the models available to the selected account.
3. Select **Draft shots**. This uses the account’s plan allowance or credits. FrameWork sends the brief and formatting instructions to OpenAI. Project media stays local during planning.
4. Edit the lines, choose a still for each and create the shots. This step uses local Depth Motion. You can then select individual shots and generate cloud takes if you want.

Switch between saved accounts in **Subscriptions**. Use **Manage usage** to review [plan limits](https://chatgpt.com/settings/usage), **Reconnect** to renew permissions or **Sign out** to clear that account’s credentials. The local account label and registration remain for sign-in. If revocation cannot be confirmed, disconnect FrameWork in ChatGPT settings as well.

[Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) supports eligible text requests. [Plan access excludes image generation](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations). Use a separate OpenAI API key for GPT Image, or the web workflow for ChatGPT Images. [OpenAI retired Sora and the Videos API](https://developers.openai.com/api/docs/guides/video-generation) on September 24, 2026.

### Provider credits and API keys

Under **Models**, open a provider, paste its key, choose **Test key** and then **Save key**. A successful key check verifies access to the provider’s account or model-list endpoint. Individual models may require additional access. **Remove key** deletes a saved key from this Mac.

| Provider | What to connect | How usage works |
| --- | --- | --- |
| Google AI | [Gemini API key](https://aistudio.google.com/api-keys) for Omni Flash video and Nano Banana 3 images | Eligible Google AI Pro and Ultra subscribers can [claim developer credits in AI Studio](https://blog.google/innovation-and-ai/technology/developers-tools/google-cloud-credits-gdp-ai-studio/). Check billing and any prepayment requirement for the key’s project. |
| Hugging Face | [Token](https://huggingface.co/settings/tokens) with the permission to make Inference Providers calls for Wan 2.2 | Hugging Face routes generation to fal. [Eligible monthly credits](https://huggingface.co/docs/inference-providers/en/pricing) apply automatically, including PRO credits. Additional usage may be billed. |
| Runway | [Developer key](https://dev.runwayml.com/) for Gen-4.5 | [Runway API credits](https://help.runwayml.com/hc/en-us/articles/15124877443219-How-do-credits-work) are separate from the credits on a Runway web subscription. |
| OpenAI | [API key](https://platform.openai.com/api-keys) for GPT Image 2.6 Flare or Sunburst | The Images API uses API billing. Eligible subscribers can [claim API grants](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions) and use a key from the linked organization. |

Choose a model on the canvas, enter a prompt and review the references in the composer. Runway and Wan accept one optional start frame. Google and GPT Image accept up to two references in FrameWork. Confirming a generation sends the prompt, shot settings and selected JPEG images to the provider. Canceling stops FrameWork from waiting. Check the provider’s dashboard before retrying because accepted jobs can still finish and incur charges.

### Use a web subscription

Choose **Model → Use a web subscription** on the canvas. Pick Google Flow, Runway or ChatGPT Images, copy the prompt and save the references you need. Open the linked site, generate with your own account and download the finished media. In FrameWork, choose **Import result** and select the file. This is a manual workflow. FrameWork never requests the password or browser cookies for those websites.

## Storage and other editions

On Mac, FrameWork stores API keys, proxy settings and ChatGPT credentials in an encrypted file named `connections.enc` under the app’s data directory. The encryption key is protected by [macOS Keychain through Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage). If settings are locked, unlock Keychain and reopen the app. App updates may trigger a new Keychain access prompt. Only grant access to an app you trust.

Project files exclude connection settings and credentials. Keep credentials out of prompts, captions, media and any files you share. The [local server edition](quick-start.md) reads keys and a proxy from its private environment. Direct ChatGPT plan sign-in is available in the Mac app. The standalone HTML edition runs local models and can hand off prompts to a website.
