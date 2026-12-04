@echo off
setlocal
cd /d "%~dp0frontend"
set "VITE_HTTPS=true"
echo Starting XR + AI Badminton Smart Coach Frontend with HTTPS on https://localhost:5173 ...
call npm.cmd run dev
endlocal
