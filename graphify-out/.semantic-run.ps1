$graphPython = (Get-Content -LiteralPath 'graphify-out/.graphify_python' -Raw).Trim()
& $graphPython 'graphify-out/.semantic-build.py'
