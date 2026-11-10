# Troubleshooting Repartee

## AI connection

Open **Settings → Manage AI connection → Connection details**. Check the model ID and HTTPS base URL. Under **Advanced endpoint settings**, enter the base URL without `/chat/completions`. Tap **Save connection** to keep changes without an inference request. **Run connection test** sends one short sample request, which your provider may charge for.

Draft help, practice, and recaps become available after you tap **Allow sending my text** for the saved endpoint. Use **Stop sharing text** to turn that permission off while keeping the connection. You can still run the synthetic connection test with sharing off.

| What you see | What to try |
| --- | --- |
| Access rejected | Check the API key, model access, and project permissions with the provider. Use the key for the saved HTTPS destination. |
| Endpoint or model unavailable | Check the base URL and copy the exact model ID from the provider. For an outage, check the provider’s status page before retrying. |
| Private AI requests are unavailable | Relaunch Repartee to retry cache cleanup. If you are using an older development client, install a current native build. |
| Request parameter rejected | If the endpoint rejects `max_completion_tokens`, turn on **Use legacy token limit**. If it rejects `max_tokens`, turn that setting off. For a JSON-only endpoint, turn off **Stream replies**. Run the connection test again after a change. |
| Rate limit | Wait before sending another request. Follow any retry delay shown by the provider. |
| Quota or billing limit | Check the provider’s credit balance, usage allowance, and project or account spend limits. Restore access before retrying. |
| Request timed out | Check your network and the provider’s status. Try again when both are available. The provider may have processed the first request. |
| Endpoint reached (HTTP 200) with a reply warning | The endpoint responded and the connection details were saved. The rest of the message explains why the test could not verify a text reply. Check that the model returns assistant text through Chat Completions. If the warning is about a streaming frame, try with **Stream replies** off. |
| Model context limit reached | For draft help, shorten the goal or answer or leave reference notes out. For practice, end the paused session and start another with a shorter brief, fewer notes, or a model with a larger context window. |

The provider can use the same HTTP status for a rate limit and a billing limit. **AI usage and diagnostics** shows the status and Repartee’s classification when available. [OpenAI API error guide](https://developers.openai.com/api/docs/guides/error-codes)

To rotate a key, replace it in **Connection details** and tap **Save connection**. If loading fails, unlock the iPhone and tap **Retry loading saved connection**. If the key is missing, the form keeps the saved URL, model, and request options. Enter the replacement key and save. To remove the connection from this iPhone, use **Disconnect AI endpoint**. Revoke a key through the provider if you want to stop it working elsewhere.

## Drafts, practice, and recaps

- If **Could not get draft help** appears, your saved draft remains available. Edit it manually or retry after addressing the connection or input error.
- When a practice reply fails, the session pauses. **Resume** checks the original endpoint and model and waits for you to speak. Use **End** to keep the interrupted session if you cannot resume. If local saving fails after audio stops, tap **Retry saving session**.
- If **Generate recap** is available, it can retry using the retained transcript or the temporary conversation text. With transcript saving off, the app can use available text for up to five minutes after the session ends while the process remains open. **Recap source unavailable** means the app has insufficient source text. Open the agent to start a new conversation.

## Local data and voice

- Open **Settings → Privacy and data** to review what stays on the iPhone, what the AI provider receives, and how to remove saved data.
- If startup shows **Could not open local data**, tap **Try again**. Keep the existing app installed to preserve its on-device library.
- If **Local reset needs attention** appears after you choose to delete all data, unlock the iPhone and tap **Retry local reset**. Repartee finishes clearing the saved connection and device alerts before opening the empty library.
- If iOS blocks microphone or speech recognition access, tap **Open iOS Settings** in practice setup to review both permissions. Spoken practice requires on-device English recognition and an English playback voice. If they are unavailable, typed agent setup and saved history remain accessible.
