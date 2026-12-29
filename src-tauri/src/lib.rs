mod commands;
mod omnifocus;
mod seed;
mod store;
mod types;

use std::sync::Mutex;
use tauri::Manager;

use crate::commands::AppState;
use crate::omnifocus::OmniFocusBridge;
use crate::store::LocalRealmStore;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("life-realm-atlas"));
            let store = LocalRealmStore::new(data_dir);
            let bridge = OmniFocusBridge::new();
            app.manage(AppState {
                store: Mutex::new(store),
                bridge,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_state,
            commands::get_omnifocus_status,
            commands::initialize_omnifocus,
            commands::update_settings,
            commands::reset_demo,
            commands::undo,
            commands::complete_shutdown,
            commands::reopen_day,
            commands::reorder_quest,
            commands::chain_quest_after,
            commands::unstick_quest,
            commands::move_traveler,
            commands::capture_inbox,
            commands::add_quest,
            commands::complete_quest,
            commands::drop_quest,
            commands::defer_quest,
            commands::update_quest,
            commands::create_landmark,
            commands::update_landmark,
            commands::mark_region_reviewed,
            commands::rename_region,
            commands::add_region,
            commands::delete_region,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Life Realm Atlas");
}
