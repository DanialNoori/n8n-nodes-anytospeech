# n8n-nodes-anytospeech

[AnyToSpeech](https://anytospeech.com) for [n8n](https://n8n.io): text to speech in 1,000+ voices, multi-speaker dialogue, documents and subtitles to audio, two-host podcasts, transcription, translation, music and sound effects.

## Install

In n8n: **Settings → Community Nodes → Install** and enter `n8n-nodes-anytospeech`.

## Credentials

1. Sign in at [anytospeech.com/integrations](https://anytospeech.com/integrations) and create an **integration key** (starts with `ats_`).
2. In n8n, add an **AnyToSpeech API** credential and paste the key.

Usage comes out of your AnyToSpeech plan's credits. Paid plans include [commercial use](https://anytospeech.com/commercial-use) of everything you generate.

## Operations

| Resource | Operations |
|---|---|
| Speech | Generate, Multi-Speaker, From Document (PDF/DOCX/PPTX/TXT), From Subtitles (SRT/VTT) |
| Podcast | Generate (from a topic or your script) |
| Transcription | Create (waits for the transcript by default), Get |
| Translation | Translate Text |
| Music | Generate |
| Sound Effect | Generate |
| Voice | Search |
| Job | Get |
| Account | Get Usage |

Audio operations return the file URL and, by default, download the audio into the item's binary field (`data`), ready for Google Drive, S3, Telegram, YouTube or email nodes.

Text can carry performance cues that are performed, not read aloud: `[excited]`, `[whispering]`, `[laugh]`, `[pause]`.

Each item gets an idempotency key, so an n8n retry never charges you twice for the same item. The node also works as an AI Agent tool.

## Example: blog post to podcast episode

RSS Feed Trigger → AnyToSpeech (Podcast → Generate, topic = article text) → Google Drive (upload `data`).

## Development

```bash
npm ci
npm run lint
npm run build
```

Releases are published from GitHub Actions with npm provenance (see `.github/workflows/publish.yml`): push a version tag such as `0.1.1`.

## License

MIT
