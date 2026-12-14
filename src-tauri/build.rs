fn main() {
    println!("cargo:rerun-if-changed=icons");

    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "list_accounts",
            "add_account",
            "open_account",
            "send_notification",
            "toggle_always_on_top",
            "open_download_dir",
            "open_external_url",
            "update_dock_badge",
            "begin_download",
            "append_download",
            "finish_download",
            "cancel_download",
            "check_for_updates",
            "download_and_install_update",
            "get_download_dir",
            "get_always_on_top",
            "set_native_theme",
            "reset_download_dir",
            "pick_download_dir",
            "get_autostart_status",
            "toggle_autostart",
        ]),
    ))
    .expect("failed to run tauri-build");
}
