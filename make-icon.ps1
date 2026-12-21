Add-Type -AssemblyName System.Drawing

$size = 1024
$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

function RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

# background plate
$bgPath = RoundedPath 32 32 960 960 224
$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Point 0, 0),
  (New-Object System.Drawing.Point 1024, 1024),
  [System.Drawing.Color]::FromArgb(255, 30, 30, 36),
  [System.Drawing.Color]::FromArgb(255, 6, 6, 9))
$g.FillPath($bgBrush, $bgPath)

# warm accent glow
$glow = New-Object System.Drawing.Drawing2D.GraphicsPath
$glow.AddEllipse(520, -220, 760, 760)
$pgb = New-Object System.Drawing.Drawing2D.PathGradientBrush($glow)
$pgb.CenterColor = [System.Drawing.Color]::FromArgb(150, 255, 138, 61)
$pgb.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 138, 61))
$g.FillPath($pgb, $glow)

# cool glow lower left
$glow2 = New-Object System.Drawing.Drawing2D.GraphicsPath
$glow2.AddEllipse(-260, 520, 720, 720)
$pgb2 = New-Object System.Drawing.Drawing2D.PathGradientBrush($glow2)
$pgb2.CenterColor = [System.Drawing.Color]::FromArgb(95, 91, 140, 255)
$pgb2.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 91, 140, 255))
$g.FillPath($pgb2, $glow2)

# notch shape: flush to the top, rounded bottom corners
$notchW = 560; $notchH = 168; $notchX = (1024 - $notchW) / 2; $notchY = 150
$n = New-Object System.Drawing.Drawing2D.GraphicsPath
$r = 76
$n.AddLine($notchX, $notchY, $notchX + $notchW, $notchY)
$n.AddArc($notchX + $notchW - $r * 2, $notchY, $r * 2, $r * 2, 270, 90)
$n.AddLine($notchX + $notchW, $notchY + $notchH - $r, $notchX + $notchW, $notchY + $notchH - $r)
$n.AddArc($notchX + $notchW - $r * 2, $notchY + $notchH - $r * 2, $r * 2, $r * 2, 0, 90)
$n.AddArc($notchX, $notchY + $notchH - $r * 2, $r * 2, $r * 2, 90, 90)
$n.AddLine($notchX, $notchY + $notchH - $r, $notchX, $notchY)
$n.CloseFigure()

$shadow = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(90, 0, 0, 0))
$g.TranslateTransform(0, 16)
$g.FillPath($shadow, $n)
$g.ResetTransform()

$black = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 2, 2, 4))
$g.FillPath($black, $n)

# rim light on the notch
$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(60, 255, 255, 255)), 2
$g.DrawPath($pen, $n)

# orange live dot
$dot = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 138, 61))
$g.FillEllipse($dot, $notchX + $notchW - 96, $notchY + 58, 34, 34)

# equalizer bars
$white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(235, 255, 255, 255))
$bars = @(34, 58, 44, 70, 30)
for ($i = 0; $i -lt $bars.Length; $i++) {
  $bh = $bars[$i]
  $bx = $notchX + 178 + $i * 26
  $by = $notchY + 92 - $bh
  $bp = RoundedPath $bx $by 9 $bh 4.5
  $g.FillPath($white, $bp)
}

$out = "C:\Users\raulr\OneDrive\Documents\Default Project\aura-island\icon-source.png"
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"saved $out"
