//! Screenshot using each OS's own capture machinery, saved as PNG.

use crate::types::now_ms;
use std::path::PathBuf;
use std::process::Command;

fn pictures() -> PathBuf {
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
    PathBuf::from(home).join("Pictures").join("Aura Island")
}

pub fn take() -> Result<String, String> {
    let dir = pictures();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("aura-{}.png", now_ms()));
    let p = path.to_string_lossy().to_string();

    #[cfg(windows)]
    {
        let escaped = p.replace('\'', "''");
        let script = format!(
            r#"Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
$bmp.Save('{escaped}', [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()"#
        );
        let out = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .output()
            .map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
    }

    #[cfg(target_os = "macos")]
    {
        let out = Command::new("screencapture").args(["-x", &p]).output().map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err("screencapture failed".into());
        }
    }

    #[cfg(target_os = "linux")]
    {
        let attempts: [(&str, Vec<&str>); 4] = [
            ("grim", vec![&p]),
            ("gnome-screenshot", vec!["-f", &p]),
            ("spectacle", vec!["-b", "-n", "-o", &p]),
            ("import", vec!["-window", "root", &p]),
        ];
        let mut ok = false;
        for (cmd, args) in attempts {
            if Command::new(cmd).args(args).status().map(|s| s.success()).unwrap_or(false) {
                ok = true;
                break;
            }
        }
        if !ok {
            return Err("no screenshot tool found (install grim or gnome-screenshot)".into());
        }
    }

    if path.exists() {
        Ok(p)
    } else {
        Err("screenshot was not written".into())
    }
}
