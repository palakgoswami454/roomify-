@echo off
REM Starts the Roomify API on http://localhost:8000 (first run sets everything up).
cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" (
    echo Creating Python virtual environment...
    python -m venv .venv || (echo Python not found. Install Python 3.10+ and tick "Add to PATH". & pause & exit /b 1)
    call .venv\Scripts\activate.bat
    pip install -r requirements.txt
) else (
    call .venv\Scripts\activate.bat
)
uvicorn app.main:app --reload --port 8000
pause
