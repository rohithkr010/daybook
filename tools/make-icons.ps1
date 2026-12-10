# Regenerates the PNG app icons from simple shapes (matches icons/icon.svg).
# Usage: powershell -ExecutionPolicy Bypass -File tools/make-icons.ps1
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\icons'

function New-Icon([int]$size, [string]$file, [bool]$maskable) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)
  $teal = [System.Drawing.ColorTranslator]::FromHtml('#0f766e')
  $s = $size / 64.0
  if ($maskable) {
    $g.Clear($teal)
    $s = $s * 0.72; $off = $size * 0.14   # keep artwork inside the safe zone
  } else {
    $off = 0
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $r = 14 * $s * 2
    $path.AddArc(0, 0, $r, $r, 180, 90); $path.AddArc($size - $r, 0, $r, $r, 270, 90)
    $path.AddArc($size - $r, $size - $r, $r, $r, 0, 90); $path.AddArc(0, $size - $r, $r, $r, 90, 90)
    $path.CloseFigure()
    $g.FillPath((New-Object System.Drawing.SolidBrush $teal), $path)
  }
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), (4 * $s)
  $pen.LineJoin = 'Round'
  $g.DrawRectangle($pen, [float]($off + 16 * $s), [float]($off + 14 * $s), [float](32 * $s), [float](38 * $s))
  $pen2 = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), (4.5 * $s)
  $pen2.StartCap = 'Round'; $pen2.EndCap = 'Round'; $pen2.LineJoin = 'Round'
  $pts = [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF ($off + 24 * $s), ($off + 33 * $s)),
    (New-Object System.Drawing.PointF ($off + 30 * $s), ($off + 39 * $s)),
    (New-Object System.Drawing.PointF ($off + 41 * $s), ($off + 26 * $s)))
  $g.DrawLines($pen2, $pts)
  $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

New-Icon 192 'icon-192.png' $false
New-Icon 512 'icon-512.png' $false
New-Icon 512 'maskable-512.png' $true
Write-Output 'Icons written.'
