//! Phone Link: a tiny local HTTP server so a phone on the same Wi-Fi can send
//! files and text to the island and pull parked files back. No cloud involved.

use crate::types::{now_ms, AgentEvent, PhoneStatus, Shared};
use crate::{shelf};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const MAX_BODY: usize = 64 * 1024 * 1024;

pub fn local_ip() -> Option<String> {
    let sock = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("8.8.8.8:80").ok()?;
    Some(sock.local_addr().ok()?.ip().to_string())
}

fn qr_svg(text: &str) -> Option<String> {
    let code = qrcode::QrCode::new(text.as_bytes()).ok()?;
    Some(code.render::<qrcode::render::svg::Color>().min_dimensions(160, 160).build())
}

pub fn start(shared: Arc<Shared>, app: AppHandle) -> Result<PhoneStatus, String> {
    if !shared.config.lock().unwrap().phone_link {
        return Err("Phone Link is turned off in Settings".into());
    }
    stop(&shared);
    let listener = TcpListener::bind("0.0.0.0:0").map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = format!("{:08x}", (now_ms() ^ (port as u64 * 2654435761)) as u32);
    let url = format!("http://{}:{}/t/{}", local_ip().unwrap_or_else(|| "127.0.0.1".into()), port, token);
    let status = PhoneStatus { running: true, url: url.clone(), qr: qr_svg(&url), port };
    *shared.phone.lock().unwrap() = status.clone();

    let stop_flag = Arc::new(AtomicBool::new(false));
    *shared.phone_stop.lock().unwrap() = Some(stop_flag.clone());
    let token = Arc::new(token);
    std::thread::spawn(move || {
        while !stop_flag.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let sh = shared.clone();
                    let ap = app.clone();
                    let tk = token.clone();
                    std::thread::spawn(move || {
                        let _ = handle(stream, sh, ap, tk);
                    });
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(120)),
                Err(_) => break,
            }
        }
    });
    Ok(status)
}

pub fn stop(shared: &Shared) {
    if let Some(flag) = shared.phone_stop.lock().unwrap().take() {
        flag.store(true, Ordering::Relaxed);
    }
    *shared.phone.lock().unwrap() = PhoneStatus::default();
}

fn param(query: &str, key: &str) -> Option<String> {
    query.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=')?;
        (k == key).then(|| pct(v))
    })
}

fn pct(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn handle(mut stream: TcpStream, shared: Arc<Shared>, app: AppHandle, token: Arc<String>) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(8)))?;
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut line = String::new();
    if reader.read_line(&mut line)? == 0 {
        return Ok(());
    }
    let mut parts = line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let path = parts.next().unwrap_or("/").to_string();

    let mut content_length = 0usize;
    let mut header_name = String::new();
    loop {
        let mut h = String::new();
        if reader.read_line(&mut h)? == 0 {
            break;
        }
        let t = h.trim_end();
        if t.is_empty() {
            break;
        }
        if let Some((k, v)) = t.split_once(':') {
            match k.to_ascii_lowercase().as_str() {
                "content-length" => content_length = v.trim().parse().unwrap_or(0),
                "x-filename" => header_name = v.trim().to_string(),
                _ => {}
            }
        }
    }
    if content_length > MAX_BODY {
        return respond(&mut stream, "413 Payload Too Large", "text/plain", b"too large");
    }
    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body)?;
    }

    let (route, query) = path.split_once('?').unwrap_or((path.as_str(), ""));
    let authed = param(query, "t").as_deref() == Some(token.as_str());

    match (method.as_str(), route) {
        ("GET", p) if p == format!("/t/{}", token) => {
            let page = PAGE.replace("__TOKEN__", &token);
            respond(&mut stream, "200 OK", "text/html; charset=utf-8", page.as_bytes())
        }
        ("GET", "/health") => respond(&mut stream, "200 OK", "text/plain", b"ok"),
        ("GET", "/api/shelf") if authed => {
            let items = shared.shelf.lock().unwrap().clone();
            let json = serde_json::to_vec(&items).unwrap_or_default();
            respond(&mut stream, "200 OK", "application/json", &json)
        }
        ("GET", p) if p.starts_with("/file/") && authed => {
            let id: u64 = p[6..].parse().unwrap_or(0);
            match shelf::path_of(&shared, id) {
                Some(path) => send_file(&mut stream, &path),
                None => respond(&mut stream, "404 Not Found", "text/plain", b"not found"),
            }
        }
        ("POST", "/api/upload") if authed => {
            if !shared.config.lock().unwrap().shelf {
                return respond(&mut stream, "403 Forbidden", "text/plain", b"Drop Shelf is off");
            }
            let name = param(query, "name").filter(|n| !n.is_empty()).unwrap_or(header_name);
            match save_upload(&shared, &name, &body) {
                Ok(path) => {
                    shelf::add(&shared, &[path]);
                    let _ = app.emit("shelf-changed", ());
                    respond(&mut stream, "200 OK", "text/plain", b"ok")
                }
                Err(e) => respond(&mut stream, "500 Internal Server Error", "text/plain", e.as_bytes()),
            }
        }
        ("POST", "/api/text") if authed => {
            let text = String::from_utf8_lossy(&body).to_string();
            if let Ok(mut cb) = arboard::Clipboard::new() {
                let _ = cb.set_text(text.clone());
            }
            let preview: String = text.chars().take(120).collect();
            push_agent(&shared, &app, "Phone", "Text from phone", &preview, "done");
            respond(&mut stream, "200 OK", "text/plain", b"ok")
        }
        ("POST", "/api/agent") if authed => {
            let v: serde_json::Value = serde_json::from_slice(&body).unwrap_or_default();
            push_agent(
                &shared,
                &app,
                v["agent"].as_str().unwrap_or("Agent"),
                v["title"].as_str().unwrap_or("Update"),
                v["body"].as_str().unwrap_or(""),
                v["status"].as_str().unwrap_or("done"),
            );
            respond(&mut stream, "200 OK", "text/plain", b"ok")
        }
        _ => respond(&mut stream, "404 Not Found", "text/plain", b"not found"),
    }
}

