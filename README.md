# roomify.

**Scan your space. Design your dream. Stay within your budget.**

**Live demo:** https://roomify-rho-lyart.vercel.app

Roomify furnishes a room within a budget. You upload a photo of the room, enter its size, your budget in rupees, the furniture you need and the look you like. Roomify recommends **real products from IKEA India** with store links, gives you three plans (Save, Balanced, Splurge) that never exceed the budget, lays them out on a scaled floor plan with doors and windows, shows the room in 3D, and can redraw your own photo with the new furniture using Stable Diffusion.

It is a React + FastAPI app built as an AI/ML engineering portfolio project: an exact budget optimiser, CLIP and OWL-ViT for reading the room photo, colour science for matching pieces, rule-based auto-layout with ergonomic checks, and and an AI render pipeline on a free Colab GPU that draws the plan into your own photo, in perspective, without changing the room (SegFormer, LaMa, SDXL inpainting).

> **About the product data.** Real products were recorded by hand from IKEA India's public website; prices change, so every card shows the month its price was recorded and links to the store page. Product names, photos and prices belong to IKEA. A separate generated catalogue of *sample* products fills gaps and is clearly labelled as not for sale.

---

## Features

| Area | What works |
|---|---|
| Real catalogue | 106 IKEA India products across all 15 item types (price, size, material, colour, photo, store link, date checked). Add more stores with a CSV and `scripts/import_catalog.py`. Choose real, sample or both |
| Room setup | Photo upload (drag-and-drop, compressed in the browser), room type, size in metres or feet, budget in ₹, furniture list with quantities, "already in the room" list, six style cards, inline validation |
| Photo understanding | Dominant colours and tone (always). With the optional models: room type and closest style (CLIP zero-shot), furniture already in the photo with boxes drawn on it (OWL-ViT), one click to keep it instead of buying it |
| Recommender | Room-fit and style filters, scoring by style, budget share and room colours, exact multiple-choice knapsack per plan, coherence pass for matching colours and metal finishes. Three plans: Save, Balanced, Splurge |
| No feasible plan | Minimum cost explained, with one-click fixes: raise the budget, skip items, or switch to a cheaper related style |
| Dashboard | Plan picker, product cards with store links and quantities, replace / remove / add with instant budget recalculation, spend breakdown, style and room palettes, mood board PNG |
| AI picture | The plan's furniture drawn into your own photo at real size and position, in perspective. The room stays pixel-identical: only each piece's outline is painted, never windows, doors or the ceiling. Several layout options (your plan, main piece on each visible wall) with instant placement previews; "Use this layout" sends one back to the floor plan |
| Floor plan | Scaled SVG plan: drag, rotate, keyboard nudging, doors (with swing) and windows, auto-arrange, checks for overlaps, door swings, blocked windows, tight walkways and storage that can't open, PNG export |
| 3D view | React Three Fiber room with low-poly furniture at real sizes, live with the 2D layout, doors and windows on the walls, PNG export |
| Saved designs | Save, reopen and delete designs (plan, layout, openings, photo, AI picture) in the browser |

---

## Tech stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, Framer Motion, React Router, React Three Fiber + drei, Lucide icons
- **Backend:** Python, FastAPI, Pydantic v2, Pillow; optional PyTorch + Hugging Face Transformers (CLIP, OWL-ViT)
- **AI render:** SegFormer (ADE20K) room segmentation, LaMa object removal, Stable Diffusion XL inpainting, camera recovery from a floor outline (numpy), on Google Colab via a Cloudflare tunnel
- **Data:** CSV per store → JSON catalogue; generated sample catalogue
- **Storage:** browser `localStorage`
- **Tests:** pytest (optimiser, plans, quantities, photo analysis, render scenes, room geometry and render server)

No paid APIs, no authentication, no payments.

---

## Project structure

