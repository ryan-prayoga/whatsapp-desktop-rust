//! Opens `whatsapp://send` links, such as those from wa.me pages, as chats.

use std::{
    collections::HashSet,
    sync::{Mutex, PoisonError},
};

use tauri::{AppHandle, Manager, Url, WebviewWindow};
use tauri_plugin_deep_link::DeepLinkExt;

const SEND_URL: &str = "https://web.whatsapp.com/send/";

/// Windows whose page has finished loading and can open a chat by itself.
#[derive(Default)]
pub struct LoadedPages(Mutex<HashSet<String>>);

impl LoadedPages {
    pub fn set(&self, label: &str, loaded: bool) {
        let mut labels = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if loaded {
            labels.insert(label.into());
        } else {
            labels.remove(label);
        }
    }

    fn contains(&self, label: &str) -> bool {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(label)
    }
}

/// Handles the link the app was started with and every link after that.
pub fn init(app: &AppHandle) {
    match app.deep_link().get_current() {
        Ok(Some(urls)) => open(app, &urls),
        Ok(None) => {}
        Err(err) => log::warn!("Gagal membaca link pembuka: {err}"),
    }
    let handle = app.clone();
    app.deep_link()
        .on_open_url(move |event| open(&handle, &event.urls()));
}

/// Shows the active account and loads the last usable link in it. Any other
/// `whatsapp://` link only brings the app forward.
fn open(app: &AppHandle, urls: &[Url]) {
    let Some(window) = crate::accounts::active_window(app) else {
        return;
    };
    if let Some(url) = urls.iter().rev().find_map(chat_url) {
        if let Err(err) = open_chat(&window, url) {
            log::warn!("Gagal membuka link WhatsApp: {err}");
        }
    }
    let _ = crate::accounts::show_window(&window);
}

/// Lets a loaded page open the chat in place; otherwise loads the link.
fn open_chat(window: &WebviewWindow, url: Url) -> tauri::Result<()> {
    if window.state::<LoadedPages>().contains(window.label()) {
        window.eval(open_script(&url))
    } else {
        window.navigate(url)
    }
}

fn open_script(url: &Url) -> String {
    let url = serde_json::Value::from(url.as_str());
    format!("window.__waDeskOpenChat ? window.__waDeskOpenChat({url}) : location.assign({url});")
}

/// Rebuilds the link from its phone number and text alone, so nothing else a
/// web page puts in it reaches WhatsApp Web.
fn chat_url(link: &Url) -> Option<Url> {
    if link.scheme() != "whatsapp" || link.host_str() != Some("send") {
        return None;
    }
    let value = |key: &str| {
        link.query_pairs()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.into_owned())
            .filter(|value| !value.trim().is_empty())
    };
    let phone = match value("phone") {
        Some(phone) => Some(phone_digits(&phone)?),
        None => None,
    };
    let text = value("text");
    if phone.is_none() && text.is_none() {
        return None;
    }

    let mut url = Url::parse(SEND_URL).expect("valid WhatsApp URL");
    {
        let mut query = url.query_pairs_mut();
        if let Some(phone) = &phone {
            query.append_pair("phone", phone);
            query.append_pair("type", "phone_number");
        }
        if let Some(text) = &text {
            query.append_pair("text", text);
        }
    }
    Some(url)
}

/// Digits of an international number; `+`, spaces and punctuation are dropped.
fn phone_digits(phone: &str) -> Option<String> {
    if !phone
        .chars()
        .all(|c| c.is_ascii_digit() || matches!(c, '+' | ' ' | '-' | '(' | ')' | '.'))
    {
        return None;
    }
    let digits: String = phone.chars().filter(char::is_ascii_digit).collect();
    (5..=15).contains(&digits.len()).then_some(digits)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chat(link: &str) -> Option<String> {
        chat_url(&Url::parse(link).unwrap()).map(String::from)
    }

    #[test]
    fn wa_me_links_open_the_chat_with_its_text() {
        assert_eq!(
            chat("whatsapp://send/?phone=12025550123&text=halo+%26+hai&type=phone_number&app_absent=0")
                .unwrap(),
            "https://web.whatsapp.com/send/?phone=12025550123&type=phone_number&text=halo+%26+hai"
        );
        assert_eq!(
            chat("whatsapp://send?phone=%2B1%20(202)%20555-0123").unwrap(),
            "https://web.whatsapp.com/send/?phone=12025550123&type=phone_number"
        );
        assert_eq!(
            chat("whatsapp://send?text=halo").unwrap(),
            "https://web.whatsapp.com/send/?text=halo"
        );
    }

    #[test]
    fn other_links_and_bad_numbers_are_ignored() {
        for link in [
            "https://web.whatsapp.com/send?phone=12025550123",
            "whatsapp://chat?code=abc",
            "whatsapp://send",
            "whatsapp://send?phone=&text=",
            "whatsapp://send?phone=123",
            "whatsapp://send?phone=1234567890123456",
            "whatsapp://send?phone=javascript:1&text=halo",
        ] {
            assert_eq!(chat(link), None, "{link}");
        }
    }

    #[test]
    fn link_text_cannot_break_out_of_the_script() {
        let link = Url::parse("whatsapp://send?text=%22);alert(1);//%5C%0A'").unwrap();
        let script = open_script(&chat_url(&link).unwrap());
        assert_eq!(
            script.matches('"').count(),
            4,
            "only the two quoted URLs: {script}"
        );
        assert!(!script.contains("alert(1)"));
    }

    #[test]
    fn extra_parameters_never_reach_whatsapp_web() {
        let url = chat("whatsapp://user@send:80/path?phone=12025550123&evil=1&phone=999999#x");
        assert_eq!(
            url.unwrap(),
            "https://web.whatsapp.com/send/?phone=12025550123&type=phone_number"
        );
    }
}