fn save_upload(shared: &Shared, name: &str, body: &[u8]) -> Result<String, String> {
    let safe: String = name
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("file")
        .chars()
        .map(|c| if c.is_alphanumeric() || " ._-()[]".contains(c) { c } else { '_' })
        .collect();
    let safe = if safe.trim().is_empty() { "file".to_string() } else { safe };
    let dir = shared.data_dir.join("uploads");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut path = dir.join(&safe);
    let mut n = 1;
    while path.exists() {
        let stem = std::path::Path::new(&safe).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
        let ext = std::path::Path::new(&safe).extension().map(|s| format!(".{}", s.to_string_lossy())).unwrap_or_default();
        path = dir.join(format!("{stem}-{n}{ext}"));
        n += 1;
    }
    std::fs::write(&path, body).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

pub(crate) fn push_agent(shared: &Shared, app: &AppHandle, agent: &str, title: &str, body: &str, status: &str) {
    if !shared.config.lock().unwrap().agent_notifications {
        return;
    }
    let ev = AgentEvent {
        id: now_ms(),
        agent: agent.into(),
        title: title.into(),
        body: body.into(),
        status: status.into(),
        at: now_ms(),
    };
    {
        let mut list = shared.agents.lock().unwrap();
        list.insert(0, ev.clone());
        list.truncate(30);
    }
    let _ = app.emit(
        "agent-event",
        serde_json::json!({ "agent": ev.agent, "title": ev.title, "body": ev.body, "status": ev.status }),
    );
}

fn respond(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8]) -> std::io::Result<()> {
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(body)?;
    stream.flush()
}

fn send_file(stream: &mut TcpStream, path: &str) -> std::io::Result<()> {
    let data = std::fs::read(path);
    match data {
        Ok(bytes) => {
            let name = std::path::Path::new(path).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=\"{}\"\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                name.replace('"', ""),
                bytes.len()
            );
            stream.write_all(head.as_bytes())?;
            stream.write_all(&bytes)?;
            stream.flush()
        }
        Err(_) => respond(stream, "404 Not Found", "text/plain", b"gone"),
    }
}

