use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub provider: String,
    pub model: String,
    pub api_key: String,
    pub custom_url: String,
    pub messages: Vec<ChatMessage>,
}

#[derive(Serialize)]
struct OpenAiMsg<'a> {
    role: &'a str,
    content: &'a str,
}

#[derive(Serialize)]
struct OpenAiReq<'a> {
    model: &'a str,
    messages: Vec<OpenAiMsg<'a>>,
}

fn default_model(provider: &str) -> &str {
    match provider {
        "openai" => "gpt-4o-mini",
        "anthropic" => "claude-3-5-haiku-latest",
        "gemini" => "gemini-1.5-flash",
        "openrouter" => "openai/gpt-4o-mini",
        _ => "gpt-4o-mini",
    }
}

fn endpoint(provider: &str, custom_url: &str, model: &str, key: &str) -> String {
    match provider {
        "openai" => "https://api.openai.com/v1/chat/completions".to_string(),
        "openrouter" => "https://openrouter.ai/api/v1/chat/completions".to_string(),
        "anthropic" => "https://api.anthropic.com/v1/messages".to_string(),
        "gemini" => format!(
            "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
            if model.is_empty() { default_model(provider) } else { model },
            key
        ),
        "custom" => {
            let base = custom_url.trim().trim_end_matches('/');
            if base.is_empty() {
                "https://api.openai.com/v1/chat/completions".to_string()
            } else if base.ends_with("/chat/completions") || base.ends_with("/messages") {
                base.to_string()
            } else {
                format!("{}/chat/completions", base)
            }
        }
        _ => "https://api.openai.com/v1/chat/completions".to_string(),
    }
}

fn chat_openai_compat(req: &AiChatRequest) -> Result<String, String> {
    let model = if req.model.trim().is_empty() { default_model(&req.provider) } else { req.model.trim() };
    let url = endpoint(&req.provider, &req.custom_url, model, &req.api_key);
    let body = OpenAiReq {
        model,
        messages: req.messages.iter().map(|m| OpenAiMsg { role: &m.role, content: &m.content }).collect(),
    };
    let mut r = ureq::post(&url)
        .set("Content-Type", "application/json")
        .set("Authorization", &format!("Bearer {}", req.api_key.trim()));
    if req.provider == "openrouter" {
        r = r.set("HTTP-Referer", "https://github.com/Moghedien-ux/aura-island").set("X-Title", "Aura Island");
    }
    let resp = r
        .send_string(&serde_json::to_string(&body).map_err(|e| e.to_string())?)
        .map_err(|e| format_request_error(e))?;
    let resp_text = resp.into_string().map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(&resp_text).map_err(|e| e.to_string())?;
    if let Some(err) = v.get("error") {
        let msg = err.get("message").and_then(|m| m.as_str()).unwrap_or("API error");
        return Err(msg.to_string());
    }
    v["choices"][0]["message"]["content"]
        .as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "No response content returned by the model.".to_string())
}

fn chat_anthropic(req: &AiChatRequest) -> Result<String, String> {
    let model = if req.model.trim().is_empty() { default_model(&req.provider) } else { req.model.trim() };
    let url = endpoint(&req.provider, &req.custom_url, model, &req.api_key);
    // Anthropic wants system separate; fold any system messages into system field.
    let mut system_parts: Vec<String> = Vec::new();
    let mut messages: Vec<serde_json::Value> = Vec::new();
    for m in &req.messages {
        if m.role == "system" {
            system_parts.push(m.content.clone());
        } else {
            messages.push(serde_json::json!({"role": m.role, "content": m.content}));
        }
    }
    if messages.is_empty() {
        return Err("No message to send.".into());
    }
    let mut body = serde_json::json!({
        "model": model,
        "max_tokens": 1024,
        "messages": messages,
    });
    if !system_parts.is_empty() {
        body["system"] = serde_json::Value::String(system_parts.join("\n\n"));
    }
    let resp = ureq::post(&url)
        .set("Content-Type", "application/json")
        .set("x-api-key", req.api_key.trim())
        .set("anthropic-version", "2023-06-01")
        .send_string(&serde_json::to_string(&body).map_err(|e| e.to_string())?)
        .map_err(|e| format_request_error(e))?;
    let resp_text = resp.into_string().map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(&resp_text).map_err(|e| e.to_string())?;
    if let Some(err) = v.get("error") {
        let msg = err.get("message").and_then(|m| m.as_str()).unwrap_or("API error");
        return Err(msg.to_string());
    }
    let text = v["content"].as_array()
        .and_then(|arr| {
            let joined = arr.iter()
                .filter(|p| p.get("type").and_then(|t| t.as_str()) == Some("text"))
                .filter_map(|p| p.get("text").and_then(|t| t.as_str()))
                .collect::<Vec<_>>()
                .join("");
            if joined.is_empty() { None } else { Some(joined) }
        });
    text.ok_or_else(|| "No response content returned by the model.".to_string())
}

fn chat_gemini(req: &AiChatRequest) -> Result<String, String> {
    let model = if req.model.trim().is_empty() { default_model(&req.provider) } else { req.model.trim() };
    let url = endpoint(&req.provider, &req.custom_url, model, &req.api_key);
    let contents: Vec<serde_json::Value> = req.messages.iter().map(|m| {
        let role = if m.role == "assistant" { "model" } else { "user" };
        serde_json::json!({"role": role, "parts": [{"text": m.content}]})
    }).collect();
    let body = serde_json::json!({ "contents": contents });
    let resp = ureq::post(&url)
        .set("Content-Type", "application/json")
        .send_string(&serde_json::to_string(&body).map_err(|e| e.to_string())?)
        .map_err(|e| format_request_error(e))?;
    let resp_text = resp.into_string().map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(&resp_text).map_err(|e| e.to_string())?;
    if let Some(err) = v.get("error") {
        let msg = err.get("message").and_then(|m| m.as_str()).unwrap_or("API error");
        return Err(msg.to_string());
    }
    let text = v["candidates"][0]["content"]["parts"].as_array()
        .and_then(|arr| {
            let joined = arr.iter().filter_map(|p| p.get("text").and_then(|t| t.as_str())).collect::<Vec<_>>().join("");
            if joined.is_empty() { None } else { Some(joined) }
        });
    text.ok_or_else(|| "No response content returned by the model.".to_string())
}

fn format_request_error(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(code, resp) => {
            let body = resp.into_string().unwrap_or_default();
            // Try to pull a useful message out of JSON error bodies.
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&body) {
                if let Some(msg) = v["error"]["message"].as_str().or_else(|| v["message"].as_str()) {
                    return format!("{} ({})", msg, code);
                }
            }
            let snippet: String = body.chars().take(180).collect();
            if snippet.trim().is_empty() { format!("Request failed ({})", code) } else { format!("Request failed ({}): {}", code, snippet) }
        }
        ureq::Error::Transport(t) => format!("Network error: {}", t),
    }
}

pub fn chat(req: AiChatRequest) -> Result<String, String> {
    if req.api_key.trim().is_empty() {
        return Err("No API key set for this provider. Open Settings → AI Chat to add one.".into());
    }
    if req.messages.is_empty() {
        return Err("No message to send.".into());
    }
    match req.provider.as_str() {
        "anthropic" => chat_anthropic(&req),
        "gemini" => chat_gemini(&req),
        "openai" | "openrouter" | "custom" => chat_openai_compat(&req),
        _ => chat_openai_compat(&req),
    }
}



