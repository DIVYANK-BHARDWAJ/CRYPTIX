param(
  [string]$SourceDb = "cryptix_dev",
  [string]$VerifyDb = "cryptix_restore_verify",
  [string]$BackupDir = "test-artifacts\backups"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dumpFile = Join-Path $BackupDir "$SourceDb-$stamp.dump"

# 1. Dump primary PostgreSQL database in custom compressed format
docker exec cryptix-postgres pg_dump -U cryptix -d $SourceDb -Fc -f "/tmp/$SourceDb-$stamp.dump"
docker cp "cryptix-postgres:/tmp/$SourceDb-$stamp.dump" $dumpFile
docker exec cryptix-postgres rm -f "/tmp/$SourceDb-$stamp.dump"

$sha256 = (Get-FileHash -Path $dumpFile -Algorithm SHA256).Hash.ToLower()
$sizeBytes = (Get-Item $dumpFile).Length

# 2. Restore into isolated verification database
docker exec cryptix-postgres psql -U cryptix -d postgres -c "DROP DATABASE IF EXISTS $VerifyDb;"
docker exec cryptix-postgres psql -U cryptix -d postgres -c "CREATE DATABASE $VerifyDb OWNER cryptix;"
docker cp $dumpFile "cryptix-postgres:/tmp/restore.dump"
docker exec cryptix-postgres pg_restore -U cryptix -d $VerifyDb --no-owner --no-privileges /tmp/restore.dump
docker exec cryptix-postgres rm -f /tmp/restore.dump

# 3. Compare integrity counts and score sums
$sql = 'SELECT (SELECT COUNT(*) FROM "Event"), (SELECT COUNT(*) FROM "Team"), (SELECT COUNT(*) FROM "Solve"), (SELECT COALESCE(SUM(score),0) FROM "Team"), (SELECT COALESCE(SUM("awardedPoints"),0) FROM "Solve");'
$srcStats = ($sql | docker exec -i cryptix-postgres psql -U cryptix -d $SourceDb -t -A).Trim()
$verStats = ($sql | docker exec -i cryptix-postgres psql -U cryptix -d $VerifyDb -t -A).Trim()

if ($srcStats -ne $verStats) {
  throw "Backup verification mismatch! Source=$srcStats vs Restored=$verStats"
}

[ordered]@{
  verified = $true
  sourceDb = $SourceDb
  verifyDb = $VerifyDb
  backupFile = $dumpFile
  sizeBytes = $sizeBytes
  sha256 = $sha256
  integrityTuple = $verStats
} | ConvertTo-Json
