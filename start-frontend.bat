@echo off
setlocal
cd /d "%~dp0frontend"
set "VITE_HTTPS=false"
echo Starting XR + AI Badminton Smart Coach Frontend on http://localhost:5173 ...
call npm.cmd run dev
endlocal
