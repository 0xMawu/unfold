# Unfold

Unfold turns a 2D floor plan into a 3D model you can walk through in the browser.

You upload a plan (PNG, JPG, PDF or DXF). The app finds the walls, doors and windows and builds a 3D house from them. Then you can:

- look around the model or walk through it room by room
- watch a guided video tour and save it as an MP4
- show or hide the roof (hip, gable, hidden or flat)
- fix walls, doors and windows in the plan editor
- paint rooms, pick floors and place furniture
- share a link so others can see the walkthrough without an account

## Built with

- **Frontend:** Next.js, React, Tailwind CSS, React Three Fiber (Three.js)
- **Backend:** Python, FastAPI, OpenCV, Shapely, Trimesh
- **Database:** SQLite locally, Postgres in production

## How to run it

You need Python 3.12 and Node.js 20.

Start the backend:

```
cd backend
py -3.12 -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
copy .env.example .env
.venv\Scripts\python -m uvicorn app.main:app --port 8000 --reload
```

Start the frontend in another terminal:

```
cd frontend
npm install
npm run dev
```

Then open http://localhost:3000. There are sample plans in the `samples` folder to try.

## Tests

```
cd backend
.venv\Scripts\python -m pytest
```

## Deploying

The frontend can go on Vercel (set the root folder to `frontend` and `API_ORIGIN` to the backend's address). The backend runs from its Dockerfile on a host like Render, with a Postgres database. The settings are listed in `backend/.env.example`.

## Author

Mawuenam Anyawoe
