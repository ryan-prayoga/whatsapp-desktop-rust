//! Desktop notifications that remember the account they came from.
//!
//! On macOS a click on a banner shows that account's window and replays the
//! click in its page, so WhatsApp opens the chat. Elsewhere, and in an
//! unbundled development build, notifications go through the notification
//! plugin, whose clicks only bring the app forward.

use tauri::WebviewWindow;

/// Shows a notification for the page in `window`. `tag` identifies the
/// page's notification object so a click can be handed back to it.
pub fn show(window: &WebviewWindow, tag: u64, title: &str, body: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    if macos::available() {
        return macos::show(window, tag, title, body);
    }
    let _ = tag;
    plugin(window, title, body)
}

fn plugin(window: &WebviewWindow, title: &str, body: &str) -> Result<(), String> {
    use tauri::Manager;
    use tauri_plugin_notification::NotificationExt;
    window
        .app_handle()
        .notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

/// Sets up click handling. Call once from `setup`, on the main thread.
pub fn init(app: &tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    macos::init(app);
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

const PREFIX: &str = "wadesk";

/// `wadesk|<window label>|<tag>|<nonce>`: the identifier must be unique, and
/// carries what a click needs without a lookup table.
fn identifier(label: &str, tag: u64, nonce: u64) -> String {
    format!("{PREFIX}|{label}|{tag}|{nonce}")
}

/// Where a launch starts counting. Delivered notifications outlive the app,
/// and macOS only updates the old one, without a banner, when an identifier
/// comes back, so the count continues from the clock instead of from 1.
fn first_nonce(now: std::time::SystemTime) -> u64 {
    now.duration_since(std::time::UNIX_EPOCH)
        .map_or(1, |elapsed| elapsed.as_millis() as u64)
}

fn next_nonce() -> u64 {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::OnceLock;
    static NONCE: OnceLock<AtomicU64> = OnceLock::new();
    NONCE
        .get_or_init(|| AtomicU64::new(first_nonce(std::time::SystemTime::now())))
        .fetch_add(1, Ordering::Relaxed)
}

fn parse(identifier: &str) -> Option<(String, u64)> {
    let mut parts = identifier.split('|');
    if parts.next()? != PREFIX {
        return None;
    }
    let label = parts.next()?;
    let tag = parts.next()?.parse().ok()?;
    parts.next()?;
    let valid = label == "main"
        || label
            .strip_prefix("account-")
            .is_some_and(|id| id.parse::<u64>().is_ok());
    valid.then(|| (label.to_owned(), tag))
}

/// Brings up the window of the notification's account and lets its page
/// react as if WhatsApp's own notification had been clicked.
fn activate(app: &tauri::AppHandle, label: &str, tag: u64) {
    use tauri::Manager;
    let Some(window) = app
        .get_webview_window(label)
        .or_else(|| crate::accounts::active_window(app))
    else {
        return;
    };
    let _ = crate::accounts::show_window(&window);
    if window.label() == label && tag != 0 {
        let _ = window.eval(format!("window.__waDeskNotificationClicked?.({tag})"));
    }
}

#[cfg(target_os = "macos")]
#[allow(deprecated)] // NSUserNotification: the plugin relies on it as well.
mod macos {
    use std::sync::OnceLock;

    use objc2::rc::Retained;
    use objc2::runtime::{NSObject, NSObjectProtocol, ProtocolObject};
    use objc2::{define_class, msg_send, MainThreadMarker, MainThreadOnly};
    use objc2_foundation::{
        NSBundle, NSString, NSUserNotification, NSUserNotificationActivationType,
        NSUserNotificationCenter, NSUserNotificationCenterDelegate,
    };
    use tauri::{AppHandle, Manager, WebviewWindow};

    static APP: OnceLock<AppHandle> = OnceLock::new();

    define_class!(
        // SAFETY: NSObject has no subclassing requirements, and this class
        // does not implement Drop.
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "WADeskNotificationDelegate"]
        struct Delegate;

        unsafe impl NSObjectProtocol for Delegate {}

        unsafe impl NSUserNotificationCenterDelegate for Delegate {
            #[unsafe(method(userNotificationCenter:didActivateNotification:))]
            fn did_activate(
                &self,
                center: &NSUserNotificationCenter,
                notification: &NSUserNotification,
            ) {
                let clicked = notification.activationType()
                    == NSUserNotificationActivationType::ContentsClicked;
                let target = notification
                    .identifier()
                    .and_then(|id| super::parse(&id.to_string()));
                if let (true, Some((label, tag)), Some(app)) = (clicked, target, APP.get()) {
                    super::activate(app, &label, tag);
                }
                center.removeDeliveredNotification(notification);
            }
        }
    );

    impl Delegate {
        fn new(mtm: MainThreadMarker) -> Retained<Self> {
            let this = Self::alloc(mtm).set_ivars(());
            unsafe { msg_send![super(this), init] }
        }
    }

    /// The notification center only works inside an app bundle.
    pub fn available() -> bool {
        APP.get().is_some()
    }

    pub fn init(app: &AppHandle) {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        if NSBundle::mainBundle().bundleIdentifier().is_none() {
            return;
        }
        let delegate = Delegate::new(mtm);
        let center = NSUserNotificationCenter::defaultUserNotificationCenter();
        // SAFETY: the center does not retain its delegate; leaking it keeps
        // it alive for the rest of the process.
        unsafe { center.setDelegate(Some(ProtocolObject::from_ref(&*delegate))) };
        std::mem::forget(delegate);
        let _ = APP.set(app.clone());
    }

    pub fn show(window: &WebviewWindow, tag: u64, title: &str, body: &str) -> Result<(), String> {
        let id = super::identifier(window.label(), tag, super::next_nonce());
        let title = title.to_owned();
        let body = body.to_owned();
        // The center and its delegate callbacks belong to the main thread.
        window
            .app_handle()
            .run_on_main_thread(move || {
                let notification = NSUserNotification::new();
                notification.setIdentifier(Some(&NSString::from_str(&id)));
                notification.setTitle(Some(&NSString::from_str(&title)));
                notification.setInformativeText(Some(&NSString::from_str(&body)));
                notification.setHasActionButton(false);
                NSUserNotificationCenter::defaultUserNotificationCenter()
                    .deliverNotification(&notification);
            })
            .map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifiers_differ_between_launches() {
        use std::time::{Duration, UNIX_EPOCH};
        // macOS silently updates a delivered notification when a later one
        // reuses its identifier, so a relaunch must not start over.
        let launch = UNIX_EPOCH + Duration::from_secs(1_700_000_000);
        let relaunch = launch + Duration::from_secs(1);
        assert!(first_nonce(relaunch) > first_nonce(launch) + 100);
        assert!(next_nonce() < next_nonce());
    }

    #[test]
    fn identifiers_round_trip_and_reject_foreign_ones() {
        assert_eq!(parse(&identifier("main", 7, 1)), Some(("main".into(), 7)));
        assert_eq!(
            parse(&identifier("account-12", 0, 99)),
            Some(("account-12".into(), 0))
        );
        assert_eq!(parse("wadesk|main|7"), None);
        assert_eq!(parse("other|main|7|1"), None);
        assert_eq!(parse("wadesk|settings|7|1"), None);
        assert_eq!(parse("wadesk|account-x|7|1"), None);
        assert_eq!(parse("wadesk|main|-1|1"), None);
    }
}
