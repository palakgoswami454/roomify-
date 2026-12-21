@echo off
REM Starts the Roomify website on http://localhost:5173 (first run installs packages).
cd /d "%~dp0frontend"
if not exist "node_modules" (
    echo Installing frontend packages...
    call npm install || (echo npm failed. Install Node.js 20.19+ or 22 LTS. & pause & exit /b 1)
)
call npm run dev
pause
