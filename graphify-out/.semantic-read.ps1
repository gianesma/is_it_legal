$paths = Get-Content -LiteralPath 'graphify-out/.graphify_uncached.txt' | Select-Object -Skip 5 -First 4
foreach ($p in $paths) {
  Write-Output ('FILE ' + $p)
  $i = 0
  Get-Content -Encoding UTF8 -LiteralPath $p | ForEach-Object { $i++; "${i}: $_" }
}
