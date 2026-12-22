# AI room render

Draws the furniture from a Roomify floor plan into a photo of the room, at its
real size and position, in perspective. **The room itself stays exactly as
photographed:** only the inside of each piece's outline is painted, and windows,
doors and the ceiling are never touched.

The pieces are AI drawings of furniture like the products in the plan (same
type, colour, material and style), not photos of the exact products.

## How it works

1. **Segmentation.** SegFormer (ADE20K) labels the photo: wall, floor, ceiling,
   windows, doors, furniture. Windows, doors and the ceiling become a protected mask.
2. **Camera from the floor shape** (`room_geometry.py`). The user lines up four
   points with the floor: the two back corners and a point on each side wall's
   floor edge (SegFormer's floor mask gives a first guess). Assuming a typical
   phone camera field of view (65° across the long side):
   * the side edges meet at a vanishing point: the direction into the room
   * the back edge lies in a plane through the camera; the wall direction is
     perpendicular to the first direction inside that plane
   * their cross product is the floor's normal, and the back wall's real length
     (from the floor plan) sets the scale in cm
   That gives the camera's height and distance from the back wall, which the
   site shows as a sanity check.
3. **Projection.** Each piece's 3D box (footprint from the floor plan, real
   height) is projected into the photo; its outline is the convex hull.
   Pieces behind the camera, outside the photo or tiny are skipped and listed.
4. **Clearing (optional).** LaMa erases the furniture already in the photo
   (never the protected areas).
5. **Painting.** Pieces are painted rugs first, then back to front, each with
   SDXL inpainting on a crop around its outline, and blended back inside the
   outline only (a few pixels of soft edge for shadows). Everything else is
   the original photo, pixel for pixel.

Pictures take about 15 to 25 seconds per piece on a T4, longer than a tunnel
lets one request stay open, so they run as jobs that the site polls.

## Run it on Google Colab (free GPU)

1. Open the notebook in Colab:
   https://colab.research.google.com/github/palakgoswami454/roomify-/blob/main/ai_render/roomify_render_colab.ipynb
2. **Runtime > Change runtime type > T4 GPU**, then **Save**.
3. **Runtime > Run all**. The first run downloads about 7.5 GB of models (5 to 10 minutes).
4. The last cell prints an address like `https://quiet-river-1234.trycloudflare.com`
   and then says the models are ready.
5. In Roomify: **Your design > See it in your room**, paste the address, **Connect**.
   Pick the wall your photo faces, check the floor shape, look at the layout
   options' placement previews, then **Draw** the ones you like.

Keep the Colab tab open while you use it. The address changes every time the
notebook restarts. Colab's free GPU time is limited per day.

## Try it without a GPU

```bash
python ai_render/render_server.py --fake
```

Use `http://localhost:8100` as the address. Everything works except the AI:
pieces are drawn as flat coloured shapes, which is enough to check placement.

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | `ready`, `loading` or `error`, and the mode (`sdxl` or `fake`) |
| POST | `/analyze` | Guess the floor shape from the photo |
| POST | `/preview` | Where each piece goes, drawn on the photo, plus the camera estimate (no AI, instant) |
| POST | `/jobs` | Start a picture; returns a job id |
| GET | `/jobs/{id}` | Progress, then the picture, placement guide, placed and skipped pieces |

## Files

| File | What it is |
|---|---|
| `render_server.py` | The render API. `--fake` for preview mode |
| `room_geometry.py` | Camera from the floor shape, plan to photo projection, outlines, guide drawing, floor-shape guess |
| `roomify_render_colab.ipynb` | Colab notebook: installs packages, writes both files, starts the server and a free Cloudflare tunnel |
| `build_notebook.py` | Rebuilds the notebook. Run it after editing either Python file |
| `tests/` | Geometry tests with a synthetic camera; server tests in preview mode and with stand-in models |

Models: `nvidia/segformer-b5-finetuned-ade-640-640`,
`diffusers/stable-diffusion-xl-1.0-inpainting-0.1`, `madebyollin/sdxl-vae-fp16-fix`,
and LaMa (`big-lama.pt`). Change them with the `RENDER_*` environment variables
at the top of `render_server.py`.
