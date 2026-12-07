param(
    [ValidatePattern('^my_blog_dev$')]
    [string]$Database = 'my_blog_dev',
    [ValidatePattern('^my_blog_test_[a-z0-9_]+$')]
    [string]$TestDatabase,
    [string]$Container = 'mysql-dev',
    [string]$ServicesFile = (Join-Path $env:USERPROFILE '.codex/local-services.toml'),
    [string]$MavenPath,
    [string[]]$MavenArguments = @('verify'),
    [switch]$PrepareOnly,
    [switch]$KeepTestData,
    [ValidatePattern('^[a-f0-9]{32}$')]
    [string]$CleanupRun
)

$ErrorActionPreference = 'Stop'
if ($MavenArguments | Where-Object { $_ -match '^spring-boot:(run|start)$' }) {
    throw 'This script owns disposable verification data. Use start-local.ps1 for persistent development data.'
}
$values = @{}
foreach ($line in [IO.File]::ReadAllLines($ServicesFile)) {
    if ($line -match '^\s*(host|port|username|password)\s*=\s*(.+?)\s*$') {
        $key = $Matches[1]
        $value = $Matches[2]
        if ($value.StartsWith('"')) { $values[$key] = ConvertFrom-Json $value }
        elseif ($value.StartsWith("'")) { $values[$key] = $value.Trim("'") }
        else { $values[$key] = $value }
    }
}
foreach ($required in 'host', 'port', 'username', 'password') {
    if (-not $values.ContainsKey($required)) { throw ('Missing local MySQL configuration key: ' + $required) }
}

function Invoke-TaskSql([string]$Sql) {
    $previousPassword = [Environment]::GetEnvironmentVariable('MYSQL_PWD', 'Process')
    try {
        $env:MYSQL_PWD = $values['password']
        $sqlResult = $Sql | docker exec -i -e MYSQL_PWD $Container mysql ('--user=' + $values['username']) --batch --skip-column-names
        if ($LASTEXITCODE -ne 0) { throw 'Local MySQL operation failed' }
        return $sqlResult
    } finally {
        [Environment]::SetEnvironmentVariable('MYSQL_PWD', $previousPassword, 'Process')
    }
}

$backendRoot = Split-Path $PSScriptRoot -Parent
$runsRoot = [IO.Path]::GetFullPath((Join-Path $backendRoot '.local/test-runs'))
function Clear-OwnedTestRun([string]$RunId) {
    if ($RunId -notmatch '^[a-f0-9]{32}$') { throw 'Invalid test run ID' }
    $runRoot = [IO.Path]::GetFullPath((Join-Path $runsRoot $RunId))
    $runRecord = Join-Path $runRoot 'ownership.json'
    $owned = Get-Content -Raw -LiteralPath $runRecord | ConvertFrom-Json
    if ($owned.runId -ne $RunId -or $owned.database -notmatch '^my_blog_test_[a-z0-9_]+$' -or $owned.container -ne $Container) { throw 'Test ownership mismatch' }
    if ($owned.state -eq 'cleaned') { Write-Output ('Already cleaned test run ' + $RunId); return }
    $marker = Invoke-TaskSql ('SELECT token FROM ' + $owned.database + '.my_blog_test_owner;')
    if (@($marker).Count -ne 1 -or $marker -ne $RunId) { throw 'Database ownership marker mismatch; refusing cleanup' }
    Invoke-TaskSql ('DROP DATABASE ' + $owned.database + ';') | Out-Null
    foreach ($subdirectory in 'runtime', 'backups') {
        $removeTarget = [IO.Path]::GetFullPath((Join-Path $runRoot $subdirectory))
        if (-not $removeTarget.StartsWith($runsRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Cleanup escaped test workspace' }
        if (Test-Path -LiteralPath $removeTarget) { Remove-Item -LiteralPath $removeTarget -Recurse -Force }
    }
    $owned.state = 'cleaned'
    $owned | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath $runRecord
    Write-Output ('Cleaned owned test database ' + $owned.database + '; ownership record retained.')
}
if ($CleanupRun) { Clear-OwnedTestRun $CleanupRun; return }

$runId = [guid]::NewGuid().ToString('N')
if (-not $TestDatabase) { $TestDatabase = 'my_blog_test_acceptance_' + $runId }
if ($Database -eq $TestDatabase) { throw 'Development and test databases must differ' }
$runRoot = Join-Path $runsRoot $runId
New-Item -ItemType Directory -Path $runRoot -Force | Out-Null
# CREATE without IF NOT EXISTS ensures an existing test database is never claimed or deleted.
Invoke-TaskSql ('CREATE DATABASE ' + $TestDatabase + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;') | Out-Null
$ownership = [ordered]@{ runId = $runId; database = $TestDatabase; container = $Container; state = 'created' }
$ownership | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath (Join-Path $runRoot 'ownership.json')
Invoke-TaskSql ('CREATE TABLE ' + $TestDatabase + '.my_blog_test_owner(token CHAR(32) NOT NULL); INSERT INTO ' + $TestDatabase + '.my_blog_test_owner VALUES(' + "'" + $runId + "');") | Out-Null
try {
    Invoke-TaskSql ('CREATE DATABASE IF NOT EXISTS ' + $Database + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;') | Out-Null
    # Secrets stay in this process/children and are never passed as CLI arguments or printed.
    $jdbcPrefix = 'jdbc:mysql://' + $values['host'] + ':' + $values['port'] + '/'
    $jdbcOptions = '?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC'
    $env:BLOG_DB_URL = $jdbcPrefix + $Database + $jdbcOptions
    $env:BLOG_TEST_DB_URL = $jdbcPrefix + $TestDatabase + $jdbcOptions
    $env:BLOG_DB_USERNAME = $values['username']
    $env:BLOG_DB_PASSWORD = $values['password']
    $env:BLOG_DATA_DIR = Join-Path $runRoot 'runtime'
    $env:BLOG_BACKUP_DIR = Join-Path $runRoot 'backups'
    $env:BLOG_PUBLIC_ORIGIN = 'http://127.0.0.1:8080'
    Write-Output ('Prepared dev=' + $Database + ', test=' + $TestDatabase + ', run=' + $runId)
    if ($PrepareOnly) { Write-Output ('Run retained; cleanup with -CleanupRun ' + $runId); return }

    if (-not $MavenPath) {
    $mavenCommand = Get-Command mvn.cmd -ErrorAction SilentlyContinue
    if ($mavenCommand) { $MavenPath = $mavenCommand.Source }
    else {
        $wrapperRoot = Join-Path $env:USERPROFILE '.m2/wrapper/dists'
        $MavenPath = rg --files $wrapperRoot -g mvn.cmd | Sort-Object -Descending | Select-Object -First 1
    }
    }
    if (-not $MavenPath -or -not (Test-Path -LiteralPath $MavenPath)) { throw 'Maven not found; pass -MavenPath to a local Maven installation.' }
    $previousErrorPreference = $ErrorActionPreference
    try {
        # Windows PowerShell 5 wraps native stderr as ErrorRecord; Maven/JVM warnings
        # must be printed, while the native exit code determines success or failure.
        $ErrorActionPreference = 'Continue'
        & $MavenPath -f (Join-Path $backendRoot 'server/pom.xml') @MavenArguments 2>&1 |
            ForEach-Object { Write-Output $_.ToString() }
        $mavenExitCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previousErrorPreference }
    if ($mavenExitCode -ne 0) { throw ('Maven failed with exit code ' + $mavenExitCode) }
} finally {
    if (-not $PrepareOnly -and -not $KeepTestData) { Clear-OwnedTestRun $runId }
}
