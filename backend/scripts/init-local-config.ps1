param(
    [switch]$ImportPersonalMySql,
    [string]$ServicesFile = (Join-Path $env:USERPROFILE '.codex/local-services.toml')
)
$ErrorActionPreference = 'Stop'
$backendRoot = Split-Path $PSScriptRoot -Parent
$directory = Join-Path $backendRoot '.local/development'
$destination = Join-Path $directory 'backend.properties'
if (Test-Path -LiteralPath $destination) { Write-Output 'Project configuration already exists; left unchanged.'; return }
New-Item -ItemType Directory -Force -Path $directory | Out-Null
$text = [IO.File]::ReadAllText((Join-Path $backendRoot 'server/local.properties.example'))
function ConvertTo-Property([string]$Value) {
    # Java properties is ISO-8859-1 by default; escape every non-ASCII character and metacharacter.
    $result = New-Object Text.StringBuilder
    foreach ($character in $Value.ToCharArray()) {
        $code = [int]$character
        if ($code -lt 33 -or $code -gt 126 -or $character -in @('\', ':', '=', '#', '!')) {
            [void]$result.Append(('\u{0:x4}' -f $code))
        } else { [void]$result.Append($character) }
    }
    return $result.ToString()
}
if ($ImportPersonalMySql) {
    $settings = @{}; $section = ''
    foreach ($line in [IO.File]::ReadAllLines($ServicesFile)) {
        if ($line -match '^\s*\[([^\]]+)\]') { $section = $Matches[1]; continue }
        if ($section -in @('', 'mysql') -and $line -match '^\s*(host|port|username|password)\s*=\s*(.+?)\s*$') {
            $key = $Matches[1]; $value = $Matches[2]
            if ($settings.ContainsKey($key)) { throw ('Duplicate MySQL setting: ' + $key) }
            try {
                if ($value.StartsWith('"')) { $settings[$key] = ConvertFrom-Json $value }
                elseif ($value.StartsWith("'")) { $settings[$key] = $value.Substring(1, $value.Length - 2) }
                else { $settings[$key] = $value }
            } catch { throw 'Cannot parse the selected MySQL configuration. Check its format locally; values redacted.' }
        }
    }
    foreach ($key in 'host', 'port', 'username', 'password') {
        if (-not $settings.ContainsKey($key)) { throw ('Missing MySQL setting: ' + $key) }
    }
    if ($settings.host -notmatch '^[a-zA-Z0-9.:-]+$' -or $settings.port -notmatch '^\d{1,5}$') { throw 'Invalid MySQL host/port' }
    $text = "spring.datasource.username=$(ConvertTo-Property $settings.username)`nspring.datasource.password=$(ConvertTo-Property $settings.password)`nspring.datasource.url=jdbc:mysql://$($settings.host):$($settings.port)/my_blog_dev?useUnicode=true&characterEncoding=UTF-8&connectionTimeZone=UTC`n"
}
# CreateNew prevents a concurrent invocation from overwriting credentials.
$stream = [IO.File]::Open($destination, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
try {
    if ($env:OS -eq 'Windows_NT') {
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        $acl = Get-Acl -LiteralPath $destination
        $acl.SetAccessRuleProtection($true, $false)
        $acl.SetAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'Allow')))
        Set-Acl -LiteralPath $destination -AclObject $acl
    }
    $bytes = [Text.Encoding]::ASCII.GetBytes($text)
    $stream.Write($bytes, 0, $bytes.Length)
} finally { $stream.Dispose() }
Write-Output 'Project local configuration prepared. Ensure my_blog_dev exists; credentials were not printed.'
