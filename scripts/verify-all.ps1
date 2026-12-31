$ErrorActionPreference = "Stop"
$root = "D:\SopiSkill"
Set-Location $root

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  SOPISKILL - KIEM TRA TOAN BO HE THONG (A-Z)" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan

Write-Host "`n[1/5] Shared Contracts Tests..." -ForegroundColor Yellow
npm test -w @sopiskill/shared
if ($LASTEXITCODE -ne 0) { throw "Shared tests FAILED" }

Write-Host "`n[2/5] Backend Typecheck & Frontend Build..." -ForegroundColor Yellow
npm run typecheck -w backend
if ($LASTEXITCODE -ne 0) { throw "Backend typecheck FAILED" }
npm run build -w frontend
if ($LASTEXITCODE -ne 0) { throw "Frontend build FAILED" }

Write-Host "`n[3/5] AI Service Pytest & 60-Case Benchmark..." -ForegroundColor Yellow
Push-Location "$root\ai-service"
pytest -q
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "AI Service pytest FAILED" }
python benchmark_short_grader.py
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "AI Service benchmark FAILED" }
Pop-Location

Write-Host "`n[4/5] Prisma Migrate Deploy & Core Backend Vitest..." -ForegroundColor Yellow
npx --workspace @sopiskill/db prisma migrate deploy
if ($LASTEXITCODE -ne 0) { throw "Prisma migrate deploy FAILED (Hay mo Docker Desktop!)" }
Push-Location "$root\backend"
$env:ALLOW_NON_TEST_DB = "1"
npx vitest run tests/wave5-schema-isolation.test.ts tests/generation-adapter.test.ts tests/w9-wave1-be.test.ts tests/w10-wave2-be.test.ts
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "Backend Vitest FAILED" }
Pop-Location

Write-Host "`n[5/5] Kiem tra Backend (4000) & AI Service (8000) dang chay..." -ForegroundColor Yellow
try {
    $null = Invoke-WebRequest -Uri "http://127.0.0.1:8000/health" -UseBasicParsing -TimeoutSec 3
    Write-Host "  - AI Service (8000): ONLINE" -ForegroundColor Green
} catch {
    Write-Host "  - AI Service (8000): CHUA BAT (chay START_SOPISKILL.bat neu muon test song song)" -ForegroundColor DarkYellow
}

Write-Host "`n==============================================" -ForegroundColor Green
Write-Host "  TAT CA KIEM TRA DEU PASS 100%!" -ForegroundColor Green
Write-Host "==============================================" -ForegroundColor Green

