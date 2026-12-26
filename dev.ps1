Write-Host "Starting SopiSkill (Backend :4000, Frontend :5173, AI-Service :8000)..." -ForegroundColor Cyan

$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; npm run dev -w @sopiskill/backend"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; npm run dev -w frontend"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\ai-service'; uvicorn app:app --host 127.0.0.1 --port 8000"

Write-Host "All 3 services launched in separate windows!" -ForegroundColor Green