```
roomify/
├── api/index.py                       # Vercel entry: runs the FastAPI backend as a function
├── vercel.json                        # Vercel build + /api routing
├── backend/
│   ├── app/
│   │   ├── main.py                    # FastAPI app, CORS, readable validation errors
│   │   ├── schemas.py                 # request/response models and validation
│   │   ├── api/routes.py              # all /api endpoints
│   │   ├── core/config.py             # rooms, styles, categories, plan tiers, limits
│   │   └── services/
│   │       ├── catalog.py             # loads real + sample catalogues
│   │       ├── images.py              # restricted photo proxy (for PNG export)
│   │       ├── render.py              # floor plan -> render scene (photo coordinates, heights, descriptions)
│   │       ├── vision/                # palette (Pillow), CLIP + OWL-ViT (optional)
│   │       └── recommender/
│   │           ├── base.py            # BaseRecommender interface
│   │           ├── scoring.py         # room fit, style, budget fit, explanations
│   │           ├── colour.py          # colour words → Lab, room and pair harmony
│   │           ├── optimizer.py       # multiple-choice knapsack (dynamic programming)
│   │           └── rule_based.py      # candidates, three plans, coherence, fallbacks
│   ├── data/
│   │   ├── real/ikea_in.csv           # real products (edit this, then import)
│   │   ├── furniture_real.json        # built by scripts/import_catalog.py
│   │   └── furniture.json             # generated sample products
│   ├── scripts/                       # import_catalog, generate_dataset, check_images, download_models
│   ├── tests/
│   ├── requirements.txt
│   └── requirements-ml.txt            # optional photo models
├── frontend/src/
│   ├── pages/                         # Landing, Setup, Design, Planner, Saved
│   ├── components/                    # cards, plan picker, mood board, AI render, planner (2D + 3D)
│   ├── context/                       # DesignContext (current design), ToastContext
│   └── lib/                           # api, arrange, clearance, openings, layout, budget, moodboard, colour
├── ai_render/
│   ├── render_server.py               # render API: jobs, previews, SDXL inpainting (--fake for no GPU)
│   ├── room_geometry.py               # camera from the floor outline, plan -> photo projection
│   ├── roomify_render_colab.ipynb     # run it on Colab's free GPU
│   └── README.md
├── .devcontainer/                     # GitHub Codespaces setup
├── start-backend.bat, start-frontend.bat
└── README.md
```

---

## Deploy (free, on Vercel)

The website and the API deploy together as one Vercel project, with no card needed. `vercel.json` builds the React site and `api/index.py` runs the FastAPI backend as a Vercel Function under the same address, so there is no separate API URL or CORS to set up.

