$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$journal = Join-Path $PSScriptRoot 'Журнал ID.txt'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$url = "http://127.0.0.1:$port/"
Write-Host "QR labels: $url"
Write-Host 'Keep this window open while using the program. Close it to stop.'
Start-Process $url
try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 10000
      $client.SendTimeout = 10000
      $stream = $client.GetStream()
      $headerBytes = New-Object 'System.Collections.Generic.List[byte]'
      while ($true) {
        $b = $stream.ReadByte()
        if ($b -lt 0) { throw 'Incomplete request' }
        $headerBytes.Add([byte]$b)
        $n = $headerBytes.Count
        if ($n -gt 16384) { throw 'Request header too large' }
        if ($n -ge 4 -and $headerBytes[$n-4] -eq 13 -and $headerBytes[$n-3] -eq 10 -and $headerBytes[$n-2] -eq 13 -and $headerBytes[$n-1] -eq 10) { break }
      }
      $header = [System.Text.Encoding]::ASCII.GetString($headerBytes.ToArray())
      $first = ($header -split "`r`n")[0] -split ' '
      $method = $first[0]; $path = ($first[1] -split '\?')[0]
      $length = 0
      if ($header -match '(?im)^Content-Length:\s*(\d+)') { $length = [int]$Matches[1] }
      if ($length -gt 10000000) { throw 'Request too large' }
      $body = New-Object byte[] $length
      $offset = 0
      while ($offset -lt $length) { $count = $stream.Read($body, $offset, $length - $offset); if ($count -le 0) { throw 'Incomplete body' }; $offset += $count }
      $status = '200 OK'; $contentType = 'text/plain; charset=utf-8'
      if ($method -eq 'GET' -and $path -eq '/') {
        $bytes = [System.IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'index.html')); $contentType = 'text/html; charset=utf-8'
      } elseif ($method -eq 'GET' -and $path -eq '/qrcode.min.js') {
        $bytes = [System.IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'qrcode.min.js')); $contentType = 'application/javascript; charset=utf-8'
      } elseif ($method -eq 'GET' -and $path -eq '/api/registry') {
        if ([System.IO.File]::Exists($journal)) { $bytes = [System.IO.File]::ReadAllBytes($journal) } else { $bytes = $utf8.GetBytes('{"room":[],"equipment":[],"categories":[]}') }
        $contentType = 'application/json; charset=utf-8'
      } elseif ($method -eq 'PUT' -and $path -eq '/api/registry') {
        $json = $utf8.GetString($body)
        $parsed = $json | ConvertFrom-Json
        if ($null -eq $parsed.room -or $null -eq $parsed.equipment -or $null -eq $parsed.categories) { throw 'Invalid journal' }
        $pretty = $parsed | ConvertTo-Json -Depth 10
        $temp = Join-Path $PSScriptRoot 'Журнал ID.tmp'
        [System.IO.File]::WriteAllText($temp, $pretty, $utf8)
        if ([System.IO.File]::Exists($journal)) {
          # Windows PowerShell may convert $null to an invalid empty backup path.
          $backup = Join-Path $PSScriptRoot ('Журнал ID.backup-' + [guid]::NewGuid().ToString('N') + '.tmp')
          [System.IO.File]::Replace($temp, $journal, $backup)
          try { [System.IO.File]::Delete($backup) } catch { }
        } else { [System.IO.File]::Move($temp, $journal) }
        $bytes = $utf8.GetBytes('OK')
      } else { $status = '404 Not Found'; $bytes = $utf8.GetBytes('Not found') }
      $response = "HTTP/1.1 $status`r`nContent-Type: $contentType`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nConnection: close`r`nX-Content-Type-Options: nosniff`r`n`r`n"
      $responseBytes = [System.Text.Encoding]::ASCII.GetBytes($response)
      $stream.Write($responseBytes,0,$responseBytes.Length); $stream.Write($bytes,0,$bytes.Length)
    } catch {
      try { $message = $utf8.GetBytes($_.Exception.Message); $h = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 500 Internal Server Error`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($message.Length)`r`nConnection: close`r`n`r`n"); $stream.Write($h,0,$h.Length); $stream.Write($message,0,$message.Length) } catch {}
    } finally { $client.Close() }
  }
} finally { $listener.Stop() }