const PAGE: &str = r##"<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#08080a"><title>Aura Island · Phone Link</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;min-height:100vh;background:radial-gradient(120% 60% at 50% -10%,#3a1a08 0%,#0b0b0e 55%,#060608 100%);color:#f4f4f6;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:22px 18px 40px;max-width:560px;margin:0 auto}
.logo{display:flex;align-items:center;gap:10px;margin:6px 0 4px}
.dot{width:12px;height:12px;border-radius:50%;background:#ff8a3d;box-shadow:0 0 18px #ff8a3d}
h1{font-size:21px;letter-spacing:-.03em;margin:0;font-weight:650}
.sub{color:#8c8c94;font-size:12.5px;margin:2px 0 22px}
.card{background:rgba(255,255,255,.055);border:.5px solid rgba(255,255,255,.09);border-radius:20px;padding:15px;margin-bottom:12px;backdrop-filter:blur(20px)}
.card h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#8c8c94;margin:0 0 11px;font-weight:600}
input[type=file]{width:100%;font-size:13px;color:#b8b8c0}
textarea{width:100%;min-height:84px;background:rgba(0,0,0,.3);border:.5px solid rgba(255,255,255,.08);border-radius:12px;color:#f4f4f6;padding:11px;font:14px/1.4 inherit;resize:vertical;outline:none}
button{margin-top:10px;width:100%;height:42px;border:0;border-radius:13px;background:#ff8a3d;color:#1a0d03;font-weight:650;font-size:14px}
button.ghost{background:rgba(255,255,255,.08);color:#f4f4f6}
button:active{transform:scale(.985)}
ul{list-style:none;margin:0;padding:0}
li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 2px;border-bottom:.5px solid rgba(255,255,255,.06);font-size:13.5px}
li:last-child{border:0}
li a{color:#f4f4f6;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
li span{color:#8c8c94;font-size:11px;flex:none}
.empty{color:#8c8c94;font-size:12.5px;text-align:center;padding:14px 0}
#msg{position:fixed;left:50%;bottom:22px;transform:translateX(-50%) translateY(20px);background:#1c1c21;border:.5px solid rgba(255,255,255,.12);padding:9px 16px;border-radius:20px;font-size:12px;opacity:0;transition:.3s;pointer-events:none}
#msg.show{opacity:1;transform:translateX(-50%) translateY(0)}
</style></head><body>
<div class="logo"><div class="dot"></div><h1>Aura Island</h1></div>
<div class="sub">Phone Link · your files stay on your Wi-Fi</div>
<div class="card"><h2>Send files</h2>
<input type="file" id="f" multiple><button id="up">Upload to Drop Shelf</button></div>
<div class="card"><h2>Send text</h2>
<textarea id="t" placeholder="A link, an address, a snippet…"></textarea><button id="send" class="ghost">Copy on my computer</button></div>
<div class="card"><h2>On the shelf</h2><ul id="list"></ul></div>
<div id="msg"></div>
<script>
const T='__TOKEN__';
const msg=(t)=>{const m=document.getElementById('msg');m.textContent=t;m.classList.add('show');clearTimeout(m._t);m._t=setTimeout(()=>m.classList.remove('show'),2200)};
document.getElementById('up').onclick=async()=>{
  const files=document.getElementById('f').files; if(!files.length) return msg('Pick a file first');
  for(const f of files){
    const r=await fetch('/api/upload?t='+T+'&name='+encodeURIComponent(f.name),{method:'POST',body:f});
    msg(r.ok?'Sent '+f.name:'Upload failed');
  }
  document.getElementById('f').value=''; load();
};
document.getElementById('send').onclick=async()=>{
  const t=document.getElementById('t').value; if(!t.trim()) return msg('Type something first');
  const r=await fetch('/api/text?t='+T,{method:'POST',body:t});
  if(r.ok){document.getElementById('t').value='';msg('Copied on your computer')} else msg('Failed');
};
async function load(){
  try{
    const items=await (await fetch('/api/shelf?t='+T)).json();
    document.getElementById('list').innerHTML=items.length?items.map(i=>'<li><a href="/file/'+i.id+'?t='+T+'">'+i.name.replace(/[<>&"]/g,'')+'</a><span>'+Math.max(1,Math.round(i.size/1024))+' KB</span></li>').join(''):'<li class="empty">Nothing parked yet</li>';
  }catch(e){document.getElementById('list').innerHTML='<li class="empty">Shelf unavailable</li>'}
}
load(); setInterval(load,6000);
</script></body></html>"##;
