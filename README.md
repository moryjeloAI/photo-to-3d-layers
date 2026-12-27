# Layer Explode Studio

Turn one photo into separate layers with depth, look at them as a 3D stack, and download them for
web parallax, video or Photoshop.

![The desert sample in Exploded view](docs/exploded.jpg)

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. The sample scenes work straight away, without a key.

To run the production build instead (macOS or Linux):

```bash
npm run build
NODE_ENV=production npm start
```

## Add an AI key

Splitting your own photos uses Google's Gemini image models. You need a
[Gemini API key](https://aistudio.google.com/apikey) with billing enabled; Google charges for each
image it returns, and one photo usually returns 3 to 6. There are two ways to add the key:

- **In the app:** choose **Add API key** at the top right. The key is saved only in that browser and
  sent to this app's server with each AI request. It takes priority over the server key.
- **On the server:** copy `.env.example` to `.env` and set `GEMINI_API_KEY`. `.env` is ignored by Git.

If you put the app online with a server key, anyone who can open it can spend from that key. Leave
the server key out, or put the app behind a login. Always use HTTPS.

## Use it

1. Choose **Upload**, or drop or paste a photo.
2. Choose **Explode image**.
3. Press **Space** to switch between Front and Exploded views.
4. Choose **Export** to download every visible layer as a transparent PNG in a ZIP. Each PNG has the
   same size as the photo, so the layers line up. To save a single layer, use its **⋯** menu.

The Export tab also has a layered PSD, a web embed, video and more. Press **?** for all shortcuts.

Layers are generated at up to 2K and then scaled to your photo's size, so layers from a larger photo
are softer than the original.

## Develop

```bash
npm run lint   # type check
npm test       # unit tests
```

| Path | What it does |
| --- | --- |
| `server.ts` | Serves the app and calls Gemini |
| `src/ai/` | Photo splitting, key handling and model list |
| `src/three/` | The 3D stage and lighting |
| `src/export/` | PNG, PSD, video, web embed and GLB exports |
| `src/samples/` | Sample scenes, drawn in code |

Model names are listed in both `server.ts` and `src/ai/models.ts`. If the first model fails, the next
one is tried.
