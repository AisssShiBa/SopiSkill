@echo off
cd /d "%~dp0"
start "SopiSkill Backend (4000)" cmd /k "npm run dev -w @sopiskill/backend"
start "SopiSkill Frontend (5173)" cmd /k "npm run dev -w frontend"
start "SopiSkill AI-Service (8000)" cmd /k "cd /d "%~dp0ai-service" && uvicorn app:app --host 127.0.0.1 --port 8000"
