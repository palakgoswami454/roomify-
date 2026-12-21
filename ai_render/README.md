# AI room render

Redraws a room photo with the furniture from a Roomify plan. It uses Stable
Diffusion XL with a depth ControlNet, so the walls, window and camera angle
stay the same while the furniture changes. It can clear the existing furniture
first: OWL-ViT finds it and SDXL inpainting paints those areas as empty room.

The result is an **AI concept render**: it shows furniture *like* the pieces in
the plan (same type, colour and style), not the exact products.

## Run it on Google Colab (free GPU)

1. Open `roomify_render_colab.ipynb` in Google Colab. On GitHub, open the file,
   then use the "Open in Colab" browser extension, or in Colab choose
   **File > Open notebook > GitHub** and paste your repo's address.
2. **Runtime > Change runtime type > T4 GPU**, then **Save**.
3. **Runtime > Run all**. The first run downloads about 8 GB of models (5 to 10 minutes).
4. The last cell prints an address like `https://quiet-river-1234.trycloudflare.com`
   and then says the models are ready.
5. In Roomify: **Your design > See it in your room**, paste the address,
   **Check connection**, then **Draw my room**. Each picture takes about 30 to 60 seconds.

Keep the Colab tab open while you use it. The address changes every time the
notebook restarts. Colab's free GPU time is limited per day.

## Try the flow without a GPU

```bash
python ai_render/render_server.py --fake
```

Then use `http://localhost:8100` as the address. The preview server returns a
tinted copy of your photo, which is enough to check the app's flow.

## Files

| File | What it is |
|---|---|
| `render_server.py` | The render API (`/health`, `/render`). `--fake` for preview mode |
| `roomify_render_colab.ipynb` | Colab notebook: installs packages, starts the server and a free Cloudflare tunnel |
| `build_notebook.py` | Rebuilds the notebook from `render_server.py`. Run it after editing the server |

Models used: `stabilityai/stable-diffusion-xl-base-1.0`,
`diffusers/controlnet-depth-sdxl-1.0-small`, `madebyollin/sdxl-vae-fp16-fix`,
`depth-anything/Depth-Anything-V2-Small-hf`, `google/owlvit-base-patch32`.
Change them with the `RENDER_*_MODEL` environment variables at the top of
`render_server.py`.