1. Sign in at [vercel.com](https://vercel.com) with GitHub.
2. **Add New > Project**, import this repo, keep the defaults (Root Directory `./`) and click **Deploy**.
3. Open the address Vercel gives you (`https://<project>.vercel.app`).

Every push to `main` redeploys; other branches get preview links. The optional photo models (CLIP, OWL-ViT) are off in the deployed version because they don't fit a serverless function; colour reading, plans, 3D and the AI picture via Colab all work.

**Render instead:** `render.yaml` still deploys the API and website as two Render services (**New > Blueprint**). Render asks for a card to verify the account, and its free API sleeps after 15 minutes idle.

---

## Run in your browser with GitHub Codespaces (no installs)

The repo includes a `.devcontainer` setup, so GitHub can run the whole app for you.

1. On the repo page, click the green **Code** button → **Codespaces** tab → **Create codespace on main**.
2. Wait for the first build (about 3–5 minutes). It installs Python and Node packages, then opens two terminals, **backend** and **website**, and starts both servers.
3. When the **Ports** tab shows port **5173 (Roomify website)**, click the globe icon next to it to open the app in a new tab.

**Making changes:** edit files in the codespace editor; the site reloads as you save (backend changes restart automatically). To publish them, open **Source Control** (the branch icon on the left), type a message, click **Commit**, then **Sync Changes**.

**Coming back later:** github.com → your avatar → **Your codespaces**, and open the existing one. Codespaces stop after 30 minutes idle and have a free monthly allowance, so stop or delete ones you are not using.

---

## Run locally on Windows (VS Code)

### 1. Install the tools (once)

| Tool | Version | Download |
|---|---|---|
| Python | 3.10 or newer | https://www.python.org/downloads/ (tick **"Add python.exe to PATH"** in the installer) |
| Node.js | 20.19+ or 22 LTS | https://nodejs.org/ |
| VS Code | any | https://code.visualstudio.com/ |

Check them in a new terminal:

```powershell
python --version
node --version
npm --version
```

### 2. Open the project

Clone the repo (`git clone https://github.com/palakgoswami454/roomify-.git`) or download it as a ZIP from GitHub, then in VS Code choose **File → Open Folder…** and pick the folder. Open a terminal with **Terminal → New Terminal** (PowerShell is fine).

### 3. Start the backend (terminal 1)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

You should see `Uvicorn running on http://127.0.0.1:8000`. Open http://localhost:8000/docs to try the API.

> If PowerShell says *"running scripts is disabled on this system"*, run this once and try again:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
> (Or use Command Prompt and activate with `.venv\Scripts\activate.bat`.)

### 4. Start the frontend (terminal 2)

Click the **+** in the terminal panel to open a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**. Keep both terminals running.

### 5. Next time

Double-click `start-backend.bat` and `start-frontend.bat` in the project folder (they reuse the virtual environment and `node_modules`), or repeat the `uvicorn` and `npm run dev` commands.

On macOS or Linux, activate the venv with `source .venv/bin/activate`; everything else is the same.

### Optional: photo understanding (room type, style, furniture already in the room)

```powershell
cd backend
pip install -r requirements-ml.txt      # PyTorch CPU build + transformers, about 1 GB
python scripts/download_models.py       # optional: fetch CLIP and OWL-ViT now
```

Restart the backend. Without these, photo uploads still give colours and tone.

### Run the tests

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pytest
```

### Troubleshooting

| Problem | Fix |
|---|---|
| "Can't reach the Roomify server" in the app | The backend isn't running on port 8000. Start it (step 3). |
| `uvicorn` is not recognised | Activate the venv first (`.\.venv\Scripts\Activate.ps1`). |
| Port 5173 or 8000 already in use | Close the other app, or run `uvicorn ... --port 8001` and change the proxy target in `frontend/vite.config.js`. |
| Some product photos show a line drawing | That photo didn't load (offline, blocked, or removed by the store). Run `python scripts/check_images.py` to list broken URLs, then fix them in `data/real/*.csv` and run `python scripts/import_catalog.py`. |
| Photo AI says it's off | Install the optional models: `pip install -r requirements-ml.txt` (see *Photo understanding* below). |
| "Browser storage is full" when saving | Delete older saved designs; room photos take the most space. |

---

## How the recommender works

`POST /api/recommend` (`backend/app/services/recommender/`):

1. **Candidates.** Per item type, products that fit inside the room in either orientation, don't take more than a sensible share of the floor (a bed ≤ 40 %), and whose style mixes with the chosen one (style affinity ≥ 0.4, e.g. Japandi ↔ Minimalist = 0.8). In "real" mode, samples are used only for item types with no real match.
2. **Scoring.** `0.6 × style affinity + 0.4 × budget fit`, where budget fit compares the price with that item's share of the plan's budget (beds and sofas get the biggest shares; extra quantities widen a share). With a room photo, 12 % of the score goes to how well the product's colour sits with the room's colours (distance in CIE Lab space).
3. **Optimisation.** One product per item type (times its quantity) maximising total score with `Σ price × quantity ≤ cap`: a multiple-choice knapsack, solved exactly by dynamic programming over the budget in small rupee steps. Prices round up, so a plan can never go over.
4. **Coherence.** A local search swaps single pieces when it makes the room's colours and metal finishes go together better (no brass next to chrome), still within the cap.
5. **Three plans.** Save aims at ~55 % of the budget (capped at 70 %), Balanced at ~85 %, Splurge at 100 %, each with a different eagerness to spend. Identical plans are merged.
6. **Fallbacks.** If nothing fits, the API explains the minimum cost and returns one-click suggestions.

Furniture the user already owns costs nothing, is excluded from the plan and still counts for crowding and the floor plan.

## Photo understanding

`POST /api/analyze-photo` always returns the photo's dominant colours (median-cut quantisation) and tone. When `requirements-ml.txt` is installed:

- **Room type and style:** CLIP (`openai/clip-vit-base-patch32`) zero-shot classification against prompts like "a photo of a bedroom" or "a japandi interior with light wood, linen and calm neutral tones".
- **Furniture already in the room:** OWL-ViT (`google/owlvit-base-patch32`) open-vocabulary detection with text queries per furniture type; the best box per type above a threshold is returned and drawn on the photo.

Models load lazily, run on CPU, and any failure falls back to colours only. Set `ROOMIFY_ML=off` to disable them.

## AI room render

See [`ai_render/README.md`](ai_render/README.md). In short:

1. **Line up the photo.** You pick which plan wall the photo faces and line up a four-point shape with the floor (SegFormer finds it first). With a typical phone camera's field of view, that shape fixes the camera: the side edges' vanishing point gives the direction into the room, the back edge gives the wall direction, and the back wall's real length gives the scale in centimetres (`room_geometry.py`). The site shows the recovered camera height and distance as a sanity check.
2. **Project the plan.** The backend converts every piece's floor-plan position into the photo's frame with its real height (`/api/render/prepare`); the render server projects each piece's 3D box into the photo.
3. **Paint only the pieces.** Optionally LaMa erases the furniture already there. Each piece is then painted inside its own outline only, back to front, with SDXL inpainting. Everything outside the outlines is copied from the photo pixel for pixel, and windows, doors and the ceiling (from the segmentation) are never painted.
4. **Layout options.** Your floor plan plus auto-arrangements with the main piece on each wall the photo shows. Placement previews are instant (pure geometry); pictures run as jobs on the GPU and the site polls them.

## Floor plan rules

- **Auto-arrange** (`frontend/src/lib/arrange.js`): the bed goes where it leaves the most open floor, nightstands beside it; the sofa on the longest free wall with the coffee table 45 cm in front, the TV unit opposite and armchairs at the table's ends; the desk by a window with its chair; the rug under the anchor; storage where it has the most room to open; nothing in a door's swing; tall pieces away from windows.
- **Checks** (`frontend/src/lib/clearance.js`): overlaps; furniture in a door swing; tall furniture in front of a window; under 55 cm between large pieces (75 cm is comfortable); coffee table under 30 cm from the sofa (40–50 cm is comfortable); storage facing a wall or blocked within 60 cm in front.

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Status and product counts (real, sample) |
| GET | `/api/meta` | Room types, styles, categories |
| GET | `/api/products?category=&style=&max_price=&source=` | Browse the catalogue |
| GET | `/api/products/{id}` | One product |
| POST | `/api/recommend` | Three plans within budget |
| POST | `/api/alternatives` | Swap/add options for one item type |
| POST | `/api/analyze-photo` | Colours, tone, room type, style, existing furniture |
| GET | `/api/image?url=` | Product photo via the API (IKEA and Unsplash only) |
| POST | `/api/render/prepare` | Floor plan -> render scene: piece outlines in the photo's frame, heights, descriptions |

Example request:

```json
{
  "room_type": "bedroom",
  "length_cm": 350,
  "width_cm": 300,
  "style": "cozy",
  "budget": 90000,
  "categories": ["bed", "wardrobe", "nightstand", "rug", "floor_lamp"],
  "quantities": {"nightstand": 2},
  "owned": [],
  "catalog": "real",
  "room_palette": ["#D8C8AE", "#8A6446"]
}
```

---

## Catalogue

- **Real products:** `backend/data/real/ikea_in.csv`. Columns: `id, name, category, price, width_cm, depth_cm, height_cm (may be blank), shape (rect/round), colour, material, style, retailer, product_url, image_url, price_checked (YYYY-MM)`. Add a CSV per store in `data/real/` and run `python scripts/import_catalog.py`; bad rows are listed with their line numbers and skipped. The style column is Roomify's own judgement of each product.
- **Samples:** `backend/data/furniture.json`, 138 generated products (`python scripts/generate_dataset.py`, deterministic).

---

## Roadmap

| Next step | Where it goes |
|---|---|
| CLIP image embeddings for style matching | Replace `style_score` in `scoring.py` with image–text similarity between product photos and the style prompt |
| OR-Tools CP-SAT optimiser | Replace `choose_one_per_group` + the coherence pass with one model that also handles floor area and pairwise harmony |
| Room size from the photo | Use the depth map and a reference object (a door is about 2.1 m) in `services/vision/` |
| More stores | One CSV per retailer in `data/real/`; automatic price refresh where a store allows it |
| Accounts and a database | Replace `frontend/src/lib/storage.js` with API calls; add auth to FastAPI |

---

## Credits

Product names, photos and prices: [IKEA India](https://www.ikea.com/in/en/) (linked to their product pages; recorded for a non-commercial student project). Inspiration photos: [Unsplash](https://unsplash.com). Models: OpenAI CLIP, Google OWL-ViT, Stability AI SDXL, Depth Anything V2 (via Hugging Face). Fonts: Cormorant Garamond and Figtree via Fontsource (SIL Open Font License).
